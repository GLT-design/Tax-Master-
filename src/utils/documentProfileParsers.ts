import {
  ConfidenceLevel,
  DocumentAisCategoryLine,
  DocumentAisExtract,
  DocumentBankStatementExtract,
  DocumentClientContactExtract,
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
  DocumentSupportingExtract,
  DocumentTisExtract,
  NullableFinancial,
} from '../types';
import {
  interpretTransactionDescription,
  mapSpreadsheetHeadersToSemanticFields,
} from './documentSemanticMapper';
import { ayOf, is2025Act, tyOf, uid } from './tds';

export const PAN_REGEX = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/g;
export const TAN_REGEX = /\b([A-Z]{4}[0-9]{5}[A-Z])\b/g;
export const GSTIN_REGEX = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g;

export function emptySummary(): DocumentExtractedFinancialSummary {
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

export function parseNumStrict(v: unknown): NullableFinancial {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const negParens = /^\(([^)]+)\)$/.exec(v.trim());
    const raw = negParens ? `-${negParens[1]}` : v;
    const cleaned = raw.replace(/[₹,\s]/g, '').replace(/^(?:Rs\.?|INR)/i, '').trim();
    if (!cleaned || /^n\/?a$/i.test(cleaned) || cleaned === '-' || cleaned === '--') return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function firstNum(...values: unknown[]): NullableFinancial {
  for (const v of values) {
    const parsed = parseNumStrict(v);
    if (parsed !== null) return parsed;
  }
  return null;
}

export function normalizeYearPairShared(
  rawAy?: string | null,
  rawFy?: string | null
): {
  ay: string | null;
  fy: string | null;
  taxYear: string | null;
  governingAct: 'ACT_1961' | 'ACT_2025' | null;
} {
  const normalizeFourTwo = (val: string): string | null => {
    const m = val.match(/(20\d{2})\s*[-–/]\s*(\d{2,4})/);
    if (!m) return null;
    const start = Number(m[1]);
    const endRaw = m[2].length === 4 ? Number(m[2]) % 100 : Number(m[2]);
    if (Number.isNaN(start) || Number.isNaN(endRaw)) return null;
    return `${start}-${String(endRaw).padStart(2, '0')}`;
  };

  let ay = rawAy ? normalizeFourTwo(rawAy.trim()) : null;
  let fy = rawFy ? normalizeFourTwo(rawFy.trim()) : null;

  if (!fy && ay) {
    const start = Number(ay.slice(0, 4)) - 1;
    if (!Number.isNaN(start)) {
      fy = `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
    }
  }
  if (!ay && fy) {
    ay = ayOf(fy);
  }

  let taxYear: string | null = null;
  let governingAct: 'ACT_1961' | 'ACT_2025' | null = null;
  const ref = fy || ay;
  if (fy) {
    const startY = Number(fy.slice(0, 4));
    if (startY >= 2026 || is2025Act(fy, 'fy')) {
      governingAct = 'ACT_2025';
      taxYear = tyOf(fy);
    } else {
      governingAct = 'ACT_1961';
    }
  } else if (ref) {
    const startY = Number(ref.slice(0, 4));
    governingAct = startY >= 2027 ? 'ACT_2025' : 'ACT_1961';
    if (governingAct === 'ACT_2025') {
      taxYear = tyOf(`${startY - 1}-${String(startY % 100).padStart(2, '0')}`);
    }
  }
  return { ay, fy, taxYear, governingAct };
}

export function extractYearMetaFromText(text: string): { ay: string | null; fy: string | null } {
  const ayMatch = text.match(/(?:Assessment\s*Year|A\.?\s*Y\.?)\s*[:\-|]?\s*(20\d{2}\s*[-–/]\s*\d{2,4})/i);
  const fyMatch = text.match(/(?:Financial\s*Year|F\.?\s*Y\.?|Previous\s*Year)\s*[:\-|]?\s*(20\d{2}\s*[-–/]\s*\d{2,4})/i);
  const tyMatch = text.match(/(?:Tax\s*Year|T\.?\s*Y\.?)\s*[:\-|]?\s*(20\d{2}\s*[-–/]\s*\d{2,4})/i);
  const norm = normalizeYearPairShared(ayMatch?.[1] || null, fyMatch?.[1] || tyMatch?.[1] || null);
  return { ay: norm.ay, fy: norm.fy };
}

export function extractPan(text: string): string | null {
  const m = text.toUpperCase().match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/);
  return m ? m[0] : null;
}

export function extractTan(text: string): string | null {
  const m = text.toUpperCase().match(/\b[A-Z]{4}[0-9]{5}[A-Z]\b/);
  return m ? m[0] : null;
}

export function extractGstin(text: string): string | null {
  const m = text.toUpperCase().match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/);
  return m ? m[0] : null;
}

/**
 * Parses CSV or TSV safely respecting quoted fields with embedded commas/newlines.
 */
export function parseDelimitedGrid(text: string, delimiter: ',' | '\t' | '|' = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

/**
 * Extracts structured key-value lines & tabular records from XML documents without
 * loading external DTDs or risky entities.
 */
export function extractStructuredXmlContent(xml: string): {
  text: string;
  tables: DocumentExtractedTable[];
} {
  const stripped = xml
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const kvLines: string[] = [];
  const leafRe = /<([a-zA-Z0-9_:-]+)(?:\s[^>]*)?>([^<>{}\n\r]+)<\/\1>/g;
  let m: RegExpExecArray | null;
  while ((m = leafRe.exec(stripped)) !== null) {
    const tag = m[1].replace(/^.*:/, '');
    const val = m[2].replace(/\s+/g, ' ').trim();
    if (val) kvLines.push(`${tag}: ${val}`);
    if (kvLines.length >= 600) break;
  }

  // Stack-based XML walker so nested record elements (<Deductor>, <Row>, <Transaction>) are extracted even when wrapped by root tags
  const tables: DocumentExtractedTable[] = [];
  const leafOnlyTagRe = /^<([a-zA-Z0-9_:-]+)(?:\s[^>]*)?>([^<]+)<\/\1>/;
  const tagEventRe = /<\/?([a-zA-Z0-9_:-]+)(?:\s[^>]*)?\/?>/g;
  interface XmlFrame {
    tag: string;
    startIdx: number;
    innerStart: number;
    hasNestedElements: boolean;
    directLeaves: Array<[string, string]>;
  }
  const stack: XmlFrame[] = [];
  const recordGroups = new Map<string, Array<Array<[string, string]>>>();

  let tm: RegExpExecArray | null;
  while ((tm = tagEventRe.exec(stripped)) !== null) {
    const fullTag = tm[0];
    const tagName = tm[1].replace(/^.*:/, '');
    if (fullTag.endsWith('/>')) {
      if (stack.length > 0) stack[stack.length - 1].hasNestedElements = true;
      continue;
    }
    if (fullTag.startsWith('</')) {
      const top = stack.pop();
      if (!top) continue;
      if (top.directLeaves.length >= 2 && !top.hasNestedElements) {
        const grp = recordGroups.get(top.tag) || [];
        grp.push(top.directLeaves);
        recordGroups.set(top.tag, grp);
      } else if (stack.length > 0 && top.directLeaves.length === 0 && !top.hasNestedElements) {
        const innerVal = stripped.slice(top.innerStart, tm.index).replace(/\s+/g, ' ').trim();
        if (innerVal && !innerVal.includes('<')) {
          stack[stack.length - 1].directLeaves.push([top.tag, innerVal]);
        }
      } else if (stack.length > 0 && (top.directLeaves.length > 0 || top.hasNestedElements)) {
        stack[stack.length - 1].hasNestedElements = true;
      }
      continue;
    }

    // Check if this opening tag immediately closes as a simple leaf tag
    const ahead = stripped.slice(tm.index, tm.index + 600);
    const leafCheck = ahead.match(leafOnlyTagRe);
    if (leafCheck && leafCheck[1].replace(/^.*:/, '') === tagName) {
      if (stack.length > 0) {
        stack[stack.length - 1].directLeaves.push([tagName, leafCheck[2].replace(/\s+/g, ' ').trim()]);
      }
      tagEventRe.lastIndex = tm.index + leafCheck[0].length;
      continue;
    }

    if (stack.length > 0) {
      stack[stack.length - 1].hasNestedElements = true;
    }
    stack.push({
      tag: tagName,
      startIdx: tm.index,
      innerStart: tm.index + fullTag.length,
      hasNestedElements: false,
      directLeaves: [],
    });
  }

  for (const [tag, recList] of recordGroups.entries()) {
    if (recList.length < 1) continue;
    const headerSet: string[] = [];
    const parsedRows: Array<Record<string, string>> = [];
    for (const leaves of recList) {
      const rec: Record<string, string> = {};
      for (const [col, val] of leaves) {
        if (!headerSet.includes(col)) headerSet.push(col);
        rec[col] = val;
      }
      if (Object.keys(rec).length >= 2) parsedRows.push(rec);
    }
    if (headerSet.length >= 2 && parsedRows.length >= 1) {
      tables.push({
        id: `tbl-xml-${tag}-${uid()}`,
        sheetOrSectionName: `XML <${tag}>`,
        headers: headerSet,
        rows: parsedRows.map((r) => headerSet.map((h) => r[h] || '')),
        totalRowCount: parsedRows.length,
      });
    }
  }

  return {
    text: kvLines.join('\n'),
    tables,
  };
}

/**
 * Enhanced content-first classification distinguishing Form 16 vs 16A, AIS vs TIS,
 * Form 26AS, ITR, and all supporting tax/financial documents.
 */
export function classifyDocumentCategoryAdaptive(params: {
  fileName: string;
  text: string;
  jsonObj?: Record<string, any> | null;
  tables?: DocumentExtractedTable[];
  categoryOverride?: DocumentIntelligenceCategory | 'AUTO';
}): { category: DocumentIntelligenceCategory; confidence: ConfidenceLevel } {
  if (params.categoryOverride && params.categoryOverride !== 'AUTO') {
    return { category: params.categoryOverride, confidence: 'High' };
  }

  const lowerName = params.fileName.toLowerCase();
  const tableHeaderBlob = (params.tables || [])
    .map((t) => `${t.sheetOrSectionName} ${t.headers.join(' ')}`)
    .join(' ');
  const combinedUpper = `${params.text}\n${tableHeaderBlob}`.toUpperCase();
  const obj = params.jsonObj;

  // 1. JSON structural signatures
  if (obj && typeof obj === 'object') {
    if (obj.ITR && typeof obj.ITR === 'object') {
      const hasAck = Boolean(obj.ITR[Object.keys(obj.ITR)[0]]?.Verification?.AckNo || obj.ackNo);
      return { category: hasAck ? 'FiledITR' : 'PrefilledITR', confidence: 'High' };
    }
    if (
      obj.TIS ||
      obj.tisCategories ||
      obj.tisSummary ||
      obj.derivedTotalIncome !== undefined ||
      obj.processedTotalIncome !== undefined
    ) {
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
      (Array.isArray(obj.records) &&
        obj.records.some((r: any) => r?.informationCode || r?.sftCode || r?.sourceName))
    ) {
      return { category: 'AIS', confidence: 'High' };
    }
    if (obj.form168 || obj.formNo168 || obj.annualTaxStatement168) {
      return { category: 'Form168', confidence: 'High' };
    }
    if (
      obj.form26as ||
      obj.partA ||
      obj.partB ||
      obj.partC ||
      obj.tdsonSalary ||
      obj.tdsonOtherThanSalary ||
      (obj.tdsDetails && obj.challans)
    ) {
      return { category: 'Form26AS', confidence: 'High' };
    }
    if (obj.form16A || obj.form16a || (obj.deducteePan && obj.natureOfPayment && !obj.grossSalarySec17_1)) {
      return { category: 'Form16A', confidence: 'High' };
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

  // 2A. Income-tax Act, 2025 & Rules, 2026 Specific Form Recognition
  if (combinedUpper.includes('FORM NO. 168') || /\bFORM[\s-]*168\b/.test(combinedUpper)) {
    return { category: 'Form168', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 130') || /\bFORM[\s-]*130\b/.test(combinedUpper)) {
    return { category: 'Form130', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 131') || /\bFORM[\s-]*131\b/.test(combinedUpper)) {
    return { category: 'Form131', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 132') || /\bFORM[\s-]*132\b/.test(combinedUpper)) {
    return { category: 'Form132', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 133') || /\bFORM[\s-]*133\b/.test(combinedUpper)) {
    return { category: 'Form133', confidence: 'High' };
  }
  if (combinedUpper.includes('JUSTIFICATION REPORT') || (combinedUpper.includes('SHORT DEDUCTION') && combinedUpper.includes('234E'))) {
    return { category: 'JustificationReport', confidence: 'High' };
  }
  if (combinedUpper.includes('CONSOLIDATED STATEMENT') || combinedUpper.includes('CONSOLIDATED FILE')) {
    return { category: 'ConsolidatedFile', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 138') || /\bFORM[\s-]*138\b/.test(combinedUpper)) {
    return { category: 'Form138', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 140') || /\bFORM[\s-]*140\b/.test(combinedUpper)) {
    return { category: 'Form140', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 141') || /\bFORM[\s-]*141\b/.test(combinedUpper)) {
    return { category: 'Form141', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 142') || /\bFORM[\s-]*142\b/.test(combinedUpper)) {
    return { category: 'Form142', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 143') || /\bFORM[\s-]*143\b/.test(combinedUpper)) {
    return { category: 'Form143', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM NO. 144') || /\bFORM[\s-]*144\b/.test(combinedUpper)) {
    return { category: 'Form144', confidence: 'High' };
  }

  // 2B. Statutory Portal & Certificate Content Signatures
  if (
    combinedUpper.includes('FORM NO. 16A') ||
    combinedUpper.includes('FORM 16A') ||
    (combinedUpper.includes('CERTIFICATE UNDER SECTION 203') &&
      (combinedUpper.includes('DEDUCTEE') || combinedUpper.includes('QUARTER') || combinedUpper.includes('NON-SALARY')) &&
      !combinedUpper.includes('GROSS SALARY') &&
      !combinedUpper.includes('17(1)'))
  ) {
    return { category: 'Form16A', confidence: 'High' };
  }

  if (
    combinedUpper.includes('FORM NO. 16') ||
    /\bFORM[\s-]*16\b/.test(combinedUpper) ||
    (combinedUpper.includes('CERTIFICATE UNDER SECTION 203') &&
      (combinedUpper.includes('SALARY') || combinedUpper.includes('17(1)') || combinedUpper.includes('PART B')))
  ) {
    return { category: 'Form16', confidence: 'High' };
  }

  if (
    combinedUpper.includes('TAXPAYER INFORMATION SUMMARY') ||
    (/\bTIS\b/.test(combinedUpper) &&
      (combinedUpper.includes('PROCESSED VALUE') ||
        combinedUpper.includes('DERIVED VALUE') ||
        combinedUpper.includes('INFORMATION CATEGORY')))
  ) {
    return { category: 'TIS', confidence: 'High' };
  }

  if (
    combinedUpper.includes('ANNUAL INFORMATION STATEMENT') ||
    (/\bAIS\b/.test(combinedUpper) &&
      (combinedUpper.includes('SFT-') ||
        combinedUpper.includes('TAXPAYER') ||
        combinedUpper.includes('FEEDBACK') ||
        combinedUpper.includes('REPORTED VALUE')))
  ) {
    return { category: 'AIS', confidence: 'High' };
  }

  if (
    combinedUpper.includes('FORM 26AS') ||
    combinedUpper.includes('ANNUAL TAX STATEMENT') ||
    combinedUpper.includes('TRACES') ||
    (combinedUpper.includes('BOOKING STATUS') && combinedUpper.includes('DEDUCTOR')) ||
    (params.text.includes('^') && TAN_REGEX.test(combinedUpper))
  ) {
    return { category: 'Form26AS', confidence: 'High' };
  }

  if (combinedUpper.includes('FORM NO. 3CD') || combinedUpper.includes('TAX AUDIT REPORT')) {
    return { category: 'Audit3CD', confidence: 'High' };
  }

  if (
    combinedUpper.includes('PERMANENT ACCOUNT NUMBER') ||
    (combinedUpper.includes('INCOME TAX DEPARTMENT') &&
      !combinedUpper.includes('ACKNOWLEDGEMENT') &&
      !combinedUpper.includes('ANNUAL TAX STATEMENT') &&
      !combinedUpper.includes('CHALLAN'))
  ) {
    return { category: 'PANCard', confidence: 'High' };
  }

  if (
    combinedUpper.includes('ITR-V') ||
    combinedUpper.includes('INDIAN INCOME TAX RETURN') ||
    combinedUpper.includes('ACKNOWLEDGEMENT NUMBER') ||
    /\bITR[-\s]?[1-7U]\b/.test(combinedUpper)
  ) {
    return {
      category: combinedUpper.includes('ACK') || combinedUpper.includes('FILED') ? 'FiledITR' : 'PrefilledITR',
      confidence: 'High',
    };
  }

  // 3. Supporting Income & Deduction Document Content Signatures
  if (
    /CHALLAN\s*(?:NO\.?\s*)?280|ITNS\s*280|CHALLAN\s*IDENTIFICATION\s*NUMBER|\bOLTAS\b|SELF[\s-]*ASSESSMENT\s*TAX\s*CHALLAN|ADVANCE\s*TAX\s*CHALLAN/.test(
      combinedUpper
    )
  ) {
    return { category: 'TaxChallan', confidence: 'High' };
  }

  if (
    /CAPITAL\s*GAIN|REALIZED\s*(?:GAIN|PROFIT|LOSS)|MUTUAL\s*FUND\s*(?:STATEMENT|P&L)|BROKER\s*(?:P&L|STATEMENT)|DEMAT|CDSL|NSDL|\bSTCG\b|\bLTCG\b/.test(
      combinedUpper
    )
  ) {
    return { category: 'CapitalGainsStatement', confidence: 'High' };
  }

  if (
    /INTEREST\s*CERTIFICATE|PROVISIONAL\s*INTEREST|HOUSING\s*LOAN\s*INTEREST|HOME\s*LOAN\s*INTEREST|SAVINGS\s*(?:BANK\s*)?INTEREST\s*(?:STATEMENT|CERTIFICATE)|FD\s*INTEREST\s*CERTIFICATE|DIVIDEND\s*(?:STATEMENT|WARRANT)/.test(
      combinedUpper
    )
  ) {
    return { category: 'InterestCertificate', confidence: 'High' };
  }

  if (/FORM\s*67|FOREIGN\s*TAX\s*CREDIT|SECTION\s*90\/91|OVERSEAS\s*INCOME|DTAA\s*RELIEF/.test(combinedUpper)) {
    return { category: 'ForeignIncomeFTC', confidence: 'High' };
  }

  if (
    /\bPAYSLIP\b|PAY\s*SLIP|SALARY\s*SLIP|BASIC\s*PAY.*HRA|EARNINGS.*DEDUCTIONS.*NET\s*PAY/.test(combinedUpper)
  ) {
    return { category: 'SalarySlip', confidence: 'High' };
  }

  if (
    /DONATION\s*RECEIPT.*80G|CERTIFICATE\s*U\/S\s*80G|MEDICLAIM\s*PREMIUM|80D\s*RECEIPT|80C\s*(?:INVESTMENT|PROOF)|PPF\s*PASSBOOK|RENT\s*RECEIPT.*HRA/.test(
      combinedUpper
    )
  ) {
    return { category: 'InvestmentProof', confidence: 'High' };
  }

  if (
    combinedUpper.includes('ACCOUNT STATEMENT') ||
    (combinedUpper.includes('OPENING BALANCE') && combinedUpper.includes('CLOSING BALANCE')) ||
    ((combinedUpper.includes('DEBIT') || combinedUpper.includes('WITHDRAWAL')) &&
      (combinedUpper.includes('CREDIT') || combinedUpper.includes('DEPOSIT')) &&
      (combinedUpper.includes('NARRATION') || combinedUpper.includes('PARTICULARS') || combinedUpper.includes('IFSC')))
  ) {
    return { category: 'BankStatement', confidence: 'High' };
  }

  if (combinedUpper.includes('GSTR-1') || combinedUpper.includes('GSTR1') || obj?.b2b) {
    return { category: 'GSTR1', confidence: 'High' };
  }
  if (combinedUpper.includes('GSTR-2B') || combinedUpper.includes('GSTR2B') || obj?.data?.docdata) {
    return { category: 'GSTR2B', confidence: 'High' };
  }
  if (combinedUpper.includes('GSTR-3B') || combinedUpper.includes('GSTR3B') || obj?.sup_details) {
    return { category: 'GSTR3B', confidence: 'High' };
  }
  if (combinedUpper.includes('GSTR-9') || combinedUpper.includes('GSTR9')) {
    return { category: 'GSTR9', confidence: 'High' };
  }
  if (combinedUpper.includes('REG-06') || combinedUpper.includes('GST REGISTRATION')) {
    return { category: 'GSTRegistration', confidence: 'High' };
  }
  if ((combinedUpper.includes('E-INVOICE') || combinedUpper.includes('IRN')) && GSTIN_REGEX.test(combinedUpper)) {
    return { category: 'EInvoice', confidence: 'High' };
  }
  if (combinedUpper.includes('E-WAY BILL') || combinedUpper.includes('EWAY BILL')) {
    return { category: 'EWayBill', confidence: 'High' };
  }
  if (combinedUpper.includes('PMT-06') || combinedUpper.includes('GST CHALLAN')) {
    return { category: 'GSTChallan', confidence: 'High' };
  }
  if (combinedUpper.includes('GSTR-') || combinedUpper.includes('GOODS AND SERVICES TAX')) {
    return { category: 'GSTStatement', confidence: 'Medium' };
  }
  if (combinedUpper.includes('FORM 197') || combinedUpper.includes('LOWER DEDUCTION CERTIFICATE') || /\bLDC\b/.test(combinedUpper)) {
    return { category: 'LdcCertificate', confidence: 'High' };
  }
  if (combinedUpper.includes('FORM 24Q') || combinedUpper.includes('FORM 26Q') || combinedUpper.includes('FORM 27Q') || combinedUpper.includes('27EQ') || combinedUpper.includes('FVU')) {
    return { category: 'TdsFvuReturn', confidence: 'High' };
  }
  if (combinedUpper.includes('TRIAL BALANCE')) {
    return { category: 'TrialBalance', confidence: 'High' };
  }
  if (combinedUpper.includes('TALLY') || combinedUpper.includes('VOUCHER') || combinedUpper.includes('DAY BOOK')) {
    return { category: 'TallyXmlErp', confidence: 'High' };
  }
  if (combinedUpper.includes('FIXED ASSET') || combinedUpper.includes('DEPRECIATION SCHEDULE')) {
    return { category: 'FixedAssetRegister', confidence: 'High' };
  }
  if (combinedUpper.includes('LOAN SCHEDULE') || combinedUpper.includes('AMORTIZATION SCHEDULE')) {
    return { category: 'LoanSchedule', confidence: 'High' };
  }
  if (combinedUpper.includes('PROFIT AND LOSS') || combinedUpper.includes('PROFIT & LOSS') || combinedUpper.includes('BALANCE SHEET')) {
    return { category: 'FinancialStatements', confidence: 'High' };
  }
  if (combinedUpper.includes('PARTNERSHIP DEED') || combinedUpper.includes('LLP AGREEMENT')) {
    return { category: 'PartnershipDeed', confidence: 'High' };
  }
  if (combinedUpper.includes('AOC-4') || combinedUpper.includes('MGT-7') || combinedUpper.includes('MINISTRY OF CORPORATE AFFAIRS') || combinedUpper.includes('ROC FILING')) {
    return { category: 'McaRocFiling', confidence: 'High' };
  }
  if (combinedUpper.includes('SHAREHOLDING') || combinedUpper.includes('REGISTER OF MEMBERS')) {
    return { category: 'ShareholdingRegister', confidence: 'High' };
  }
  if (combinedUpper.includes('PAYROLL REGISTER') || (combinedUpper.includes('EPF') && combinedUpper.includes('ESIC') && combinedUpper.includes('GROSS PAY'))) {
    return { category: 'PayrollRegister', confidence: 'High' };
  }

  // 4. Filename heuristic fallback
  if (lowerName.includes('168')) return { category: 'Form168', confidence: 'Medium' };
  if (lowerName.includes('130')) return { category: 'Form130', confidence: 'Medium' };
  if (lowerName.includes('131')) return { category: 'Form131', confidence: 'Medium' };
  if (lowerName.includes('132')) return { category: 'Form132', confidence: 'Medium' };
  if (lowerName.includes('133')) return { category: 'Form133', confidence: 'Medium' };
  if (lowerName.includes('justif')) return { category: 'JustificationReport', confidence: 'Medium' };
  if (lowerName.includes('conso')) return { category: 'ConsolidatedFile', confidence: 'Medium' };
  if (lowerName.includes('26as') || lowerName.includes('traces')) return { category: 'Form26AS', confidence: 'Medium' };
  if (lowerName.includes('tis')) return { category: 'TIS', confidence: 'Medium' };
  if (lowerName.includes('ais')) return { category: 'AIS', confidence: 'Medium' };
  if (lowerName.includes('16a')) return { category: 'Form16A', confidence: 'Medium' };
  if (lowerName.includes('form16') || lowerName.includes('form_16') || lowerName.includes('f16')) return { category: 'Form16', confidence: 'Medium' };
  if (lowerName.includes('challan') || lowerName.includes('280')) return { category: 'TaxChallan', confidence: 'Medium' };
  if (lowerName.includes('capital') || lowerName.includes('broker') || lowerName.includes('mutual') || lowerName.includes('demat')) {
    return { category: 'CapitalGainsStatement', confidence: 'Medium' };
  }
  if (lowerName.includes('interest') || lowerName.includes('dividend')) return { category: 'InterestCertificate', confidence: 'Medium' };
  if (lowerName.includes('payslip') || lowerName.includes('salary_slip')) return { category: 'SalarySlip', confidence: 'Medium' };
  if (lowerName.includes('payroll')) return { category: 'PayrollRegister', confidence: 'Medium' };
  if (lowerName.includes('80g') || lowerName.includes('80c') || lowerName.includes('80d') || lowerName.includes('rent_receipt')) {
    return { category: 'InvestmentProof', confidence: 'Medium' };
  }
  if (lowerName.includes('form67') || lowerName.includes('foreign') || lowerName.includes('ftc')) {
    return { category: 'ForeignIncomeFTC', confidence: 'Medium' };
  }
  if (lowerName.includes('gstr1') || lowerName.includes('gstr-1')) return { category: 'GSTR1', confidence: 'Medium' };
  if (lowerName.includes('gstr2b') || lowerName.includes('gstr-2b')) return { category: 'GSTR2B', confidence: 'Medium' };
  if (lowerName.includes('gstr3b') || lowerName.includes('gstr-3b')) return { category: 'GSTR3B', confidence: 'Medium' };
  if (lowerName.includes('gstr9') || lowerName.includes('gstr-9')) return { category: 'GSTR9', confidence: 'Medium' };
  if (lowerName.includes('trial_bal') || lowerName.includes('trialbal') || lowerName.includes('tb_')) return { category: 'TrialBalance', confidence: 'Medium' };
  if (lowerName.includes('tally') || lowerName.includes('ledger')) return { category: 'TallyXmlErp', confidence: 'Medium' };
  if (lowerName.includes('balance_sheet') || lowerName.includes('pnl') || lowerName.includes('p&l')) return { category: 'FinancialStatements', confidence: 'Medium' };
  if (lowerName.includes('fixed_asset')) return { category: 'FixedAssetRegister', confidence: 'Medium' };
  if (lowerName.includes('deed') || lowerName.includes('llp_agree')) return { category: 'PartnershipDeed', confidence: 'Medium' };
  if (lowerName.includes('aoc4') || lowerName.includes('mgt7') || lowerName.includes('roc')) return { category: 'McaRocFiling', confidence: 'Medium' };
  if (lowerName.includes('ldc') || lowerName.includes('197')) return { category: 'LdcCertificate', confidence: 'Medium' };
  if (lowerName.includes('fvu') || lowerName.includes('24q') || lowerName.includes('26q') || lowerName.includes('27q')) return { category: 'TdsFvuReturn', confidence: 'Medium' };
  if (lowerName.includes('bank') || lowerName.includes('stmt') || lowerName.includes('statement')) return { category: 'BankStatement', confidence: 'Medium' };
  if (lowerName.includes('pan')) return { category: 'PANCard', confidence: 'Medium' };
  if (lowerName.includes('3cd')) return { category: 'Audit3CD', confidence: 'Medium' };
  if (lowerName.includes('gst')) return { category: 'GSTStatement', confidence: 'Medium' };
  if (lowerName.includes('itr') || lowerName.includes('prefill')) return { category: 'PrefilledITR', confidence: 'Medium' };

  return { category: 'Other', confidence: 'Low' };
}

/**
 * Adaptive AIS Parser (handles JSON + PDF/TXT/Excel/HTML tables), keeping Reported,
 * Modified and Taxpayer Feedback cleanly separate.
 */
export function parseAisAdaptive(params: {
  jsonObj?: Record<string, any> | null;
  text?: string;
  tables?: DocumentExtractedTable[];
}): { aisExtract: DocumentAisExtract; financials: DocumentExtractedFinancialSummary } {
  const lines: DocumentAisCategoryLine[] = [];
  let pan: string | null = null;
  let taxpayerName: string | null = null;
  let ay: string | null = null;
  let fy: string | null = null;
  let partBFeedbackStatus: string | null = null;

  let rootSalary: NullableFinancial = null;
  let rootInterest: NullableFinancial = null;
  let rootDividend: NullableFinancial = null;
  let rootTdsTotal: NullableFinancial = null;
  let rootReportedTotal: NullableFinancial = null;
  let explicitSftCount: number | null = null;
  let explicitTdsCount: number | null = null;

  if (params.jsonObj) {
    const obj = params.jsonObj;
    const root = obj.aisData || obj.AIS || obj;
    const taxpayerInfo = root.taxpayerInfo || obj.taxpayerInfo || root.assessee || obj.assessee || {};
    pan =
      String(root.pan || obj.pan || taxpayerInfo.pan || taxpayerInfo.PAN || '')
        .trim()
        .toUpperCase() || null;
    taxpayerName =
      String(
        root.taxpayerName ||
          root.nameOfAssessee ||
          root.assesseeName ||
          root.name ||
          obj.taxpayerName ||
          obj.nameOfAssessee ||
          obj.name ||
          taxpayerInfo.name ||
          taxpayerInfo.taxpayerName ||
          ''
      ).trim() || null;

    const yp = normalizeYearPairShared(
      root.ay || root.assessmentYear || obj.ay || obj.assessmentYear || null,
      root.fy || root.financialYear || root.taxYear || obj.fy || obj.financialYear || null
    );
    ay = yp.ay;
    fy = yp.fy;
    partBFeedbackStatus = root.partBFeedbackStatus || null;

    const pushLines = (arr: unknown, defaultCat: string) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const reportedAmount = firstNum(
          item.reportedValue,
          item.reportedAmount,
          item.amountPaid,
          item.amount,
          item.grossAmount,
          item.value,
          item.transactionAmount
        );
        const modifiedAmount = firstNum(item.modifiedValue, item.modifiedAmount, item.revisedValue);
        const processedAmount = firstNum(item.processedValue, item.acceptedValue, item.derivedValue);
        const tdsOrTcsAmount = firstNum(item.tdsAmount, item.tcsAmount, item.tdsDeducted, item.taxDeducted, item.tds);
        lines.push({
          id: `ais-${uid()}`,
          category: String(item.category || item.infoCategory || defaultCat),
          informationCode: item.informationCode || item.infoCode || item.sftCode || item.sectionCode || undefined,
          description: String(
            item.description || item.informationDescription || item.nature || item.infoType || defaultCat
          ),
          sourceName: String(
            item.sourceName || item.deductorName || item.reportingEntity || item.employerName || 'Reported Entity'
          ),
          sourceTanOrPan: item.tan || item.deductorTan || item.reportingEntityPan || item.pan || undefined,
          reportedAmount,
          modifiedAmount,
          processedAmount,
          tdsOrTcsAmount,
          dateOfPaymentOrTxn: item.date || item.transactionDate || item.dateOfCredit || undefined,
          taxpayerFeedback: item.feedback || item.taxpayerFeedback || undefined,
          feedbackStatus: item.feedbackStatus || item.status || undefined,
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

    rootSalary = firstNum(root.Salary, root.salary, root.salaryIncome, obj.Salary, obj.salary);
    rootInterest = firstNum(root.Interest, root.interest, root.interestIncome, obj.Interest, obj.interest);
    rootDividend = firstNum(root.Dividend, root.dividend, root.dividendIncome, obj.Dividend, obj.dividend);
    rootTdsTotal = firstNum(
      root.TdsTotal,
      root.tdsTotal,
      root.totalTdsTcs,
      root.tdsTcsSummary?.totalTdsDeposited,
      root.tdsTcsSummary?.totalTds,
      obj.TdsTotal,
      obj.tdsTotal
    );
    rootReportedTotal = firstNum(root.totalReportedGross, root.totalIncome, obj.totalReportedGross);
    if (Array.isArray(root.sftDetails)) explicitSftCount = root.sftDetails.length;
    else if (Array.isArray(root.sftInformation)) explicitSftCount = root.sftInformation.length;
    if (Array.isArray(root.tdsTcsDetails)) explicitTdsCount = root.tdsTcsDetails.length;
  } else {
    const text = params.text || '';
    pan = extractPan(text);
    const yp = extractYearMetaFromText(text);
    ay = yp.ay;
    fy = yp.fy;
    taxpayerName =
      text.match(/(?:Name\s+of\s+(?:the\s+)?(?:Assessee|Taxpayer)|Taxpayer\s+Name)\s*[:\-|]\s*([A-Za-z0-9 .&()'-]{3,80})/i)?.[1]?.trim() ||
      null;

    // 1. Parse structured tables if present (HTML/Excel/CSV/DOCX)
    for (const tbl of params.tables || []) {
      const colMap = mapSpreadsheetHeadersToSemanticFields(tbl.headers);
      if (colMap.grossAmount < 0 && colMap.reportedValue < 0) continue;
      for (const r of tbl.rows) {
        const desc =
          (colMap.description >= 0 ? r[colMap.description] : '') ||
          r.find((c) => /[A-Za-z]{4,}/.test(c)) ||
          'AIS Entry';
        const src = (colMap.reportingEntity >= 0 ? r[colMap.reportingEntity] : '') || 'Reported Entity';
        const code = colMap.infoCode >= 0 ? r[colMap.infoCode] : colMap.section >= 0 ? r[colMap.section] : undefined;
        const rep = firstNum(
          colMap.reportedValue >= 0 ? r[colMap.reportedValue] : null,
          colMap.grossAmount >= 0 ? r[colMap.grossAmount] : null
        );
        const mod = colMap.modifiedValue >= 0 ? parseNumStrict(r[colMap.modifiedValue]) : null;
        const proc = colMap.processedValue >= 0 ? parseNumStrict(r[colMap.processedValue]) : null;
        const tds = firstNum(
          colMap.tdsDeducted >= 0 ? r[colMap.tdsDeducted] : null,
          colMap.tdsDeposited >= 0 ? r[colMap.tdsDeposited] : null
        );
        if (rep !== null || tds !== null) {
          lines.push({
            id: `ais-tbl-${uid()}`,
            category: /sft/i.test(`${code || ''} ${desc}`) ? 'SFT Information' : 'AIS / TDS Information',
            informationCode: code || undefined,
            description: desc,
            sourceName: src,
            sourceTanOrPan:
              (colMap.tan >= 0 ? r[colMap.tan] : '') || (colMap.pan >= 0 ? r[colMap.pan] : '') || undefined,
            reportedAmount: rep,
            modifiedAmount: mod,
            processedAmount: proc,
            tdsOrTcsAmount: tds,
            dateOfPaymentOrTxn: colMap.date >= 0 ? r[colMap.date] : undefined,
            feedbackStatus: colMap.status >= 0 ? r[colMap.status] : undefined,
            statusTag: colMap.status >= 0 && r[colMap.status] ? r[colMap.status] : 'Reported',
          });
        }
      }
    }

    // 2. Parse AIS text / PDF lines (SFT-xxx, TDS-194x, Dividend, Interest, Salary, Securities)
    if (lines.length === 0) {
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.length < 8) continue;
        const codeM = line.match(/\b(SFT-\d{3}(?:\([A-Z]\))?|TDS-\d{3}[A-Z]?|TCS-\d{3}[A-Z]?|19[23456][A-Z]{0,2}|206C)\b/i);
        const hasKeyword = /interest|dividend|salary|mutual\s*fund|equity|shares|rent|professional|contract|sft-|tds|securities/i.test(line);
        if (!codeM && !hasKeyword) continue;

        const nums = [...line.matchAll(/(?:₹|INR|Rs\.?\s*)?([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.\d{1,2})?|\d{4,}(?:\.\d{1,2})?)/gi)]
          .map((m) => parseNumStrict(m[1]))
          .filter((n): n is number => n !== null);
        const secNum = codeM ? Number(codeM[1].replace(/\D/g, '')) : -1;
        const amts = nums.filter((n) => n !== secNum && n < 1e12);
        if (amts.length === 0) continue;

        const tanOrPan = extractTan(line) || extractPan(line) || undefined;
        const dateM = line.match(/\b(\d{2}[/-]\d{2}[/-]\d{4}|\d{4}-\d{2}-\d{2})\b/)?.[1];
        const feedbackM = line.match(/\b(Accepted|Information\s+is\s+denied|Partially\s+correct|Pending|Modified|Reported)\b/i)?.[1];
        const descClean = line
          .replace(codeM?.[0] || '', '')
          .replace(tanOrPan || '', '')
          .replace(dateM || '', '')
          .replace(/(?:₹|INR|Rs\.?)\s*[0-9,.]+/gi, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 140);

        lines.push({
          id: `ais-txt-${uid()}`,
          category: /SFT/i.test(codeM?.[1] || '') ? 'SFT Information' : 'TDS / TCS Information',
          informationCode: codeM?.[1]?.toUpperCase(),
          description: descClean || line.slice(0, 120),
          sourceName: line.split(/\|+|\s{2,}/)[1]?.trim() || 'Reported Source',
          sourceTanOrPan: tanOrPan,
          reportedAmount: amts[0],
          modifiedAmount: amts.length >= 3 ? amts[1] : null,
          processedAmount: null,
          tdsOrTcsAmount: /19[23456]|TDS|TCS/i.test(line) && amts.length >= 2 ? amts[amts.length - 1] : null,
          dateOfPaymentOrTxn: dateM,
          feedbackStatus: feedbackM || undefined,
          statusTag: feedbackM || 'Reported',
        });
      }
    }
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

  const salaryReported = firstNum(
    rootSalary,
    sumMatching((l) => /salary|192\b/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`))
  );
  const interestReported = firstNum(
    rootInterest,
    sumMatching((l) => /interest|\bint\b|194a|sft-005|sft-016|savings/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`))
  );
  const dividendReported = firstNum(
    rootDividend,
    sumMatching((l) => /dividend|194\b/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`))
  );
  const securitiesReported = sumMatching((l) =>
    /securit|mutual fund|equity|sft-017|capital/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`)
  );
  const gstTurnoverReported = sumMatching((l) => /gst|turnover|gstr/i.test(`${l.category} ${l.description}`));

  let totalTdsTcs = rootTdsTotal;
  if (totalTdsTcs === null && lines.length > 0) {
    const tdsNums = lines.map((l) => l.tdsOrTcsAmount).filter((x): x is number => x !== null);
    if (tdsNums.length > 0) totalTdsTcs = tdsNums.reduce((a, b) => a + b, 0);
  }

  let totalReportedGross = rootReportedTotal;
  if (totalReportedGross === null && lines.length > 0) {
    const repNums = lines.map((l) => l.reportedAmount).filter((x): x is number => x !== null);
    if (repNums.length > 0) totalReportedGross = repNums.reduce((a, b) => a + b, 0);
  }
  const modNums = lines.map((l) => l.modifiedAmount).filter((x): x is number => x !== null && x !== undefined);
  const totalModifiedGross = modNums.length > 0 ? modNums.reduce((a, b) => a + b, 0) : null;

  const financials = emptySummary();
  financials.salaryIncome = salaryReported;
  financials.interestIncome = interestReported;
  financials.dividendIncome = dividendReported;
  financials.otherSourcesIncome =
    interestReported !== null || dividendReported !== null ? (interestReported || 0) + (dividendReported || 0) : null;
  financials.capitalGainsIncome = securitiesReported;
  financials.grossTotalIncome = totalReportedGross;
  financials.tdsAmount = totalTdsTcs;
  financials.totalTaxPaidOrCredit = totalTdsTcs;

  return {
    aisExtract: {
      taxpayerName,
      pan,
      ay,
      fy,
      partBFeedbackStatus,
      sftCount: explicitSftCount ?? lines.filter((l) => /sft/i.test(`${l.category} ${l.informationCode || ''}`)).length,
      tdsTcsCount: explicitTdsCount ?? lines.filter((l) => /tds|tcs|192|194/i.test(`${l.category} ${l.informationCode || ''}`)).length,
      totalReportedGross,
      totalModifiedGross,
      totalTdsTcs,
      salaryReported,
      interestReported,
      dividendReported,
      securitiesReported,
      gstTurnoverReported,
      lines,
    },
    financials,
  };
}

/**
 * Adaptive TIS Parser preserving Processed vs Derived vs Reported vs Modified values.
 */
export function parseTisAdaptive(params: {
  jsonObj?: Record<string, any> | null;
  text?: string;
  tables?: DocumentExtractedTable[];
}): { tisExtract: DocumentTisExtract; financials: DocumentExtractedFinancialSummary } {
  let pan: string | null = null;
  let taxpayerName: string | null = null;
  let ay: string | null = null;
  let fy: string | null = null;
  let taxYear: string | null = null;
  const categories: DocumentTisExtract['categories'] = [];

  let rootSal: NullableFinancial = null;
  let rootInt: NullableFinancial = null;
  let rootDiv: NullableFinancial = null;
  let rootBiz: NullableFinancial = null;
  let rootCg: NullableFinancial = null;
  let rootOther: NullableFinancial = null;
  let rootProcTotal: NullableFinancial = null;
  let rootDerTotal: NullableFinancial = null;

  if (params.jsonObj) {
    const obj = params.jsonObj;
    const root = obj.TIS || obj.tisSummary || obj;
    const taxpayerInfo = root.taxpayerInfo || obj.taxpayerInfo || {};
    pan = String(root.pan || obj.pan || taxpayerInfo.pan || '').trim().toUpperCase() || null;
    taxpayerName = String(root.taxpayerName || root.name || taxpayerInfo.name || '').trim() || null;
    const yp = normalizeYearPairShared(
      root.ay || root.assessmentYear || obj.ay || null,
      root.fy || root.financialYear || root.taxYear || obj.fy || null
    );
    ay = yp.ay;
    fy = yp.fy;
    taxYear = yp.taxYear;

    const rawCats = Array.isArray(root.tisCategories)
      ? root.tisCategories
      : Array.isArray(root.categories)
      ? root.categories
      : Array.isArray(obj.tisCategories)
      ? obj.tisCategories
      : [];

    for (const c of rawCats) {
      const rep = firstNum(c.reportedValue, c.processedBySystem, c.amount);
      const proc = firstNum(c.processedValue, c.processedBySystem, c.acceptedValue);
      const der = firstNum(c.derivedValue, c.acceptedValue);
      const mod = firstNum(c.modifiedValue, c.acceptedValue);
      const acc = firstNum(c.acceptedValue, der, mod, proc, rep);
      categories.push({
        category: String(c.category || c.description || c.head || 'Income Category'),
        informationSource: c.informationSource || c.source || undefined,
        description: c.description || undefined,
        reportedValue: rep,
        processedValue: proc,
        derivedValue: der,
        modifiedValue: mod,
        acceptedValue: acc,
      });
    }

    rootSal = firstNum(root.salary, root.salaryProcessed);
    rootInt = firstNum(root.interest, root.interestProcessed);
    rootDiv = firstNum(root.dividend, root.dividendProcessed);
    rootBiz = firstNum(root.business, root.businessProcessed);
    rootCg = firstNum(root.capitalGains);
    rootOther = firstNum(root.otherIncome);
    rootProcTotal = firstNum(root.processedTotalIncome, root.totalIncome);
    rootDerTotal = firstNum(root.derivedTotalIncome);
  } else {
    const text = params.text || '';
    pan = extractPan(text);
    const yp = extractYearMetaFromText(text);
    ay = yp.ay;
    fy = yp.fy;
    taxpayerName =
      text.match(/(?:Name\s+of\s+(?:the\s+)?(?:Assessee|Taxpayer)|Taxpayer\s+Name)\s*[:\-|]\s*([A-Za-z0-9 .&()'-]{3,80})/i)?.[1]?.trim() ||
      null;

    for (const tbl of params.tables || []) {
      const map = mapSpreadsheetHeadersToSemanticFields(tbl.headers);
      if (map.processedValue < 0 && map.derivedValue < 0 && map.reportedValue < 0) continue;
      for (const r of tbl.rows) {
        const cat = (map.description >= 0 ? r[map.description] : r[0]) || 'TIS Category';
        const rep = map.reportedValue >= 0 ? parseNumStrict(r[map.reportedValue]) : null;
        const proc = map.processedValue >= 0 ? parseNumStrict(r[map.processedValue]) : null;
        const der = map.derivedValue >= 0 ? parseNumStrict(r[map.derivedValue]) : null;
        const mod = map.modifiedValue >= 0 ? parseNumStrict(r[map.modifiedValue]) : null;
        const acc = firstNum(der, mod, proc, rep);
        if (acc !== null || rep !== null) {
          categories.push({
            category: cat,
            informationSource: map.reportingEntity >= 0 ? r[map.reportingEntity] : undefined,
            reportedValue: rep,
            processedValue: proc,
            derivedValue: der,
            modifiedValue: mod,
            acceptedValue: acc,
          });
        }
      }
    }

    if (categories.length === 0) {
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!/salary|interest|dividend|business|capital|rent|other/i.test(line)) continue;
        const nums = [...line.matchAll(/(?:₹|INR|Rs\.?\s*)?([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.\d{1,2})?|\d{3,}(?:\.\d{1,2})?)/gi)]
          .map((m) => parseNumStrict(m[1]))
          .filter((n): n is number => n !== null);
        if (nums.length === 0) continue;
        const catLabel = line.replace(/(?:₹|INR|Rs\.?\s*)?[0-9,]+(?:\.\d+)?/gi, '').replace(/\s+/g, ' ').trim();
        categories.push({
          category: catLabel || 'Income Category',
          reportedValue: nums[0],
          processedValue: nums[1] ?? nums[0],
          derivedValue: nums[2] ?? nums[1] ?? nums[0],
          modifiedValue: null,
          acceptedValue: nums[2] ?? nums[1] ?? nums[0],
        });
      }
    }
  }

  const findCat = (re: RegExp): NullableFinancial => {
    const m = categories.find((c) => re.test(c.category));
    return m ? m.derivedValue ?? m.acceptedValue ?? m.processedValue ?? m.reportedValue : null;
  };

  const salaryProcessed = firstNum(rootSal, findCat(/salary/i));
  const interestProcessed = firstNum(rootInt, findCat(/interest/i));
  const dividendProcessed = firstNum(rootDiv, findCat(/dividend/i));
  const businessProcessed = firstNum(rootBiz, findCat(/business|profession|44ad/i));
  const capitalGainsProcessed = firstNum(rootCg, findCat(/capital|securities/i));
  const otherIncomeProcessed = firstNum(
    rootOther,
    findCat(/other sources/i),
    interestProcessed !== null || dividendProcessed !== null ? (interestProcessed || 0) + (dividendProcessed || 0) : null
  );

  const catProcSum = categories.length > 0 ? categories.reduce((s, c) => s + (c.processedValue ?? c.reportedValue ?? 0), 0) : null;
  const catDerSum = categories.length > 0 ? categories.reduce((s, c) => s + (c.derivedValue ?? c.acceptedValue ?? 0), 0) : null;

  const processedTotalIncome = firstNum(rootProcTotal, catProcSum, rootDerTotal, catDerSum);
  const derivedTotalIncome = firstNum(rootDerTotal, catDerSum, processedTotalIncome);

  const financials = emptySummary();
  financials.salaryIncome = salaryProcessed;
  financials.interestIncome = interestProcessed;
  financials.dividendIncome = dividendProcessed;
  financials.businessIncome = businessProcessed;
  financials.capitalGainsIncome = capitalGainsProcessed;
  financials.otherSourcesIncome = otherIncomeProcessed;
  financials.grossTotalIncome = derivedTotalIncome ?? processedTotalIncome;
  financials.taxableIncome = derivedTotalIncome ?? processedTotalIncome;

  return {
    tisExtract: {
      taxpayerName,
      pan,
      ay,
      fy,
      taxYear,
      processedTotalIncome,
      derivedTotalIncome,
      salaryProcessed,
      interestProcessed,
      dividendProcessed,
      businessProcessed,
      capitalGainsProcessed,
      otherIncomeProcessed,
      tisVsAisDistinctionNote:
        'TIS displays category-level Processed & Derived values after automated deduplication and taxpayer feedback adjustments, distinct from raw transaction-level AIS reported data.',
      categories,
    },
    financials,
  };
}

/**
 * Adaptive Form 26AS Parser supporting Part A/B/C/D/E across JSON, TRACES Caret TXT,
 * PDF layout lines, Excel/CSV tables, and HTML downloads.
 */
export function parseForm26AsAdaptive(params: {
  text?: string;
  jsonObj?: Record<string, any> | null;
  tables?: DocumentExtractedTable[];
}): { form26AsExtract: DocumentForm26AsExtract; financials: DocumentExtractedFinancialSummary } {
  const partARows: DocumentForm26AsPartARow[] = [];
  const partBCollectorRows: DocumentForm26AsPartARow[] = [];
  const partCChallanRows: DocumentForm26AsPartCRow[] = [];
  const partDRefunds: Array<{ ay: string; mode: string; amount: NullableFinancial; dateIssued?: string }> = [];
  const partESftRows: NonNullable<DocumentForm26AsExtract['partESftRows']> = [];

  let pan: string | null = null;
  let assesseeName: string | null = null;
  let ay: string | null = null;
  let fy: string | null = null;

  if (params.jsonObj) {
    const root = params.jsonObj.form26as || params.jsonObj;
    pan = String(root.pan || root.PAN || '').trim().toUpperCase() || null;
    assesseeName = String(root.assesseeName || root.name || root.taxpayerName || '').trim() || null;
    const yp = normalizeYearPairShared(root.ay || root.assessmentYear || null, root.fy || root.financialYear || null);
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
        bookingDate: r.bookingDate || undefined,
        amountPaidCredited: firstNum(r.amountPaidCredited, r.amountPaid, r.grossAmount, r.amount),
        taxDeducted: firstNum(r.taxDeducted, r.tdsDeducted, r.tds),
        tdsDeposited: firstNum(r.tdsDeposited, r.taxDeposited, r.taxDeducted, r.tds),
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
        bookingDate: b.bookingDate || undefined,
        amountPaidCredited: firstNum(b.amountPaidCredited, b.amountPaid, b.grossAmount, b.amount),
        taxDeducted: firstNum(b.taxCollected, b.tcsCollected, b.tcs),
        tdsDeposited: firstNum(b.tcsDeposited, b.taxDeposited, b.taxCollected, b.tcs),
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
        amountDeposited: firstNum(c.amountDeposited, c.amount),
      });
    }

    const pD = Array.isArray(root.partD) ? root.partD : Array.isArray(root.refunds) ? root.refunds : [];
    for (const d of pD) {
      partDRefunds.push({
        ay: String(d.ay || ay || ''),
        mode: String(d.mode || 'Refund Issued'),
        amount: firstNum(d.amount, d.refundAmount),
        dateIssued: d.dateIssued || undefined,
      });
    }

    const pE = Array.isArray(root.partE) ? root.partE : Array.isArray(root.sft) ? root.sft : [];
    for (const e of pE) {
      partESftRows.push({
        sftCode: String(e.sftCode || 'SFT'),
        description: String(e.description || 'High-Value SFT'),
        reportingEntity: String(e.reportingEntity || 'Filer'),
        transactionDate: e.transactionDate || undefined,
        amount: firstNum(e.amount),
      });
    }
  } else {
    const text = params.text || '';
    pan = extractPan(text);
    const yp = extractYearMetaFromText(text);
    ay = yp.ay;
    fy = yp.fy;
    const nameMatch = text.match(/(?:Name of Assessee|Assessee Name|Name)\s*[:\-|]\s*([A-Za-z0-9 .&()'-]{3,80})/i);
    if (nameMatch) assesseeName = nameMatch[1].trim();

    // 1. Parse HTML/XLSX/DOCX tables if present
    for (const tbl of params.tables || []) {
      const m = mapSpreadsheetHeadersToSemanticFields(tbl.headers);
      const isPartC = /bsr|challan|minor\s*head/i.test(tbl.headers.join(' '));
      const isPartB = /collector|tcs|206c/i.test(`${tbl.sheetOrSectionName} ${tbl.headers.join(' ')}`);

      if (isPartC && m.bsrCode >= 0) {
        for (const r of tbl.rows) {
          const amt = firstNum(m.tdsDeposited >= 0 ? r[m.tdsDeposited] : null, m.grossAmount >= 0 ? r[m.grossAmount] : null);
          if (r[m.bsrCode] || amt !== null) {
            partCChallanRows.push({
              id: `26as-c-tbl-${uid()}`,
              majorHead: '0021',
              minorHead: (m.infoCode >= 0 ? r[m.infoCode] : '') || 'Tax Paid',
              bsrCode: r[m.bsrCode] || '',
              challanDate: m.date >= 0 ? r[m.date] : '',
              challanSerialNo: m.challanSerialNo >= 0 ? r[m.challanSerialNo] : '',
              amountDeposited: amt,
            });
          }
        }
        continue;
      }

      if (m.tan >= 0 || m.tdsDeducted >= 0 || m.tdsDeposited >= 0) {
        for (const r of tbl.rows) {
          const gross = m.grossAmount >= 0 ? parseNumStrict(r[m.grossAmount]) : null;
          const tdsDed = m.tdsDeducted >= 0 ? parseNumStrict(r[m.tdsDeducted]) : null;
          const tdsDep = m.tdsDeposited >= 0 ? parseNumStrict(r[m.tdsDeposited]) : null;
          if (gross === null && tdsDed === null && tdsDep === null) continue;
          const rowObj: DocumentForm26AsPartARow = {
            id: `26as-tbl-${uid()}`,
            deductorName: (m.reportingEntity >= 0 ? r[m.reportingEntity] : '') || 'Deductor',
            deductorTan: ((m.tan >= 0 ? r[m.tan] : '') || '').toUpperCase(),
            sectionCode: (m.section >= 0 ? r[m.section] : '') || (isPartB ? '206C' : '194'),
            transactionDate: m.date >= 0 ? r[m.date] : undefined,
            bookingDate: m.bookingDate >= 0 ? r[m.bookingDate] : undefined,
            amountPaidCredited: gross,
            taxDeducted: tdsDed ?? tdsDep,
            tdsDeposited: tdsDep ?? tdsDed,
            bookingStatus: m.status >= 0 ? r[m.status] : 'F',
          };
          if (isPartB) partBCollectorRows.push(rowObj);
          else partARows.push(rowObj);
        }
      }
    }

    // 2. Parse line-by-line TRACES caret / PDF text when tables weren't already populated
    let activePart: 'A' | 'B' | 'C' | 'D' | 'E' = 'A';
    if (partARows.length === 0 && partCChallanRows.length === 0) {
      for (const rawLine of text.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed) continue;

        if (/\bPART\s*[-–]?\s*B\b|TCS/i.test(trimmed) && !/\bPART\s*[-–]?\s*A\b/i.test(trimmed)) activePart = 'B';
        else if (/\bPART\s*[-–]?\s*C\b|TAX\s*PAID\s*\(OTHER\s*THAN\s*TDS/i.test(trimmed)) activePart = 'C';
        else if (/\bPART\s*[-–]?\s*D\b|PAID\s*REFUND/i.test(trimmed)) activePart = 'D';
        else if (/\bPART\s*[-–]?\s*E\b|SFT\s*TRANSACTIONS/i.test(trimmed)) activePart = 'E';
        else if (/\bPART\s*[-–]?\s*A\b/i.test(trimmed)) activePart = 'A';

        if (trimmed.includes('^')) {
          const parts = trimmed.split('^').map((p) => p.trim());
          const tanFound = parts.find((p) => /^[A-Z]{4}[0-9]{5}[A-Z]$/i.test(p));
          if (tanFound) {
            const tanIdx = parts.indexOf(tanFound);
            const nums = parts
              .slice(tanIdx + 1)
              .map((p) => parseNumStrict(p))
              .filter((n): n is number => n !== null);
            const dateFound = parts.find((p) => /\d{2}[-/][A-Za-z0-9]{2,3}[-/]\d{4}|\d{4}-\d{2}-\d{2}/.test(p));
            const statusFound = parts.find((p) => /^[FUPO]$/.test(p));
            const row: DocumentForm26AsPartARow = {
              id: `26as-caret-${uid()}`,
              deductorName: parts[tanIdx - 1] || parts[0] || 'Deductor',
              deductorTan: tanFound.toUpperCase(),
              sectionCode: parts.find((p) => /^19[23456][A-Z]{0,2}$|^206/i.test(p)) || '194',
              transactionDate: dateFound,
              amountPaidCredited: nums[0] ?? null,
              taxDeducted: nums[1] ?? null,
              tdsDeposited: nums[2] ?? nums[1] ?? null,
              bookingStatus: statusFound || 'F',
            };
            if (activePart === 'B') partBCollectorRows.push(row);
            else partARows.push(row);
            continue;
          }
        }

        const tanM = trimmed.toUpperCase().match(/\b([A-Z]{4}[0-9]{5}[A-Z])\b/);
        if (tanM) {
          const tan = tanM[1];
          const tanPos = trimmed.toUpperCase().indexOf(tan);
          const namePart = trimmed.slice(0, tanPos).replace(/[|,]+$/g, '').replace(/^\d+[.)\s]+/, '').trim();
          const afterTan = trimmed.slice(tanPos + 10);
          const secM = afterTan.match(/\b(19[23456][A-Z]{0,2}|206[A-Z]{0,2}|39[23])\b/i);
          const dates = [...afterTan.matchAll(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2}|\d{2}-[A-Za-z]{3}-\d{4})\b/g)].map(
            (d) => d[1]
          );
          const afterCleaned = afterTan
            .replace(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2}|\d{2}-[A-Za-z]{3}-\d{4})\b/g, ' ')
            .replace(/\b(19[23456][A-Z]{0,2}|206[A-Z]{0,2}|39[23])\b/gi, ' ');
          const rawNums = [...afterCleaned.matchAll(/(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]{3,})(?:\.[0-9]{1,2})?/g)]
            .map((m) => parseNumStrict(m[0]))
            .filter((n): n is number => n !== null);
          const secNum = secM ? Number(secM[1].replace(/\D/g, '')) : -1;
          const amounts = rawNums.filter((n) => n !== secNum);
          if (amounts.length > 0 || namePart) {
            const row: DocumentForm26AsPartARow = {
              id: `26as-ln-${uid()}`,
              deductorName: namePart || 'Deductor',
              deductorTan: tan,
              sectionCode: secM?.[1]?.toUpperCase() || (activePart === 'B' ? '206C' : '194'),
              transactionDate: dates[0],
              bookingDate: dates[1],
              amountPaidCredited: amounts[0] ?? null,
              taxDeducted: amounts[1] ?? amounts[0] ?? null,
              tdsDeposited: amounts[2] ?? amounts[1] ?? amounts[0] ?? null,
              bookingStatus: afterTan.match(/\b([FUPO])\b/)?.[1] || 'F',
            };
            if (activePart === 'B') partBCollectorRows.push(row);
            else partARows.push(row);
            continue;
          }
        }

        if ((activePart === 'C' || /advance\s*tax|self[\s-]*assessment|challan/i.test(trimmed)) && /\b\d{7}\b/.test(trimmed)) {
          const bsrM = trimmed.match(/\b(\d{7})\b/);
          const nums = [...trimmed.matchAll(/(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]{4,})(?:\.[0-9]{1,2})?/g)]
            .map((m) => parseNumStrict(m[0]))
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
            continue;
          }
        }

        if (activePart === 'D' && !/^\s*PART\s*[-–]?\s*D\b/i.test(trimmed)) {
          const refDate = trimmed.match(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\b/)?.[1];
          const refAy = trimmed.match(/\b(20\d{2}-\d{2})\b/)?.[1] || ay || '';
          const cleanedRef = trimmed
            .replace(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\b/g, ' ')
            .replace(/\b(20\d{2}-\d{2})\b/g, ' ');
          const nums = [...cleanedRef.matchAll(/(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]{3,})(?:\.[0-9]{1,2})?/g)]
            .map((m) => parseNumStrict(m[1]))
            .filter((n): n is number => n !== null);
          if (nums.length > 0) {
            const modeText = cleanedRef
              .replace(/(?:Rs\.?|INR|₹)?\s*[0-9,]+(?:\.[0-9]+)?/g, '')
              .replace(/\s+/g, ' ')
              .trim();
            partDRefunds.push({
              ay: refAy,
              mode: modeText || 'Refund Paid',
              amount: nums[nums.length - 1],
              dateIssued: refDate,
            });
            continue;
          }
        }

        if (activePart === 'E' && !/^\s*PART\s*[-–]?\s*E\b/i.test(trimmed)) {
          const sftM = trimmed.match(/\b(SFT-\d{3}(?:\([A-Z]\))?)\b/i);
          const sftDate = trimmed.match(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\b/)?.[1];
          const cleanedSft = trimmed
            .replace(sftM?.[0] || '', ' ')
            .replace(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\b/g, ' ');
          const nums = [...cleanedSft.matchAll(/(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]{3,})(?:\.[0-9]{1,2})?/g)]
            .map((m) => parseNumStrict(m[1]))
            .filter((n): n is number => n !== null);
          if (sftM || nums.length > 0) {
            const descClean = cleanedSft
              .replace(/(?:Rs\.?|INR|₹)?\s*[0-9,]+(?:\.[0-9]+)?/g, '')
              .replace(/\s+/g, ' ')
              .trim();
            partESftRows.push({
              sftCode: sftM ? sftM[1].toUpperCase() : 'SFT',
              description: descClean || 'High-Value SFT Transaction',
              reportingEntity: descClean.split(/\|+|\s{2,}/).slice(-1)[0] || 'Reporting Entity',
              transactionDate: sftDate,
              amount: nums.length > 0 ? nums[nums.length - 1] : null,
            });
            continue;
          }
        }
      }
    }

    if (partARows.length === 0) {
      const tdsSummary = firstNum(
        text.match(/Total\s+(?:Tax\s+Deducted|TDS(?:\s+Deposited)?)\s*[:\-=]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      const grossSummary = firstNum(
        text.match(/Total\s+Amount\s+(?:Paid|Credited)\s*[:\-=]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      if (tdsSummary !== null || grossSummary !== null) {
        partARows.push({
          id: `26as-sum-${uid()}`,
          deductorName: 'Summary Total (Form 26AS)',
          deductorTan: extractTan(text) || 'NOT_AVAILABLE',
          sectionCode: 'ALL',
          amountPaidCredited: grossSummary,
          taxDeducted: tdsSummary,
          tdsDeposited: tdsSummary,
        });
      }
    }
  }

  const totalPartAGross = partARows.some((r) => r.amountPaidCredited !== null)
    ? partARows.reduce((s, r) => s + (r.amountPaidCredited || 0), 0)
    : null;
  const totalTdsDeducted = partARows.some((r) => r.taxDeducted !== null)
    ? partARows.reduce((s, r) => s + (r.taxDeducted || 0), 0)
    : null;
  const totalTdsDeposited = partARows.some((r) => (r.tdsDeposited ?? r.taxDeducted) !== null)
    ? partARows.reduce((s, r) => s + (r.tdsDeposited ?? r.taxDeducted ?? 0), 0)
    : null;
  const totalTcsCollected = partBCollectorRows.some((r) => (r.tdsDeposited ?? r.taxDeducted) !== null)
    ? partBCollectorRows.reduce((s, r) => s + (r.tdsDeposited ?? r.taxDeducted ?? 0), 0)
    : null;
  const totalAdvanceSelfTax = partCChallanRows.some((r) => r.amountDeposited !== null)
    ? partCChallanRows.reduce((s, r) => s + (r.amountDeposited || 0), 0)
    : null;

  const financials = emptySummary();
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
      partESftRows,
      totalPartAGross,
      totalTdsDeducted,
      totalTdsDeposited,
      totalTcsCollected,
      totalAdvanceSelfTax,
    },
    financials,
  };
}

/**
 * Adaptive Form 168 Annual Tax Statement Parser (Income-tax Act, 2025 / Tax Year 2026-27+ / Section 510 & Rule 245)
 * Strictly distinct from Form 26AS (<= AY 2026-27) and from Rule 168 notifications.
 * Extracts TDS, TCS, Advance/Self-Assessment & Regular Assessment Taxes, SFT sources,
 * Pending & Completed Proceedings, Demands & Refunds, Taxpayer Feedback, Missing & Duplicate alerts.
 */
export function parseForm168Adaptive(params: {
  text?: string;
  jsonObj?: Record<string, any> | null;
  tables?: DocumentExtractedTable[];
}): { form168Extract: DocumentForm168Extract; financials: DocumentExtractedFinancialSummary } {
  const base = parseForm26AsAdaptive(params);
  const f26 = base.form26AsExtract;
  const text = params.text || '';
  const root = params.jsonObj ? (params.jsonObj.form168 || params.jsonObj.formNo168 || params.jsonObj) : null;
  const tyMatch = text.match(/(?:Tax\s*Year|T\.?\s*Y\.?)\s*[:\-|]?\s*(20\d{2}\s*[-–/]\s*\d{2,4})/i);
  const resolvedTy = String(root?.taxYear || tyMatch?.[1] || f26.fy || '').replace(/\s+/g, '');
  const taxYear = resolvedTy || null;
  const feedbackMatch = text.match(/Feedback\s*(?:Status|Summary)\s*[:\-]?\s*([A-Za-z0-9 /\-_,.()]{3,80})/i);

  const regularAssessmentTaxes: DocumentForm26AsPartCRow[] = [];
  if (Array.isArray(root?.regularAssessmentTaxes)) {
    for (const r of root.regularAssessmentTaxes) {
      regularAssessmentTaxes.push({
        id: `f168-reg-${uid()}`,
        majorHead: String(r.majorHead || '0021'),
        minorHead: String(r.minorHead || '400 Regular Assessment Tax'),
        bsrCode: String(r.bsrCode || r.bsr || ''),
        challanDate: String(r.depositDate || r.challanDate || r.date || ''),
        challanSerialNo: String(r.challanSerialNo || r.challanNo || ''),
        amountDeposited: parseNumStrict(r.amountDeposited ?? r.amount),
      });
    }
  } else {
    for (const ch of f26.partCChallanRows) {
      if (/400|regular\s*assessment/i.test(`${ch.minorHead} ${ch.majorHead}`)) {
        regularAssessmentTaxes.push(ch);
      }
    }
  }

  const pendingProceedings: NonNullable<DocumentForm168Extract['pendingProceedings']> = [];
  if (Array.isArray(root?.pendingProceedings)) {
    for (const p of root.pendingProceedings) {
      pendingProceedings.push({
        proceedingType: String(p.proceedingType || p.type || p.description || 'Assessment Proceeding'),
        sectionRef: p.sectionRef || p.section ? String(p.sectionRef || p.section) : undefined,
        initiatedDate: p.initiatedDate || p.date ? String(p.initiatedDate || p.date) : undefined,
        status: String(p.status || 'Pending'),
        authority: p.authority ? String(p.authority) : undefined,
      });
    }
  } else {
    const lines = text.split(/\r?\n/);
    for (const l of lines) {
      if (/(?:pending\s+proceeding|scrutiny\s+pending|143\(2\)|148A|notice\s+issued)/i.test(l)) {
        pendingProceedings.push({
          proceedingType: l.trim().slice(0, 120),
          sectionRef: l.match(/\b(?:u\/s|sec(?:tion)?)\s*([0-9A-Z()]+)\b/i)?.[1],
          status: 'Pending',
        });
      }
    }
  }

  const completedProceedings: NonNullable<DocumentForm168Extract['completedProceedings']> = [];
  if (Array.isArray(root?.completedProceedings)) {
    for (const p of root.completedProceedings) {
      completedProceedings.push({
        proceedingType: String(p.proceedingType || p.type || p.description || 'Completed Proceeding'),
        sectionRef: p.sectionRef || p.section ? String(p.sectionRef || p.section) : undefined,
        completionDate: p.completionDate || p.date ? String(p.completionDate || p.date) : undefined,
        outcome: String(p.outcome || p.status || 'Completed'),
      });
    }
  } else {
    const lines = text.split(/\r?\n/);
    for (const l of lines) {
      if (/(?:completed\s+proceeding|intimation\s+u\/s\s*143\(1\)|order\s+passed|assessment\s+completed)/i.test(l)) {
        completedProceedings.push({
          proceedingType: l.trim().slice(0, 120),
          sectionRef: l.match(/\b(?:u\/s|sec(?:tion)?)\s*([0-9A-Z()]+)\b/i)?.[1],
          outcome: 'Completed',
        });
      }
    }
  }

  const reportingSourcesSet = new Set<string>();
  f26.partARows.forEach((r) => {
    if (r.deductorName && r.deductorName !== 'Not Available') reportingSourcesSet.add(`Deductor: ${r.deductorName} (${r.deductorTan || 'TAN N/A'})`);
  });
  (f26.partESftRows || []).forEach((s) => {
    if (s.reportingEntity) reportingSourcesSet.add(`SFT Entity: ${s.reportingEntity}`);
  });

  const duplicateAlerts: string[] = [];
  const seenKey = new Set<string>();
  f26.partARows.forEach((r) => {
    const k = `${r.deductorTan}|${r.sectionCode}|${r.transactionDate || ''}|${r.amountPaidCredited ?? ''}|${r.tdsDeposited ?? ''}`;
    if (seenKey.has(k)) {
      duplicateAlerts.push(`Possible duplicate TDS entry in Form 168: ${r.deductorName} (${r.sectionCode}, ₹${r.tdsDeposited ?? 0})`);
    } else {
      seenKey.add(k);
    }
  });

  const missingInformationFlags: string[] = [];
  if (!f26.pan) missingInformationFlags.push('Taxpayer PAN missing in Form 168 header');
  if (!taxYear) missingInformationFlags.push('Tax Year (e.g., 2026-27) missing in Form 168');
  if (f26.partARows.length === 0 && f26.partCChallanRows.length === 0) {
    missingInformationFlags.push('No TDS or Challan Tax Paid schedules extracted');
  }

  const form168Extract: DocumentForm168Extract = {
    legalFramework: 'Section 510 & Rule 245 (Income-tax Act, 2025)',
    statementTypeLabel: 'Form 168 Annual Tax Statement',
    assesseeName: f26.assesseeName,
    pan: f26.pan,
    taxYear,
    fy: f26.fy || taxYear,
    ay: f26.ay || (taxYear ? ayOf(taxYear) : null),
    feedbackStatus: root?.feedbackStatus ? String(root.feedbackStatus) : feedbackMatch?.[1]?.trim() || null,
    tdsRows: f26.partARows,
    tcsRows: f26.partBCollectorRows,
    taxesPaidRows: f26.partCChallanRows,
    regularAssessmentTaxes,
    sftRows: f26.partESftRows || [],
    demandsRefundsRows: f26.partDRefunds.map((d) => ({
      taxYear: d.ay || taxYear || 'Not Available',
      type: /demand/i.test(d.mode) ? 'Demand' : 'Refund',
      amount: d.amount,
      dateIssued: d.dateIssued,
      status: d.mode,
    })),
    pendingProceedings,
    completedProceedings,
    reportingSources: Array.from(reportingSourcesSet),
    missingInformationFlags,
    duplicateAlerts,
    totalTdsGross: f26.totalPartAGross,
    totalTdsDeposited: f26.totalTdsDeposited,
    totalTcsCollected: f26.totalTcsCollected,
    totalAdvanceSelfTax: f26.totalAdvanceSelfTax,
  };

  return {
    form168Extract,
    financials: base.financials,
  };
}

/**
 * Extracts strictly factual Client Identification & Contact metadata from raw document text / JSON
 * without inventing placeholders or synthetic data.
 */
export function extractClientContactDetails(params: {
  text?: string;
  jsonObj?: Record<string, any> | null;
  pan?: string | null;
  tan?: string | null;
  gstin?: string | null;
  taxpayerName?: string | null;
}): DocumentClientContactExtract {
  const txt = params.text || '';
  const root = params.jsonObj || {};
  const personal =
    root?.ITR?.ITR1?.PersonalInfo ||
    root?.ITR?.ITR2?.PersonalInfo ||
    root?.ITR?.ITR3?.PARTA_GEN1?.PersonalInfo ||
    root?.ITR?.ITR4?.PersonalInfo ||
    root?.PersonalInfo ||
    root?.personalInfo ||
    root?.taxpayerProfile ||
    root?.profile ||
    {};

  const emailM =
    txt.match(/(?:E-?mail(?:\s*ID|\s*Address)?|Mail)\s*[:\-]?\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i)?.[1] ||
    txt.match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/)?.[1] ||
    personal?.EmailAddress ||
    personal?.email ||
    null;

  const mobileM =
    txt.match(/(?:Mobile(?:\s*No\.?|\s*Number)?|Mob\.?|Cell)\s*[:\-]?\s*(?:\+91[\s-]?)?([6-9][0-9]{9})\b/i)?.[1] ||
    personal?.MobileNo ||
    personal?.mobile ||
    null;

  const phoneM =
    txt.match(/(?:Phone|Tel(?:ephone)?|Landline)\s*[:\-]?\s*([0-9+\-\s()]{7,18})/i)?.[1]?.trim() ||
    personal?.PhoneNo ||
    null;

  const aadhaarM =
    txt.match(/(?:Aadhaar|UIDAI|Enrolment)\s*(?:No\.?|Number)?\s*[:\-]?\s*([X*\d]{4}[\s-]?[X*\d]{4}[\s-]?\d{4})/i)?.[1]?.trim() ||
    personal?.AadhaarCardNo ||
    null;

  const dobM =
    txt.match(/(?:Date\s+of\s+(?:Birth|Incorporation)|DOB|DOI)\s*[:\-]?\s*(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})/i)?.[1] ||
    personal?.DOB ||
    null;

  const constitutionM =
    txt.match(/(?:Entity\s*Type|Constitution|Status|Legal\s*Status)\s*[:\-]?\s*(Company|Private\s+Limited|Public\s+Limited|LLP|Limited\s+Liability\s+Partnership|Partnership\s+Firm|Trust|AOP|BOI|HUF|Individual|Proprietorship)/i)?.[1] ||
    (params.pan && params.pan.length === 10
      ? ({
          P: 'Individual',
          C: 'Company',
          H: 'HUF',
          F: 'Firm / LLP',
          T: 'Trust / AOP',
          A: 'AOP',
          B: 'BOI',
          G: 'Government',
          L: 'Local Authority',
          J: 'AJP',
        }[params.pan[3]] || null)
      : null);

  const addrBlock =
    txt.match(/(?:^|\n)(?:Registered\s+Address|Residential\s+Address|Office\s+Address|Employee\s+Address|Assessee\s+Address|Taxpayer\s+Address|Address(?:\s+of\s+(?:Taxpayer|Assessee|Employee))?)\s*[:\-]\s*([^\n]{6,180}(?:\n[^\n:]{4,100})?)/i)?.[1]
      ?.replace(/\s+/g, ' ')
      .trim() ||
    txt.match(/\b(?:Registered\s+Address|Residential\s+Address|Office\s+Address|Address\s+of\s+(?:Taxpayer|Assessee|Employee))\s*[:\-]\s*([^\n]{6,180})/i)?.[1]
      ?.replace(/\s+/g, ' ')
      .trim() ||
    (personal?.Address
      ? [personal.Address.ResidenceName, personal.Address.RoadOrStreet, personal.Address.LocalityOrArea, personal.Address.CityOrTownOrDistrict, personal.Address.PinCode]
          .filter(Boolean)
          .join(', ')
      : null);

  const contactPersonM =
    txt.match(/(?:Contact\s*Person|Key\s*Person|Partner\s*Name|Director\s*Name)\s*[:\-]?\s*([A-Za-z .]{3,60})/i)?.[1]?.trim() ||
    null;

  const signatoryM =
    txt.match(/(?:Authorised\s*Signatory|Authorized\s*Signatory|Verified\s*By|Signatory)\s*[:\-]?\s*([A-Za-z .]{3,60})/i)?.[1]?.trim() ||
    null;

  const ackRefM =
    txt.match(/(?:Ack(?:nowledgement)?\.?\s*(?:No\.?|Number)|Reference\s*(?:No\.?|ID)|DIN|ARN|IRN)\s*[:\-]?\s*([A-Z0-9/-]{6,32})/i)?.[1]?.trim() ||
    null;

  return {
    taxpayerName: params.taxpayerName || personal?.AssesseeName?.FirstName || null,
    pan: params.pan || null,
    tan: params.tan || null,
    gstin: params.gstin || null,
    aadhaarMasked: aadhaarM ? String(aadhaarM) : null,
    dobOrIncorp: dobM ? String(dobM) : null,
    constitution: constitutionM ? String(constitutionM) : null,
    address: addrBlock && addrBlock.length > 4 ? addrBlock : null,
    email: emailM ? String(emailM).toLowerCase() : null,
    mobile: mobileM ? String(mobileM) : null,
    phone: phoneM ? String(phoneM) : null,
    contactPerson: contactPersonM,
    authorisedSignatory: signatoryM,
    ackOrRefNo: ackRefM,
  };
}

/**
 * Adaptive Form 16 Parser recognizing Part A & Part B independently and cross-validating
 * Employer/Employee PAN/TAN/AY before merging.
 */
export function parseForm16Adaptive(text: string): {
  form16Extract: DocumentForm16Extract;
  financials: DocumentExtractedFinancialSummary;
  validationWarnings: string[];
} {
  const yp = extractYearMetaFromText(text);
  const tans = text.toUpperCase().match(TAN_REGEX) || [];
  const pans = text.toUpperCase().match(PAN_REGEX) || [];
  const warnings: string[] = [];

  const partAPresent = /\bPART\s*[-–]?\s*A\b|Certificate\s+under\s+section\s+203|Summary\s+of\s+amount\s+paid\/credited/i.test(text);
  const partBPresent = /\bPART\s*[-–]?\s*B\b|Details\s+of\s+Salary\s+Paid|17\(1\)|16\(ia\)|80C|Tax\s+Payable/i.test(text);

  const employerName =
    text.match(/(?:Name and address of the Employer(?:\/Specified Bank)?|Employer Name|Deductor Name)\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,80})/i)?.[1]?.trim() ||
    null;
  const employeeName =
    text.match(/(?:Name and address of the Employee(?:\/Specified senior citizen)?|Employee Name)\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,80})/i)?.[1]?.trim() ||
    null;
  const certNo = text.match(/Certificate\s*No\.?\s*[:\-]?\s*([A-Z0-9/-]{4,32})/i)?.[1]?.trim() || null;
  const employmentPeriod =
    text.match(/Period\s+with\s+the\s+Employer\s*[:\-]?\s*([A-Za-z0-9\s/-]{6,40})/i)?.[1]?.trim() || null;

  const employerPanMatch = text.match(/(?:PAN of (?:the\s+)?(?:Deductor|Employer)|Deductor PAN)\s*[:\-]?\s*([A-Z]{5}[0-9]{4}[A-Z])/i);
  const empPanMatches = [...text.matchAll(/(?:PAN of (?:the\s+)?Employee|Employee PAN)\s*[:\-]?\s*([A-Z]{5}[0-9]{4}[A-Z])/gi)].map(
    (m) => m[1].toUpperCase()
  );
  const uniqueEmpPans = Array.from(new Set(empPanMatches));
  const employerPan = employerPanMatch?.[1]?.toUpperCase() || (pans.length >= 2 ? pans[0] : null);
  const employeePan = uniqueEmpPans[0] || (pans[pans.length - 1] || null);

  let partABValidatedMatch = true;
  let partABValidationNote: string | undefined;
  if (uniqueEmpPans.length > 1) {
    partABValidatedMatch = false;
    partABValidationNote = `Conflicting Employee PANs detected between Part A and Part B (${uniqueEmpPans.join(' vs ')}).`;
    warnings.push(partABValidationNote);
  }
  const uniqueTans = Array.from(new Set(tans));
  if (uniqueTans.length > 1 && partAPresent && partBPresent) {
    partABValidatedMatch = false;
    partABValidationNote = `Multiple Employer TANs detected (${uniqueTans.join(' vs ')}); verify Part A belongs to same employer as Part B.`;
    warnings.push(partABValidationNote);
  }

  const panCrossCheckStatus: DocumentForm16Extract['panCrossCheckStatus'] = !partABValidatedMatch
    ? 'Mismatch'
    : uniqueEmpPans.length > 0
    ? 'Matched'
    : 'Unverified';

  const textLines = text.split(/\r?\n/);
  const numAfter = (re: RegExp): NullableFinancial => {
    for (const rawLine of textLines) {
      if (!re.test(rawLine)) continue;
      // Strip section citations like "under section 17(2)", "u/s 16(ia)", "section 87A", and leading item numbers like "1(b)"
      const cleaned = rawLine
        .replace(/^\s*\d{1,2}(?:\([a-z0-9]+\))?\s*/i, ' ')
        .replace(/\b(?:under|u\/s)?\s*section\s*\d+[A-Z]*(?:\([a-z0-9]+\))?/gi, ' ');
      const tail = cleaned.includes(':') ? cleaned.slice(cleaned.lastIndexOf(':') + 1) : cleaned;
      const m = tail.match(/(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]+(?:\.[0-9]+)?)/i);
      if (m) return parseNumStrict(m[1]);
    }
    const fm = text.match(re);
    if (!fm) return null;
    const after = text
      .slice((fm.index || 0) + fm[0].length, (fm.index || 0) + fm[0].length + 70)
      .replace(/\b(?:under|u\/s)?\s*section\s*\d+[A-Z]*(?:\([a-z0-9]+\))?/gi, ' ');
    const nm = after.match(/[:\-=]?\s*(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]+(?:\.[0-9]+)?)/i);
    return nm ? parseNumStrict(nm[1]) : null;
  };

  const grossSalarySec17_1 = numAfter(/(?:Gross\s+Salary(?:\(a\))?|Salary\s+as\s+per\s+provisions\s+contained\s+in\s+section\s*17\(1\))/i);
  const perquisitesSec17_2 = numAfter(/(?:perquisites\s+under\s+section\s*17\(2\)|Value\s+of\s+perquisites)/i);
  const profitsInLieuSec17_3 = numAfter(/Profits\s+in\s+lieu\s+of\s+salary\s+under\s+section\s*17\(3\)/i);
  const exemptAllowancesSec10 = numAfter(/(?:Allowances\s+exempt\s+under\s+section\s*10|Exemption\s+under\s+section\s*10|Total\s+amount\s+of\s+exemption\s+claimed\s+under\s+section\s*10)/i);
  const standardDeduction16ia = numAfter(/Standard\s+deduction(?:\s+under\s+section\s*16\(ia\))?/i);
  const professionalTax16iii = numAfter(/(?:Tax\s+on\s+employment(?:\s+under\s+section\s*16\(iii\))?|Professional\s+Tax)/i);
  const netTaxableSalary = numAfter(/(?:Income\s+chargeable\s+under\s+the\s+head\s+"?Salaries"?|Net\s+Taxable\s+Salary)/i);
  const otherIncomeReported = numAfter(/(?:Income\s+reported\s+by\s+employee\s+under\s+other\s+heads|Any\s+other\s+income\s+reported\s+by\s+the\s+employee)/i);
  const grossTotalIncome = numAfter(/Gross\s+total\s+income/i);
  const chapterViaTotal = numAfter(/(?:Aggregate\s+of\s+deductible\s+amount\s+under\s+Chapter\s+VI-?A|Total\s+deductions\s+under\s+Chapter\s+VI-?A|Chapter\s+VI-?A\s+Deductions)/i);
  const totalTaxableIncome = numAfter(/Total\s+taxable\s+income/i);
  const taxOnTotalIncome = numAfter(/Tax\s+on\s+total\s+income/i);
  const rebate87A = numAfter(/Rebate\s+under\s+section\s*87A/i);
  const surchargeAmount = numAfter(/Surcharge/i);
  const healthEducationCess = numAfter(/(?:Health\s+and\s+Education\s+Cess|Education\s+Cess)/i);
  const reliefSec89 = numAfter(/Relief\s+under\s+section\s*89/i);
  const totalTaxLiability = numAfter(/(?:Net\s+tax\s+payable|Tax\s+payable(?:\s+after\s+relief)?)/i);
  const totalTaxDeducted = numAfter(/(?:Total\s+(?:\(Rs\.?\)\s+)?Tax\s+Deducted|TDS\s+Deducted)/i);
  const totalTdsDeposited = numAfter(/(?:Total\s+(?:\(Rs\.?\)\s+)?Tax\s+Deposited|TDS\s+Deposited)/i);

  const quarters: DocumentForm16Extract['quarters'] = [];
  for (const rawLine of textLines) {
    const qM = rawLine.match(/\b(Q[1-4])\b/i);
    if (!qM) continue;
    const nums = [...rawLine.matchAll(/(?:₹|INR|Rs\.?\s*)?([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.\d{1,2})?|\d{3,}(?:\.\d{1,2})?)/gi)]
      .map((m) => parseNumStrict(m[1]))
      .filter((n): n is number => n !== null);
    if (nums.length > 0) {
      quarters.push({
        quarter: qM[1].toUpperCase(),
        receiptNo: rawLine.match(/\b([A-Z0-9]{8,15})\b/)?.[1],
        amountPaid: nums[0] ?? null,
        taxDeducted: nums[1] ?? null,
        tdsDeposited: nums[2] ?? nums[1] ?? null,
      });
    }
  }

  const resolvedTds = totalTdsDeposited ?? totalTaxDeducted ?? (quarters.length > 0 ? quarters.reduce((s, q) => s + (q.taxDeducted || 0), 0) : null);

  const financials = emptySummary();
  financials.salaryIncome = netTaxableSalary ?? grossSalarySec17_1;
  financials.otherSourcesIncome = otherIncomeReported;
  financials.grossTotalIncome = grossTotalIncome ?? netTaxableSalary ?? grossSalarySec17_1;
  financials.chapterViaDeductions = chapterViaTotal;
  financials.taxableIncome = totalTaxableIncome ?? financials.grossTotalIncome;
  financials.tdsAmount = resolvedTds;
  financials.totalTaxPaidOrCredit = resolvedTds;
  financials.totalTaxLiability = totalTaxLiability;

  return {
    form16Extract: {
      employeeName,
      employeePan,
      employerName,
      employerPan,
      employerTan: uniqueTans[0] || null,
      certificateNo: certNo,
      employmentPeriod,
      ay: yp.ay,
      fy: yp.fy,
      partAPresent,
      partBPresent,
      partABValidatedMatch,
      partABValidationNote,
      panCrossCheckStatus,
      grossSalarySec17_1,
      perquisitesSec17_2,
      profitsInLieuSec17_3,
      exemptAllowancesSec10,
      standardDeduction16ia,
      professionalTax16iii,
      netTaxableSalary,
      otherIncomeReported,
      grossTotalIncome,
      chapterViaTotal,
      totalTaxableIncome,
      taxOnTotalIncome,
      rebate87A,
      surchargeAmount,
      healthEducationCess,
      reliefSec89,
      totalTaxLiability,
      totalTaxDeducted: resolvedTds,
      totalTdsDeposited: totalTdsDeposited ?? resolvedTds,
      quarters,
    },
    financials,
    validationWarnings: warnings,
  };
}

/**
 * Dedicated Form 16A Non-Salary TDS Certificate Parser.
 */
export function parseForm16AAdaptive(params: {
  text?: string;
  tables?: DocumentExtractedTable[];
}): { form16AExtract: DocumentForm16AExtract; financials: DocumentExtractedFinancialSummary } {
  const text = params.text || '';
  const yp = extractYearMetaFromText(text);
  const tans = text.toUpperCase().match(TAN_REGEX) || [];
  const pans = text.toUpperCase().match(PAN_REGEX) || [];

  let deductorName =
    text.match(/(?:Name and address of the Deductor|Deductor Name)\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,80})/i)?.[1]?.trim() ||
    null;
  const deducteeName =
    text.match(/(?:Name and address of the Deductee|Deductee Name)\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,80})/i)?.[1]?.trim() ||
    null;
  const deducteePan =
    text.match(/(?:PAN of the Deductee|Deductee PAN)\s*[:\-]?\s*([A-Z]{5}[0-9]{4}[A-Z])/i)?.[1]?.toUpperCase() ||
    pans[pans.length - 1] ||
    null;
  const deductorPan =
    text.match(/(?:PAN of the Deductor|Deductor PAN)\s*[:\-]?\s*([A-Z]{5}[0-9]{4}[A-Z])/i)?.[1]?.toUpperCase() ||
    (pans.length >= 2 ? pans[0] : null);
  const certificateNo = text.match(/Certificate\s*No\.?\s*[:\-]?\s*([A-Z0-9/-]{4,30})/i)?.[1]?.trim() || null;
  const quarter = text.match(/\b(Q[1-4])\b/i)?.[1]?.toUpperCase() || null;
  let sectionCode = text.match(/\bSection\s*[:\-]?\s*(19[23456][A-Z]{0,2}|39[23])\b/i)?.[1]?.toUpperCase() ||
    text.match(/\b(194[A-Z]?|195|192A)\b/)?.[1] ||
    null;
  const natureOfPayment =
    text.match(/Nature\s+of\s+Payment\s*[:\-]?\s*([A-Za-z0-9 ,.&()-]{3,80})/i)?.[1]?.trim() || null;

  const rows: DocumentForm16AExtract['rows'] = [];
  const challans: DocumentForm16AExtract['challans'] = [];

  // 1. Parse extracted Word/HTML/Excel tables if available
  for (const tbl of params.tables || []) {
    const col = mapSpreadsheetHeadersToSemanticFields(tbl.headers);
    const dedCol = col.reportingEntity >= 0 ? col.reportingEntity : tbl.headers.findIndex((h) => /deductor/i.test(h));
    if (col.grossAmount < 0 && col.tdsDeposited < 0 && col.tdsDeducted < 0) continue;
    for (const r of tbl.rows) {
      const gross = col.grossAmount >= 0 ? parseNumStrict(r[col.grossAmount]) : null;
      const tdsDep = col.tdsDeposited >= 0 ? parseNumStrict(r[col.tdsDeposited]) : null;
      const tdsDed = col.tdsDeducted >= 0 ? parseNumStrict(r[col.tdsDeducted]) : tdsDep;
      if (gross === null && tdsDed === null && tdsDep === null) continue;
      const rowSec = (col.section >= 0 ? r[col.section] : '') || sectionCode || '194';
      const rowDed = dedCol >= 0 ? r[dedCol] : '';
      if (!deductorName && rowDed) deductorName = rowDed;
      if (!sectionCode && rowSec) sectionCode = rowSec.toUpperCase();
      rows.push({
        id: `16a-tbl-${uid()}`,
        dateOfPaymentOrCredit: col.date >= 0 ? r[col.date] || '' : '',
        natureOfPayment: (col.description >= 0 ? r[col.description] : '') || natureOfPayment || rowDed || 'Non-Salary Payment',
        sectionCode: rowSec.toUpperCase(),
        amountPaidCredited: gross,
        taxDeducted: tdsDed ?? tdsDep,
        tdsDeposited: tdsDep ?? tdsDed,
      });
    }
  }

  // 2. Parse line-by-line text when tables didn't yield rows
  if (rows.length === 0) {
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const dateM = line.match(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2}|\d{2}-[A-Za-z]{3}-\d{4})\b/);
      const bsrM = line.match(/\b(\d{7})\b/);
      const nums = [...line.replace(/\b\d{7}\b/g, ' ').matchAll(/(?:₹|INR|Rs\.?\s*)?([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.\d{1,2})?|\d{3,}(?:\.\d{1,2})?)/gi)]
        .map((m) => parseNumStrict(m[1]))
        .filter((n): n is number => n !== null);

      if (bsrM && nums.length > 0 && /challan|bsr|deposit/i.test(line)) {
        challans.push({
          bsrCode: bsrM[1],
          depositDate: dateM?.[1] || '',
          challanSerialNo: line.match(/\b\d{5}\b/)?.[0] || '',
          amountDeposited: nums[nums.length - 1],
        });
      } else if (dateM && nums.length >= 2) {
        rows.push({
          id: `16a-r-${uid()}`,
          dateOfPaymentOrCredit: dateM[1],
          natureOfPayment: natureOfPayment || line.replace(dateM[1], '').replace(/[0-9,.₹RsINR\s]+$/g, '').trim() || 'Non-Salary Payment',
          sectionCode: line.match(/\b(19[3456][A-Z]{0,2})\b/)?.[1] || sectionCode || '194',
          amountPaidCredited: nums[0],
          taxDeducted: nums[1],
          tdsDeposited: nums[2] ?? nums[1],
        });
      }
    }
  }

  const totalAmountPaidCredited = firstNum(
    text.match(/(?:Total\s+)?Amount\s+paid\s*(?:\/|or)?\s*credited[^\d\n]{0,40}([0-9,]+(?:\.[0-9]+)?)/i)?.[1],
    rows.length > 0 ? rows.reduce((s, r) => s + (r.amountPaidCredited || 0), 0) : null
  );
  const totalTdsDeducted = firstNum(
    text.match(/(?:Total\s+)?(?:Tax\s+Deducted|TDS(?:\s+Deducted)?)[^\d\n]{0,40}([0-9,]+(?:\.[0-9]+)?)/i)?.[1],
    rows.length > 0 ? rows.reduce((s, r) => s + (r.taxDeducted || 0), 0) : null
  );
  const totalTdsDeposited = firstNum(
    text.match(/(?:Total\s+)?(?:Tax\s+Deposited|TDS\s+Deposited)[^\d\n]{0,40}([0-9,]+(?:\.[0-9]+)?)/i)?.[1],
    rows.length > 0 ? rows.reduce((s, r) => s + (r.tdsDeposited ?? r.taxDeducted ?? 0), 0) : null,
    totalTdsDeducted
  );

  const financials = emptySummary();
  if (/194J|194C|194H/i.test(sectionCode || '')) {
    financials.businessIncome = totalAmountPaidCredited;
  } else if (/194I/i.test(sectionCode || '')) {
    financials.housePropertyIncome = totalAmountPaidCredited;
  } else {
    financials.otherSourcesIncome = totalAmountPaidCredited;
    if (/194A/i.test(sectionCode || '')) financials.interestIncome = totalAmountPaidCredited;
    if (/194\b/i.test(sectionCode || '')) financials.dividendIncome = totalAmountPaidCredited;
  }
  financials.grossTotalIncome = totalAmountPaidCredited;
  financials.tdsAmount = totalTdsDeposited;
  financials.totalTaxPaidOrCredit = totalTdsDeposited;

  return {
    form16AExtract: {
      deductorName,
      deductorTan: tans[0] || null,
      deductorPan: deductorPan || null,
      deducteeName,
      deducteePan,
      certificateNo,
      fy: yp.fy,
      ay: yp.ay,
      quarter,
      natureOfPayment,
      sectionCode,
      totalAmountPaidCredited,
      totalTdsDeducted,
      totalTdsDeposited,
      rows,
      challans,
    },
    financials,
  };
}

/**
 * Adaptive Supporting Tax Document Extractor:
 * Savings/FD Interest Certificates, Dividend Statements, Capital Gains/Broker P&L/MF,
 * Salary Slips, Rent Receipts, Housing Loan 24(b), 80G Donations, 80C/80D Insurance,
 * Challan 280, and Foreign Income / FTC Form 67.
 */
export function parseSupportingDocumentAdaptive(params: {
  category: DocumentIntelligenceCategory;
  text: string;
  tables?: DocumentExtractedTable[];
}): {
  supportingExtract: DocumentSupportingExtract;
  financials: DocumentExtractedFinancialSummary;
  pan: string | null;
  tan: string | null;
  extractedName: string | null;
  ay: string | null;
  fy: string | null;
} {
  const { category, text } = params;
  const upper = text.toUpperCase();
  const pan = extractPan(text);
  const tan = extractTan(text);
  const yp = extractYearMetaFromText(text);
  const extractedName =
    text.match(/(?:Assessee|Customer|Taxpayer|Employee|Investor|Donor|Member)\s*Name\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,70})/i)?.[1]?.trim() ||
    null;

  const numAfter = (re: RegExp): NullableFinancial => {
    const m = text.match(re);
    return m ? parseNumStrict(m[1]) : null;
  };

  let subType: DocumentSupportingExtract['subType'] = 'GenericSupporting';
  const issuerName =
    text.match(/(?:Bank|Issuer|Broker|AMC|Company|Institution|Employer|Trust|Landlord)\s*(?:Name)?\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,70})/i)?.[1]?.trim() ||
    null;
  let grossAmount: NullableFinancial = null;
  let exemptOrDeductionAmount: NullableFinancial = null;
  let taxableAmount: NullableFinancial = null;
  let taxDeductedOrPaid: NullableFinancial = null;
  let bsrCode: string | null = text.match(/BSR\s*(?:Code)?\s*[:\-]?\s*(\d{7})/i)?.[1] || null;
  let challanSerialNo: string | null = text.match(/Challan\s*(?:Serial\s*)?(?:No\.?|Number)\s*[:\-]?\s*(\d{4,10})/i)?.[1] || null;
  let challanDate: string | null = text.match(/(?:Date\s+of\s+Deposit|Tender\s+Date|Challan\s+Date)\s*[:\-]?\s*(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})/i)?.[1] || null;
  let foreignCountry: string | null = null;
  let foreignTaxPaid: NullableFinancial = null;
  let housingLoanInterest24b: NullableFinancial = null;
  let stcgAmount: NullableFinancial = null;
  let ltcgAmount: NullableFinancial = null;

  const financials = emptySummary();

  if (category === 'TaxChallan') {
    const isSelf = /300|SELF[\s-]*ASSESSMENT/i.test(upper);
    subType = isSelf ? 'SelfAssessmentChallan' : 'AdvanceTaxChallan';
    grossAmount = firstNum(
      numAfter(/(?:Total\s+Amount(?:\s+Deposited)?|Amount\s+Paid|Challan\s+Amount|Tax\s+Amount)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)
    );
    taxDeductedOrPaid = grossAmount;
    financials.advanceSelfTax = grossAmount;
    financials.totalTaxPaidOrCredit = grossAmount;
  } else if (category === 'InterestCertificate') {
    if (/HOUSING\s*LOAN|HOME\s*LOAN|24\(B\)/i.test(upper)) {
      subType = 'HousingLoanInterest';
      grossAmount = numAfter(/(?:Interest\s+(?:Paid|Payable|Component)|Total\s+Interest)(?:\s*(?:u\/s|under\s+section)\s*24\(b\))?\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
      housingLoanInterest24b = grossAmount;
      exemptOrDeductionAmount = grossAmount;
      financials.housePropertyIncome = grossAmount !== null ? -Math.abs(grossAmount) : null;
    } else if (/DIVIDEND/i.test(upper)) {
      subType = 'DividendStatement';
      grossAmount = numAfter(/(?:Total\s+Dividend|Gross\s+Dividend|Dividend\s+Amount)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
      taxDeductedOrPaid = numAfter(/(?:TDS\s+Deducted|Tax\s+Deducted)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
      financials.dividendIncome = grossAmount;
      financials.otherSourcesIncome = grossAmount;
      financials.tdsAmount = taxDeductedOrPaid;
      financials.totalTaxPaidOrCredit = taxDeductedOrPaid;
    } else {
      subType = /SAVINGS|SB\s*A\/C/i.test(upper)
        ? 'SavingsInterest'
        : /FIXED\s*DEPOSIT|TERM\s*DEPOSIT|\bFD\b/i.test(upper)
        ? 'FDInterest'
        : 'BankInterestCertificate';
      grossAmount = numAfter(/(?:Total\s+Interest(?:\s+Paid|\s+Earned)?|Interest\s+(?:Earned|Paid|Credited)|Gross\s+Interest)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
      taxDeductedOrPaid = numAfter(/(?:TDS\s+Deducted|Tax\s+Deducted)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
      financials.interestIncome = grossAmount;
      financials.otherSourcesIncome = grossAmount;
      financials.tdsAmount = taxDeductedOrPaid;
      financials.totalTaxPaidOrCredit = taxDeductedOrPaid;
    }
  } else if (category === 'CapitalGainsStatement') {
    subType = /MUTUAL\s*FUND|CAMS|KFINTECH/i.test(upper)
      ? 'MutualFundStatement'
      : /BROKER|EQUITY\s*P&L|TRADING/i.test(upper)
      ? 'ShareTradingPnL'
      : /DEMAT|CDSL|NSDL/i.test(upper)
      ? 'DematStatement'
      : 'CapitalGains';
    stcgAmount = numAfter(/(?:Short[\s-]*Term\s+Capital\s+Gain|STCG)(?:\s*\([^)\n]{1,50}\))?\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([-0-9,]+(?:\.[0-9]+)?)/i);
    ltcgAmount = numAfter(/(?:Long[\s-]*Term\s+Capital\s+Gain|LTCG)(?:\s*\([^)\n]{1,50}\))?\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([-0-9,]+(?:\.[0-9]+)?)/i);
    const totalCg = numAfter(/(?:Total\s+(?:Realized\s+)?(?:Capital\s+)?(?:Gain|P&L)|Net\s+Profit)(?:\s*\([^)\n]{1,50}\))?\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([-0-9,]+(?:\.[0-9]+)?)/i);

    // Table fallback for CSV / XLSX broker P&L statements
    if (stcgAmount === null && ltcgAmount === null && totalCg === null && (params.tables || []).length > 0) {
      let stSum = 0;
      let ltSum = 0;
      let totSum = 0;
      let hasSt = false;
      let hasLt = false;
      let hasTot = false;
      for (const tbl of params.tables || []) {
        const gainIdx = tbl.headers.findIndex((h) => /gain|loss|p&l|profit|amount/i.test(h));
        const typeIdx = tbl.headers.findIndex((h) => /type|term|cat|stcg|ltcg/i.test(h));
        if (gainIdx < 0) continue;
        for (const r of tbl.rows) {
          const val = parseNumStrict(r[gainIdx]);
          if (val === null) continue;
          const tag = `${typeIdx >= 0 ? r[typeIdx] : ''} ${r.join(' ')}`.toUpperCase();
          if (/\bSTCG\b|SHORT/.test(tag)) {
            stSum += val;
            hasSt = true;
          } else if (/\bLTCG\b|LONG/.test(tag)) {
            ltSum += val;
            hasLt = true;
          }
          totSum += val;
          hasTot = true;
        }
      }
      if (hasSt) stcgAmount = stSum;
      if (hasLt) ltcgAmount = ltSum;
      if (hasTot) grossAmount = totSum;
    }

    grossAmount =
      grossAmount ??
      totalCg ??
      (stcgAmount !== null || ltcgAmount !== null ? (stcgAmount || 0) + (ltcgAmount || 0) : null);
    financials.capitalGainsIncome = grossAmount;
    financials.grossTotalIncome = grossAmount;
  } else if (category === 'SalarySlip') {
    subType = 'SalarySlip';
    grossAmount = numAfter(/(?:Gross\s+(?:Salary|Earnings|Pay)|Total\s+Earnings)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
    taxDeductedOrPaid = numAfter(/(?:Income\s*Tax|TDS\s+Deducted)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
    financials.salaryIncome = grossAmount;
    financials.grossTotalIncome = grossAmount;
    financials.tdsAmount = taxDeductedOrPaid;
    financials.totalTaxPaidOrCredit = taxDeductedOrPaid;
  } else if (category === 'InvestmentProof') {
    subType = /80G|DONATION/i.test(upper)
      ? 'Donation80G'
      : /RENT\s*RECEIPT/i.test(upper)
      ? 'RentReceipt'
      : 'Insurance80C80D';
    grossAmount = numAfter(/(?:Total\s+(?:Amount|Premium|Donation|Rent)|Donation\s+Amount|Premium\s+Paid|Eligible\s+Deduction|Amount\s+Paid)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
    exemptOrDeductionAmount = grossAmount;
    if (subType !== 'RentReceipt') {
      financials.chapterViaDeductions = grossAmount;
    }
  } else if (category === 'ForeignIncomeFTC') {
    subType = 'ForeignIncomeFTC';
    foreignCountry = text.match(/Country\s*[:\-]?\s*([A-Za-z ]{3,35})/i)?.[1]?.trim() || null;
    grossAmount = numAfter(/(?:Foreign\s+Income(?:\s+Offered\s+to\s+Tax)?|Gross\s+Overseas\s+Income)\s*[:\-]?\s*(?:Rs\.?|INR|₹|\$)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
    foreignTaxPaid = numAfter(/(?:Foreign\s+Tax\s+Paid|FTC\s+Claimed|Relief\s+u\/s\s*90\/91)\s*[:\-]?\s*(?:Rs\.?|INR|₹|\$)?\s*([0-9,]+(?:\.[0-9]+)?)/i);
    taxDeductedOrPaid = foreignTaxPaid;
    financials.otherSourcesIncome = grossAmount;
    financials.grossTotalIncome = grossAmount;
    financials.totalTaxPaidOrCredit = foreignTaxPaid;
  }

  return {
    supportingExtract: {
      subType,
      issuerName,
      issuerPanOrTan: tan || undefined,
      periodLabel: yp.fy ? `FY ${yp.fy}` : undefined,
      grossAmount,
      exemptOrDeductionAmount,
      taxableAmount: taxableAmount ?? grossAmount,
      taxDeductedOrPaid,
      bsrCode,
      challanSerialNo,
      challanDate,
      foreignCountry,
      foreignTaxPaid,
      housingLoanInterest24b,
      stcgAmount,
      ltcgAmount,
    },
    financials,
    pan,
    tan,
    extractedName,
    ay: yp.ay,
    fy: yp.fy,
  };
}

/**
 * Generates unified Interpreted Transactions list from any parsed extract while
 * preserving the verbatim original description side-by-side.
 */
export function buildInterpretedTransactionsFromExtracts(params: {
  docId: string;
  originalFileName: string;
  category: DocumentIntelligenceCategory;
  isLowConfidence: boolean;
  aisExtract?: DocumentAisExtract;
  tisExtract?: DocumentTisExtract;
  form26AsExtract?: DocumentForm26AsExtract;
  form16Extract?: DocumentForm16Extract;
  form16AExtract?: DocumentForm16AExtract;
  bankExtract?: DocumentBankStatementExtract;
  supportingExtract?: DocumentSupportingExtract;
  itrExtract?: DocumentIntelligenceRecord['itrExtract'];
}): DocumentInterpretedTransaction[] {
  const out: DocumentInterpretedTransaction[] = [];
  const status: DocumentInterpretedTransaction['verificationStatus'] = params.isLowConfidence
    ? 'Needs Review'
    : 'Extracted';

  if (params.aisExtract) {
    for (const l of params.aisExtract.lines) {
      const interp = interpretTransactionDescription({
        originalDescription: l.description,
        sectionCode: l.informationCode,
        infoCode: l.informationCode,
        sourceDocCategory: 'AIS',
      });
      out.push({
        id: `itx-${uid()}`,
        originalDescription: l.description,
        interpretedDescription: interp.interpretedDescription,
        transactionCategory: interp.transactionCategory,
        sourceDocumentName: params.originalFileName,
        sourceDocId: params.docId,
        reportingEntity: l.sourceName,
        reportingEntityId: l.sourceTanOrPan,
        amount: l.reportedAmount,
        tdsAmount: l.tdsOrTcsAmount,
        transactionDate: l.dateOfPaymentOrTxn || null,
        applicableTaxCategory: interp.applicableTaxCategory,
        taxHead: interp.taxHead,
        sectionCode: l.informationCode || interp.sectionCode,
        confidence: l.reportedAmount !== null ? interp.confidence : 'Medium',
        verificationStatus: status,
        notes: l.feedbackStatus ? `Feedback: ${l.feedbackStatus}` : undefined,
      });
    }
  }

  if (params.tisExtract) {
    for (const c of params.tisExtract.categories) {
      const interp = interpretTransactionDescription({
        originalDescription: c.category,
        sourceDocCategory: 'TIS',
      });
      out.push({
        id: `itx-${uid()}`,
        originalDescription: c.category,
        interpretedDescription: interp.interpretedDescription,
        transactionCategory: interp.transactionCategory,
        sourceDocumentName: params.originalFileName,
        sourceDocId: params.docId,
        reportingEntity: c.informationSource || 'IT Portal TIS Summary',
        amount: c.derivedValue ?? c.acceptedValue ?? c.processedValue ?? c.reportedValue,
        transactionDate: null,
        applicableTaxCategory: interp.applicableTaxCategory,
        taxHead: interp.taxHead,
        sectionCode: interp.sectionCode,
        confidence: interp.confidence,
        verificationStatus: status,
        notes: `Processed: ${c.processedValue ?? 'N/A'} | Derived: ${c.derivedValue ?? 'N/A'}`,
      });
    }
  }

  if (params.form26AsExtract) {
    for (const r of [...params.form26AsExtract.partARows, ...params.form26AsExtract.partBCollectorRows]) {
      const orig = `${r.deductorName} (Sec ${r.sectionCode})`;
      const interp = interpretTransactionDescription({
        originalDescription: orig,
        sectionCode: r.sectionCode,
        sourceDocCategory: 'Form26AS',
      });
      out.push({
        id: `itx-${uid()}`,
        originalDescription: orig,
        interpretedDescription: interp.interpretedDescription,
        transactionCategory: interp.transactionCategory,
        sourceDocumentName: params.originalFileName,
        sourceDocId: params.docId,
        reportingEntity: r.deductorName,
        reportingEntityId: r.deductorTan,
        amount: r.amountPaidCredited,
        tdsAmount: r.tdsDeposited ?? r.taxDeducted,
        transactionDate: r.transactionDate || r.bookingDate || null,
        applicableTaxCategory: interp.applicableTaxCategory,
        taxHead: interp.taxHead,
        sectionCode: r.sectionCode,
        confidence: interp.confidence,
        verificationStatus: status,
        notes: r.bookingStatus ? `Booking Status: ${r.bookingStatus}` : undefined,
      });
    }
    for (const c of params.form26AsExtract.partCChallanRows) {
      const orig = `Challan BSR ${c.bsrCode} - ${c.minorHead}`;
      const interp = interpretTransactionDescription({
        originalDescription: orig,
        sourceDocCategory: 'Form26AS',
      });
      out.push({
        id: `itx-${uid()}`,
        originalDescription: orig,
        interpretedDescription: interp.interpretedDescription,
        transactionCategory: interp.transactionCategory,
        sourceDocumentName: params.originalFileName,
        sourceDocId: params.docId,
        reportingEntity: `BSR ${c.bsrCode}`,
        amount: c.amountDeposited,
        transactionDate: c.challanDate || null,
        applicableTaxCategory: interp.applicableTaxCategory,
        taxHead: interp.taxHead,
        sectionCode: interp.sectionCode,
        confidence: 'High',
        verificationStatus: status,
      });
    }
  }

  if (params.form16Extract && (params.form16Extract.grossSalarySec17_1 !== null || params.form16Extract.netTaxableSalary !== null)) {
    const orig = `Form 16 Salary u/s 17(1) - ${params.form16Extract.employerName || 'Employer'}`;
    const interp = interpretTransactionDescription({ originalDescription: orig, sectionCode: '192' });
    out.push({
      id: `itx-${uid()}`,
      originalDescription: orig,
      interpretedDescription: interp.interpretedDescription,
      transactionCategory: interp.transactionCategory,
      sourceDocumentName: params.originalFileName,
      sourceDocId: params.docId,
      reportingEntity: params.form16Extract.employerName || 'Employer',
      reportingEntityId: params.form16Extract.employerTan || undefined,
      amount: params.form16Extract.netTaxableSalary ?? params.form16Extract.grossSalarySec17_1,
      tdsAmount: params.form16Extract.totalTaxDeducted,
      transactionDate: params.form16Extract.employmentPeriod || null,
      applicableTaxCategory: interp.applicableTaxCategory,
      taxHead: 'Salary',
      sectionCode: '192',
      confidence: 'High',
      verificationStatus: status,
    });
  }

  if (params.form16AExtract) {
    if (params.form16AExtract.rows.length > 0) {
      for (const r of params.form16AExtract.rows) {
        const interp = interpretTransactionDescription({
          originalDescription: r.natureOfPayment,
          sectionCode: r.sectionCode,
          sourceDocCategory: 'Form16A',
        });
        out.push({
          id: `itx-${uid()}`,
          originalDescription: r.natureOfPayment,
          interpretedDescription: interp.interpretedDescription,
          transactionCategory: interp.transactionCategory,
          sourceDocumentName: params.originalFileName,
          sourceDocId: params.docId,
          reportingEntity: params.form16AExtract.deductorName || 'Deductor',
          reportingEntityId: params.form16AExtract.deductorTan || undefined,
          amount: r.amountPaidCredited,
          tdsAmount: r.tdsDeposited ?? r.taxDeducted,
          transactionDate: r.dateOfPaymentOrCredit || null,
          applicableTaxCategory: interp.applicableTaxCategory,
          taxHead: interp.taxHead,
          sectionCode: r.sectionCode,
          confidence: interp.confidence,
          verificationStatus: status,
        });
      }
    } else if (params.form16AExtract.totalAmountPaidCredited !== null || params.form16AExtract.totalTdsDeducted !== null) {
      const orig = params.form16AExtract.natureOfPayment || `Form 16A Non-Salary TDS Sec ${params.form16AExtract.sectionCode || '194'}`;
      const interp = interpretTransactionDescription({
        originalDescription: orig,
        sectionCode: params.form16AExtract.sectionCode || undefined,
      });
      out.push({
        id: `itx-${uid()}`,
        originalDescription: orig,
        interpretedDescription: interp.interpretedDescription,
        transactionCategory: interp.transactionCategory,
        sourceDocumentName: params.originalFileName,
        sourceDocId: params.docId,
        reportingEntity: params.form16AExtract.deductorName || 'Deductor',
        reportingEntityId: params.form16AExtract.deductorTan || undefined,
        amount: params.form16AExtract.totalAmountPaidCredited,
        tdsAmount: params.form16AExtract.totalTdsDeposited ?? params.form16AExtract.totalTdsDeducted,
        transactionDate: params.form16AExtract.quarter || null,
        applicableTaxCategory: interp.applicableTaxCategory,
        taxHead: interp.taxHead,
        sectionCode: params.form16AExtract.sectionCode || undefined,
        confidence: interp.confidence,
        verificationStatus: status,
      });
    }
  }

  if (params.bankExtract) {
    for (const tx of params.bankExtract.sampleTransactions) {
      const amt = tx.credit ?? (tx.debit !== null ? -Math.abs(tx.debit) : null);
      const interp = interpretTransactionDescription({
        originalDescription: tx.narration,
        sourceDocCategory: 'BankStatement',
        isDebit: tx.credit === null && tx.debit !== null,
      });
      out.push({
        id: `itx-${uid()}`,
        originalDescription: tx.narration,
        interpretedDescription: interp.interpretedDescription,
        transactionCategory: interp.transactionCategory,
        sourceDocumentName: params.originalFileName,
        sourceDocId: params.docId,
        reportingEntity: params.bankExtract.bankName || 'Bank Account',
        reportingEntityId: params.bankExtract.ifscCode || undefined,
        amount: amt,
        transactionDate: tx.date || null,
        applicableTaxCategory: interp.applicableTaxCategory,
        taxHead: interp.taxHead,
        sectionCode: interp.sectionCode,
        confidence: interp.confidence,
        verificationStatus: status,
      });
    }
  }

  if (params.supportingExtract && params.supportingExtract.grossAmount !== null) {
    const sup = params.supportingExtract;
    const orig = `${sup.subType}${sup.issuerName ? ` - ${sup.issuerName}` : ''}`;
    const interp = interpretTransactionDescription({
      originalDescription: orig,
      sourceDocCategory: params.category,
    });
    out.push({
      id: `itx-${uid()}`,
      originalDescription: orig,
      interpretedDescription: interp.interpretedDescription,
      transactionCategory: interp.transactionCategory,
      sourceDocumentName: params.originalFileName,
      sourceDocId: params.docId,
      reportingEntity: sup.issuerName || 'Issuer / Institution',
      reportingEntityId: sup.issuerPanOrTan || undefined,
      amount: sup.grossAmount,
      tdsAmount: sup.taxDeductedOrPaid,
      transactionDate: sup.challanDate || sup.periodLabel || null,
      applicableTaxCategory: interp.applicableTaxCategory,
      taxHead: interp.taxHead,
      sectionCode: interp.sectionCode,
      confidence: interp.confidence,
      verificationStatus: status,
    });
  }

  if (params.itrExtract?.tdsSchedule) {
    for (const row of params.itrExtract.tdsSchedule) {
      const orig = `${row.deductorName} (${row.section})`;
      const interp = interpretTransactionDescription({
        originalDescription: orig,
        sectionCode: row.section,
      });
      out.push({
        id: `itx-${uid()}`,
        originalDescription: orig,
        interpretedDescription: interp.interpretedDescription,
        transactionCategory: interp.transactionCategory,
        sourceDocumentName: params.originalFileName,
        sourceDocId: params.docId,
        reportingEntity: row.deductorName,
        reportingEntityId: row.tan,
        amount: row.grossAmount,
        tdsAmount: row.tdsAmount,
        transactionDate: null,
        applicableTaxCategory: interp.applicableTaxCategory,
        taxHead: interp.taxHead,
        sectionCode: row.section,
        confidence: 'High',
        verificationStatus: status,
      });
    }
  }

  return out;
}

/**
 * Computes transparent Extraction Quality Report for CA review.
 */
export function buildQualityReportForDocument(params: {
  category: DocumentIntelligenceCategory;
  signatureLabel: string;
  extractionMethod: string;
  parserProfileUsed: string;
  pagesOrSheetsProcessed: number;
  sheetOrSectionNames: string[];
  interpretedTransactions: DocumentInterpretedTransaction[];
  financials: DocumentExtractedFinancialSummary;
  missingFields: string[];
  doubtfulFields: string[];
  panMismatch: boolean;
  clientCode: string;
  pan: string | null;
  extractionStatus: DocumentIntelligenceRecord['extractionStatus'];
  confidenceLevel: ConfidenceLevel;
  form26AsExtract?: DocumentForm26AsExtract;
  bankExtract?: DocumentBankStatementExtract;
  form16Extract?: DocumentForm16Extract;
}): DocumentExtractionQualityReport {
  const nonNullFinFields = Object.values(params.financials).filter((v) => v !== null && v !== undefined).length;
  let mathValidationResult: DocumentExtractionQualityReport['mathValidationResult'] = 'Not Verifiable';
  let mathValidationDetail = 'Insufficient cross-checkable totals inside single file.';

  if (params.form26AsExtract && params.form26AsExtract.partARows.length > 0) {
    const sumDed = params.form26AsExtract.partARows.reduce((s, r) => s + (r.taxDeducted || 0), 0);
    const sumDep = params.form26AsExtract.partARows.reduce((s, r) => s + (r.tdsDeposited || 0), 0);
    const diff = Math.abs(sumDed - sumDep);
    mathValidationResult = diff <= 10 ? 'Balanced' : 'Variance Detected';
    mathValidationDetail =
      diff <= 10
        ? `Form 26AS Part A TDS Deducted (₹ ${Math.round(sumDed).toLocaleString('en-IN')}) matches TDS Deposited.`
        : `Variance of ₹ ${Math.round(diff).toLocaleString('en-IN')} between Tax Deducted and TDS Deposited.`;
  } else if (
    params.bankExtract &&
    params.bankExtract.openingBalance !== null &&
    params.bankExtract.closingBalance !== null &&
    params.bankExtract.totalCredits !== null &&
    params.bankExtract.totalDebits !== null
  ) {
    const expectedClose =
      params.bankExtract.openingBalance +
      params.bankExtract.totalCredits -
      params.bankExtract.totalDebits;
    const diff = Math.abs(expectedClose - params.bankExtract.closingBalance);
    mathValidationResult = diff <= 10 ? 'Balanced' : 'Variance Detected';
    mathValidationDetail =
      diff <= 10
        ? 'Bank statement Opening + Credits - Debits reconciles to Closing Balance.'
        : `Bank running balance differs from Closing Balance by ₹ ${Math.round(diff).toLocaleString('en-IN')}.`;
  } else if (params.form16Extract && params.form16Extract.partABValidatedMatch === false) {
    mathValidationResult = 'Variance Detected';
    mathValidationDetail = params.form16Extract.partABValidationNote || 'Form 16 Part A vs Part B mismatch detected.';
  } else if (
    params.financials.grossTotalIncome !== null &&
    (params.financials.salaryIncome !== null ||
      params.financials.businessIncome !== null ||
      params.financials.otherSourcesIncome !== null)
  ) {
    const headsSum =
      (params.financials.salaryIncome || 0) +
      (params.financials.housePropertyIncome || 0) +
      (params.financials.businessIncome || 0) +
      (params.financials.capitalGainsIncome || 0) +
      (params.financials.otherSourcesIncome || 0);
    const diff = Math.abs(headsSum - params.financials.grossTotalIncome);
    if (diff <= 50) {
      mathValidationResult = 'Balanced';
      mathValidationDetail = 'Sum of extracted income heads reconciles cleanly with Gross Total Income.';
    }
  }

  let pct = params.confidenceLevel === 'High' ? 92 : params.confidenceLevel === 'Medium' ? 74 : 42;
  if (params.extractionStatus === 'OCR / Review Required' || params.extractionStatus === 'Password Required') {
    pct = 28;
  } else if (params.extractionStatus === 'Failed') {
    pct = 0;
  } else {
    pct = Math.max(35, Math.min(98, pct - params.missingFields.length * 4 + (params.interpretedTransactions.length > 0 ? 4 : 0)));
  }

  const autoPostBlockedReasons: string[] = [];
  if (params.panMismatch) {
    autoPostBlockedReasons.push('PAN mismatch against Client Master');
  }
  if (params.clientCode === 'UNMAPPED') {
    autoPostBlockedReasons.push('Unmapped client (confirm PAN or assign Client Master)');
  }
  if (params.extractionStatus === 'OCR / Review Required') {
    autoPostBlockedReasons.push('Scanned / image upload requires OCR or manual review before posting');
  }
  if (params.extractionStatus === 'Password Required') {
    autoPostBlockedReasons.push('Password-protected PDF must be unlocked first');
  }
  if (params.extractionStatus === 'Partial') {
    autoPostBlockedReasons.push('Partial extraction — confirm missing fields before return commit');
  }
  if (params.extractionStatus === 'Failed') {
    autoPostBlockedReasons.push('Extraction failed — retry or replace source file');
  }

  return {
    documentRecognitionResult: `${params.category} (${params.extractionStatus})`,
    actualSignatureDetected: params.signatureLabel,
    extractionMethod: params.extractionMethod,
    parserProfileUsed: params.parserProfileUsed,
    pagesOrSheetsProcessed: Math.max(1, params.pagesOrSheetsProcessed),
    sheetOrSectionNames: params.sheetOrSectionNames,
    recordsIdentified: params.interpretedTransactions.length,
    fieldsExtractedCount: nonNullFinFields + (params.pan ? 1 : 0),
    missingFieldsCount: params.missingFields.length,
    doubtfulFields: params.doubtfulFields,
    mathValidationResult,
    mathValidationDetail,
    sourceMatchingResult: params.panMismatch
      ? 'PAN Conflict — Blocked from Client Master'
      : params.clientCode === 'UNMAPPED'
      ? params.pan
        ? `PAN ${params.pan} extracted (Unlinked to Client Master)`
        : 'No PAN matched'
      : `Matched cleanly to Client ${params.clientCode} (PAN ${params.pan || 'Verified'})`,
    overallConfidence: params.confidenceLevel,
    overallConfidencePct: pct,
    autoPostBlockedReasons,
  };
}
