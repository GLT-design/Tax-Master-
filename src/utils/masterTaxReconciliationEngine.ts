import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  AppState,
  MasterReconDocSourceType,
  MasterReconLineItem,
  MasterReconLineStatus,
  MasterReconTransferBatch,
  MasterTaxReconciliationRun,
  TdsReconRecord,
} from '../types';
import { ayOf, is2025Act, todayISO, uid } from './tds';
import {
  classifyFormCodeForPeriod,
  detectMarchApril2026TransitionRule,
  resolveStatutoryPeriodInfo,
} from './tdsStatutoryMaster';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeNameWords(s: string): Set<string> {
  return new Set(
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !['ltd', 'pvt', 'limited', 'private', 'india'].includes(w))
  );
}

function isNameSimilarOnly(a: string, b: string): boolean {
  const wa = normalizeNameWords(a);
  const wb = normalizeNameWords(b);
  if (wa.size === 0 || wb.size === 0) return false;
  let overlap = 0;
  for (const w of wa) if (wb.has(w)) overlap += 1;
  return overlap / Math.min(wa.size, wb.size) >= 0.5;
}

function statusFromAmounts(src: number, cmp: number, comparedAvailable: boolean): MasterReconLineStatus {
  if (!comparedAvailable) return 'Missing Source';
  const diff = Math.abs(src - cmp);
  if (diff <= 5) return 'Matched';
  if (src > 0 && cmp > 0) return 'Amount Difference';
  return 'Unmatched';
}

export function buildMasterTaxReconciliationRun(
  state: AppState,
  params: {
    clientCode: string;
    fy: string;
    actor: string;
  }
): MasterTaxReconciliationRun {
  const { clientCode, fy, actor } = params;
  const period = resolveStatutoryPeriodInfo(fy, 'fy');
  const ay = ayOf(fy);

  const client = (state.clients || []).find((c) => c.code === clientCode);
  const ded = state.deductors.find((d) => d.code === clientCode);
  const pan = (client?.pan || ded?.pan || '').toUpperCase() || '—';
  const tan = (ded?.tan || client?.tan || '').toUpperCase() || '—';
  const clientName = client?.name || ded?.name || clientCode || 'Practice Client';

  const docs = (state.documentIntelligenceRecords || []).filter(
    (d) =>
      d.extractionStatus !== 'Failed' &&
      (!clientCode || d.clientCode === clientCode || (pan !== '—' && d.pan?.toUpperCase() === pan)) &&
      (!fy || !d.fy || d.fy === fy)
  );

  const doc26as = docs.find((d) => d.documentCategory === 'Form26AS');
  const doc168 = docs.find((d) => d.documentCategory === 'Form168');
  const docAis = docs.find((d) => d.documentCategory === 'AIS');
  const docTis = docs.find((d) => d.documentCategory === 'TIS');
  const docItr = docs.find(
    (d) => d.documentCategory === 'FiledITR' || d.documentCategory === 'PrefilledITR'
  );
  const docBanks = docs.filter((d) => d.documentCategory === 'BankStatement');

  const records = (state.records || []).filter(
    (r) => (!clientCode || r.code === clientCode) && (!fy || r.fy === fy)
  );
  const certs = (state.tdsCertificates || []).filter(
    (c) => (!clientCode || c.code === clientCode) && (!fy || c.fy === fy)
  );
  const f141s = (state.form141Schedules || []).filter(
    (s) => (!clientCode || s.code === clientCode) && (!fy || s.taxYear === fy)
  );
  const fvuList = (state.fvuRecords || []).filter(
    (f) => (!clientCode || f.code === clientCode) && (!fy || f.fy === fy)
  );
  const consoList = (state.tracesConsolidatedFiles || []).filter(
    (c) => (!clientCode || c.code === clientCode) && (!fy || c.fy === fy)
  );
  const justList = (state.justificationReports || []).filter(
    (j) => (!clientCode || j.code === clientCode) && (!fy || j.fy === fy)
  );
  const challans = (state.unifiedChallans || []).filter(
    (c) => (!clientCode || c.code === clientCode) && (!fy || c.fy === fy)
  );
  const booksTds = (state.accountingVouchers || []).filter(
    (v) => (!clientCode || v.code === clientCode) && (!fy || v.fy === fy) && v.status !== 'Cancelled'
  );
  const comp = (state.taxComputations || []).find(
    (c) => (c.code === clientCode || (pan !== '—' && c.pan === pan)) && c.fy === fy
  );

  const lines: MasterReconLineItem[] = [];
  const sourcesSet = new Set<MasterReconDocSourceType>();
  if (doc26as) sourcesSet.add('Form 26AS');
  if (doc168) sourcesSet.add('Form 168');
  if (docAis) sourcesSet.add('AIS');
  if (docTis) sourcesSet.add('TIS');
  if (docItr) sourcesSet.add('ITR Acknowledgement');
  if (docBanks.length > 0) sourcesSet.add('Bank Statement');
  if (consoList.length > 0) sourcesSet.add('Consolidated File');
  if (justList.length > 0) sourcesSet.add('Justification Report');
  if (fvuList.length > 0) sourcesSet.add('FVU / TXT');
  if (challans.length > 0) sourcesSet.add('Challan 280/281');
  if (comp) sourcesSet.add('Tax Computation');

  const transitionCheck = detectMarchApril2026TransitionRule({
    creditDate: fy === '2025-26' ? '2026-03-31' : `${fy.slice(0, 4)}-04-01`,
    paymentDate: fy === '2025-26' ? '2026-04-07' : `${fy.slice(0, 4)}-04-07`,
  });

  // A. FORM 26AS RECONCILIATION (FY <= 2025-26 or Legacy Doc present)
  if (doc26as?.form26AsExtract) {
    const ext = doc26as.form26AsExtract;
    const periodWarning =
      period.governingAct === 'ACT_2025'
        ? 'Period Mismatch: Form 26AS uploaded in Tax Year >= 2026-27 (verify Form 168 applicability).'
        : undefined;

    for (const row of ext.partARows) {
      const dep = row.tdsDeposited ?? row.taxDeducted ?? 0;
      // Match strictly on TAN + Section across books/returns/certificates
      const certMatch = certs.find(
        (c) =>
          (c.deductorTan || '').toUpperCase() === (row.deductorTan || '').toUpperCase() &&
          c.sectionCode.toUpperCase() === row.sectionCode.toUpperCase()
      );
      const bookRecs = records.filter(
        (r) =>
          (ded?.tan || '').toUpperCase() === (row.deductorTan || '').toUpperCase() &&
          ((r.x?.secCode || '').toUpperCase().includes(row.sectionCode.toUpperCase()) ||
            (r.deductees || []).some((d) => (d.section || '').toUpperCase().includes(row.sectionCode.toUpperCase())))
      );
      const bookSum = bookRecs.reduce((s, r) => {
        if ((r.deductees || []).length > 0) {
          return (
            s +
            (r.deductees || [])
              .filter((d) => (d.section || '').toUpperCase().includes(row.sectionCode.toUpperCase()))
              .reduce((ds, d) => ds + (Number(d.tdsDeducted) || 0), 0)
          );
        }
        return s + (Number(r.x?.dep || r.x?.amt || 0) || 0);
      }, 0);
      const cmpAmt = certMatch ? certMatch.tdsAmount : bookRecs.length > 0 ? bookSum : 0;
      const cmpAvail = Boolean(certMatch || bookRecs.length > 0);
      const nameOnly =
        !cmpAvail &&
        certs.some((c) => isNameSimilarOnly(c.deductorName || '', row.deductorName));

      lines.push({
        id: `mrecon-26as-${uid()}`,
        comparisonDomain: 'Form 26AS Reconciliation',
        particulars: `${row.deductorName} (${row.sectionCode})`,
        sourceDocType: 'Form 26AS',
        sourceRef: `TAN ${row.deductorTan} · Sec ${row.sectionCode}`,
        sourceAmount: dep,
        comparedDocType: certMatch ? (certMatch.certType as MasterReconDocSourceType) : bookRecs.length > 0 ? 'Salary / Books Ledger' : 'None',
        comparedRef: certMatch ? certMatch.certificateNo : bookRecs.length > 0 ? `${bookRecs.length} deductee row(s)` : 'No multi-factor match',
        comparedAmount: cmpAmt,
        difference: round2(dep - cmpAmt),
        status: nameOnly
          ? 'Awaiting Verification'
          : periodWarning
          ? 'Period Difference'
          : statusFromAmounts(dep, cmpAmt, cmpAvail),
        matchBasis: nameOnly
          ? 'Name Similarity Only (Rejected for auto-credit — verify TAN+Section)'
          : 'TAN + Section + Financial Year',
        nameSimilarityOnlyWarning: nameOnly,
        transitionRuleFlag: row.transactionDate?.startsWith('2026-03') ? transitionCheck.reason : undefined,
        statutoryPeriod: fy,
        governingAct: period.governingAct,
        panOrTan: row.deductorTan || pan,
        sectionCode: row.sectionCode,
        possibleReason: nameOnly
          ? 'Only deductor name resembled local records; TAN/Section did not confirm match.'
          : !cmpAvail
          ? 'Missing local Form 16/16A or ledger booking.'
          : Math.abs(dep - cmpAmt) > 5
          ? 'Amount variance between 26AS credit and certificate/books.'
          : 'Clean TAN + Section match.',
        supportingEvidence: `26AS Booking Status: ${row.bookingStatus || 'F'}`,
        suggestedAction: nameOnly
          ? 'Do not confirm credit automatically; inspect TAN and certificate number.'
          : Math.abs(dep - cmpAmt) > 5
          ? 'Reconcile deductee/certificate entry with TRACES 26AS.'
          : 'Verified — ready for tax computation claim.',
      });
    }
  }

  // B. FORM 168 RECONCILIATION (Act 2025 TY 2026-27+)
  if (doc168?.form168Extract) {
    const ext = doc168.form168Extract;
    const f168Tds = ext.totalTdsDeposited ?? 0;
    const aisTds = docAis?.extractedFinancials.tdsAmount ?? 0;
    const hasAis = Boolean(docAis && docAis.extractedFinancials.tdsAmount !== null);

    lines.push({
      id: `mrecon-168-tds-${uid()}`,
      comparisonDomain: 'Form 168 Reconciliation',
      particulars: `Form 168 Total TDS vs ${hasAis ? 'AIS TDS' : 'Tax Computation TDS'}`,
      sourceDocType: 'Form 168',
      sourceRef: `Form 168 TY ${ext.taxYear || fy} (PAN ${ext.pan || pan})`,
      sourceAmount: f168Tds,
      comparedDocType: hasAis ? 'AIS' : comp ? 'Tax Computation' : 'None',
      comparedRef: hasAis ? `AIS (${docAis?.originalFileName})` : comp ? `Computation ${comp.fy}` : 'None',
      comparedAmount: hasAis ? aisTds : comp ? comp.tdsAndAdvanceTax : 0,
      difference: round2(f168Tds - (hasAis ? aisTds : comp ? comp.tdsAndAdvanceTax : 0)),
      status:
        period.governingAct === 'ACT_1961'
          ? 'Period Difference'
          : statusFromAmounts(f168Tds, hasAis ? aisTds : comp ? comp.tdsAndAdvanceTax : 0, hasAis || Boolean(comp)),
      matchBasis: 'PAN + Tax Year + TDS Credit Schedule',
      statutoryPeriod: ext.taxYear || fy,
      governingAct: 'ACT_2025',
      panOrTan: ext.pan || pan,
      possibleReason:
        period.governingAct === 'ACT_1961'
          ? 'Form 168 applies strictly from Tax Year 2026-27 under Act 2025.'
          : 'Compares Form 168 Annual Tax Statement TDS vs AIS / Computation.',
      supportingEvidence: `Feedback status: ${ext.feedbackStatus || 'Not Specified'}`,
      suggestedAction: 'Confirm Form 168 TDS rows & file AIS/168 feedback if mismatch persists.',
    });
  }

  // C. AIS RECONCILIATION
  if (docAis?.aisExtract) {
    const aisTds = docAis.extractedFinancials.tdsAmount ?? 0;
    const credit26or168 =
      doc168?.form168Extract?.totalTdsDeposited ?? doc26as?.form26AsExtract?.totalTdsDeposited ?? null;
    lines.push({
      id: `mrecon-ais-tds-${uid()}`,
      comparisonDomain: 'AIS Reconciliation',
      particulars: 'AIS TDS/TCS Credit vs Form 26AS / Form 168',
      sourceDocType: 'AIS',
      sourceRef: docAis.originalFileName,
      sourceAmount: aisTds,
      comparedDocType: doc168 ? 'Form 168' : doc26as ? 'Form 26AS' : 'None',
      comparedRef: doc168 ? doc168.originalFileName : doc26as ? doc26as.originalFileName : 'No 26AS/168 uploaded',
      comparedAmount: credit26or168 ?? 0,
      difference: round2(aisTds - (credit26or168 ?? 0)),
      status: statusFromAmounts(aisTds, credit26or168 ?? 0, credit26or168 !== null),
      matchBasis: 'PAN + Period + Total TDS/TCS Reported',
      statutoryPeriod: fy,
      governingAct: period.governingAct,
      panOrTan: docAis.pan || pan,
      possibleReason:
        credit26or168 === null
          ? 'Upload Form 26AS / Form 168 to cross-verify AIS TDS entries.'
          : 'Verify AIS feedback status or Q4 deductor posting lags.',
      supportingEvidence: `AIS SFT rows: ${docAis.aisExtract.sftCount} | TDS/TCS rows: ${docAis.aisExtract.tdsTcsCount}`,
      suggestedAction: 'Reconcile feedback-adjusted AIS totals without summing TIS + AIS.',
    });
  }

  // D. TIS VS AIS STRICT NON-DOUBLE-COUNTING RECONCILIATION
  if (docTis?.tisExtract || docAis?.aisExtract) {
    const aisGross = docAis?.extractedFinancials.grossTotalIncome ?? docAis?.aisExtract?.totalReportedGross ?? 0;
    const tisDerived = docTis?.tisExtract?.derivedTotalIncome ?? docTis?.tisExtract?.processedTotalIncome ?? docTis?.extractedFinancials.grossTotalIncome ?? 0;
    const bothPresent = Boolean(docTis && docAis);
    lines.push({
      id: `mrecon-tis-ais-${uid()}`,
      comparisonDomain: 'TIS vs AIS Non-Double-Count',
      particulars: 'TIS Derived Summary vs AIS Transaction Total (Anti-Double-Count Check)',
      sourceDocType: docTis ? 'TIS' : 'AIS',
      sourceRef: docTis ? `TIS (${docTis.originalFileName})` : `AIS (${docAis?.originalFileName})`,
      sourceAmount: docTis ? tisDerived : aisGross,
      comparedDocType: bothPresent ? 'AIS' : 'None',
      comparedRef: bothPresent ? `AIS (${docAis?.originalFileName}) — Compared only, NEVER summed` : 'Pair document not uploaded',
      comparedAmount: bothPresent ? aisGross : 0,
      difference: bothPresent ? round2(tisDerived - aisGross) : round2(docTis ? tisDerived : aisGross),
      status: bothPresent ? statusFromAmounts(tisDerived, aisGross, true) : 'Missing Source',
      matchBasis: 'PAN + Assessment/Tax Year (Aggregated TIS vs Detailed AIS)',
      statutoryPeriod: fy,
      governingAct: period.governingAct,
      panOrTan: pan,
      possibleReason: bothPresent
        ? Math.abs(tisDerived - aisGross) <= 5
          ? 'TIS derived figure equals AIS reported total (treated strictly as 1 income stream, zero double counting).'
          : 'TIS deduplication / taxpayer feedback modification created variance vs raw AIS sum.'
        : 'Only one of AIS/TIS is present; still excluded from any combined sum.',
      supportingEvidence: 'Anti-Double-Counting Rule Active: TIS is derived from AIS and never added to AIS.',
      suggestedAction: 'Adopt verified TIS/AIS reconciled income figure once in computation.',
    });
  }

  // E. FORM 16 / FORM 130 SALARY RECON
  const salaryCerts = certs.filter((c) => c.certType === 'Form 16' || c.certType === 'Form 130');
  for (const sc of salaryCerts) {
    sourcesSet.add(sc.certType as MasterReconDocSourceType);
    const expectedForm = classifyFormCodeForPeriod('24Q', sc.fy, 'fy');
    const matchingRecs = records.filter(
      (r) =>
        r.fy === sc.fy &&
        (r.form.includes('138') || r.form.includes('24Q')) &&
        ((r.deductees || []).some((d) => (d.pan || '').toUpperCase() === sc.deducteePan.toUpperCase()) ||
          r.code === sc.code)
    );
    const retTds = matchingRecs.reduce((s, r) => {
      const panMatched = (r.deductees || []).filter(
        (d) => (d.pan || '').toUpperCase() === sc.deducteePan.toUpperCase()
      );
      if (panMatched.length > 0) {
        return s + panMatched.reduce((ds, d) => ds + (Number(d.tdsDeducted) || 0), 0);
      }
      return s + (Number(r.x?.dep || r.x?.amt || 0) || 0);
    }, 0);
    lines.push({
      id: `mrecon-sal-${uid()}`,
      comparisonDomain: 'Form 16 / 130 Salary Recon',
      particulars: `Salary Certificate ${sc.certificateNo} (${sc.deducteeName})`,
      sourceDocType: sc.certType as MasterReconDocSourceType,
      sourceRef: `${sc.certType} · ${sc.certificateNo} (PAN ${sc.deducteePan})`,
      sourceAmount: sc.tdsAmount,
      comparedDocType: matchingRecs.length > 0 ? (`Form ${expectedForm}` as MasterReconDocSourceType) : 'None',
      comparedRef: matchingRecs.length > 0 ? `Form ${expectedForm} (${matchingRecs.length} quarter rows)` : 'No Form 138/24Q record',
      comparedAmount: retTds,
      difference: round2(sc.tdsAmount - retTds),
      status: statusFromAmounts(sc.tdsAmount, retTds, matchingRecs.length > 0),
      matchBasis: 'PAN + TAN + Salary Return (138/24Q)',
      statutoryPeriod: sc.fy,
      governingAct: sc.governingAct || period.governingAct,
      panOrTan: sc.deducteePan,
      sectionCode: sc.sectionCode,
      possibleReason: matchingRecs.length === 0 ? 'Corresponding Form 138 / 24Q return rows not found.' : 'Compare annual salary Part A/B tax deducted against quarterly return totals.',
      supportingEvidence: `Linked Return Form: ${sc.linkedReturnForm}`,
      suggestedAction: 'Ensure Part A & Part B match Form 138/24Q and Form 26AS/168.',
    });
  }

  // F. FORM 16A / FORM 131 NON-SALARY RECON
  const nonSalCerts = certs.filter((c) => c.certType === 'Form 16A' || c.certType === 'Form 131');
  for (const nc of nonSalCerts) {
    sourcesSet.add(nc.certType as MasterReconDocSourceType);
    const matchingRecs = records.filter(
      (r) =>
        r.fy === nc.fy &&
        ((r.deductees || []).some((d) => (d.pan || '').toUpperCase() === nc.deducteePan.toUpperCase()) ||
          r.code === nc.code) &&
        (nc.q === 'Annual' || r.q === nc.q) &&
        !r.form.includes('138') &&
        !r.form.includes('24Q') &&
        !r.form.includes('143') &&
        !r.form.includes('27EQ')
    );
    const retTds = matchingRecs.reduce((s, r) => {
      const panMatched = (r.deductees || []).filter(
        (d) => (d.pan || '').toUpperCase() === nc.deducteePan.toUpperCase()
      );
      if (panMatched.length > 0) {
        return s + panMatched.reduce((ds, d) => ds + (Number(d.tdsDeducted) || 0), 0);
      }
      return s + (Number(r.x?.dep || r.x?.amt || 0) || 0);
    }, 0);
    lines.push({
      id: `mrecon-nonsal-${uid()}`,
      comparisonDomain: 'Form 16A / 131 Non-Salary Recon',
      particulars: `Certificate ${nc.certificateNo} (${nc.deducteeName} · ${nc.q})`,
      sourceDocType: nc.certType as MasterReconDocSourceType,
      sourceRef: `${nc.certType} · ${nc.certificateNo}`,
      sourceAmount: nc.tdsAmount,
      comparedDocType: matchingRecs.length > 0 ? (`Form ${classifyFormCodeForPeriod('26Q', nc.fy, 'fy')}` as MasterReconDocSourceType) : 'None',
      comparedRef: matchingRecs.length > 0 ? `${matchingRecs.length} return row(s)` : 'Missing Non-Salary Return rows',
      comparedAmount: retTds,
      difference: round2(nc.tdsAmount - retTds),
      status: statusFromAmounts(nc.tdsAmount, retTds, matchingRecs.length > 0),
      matchBasis: 'PAN + TAN + Section + Quarter',
      statutoryPeriod: `${nc.fy} ${nc.q}`,
      governingAct: nc.governingAct || period.governingAct,
      panOrTan: nc.deducteePan,
      sectionCode: nc.sectionCode,
      quarter: nc.q,
      possibleReason: matchingRecs.length === 0 ? 'Certificate not matched against 140/144/26Q/27Q return register.' : 'Verify section rate & challan CIN alignment.',
      supportingEvidence: `CIN: ${nc.linkedChallanCin || 'Not specified'}`,
      suggestedAction: 'Reconcile deductee quarter tax against return & TRACES certificate.',
    });
  }

  // G. FORM 132 & FORM 141 SPECIAL RECON
  const f132Certs = certs.filter((c) => c.certType === 'Form 132');
  for (const sc of f132Certs) {
    sourcesSet.add('Form 132');
    const match141 = f141s.find(
      (s) =>
        (sc.linkedForm141Ref && s.challanCumStatementRef === sc.linkedForm141Ref) ||
        s.deducteePan.toUpperCase() === sc.deducteePan.toUpperCase()
    );
    if (match141) sourcesSet.add('Form 141');
    const amt141 = match141 ? match141.tdsAmount : 0;
    lines.push({
      id: `mrecon-132-${uid()}`,
      comparisonDomain: 'Form 132 / 141 Special Recon',
      particulars: `Special Cert Form 132 (${sc.certificateNo}) vs Form 141`,
      sourceDocType: 'Form 132',
      sourceRef: `Form 132 · ${sc.certificateNo}`,
      sourceAmount: sc.tdsAmount,
      comparedDocType: match141 ? 'Form 141' : 'None',
      comparedRef: match141 ? `${match141.challanCumStatementRef} (${match141.scheduleCode})` : 'No Form 141 Schedule I–IV entry',
      comparedAmount: amt141,
      difference: round2(sc.tdsAmount - amt141),
      status: statusFromAmounts(sc.tdsAmount, amt141, Boolean(match141)),
      matchBasis: 'Form 141 Challan-cum-Statement Ref + Deductee PAN',
      statutoryPeriod: sc.fy,
      governingAct: 'ACT_2025',
      panOrTan: sc.deducteePan,
      sectionCode: sc.sectionCode,
      possibleReason: match141 ? 'Form 132 linked exclusively with Form 141 Schedule.' : 'Form 132 cannot exist without an underlying Form 141 Challan-cum-Statement.',
      supportingEvidence: `Form 141 Ref: ${sc.linkedForm141Ref || 'Missing'}`,
      suggestedAction: 'Link valid Form 141 Schedule I–IV statement ref.',
    });
  }

  // H. FORM 133 / 27D vs FORM 143 / 27EQ TCS RECON
  const tcsCerts = certs.filter((c) => c.certType === 'Form 133' || c.certType === 'Form 27D');
  for (const tc of tcsCerts) {
    sourcesSet.add(tc.certType as MasterReconDocSourceType);
    const tcsRecs = records.filter(
      (r) =>
        r.fy === tc.fy &&
        (r.form.includes('143') || r.form.includes('27EQ')) &&
        ((r.deductees || []).some((d) => (d.pan || '').toUpperCase() === tc.deducteePan.toUpperCase()) ||
          r.code === tc.code)
    );
    const retTcs = tcsRecs.reduce((s, r) => {
      const panMatched = (r.deductees || []).filter(
        (d) => (d.pan || '').toUpperCase() === tc.deducteePan.toUpperCase()
      );
      if (panMatched.length > 0) {
        return s + panMatched.reduce((ds, d) => ds + (Number(d.tdsDeducted) || 0), 0);
      }
      return s + (Number(r.x?.dep || r.x?.amt || 0) || 0);
    }, 0);
    lines.push({
      id: `mrecon-tcs-${uid()}`,
      comparisonDomain: 'Form 133 / 143 TCS Recon',
      particulars: `TCS Certificate ${tc.certificateNo} (${tc.deducteeName})`,
      sourceDocType: tc.certType as MasterReconDocSourceType,
      sourceRef: `${tc.certType} · ${tc.certificateNo}`,
      sourceAmount: tc.tdsAmount,
      comparedDocType: tcsRecs.length > 0 ? (`Form ${classifyFormCodeForPeriod('27EQ', tc.fy, 'fy')}` as MasterReconDocSourceType) : 'None',
      comparedRef: tcsRecs.length > 0 ? `${tcsRecs.length} TCS row(s)` : 'Missing TCS 143/27EQ row',
      comparedAmount: retTcs,
      difference: round2(tc.tdsAmount - retTcs),
      status: statusFromAmounts(tc.tdsAmount, retTcs, tcsRecs.length > 0),
      matchBasis: 'Collector TAN + Collectee PAN + Section 206C/394 + Quarter',
      statutoryPeriod: `${tc.fy} ${tc.q}`,
      governingAct: tc.governingAct || period.governingAct,
      panOrTan: tc.deducteePan,
      sectionCode: tc.sectionCode,
      quarter: tc.q,
      possibleReason: 'TCS workflow isolated from TDS; verifies Form 133/27D against Form 143/27EQ.',
      supportingEvidence: `CIN: ${tc.linkedChallanCin || '—'}`,
      suggestedAction: 'Confirm TCS collection & deposit on TRACES / Form 26AS Part B / Form 168.',
    });
  }

  // I. CONSOLIDATED FILE VS FVU RECON
  for (const cs of consoList) {
    const fvu = fvuList.find((f) => f.tan?.toUpperCase() === cs.tan.toUpperCase() && f.quarter === cs.quarter);
    const fvuTds = fvu?.totalTds ?? 0;
    lines.push({
      id: `mrecon-conso-${uid()}`,
      comparisonDomain: 'Consolidated File Recon',
      particulars: `TRACES Conso (${cs.formCode} ${cs.quarter}) vs Local FVU`,
      sourceDocType: 'Consolidated File',
      sourceRef: `${cs.fileName} (${cs.summary.deducteeCount} rows)`,
      sourceAmount: cs.summary.totalTdsDeducted,
      comparedDocType: fvu ? 'FVU / TXT' : 'None',
      comparedRef: fvu ? `${fvu.fileName} (${fvu.deducteeCount} rows)` : 'No local FVU batch matched',
      comparedAmount: fvuTds,
      difference: round2(cs.summary.totalTdsDeducted - fvuTds),
      status: statusFromAmounts(cs.summary.totalTdsDeducted, fvuTds, Boolean(fvu)),
      matchBasis: 'TAN + Form + FY + Quarter',
      statutoryPeriod: `${cs.fy} ${cs.quarter}`,
      governingAct: cs.governingAct,
      panOrTan: cs.tan,
      quarter: cs.quarter,
      possibleReason:
        cs.summary.missingOrInvalidPanCount > 0
          ? `${cs.summary.missingOrInvalidPanCount} invalid/missing PAN lines in Conso.`
          : 'Cross-checks departmental Consolidated statement vs uploaded FVU batch.',
      supportingEvidence: `SHA-256: ${cs.originalSha256.slice(0, 12)} | Challans: ${cs.summary.challanCount}`,
      suggestedAction: 'Review Conso Tabs 8–11 before preparing TRACES C-Correction.',
    });
  }

  // J. JUSTIFICATION DEFAULT RECON
  for (const jr of justList) {
    const unresolvedCount = jr.defaults.filter((d) => d.resolutionStage !== 'Resolved').length;
    lines.push({
      id: `mrecon-just-${uid()}`,
      comparisonDomain: 'Justification Default Recon',
      particulars: `Justification Report (${jr.formCode} ${jr.quarter}) — ${jr.totalDefaults} Default(s)`,
      sourceDocType: 'Justification Report',
      sourceRef: jr.fileName,
      sourceAmount: jr.totalOutstandingAmount,
      comparedDocType: challans.length > 0 ? 'Challan 280/281' : 'None',
      comparedRef: `${jr.totalDefaults - unresolvedCount} / ${jr.totalDefaults} resolved with evidence`,
      comparedAmount: unresolvedCount === 0 ? jr.totalOutstandingAmount : 0,
      difference: unresolvedCount === 0 ? 0 : jr.totalOutstandingAmount,
      status: unresolvedCount === 0 ? 'Resolved' : 'Awaiting Verification',
      matchBasis: 'TAN + Quarter + Evidence-Gated Default Closure',
      statutoryPeriod: `${jr.fy} ${jr.quarter}`,
      governingAct: jr.governingAct,
      panOrTan: jr.tan,
      quarter: jr.quarter,
      possibleReason: `Open defaults: Short Ded/Pay ₹${round2(jr.totalShortDeduction + jr.totalShortPayment)}, 201(1A) ₹${round2(jr.totalInterest)}, 234E ₹${round2(jr.totalLateFee)}.`,
      supportingEvidence: `Status: ${jr.rectificationStatus}`,
      suggestedAction: 'Resolve defaults in Justification Default Centre with challan CIN / correction token.',
    });
  }

  // K. CHALLAN / BANK / BOOKS / TAX COMPUTATION / ITR RECON
  const totalChallanPaid = challans.reduce((s, c) => s + (c.totalAmount || 0), 0);
  const bankTotalTaxDebits = docBanks.reduce((s, b) => s + (b.extractedFinancials.bankDebitsTotal || 0), 0);
  if (challans.length > 0 || booksTds.length > 0 || comp || docItr) {
    if (challans.length > 0) {
      const fvuChallan = fvuList.reduce((s, f) => s + (f.totalChallanAmount || f.totalTds || 0), 0);
      lines.push({
        id: `mrecon-ch-fvu-${uid()}`,
        comparisonDomain: 'Challan / Bank / Books Recon',
        particulars: 'Challan 280/281 Payments vs FVU / 26AS / 168 Deposited',
        sourceDocType: 'Challan 280/281',
        sourceRef: `${challans.length} challan record(s)`,
        sourceAmount: totalChallanPaid,
        comparedDocType: fvuList.length > 0 ? 'FVU / TXT' : docBanks.length > 0 ? 'Bank Statement' : 'None',
        comparedRef: fvuList.length > 0 ? `${fvuList.length} FVU batch(es)` : docBanks.length > 0 ? 'Bank Debit Total' : 'None',
        comparedAmount: fvuList.length > 0 ? fvuChallan : bankTotalTaxDebits,
        difference: round2(totalChallanPaid - (fvuList.length > 0 ? fvuChallan : bankTotalTaxDebits)),
        status: statusFromAmounts(totalChallanPaid, fvuList.length > 0 ? fvuChallan : bankTotalTaxDebits, fvuList.length > 0 || docBanks.length > 0),
        matchBasis: 'BSR Code + Deposit Date + Challan Serial / CIN',
        statutoryPeriod: fy,
        governingAct: period.governingAct,
        panOrTan: tan !== '—' ? tan : pan,
        possibleReason: 'Cross-verifies portal challan receipts against FVU return utilization & bank debits.',
        supportingEvidence: `Verified CINs: ${challans.filter((c) => c.cin).length}/${challans.length}`,
        suggestedAction: 'Confirm any unconsumed challan balances for C-Correction tagging.',
      });
    }

    if (comp && docItr?.itrExtract) {
      const compTds = comp.tdsAndAdvanceTax || 0;
      const itrTds = docItr.itrExtract.tdsCredit ?? docItr.extractedFinancials.tdsAmount ?? 0;
      lines.push({
        id: `mrecon-comp-itr-${uid()}`,
        comparisonDomain: 'Challan / Bank / Books Recon',
        particulars: 'Tax Computation TDS Claim vs Filed/Pre-filled ITR TDS Schedule',
        sourceDocType: 'Tax Computation',
        sourceRef: `Computation ${comp.fy} (${comp.assesseeName})`,
        sourceAmount: compTds,
        comparedDocType: 'ITR Acknowledgement',
        comparedRef: docItr.originalFileName,
        comparedAmount: itrTds,
        difference: round2(compTds - itrTds),
        status: statusFromAmounts(compTds, itrTds, true),
        matchBasis: 'PAN + AY/Tax Year + Schedule TDS',
        statutoryPeriod: `${fy} (AY ${ay})`,
        governingAct: period.governingAct,
        panOrTan: pan,
        possibleReason: 'Ensures Schedule TDS claimed in ITR matches verified 26AS / Form 168 credit.',
        supportingEvidence: `ITR Form: ${docItr.itrExtract.formType || 'ITR'}`,
        suggestedAction: 'Review variance before ITR upload / Sec 143(1) response.',
      });
    }
  }

  const matchedCount = lines.filter((l) => l.status === 'Matched' || l.status === 'Resolved').length;
  const partiallyMatchedCount = lines.filter((l) => l.status === 'Partially Matched').length;
  const duplicateCount = lines.filter((l) => l.status === 'Duplicate').length;
  const reviewRequiredCount = lines.filter(
    (l) => l.status === 'Awaiting Verification' || Boolean(l.nameSimilarityOnlyWarning) || Boolean(l.transitionRuleFlag)
  ).length;
  const unmatchedCount = lines.filter(
    (l) =>
      l.status !== 'Matched' &&
      l.status !== 'Resolved' &&
      l.status !== 'Partially Matched' &&
      l.status !== 'Duplicate' &&
      l.status !== 'Awaiting Verification'
  ).length;

  const totalSourceAmount = round2(lines.reduce((s, l) => s + l.sourceAmount, 0));
  const totalReconciledAmount = round2(
    lines.filter((l) => l.status === 'Matched' || l.status === 'Resolved').reduce((s, l) => s + l.sourceAmount, 0)
  );
  const totalDifferencesAmount = round2(lines.reduce((s, l) => s + Math.abs(l.difference), 0));

  return {
    id: `mrun-${uid()}`,
    code: clientCode || 'GENERAL',
    clientName,
    pan,
    tan,
    fy,
    taxYear: period.taxYearLabel,
    ay,
    governingAct: period.governingAct,
    generatedAt: new Date().toISOString(),
    generatedBy: actor,
    sourcesIncluded: Array.from(sourcesSet),
    tisAisAntiDoubleCountApplied: true,
    marchAprilTransitionFlagsCount: lines.filter((l) => Boolean(l.transitionRuleFlag)).length,
    metrics: {
      totalDocumentsUploaded: docs.length + consoList.length + justList.length + certs.length,
      totalDocumentsAnalysed: docs.length + consoList.length + justList.length + certs.length,
      totalRecordsExtracted: docs.reduce((s, d) => s + (d.interpretedTransactions?.length || 0), 0) + records.length,
      totalTransactionsIdentified: lines.length,
      matchedCount,
      unmatchedCount,
      partiallyMatchedCount,
      duplicateCount,
      reviewRequiredCount,
      totalSourceAmount,
      totalReconciledAmount,
      totalDifferencesAmount,
    },
    lines,
  };
}

export function buildMasterReconTransferBatch(params: {
  run: MasterTaxReconciliationRun;
  sourceDocType: MasterReconDocSourceType;
  destinationModule: MasterReconTransferBatch['destinationModule'];
  actor: string;
}): MasterReconTransferBatch {
  const { run, sourceDocType, destinationModule, actor } = params;
  const matchingLines = run.lines.filter(
    (l) => l.sourceDocType === sourceDocType && !l.nameSimilarityOnlyWarning
  );
  const sample = matchingLines
    .slice(0, 3)
    .map((l) => `${l.particulars} (₹${Math.round(l.sourceAmount).toLocaleString('en-IN')})`)
    .join('; ');

  return {
    id: `mtr-${uid()}`,
    runId: run.id,
    code: run.code,
    panOrTan: run.tan !== '—' ? run.tan : run.pan,
    fy: run.fy,
    sourceDocType,
    destinationModule,
    recordCount: matchingLines.length,
    previewSummary:
      matchingLines.length > 0
        ? `Preview (${matchingLines.length} verified row(s)): ${sample}`
        : `No unflagged ${sourceDocType} rows available to post cleanly.`,
    status: 'Preview Pending Approval',
    createdBy: actor,
    createdAt: new Date().toISOString(),
  };
}

export function approveAndPostTransferBatch(params: {
  state: AppState;
  batchId: string;
  actor: string;
  run?: MasterTaxReconciliationRun;
}): { ok: boolean; nextState: AppState; message: string } {
  const { state, batchId, actor, run } = params;
  const batch = (state.masterReconTransfers || []).find((b) => b.id === batchId);
  if (!batch) return { ok: false, nextState: state, message: 'Transfer batch not found.' };
  if (batch.status === 'Approved & Posted') {
    return { ok: false, nextState: state, message: 'Transfer batch already posted.' };
  }

  const now = new Date().toISOString();
  const nextReconItems: TdsReconRecord[] = [...(state.reconItems || [])];

  if (run) {
    const eligible = run.lines.filter(
      (l) => l.sourceDocType === batch.sourceDocType && !l.nameSimilarityOnlyWarning
    );
    for (const l of eligible) {
      const existingIdx = nextReconItems.findIndex(
        (ri) => ri.code === run.code && ri.fy === run.fy && ri.partyName === l.particulars
      );
      const item: TdsReconRecord = {
        id: existingIdx >= 0 ? nextReconItems[existingIdx].id : `ri-${uid()}`,
        code: run.code,
        fy: run.fy,
        q: (l.quarter && l.quarter !== 'Annual' ? (l.quarter as any) : 'Q1'),
        partyName: l.particulars,
        pan: l.panOrTan || run.pan,
        section: l.sectionCode || '—',
        invoiceRef: l.sourceRef,
        booksGross: l.comparedAmount,
        tracesGross: l.sourceAmount,
        booksTds: l.comparedAmount,
        tracesTds: l.sourceAmount,
        status:
          l.status === 'Matched' || l.status === 'Resolved'
            ? 'Matched'
            : l.status === 'Missing Source'
            ? 'Missing in Books'
            : 'Amount Difference',
        actionTaken: `Posted via Master Recon Transfer (${batch.destinationModule})`,
        remarks: `${batch.destinationModule}: ${l.possibleReason}`,
        updatedAt: now,
      };
      if (existingIdx >= 0) nextReconItems[existingIdx] = item;
      else nextReconItems.unshift(item);
    }
  }

  const nextState: AppState = {
    ...state,
    reconItems: nextReconItems,
    masterReconTransfers: (state.masterReconTransfers || []).map((b) =>
      b.id === batchId
        ? { ...b, status: 'Approved & Posted', approvedBy: actor, approvedAt: now }
        : b
    ),
    auditLogs: [
      {
        id: uid(),
        timestamp: now,
        module: 'TDS Control' as const,
        summary: `Approved & Posted Master Recon Transfer (${batch.sourceDocType} -> ${batch.destinationModule}, ${batch.recordCount} row(s)) by ${actor}`,
        code: batch.code,
      },
      ...(state.auditLogs || []),
    ].slice(0, 200),
  };

  return {
    ok: true,
    nextState,
    message: `Approved & posted ${batch.recordCount} row(s) to ${batch.destinationModule}.`,
  };
}

export function exportMasterReconExcel(run: MasterTaxReconciliationRun): void {
  const wb = XLSX.utils.book_new();
  const hdr = XLSX.utils.json_to_sheet([
    {
      PracticeClient: run.clientName,
      ClientCode: run.code,
      PAN: run.pan,
      TAN: run.tan,
      Period: `${run.fy} (${run.governingAct === 'ACT_2025' ? `Tax Year ${run.taxYear}` : `AY ${run.ay}`})`,
      SourcesIncluded: run.sourcesIncluded.join(', '),
      TisAisAntiDoubleCount: 'Strict (TIS vs AIS compared only, NEVER summed)',
      MatchedRows: run.metrics.matchedCount,
      UnmatchedRows: run.metrics.unmatchedCount,
      ReviewRequired: run.metrics.reviewRequiredCount,
      TotalSourceINR: run.metrics.totalSourceAmount,
      TotalDifferencesINR: run.metrics.totalDifferencesAmount,
      PreparedBy: run.generatedBy,
      GeneratedDate: todayISO(),
    },
  ]);
  XLSX.utils.book_append_sheet(wb, hdr, 'Recon_Header');

  const rowsSheet = XLSX.utils.json_to_sheet(
    run.lines.map((l, idx) => ({
      Sr: idx + 1,
      Domain: l.comparisonDomain,
      Particulars: l.particulars,
      SourceDoc: l.sourceDocType,
      SourceRef: l.sourceRef,
      SourceAmountINR: l.sourceAmount,
      ComparedDoc: l.comparedDocType,
      ComparedRef: l.comparedRef,
      ComparedAmountINR: l.comparedAmount,
      DifferenceINR: l.difference,
      Status: l.status,
      MatchBasis: l.matchBasis,
      NameSimilarityWarning: l.nameSimilarityOnlyWarning ? 'YES - Do Not Auto-Confirm' : 'No',
      TransitionFlag: l.transitionRuleFlag || '—',
      PossibleReason: l.possibleReason,
      SupportingEvidence: l.supportingEvidence,
      SuggestedAction: l.suggestedAction,
    }))
  );
  XLSX.utils.book_append_sheet(wb, rowsSheet, 'Master_Recon_Lines');
  XLSX.writeFile(wb, `Master_Tax_Recon_${run.code}_${run.fy}.xlsx`);
}

export function exportMasterReconCsv(run: MasterTaxReconciliationRun): void {
  const headers = [
    'Domain',
    'Particulars',
    'SourceDoc',
    'SourceAmount',
    'ComparedDoc',
    'ComparedAmount',
    'Difference',
    'Status',
    'MatchBasis',
    'SuggestedAction',
  ];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [
    headers.join(','),
    ...run.lines.map((l) =>
      [
        l.comparisonDomain,
        l.particulars,
        l.sourceDocType,
        l.sourceAmount,
        l.comparedDocType,
        l.comparedAmount,
        l.difference,
        l.status,
        l.matchBasis,
        l.suggestedAction,
      ]
        .map(esc)
        .join(',')
    ),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Master_Tax_Recon_${run.code}_${run.fy}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportMasterReconPdf(run: MasterTaxReconciliationRun): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 22, 297, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text('TAXMASTER PRO · MASTER AUTOMATED TAX RECONCILIATION STATEMENT', 10, 10);
  doc.setFontSize(8);
  doc.text(
    `Client: ${run.clientName} (${run.code}) | PAN: ${run.pan} | TAN: ${run.tan} | Period: ${run.fy} | By: ${run.generatedBy} | Date: ${todayISO()}`,
    10,
    17
  );

  doc.setTextColor(15, 23, 42);
  let y = 30;
  doc.setFontSize(8.5);
  doc.text(
    `Matched: ${run.metrics.matchedCount} | Unmatched: ${run.metrics.unmatchedCount} | Awaiting Verification: ${run.metrics.reviewRequiredCount} | Total Diff: Rs.${Math.round(run.metrics.totalDifferencesAmount).toLocaleString('en-IN')} | Anti-Double-Count: TIS & AIS Never Summed`,
    10,
    y
  );
  y += 8;

  doc.setFontSize(7.2);
  for (const l of run.lines.slice(0, 48)) {
    if (y > 192) {
      doc.addPage();
      y = 18;
    }
    doc.text(
      `[${l.comparisonDomain}] ${l.particulars.slice(0, 42)} | ${l.sourceDocType}: Rs.${l.sourceAmount} vs ${l.comparedDocType}: Rs.${l.comparedAmount} | Diff: Rs.${l.difference} | ${l.status}`,
      10,
      y
    );
    y += 5;
  }

  doc.save(`Master_Tax_Recon_${run.code}_${run.fy}.pdf`);
}
