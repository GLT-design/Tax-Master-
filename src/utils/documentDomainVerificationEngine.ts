import {
  AppState,
  ClientDocCompletenessItem,
  ClientDocumentCompletenessMatrix,
  ClientDocumentCompletenessStatus,
  ClientDocumentRequestDraft,
  ClientMaster,
  ConfidenceLevel,
  CrossDocDiffCategory,
  Document5LayerVerificationSummary,
  DocumentAccountingExtract,
  DocumentAuditCorpExtract,
  DocumentExtractedFinancialSummary,
  DocumentExtractedTable,
  DocumentForeignTaxExtract,
  DocumentGstExtract,
  DocumentIntelligenceCategory,
  DocumentIntelligenceRecord,
  DocumentPayrollExtract,
  DocumentReconciliationItem,
  DocumentTdsExtract,
  FieldProvenanceDetail,
  MasterDocumentIntelligenceReport,
  NullableFinancial,
  ProcessingStage16,
  ProvenanceColorCode,
  TaxComputationRecord,
  VerificationLayerResult,
} from '../types';
import { ayOf, is2025Act, uid } from './tds';

function parseNum(v: unknown): NullableFinancial {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const cleaned = String(v).replace(/[₹$,\s]/g, '').trim();
  if (!cleaned || /^n\/?a$/i.test(cleaned) || cleaned === '-' || cleaned === '--') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function fmtCurrencyInr(v: NullableFinancial | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'Not Available';
  return `₹ ${Math.round(v).toLocaleString('en-IN')}`;
}

export function resolve16StageProcessingStatus(
  rec: Pick<
    DocumentIntelligenceRecord,
    | 'uploadStatus'
    | 'extractionStatus'
    | 'validationStatus'
    | 'reviewStatus'
    | 'appliedAt'
    | 'appliedToReturnId'
    | 'missingFields'
    | 'panMismatch'
    | 'isEncryptedPdf'
  >,
  hasOpenCrossDocRecon?: boolean
): ProcessingStage16 {
  if (rec.extractionStatus === 'Failed' || rec.uploadStatus === 'Failed') return 'Failed';
  if (rec.reviewStatus === 'Applied to Return' && rec.appliedToReturnId) return 'Completed';
  if (rec.appliedAt) return 'Transferred to Destination';
  if (rec.reviewStatus === 'Approved') return 'Approved';
  if (rec.extractionStatus === 'Password Required' || rec.extractionStatus === 'OCR / Review Required') {
    return 'Awaiting Client Documents';
  }
  if (rec.extractionStatus === 'Partial') return 'Partially Processed';
  if (rec.panMismatch || rec.validationStatus === 'Failed') return 'Awaiting Review';
  if (hasOpenCrossDocRecon) return 'Reconciliation';
  if (rec.reviewStatus === 'Needs Clarification' || rec.reviewStatus === 'Pending Review') {
    return 'Awaiting Review';
  }
  if (rec.extractionStatus === 'Extracted' && rec.validationStatus === 'Passed') {
    return 'Validation';
  }
  return 'Data Extraction';
}

// ============================================================================
// DOMAIN B - G DETERMINISTIC EXTRACTORS
// ============================================================================

export function parseDomainGstExtract(params: {
  fileName: string;
  text: string;
  jsonObj?: Record<string, any> | null;
  tables: DocumentExtractedTable[];
  category: DocumentIntelligenceCategory;
}): DocumentGstExtract | undefined {
  const { fileName, text, jsonObj, tables, category } = params;
  const isGst =
    category === 'GSTStatement' ||
    category === 'GSTR1' ||
    category === 'GSTR2B' ||
    category === 'GSTR3B' ||
    category === 'GSTR9' ||
    category === 'GSTRegistration' ||
    category === 'EInvoice' ||
    category === 'EWayBill' ||
    category === 'GSTChallan' ||
    Boolean(jsonObj?.gstin || jsonObj?.b2b || jsonObj?.sup_details || jsonObj?.itc_elg || jsonObj?.data?.docdata);
  if (!isGst) return undefined;

  const upper = `${fileName}\n${text}`.toUpperCase();
  const gstinMatch = upper.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/);
  const gstin = (jsonObj?.gstin || jsonObj?.data?.gstin || gstinMatch?.[1] || null) as string | null;
  const period = (jsonObj?.fp || jsonObj?.rtnprd || jsonObj?.data?.rtnprd || text.match(/(?:Return\s*Period|Tax\s*Period|Period)\s*[:\-]\s*([A-Za-z0-9/-]+)/i)?.[1] || null) as string | null;

  let returnType: DocumentGstExtract['returnType'] = 'GSTOther';
  if (category === 'GSTRegistration' || /REG-?06/.test(upper)) returnType = 'REG-06';
  else if (category === 'GSTR1' || /GSTR-?1\b/.test(upper) || jsonObj?.b2b) returnType = 'GSTR-1';
  else if (category === 'GSTR2B' || /GSTR-?2B\b/.test(upper) || jsonObj?.data?.docdata) returnType = 'GSTR-2B';
  else if (category === 'GSTR3B' || /GSTR-?3B\b/.test(upper) || jsonObj?.sup_details) returnType = 'GSTR-3B';
  else if (category === 'GSTR9' || /GSTR-?9C?\b/.test(upper)) returnType = /9C/.test(upper) ? 'GSTR-9C' : 'GSTR-9';
  else if (category === 'EInvoice' || /IRN\b|E-?INVOICE/.test(upper)) returnType = 'e-Invoice';
  else if (category === 'EWayBill' || /E-?WAY/.test(upper)) returnType = 'e-Way';
  else if (category === 'GSTChallan' || /PMT-?06/.test(upper)) returnType = 'ChallanPMT06';
  else if (/PURCHASE/.test(upper)) returnType = 'PurchaseRegister';
  else if (/SALES/.test(upper)) returnType = 'SalesRegister';

  const invoices: DocumentGstExtract['invoices'] = [];
  let taxableTurnover = 0;
  let igstAmount = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let cessAmount = 0;

  // JSON GSTR-1 / 2B b2b blocks
  const b2bList = jsonObj?.data?.docdata?.b2b || jsonObj?.docdata?.b2b || jsonObj?.b2b || [];
  if (Array.isArray(b2bList)) {
    for (const sup of b2bList) {
      const ctin = String(sup?.ctin || '');
      const cname = String(sup?.trdnm || sup?.cname || ctin || 'Party');
      const invArr = Array.isArray(sup?.inv) ? sup.inv : [];
      for (const inv of invArr) {
        let tx = Number(inv?.txval ?? 0) || 0;
        let ig = Number(inv?.igst ?? inv?.iamt ?? 0) || 0;
        let cg = Number(inv?.cgst ?? inv?.camt ?? 0) || 0;
        let sg = Number(inv?.sgst ?? inv?.samt ?? 0) || 0;
        let cs = Number(inv?.cess ?? inv?.csamt ?? 0) || 0;
        if (Array.isArray(inv?.items) || Array.isArray(inv?.itms)) {
          const itemsArr = inv.items || inv.itms;
          for (const it of itemsArr) {
            const det = it?.itm_det || it;
            tx += Number(det?.txval || 0);
            ig += Number(det?.iamt || det?.igst || 0);
            cg += Number(det?.camt || det?.cgst || 0);
            sg += Number(det?.samt || det?.sgst || 0);
            cs += Number(det?.csamt || det?.cess || 0);
          }
        }
        const totalTax = ig + cg + sg + cs;
        const val = Number(inv?.val || 0) || tx + totalTax;
        taxableTurnover += tx;
        igstAmount += ig;
        cgstAmount += cg;
        sgstAmount += sg;
        cessAmount += cs;
        invoices.push({
          id: `ginv-${uid()}`,
          invoiceNo: String(inv?.inum || inv?.invoiceNo || ''),
          invoiceDate: String(inv?.idt || inv?.dt || ''),
          partyGstin: ctin,
          partyName: cname,
          taxableValue: tx,
          igst: ig,
          cgst: cg,
          sgst: sg,
          cess: cs,
          totalTax,
          totalValue: val,
          placeOfSupply: inv?.pos ? String(inv.pos) : undefined,
        });
      }
    }
  }

  // Tabular GST invoices (Excel / CSV)
  if (invoices.length === 0 && tables.length > 0) {
    for (const tbl of tables) {
      const normH = tbl.headers.map((h) => h.toLowerCase().trim());
      const idxInv = normH.findIndex((h) => /inv.*no|invoice\s*num|bill\s*no|doc.*no/.test(h));
      const idxDate = normH.findIndex((h) => /date/.test(h));
      const idxGstin = normH.findIndex((h) => /gstin|ctin|uin/.test(h));
      const idxParty = normH.findIndex((h) => /party|supplier|customer|recipient|vendor|name/.test(h));
      const idxTaxable = normH.findIndex((h) => /taxable|assessable|base\s*val|txval/.test(h));
      const idxIgst = normH.findIndex((h) => /igst/.test(h));
      const idxCgst = normH.findIndex((h) => /cgst/.test(h));
      const idxSgst = normH.findIndex((h) => /sgst|utgst/.test(h));
      const idxCess = normH.findIndex((h) => /cess/.test(h));
      const idxTotal = normH.findIndex((h) => /total.*val|invoice\s*val|gross/.test(h));

      if (idxTaxable >= 0 || idxGstin >= 0 || idxIgst >= 0 || idxCgst >= 0) {
        for (const r of tbl.rows) {
          const tx = parseNum(idxTaxable >= 0 ? r[idxTaxable] : null);
          const ig = parseNum(idxIgst >= 0 ? r[idxIgst] : null) ?? 0;
          const cg = parseNum(idxCgst >= 0 ? r[idxCgst] : null) ?? 0;
          const sg = parseNum(idxSgst >= 0 ? r[idxSgst] : null) ?? 0;
          const cs = parseNum(idxCess >= 0 ? r[idxCess] : null) ?? 0;
          const val = parseNum(idxTotal >= 0 ? r[idxTotal] : null);
          if (tx === null && ig === 0 && cg === 0 && sg === 0 && val === null) continue;
          const txNum = tx ?? 0;
          const totalTax = ig + cg + sg + cs;
          taxableTurnover += txNum;
          igstAmount += ig;
          cgstAmount += cg;
          sgstAmount += sg;
          cessAmount += cs;
          invoices.push({
            id: `ginv-${uid()}`,
            invoiceNo: String(idxInv >= 0 ? r[idxInv] || '' : ''),
            invoiceDate: String(idxDate >= 0 ? r[idxDate] || '' : ''),
            partyGstin: String(idxGstin >= 0 ? r[idxGstin] || '' : ''),
            partyName: String(idxParty >= 0 ? r[idxParty] || 'GST Party' : 'GST Party'),
            taxableValue: txNum,
            igst: ig,
            cgst: cg,
            sgst: sg,
            cess: cs,
            totalTax,
            totalValue: val ?? txNum + totalTax,
          });
        }
      }
    }
  }

  // GSTR-3B JSON summary extraction
  const supOsup = jsonObj?.sup_details?.osup_det;
  if (supOsup && typeof supOsup === 'object') {
    taxableTurnover = Number(supOsup.txval ?? taxableTurnover) || taxableTurnover;
    igstAmount = Number(supOsup.iamt ?? igstAmount) || igstAmount;
    cgstAmount = Number(supOsup.camt ?? cgstAmount) || cgstAmount;
    sgstAmount = Number(supOsup.samt ?? sgstAmount) || sgstAmount;
    cessAmount = Number(supOsup.csamt ?? cessAmount) || cessAmount;
  }

  const itcNet = Array.isArray(jsonObj?.itc_elg?.itc_net)
    ? jsonObj.itc_elg.itc_net[0]
    : jsonObj?.itc_elg?.itc_net;
  const itcClaimed = itcNet
    ? Number(itcNet.iamt || 0) + Number(itcNet.camt || 0) + Number(itcNet.samt || 0) + Number(itcNet.csamt || 0)
    : returnType === 'GSTR-2B'
    ? igstAmount + cgstAmount + sgstAmount + cessAmount
    : null;

  return {
    gstin,
    legalName: (jsonObj?.lgnm || jsonObj?.legalName || null) as string | null,
    tradeName: (jsonObj?.tradeNam || jsonObj?.tradeName || null) as string | null,
    returnType,
    period,
    fy: null,
    taxableTurnover: taxableTurnover > 0 ? taxableTurnover : parseNum(text.match(/Taxable\s*(?:Value|Turnover)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
    igstAmount: igstAmount > 0 ? igstAmount : null,
    cgstAmount: cgstAmount > 0 ? cgstAmount : null,
    sgstAmount: sgstAmount > 0 ? sgstAmount : null,
    cessAmount: cessAmount > 0 ? cessAmount : null,
    itcClaimed,
    itcEligible: returnType === 'GSTR-2B' ? igstAmount + cgstAmount + sgstAmount + cessAmount : itcClaimed,
    taxPaidCash: parseNum(jsonObj?.tx_pmt?.net_tax_pay?.[0]?.tx_p_c ?? text.match(/Paid\s*(?:in|through)\s*Cash\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
    taxPaidCredit: parseNum(jsonObj?.tx_pmt?.net_tax_pay?.[0]?.tx_p_i ?? text.match(/Paid\s*(?:through|via)\s*(?:ITC|Credit)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
    invoiceCount: invoices.length,
    invoices,
  };
}

export function parseDomainAccountingExtract(params: {
  fileName: string;
  text: string;
  tables: DocumentExtractedTable[];
  category: DocumentIntelligenceCategory;
}): DocumentAccountingExtract | undefined {
  const { fileName, text, tables, category } = params;
  const isAcc =
    category === 'TrialBalance' ||
    category === 'FinancialStatements' ||
    category === 'TallyXmlErp' ||
    category === 'FixedAssetRegister' ||
    category === 'LoanSchedule';
  if (!isAcc) return undefined;

  const upper = `${fileName}\n${text}`.toUpperCase();
  let subType: DocumentAccountingExtract['subType'] = 'TrialBalance';
  if (category === 'TallyXmlErp' || /TALLY|ENVELOPE/.test(upper)) subType = 'TallyErp';
  else if (/ZOHO/.test(upper)) subType = 'ZohoBooks';
  else if (/\bSAP\b/.test(upper)) subType = 'SapExport';
  else if (category === 'FixedAssetRegister' || /FIXED ASSET|DEPRECIATION.*BLOCK/.test(upper)) subType = 'FixedAssetRegister';
  else if (category === 'LoanSchedule' || /LOAN SCHEDULE|EMI|SANCTION/.test(upper)) subType = 'LoanSchedule';
  else if (/BALANCE SHEET/.test(upper)) subType = 'BalanceSheet';
  else if (/PROFIT.*LOSS|INCOME.*EXPENDITURE/.test(upper)) subType = 'ProfitAndLoss';
  else if (/LEDGER/.test(upper)) subType = 'Ledger';

  let totalDebits = 0;
  let totalCredits = 0;
  let hasDr = false;
  let hasCr = false;
  let voucherCount = 0;

  for (const tbl of tables) {
    const hNorm = tbl.headers.map((h) => h.toLowerCase().trim());
    const idxDr = hNorm.findIndex((h) => /debit|\bdr\b|opening dr|closing dr/.test(h));
    const idxCr = hNorm.findIndex((h) => /credit|\bcr\b|opening cr|closing cr/.test(h));
    if (idxDr >= 0 || idxCr >= 0) {
      for (const r of tbl.rows) {
        const joined = r.join(' ').toLowerCase();
        if (/^grand\s*total|^total\b/.test(joined)) continue;
        const dr = idxDr >= 0 ? parseNum(r[idxDr]) : null;
        const cr = idxCr >= 0 ? parseNum(r[idxCr]) : null;
        if (dr !== null) {
          totalDebits += Math.abs(dr);
          hasDr = true;
        }
        if (cr !== null) {
          totalCredits += Math.abs(cr);
          hasCr = true;
        }
        voucherCount += 1;
      }
    } else {
      voucherCount += tbl.totalRowCount || tbl.rows.length;
    }
  }

  const netProfit = parseNum(text.match(/Net\s*Profit(?:\s*\(Loss\))?\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*(-?[0-9,]+(?:\.\d+)?)/i)?.[1]);
  const totalTurnover = parseNum(text.match(/(?:Revenue from Operations|Total Turnover|Gross Sales)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]);
  const totalAssets = parseNum(text.match(/Total\s*Assets\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]);
  const totalLiabilities = parseNum(text.match(/Total\s*(?:Equity\s*(?:&|and)\s*)?Liabilities\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]);
  const closingWdv = parseNum(text.match(/Closing\s*WDV\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]);
  const closingLoan = parseNum(text.match(/Closing\s*(?:Loan|Principal)\s*Balance\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]);

  return {
    subType,
    entityName: null,
    period: null,
    totalDebits: hasDr ? totalDebits : null,
    totalCredits: hasCr ? totalCredits : null,
    isBalanced: hasDr && hasCr ? Math.abs(totalDebits - totalCredits) <= 5 : null,
    netProfitOrLoss: netProfit,
    totalTurnover,
    totalAssets,
    totalLiabilities,
    fixedAssetClosingWdv: closingWdv,
    closingLoanBalance: closingLoan,
    voucherCount,
  };
}

export function parseDomainTdsExtract(params: {
  fileName: string;
  text: string;
  tables: DocumentExtractedTable[];
  category: DocumentIntelligenceCategory;
}): DocumentTdsExtract | undefined {
  const { fileName, text, tables, category } = params;
  const isTds =
    category === 'TdsFvuReturn' ||
    category === 'ConsolidatedFile' ||
    category === 'JustificationReport' ||
    category === 'LdcCertificate' ||
    category === 'TdsInvoice' ||
    /^Form1(3[0-38]|4[0-4])$/.test(category);
  if (!isTds) return undefined;

  const tan = text.toUpperCase().match(/\b([A-Z]{4}[0-9]{5}[A-Z])\b/)?.[1] || null;
  const qM = text.toUpperCase().match(/\b(Q[1-4])\b/);
  let deducteeCount = 0;
  let totalGross = 0;
  let totalDeducted = 0;
  let totalDeposited = 0;
  let hasG = false;
  let hasDed = false;
  let hasDep = false;

  for (const tbl of tables) {
    const hNorm = tbl.headers.map((h) => h.toLowerCase());
    const idxGross = hNorm.findIndex((h) => /paid|credited|gross|amount/.test(h));
    const idxDed = hNorm.findIndex((h) => /tds\s*ded|tax\s*ded/.test(h));
    const idxDep = hNorm.findIndex((h) => /depos/.test(h));
    for (const r of tbl.rows) {
      deducteeCount += 1;
      const g = idxGross >= 0 ? parseNum(r[idxGross]) : null;
      const d1 = idxDed >= 0 ? parseNum(r[idxDed]) : null;
      const d2 = idxDep >= 0 ? parseNum(r[idxDep]) : null;
      if (g !== null) {
        totalGross += g;
        hasG = true;
      }
      if (d1 !== null) {
        totalDeducted += d1;
        hasDed = true;
      }
      if (d2 !== null) {
        totalDeposited += d2;
        hasDep = true;
      }
    }
  }

  // NSDL ^BH^ / ^DD^ text parsing
  const lines = text.split(/\r?\n/);
  if (deducteeCount === 0 && lines.some((l) => l.includes('^DD^'))) {
    for (const l of lines) {
      if (!l.includes('^DD^')) continue;
      deducteeCount += 1;
      const p = l.split('^');
      const g = parseNum(p[21]) ?? parseNum(p[10]);
      const d = parseNum(p[22]) ?? parseNum(p[11]);
      if (g !== null) {
        totalGross += g;
        hasG = true;
      }
      if (d !== null) {
        totalDeducted += d;
        totalDeposited += d;
        hasDed = true;
        hasDep = true;
      }
    }
  }

  return {
    formType: category === 'TdsFvuReturn' ? (fileName.match(/(24Q|26Q|27Q|27EQ)/i)?.[1]?.toUpperCase() || 'TDS Return') : category,
    tan,
    deductorName: null,
    quarter: qM?.[1] || null,
    fy: null,
    deducteeCount,
    totalGrossAmount: hasG ? totalGross : null,
    totalTdsDeducted: hasDed ? totalDeducted : null,
    totalTdsDeposited: hasDep ? totalDeposited : hasDed ? totalDeducted : null,
    shortDeductionOrInterest: parseNum(text.match(/(?:Short\s*Deduction|Total\s*Default)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
    challansCount: lines.filter((l) => l.includes('^CD^')).length,
  };
}

export function parseDomainPayrollExtract(params: {
  text: string;
  tables: DocumentExtractedTable[];
  category: DocumentIntelligenceCategory;
}): DocumentPayrollExtract | undefined {
  if (params.category !== 'PayrollRegister' && params.category !== 'SalarySlip') return undefined;
  let empCount = 0;
  let gross = 0;
  let epf = 0;
  let esic = 0;
  let pt = 0;
  let tds = 0;
  let net = 0;
  let hasG = false;

  for (const tbl of params.tables) {
    const h = tbl.headers.map((x) => x.toLowerCase());
    const iG = h.findIndex((x) => /gross|ctc|total earn/.test(x));
    const iEpf = h.findIndex((x) => /epf|\bpf\b/.test(x));
    const iEsic = h.findIndex((x) => /esic|\besi\b/.test(x));
    const iPt = h.findIndex((x) => /\bpt\b|prof.*tax/.test(x));
    const iTds = h.findIndex((x) => /tds|income tax/.test(x));
    const iNet = h.findIndex((x) => /net\s*pay|take\s*home|net\s*sal/.test(x));
    for (const r of tbl.rows) {
      empCount += 1;
      const g = iG >= 0 ? parseNum(r[iG]) : null;
      if (g !== null) {
        gross += g;
        hasG = true;
      }
      epf += (iEpf >= 0 ? parseNum(r[iEpf]) : null) || 0;
      esic += (iEsic >= 0 ? parseNum(r[iEsic]) : null) || 0;
      pt += (iPt >= 0 ? parseNum(r[iPt]) : null) || 0;
      tds += (iTds >= 0 ? parseNum(r[iTds]) : null) || 0;
      net += (iNet >= 0 ? parseNum(r[iNet]) : null) || 0;
    }
  }

  return {
    period: params.text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s-]*20\d{2}\b/i)?.[0] || null,
    employerName: null,
    employeeCount: empCount,
    grossPayTotal: hasG ? gross : parseNum(params.text.match(/Gross\s*(?:Salary|Pay|Earnings)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
    epfTotal: epf > 0 ? epf : null,
    esicTotal: esic > 0 ? esic : null,
    ptTotal: pt > 0 ? pt : null,
    tdsSalaryTotal: tds > 0 ? tds : null,
    netPayTotal: net > 0 ? net : parseNum(params.text.match(/Net\s*(?:Salary|Pay)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
  };
}

export function parseDomainAuditCorpExtract(params: {
  fileName: string;
  text: string;
  category: DocumentIntelligenceCategory;
}): DocumentAuditCorpExtract | undefined {
  const { fileName, text, category } = params;
  const isAuditCorp =
    category === 'Audit3CD' ||
    category === 'PartnershipDeed' ||
    category === 'McaRocFiling' ||
    category === 'ShareholdingRegister';
  if (!isAuditCorp) return undefined;

  const upper = `${fileName}\n${text}`.toUpperCase();
  let subType: DocumentAuditCorpExtract['subType'] = 'Form3CD';
  if (category === 'PartnershipDeed' || /LLP/.test(upper)) {
    subType = /LLP/.test(upper) ? 'LlpAgreement' : 'PartnershipDeed';
  } else if (category === 'McaRocFiling') subType = 'McaRocFiling';
  else if (category === 'ShareholdingRegister') subType = 'ShareholdingPattern';

  const udin = upper.match(/\b(\d{2}\d{6}[A-Z0-9]{10})\b/)?.[1] || null;
  const cin = upper.match(/\b([LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}|[A-Z]{3}-\d{4})\b/)?.[1] || null;
  const clauseMatches = text.match(/\bClause\s*\d+[A-Za-z]?\b/gi) || [];

  return {
    subType,
    entityName: null,
    cinOrRegistrationNo: cin,
    fy: null,
    clauseCount: new Set(clauseMatches.map((c) => c.toLowerCase())).size,
    totalDisallowance43B_40a: parseNum(text.match(/(?:Disallowance|43B|40\(a\))[^0-9]{0,30}([0-9,]+(?:\.\d+)?)/i)?.[1]),
    capitalTotal: parseNum(text.match(/(?:Paid[\s-]*Up\s*Capital|Partner(?:'s)?\s*Capital)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
    taxDepreciationTotal: parseNum(text.match(/(?:Allowable|Tax)\s*Depreciation\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i)?.[1]),
    auditorName: text.match(/Auditor\s*Name\s*[:\-]\s*([^\r\n]+)/i)?.[1]?.trim() || null,
    udin,
  };
}

export function parseDomainForeignTaxExtract(params: {
  text: string;
  category: DocumentIntelligenceCategory;
}): DocumentForeignTaxExtract | undefined {
  const currMatch = params.text.match(/\b(USD|EUR|GBP|AED|SGD|CAD|AUD|JPY|CHF)\b/i);
  if (params.category !== 'ForeignIncomeFTC' && !currMatch) return undefined;
  const originalCurrency = (currMatch?.[1] || 'USD').toUpperCase();
  const amtM = params.text.match(new RegExp(`(?:${originalCurrency}|Foreign\\s*Income)\\s*[:\\-]?\\s*([0-9,]+(?:\\.\\d+)?)`, 'i'));
  const fxM = params.text.match(/(?:TT\s*Buying\s*Rate|FX\s*Rate|Exchange\s*Rate)\s*[:\-]?\s*([0-9]+(?:\.\d+)?)/i);
  const fTaxM = params.text.match(/(?:Foreign\s*Tax\s*(?:Paid|Withheld)|Tax\s*Withheld)\s*[:\-]?\s*([0-9,]+(?:\.\d+)?)/i);
  const grossForeignAmount = parseNum(amtM?.[1]);
  const fxRateApplied = parseNum(fxM?.[1]);
  const foreignTaxPaidOriginal = parseNum(fTaxM?.[1]);
  const inrEquivalent =
    grossForeignAmount !== null && fxRateApplied !== null && fxRateApplied > 0
      ? Math.round(grossForeignAmount * fxRateApplied)
      : null;
  const foreignTaxPaidInr =
    foreignTaxPaidOriginal !== null && fxRateApplied !== null && fxRateApplied > 0
      ? Math.round(foreignTaxPaidOriginal * fxRateApplied)
      : null;

  return {
    country: params.text.match(/(?:Country|Jurisdiction|Source\s*Nation)\s*[:\-]\s*([A-Za-z ]{2,40})/i)?.[1]?.trim() || null,
    originalCurrency,
    grossForeignAmount,
    fxRateApplied,
    inrEquivalent,
    foreignTaxPaidOriginal,
    foreignTaxPaidInr,
    fxConversionNote:
      fxRateApplied !== null
        ? `Converted using explicit FX rate ${fxRateApplied} (SBI TT Buying Rate Rule 115 / Rule 128).`
        : 'Original foreign currency preserved; INR conversion not applied until explicit SBI TT Buying Rate is verified.',
  };
}

// ============================================================================
// 6-COLOR PROVENANCE & 5-LAYER VERIFICATION ENGINE
// ============================================================================

export function buildDocumentFieldProvenanceMap(params: {
  docId: string;
  originalFileName: string;
  uploadedAt: string;
  financials: DocumentExtractedFinancialSummary;
  tables?: DocumentExtractedTable[];
  pan?: string | null;
  ay?: string | null;
  fy?: string | null;
  gstin?: string | null;
  tan?: string | null;
  confidenceLevel: ConfidenceLevel;
  extractionStatus: DocumentIntelligenceRecord['extractionStatus'];
  panMismatch: boolean;
  validationErrors: string[];
  validationWarnings: string[];
  manualCorrections: DocumentIntelligenceRecord['manualCorrections'];
  reviewStatus: DocumentIntelligenceRecord['reviewStatus'];
  mathBalanced: 'Balanced' | 'Variance Detected' | 'Not Verifiable';
}): Record<string, FieldProvenanceDetail> {
  const map: Record<string, FieldProvenanceDetail> = {};
  const hasHiddenWarning = (params.tables || []).some((t) => (t.hiddenRowCount || 0) > 0);
  const editedPaths = new Set((params.manualCorrections || []).map((m) => m.fieldPath));

  const locateCell = (keywords: RegExp): { sheetName?: string; cellRef?: string; formula?: string; evaluatedValue?: string; pageNumber?: number; isHiddenRow?: boolean } => {
    for (const tbl of params.tables || []) {
      const hIdx = tbl.headers.findIndex((h) => keywords.test(h));
      if (hIdx >= 0 && tbl.cellRefs && tbl.cellRefs[0]?.[hIdx]) {
        const meta = tbl.cellRefs[0][hIdx];
        return {
          sheetName: tbl.sheetOrSectionName,
          cellRef: meta.address,
          formula: meta.formula,
          evaluatedValue: meta.evaluatedValue,
          isHiddenRow: meta.isHiddenRow,
          pageNumber: tbl.pageNumber,
        };
      }
      for (let r = 0; r < Math.min(tbl.rows.length, 40); r++) {
        const row = tbl.rows[r] || [];
        if (row.some((c) => keywords.test(c))) {
          const meta = tbl.cellRefs?.[r]?.[row.length - 1] || tbl.cellRefs?.[r]?.[1] || tbl.cellRefs?.[r]?.[0];
          return {
            sheetName: tbl.sheetOrSectionName,
            cellRef: meta?.address || `Row ${r + 1}`,
            formula: meta?.formula,
            evaluatedValue: meta?.evaluatedValue,
            isHiddenRow: meta?.isHiddenRow,
            pageNumber: tbl.pageNumber || 1,
          };
        }
      }
    }
    return { pageNumber: 1 };
  };

  const resolveColor = (
    fieldPath: string,
    hasVal: boolean,
    isCalculated: boolean,
    isPanField = false
  ): { color: ProvenanceColorCode; sourceType: FieldProvenanceDetail['sourceType']; note: string } => {
    if (!hasVal) {
      return { color: 'GREY', sourceType: 'Not Available', note: 'Not present or not applicable in uploaded document.' };
    }
    if (editedPaths.has(fieldPath)) {
      return { color: 'YELLOW', sourceType: 'Manual User Entry', note: 'Edited manually by CA / operator.' };
    }
    if ((isPanField && params.panMismatch) || (params.validationErrors.length > 0 && params.mathBalanced === 'Variance Detected')) {
      return { color: 'RED', sourceType: 'Validation Error', note: 'Validation error or cross-check mismatch detected.' };
    }
    if (
      params.extractionStatus === 'OCR / Review Required' ||
      params.extractionStatus === 'Partial' ||
      params.confidenceLevel === 'Low' ||
      hasHiddenWarning ||
      (params.validationWarnings.length > 0 && isPanField)
    ) {
      return { color: 'ORANGE', sourceType: 'Needs Review', note: 'Requires CA verification (OCR/partial/hidden-row/warning flag).' };
    }
    if (isCalculated) {
      return { color: 'GREEN', sourceType: 'System Formula', note: 'Computed & verified by TaxMaster engine.' };
    }
    return { color: 'BLUE', sourceType: 'Imported Document', note: `Imported directly from ${params.originalFileName}.` };
  };

  const registerField = (
    fieldPath: string,
    fieldLabel: string,
    val: NullableFinancial | string | null | undefined,
    displayValue: string,
    destinationModule: string,
    keywords: RegExp,
    isCalculated = false,
    isPanField = false
  ) => {
    const hasVal = val !== null && val !== undefined && val !== '';
    const loc = locateCell(keywords);
    const col = resolveColor(fieldPath, hasVal, isCalculated, isPanField);
    const edits = (params.manualCorrections || [])
      .filter((m) => m.fieldPath === fieldPath)
      .map((m) => ({
        editedAt: m.editedAt,
        editedBy: m.editedBy,
        previousValue: m.previousValue,
        newValue: m.newValue,
        reason: m.reason,
      }));

    map[fieldPath] = {
      fieldPath,
      fieldLabel,
      colorCode: col.color,
      sourceType: col.sourceType,
      extractedValue: hasVal ? val! : null,
      displayValue,
      originalDocId: params.docId,
      originalFileName: params.originalFileName,
      pageNumber: loc.pageNumber,
      sheetName: loc.sheetName,
      cellRef: loc.cellRef,
      formula: loc.formula,
      evaluatedValue: loc.evaluatedValue,
      isHiddenRow: loc.isHiddenRow,
      originalDescription: `${fieldLabel} (${params.originalFileName})`,
      extractionDate: params.uploadedAt,
      confidenceLevel: params.confidenceLevel,
      confidenceNote: col.note,
      validationResult:
        col.color === 'RED' ? 'Error / Mismatch' : col.color === 'ORANGE' ? 'Needs Review' : hasVal ? 'Checked' : 'N/A',
      destinationModule,
      approvalStatus: params.reviewStatus,
      ...(edits.length > 0 ? { editHistory: edits } : {}),
    };
  };

  registerField('pan', 'Taxpayer PAN', params.pan, params.pan || 'Not Available', 'Client Master & All Suites', /\bpan\b/i, false, true);
  registerField('tan', 'Deductor TAN', params.tan, params.tan || 'Not Available', 'TDS / TCS Suite', /\btan\b/i);
  registerField('gstin', 'GSTIN', params.gstin, params.gstin || 'Not Available', 'GST Suite', /\bgstin\b/i);
  registerField('ay', 'Assessment Year / Period', params.ay || params.fy, params.ay ? `AY ${params.ay}` : params.fy ? `FY ${params.fy}` : 'Not Available', 'Tax Return Period', /assessment|financial year|\bay\b/i);

  const finSpecs: Array<[keyof DocumentExtractedFinancialSummary, string, string, RegExp, boolean]> = [
    ['salaryIncome', 'Salary Income', 'Income Tax · Salary', /salary|17\(1\)/i, false],
    ['housePropertyIncome', 'House Property Income', 'Income Tax · HP', /house\s*prop|24\(b\)/i, false],
    ['businessIncome', 'Business / Profession Income', 'Income Tax · PGBP', /business|pgbp|44ad/i, false],
    ['capitalGainsIncome', 'Capital Gains Income', 'Income Tax · Schedule CG', /capital\s*gain|stcg|ltcg/i, false],
    ['otherSourcesIncome', 'Other Sources Income', 'Income Tax · Schedule OS', /other\s*source/i, false],
    ['interestIncome', 'Interest Income', 'Income Tax · Interest', /interest/i, false],
    ['dividendIncome', 'Dividend Income', 'Income Tax · Dividend', /dividend/i, false],
    ['grossTotalIncome', 'Gross Total Income (GTI)', 'Tax Computation · GTI', /gross\s*total/i, true],
    ['chapterViaDeductions', 'Chapter VI-A / Ch. VIII Deductions', 'Tax Computation · Deductions', /deduction|80c|80d/i, false],
    ['taxableIncome', 'Total Taxable Income', 'Tax Computation · Total Income', /taxable\s*income|total\s*income/i, true],
    ['tdsAmount', 'TDS Credit', 'Tax Credits & TDS Recon', /tds|tax\s*deducted/i, false],
    ['tcsAmount', 'TCS Credit', 'Tax Credits & TCS', /tcs|tax\s*collected/i, false],
    ['advanceSelfTax', 'Advance / Self-Assessment Tax', 'Schedule IT · Challan 280', /advance|self\s*assessment|challan/i, false],
    ['totalTaxPaidOrCredit', 'Total Tax Paid & Credits', 'Tax Computation · Credits', /total\s*tax\s*paid/i, true],
    ['totalTaxLiability', 'Total Tax Liability', 'Tax Computation · Payable', /tax\s*payable|tax\s*liability/i, true],
    ['bankCreditsTotal', 'Bank Statement Credits', 'Banking & Accounting', /credit|deposit/i, false],
    ['bankDebitsTotal', 'Bank Statement Debits', 'Banking & Accounting', /debit|withdrawal/i, false],
  ];

  for (const [k, label, dest, kw, isCalc] of finSpecs) {
    const numVal = params.financials[k];
    registerField(k, label, numVal, fmtCurrencyInr(numVal), dest, kw, isCalc);
  }

  return map;
}

export function run5LayerDocumentVerification(
  rec: DocumentIntelligenceRecord,
  siblingReconciliations: DocumentReconciliationItem[] = []
): Document5LayerVerificationSummary {
  const now = new Date().toISOString();
  const layers: VerificationLayerResult[] = [];

  // Layer 1: Extraction Validation
  const l1Findings: string[] = [];
  let l1Passed = 0;
  const l1Total = 4;
  if (rec.fileSizeBytes > 0 && rec.extractionStatus !== 'Failed') {
    l1Passed += 1;
    l1Findings.push(`File stream (${rec.detectedFormat}, ${Math.max(1, Math.round(rec.fileSizeBytes / 1024))} KB) parsed cleanly.`);
  } else {
    l1Findings.push('Empty or unreadable binary payload.');
  }
  if (!rec.pan || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(rec.pan)) {
    l1Passed += 1;
  } else {
    l1Findings.push(`Invalid PAN structure detected: ${rec.pan}.`);
  }
  if (!rec.ocrQualityMetrics?.isLowQualityScan) {
    l1Passed += 1;
  } else {
    l1Findings.push('Low scan readability flagged during OCR quality check.');
  }
  const hiddenRows = (rec.extractedTables || []).reduce((s, t) => s + (t.hiddenRowCount || 0), 0);
  if (hiddenRows === 0) {
    l1Passed += 1;
  } else {
    l1Findings.push(`Detected ${hiddenRows} hidden Excel row(s); extracted for verification.`);
  }
  layers.push({
    layerNumber: 1,
    layerName: 'Extraction Validation',
    status: l1Passed === l1Total ? 'Passed' : rec.extractionStatus === 'Failed' ? 'Failed' : 'Warning',
    checksPassed: l1Passed,
    checksTotal: l1Total,
    findings: l1Findings,
  });

  // Layer 2: Independent Arithmetic Recalculation
  const l2Findings: string[] = [];
  let l2Passed = 0;
  let l2Total = 0;

  if (rec.gstExtract && rec.gstExtract.invoices.length > 0) {
    l2Total += 1;
    let mismatches = 0;
    for (const inv of rec.gstExtract.invoices) {
      const calcTax = (inv.igst || 0) + (inv.cgst || 0) + (inv.sgst || 0) + (inv.cess || 0);
      if (inv.totalTax !== null && Math.abs(calcTax - inv.totalTax) > 2) mismatches += 1;
    }
    if (mismatches === 0) {
      l2Passed += 1;
      l2Findings.push(`Recalculated IGST+CGST+SGST+Cess across ${rec.gstExtract.invoices.length} GST invoices: balanced.`);
    } else {
      l2Findings.push(`${mismatches} GST invoice(s) have tax component sum variances vs printed totals.`);
    }
  }
  if (rec.accountingExtract && rec.accountingExtract.totalDebits !== null && rec.accountingExtract.totalCredits !== null) {
    l2Total += 1;
    const diff = Math.abs(rec.accountingExtract.totalDebits - rec.accountingExtract.totalCredits);
    if (diff <= 5) {
      l2Passed += 1;
      l2Findings.push('Trial Balance Debit & Credit columns match independently.');
    } else {
      l2Findings.push(`Trial Balance out of balance by ₹ ${Math.round(diff).toLocaleString('en-IN')}.`);
    }
  }
  if (rec.qualityReport) {
    l2Total += 1;
    if (rec.qualityReport.mathValidationResult === 'Balanced') {
      l2Passed += 1;
      l2Findings.push(rec.qualityReport.mathValidationDetail);
    } else if (rec.qualityReport.mathValidationResult === 'Variance Detected') {
      l2Findings.push(rec.qualityReport.mathValidationDetail);
    } else {
      l2Passed += 1;
      l2Findings.push('Single-document arithmetic totals recorded cleanly.');
    }
  }
  layers.push({
    layerNumber: 2,
    layerName: 'Independent Arithmetic Recalculation',
    status: l2Total === 0 ? 'Warning' : l2Passed === l2Total ? 'Passed' : 'Failed',
    checksPassed: l2Passed,
    checksTotal: Math.max(1, l2Total),
    findings: l2Findings.length > 0 ? l2Findings : ['No multi-line balance equations present in this document.'],
  });

  // Layer 3: Cross-Document Verification
  const linkedRecons = siblingReconciliations.filter((r) => r.sourceDocIds.includes(rec.docId));
  const reconVariances = linkedRecons.filter((r) => r.status !== 'Matched');
  layers.push({
    layerNumber: 3,
    layerName: 'Cross-Document Verification',
    status: reconVariances.length > 0 ? 'Warning' : 'Passed',
    checksPassed: linkedRecons.length - reconVariances.length,
    checksTotal: Math.max(1, linkedRecons.length),
    findings:
      linkedRecons.length === 0
        ? ['Awaiting complementary cross-verification documents (e.g., 26AS / AIS / GSTR-2B / Bank Statement).']
        : reconVariances.length === 0
        ? [`All ${linkedRecons.length} cross-document checkpoints matched.`]
        : reconVariances.map(
            (v) =>
              `${v.metricLabel}: ${v.diffCategory || v.status} (Variance ₹ ${Math.round(v.varianceAmount).toLocaleString('en-IN')})`
          ),
  });

  // Layer 4: Statutory Validation (1961 vs 2025 Act)
  const actLabel = rec.governingAct === 'ACT_2025' ? 'Income-tax Act, 2025 (Tax Year)' : 'Income-tax Act, 1961 (FY/AY)';
  const actChecks = rec.panMismatch ? 0 : 1;
  layers.push({
    layerNumber: 4,
    layerName: 'Statutory Validation (1961 vs 2025 Act)',
    status: rec.panMismatch ? 'Failed' : rec.ay || rec.fy || rec.taxYear ? 'Passed' : 'Warning',
    checksPassed: actChecks,
    checksTotal: 1,
    findings: [
      `Statute applied: ${actLabel}${rec.taxYear ? ` · Tax Year ${rec.taxYear}` : rec.ay ? ` · AY ${rec.ay}` : ''}.`,
      ...(rec.panMismatch && rec.panMismatchReason ? [rec.panMismatchReason] : []),
    ],
  });

  // Layer 5: Human CA Review & Approval
  const isApproved = rec.reviewStatus === 'Approved' || rec.reviewStatus === 'Applied to Return';
  layers.push({
    layerNumber: 5,
    layerName: 'Human CA Review & Approval',
    status: isApproved ? 'Approved' : rec.panMismatch ? 'Failed' : 'Pending Review',
    checksPassed: isApproved ? 1 : 0,
    checksTotal: 1,
    findings: [
      isApproved
        ? `Approved by ${rec.approvedBy || 'CA Reviewer'}${rec.approvedAt ? ` on ${rec.approvedAt.slice(0, 10)}` : ''}.`
        : 'Staged for final human Chartered Accountant verification prior to statutory filing.',
    ],
  });

  return {
    layers,
    overallIntegrityNote:
      '5-layer verification records deterministic math, cross-document variances, and statutory rules; professional CA review confirms final accuracy.',
    checkedAt: now,
  };
}

export function classifyCrossDocVarianceCategory(item: {
  aisAmount: NullableFinancial;
  tisAmount: NullableFinancial;
  form26AsAmount: NullableFinancial;
  itrPrefillAmount: NullableFinancial;
  form16OrBankAmount: NullableFinancial;
  computationAmount: NullableFinancial;
  gst2bAmount?: NullableFinancial;
  booksAmount?: NullableFinancial;
  tdsReturnAmount?: NullableFinancial;
  metricKey: string;
  varianceAmount: number;
  status: DocumentReconciliationItem['status'];
}): { diffCategory: CrossDocDiffCategory; explanation: string } {
  if (item.status === 'PAN Mismatch' || item.metricKey.includes('pan')) {
    return {
      diffCategory: 'PAN/GSTIN mismatch',
      explanation: 'Extracted PAN or GSTIN contradicts Client Master / counterparty registration.',
    };
  }
  if (item.status === 'Duplicate') {
    return {
      diffCategory: 'Duplicate entry',
      explanation: 'Potential duplicate entry detected across multiple uploads or schedules.',
    };
  }
  if (item.status === 'Missing') {
    return {
      diffCategory: 'Missing entry',
      explanation: 'Present in statutory portal/statement but missing in complementary books/return.',
    };
  }
  if (
    (item.aisAmount !== null && item.form26AsAmount !== null && Math.abs(item.aisAmount - item.form26AsAmount) > 5) ||
    (item.aisAmount !== null && item.tisAmount !== null && Math.abs(item.aisAmount - item.tisAmount) > 5)
  ) {
    return {
      diffCategory: 'Reporting difference',
      explanation: 'AIS/TIS reported or derived figure differs from Form 26AS / taxpayer feedback status.',
    };
  }
  if (item.metricKey.includes('gst') && item.gst2bAmount !== null && item.booksAmount !== null) {
    return {
      diffCategory: 'Timing difference',
      explanation: 'GSTR-2B / GSTR-1 invoice period cutoff vs accounting books entry date (verify next month carry-over).',
    };
  }
  if (item.metricKey.includes('tds') && item.form26AsAmount !== null && item.form16OrBankAmount === null) {
    return {
      diffCategory: 'Awaiting supporting document',
      explanation: '26AS/TRACES shows credit; awaiting Form 16/16A certificate from deductor.',
    };
  }
  if (Math.abs(item.varianceAmount) > 0) {
    return {
      diffCategory: 'Amount mismatch',
      explanation: `Monetary variance of ₹ ${Math.round(Math.abs(item.varianceAmount)).toLocaleString('en-IN')} requires voucher-level reconciliation.`,
    };
  }
  return {
    diffCategory: 'Unexplained difference',
    explanation: 'Flagged for CA review.',
  };
}

// ============================================================================
// EXTENDED CROSS-SUITE RECONCILIATION (GST, TDS, BANK, BOOKS, INCOME TAX)
// ============================================================================

export function buildExtendedCrossDomainReconciliations(
  records: DocumentIntelligenceRecord[],
  computations: TaxComputationRecord[],
  baseIncomeTaxRecons: DocumentReconciliationItem[]
): DocumentReconciliationItem[] {
  const out = [...baseIncomeTaxRecons].map((item) => {
    const cls = classifyCrossDocVarianceCategory(item);
    return {
      ...item,
      diffCategory: item.diffCategory || cls.diffCategory,
      explanation: item.explanation || cls.explanation,
    };
  });

  // Group GST / Accounting / TDS / Bank docs by client+FY
  const groups = new Map<string, DocumentIntelligenceRecord[]>();
  for (const r of records) {
    if (!r.clientCode || r.clientCode === 'UNMAPPED' || r.panMismatch) continue;
    const key = `${r.clientCode}__${r.fy || 'ALL'}`;
    const arr = groups.get(key) || [];
    arr.push(r);
    groups.set(key, arr);
  }

  for (const [, docs] of groups.entries()) {
    const first = docs[0];
    const gstr1Docs = docs.filter((d) => d.gstExtract?.returnType === 'GSTR-1' || d.documentCategory === 'GSTR1');
    const gstr3bDocs = docs.filter((d) => d.gstExtract?.returnType === 'GSTR-3B' || d.documentCategory === 'GSTR3B');
    const gstr2bDocs = docs.filter((d) => d.gstExtract?.returnType === 'GSTR-2B' || d.documentCategory === 'GSTR2B');
    const salesBookDocs = docs.filter((d) => d.gstExtract?.returnType === 'SalesRegister');
    const purchaseBookDocs = docs.filter((d) => d.gstExtract?.returnType === 'PurchaseRegister');
    const accDocs = docs.filter((d) => d.accountingExtract);
    const tdsFvuDocs = docs.filter((d) => d.tdsExtract);
    const certDocs = docs.filter((d) => d.form16Extract || d.form16AExtract);

    // 1. Sales Books / P&L Turnover vs GSTR-1 / 3B
    const gstr1Turnover = gstr1Docs.reduce((s, d) => s + (d.gstExtract?.taxableTurnover || 0), 0);
    const gstr3bTurnover = gstr3bDocs.reduce((s, d) => s + (d.gstExtract?.taxableTurnover || 0), 0);
    const booksTurnover =
      salesBookDocs.reduce((s, d) => s + (d.gstExtract?.taxableTurnover || 0), 0) ||
      accDocs.reduce((s, d) => s + (d.accountingExtract?.totalTurnover || 0), 0);

    if ((gstr1Docs.length > 0 && gstr3bDocs.length > 0) || (gstr1Docs.length > 0 && booksTurnover > 0)) {
      const refA = gstr1Turnover || gstr3bTurnover;
      const refB = booksTurnover || gstr3bTurnover;
      const variance = Math.round(refA - refB);
      out.push({
        id: `drec-gst-out-${uid()}`,
        clientCode: first.clientCode,
        pan: first.pan,
        ay: first.ay,
        fy: first.fy,
        metricKey: 'gst_outward_turnover',
        metricLabel: 'Outward Turnover (Books vs GSTR-1 / GSTR-3B)',
        sectionRef: 'CGST Sec 37 / Rule 59',
        sourceDocIds: [...gstr1Docs, ...gstr3bDocs, ...salesBookDocs, ...accDocs].map((d) => d.docId),
        aisAmount: null,
        tisAmount: null,
        form26AsAmount: null,
        itrPrefillAmount: null,
        form16OrBankAmount: null,
        computationAmount: computations.find((c) => c.code === first.clientCode && c.fy === (first.fy || c.fy))?.businessIncome ?? null,
        gst2bAmount: gstr1Docs.length > 0 ? gstr1Turnover : null,
        booksAmount: booksTurnover > 0 ? booksTurnover : gstr3bDocs.length > 0 ? gstr3bTurnover : null,
        varianceAmount: variance,
        status: Math.abs(variance) <= 100 ? 'Matched' : 'Amount Variance',
        diffCategory: Math.abs(variance) <= 100 ? 'Reporting difference' : 'Amount mismatch',
        explanation:
          Math.abs(variance) <= 100
            ? 'Outward taxable supply reconciles across GSTR-1 / GSTR-3B / Books.'
            : `Outward turnover gap of ₹ ${Math.round(Math.abs(variance)).toLocaleString('en-IN')} between GSTR-1 and Books/3B.`,
        remarks: 'GST Outward Supply Reconciliation',
      });
    }

    // 2. Purchase Register vs GSTR-2B ITC
    if (gstr2bDocs.length > 0 || purchaseBookDocs.length > 0) {
      const itc2b = gstr2bDocs.reduce((s, d) => s + (d.gstExtract?.itcEligible || 0), 0);
      const itcBooks = purchaseBookDocs.reduce(
        (s, d) => s + ((d.gstExtract?.igstAmount || 0) + (d.gstExtract?.cgstAmount || 0) + (d.gstExtract?.sgstAmount || 0)),
        0
      );
      const itc3b = gstr3bDocs.reduce((s, d) => s + (d.gstExtract?.itcClaimed || 0), 0);
      const compareTarget = purchaseBookDocs.length > 0 ? itcBooks : gstr3bDocs.length > 0 ? itc3b : null;
      const variance = compareTarget !== null && gstr2bDocs.length > 0 ? Math.round(itc2b - compareTarget) : 0;
      const status: DocumentReconciliationItem['status'] =
        compareTarget === null || gstr2bDocs.length === 0
          ? 'Missing'
          : Math.abs(variance) <= 100
          ? 'Matched'
          : 'Amount Variance';
      out.push({
        id: `drec-gst-itc-${uid()}`,
        clientCode: first.clientCode,
        pan: first.pan,
        ay: first.ay,
        fy: first.fy,
        metricKey: 'gst_itc_2b',
        metricLabel: 'ITC Claimed vs GSTR-2B Eligible Credit',
        sectionRef: 'CGST Sec 16(2)(aa) / Rule 36(4)',
        sourceDocIds: [...gstr2bDocs, ...purchaseBookDocs, ...gstr3bDocs].map((d) => d.docId),
        aisAmount: null,
        tisAmount: null,
        form26AsAmount: null,
        itrPrefillAmount: null,
        form16OrBankAmount: null,
        computationAmount: null,
        gst2bAmount: gstr2bDocs.length > 0 ? itc2b : null,
        booksAmount: compareTarget,
        varianceAmount: variance,
        status,
        diffCategory:
          status === 'Matched'
            ? 'Timing difference'
            : status === 'Missing'
            ? 'Awaiting supporting document'
            : 'Amount mismatch',
        explanation:
          status === 'Missing'
            ? 'Awaiting matching GSTR-2B or Purchase Register to complete Sec 16(2)(aa) verification.'
            : Math.abs(variance) <= 100
            ? 'GSTR-2B auto-drafted ITC matches books / GSTR-3B.'
            : `ITC variance of ₹ ${Math.round(Math.abs(variance)).toLocaleString('en-IN')} between GSTR-2B and Purchase Register / 3B.`,
        remarks: 'GST ITC 2B vs Books Check',
      });
    }

    // 3. TDS Return vs Form 16 / 16A Certificates
    if (tdsFvuDocs.length > 0 && certDocs.length > 0) {
      const tdsRet = tdsFvuDocs.reduce((s, d) => s + (d.tdsExtract?.totalTdsDeposited || 0), 0);
      const certAmt = certDocs.reduce((s, d) => s + (d.extractedFinancials.tdsAmount || 0), 0);
      const variance = Math.round(tdsRet - certAmt);
      out.push({
        id: `drec-tds-cert-${uid()}`,
        clientCode: first.clientCode,
        pan: first.pan,
        ay: first.ay,
        fy: first.fy,
        metricKey: 'tds_return_vs_certs',
        metricLabel: 'TDS Return Deposited vs Certificates Issued',
        sectionRef: 'Sec 200 / Sec 203',
        sourceDocIds: [...tdsFvuDocs, ...certDocs].map((d) => d.docId),
        aisAmount: null,
        tisAmount: null,
        form26AsAmount: null,
        itrPrefillAmount: null,
        form16OrBankAmount: certAmt,
        computationAmount: null,
        tdsReturnAmount: tdsRet,
        varianceAmount: variance,
        status: Math.abs(variance) <= 10 ? 'Matched' : 'Amount Variance',
        diffCategory: Math.abs(variance) <= 10 ? 'Reporting difference' : 'Amount mismatch',
        explanation:
          Math.abs(variance) <= 10
            ? 'TDS quarterly FVU total aligns with issued certificates.'
            : `Difference of ₹ ${Math.round(Math.abs(variance)).toLocaleString('en-IN')} between TDS FVU and issued Form 16/16A certificates.`,
        remarks: 'TDS Return vs Certificate Verification',
      });
    }
  }

  return out;
}

// ============================================================================
// CLIENT DOCUMENT COMPLETENESS ENGINE & APPROVAL-GATED REQUEST BUILDER (§10-§11)
// ============================================================================

export function evaluateClientDocumentCompletenessMatrix(params: {
  client: ClientMaster | undefined;
  state: AppState;
  fy: string;
}): ClientDocumentCompletenessMatrix {
  const { client, state, fy } = params;
  const now = new Date().toISOString();

  if (!client) {
    return {
      clientCode: 'GENERAL',
      clientName: 'Select a Client',
      constitution: 'All Entities',
      fy,
      evaluatedAt: now,
      items: [],
      countsByStatus: {
        Required: 0, Received: 0, Analysed: 0, 'Partially Readable': 0, 'Needs Verification': 0,
        Missing: 0, Expired: 0, Duplicated: 0, 'Awaiting Clarification': 0, Approved: 0, Pending: 0,
      },
      mandatoryMissingCount: 0,
    };
  }

  const clientDocs = (state.documentIntelligenceRecords || []).filter(
    (r) => r.clientCode === client.code && (!r.fy || r.fy === fy)
  );
  const centralDocs = (state.centralDocuments || []).filter(
    (d) => !d.isArchived && d.clientCode === client.code && (d.fy === 'Permanent' || d.fy === fy)
  );
  const constitution = client.constitution || client.category || 'Individual';
  const isCompany = /company|corporate|private|public/i.test(constitution);
  const isFirmLlp = /firm|llp/i.test(constitution);
  const isTrust = /trust|aop|society/i.test(constitution);

  // Detect dynamic income triggers from uploaded documents
  const hasBankInterestHint = clientDocs.some(
    (d) =>
      (d.extractedFinancials.interestIncome || 0) > 0 ||
      (d.bankExtract?.interestEarnedDetected || 0) > 0 ||
      (d.aisExtract?.interestReported || 0) > 0
  );
  const hasCapitalGainsHint = clientDocs.some(
    (d) => (d.extractedFinancials.capitalGainsIncome || 0) > 0 || (d.aisExtract?.securitiesReported || 0) > 0
  );
  const hasSalaryHint = clientDocs.some(
    (d) => (d.extractedFinancials.salaryIncome || 0) > 0 || (d.aisExtract?.salaryReported || 0) > 0
  );
  const hasForeignHint =
    Boolean(client.suitesActive?.global_tax) ||
    clientDocs.some((d) => Boolean(d.foreignTaxExtract) || /FOREIGN|DTAA|USD|EUR|GBP/i.test(d.rawTextSnippet || ''));
  const hasAuditHint =
    Boolean(client.suitesActive?.audit) ||
    clientDocs.some((d) => (d.accountingExtract?.totalTurnover || 0) >= 10_000_000 || d.documentCategory === 'Audit3CD');

  const specs: Array<{
    id: string;
    documentType: string;
    suite: string;
    necessity: ClientDocCompletenessItem['necessity'];
    triggerReason: string;
    matchFn: (r: DocumentIntelligenceRecord) => boolean;
    matchCentralFn?: (c: NonNullable<AppState['centralDocuments']>[number]) => boolean;
  }> = [
    {
      id: 'req-pan-kyc',
      documentType: 'PAN Card / Entity KYC Proof',
      suite: 'Client Master',
      necessity: 'Mandatory',
      triggerReason: 'Base identity mandatory across all suites.',
      matchFn: (r) => r.documentCategory === 'PANCard' || Boolean(client.pan),
      matchCentralFn: (c) => /PAN|KYC|02/i.test(`${c.docCategory} ${c.subfolderCode}`),
    },
    {
      id: 'req-ais-26as',
      documentType: is2025Act(fy, 'fy') ? 'Form 168 / AIS / TIS Statement' : 'AIS / TIS & Form 26AS Statement',
      suite: 'Income Tax',
      necessity: 'Mandatory',
      triggerReason: `Required for ${is2025Act(fy, 'fy') ? 'Tax Year 2026-27+ Sec 510' : 'AY/FY Income Tax'} tax credit & SFT check.`,
      matchFn: (r) => ['AIS', 'TIS', 'Form26AS', 'Form168'].includes(r.documentCategory),
      matchCentralFn: (c) => /26AS|AIS|TIS|168/i.test(`${c.docCategory} ${c.fileName}`),
    },
    {
      id: 'req-bank-stmt',
      documentType: 'Bank Statement(s) (Full FY)',
      suite: 'Banking & Income Tax',
      necessity: 'Mandatory',
      triggerReason: 'Required for interest check, cash/audit trails, and ledger recon.',
      matchFn: (r) => r.documentCategory === 'BankStatement',
      matchCentralFn: (c) => /BANK|10/i.test(`${c.docCategory} ${c.subfolderCode}`),
    },
  ];

  if (hasSalaryHint || (!isCompany && !isFirmLlp && !isTrust)) {
    specs.push({
      id: 'req-form16',
      documentType: 'Form 16 (Part A & Part B)',
      suite: 'Income Tax',
      necessity: hasSalaryHint ? 'Mandatory' : 'Conditional',
      triggerReason: hasSalaryHint ? 'Salary income detected in AIS/26AS/bank.' : 'Required if assessee has salaried employment.',
      matchFn: (r) => r.documentCategory === 'Form16' || r.documentCategory === 'Form130',
      matchCentralFn: (c) => /FORM\s*16\b|130/i.test(`${c.docCategory} ${c.fileName}`),
    });
  }
  if (hasBankInterestHint) {
    specs.push({
      id: 'req-int-cert',
      documentType: 'Bank Savings / FD Interest Certificate',
      suite: 'Income Tax',
      necessity: 'Mandatory',
      triggerReason: 'Interest income or TDS Sec 194A triggered from AIS/Bank Statement.',
      matchFn: (r) => r.documentCategory === 'InterestCertificate',
      matchCentralFn: (c) => /INTEREST/i.test(`${c.docCategory} ${c.fileName}`),
    });
  }
  if (hasCapitalGainsHint) {
    specs.push({
      id: 'req-cg-broker',
      documentType: 'Broker Capital Gains P&L & Demat Holding Statement',
      suite: 'Income Tax',
      necessity: 'Mandatory',
      triggerReason: 'Securities/SFT-017/Capital Gains entry triggered from uploaded data.',
      matchFn: (r) => r.documentCategory === 'CapitalGainsStatement',
      matchCentralFn: (c) => /CAPITAL|DEMAT|BROKER/i.test(`${c.docCategory} ${c.fileName}`),
    });
  }
  if (client.suitesActive?.gst || Boolean(client.gstin)) {
    specs.push(
      {
        id: 'req-gst-reg',
        documentType: 'GST Registration Certificate (REG-06)',
        suite: 'GST',
        necessity: 'Mandatory',
        triggerReason: 'Client registered under GSTIN.',
        matchFn: (r) => r.documentCategory === 'GSTRegistration',
        matchCentralFn: (c) => /REG-?06|GSTIN/i.test(`${c.docCategory} ${c.fileName}`),
      },
      {
        id: 'req-gst-returns',
        documentType: 'GSTR-1, GSTR-2B & GSTR-3B Data / Returns',
        suite: 'GST',
        necessity: 'Mandatory',
        triggerReason: 'Active GST suite requires outward/ITC reconciliation.',
        matchFn: (r) => ['GSTR1', 'GSTR2B', 'GSTR3B', 'GSTR9', 'GSTStatement'].includes(r.documentCategory),
        matchCentralFn: (c) => /GSTR|05/i.test(`${c.docCategory} ${c.subfolderCode}`),
      }
    );
  }
  if (client.suitesActive?.tds || Boolean(client.tan)) {
    specs.push({
      id: 'req-tds-fvu',
      documentType: 'Quarterly TDS Returns (24Q/26Q/27Q / Form 138/140)',
      suite: 'TDS/TCS',
      necessity: 'Mandatory',
      triggerReason: 'Client holds active TAN / TDS obligations.',
      matchFn: (r) => ['TdsFvuReturn', 'ConsolidatedFile', 'Form138', 'Form140', 'Form144'].includes(r.documentCategory),
      matchCentralFn: (c) => /24Q|26Q|27Q|FVU|07/i.test(`${c.docCategory} ${c.subfolderCode}`),
    });
  }
  if (isFirmLlp || isCompany || client.suitesActive?.accounting || hasAuditHint) {
    specs.push({
      id: 'req-tb-financials',
      documentType: 'Trial Balance, P&L & Balance Sheet',
      suite: 'Accounting',
      necessity: 'Mandatory',
      triggerReason: 'Entity books required for statutory financial preparation & Tax Computation.',
      matchFn: (r) => ['TrialBalance', 'FinancialStatements', 'TallyXmlErp'].includes(r.documentCategory),
      matchCentralFn: (c) => /TRIAL|BALANCE SHEET|TALLY|09/i.test(`${c.docCategory} ${c.subfolderCode}`),
    });
  }
  if (isFirmLlp) {
    specs.push({
      id: 'req-deed-capital',
      documentType: 'Partnership Deed / LLP Agreement & Partner Capital Accounts',
      suite: 'Tax Audit & Income Tax',
      necessity: 'Mandatory',
      triggerReason: 'Constitution requires Sec 40(b) remuneration/interest check.',
      matchFn: (r) => r.documentCategory === 'PartnershipDeed',
      matchCentralFn: (c) => /DEED|LLP AGREEMENT/i.test(`${c.docCategory} ${c.fileName}`),
    });
  }
  if (isCompany) {
    specs.push({
      id: 'req-mca-roc',
      documentType: 'MCA / ROC Filings (AOC-4 / MGT-7) & Shareholding Register',
      suite: 'Company Tax / ROC',
      necessity: 'Mandatory',
      triggerReason: 'Company constitution requires ROC/Shareholding & MAT checks.',
      matchFn: (r) => ['McaRocFiling', 'ShareholdingRegister'].includes(r.documentCategory),
      matchCentralFn: (c) => /AOC-?4|MGT-?7|ROC|04/i.test(`${c.docCategory} ${c.subfolderCode}`),
    });
  }
  if (hasAuditHint) {
    specs.push({
      id: 'req-audit-3cd',
      documentType: 'Tax Audit Report (Form 3CA/3CB-3CD) & Depreciation Schedule',
      suite: 'Tax Audit',
      necessity: 'Mandatory',
      triggerReason: 'Tax Audit applicability detected from turnover / Audit suite activation.',
      matchFn: (r) => r.documentCategory === 'Audit3CD',
      matchCentralFn: (c) => /3CD|AUDIT|08/i.test(`${c.docCategory} ${c.subfolderCode}`),
    });
  }
  if (hasForeignHint) {
    specs.push({
      id: 'req-foreign-ftc',
      documentType: 'Foreign Income Proofs, TRC & Form 67 / DTAA Docs',
      suite: 'Global Tax / DTAA',
      necessity: 'Mandatory',
      triggerReason: 'Foreign currency income or DTAA/FTC triggered from client data.',
      matchFn: (r) => r.documentCategory === 'ForeignIncomeFTC',
      matchCentralFn: (c) => /FORM 67|FOREIGN|DTAA/i.test(`${c.docCategory} ${c.fileName}`),
    });
  }

  const countsByStatus: Record<ClientDocumentCompletenessStatus, number> = {
    Required: 0, Received: 0, Analysed: 0, 'Partially Readable': 0, 'Needs Verification': 0,
    Missing: 0, Expired: 0, Duplicated: 0, 'Awaiting Clarification': 0, Approved: 0, Pending: 0,
  };

  const items: ClientDocCompletenessItem[] = specs.map((sp) => {
    const matched = clientDocs.filter(sp.matchFn);
    const matchedCentral = sp.matchCentralFn ? centralDocs.filter(sp.matchCentralFn) : [];
    let status: ClientDocumentCompletenessStatus = 'Missing';

    if (matched.length > 0) {
      if (matched.some((m) => m.reviewStatus === 'Approved' || m.reviewStatus === 'Applied to Return')) {
        status = 'Approved';
      } else if (matched.some((m) => m.uploadStatus === 'Duplicate Detected') && matched.length > 1) {
        status = 'Duplicated';
      } else if (matched.some((m) => m.extractionStatus === 'OCR / Review Required' || m.extractionStatus === 'Partial')) {
        status = 'Partially Readable';
      } else if (matched.some((m) => m.reviewStatus === 'Needs Clarification' || m.extractionStatus === 'Password Required')) {
        status = 'Awaiting Clarification';
      } else if (matched.some((m) => m.validationStatus === 'Warning' || m.validationStatus === 'Failed' || m.panMismatch)) {
        status = 'Needs Verification';
      } else if (matched.some((m) => m.extractionStatus === 'Extracted')) {
        status = 'Analysed';
      } else {
        status = 'Received';
      }
    } else if (matchedCentral.length > 0) {
      status = 'Received';
    } else {
      status = sp.necessity === 'Mandatory' ? 'Missing' : 'Required';
    }

    countsByStatus[status] += 1;
    return {
      id: sp.id,
      documentType: sp.documentType,
      suite: sp.suite,
      necessity: sp.necessity,
      status,
      triggerReason: sp.triggerReason,
      linkedDocIds: matched.map((m) => m.docId),
    };
  });

  const mandatoryMissingCount = items.filter(
    (i) => i.necessity === 'Mandatory' && (i.status === 'Missing' || i.status === 'Partially Readable' || i.status === 'Awaiting Clarification')
  ).length;

  return {
    clientCode: client.code,
    clientName: client.name,
    constitution,
    fy,
    evaluatedAt: now,
    items,
    countsByStatus,
    mandatoryMissingCount,
  };
}

export function buildClientDocumentRequestDraft(params: {
  matrix: ClientDocumentCompletenessMatrix;
  client: ClientMaster;
  actorName: string;
}): ClientDocumentRequestDraft {
  const { matrix, client, actorName } = params;
  const actionable = matrix.items.filter((i) =>
    ['Missing', 'Required', 'Partially Readable', 'Awaiting Clarification', 'Expired'].includes(i.status)
  );
  const missingListLines =
    actionable.length > 0
      ? actionable.map((i, idx) => `${idx + 1}. [${i.necessity}] ${i.documentType} (${i.suite}) — Status: ${i.status} (${i.triggerReason})`).join('\n')
      : 'All currently required statutory documents are received.';

  const subject = `Document Request: ${client.name} (${client.code}) — FY ${matrix.fy} Compliance Checklist`;
  const bodyText = `Dear ${client.contactPerson || client.name},

As part of our statutory review for ${client.name} (PAN: ${client.pan || 'On File'}) for FY ${matrix.fy}, please share the following pending/clarification documents so we can complete verification cleanly:

${missingListLines}

Note: Please upload clear searchable PDFs/Excel files (or provide authorised PDF passwords separately if encrypted). No draft returns will be finalized until these items are verified.

Regards,
${actorName}`;

  return {
    id: `creq-${uid()}`,
    clientCode: client.code,
    clientName: client.name,
    fy: matrix.fy,
    recipientEmail: client.email || '',
    recipientName: client.contactPerson || client.name,
    subject,
    bodyText,
    missingItems: actionable.map((i) => ({
      documentType: i.documentType,
      suite: i.suite,
      necessity: i.necessity,
      reason: `${i.status}: ${i.triggerReason}`,
    })),
    status: 'Draft Generated',
    createdAt: new Date().toISOString(),
    createdBy: actorName,
  };
}

// ============================================================================
// MASTER DOCUMENT INTELLIGENCE REPORT GENERATOR (SECTIONS A-G, §15)
// ============================================================================

export function buildMasterDocumentIntelligenceReport(params: {
  clientCode: string;
  state: AppState;
  actorName: string;
}): MasterDocumentIntelligenceReport {
  const { clientCode, state, actorName } = params;
  const client = (state.clients || []).find((c) => c.code === clientCode);
  const docs = (state.documentIntelligenceRecords || []).filter(
    (d) => clientCode === 'ALL' || d.clientCode === clientCode
  );
  const recons = (state.documentReconciliations || []).filter(
    (r) => clientCode === 'ALL' || r.clientCode === clientCode
  );
  const completeness = client
    ? evaluateClientDocumentCompletenessMatrix({ client, state, fy: state.ui?.fy || '2025-26' })
    : undefined;

  const activeSuites = client
    ? Object.entries(client.suitesActive || {}).filter(([, v]) => Boolean(v)).map(([k]) => k.toUpperCase())
    : Array.from(new Set(docs.flatMap((d) => d.linkedSuites || [])));

  const unverifiedOrLowQuality = docs.filter(
    (d) =>
      d.ocrQualityMetrics?.isLowQualityScan ||
      d.extractionStatus === 'OCR / Review Required' ||
      d.extractionStatus === 'Partial' ||
      d.extractionStatus === 'Password Required' ||
      d.confidenceLevel === 'Low'
  );

  const sectionCExtractedFinancials: MasterDocumentIntelligenceReport['sectionCExtractedFinancials'] = [];
  for (const d of docs) {
    const prov = d.fieldProvenance || {};
    Object.values(prov).forEach((p) => {
      if (p.extractedValue !== null && p.extractedValue !== '') {
        sectionCExtractedFinancials.push({
          headLabel: p.fieldLabel,
          valueDisplay: p.displayValue,
          sourceFileName: d.originalFileName,
          sourceLocation: [p.sheetName, p.cellRef, p.pageNumber ? `Page ${p.pageNumber}` : ''].filter(Boolean).join(' · ') || 'Document Root',
          colorCode: p.colorCode,
        });
      }
    });
  }

  return {
    reportId: `MDR-${uid().slice(0, 8).toUpperCase()}`,
    generatedAt: new Date().toISOString(),
    generatedBy: actorName,
    clientCode: client?.code || clientCode,
    clientName: client?.name || 'All Practice Clients',
    pan: client?.pan || docs.find((d) => d.pan)?.pan || null,
    fy: state.ui?.fy || docs[0]?.fy || null,
    sectionAClientSummary: {
      constitution: client?.constitution || client?.category || 'Multi-Entity / Unassigned',
      activeSuites: activeSuites.length > 0 ? activeSuites : ['INCOME TAX'],
      totalDocumentsAnalysed: docs.length,
      readabilitySummary:
        unverifiedOrLowQuality.length > 0
          ? `${docs.length - unverifiedOrLowQuality.length} readable; ${unverifiedOrLowQuality.length} require scan/OCR/password clarification.`
          : docs.length > 0
          ? `All ${docs.length} uploaded document(s) parsed cleanly with source traceability.`
          : 'No documents uploaded yet.',
    },
    sectionBInventory: docs.map((d) => ({
      docId: d.docId,
      fileName: d.originalFileName,
      category: d.documentCategory,
      stage16: d.processingStage16 || resolve16StageProcessingStatus(d),
      confidence: d.confidenceLevel,
      pagesOrSheets: d.qualityReport?.pagesOrSheetsProcessed || 1,
      recordsCount: d.interpretedTransactions?.length || d.qualityReport?.recordsIdentified || 0,
      hiddenRowsCount: (d.extractedTables || []).reduce((s, t) => s + (t.hiddenRowCount || 0), 0),
    })),
    sectionCExtractedFinancials: sectionCExtractedFinancials.slice(0, 250),
    sectionDReconciliationDifferences: recons.map((r) => ({
      metricLabel: r.metricLabel,
      varianceAmount: r.varianceAmount,
      diffCategory: r.diffCategory || 'Unexplained difference',
      status: r.status,
      explanation: r.explanation || r.remarks,
    })),
    sectionEWarningsAndMissingDocs: {
      warnings: Array.from(new Set(docs.flatMap((d) => [...d.validationErrors, ...d.validationWarnings]))),
      missingMandatoryDocs: completeness
        ? completeness.items.filter((i) => i.necessity === 'Mandatory' && i.status === 'Missing').map((i) => i.documentType)
        : [],
      unverifiedOrLowQualityDocs: unverifiedOrLowQuality.map((d) => `${d.originalFileName} (${d.extractionStatus})`),
    },
    sectionFPendingReviewDecisions: [
      ...docs.filter((d) => d.reviewStatus !== 'Approved' && d.reviewStatus !== 'Applied to Return').map(
        (d) => `Review & approve "${d.originalFileName}" (${d.documentCategory}, Stage: ${d.processingStage16 || resolve16StageProcessingStatus(d)})`
      ),
      ...recons.filter((r) => r.status !== 'Matched').map(
        (r) => `Resolve ${r.metricLabel} variance (₹ ${Math.round(Math.abs(r.varianceAmount)).toLocaleString('en-IN')})`
      ),
    ],
    sectionGFinalVerificationNote:
      'Audit Integrity Notice: All extracted figures remain linked to original files, worksheets, cells, and page numbers for Chartered Accountant inspection. This automated verification report highlights discrepancies, low-quality scans, and missing documents; human Chartered Accountant inspection and approval remain mandatory prior to statutory filing.',
  };
}
