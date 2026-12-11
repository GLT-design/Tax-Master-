import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  AppState,
  ComplianceDocument,
  FvuParsedDeductee,
  FvuProcessingRecord,
  LdcCertificateRecord,
  LdcUtilisationEntry,
  LdcVerificationStatus,
  QuarterKey,
} from '../types';
import {
  diff,
  fmtD,
  getDualActSectionCodes,
  todayISO,
  uid,
} from './tds';
import { syncSuiteDocToCentralRepo } from './documentRepositoryEngine';

export type LdcReportType =
  | 'ldc_register'
  | 'deductee_ldc'
  | 'cert_utilisation'
  | 'expiry_alerts'
  | 'lower_nil_summary';

export const LDC_REPORT_META: Record<
  LdcReportType,
  { title: string; subtitle: string; sheetName: string }
> = {
  ldc_register: {
    title: 'Complete Lower / Nil Deduction Certificate (LDC) Register',
    subtitle: 'Sec 197 / 195(3) / 206C(9) / Cl. 395 IT Act 2025 Master Register',
    sheetName: 'LDC Register',
  },
  deductee_ldc: {
    title: 'Deductee-Wise LDC Mapping & Compliance Details',
    subtitle: 'PAN-grouped Certificate Authority, Section Coverage & Verification Status',
    sheetName: 'Deductee LDC Details',
  },
  cert_utilisation: {
    title: 'Certificate-Wise Limit Utilisation & Remaining Balance Report',
    subtitle: 'Approved Limit vs FVU / Filing Consumed Amount & Available Headroom',
    sheetName: 'Cert Utilisation',
  },
  expiry_alerts: {
    title: 'LDC Expiry, Expiring-Soon & Exhaustion Alert Report',
    subtitle: 'Expired, Expiring within 30 Days, Limit Exhausted & Pending Verification',
    sheetName: 'Expiry & Alerts',
  },
  lower_nil_summary: {
    title: 'Lower / Nil Deduction Transaction Summary (Incl. Missing Source Certs)',
    subtitle: 'Reconciled FVU Lower/Nil Rows vs Validated & Unlinked ("Not available in source")',
    sheetName: 'Lower Nil Summary',
  },
};

export interface LdcSourceCandidate {
  key: string;
  fvuId: string;
  fvuFileName: string;
  fy: string;
  quarter: QuarterKey;
  deductorTan: string;
  deductorName: string;
  clientCode: string;
  deducteePan: string;
  deducteeName: string;
  certificateNo: string;
  section: string;
  section2025: string;
  reasonCode: string;
  transactionCount: number;
  totalAmountPaid: number;
  totalTdsDeducted: number;
  impliedRatePct: number;
  firstPaymentDate: string;
  lastPaymentDate: string;
  alreadyRegistered: boolean;
}

export interface UnlinkedLdcFvuRow {
  key: string;
  fvuId: string;
  fvuFileName: string;
  fy: string;
  quarter: QuarterKey;
  deductorTan: string;
  clientCode: string;
  srNo: number;
  lineNo?: number;
  pan: string;
  name: string;
  section: string;
  section2025: string;
  paymentDate: string;
  amountPaid: number;
  tdsAmount: number;
  impliedRatePct: number;
  reasonCode: string;
  ldcStatus: string;
  certNo: string;
}

export interface LdcValidationResult {
  valid: boolean;
  blockReasons: string[];
  warnings: string[];
  remainingLimit: number;
  daysToExpiry: number | null;
  isExpiringSoon: boolean;
  isExpired: boolean;
  isExhausted: boolean;
}

function normCode(v?: string): string {
  return String(v || '').trim().toUpperCase();
}

function normalizeIsoDate(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ddmmyyyy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s);
  if (ddmmyyyy) return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
  return '';
}

function toQuarterKey(q?: string): QuarterKey {
  const u = String(q || '').toUpperCase();
  if (u === 'Q2' || u === 'Q3' || u === 'Q4') return u;
  return 'Q1';
}

function sectionsEquivalent(secA?: string, secB?: string): boolean {
  const a = normCode(secA);
  const b = normCode(secB);
  if (!a || !b) return true;
  if (a === b) return true;
  const dualA = getDualActSectionCodes(a);
  const dualB = getDualActSectionCodes(b);
  const setA = new Set([a, normCode(dualA.sec1961), normCode(dualA.sec2025)].filter(Boolean));
  const candidatesB = [b, normCode(dualB.sec1961), normCode(dualB.sec2025)].filter(Boolean);
  return candidatesB.some((c) => setA.has(c));
}

export function extractExplicitLdcCandidatesFromFvu(
  fvu: FvuProcessingRecord,
  existingCerts: LdcCertificateRecord[] = []
): LdcSourceCandidate[] {
  const existingKeys = new Set(
    existingCerts.map((c) => `${normCode(c.deducteePan)}|${normCode(c.certificateNo)}`)
  );
  const grouped = new Map<string, LdcSourceCandidate>();

  for (const row of fvu.parsedDeductees || []) {
    const certNo = String(row.certNo || '').trim();
    const isLdcFlag =
      row.reasonCode === 'A' ||
      row.reasonCode === 'B' ||
      row.ldcStatus === 'Available in Source' ||
      row.ldcStatus === 'Linked Certificate';

    if (!certNo || certNo.length < 6 || !isLdcFlag) continue;
    const pan = normCode(row.pan);
    const key = `${pan}|${normCode(certNo)}`;
    const dual = getDualActSectionCodes(row.section);
    const amt = Number(row.exactAmountPaid ?? row.amountPaid ?? 0);
    const tds = Number(row.exactTdsAmount ?? row.tdsAmount ?? 0);
    const payDt = normalizeIsoDate(row.paymentDate || row.deductionDate);
    const q = toQuarterKey(fvu.targetQuarter || fvu.quarter);
    const clientCode = fvu.code || fvu.targetCode || fvu.tan || 'GENERAL';
    const dedName = fvu.parsedBatch?.deductorName || fvu.tan || clientCode;

    const prev = grouped.get(key);
    if (!prev) {
      const rate = amt > 0 ? Math.round((tds / amt) * 10000) / 100 : 0;
      grouped.set(key, {
        key,
        fvuId: fvu.id,
        fvuFileName: fvu.fileName,
        fy: fvu.fy,
        quarter: q,
        deductorTan: normCode(fvu.tan),
        deductorName: dedName,
        clientCode,
        deducteePan: pan,
        deducteeName: row.name || pan,
        certificateNo: certNo.toUpperCase(),
        section: dual.sec1961 || row.section || '194C',
        section2025: dual.sec2025 || '393',
        reasonCode: row.reasonCode || 'A',
        transactionCount: 1,
        totalAmountPaid: amt,
        totalTdsDeducted: tds,
        impliedRatePct: rate,
        firstPaymentDate: payDt,
        lastPaymentDate: payDt,
        alreadyRegistered: existingKeys.has(key),
      });
    } else {
      prev.transactionCount += 1;
      prev.totalAmountPaid += amt;
      prev.totalTdsDeducted += tds;
      prev.impliedRatePct =
        prev.totalAmountPaid > 0
          ? Math.round((prev.totalTdsDeducted / prev.totalAmountPaid) * 10000) / 100
          : prev.impliedRatePct;
      if (payDt && (!prev.firstPaymentDate || payDt < prev.firstPaymentDate)) {
        prev.firstPaymentDate = payDt;
      }
      if (payDt && (!prev.lastPaymentDate || payDt > prev.lastPaymentDate)) {
        prev.lastPaymentDate = payDt;
      }
    }
  }

  return Array.from(grouped.values());
}

export function extractUnlinkedLdcRowsFromFvu(
  fvuRecords: FvuProcessingRecord[] = []
): UnlinkedLdcFvuRow[] {
  const out: UnlinkedLdcFvuRow[] = [];
  for (const fvu of fvuRecords) {
    const q = toQuarterKey(fvu.targetQuarter || fvu.quarter);
    const clientCode = fvu.code || fvu.targetCode || fvu.tan || 'GENERAL';
    for (const row of fvu.parsedDeductees || []) {
      const hasValidCert =
        Boolean(row.linkedLdcId) ||
        (Boolean(row.certNo && row.certNo.trim().length >= 6) &&
          row.ldcStatus !== 'Not available in source');

      const flaggedLowerOrNil =
        row.reasonCode === 'A' ||
        row.reasonCode === 'B' ||
        row.ldcStatus === 'Not available in source';

      if (flaggedLowerOrNil && !hasValidCert) {
        const dual = getDualActSectionCodes(row.section);
        const amt = Number(row.exactAmountPaid ?? row.amountPaid ?? 0);
        const tds = Number(row.exactTdsAmount ?? row.tdsAmount ?? 0);
        out.push({
          key: `${fvu.id}|${row.lineNo || row.srNo}|${row.pan}`,
          fvuId: fvu.id,
          fvuFileName: fvu.fileName,
          fy: fvu.fy,
          quarter: q,
          deductorTan: normCode(fvu.tan),
          clientCode,
          srNo: row.srNo,
          lineNo: row.lineNo,
          pan: normCode(row.pan),
          name: row.name || row.pan,
          section: dual.sec1961 || row.section || '—',
          section2025: dual.sec2025 || '—',
          paymentDate: row.paymentDate || row.deductionDate || '',
          amountPaid: amt,
          tdsAmount: tds,
          impliedRatePct: amt > 0 ? Math.round((tds / amt) * 10000) / 100 : 0,
          reasonCode: row.reasonCode || 'A',
          ldcStatus: 'Not available in source',
          certNo: row.certNo || 'Not available in source',
        });
      }
    }
  }
  return out;
}

export function validateLdcApplication(
  cert: LdcCertificateRecord,
  params: {
    deducteePan?: string;
    deductorTan?: string;
    clientCode?: string;
    paymentDate?: string;
    section?: string;
    transactionAmount?: number;
    proposedRate?: number;
    today?: string;
  }
): LdcValidationResult {
  const today = params.today || todayISO();
  const blockReasons: string[] = [];
  const warnings: string[] = [];

  const remainingLimit = cert.hasLimit
    ? Math.max(0, Math.round((Number(cert.amountLimit || 0) - Number(cert.amountUtilised || 0)) * 100) / 100)
    : Number.POSITIVE_INFINITY;

  const validFrom = normalizeIsoDate(cert.validFrom);
  const validTo = normalizeIsoDate(cert.validTo);
  const checkDate = normalizeIsoDate(params.paymentDate) || today;
  const daysToExpiry = validTo ? diff(validTo, today) : null;
  const isExpired = Boolean(validTo && validTo < today);
  const isExpiringSoon = daysToExpiry !== null && daysToExpiry >= 0 && daysToExpiry <= 30;
  const isExhausted = Boolean(cert.hasLimit && remainingLimit <= 0);

  if (cert.verificationStatus !== 'Verified') {
    blockReasons.push(
      `Certificate status is "${cert.verificationStatus}" — only Verified certificates can be applied.`
    );
  }

  if (params.deducteePan && normCode(params.deducteePan) !== normCode(cert.deducteePan)) {
    blockReasons.push(
      `PAN mismatch: Transaction PAN ${normCode(params.deducteePan)} does not match Certificate PAN ${normCode(cert.deducteePan)}.`
    );
  }

  if (
    params.deductorTan &&
    cert.deductorTan &&
    normCode(params.deductorTan) !== normCode(cert.deductorTan)
  ) {
    blockReasons.push(
      `Deductor TAN mismatch: ${normCode(params.deductorTan)} vs Certificate TAN ${normCode(cert.deductorTan)}.`
    );
  } else if (
    params.clientCode &&
    cert.code &&
    params.clientCode !== cert.code &&
    cert.code !== 'GENERAL'
  ) {
    warnings.push(`Certificate belongs to client ${cert.code} rather than ${params.clientCode}.`);
  }

  if (validFrom && checkDate && checkDate < validFrom) {
    blockReasons.push(`Date ${checkDate} precedes certificate validFrom (${validFrom}).`);
  }
  if (validTo && checkDate && checkDate > validTo) {
    blockReasons.push(`Certificate expired on ${validTo} for transaction date ${checkDate}.`);
  } else if (isExpiringSoon && daysToExpiry !== null) {
    warnings.push(`Certificate expires in ${daysToExpiry} day(s) (${validTo}).`);
  }

  if (params.section && !sectionsEquivalent(params.section, cert.applicableSection)) {
    blockReasons.push(
      `Section mismatch: Transaction u/s ${params.section} vs Certificate u/s ${cert.applicableSection}${
        cert.applicableSection2025 ? ` (${cert.applicableSection2025})` : ''
      }.`
    );
  }

  if (cert.hasLimit) {
    const txAmt = Number(params.transactionAmount || 0);
    if (remainingLimit <= 0) {
      blockReasons.push(`Certificate threshold limit ₹${cert.amountLimit.toLocaleString('en-IN')} is fully exhausted.`);
    } else if (txAmt > remainingLimit) {
      blockReasons.push(
        `Transaction amount ₹${txAmt.toLocaleString('en-IN')} exceeds remaining certificate limit ₹${remainingLimit.toLocaleString('en-IN')}.`
      );
    }
  }

  if (typeof params.proposedRate === 'number' && !Number.isNaN(params.proposedRate)) {
    const rateDiff = Math.abs(params.proposedRate - Number(cert.approvedRate || 0));
    if (rateDiff > 0.25) {
      warnings.push(
        `Applied rate ${params.proposedRate}% differs from certificate rate ${cert.approvedRate}%.`
      );
    }
  }

  return {
    valid: blockReasons.length === 0,
    blockReasons,
    warnings,
    remainingLimit: Number.isFinite(remainingLimit) ? remainingLimit : 0,
    daysToExpiry,
    isExpiringSoon,
    isExpired,
    isExhausted,
  };
}

export function recalculateLdcUtilisation(
  certs: LdcCertificateRecord[],
  state: Pick<AppState, 'fvuRecords' | 'records'>,
  today = todayISO()
): LdcCertificateRecord[] {
  const fvuRecords = state.fvuRecords || [];
  const filings = state.records || [];

  return (certs || []).map((cert) => {
    const entries: LdcUtilisationEntry[] = [];
    const seen = new Set<string>();
    const certNoUpper = normCode(cert.certificateNo);
    const certPanUpper = normCode(cert.deducteePan);

    for (const batch of fvuRecords) {
      const q = toQuarterKey(batch.targetQuarter || batch.quarter);
      for (const row of batch.parsedDeductees || []) {
        const linkedMatch = row.linkedLdcId === cert.id;
        const explicitMatch =
          Boolean(certNoUpper) &&
          normCode(row.certNo) === certNoUpper &&
          normCode(row.pan) === certPanUpper;

        if (!linkedMatch && !explicitMatch) continue;

        const key = `fvu|${batch.id}|${row.lineNo || row.srNo}|${row.pan}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const amt = Number(row.exactAmountPaid ?? row.amountPaid ?? 0);
        const tds = Number(row.exactTdsAmount ?? row.tdsAmount ?? 0);
        const effRate = amt > 0 ? Math.round((tds / amt) * 10000) / 100 : 0;
        const payDt = normalizeIsoDate(row.paymentDate || row.deductionDate);
        const dateOk =
          (!cert.validFrom || !payDt || payDt >= cert.validFrom) &&
          (!cert.validTo || !payDt || payDt <= cert.validTo);
        const secOk = sectionsEquivalent(row.section, cert.applicableSection);

        entries.push({
          id: `ldcu-${batch.id}-${row.srNo}`,
          date: payDt || String(batch.importedAt || batch.timestamp || today).slice(0, 10),
          quarter: q,
          fvuBatchId: batch.id,
          sourceLineNo: row.lineNo || row.srNo,
          section: row.section || cert.applicableSection,
          transactionAmount: amt,
          tdsDeducted: tds,
          effectiveRate: effRate,
          validationPassed: dateOk && secOk,
          validationNote: !dateOk
            ? 'Payment date outside certificate validity window'
            : !secOk
            ? `Section ${row.section} differs from certificate u/s ${cert.applicableSection}`
            : undefined,
        });
      }
    }

    for (const filing of filings) {
      for (const d of filing.deductees || []) {
        const lowerNo = normCode(d.certNo);
        if (!lowerNo || lowerNo !== certNoUpper) continue;
        if (d.pan && certPanUpper && normCode(d.pan) !== certPanUpper) continue;

        const key = `fil|${filing.id}|${d.id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const amt = Number(d.amountPaid || 0);
        const tds = Number(d.tdsDeducted || 0);
        const effRate = amt > 0 ? Math.round((tds / amt) * 10000) / 100 : 0;
        entries.push({
          id: `ldcu-${filing.id}-${d.id}`,
          date: normalizeIsoDate(d.paymentDate) || today,
          quarter: filing.q,
          filingRecordId: filing.id,
          section: d.section || cert.applicableSection,
          transactionAmount: amt,
          tdsDeducted: tds,
          effectiveRate: effRate,
          validationPassed: sectionsEquivalent(d.section, cert.applicableSection),
        });
      }
    }

    const totalUtilised =
      Math.round(entries.reduce((s, e) => s + Number(e.transactionAmount || 0), 0) * 100) / 100;
    const remaining = cert.hasLimit
      ? Math.max(0, Math.round((Number(cert.amountLimit || 0) - totalUtilised) * 100) / 100)
      : 0;

    let nextStatus: LdcVerificationStatus = cert.verificationStatus;
    const validTo = normalizeIsoDate(cert.validTo);
    if (nextStatus !== 'Revoked' && nextStatus !== 'Pending Verification' && nextStatus !== 'Mismatch / Flagged') {
      if (validTo && validTo < today) {
        nextStatus = 'Expired';
      } else if (cert.hasLimit && remaining <= 0 && Number(cert.amountLimit || 0) > 0) {
        nextStatus = 'Exhausted';
      } else if (nextStatus === 'Expired' && (!validTo || validTo >= today)) {
        nextStatus = 'Verified';
      } else if (nextStatus === 'Exhausted' && (!cert.hasLimit || remaining > 0)) {
        nextStatus = 'Verified';
      }
    }

    return {
      ...cert,
      amountUtilised: totalUtilised,
      remainingLimit: remaining,
      verificationStatus: nextStatus,
      utilisationHistory: entries,
    };
  });
}

export function archiveLdcCertificateToRepo(
  prev: AppState,
  cert: LdcCertificateRecord,
  actor = 'Practice Operator'
): AppState {
  if (!cert.fileName && !cert.vaultFileId) return prev;
  const docId = cert.documentId || `doc-ldc-${cert.id}`;
  const nowIso = new Date().toISOString();
  const doc: ComplianceDocument = {
    id: docId,
    code: cert.code || 'GENERAL',
    fy: cert.fy,
    q: cert.quarter && cert.quarter !== 'ALL' ? cert.quarter : 'Q1',
    form: '140 (26Q)',
    category: 'Lower Deduction Cert (197)',
    title: `LDC ${cert.certificateNo} · ${cert.deducteePan} (${cert.applicableSection})`,
    docDate: cert.issueDate || todayISO(),
    status: cert.verificationStatus === 'Verified' ? 'Verified' : 'Pending Review',
    refNo: cert.certificateNo,
    fileName: cert.fileName || `LDC_${cert.certificateNo}.pdf`,
    serverFileId: cert.vaultFileId,
    version: 1,
    suite: 'TDS/TCS',
    remarks: `Deductee: ${cert.deducteeName} · Approved Rate: ${cert.approvedRate}% · Valid: ${cert.validFrom} to ${cert.validTo}`,
    updatedAt: nowIso,
  };

  const existingDocs = prev.documents || [];
  const nextDocs = existingDocs.some((d) => d.id === docId)
    ? existingDocs.map((d) => (d.id === docId ? doc : d))
    : [doc, ...existingDocs];

  return syncSuiteDocToCentralRepo(
    {
      ...prev,
      documents: nextDocs,
    },
    doc,
    actor
  );
}

export function linkLdcToFvuRow(
  prev: AppState,
  params: {
    fvuId: string;
    srNo: number;
    lineNo?: number;
    pan: string;
    certId: string;
    actor: string;
  }
): { nextState: AppState; error?: string } {
  const cert = (prev.ldcCertificates || []).find((c) => c.id === params.certId);
  if (!cert) {
    return { nextState: prev, error: 'Selected LDC certificate was not found.' };
  }
  const fvu = (prev.fvuRecords || []).find((b) => b.id === params.fvuId);
  if (!fvu) {
    return { nextState: prev, error: 'Target FVU batch was not found.' };
  }
  const targetRow = (fvu.parsedDeductees || []).find(
    (d) =>
      d.srNo === params.srNo &&
      (params.lineNo === undefined || d.lineNo === params.lineNo) &&
      normCode(d.pan) === normCode(params.pan)
  );
  if (!targetRow) {
    return { nextState: prev, error: 'Matching deductee transaction row not found in FVU batch.' };
  }

  const check = validateLdcApplication(cert, {
    deducteePan: targetRow.pan,
    deductorTan: fvu.tan,
    clientCode: fvu.code || fvu.targetCode,
    paymentDate: targetRow.paymentDate || targetRow.deductionDate,
    section: targetRow.section,
    transactionAmount: Number(targetRow.exactAmountPaid ?? targetRow.amountPaid ?? 0),
  });

  if (!check.valid) {
    return { nextState: prev, error: check.blockReasons.join(' ') };
  }

  const nextFvuRecords = (prev.fvuRecords || []).map((batch) => {
    if (batch.id !== fvu.id) return batch;
    return {
      ...batch,
      parsedDeductees: (batch.parsedDeductees || []).map((d: FvuParsedDeductee) => {
        const match =
          d.srNo === params.srNo &&
          (params.lineNo === undefined || d.lineNo === params.lineNo) &&
          normCode(d.pan) === normCode(params.pan);
        if (!match) return d;
        return {
          ...d,
          certNo: cert.certificateNo,
          linkedLdcId: cert.id,
          ldcStatus: 'Linked Certificate' as const,
        };
      }),
    };
  });

  const tempState: AppState = {
    ...prev,
    fvuRecords: nextFvuRecords,
  };
  const updatedCerts = recalculateLdcUtilisation(prev.ldcCertificates || [], tempState);

  return {
    nextState: {
      ...tempState,
      ldcCertificates: updatedCerts,
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'TDS Control' as const,
          summary: `LDC ${cert.certificateNo} (${cert.approvedRate}% u/s ${cert.applicableSection}) linked to FVU ${fvu.fileName} row #${params.srNo} (${params.pan}) by ${params.actor}`,
          code: fvu.code || fvu.targetCode,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    },
  };
}

export function buildLdcReportRows(
  reportType: LdcReportType,
  certs: LdcCertificateRecord[],
  state: Pick<AppState, 'fvuRecords' | 'records'>
): Array<Record<string, string | number>> {
  const recalculated = recalculateLdcUtilisation(certs, state);
  const today = todayISO();

  if (reportType === 'ldc_register') {
    return recalculated.map((c, idx) => {
      const limit = Number(c.amountLimit || 0);
      const utilPct = c.hasLimit && limit > 0
        ? Math.min(999.9, Math.round((Number(c.amountUtilised || 0) / limit) * 10000) / 100)
        : 0;
      return {
        'Sr.': idx + 1,
        'Client Code': c.code,
        'Deductor TAN': c.deductorTan || '—',
        'Deductee Name': c.deducteeName,
        'Deductee PAN': c.deducteePan,
        'Certificate No': c.certificateNo,
        'Certificate Type': c.certificateType,
        'Issuing Authority': c.issuingAuthority || 'AO (TDS)',
        'Section (1961)': c.applicableSection,
        'Section (2025)': c.applicableSection2025 || getDualActSectionCodes(c.applicableSection).sec2025,
        'Issue Date': fmtD(c.issueDate) || c.issueDate || '—',
        'Valid From': fmtD(c.validFrom) || c.validFrom || '—',
        'Valid To': fmtD(c.validTo) || c.validTo || '—',
        'Approved Rate (%)': c.approvedRate,
        'Limit (INR)': c.hasLimit ? limit : 'Unlimited',
        'Utilised (INR)': Number(c.amountUtilised || 0),
        'Remaining (INR)': c.hasLimit ? Number(c.remainingLimit || 0) : 'Unlimited',
        'Utilisation (%)': c.hasLimit ? utilPct : 'N/A',
        'FY': c.fy,
        'Quarter': c.quarter || 'ALL',
        'Verification Status': c.verificationStatus,
        'Source': c.sourceType,
      };
    });
  }

  if (reportType === 'deductee_ldc') {
    const sorted = [...recalculated].sort((a, b) =>
      a.deducteePan.localeCompare(b.deducteePan)
    );
    return sorted.map((c, idx) => ({
      'Sr.': idx + 1,
      'Deductee PAN': c.deducteePan,
      'Deductee Name': c.deducteeName,
      'Deductor': `${c.deductorName || c.code} (${c.deductorTan || '—'})`,
      'Certificate No': c.certificateNo,
      'Section (1961 / 2025)': `${c.applicableSection} / ${c.applicableSection2025 || getDualActSectionCodes(c.applicableSection).sec2025}`,
      'Approved Rate (%)': c.approvedRate,
      'Validity': `${c.validFrom || '—'} to ${c.validTo || '—'}`,
      'Txns Matched': (c.utilisationHistory || []).length,
      'Utilised Amount (INR)': c.amountUtilised,
      'Remaining Limit (INR)': c.hasLimit ? c.remainingLimit : 'Unlimited',
      'Status': c.verificationStatus,
    }));
  }

  if (reportType === 'cert_utilisation') {
    return recalculated.map((c, idx) => {
      const limit = Number(c.amountLimit || 0);
      const pct = c.hasLimit && limit > 0 ? Math.round((c.amountUtilised / limit) * 10000) / 100 : 0;
      return {
        'Sr.': idx + 1,
        'Certificate No': c.certificateNo,
        'Deductee PAN': c.deducteePan,
        'Deductee Name': c.deducteeName,
        'Section': c.applicableSection,
        'Approved Rate (%)': c.approvedRate,
        'Approved Limit (INR)': c.hasLimit ? limit : 'Unlimited',
        'Consumed Amount (INR)': c.amountUtilised,
        'Remaining Balance (INR)': c.hasLimit ? c.remainingLimit : 'Unlimited',
        'Utilisation (%)': c.hasLimit ? pct : '—',
        'Matched Entries': (c.utilisationHistory || []).length,
        'Status': c.verificationStatus,
      };
    });
  }

  if (reportType === 'expiry_alerts') {
    const alerted = recalculated.filter((c) => {
      const days = c.validTo ? diff(c.validTo, today) : null;
      return (
        c.verificationStatus === 'Expired' ||
        c.verificationStatus === 'Exhausted' ||
        c.verificationStatus === 'Pending Verification' ||
        c.verificationStatus === 'Mismatch / Flagged' ||
        (days !== null && days <= 30) ||
        (c.hasLimit && c.amountLimit > 0 && c.remainingLimit / c.amountLimit <= 0.15)
      );
    });
    return alerted.map((c, idx) => {
      const days = c.validTo ? diff(c.validTo, today) : null;
      const alertType =
        c.verificationStatus === 'Exhausted'
          ? 'Limit Exhausted'
          : days !== null && days < 0
          ? `Expired (${Math.abs(days)}d ago)`
          : days !== null && days <= 30
          ? `Expiring in ${days}d`
          : c.hasLimit && c.amountLimit > 0 && c.remainingLimit / c.amountLimit <= 0.15
          ? 'Low Remaining Limit (<15%)'
          : c.verificationStatus;
      return {
        'Sr.': idx + 1,
        'Alert Classification': alertType,
        'Certificate No': c.certificateNo,
        'Deductee PAN': c.deducteePan,
        'Deductee Name': c.deducteeName,
        'Section': c.applicableSection,
        'Valid To': c.validTo || '—',
        'Days Remaining': days === null ? '—' : days,
        'Remaining Limit (INR)': c.hasLimit ? c.remainingLimit : 'Unlimited',
        'Verification Status': c.verificationStatus,
      };
    });
  }

  const rows: Array<Record<string, string | number>> = [];
  let sr = 1;
  const certById = new Map(recalculated.map((c) => [c.id, c]));
  const certByKey = new Map(
    recalculated.map((c) => [`${normCode(c.deducteePan)}|${normCode(c.certificateNo)}`, c])
  );

  for (const batch of state.fvuRecords || []) {
    for (const d of batch.parsedDeductees || []) {
      const isLdc =
        d.reasonCode === 'A' ||
        d.reasonCode === 'B' ||
        d.ldcStatus === 'Available in Source' ||
        d.ldcStatus === 'Linked Certificate' ||
        d.ldcStatus === 'Not available in source';
      if (!isLdc) continue;

      const linkedCert =
        (d.linkedLdcId ? certById.get(d.linkedLdcId) : undefined) ||
        (d.certNo ? certByKey.get(`${normCode(d.pan)}|${normCode(d.certNo)}`) : undefined);
      const amt = Number(d.exactAmountPaid ?? d.amountPaid ?? 0);
      const tds = Number(d.exactTdsAmount ?? d.tdsAmount ?? 0);
      const dual = getDualActSectionCodes(d.section);

      rows.push({
        'Sr.': sr++,
        'FVU File': batch.fileName,
        'FY / Qtr': `${batch.fy} ${batch.quarter}`,
        'Source Line': d.lineNo || d.srNo,
        'Deductee PAN': d.pan,
        'Deductee Name': d.name,
        'Section (1961 / 2025)': `${dual.sec1961 || d.section} / ${dual.sec2025}`,
        'Reason Code': d.reasonCode || '—',
        'Certificate Ref': linkedCert?.certificateNo || d.certNo || 'Not available in source',
        'Certificate Status': linkedCert ? linkedCert.verificationStatus : d.ldcStatus || 'Not available in source',
        'Payment Amount (INR)': amt,
        'TDS Deducted (INR)': tds,
        'Effective Rate (%)': amt > 0 ? Math.round((tds / amt) * 10000) / 100 : 0,
      });
    }
  }
  return rows;
}

export interface LdcUtilisationChartPoint {
  certId: string;
  label: string;
  deducteeName: string;
  deducteePan: string;
  certificateNo: string;
  section: string;
  validFrom: string;
  validTo: string;
  approvedRate: number;
  hasLimit: boolean;
  amountLimit: number;
  amountUtilised: number;
  remainingLimit: number;
  utilisationPct: number;
  cappedChartPct: number;
  verificationStatus: LdcVerificationStatus;
}

export function buildLdcUtilisationChartData(
  certs: LdcCertificateRecord[],
  state?: Pick<AppState, 'fvuRecords' | 'records'>
): LdcUtilisationChartPoint[] {
  const list = state ? recalculateLdcUtilisation(certs, state) : certs;
  return list
    .map((c) => {
      const limit = Number(c.amountLimit || 0);
      const used = Number(c.amountUtilised || 0);
      const rem = c.hasLimit ? Math.max(0, limit - used) : 0;
      const pct = c.hasLimit && limit > 0 ? Math.round((used / limit) * 10000) / 100 : 0;
      const shortName = c.deducteeName.length > 14 ? `${c.deducteeName.slice(0, 12)}…` : c.deducteeName;
      return {
        certId: c.id,
        label: `${shortName} (${c.deducteePan.slice(0, 5)}..)`,
        deducteeName: c.deducteeName,
        deducteePan: c.deducteePan,
        certificateNo: c.certificateNo,
        section: c.applicableSection,
        validFrom: c.validFrom || '—',
        validTo: c.validTo || '—',
        approvedRate: c.approvedRate,
        hasLimit: Boolean(c.hasLimit),
        amountLimit: limit,
        amountUtilised: used,
        remainingLimit: rem,
        utilisationPct: pct,
        cappedChartPct: Math.min(100, pct),
        verificationStatus: c.verificationStatus,
      };
    })
    .sort((a, b) => b.utilisationPct - a.utilisationPct || b.amountUtilised - a.amountUtilised);
}

export function buildLdcExcelWorkbook(
  reportType: LdcReportType,
  certs: LdcCertificateRecord[],
  state: Pick<AppState, 'fvuRecords' | 'records'>
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const meta = LDC_REPORT_META[reportType];
  const rows = buildLdcReportRows(reportType, certs, state);
  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [{ Info: `No records available for ${meta.title}` }]
  );
  XLSX.utils.book_append_sheet(wb, ws, meta.sheetName.slice(0, 31));
  return wb;
}

export function exportLdcReportExcel(
  reportType: LdcReportType,
  certs: LdcCertificateRecord[],
  state: Pick<AppState, 'fvuRecords' | 'records'>,
  fileName?: string
): void {
  const wb = buildLdcExcelWorkbook(reportType, certs, state);
  const outName = fileName || `LDC_${reportType}_${todayISO()}.xlsx`;
  XLSX.writeFile(wb, outName);
}

function fmtInrPdf(val: number): string {
  return `Rs. ${Math.round(val).toLocaleString('en-IN')}`;
}

export function buildLdcPdfDocument(
  reportType: LdcReportType,
  certs: LdcCertificateRecord[],
  state: Pick<AppState, 'fvuRecords' | 'records'>
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const meta = LDC_REPORT_META[reportType];
  const recalculated = recalculateLdcUtilisation(certs, state);
  const rows = buildLdcReportRows(reportType, certs, state);

  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 22, 297, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(`TAXMASTER PRO · ${meta.title}`, 10, 10);
  doc.setFontSize(8.5);
  doc.text(`${meta.subtitle} · Generated ${todayISO()} · Records: ${rows.length}`, 10, 17);

  if (reportType === 'ldc_register') {
    const capped = recalculated.filter((c) => c.hasLimit && Number(c.amountLimit || 0) > 0);
    const totalLimit = capped.reduce((s, c) => s + Number(c.amountLimit || 0), 0);
    const totalUsed = recalculated.reduce((s, c) => s + Number(c.amountUtilised || 0), 0);
    const totalRem = capped.reduce((s, c) => s + Math.max(0, Number(c.remainingLimit || 0)), 0);
    const aggPct = totalLimit > 0 ? ((totalUsed / totalLimit) * 100).toFixed(1) : '0.0';
    const activeCount = recalculated.filter((c) => c.verificationStatus === 'Verified').length;

    doc.setFillColor(248, 250, 252);
    doc.rect(10, 26, 277, 11, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(10, 26, 277, 11);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8);
    doc.text(
      `Total Certs: ${recalculated.length}   |   Verified Active: ${activeCount}   |   Approved Limit Pool: ${fmtInrPdf(totalLimit)}   |   Total Utilised: ${fmtInrPdf(totalUsed)}   |   Remaining Limit: ${fmtInrPdf(totalRem)}   |   Portfolio Utilisation: ${aggPct}%`,
      13,
      33
    );

    let y = 44;
    if (recalculated.length === 0) {
      doc.setFontSize(10);
      doc.text('No Lower / Nil Deduction Certificates recorded for this register.', 12, y);
      return doc;
    }

    const cols: Array<{ label: string; x: number; w: number; align?: 'right' }> = [
      { label: 'Sr.', x: 10, w: 9 },
      { label: 'Deductee & PAN', x: 19, w: 48 },
      { label: 'Cert No & TAN', x: 67, w: 38 },
      { label: 'Sec (61/25)', x: 105, w: 22 },
      { label: 'Validity Dates', x: 127, w: 40 },
      { label: 'Rate', x: 167, w: 14, align: 'right' },
      { label: 'Approved Limit', x: 181, w: 28, align: 'right' },
      { label: 'Utilised', x: 209, w: 26, align: 'right' },
      { label: 'Remaining', x: 235, w: 27, align: 'right' },
      { label: 'Util % / Status', x: 262, w: 25 },
    ];

    const drawRegisterHeader = (topY: number) => {
      doc.setFillColor(15, 33, 69);
      doc.rect(10, topY - 4.5, 277, 7, 'F');
      doc.setFontSize(7.2);
      doc.setTextColor(255, 255, 255);
      for (const col of cols) {
        if (col.align === 'right') {
          doc.text(col.label, col.x + col.w - 1, topY, { align: 'right' });
        } else {
          doc.text(col.label, col.x + 1, topY);
        }
      }
    };

    drawRegisterHeader(y);
    y += 7;

    recalculated.forEach((c, idx) => {
      if (y > 192) {
        doc.addPage();
        y = 18;
        drawRegisterHeader(y);
        y += 7;
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(10, y - 4.5, 277, 9, 'F');
      }
      const dual = getDualActSectionCodes(c.applicableSection);
      const limit = Number(c.amountLimit || 0);
      const util = Number(c.amountUtilised || 0);
      const rem = Number(c.remainingLimit || 0);
      const utilPct = c.hasLimit && limit > 0 ? `${((util / limit) * 100).toFixed(1)}%` : 'N/A';

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(7);
      doc.text(String(idx + 1), cols[0].x + 1, y);
      doc.text(String(c.deducteeName || '—').slice(0, 28), cols[1].x + 1, y);
      doc.setTextColor(100, 116, 139);
      doc.text(`${c.deducteePan} (${c.code})`, cols[1].x + 1, y + 3.5);

      doc.setTextColor(15, 23, 42);
      doc.text(String(c.certificateNo).slice(0, 20), cols[2].x + 1, y);
      doc.setTextColor(100, 116, 139);
      doc.text(`TAN: ${c.deductorTan || '—'}`, cols[2].x + 1, y + 3.5);

      doc.setTextColor(15, 23, 42);
      doc.text(`${c.applicableSection}`, cols[3].x + 1, y);
      doc.setTextColor(100, 116, 139);
      doc.text(`2025: ${c.applicableSection2025 || dual.sec2025}`, cols[3].x + 1, y + 3.5);

      doc.setTextColor(15, 23, 42);
      doc.text(`${fmtD(c.validFrom) || c.validFrom || '—'}`, cols[4].x + 1, y);
      doc.setTextColor(100, 116, 139);
      doc.text(`to ${fmtD(c.validTo) || c.validTo || '—'}`, cols[4].x + 1, y + 3.5);

      doc.setTextColor(15, 23, 42);
      doc.text(`${c.approvedRate}%`, cols[5].x + cols[5].w - 1, y, { align: 'right' });
      doc.text(c.hasLimit ? fmtInrPdf(limit) : 'Unlimited', cols[6].x + cols[6].w - 1, y, { align: 'right' });
      doc.text(fmtInrPdf(util), cols[7].x + cols[7].w - 1, y, { align: 'right' });
      doc.text(c.hasLimit ? fmtInrPdf(rem) : 'Unlimited', cols[8].x + cols[8].w - 1, y, { align: 'right' });

      doc.text(utilPct, cols[9].x + 1, y);
      doc.setTextColor(100, 116, 139);
      doc.text(String(c.verificationStatus).slice(0, 16), cols[9].x + 1, y + 3.5);

      y += 9.5;
    });

    return doc;
  }

  doc.setTextColor(30, 41, 59);
  let y = 30;
  if (rows.length === 0) {
    doc.setFontSize(10);
    doc.text('No records matched for this LDC report.', 12, y);
    return doc;
  }

  const headers = Object.keys(rows[0]).slice(0, 8);
  const colW = Math.floor(277 / Math.max(1, headers.length));

  const drawHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(10, topY - 4, 277, 7, 'F');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    headers.forEach((h, i) => {
      doc.text(String(h).slice(0, 18), 11 + i * colW, topY);
    });
  };

  drawHeader(y);
  y += 7;

  doc.setFontSize(7);
  for (const r of rows) {
    if (y > 195) {
      doc.addPage();
      y = 18;
      drawHeader(y);
      y += 7;
    }
    headers.forEach((h, i) => {
      const val = r[h] === undefined || r[h] === null ? '—' : String(r[h]);
      doc.text(val.slice(0, 22), 11 + i * colW, y);
    });
    y += 5.5;
  }
  return doc;
}

export function exportLdcReportPdf(
  reportType: LdcReportType,
  certs: LdcCertificateRecord[],
  state: Pick<AppState, 'fvuRecords' | 'records'>,
  fileName?: string
): void {
  const doc = buildLdcPdfDocument(reportType, certs, state);
  const outName = fileName || `LDC_${reportType}_${todayISO()}.pdf`;
  doc.save(outName);
}
