import {
  AppState,
  ChallanRow,
  DeducteeRow,
  Deductor,
  FilingRecord,
  QuarterKey,
  TdsControlChecklistItem,
  TdsControlStage,
} from '../types';
import {
  calcDeducteeTdsRate,
  diff,
  getAllSectionsForRegime,
  is2025Act,
  okPan,
  okTan,
  tdsDue,
  todayISO,
} from './tds';

export interface TdsInsightItem {
  id: string;
  category: 'Potential Savings' | 'Deductor Error' | 'Quarterly Optimisation';
  severity: 'Critical' | 'High' | 'Medium' | 'Advisory';
  title: string;
  summary: string;
  statutoryBasis: string;
  calculationWorking: string;
  sourceReference: string;
  confidencePct: number;
  estimatedImpactInr: number;
  clientCode: string;
  deductorName: string;
  quarter: string;
  form: string;
  supportingRecords: Array<{
    recordId: string;
    deducteeName: string;
    pan: string;
    section: string;
    amountPaid: number;
    tdsDeducted: number;
  }>;
}

export interface TdsAiInsightsReport {
  generatedAt: string;
  actLabel: string;
  fy: string;
  totalRecordsAnalysed: number;
  totalDeducteesAnalysed: number;
  potentialSavingsInr: number;
  criticalExposureInr: number;
  interestAndFeeExposureInr: number;
  complianceHealthScore: number;
  highRiskDeductorCount: number;
  savingsInsights: TdsInsightItem[];
  errorInsights: TdsInsightItem[];
  optimisationInsights: TdsInsightItem[];
  advisoryDisclaimer: string;
}

function numVal(v: string | number | undefined): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const parsed = parseFloat(String(v || '0').replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function getQuarterRecords(
  records: FilingRecord[],
  fy: string,
  clientCode?: string,
  quarter?: string
): FilingRecord[] {
  return (records || []).filter((r) => {
    if (fy && r.fy !== fy) return false;
    if (clientCode && r.code !== clientCode) return false;
    if (quarter && quarter !== 'ALL' && r.q !== quarter) return false;
    return true;
  });
}

function getSectionBaseRateAndThreshold(sectionCode: string, act2025: boolean): {
  rate: number;
  threshold: number;
  note: string;
  clauseRef: string;
} {
  const clean = (sectionCode || '').trim().toUpperCase();
  const sections = getAllSectionsForRegime(act2025);
  const matched = sections.find(
    (s) =>
      String(s.code || '').toUpperCase() === clean ||
      String(s.correspondingCode || '').toUpperCase() === clean ||
      (clean && String(s.code || '').toUpperCase().includes(clean))
  );
  if (matched) {
    const rateNum = parseFloat(String(matched.defaultRate || '').replace(/[^0-9.]/g, '')) || 10;
    const threshNum =
      parseFloat(String(matched.threshold || '').replace(/,/g, '').replace(/[^0-9.]/g, '')) || 0;
    return {
      rate: rateNum,
      threshold: threshNum,
      note: matched.description || matched.name,
      clauseRef: act2025 ? matched.code : matched.correspondingCode || matched.code,
    };
  }
  if (clean.includes('194C') || clean.includes('393C')) {
    return { rate: 2, threshold: 30000, note: '1% Ind/HUF, 2% Company/Firm', clauseRef: act2025 ? 'Cl. 393(1)' : '194C' };
  }
  if (clean.includes('194J') || clean.includes('393J')) {
    return { rate: 10, threshold: 50000, note: '2% Technical 194J(a), 10% Professional 194J(b)', clauseRef: act2025 ? 'Cl. 393(1)' : '194J' };
  }
  if (clean.includes('194I') || clean.includes('393I')) {
    return { rate: 10, threshold: 50000, note: '2% Plant/Machinery, 10% Land/Building', clauseRef: act2025 ? 'Cl. 393(1)' : '194I' };
  }
  if (clean.includes('194H') || clean.includes('393H')) {
    return { rate: 2, threshold: 20000, note: '2% Commission / Brokerage', clauseRef: act2025 ? 'Cl. 393(1)' : '194H' };
  }
  if (clean.includes('194A') || clean.includes('393A')) {
    return { rate: 10, threshold: 50000, note: '10% Interest other than securities', clauseRef: act2025 ? 'Cl. 393(1)' : '194A' };
  }
  return { rate: 10, threshold: 30000, note: 'Standard statutory rate', clauseRef: clean || 'Sec 194' };
}

export function analyzeTdsWorkspaceIntelligence(
  state: AppState,
  filters?: { fy?: string; quarter?: string; clientCode?: string }
): TdsAiInsightsReport {
  const fy = filters?.fy || state.ui?.fy || '2025-26';
  const quarter = filters?.quarter || 'ALL';
  const clientCode = filters?.clientCode || state.ui?.client || '';
  const act2025 = is2025Act(state.ui?.yearMode === 'ty' ? state.ui?.ty : fy, state.ui?.yearMode || 'fy');
  const actLabel = act2025 ? 'Income-tax Act, 2025 (Clauses 392–394)' : 'Income-tax Act, 1961 (Chapter XVII-B)';

  const scopedRecords = getQuarterRecords(state.records || [], fy, clientCode, quarter);
  const deductorsByCode = new Map<string, Deductor>();
  (state.deductors || []).forEach((d) => deductorsByCode.set(d.code, d));

  const savingsInsights: TdsInsightItem[] = [];
  const errorInsights: TdsInsightItem[] = [];
  const optimisationInsights: TdsInsightItem[] = [];
  const highRiskCodes = new Set<string>();

  let totalDeducteesAnalysed = 0;
  let potentialSavingsInr = 0;
  let criticalExposureInr = 0;
  let interestAndFeeExposureInr = 0;

  // 1. Validate Deductor Masters (PAN / TAN validity)
  (state.deductors || [])
    .filter((d) => !clientCode || d.code === clientCode)
    .forEach((d) => {
      const invalidTan = !okTan(d.tan);
      const invalidPan = Boolean(d.pan) && !okPan(d.pan);
      if (invalidTan || invalidPan) {
        highRiskCodes.add(d.code);
        errorInsights.push({
          id: `err-ded-${d.code}`,
          category: 'Deductor Error',
          severity: 'Critical',
          title: `Deductor Master Format Alert: ${d.name || d.code}`,
          summary: `${invalidTan ? `Invalid or missing TAN (${d.tan || 'BLANK'})` : ''}${invalidTan && invalidPan ? ' and ' : ''}${invalidPan ? `Invalid PAN (${d.pan})` : ''}. CPC-TDS / FVU validation rejects statements with non-conforming TAN/PAN.`,
          statutoryBasis: act2025 ? 'Income-tax Act, 2025 (TAN Verification Rule)' : 'Sec 203A (TAN Requirement) & FVU Rule 4.1',
          calculationWorking: `TAN regex ^[A-Z]{4}\\d{5}[A-Z]$ failed=${invalidTan}; PAN regex failed=${invalidPan}`,
          sourceReference: `Deductor Master · Code ${d.code}`,
          confidencePct: 99,
          estimatedImpactInr: 10000,
          clientCode: d.code,
          deductorName: d.name || d.code,
          quarter: 'Master',
          form: 'All',
          supportingRecords: [],
        });
      }
    });

  // 2. Analyze every FilingRecord's deductees, challans & due dates
  const today = todayISO();
  const certKeys = new Set(
    (state.tdsCertificates || [])
      .filter((c) => c.fy === fy)
      .map((c) => `${c.code}|${c.q}|${c.certType}`)
  );

  scopedRecords.forEach((rec) => {
    const ded = deductorsByCode.get(rec.code);
    const dedName = ded?.name || rec.code;
    const deductees: DeducteeRow[] = rec.deductees || [];
    const challans: ChallanRow[] = rec.challans || [];
    totalDeducteesAnalysed += deductees.length;

    const invalidPanRows: DeducteeRow[] = [];
    const shortDeductRows: Array<{ row: DeducteeRow; expected: number; shortfall: number; basis: string }> = [];
    const excessDeductRows: Array<{ row: DeducteeRow; expected: number; excess: number; basis: string }> = [];
    const thresholdCandidates: DeducteeRow[] = [];
    const seenKeys = new Map<string, DeducteeRow[]>();

    deductees.forEach((row) => {
      const amt = numVal(row.amountPaid);
      const tds = numVal(row.tdsDeducted);
      const panValid = okPan(row.pan);

      if (!panValid && amt > 0) {
        invalidPanRows.push(row);
      }

      const secInfo = getSectionBaseRateAndThreshold(row.section, act2025);
      const hasLowerCert = row.lowerDeductionCert === 'Yes' || Boolean(row.certNo);
      const rateStr = calcDeducteeTdsRate(
        row.section,
        row.deducteeType,
        panValid ? 'Valid PAN' : 'Invalid PAN',
        hasLowerCert,
        row.rate
      );
      const statutoryRate = parseFloat(rateStr.replace(/[^0-9.]/g, '')) || secInfo.rate;
      const customRate = numVal(row.rate);
      const effectiveRate = hasLowerCert && customRate > 0 ? Math.min(statutoryRate, customRate) : statutoryRate;
      const expectedTds = panValid
        ? Math.round((amt * effectiveRate) / 100)
        : Math.round((amt * 20) / 100);

      if (tds + 5 < expectedTds) {
        shortDeductRows.push({
          row,
          expected: expectedTds,
          shortfall: expectedTds - tds,
          basis: !panValid
            ? `Invalid/Missing PAN attracts 20% higher TDS u/s ${act2025 ? 'Cl. 398 / 206AA equiv.' : 'Sec 206AA'}`
            : `Statutory ${effectiveRate}% on ₹${amt.toLocaleString('en-IN')} = ₹${expectedTds.toLocaleString('en-IN')} vs deducted ₹${tds.toLocaleString('en-IN')}`,
        });
      } else if (tds > expectedTds + 25 && amt > 0 && panValid) {
        excessDeductRows.push({
          row,
          expected: expectedTds,
          excess: tds - expectedTds,
          basis: `Deducted ₹${tds.toLocaleString('en-IN')} (${((tds / amt) * 100).toFixed(2)}%) vs standard ${effectiveRate}% (₹${expectedTds.toLocaleString('en-IN')})`,
        });
      }

      if (secInfo.threshold > 0 && amt > 0 && amt < secInfo.threshold && tds > 0 && !hasLowerCert) {
        thresholdCandidates.push(row);
      }

      const dupKey = `${(row.pan || '').toUpperCase()}|${row.section}|${row.paymentDate}|${amt}`;
      const list = seenKeys.get(dupKey) || [];
      list.push(row);
      seenKeys.set(dupKey, list);
    });

    // Invalid PAN 206AA Exposure
    if (invalidPanRows.length > 0) {
      highRiskCodes.add(rec.code);
      const exposure = invalidPanRows.reduce(
        (s, r) => s + Math.max(0, Math.round((numVal(r.amountPaid) * 20) / 100) - numVal(r.tdsDeducted)),
        0
      );
      criticalExposureInr += exposure;
      errorInsights.push({
        id: `err-206aa-${rec.id}`,
        category: 'Deductor Error',
        severity: 'Critical',
        title: `Missing / Invalid PAN (${invalidPanRows.length} entries) · 20% Sec 206AA Exposure`,
        summary: `${invalidPanRows.length} deductee row(s) in ${rec.form} ${rec.q} lack a valid 10-character PAN. Short-deduction demand @ 20% may trigger TRACES default notice.`,
        statutoryBasis: act2025 ? 'Income-tax Act, 2025 Clause 398 (20% Higher TDS)' : 'Section 206AA of Income-tax Act, 1961',
        calculationWorking: `Sum of [20% of Gross Amount − TDS Deducted] across ${invalidPanRows.length} invalid PAN row(s) = ₹${exposure.toLocaleString('en-IN')}`,
        sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
        confidencePct: 98,
        estimatedImpactInr: exposure,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: invalidPanRows.slice(0, 6).map((r) => ({
          recordId: rec.id,
          deducteeName: r.name,
          pan: r.pan || 'MISSING',
          section: r.section,
          amountPaid: numVal(r.amountPaid),
          tdsDeducted: numVal(r.tdsDeducted),
        })),
      });
    }

    // Short Deduction
    if (shortDeductRows.length > 0) {
      highRiskCodes.add(rec.code);
      const totalShort = shortDeductRows.reduce((s, x) => s + x.shortfall, 0);
      criticalExposureInr += totalShort;
      errorInsights.push({
        id: `err-short-${rec.id}`,
        category: 'Deductor Error',
        severity: 'High',
        title: `Short TDS Deduction Detected (${shortDeductRows.length} row(s))`,
        summary: `Actual TDS deducted is lower than applicable statutory rate on ${shortDeductRows.length} transaction(s) in ${rec.form} ${rec.q}.`,
        statutoryBasis: act2025 ? 'IT Act 2025 Clause 393 & 399 (Assessee in Default)' : 'Section 201(1) / Short Deduction CPC-TDS Default',
        calculationWorking: shortDeductRows.slice(0, 3).map((x) => `${x.row.name}: ${x.basis}`).join(' | '),
        sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
        confidencePct: 93,
        estimatedImpactInr: totalShort,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: shortDeductRows.slice(0, 6).map((x) => ({
          recordId: rec.id,
          deducteeName: x.row.name,
          pan: x.row.pan,
          section: x.row.section,
          amountPaid: numVal(x.row.amountPaid),
          tdsDeducted: numVal(x.row.tdsDeducted),
        })),
      });
    }

    // Excess Deduction Savings
    if (excessDeductRows.length > 0) {
      const totalExcess = excessDeductRows.reduce((s, x) => s + x.excess, 0);
      potentialSavingsInr += totalExcess;
      savingsInsights.push({
        id: `sav-excess-${rec.id}`,
        category: 'Potential Savings',
        severity: 'High',
        title: `Excess TDS Deducted Beyond Statutory Rate (${excessDeductRows.length} entry/entries)`,
        summary: `Cash outflow of ₹${totalExcess.toLocaleString('en-IN')} was withheld above standard section rates in ${rec.form} ${rec.q}. Verify vendor PAN category (e.g., 194C 1% Ind/HUF vs 2% Co; 194J(a) 2% Tech vs 194J(b) 10% Prof) or Form 13 Sec 197 certificate.`,
        statutoryBasis: act2025 ? 'IT Act 2025 Clause 393 & 395 (Lower Deduction)' : 'Sec 194C / 194J(a)-(b) / Sec 197 & Rule 28',
        calculationWorking: excessDeductRows.slice(0, 3).map((x) => `${x.row.name}: ${x.basis}`).join(' | '),
        sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
        confidencePct: 91,
        estimatedImpactInr: totalExcess,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: excessDeductRows.slice(0, 6).map((x) => ({
          recordId: rec.id,
          deducteeName: x.row.name,
          pan: x.row.pan,
          section: x.row.section,
          amountPaid: numVal(x.row.amountPaid),
          tdsDeducted: numVal(x.row.tdsDeducted),
        })),
      });
    }

    // Threshold Optimization
    if (thresholdCandidates.length > 0) {
      const threshAmt = thresholdCandidates.reduce((s, r) => s + numVal(r.tdsDeducted), 0);
      potentialSavingsInr += threshAmt;
      savingsInsights.push({
        id: `sav-thresh-${rec.id}`,
        category: 'Potential Savings',
        severity: 'Advisory',
        title: `Below Single-Transaction Statutory Threshold (${thresholdCandidates.length} row(s))`,
        summary: `TDS of ₹${threshAmt.toLocaleString('en-IN')} was deducted on invoices individually below statutory threshold. Confirm whether annual aggregate threshold was crossed before remitting.`,
        statutoryBasis: act2025 ? 'IT Act 2025 Clause 393 Threshold Schedule' : 'Applicable Section Threshold Limits (194C/194J/194H)',
        calculationWorking: `Sum of TDS on sub-threshold transactions = ₹${threshAmt.toLocaleString('en-IN')} (validate annual aggregate limit per vendor PAN)`,
        sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
        confidencePct: 82,
        estimatedImpactInr: threshAmt,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: thresholdCandidates.slice(0, 5).map((r) => ({
          recordId: rec.id,
          deducteeName: r.name,
          pan: r.pan,
          section: r.section,
          amountPaid: numVal(r.amountPaid),
          tdsDeducted: numVal(r.tdsDeducted),
        })),
      });
    }

    // Sec 197 LDC Candidate Identification
    const vendorTotals = new Map<string, { name: string; pan: string; sec: string; amt: number; tds: number }>();
    deductees.forEach((r) => {
      if (!r.pan || r.lowerDeductionCert === 'Yes' || r.certNo) return;
      const cur = vendorTotals.get(r.pan) || { name: r.name, pan: r.pan, sec: r.section, amt: 0, tds: 0 };
      cur.amt += numVal(r.amountPaid);
      cur.tds += numVal(r.tdsDeducted);
      vendorTotals.set(r.pan, cur);
    });
    const highVolumeVendors = Array.from(vendorTotals.values()).filter((v) => v.tds >= 50000);
    if (highVolumeVendors.length > 0) {
      const potentialCashflow = Math.round(highVolumeVendors.reduce((s, v) => s + v.tds * 0.4, 0));
      savingsInsights.push({
        id: `sav-197-${rec.id}`,
        category: 'Potential Savings',
        severity: 'Advisory',
        title: `Sec 197 Lower Deduction Certificate Working Opportunity (${highVolumeVendors.length} vendor(s))`,
        summary: `High-value payees without Form 13 / Sec 197 LDC had ₹${highVolumeVendors.reduce((s, v) => s + v.tds, 0).toLocaleString('en-IN')} withheld. Advising eligible payees with lower effective tax margins to obtain Sec 197 certificates frees working capital lawfully.`,
        statutoryBasis: act2025 ? 'IT Act 2025 Clause 395 & Form 13' : 'Section 197 of IT Act, 1961 & Rule 28AA',
        calculationWorking: `High-withholding payees >= ₹50,000 TDS (${highVolumeVendors.map((v) => `${v.name}: ₹${v.tds.toLocaleString('en-IN')}`).join(', ')})`,
        sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
        confidencePct: 78,
        estimatedImpactInr: potentialCashflow,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: highVolumeVendors.slice(0, 5).map((v) => ({
          recordId: rec.id,
          deducteeName: v.name,
          pan: v.pan,
          section: v.sec,
          amountPaid: v.amt,
          tdsDeducted: v.tds,
        })),
      });
    }

    // Duplicate Deductee Detection
    const dupGroups = Array.from(seenKeys.values()).filter((g) => g.length > 1);
    if (dupGroups.length > 0) {
      const dupTds = dupGroups.reduce((s, g) => s + g.slice(1).reduce((ss, r) => ss + numVal(r.tdsDeducted), 0), 0);
      errorInsights.push({
        id: `err-dup-${rec.id}`,
        category: 'Deductor Error',
        severity: 'Medium',
        title: `Duplicate Deductee Ledger Entries (${dupGroups.length} group(s))`,
        summary: `Identical PAN + Section + Date + Gross Amount appears multiple times in ${rec.form} ${rec.q}, risking double-reporting in Form 26AS / AIS.`,
        statutoryBasis: 'Statement Preparation Accuracy · RPU Duplicate Entry Check',
        calculationWorking: `${dupGroups.length} repeated entry key(s) totaling ₹${dupTds.toLocaleString('en-IN')} potentially duplicated TDS`,
        sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
        confidencePct: 89,
        estimatedImpactInr: dupTds,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: dupGroups.flat().slice(0, 6).map((r) => ({
          recordId: rec.id,
          deducteeName: r.name,
          pan: r.pan,
          section: r.section,
          amountPaid: numVal(r.amountPaid),
          tdsDeducted: numVal(r.tdsDeducted),
        })),
      });
    }

    // Challan Mismatch / Short Payment
    const totalDeducteeTds = deductees.reduce((s, r) => s + numVal(r.tdsDeducted), 0);
    const totalChallanAmt = challans.reduce((s, c) => s + (numVal(c.total) || numVal(c.tdsAmt)), 0);
    if (deductees.length > 0 && totalDeducteeTds > totalChallanAmt + 10) {
      highRiskCodes.add(rec.code);
      const gap = totalDeducteeTds - totalChallanAmt;
      criticalExposureInr += gap;
      const estInterest = Math.round(gap * 0.015);
      interestAndFeeExposureInr += estInterest;
      errorInsights.push({
        id: `err-chal-${rec.id}`,
        category: 'Deductor Error',
        severity: 'Critical',
        title: `Challan Short-Payment / OLTAS Unlinked Gap of ₹${gap.toLocaleString('en-IN')}`,
        summary: `Deductee schedule TDS (₹${totalDeducteeTds.toLocaleString('en-IN')}) exceeds tagged Challan 281 deposits (₹${totalChallanAmt.toLocaleString('en-IN')}). FVU generation will fail with T-FV-4012 / Unconsumed Challan mismatch.`,
        statutoryBasis: act2025 ? 'IT Act 2025 Clause 399(2) · Sec 201(1A)(ii) 1.5%/mo' : 'Section 200 & 201(1A)(ii) (1.5% p.m. Late Deposit)',
        calculationWorking: `Deductee TDS ₹${totalDeducteeTds.toLocaleString('en-IN')} − Challan ₹${totalChallanAmt.toLocaleString('en-IN')} = ₹${gap.toLocaleString('en-IN')} (+ 1 mo interest ₹${estInterest.toLocaleString('en-IN')})`,
        sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
        confidencePct: 99,
        estimatedImpactInr: gap,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: [],
      });
    }

    // Missing Form 16/16A Certificate for Filed Quarter
    if (rec.status === 'Filed') {
      const expectedCert = rec.form.includes('24Q') ? 'Form 16' : rec.form.includes('27EQ') ? 'Form 27D' : 'Form 16A';
      if (!certKeys.has(`${rec.code}|${rec.q}|${expectedCert}`)) {
        optimisationInsights.push({
          id: `opt-cert-${rec.id}`,
          category: 'Quarterly Optimisation',
          severity: 'Medium',
          title: `Missing ${expectedCert} Certificate Issuance Record (${rec.q})`,
          summary: `${rec.form} ${rec.q} is marked Filed (Ack: ${rec.ack || 'recorded'}), but no ${expectedCert} issuance entry is logged in the Certificates register. Issue within 15 days of due date to avoid Sec 272A(2)(g) ₹500/day penalty exposure.`,
          statutoryBasis: act2025 ? 'IT Act 2025 Certificate Timeline · Sec 203 / Rule 31' : 'Sec 203 r.w. Rule 31 & Sec 272A(2)(g)',
          calculationWorking: `Filed Ack Present + 0 ${expectedCert} records in Register for ${rec.code} ${rec.q}`,
          sourceReference: `${rec.form} · ${rec.q} · FY ${rec.fy}`,
          confidencePct: 95,
          estimatedImpactInr: 5000,
          clientCode: rec.code,
          deductorName: dedName,
          quarter: rec.q,
          form: rec.form,
          supportingRecords: [],
        });
      }
    }

    // Late Filing Fee Simulation (Sec 234E ₹200/day)
    if (rec.status !== 'Filed' && rec.status !== 'Not Applicable' && rec.due && today > rec.due) {
      highRiskCodes.add(rec.code);
      const lateDays = Math.max(1, diff(today, rec.due));
      const estFee234E = Math.min(Math.max(totalChallanAmt, totalDeducteeTds) || lateDays * 200, lateDays * 200);
      interestAndFeeExposureInr += estFee234E;
      optimisationInsights.push({
        id: `opt-234e-${rec.id}`,
        category: 'Quarterly Optimisation',
        severity: 'Critical',
        title: `Overdue Return ${rec.form} (${rec.q}) · Sec 234E Late Fee Simulating ₹${estFee234E.toLocaleString('en-IN')}`,
        summary: `Due date ${rec.due} passed ${lateDays} day(s) ago and return status is "${rec.status}". Priority FVU preparation reduces daily ₹200 compounding.`,
        statutoryBasis: act2025 ? 'IT Act 2025 Fee Schedule · Sec 234E Equiv.' : 'Section 234E (₹200/day capped at TDS amount)',
        calculationWorking: `min(TDS ₹${(totalDeducteeTds || estFee234E).toLocaleString('en-IN')}, ${lateDays} days × ₹200) = ₹${estFee234E.toLocaleString('en-IN')}`,
        sourceReference: `${rec.form} · Due ${rec.due}`,
        confidencePct: 97,
        estimatedImpactInr: estFee234E,
        clientCode: rec.code,
        deductorName: dedName,
        quarter: rec.q,
        form: rec.form,
        supportingRecords: [],
      });
    }
  });

  // 3. FVU File Error Carryovers
  (state.fvuRecords || [])
    .filter((f) => (!fy || f.fy === fy) && (!clientCode || f.code === clientCode) && f.errorCount > 0)
    .forEach((f) => {
      const fCode = f.code || clientCode || 'TDS';
      highRiskCodes.add(fCode);
      const fDedName = f.parsedBatch?.deductorName || f.tan || fCode;
      optimisationInsights.push({
        id: `opt-fvu-${f.id}`,
        category: 'Quarterly Optimisation',
        severity: 'High',
        title: `FVU Validation Carryover: ${f.errorCount} error(s) in ${f.fileName}`,
        summary: `${f.form} ${f.quarter} (${fDedName}) logged ${f.errorCount} FVU error(s) and ${f.warningCount} warning(s). Resolve before final upload to prevent Form 27A hash rejection.`,
        statutoryBasis: 'Protean (NSDL) e-TDS / RPU FVU Validation Specifications',
        calculationWorking: `Parsed errorCount=${f.errorCount}, warningCount=${f.warningCount}, status=${f.processingStatus}`,
        sourceReference: `FVU Batch · ${f.fileName}`,
        confidencePct: 99,
        estimatedImpactInr: f.errorCount * 1000,
        clientCode: fCode,
        deductorName: fDedName,
        quarter: f.quarter,
        form: f.form,
        supportingRecords: [],
      });
    });

  const sevRank: Record<TdsInsightItem['severity'], number> = { Critical: 0, High: 1, Medium: 2, Advisory: 3 };
  const sorter = (a: TdsInsightItem, b: TdsInsightItem) =>
    sevRank[a.severity] - sevRank[b.severity] || b.estimatedImpactInr - a.estimatedImpactInr;

  savingsInsights.sort(sorter);
  errorInsights.sort(sorter);
  optimisationInsights.sort(sorter);

  const deductionPenalty = Math.min(
    65,
    errorInsights.filter((e) => e.severity === 'Critical').length * 14 +
      errorInsights.filter((e) => e.severity === 'High').length * 8 +
      optimisationInsights.filter((o) => o.severity === 'Critical').length * 10 +
      optimisationInsights.filter((o) => o.severity === 'High').length * 5
  );

  return {
    generatedAt: new Date().toISOString(),
    actLabel,
    fy,
    totalRecordsAnalysed: scopedRecords.length,
    totalDeducteesAnalysed,
    potentialSavingsInr,
    criticalExposureInr,
    interestAndFeeExposureInr,
    complianceHealthScore: Math.max(15, 100 - deductionPenalty),
    highRiskDeductorCount: highRiskCodes.size,
    savingsInsights,
    errorInsights,
    optimisationInsights,
    advisoryDisclaimer:
      'Advisory Notice: Optimisation insights identify excess withholding, certificate (Form 13 / Sec 197) opportunities, and threshold rules strictly from recorded data. Validate vendor documentation before altering statutory deductions.',
  };
}

export function buildDynamicTdsControlChecklist(params: {
  fy: string;
  quarter: QuarterKey;
  act2025: boolean;
  formType?: string;
  records: FilingRecord[];
  deductors: Deductor[];
  existingItems?: TdsControlChecklistItem[];
}): TdsControlChecklistItem[] {
  const { fy, quarter, act2025, formType = '26Q', records, deductors, existingItems = [] } = params;
  const fyStart = parseInt(fy, 10) || 2025;
  const dueStr = tdsDue(quarter, fyStart, formType) || `${fyStart}-07-31`;
  const today = todayISO();
  const daysToDue = diff(dueStr, today);

  const qRecords = records.filter((r) => r.fy === fy && r.q === quarter);
  const allDedValid = deductors.length > 0 && deductors.every((d) => okTan(d.tan) && (!d.pan || okPan(d.pan)));
  const allDeducteesHaveValidPan =
    qRecords.length > 0 &&
    qRecords.every((r) => (r.deductees || []).every((d) => okPan(d.pan)));
  const allChallansMatched =
    qRecords.length > 0 &&
    qRecords.every((r) => {
      const tdsSum = (r.deductees || []).reduce((s, d) => s + numVal(d.tdsDeducted), 0);
      const chSum = (r.challans || []).reduce((s, c) => s + (numVal(c.total) || numVal(c.tdsAmt)), 0);
      return chSum >= tdsSum && (r.challans || []).every((c) => Boolean(c.bsr) && Boolean(c.challanNo));
    });
  const anyFiled = qRecords.some((r) => r.status === 'Filed');

  const templates: Array<{
    key: string;
    stage: TdsControlStage;
    title: string;
    description: string;
    statutoryRef: string;
    priority: TdsControlChecklistItem['priority'];
    autoDone: boolean;
  }> = [
    {
      key: 'dv-1',
      stage: 'Deductor Verification',
      title: 'Verify Active TAN, PAN & Traces Credentials',
      description: 'Confirm 10-char TAN, Deductor Category (Gov/Non-Gov), and Responsible Person PAN match TRACES master.',
      statutoryRef: act2025 ? 'IT Act 2025 TAN Master' : 'Sec 203A & RPU Deductor Header',
      priority: 'Critical',
      autoDone: allDedValid,
    },
    {
      key: 'dv-2',
      stage: 'Deductor Verification',
      title: 'Confirm Previous Quarter Token & Regular Receipt No.',
      description: 'Mandatory PRN/Token from immediately preceding regular statement must be captured for FVU Batch Header.',
      statutoryRef: 'Protean FVU Batch Record Rule',
      priority: 'High',
      autoDone: qRecords.some((r) => Boolean(r.x?.token) || Boolean(r.ack)),
    },
    {
      key: 'tv-1',
      stage: 'Transaction Verification',
      title: 'Verify 100% Deductee PAN Compliance (Avoid 20% 206AA)',
      description: 'Reconcile deductee PANs and Aadhaar-PAN operative linkage; flag missing PAN for 20% withholding.',
      statutoryRef: act2025 ? 'IT Act 2025 Cl. 398' : 'Sec 206AA / Rule 114AAA',
      priority: 'Critical',
      autoDone: allDeducteesHaveValidPan,
    },
    {
      key: 'tv-2',
      stage: 'Transaction Verification',
      title: 'Audit Section Codes, Rates & Sec 197 LDC Flags',
      description: 'Validate 192 / 194C / 194J(a)-(b) / 194I / 194H / 195 / 206C classification and attach Form 13 Certificate numbers.',
      statutoryRef: act2025 ? 'Clauses 392–395 Rate Table' : 'Chapter XVII-B Rate Schedule',
      priority: 'High',
      autoDone: qRecords.some((r) => (r.deductees || []).length > 0 && (r.deductees || []).every((d) => Boolean(d.section))),
    },
    {
      key: 'cv-1',
      stage: 'Challan and Payment Verification',
      title: 'Reconcile Challan 281 BSR Code, Date & OLTAS Serial No.',
      description: 'Match 7-digit BSR code, 5-digit Challan Serial No, and minor head (200/400) against Protean/TIN CSI file.',
      statutoryRef: 'Rule 30 & OLTAS CSI Verification',
      priority: 'Critical',
      autoDone: allChallansMatched,
    },
    {
      key: 'cv-2',
      stage: 'Challan and Payment Verification',
      title: 'Compute Sec 201(1A) Late Deduction / Deposit Interest',
      description: 'Ensure 1% p.m. (late deduction) or 1.5% p.m. (late deposit) interest is funded in Challan 281 before consumption.',
      statutoryRef: act2025 ? 'Cl. 399(2) Interest' : 'Sec 201(1A)(i) & (ii)',
      priority: 'High',
      autoDone: qRecords.some((r) => (r.challans || []).some((c) => Boolean(c.interest))),
    },
    {
      key: 'rp-1',
      stage: 'Return Preparation',
      title: `Reconcile Books Trial Balance vs ${formType} ${quarter} Return Summary`,
      description: 'Cross-check GL TDS Payable ledger balance vs total deductee TDS reported in RPU / e-TDS statement.',
      statutoryRef: 'ICAI Form 3CD Clause 34(a) Tie-out',
      priority: 'High',
      autoDone: qRecords.some((r) => r.status === 'Prepared' || r.status === 'Filed'),
    },
    {
      key: 'rp-2',
      stage: 'Return Preparation',
      title: 'Verify Due Date & Sec 234E Contingency Before Export',
      description: `Statutory filing due date is ${dueStr}. Prevent ₹200/day Sec 234E late filing fee and Form 16/16A delay.`,
      statutoryRef: 'Rule 31A(2) & Sec 234E',
      priority: daysToDue <= 7 ? 'Critical' : 'Medium',
      autoDone: anyFiled || daysToDue > 15,
    },
    {
      key: 'ff-1',
      stage: 'FVU and Filing',
      title: 'Run Protean FVU + CSI Validation & Generate Form 27A Hash',
      description: 'Confirm Zero FVU errors, sign Form 27A with valid Class-3 DSC or EVC, and upload ZIP on e-Filing Portal.',
      statutoryRef: 'Rule 31A & Form 27A Verification',
      priority: 'Critical',
      autoDone: anyFiled,
    },
    {
      key: 'ff-2',
      stage: 'FVU and Filing',
      title: 'Archive 15-Digit Provisional Receipt No. & Issue Form 16/16A',
      description: 'Record Token / PRN in Filings Register and download Part A/B certificates from TRACES within 15 days.',
      statutoryRef: 'Rule 31 & Sec 203 Certificate Issue',
      priority: 'Medium',
      autoDone: anyFiled && qRecords.every((r) => Boolean(r.ack)),
    },
  ];

  const existingById = new Map<string, TdsControlChecklistItem>();
  existingItems.forEach((item) => existingById.set(item.id, item));

  const built: TdsControlChecklistItem[] = templates.map((t) => {
    const id = `tds-ctrl-${fy}-${quarter}-${t.key}`;
    const saved = existingById.get(id);
    const isUrgent = !saved?.completed && !t.autoDone && daysToDue <= 7;
    const baseStatus: TdsControlChecklistItem['status'] =
      saved?.status ||
      (saved?.completed || t.autoDone ? 'Completed' : isUrgent ? 'Escalated' : 'Pending');

    return {
      id,
      stage: t.stage,
      title: t.title,
      description: t.description,
      statutoryRef: t.statutoryRef,
      priority: t.priority,
      status: baseStatus,
      quarter,
      fy,
      formType,
      dueDate: saved?.dueDate || dueStr,
      assignee: saved?.assignee || 'Senior TDS Reviewer',
      remarks: saved?.remarks || (isUrgent && !saved?.completed ? 'Escalated: Statutory due date within 7 days / past due.' : ''),
      completed: saved ? saved.completed : t.autoDone,
      updatedAt: saved?.updatedAt || new Date().toISOString(),
      auditNotes: saved?.auditNotes || [],
    };
  });

  const custom = existingItems.filter(
    (item) => item.isCustom && item.fy === fy && item.quarter === quarter
  );

  return [...built, ...custom];
}
