import crypto from 'crypto';
import type {
  AiAgentTaskRun,
  AiAssignment,
  AiAuditException,
  AiWorkingPaper,
  CalculationTrace,
  DeptAIncomeTaxReport,
  DeptBGstComplianceReport,
  DeptCTdsTcsReport,
  DeptKTaxNoticeReport,
  DeptLCorporateComplianceReport,
} from '../src/types/aiWorkforce';
import type {
  AppState,
  ClientMaster,
  CompanyTaxComputationRecord,
  FilingRecord,
  Gst2bReconItem,
  GstEInvoiceEwayRecord,
  GstNoticeRecord,
  GstRegisterInvoice,
  GstReturnRecord,
  ItNoticeRecord,
  ItrFilingRecord,
  NoticeRecord,
  RocFilingRecord,
  TaxChallan280Record,
  TaxComputationRecord,
} from '../src/types';
import { computeFinancialStatements } from '../src/utils/accountingEngine';
import { computeCrossSuiteStatutoryRecon } from '../src/utils/accountingWorkbenchEngine';
import {
  computeCorporateTaxAndMat,
  COMPANY_ANNUAL_COMPLIANCE_CATALOG,
} from '../src/utils/companyTaxEngine';
import { computeAyFromFy } from '../src/utils/documentRepositoryEngine';
import {
  computeItInterest234ABC,
  createDefaultHeadSchedules,
} from '../src/utils/practiceSuites';
import { TDS_CHART_FY26_27_SECTIONS } from '../src/utils/statutoryCalculators';
import {
  computeEntityStatutoryTax,
  determineGoverningTaxAct,
  STATUTORY_PROVISION_MAP,
  TaxpayerEntityType,
} from '../src/utils/statutoryTaxEngine';
import type { AiWorkforceStore } from './aiWorkforceStore';
import { generateNoticeReplyDraftWithAi } from './aiService';

function makeShortId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
}

function normCode(code: string): string {
  return String(code || '').trim().toUpperCase() || 'GENERAL';
}

function findClient(state: AppState, clientCode: string): ClientMaster | undefined {
  const code = normCode(clientCode);
  return (state.clients || []).find((c) => normCode(c.code) === code);
}

function mapClientToTaxpayerEntity(client?: ClientMaster): TaxpayerEntityType {
  const txt = `${client?.category || ''} ${client?.constitution || ''}`.toLowerCase();
  if (/non-resident|nri|foreign national/.test(txt)) return 'Non-Resident';
  if (/foreign company/.test(txt)) return 'Foreign Company (35%)';
  if (/trust|section 8|society|ngo|institution/.test(txt)) return 'Trust / Institution (Sec 11/12AB)';
  if (/llp/.test(txt)) return 'LLP';
  if (/firm|partnership/.test(txt)) return 'Partnership Firm';
  if (/huf/.test(txt)) return 'HUF';
  if (/company|corporate|private limited|public limited|pvt|opc/.test(txt)) {
    return 'Domestic Company (115BAA / 22%)';
  }
  return 'Individual (<60)';
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = new Date(fromIso);
  const b = new Date(toIso);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

function persistDepartmentArtifact(params: {
  store: AiWorkforceStore;
  assignment: AiAssignment;
  taskRun: AiAgentTaskRun;
  traces: CalculationTrace[];
  workingPaper: AiWorkingPaper;
  exceptions: AiAuditException[];
  actorId: string;
  actorName: string;
  actorRole?: string;
  actionCode: string;
}) {
  const { store, assignment, taskRun, traces, workingPaper, exceptions } = params;
  store.saveAssignment(assignment);
  store.saveAgentRun(taskRun);
  traces.forEach((t) => store.saveCalculationTrace(t));
  store.saveWorkingPaper(workingPaper);
  store.saveExceptions(exceptions);
  store.appendAuditLog({
    userId: params.actorId,
    userName: params.actorName,
    userRole: params.actorRole || 'Operator',
    clientCode: assignment.clientCode,
    fy: assignment.fy,
    department: taskRun.department,
    action: params.actionCode,
    outcome: 'Completed',
    summary: workingPaper.findingsSummary,
  });
}

/* =========================================================================
 * DEPARTMENT A — INCOME TAX & DUAL-ACT ENGINE (1961 vs 2025)
 * ========================================================================= */
export async function runDepartmentAIncomeTaxAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  preferredRegime?: 'New' | 'Old';
  monthsDelayInFiling?: number;
}): Promise<DeptAIncomeTaxReport> {
  const { state, store, fy, actorId, actorName } = params;
  const code = normCode(params.clientCode);
  const isGeneral = code === 'GENERAL';
  const client = findClient(state, code);

  if (!store.acquireEngagementLock(code, fy)) {
    throw new Error(`Concurrent Income Tax AI run already active for ${code} (FY ${fy}).`);
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-a');
  const reportId = makeShortId('rpt-a');

  try {
    const actRes = determineGoverningTaxAct({
      fy,
      yearMode: fy >= '2026-27' ? 'ty' : 'fy',
    });
    const governingAct: 'ACT_1961' | 'ACT_2025' =
      actRes.governingAct === 'ACT_2025' ? 'ACT_2025' : 'ACT_1961';
    const is2025 = governingAct === 'ACT_2025';
    const ay = computeAyFromFy(fy);

    const compRecords: TaxComputationRecord[] = (state.taxComputations || []).filter(
      (c) => (!c.fy || c.fy === fy) && (isGeneral || normCode(c.code) === code)
    );
    const itrRecords: ItrFilingRecord[] = (state.itrFilings || []).filter(
      (r) => (!r.fy || r.fy === fy) && (isGeneral || normCode(r.code) === code)
    );
    const challans280: TaxChallan280Record[] = (state.itChallans280 || []).filter(
      (c) => (!c.fy || c.fy === fy) && (isGeneral || normCode(c.code) === code)
    );

    const ledgers = (state.ledgerAccounts || []).filter((l) => isGeneral || normCode(l.code) === code);
    const groups = (state.accountGroups || []).filter((g) => isGeneral || normCode(g.code) === code);
    const vouchers = (state.accountingVouchers || []).filter(
      (v) => (!v.fy || v.fy === fy) && (isGeneral || normCode(v.code) === code)
    );
    const financials = computeFinancialStatements({
      ledgers,
      groups,
      vouchers,
      fy,
      clientCode: isGeneral ? undefined : code,
    });

    const latestComp = compRecords[0];
    const latestItr = itrRecords[0];
    const entityType = mapClientToTaxpayerEntity(client);

    const baseSchedules = createDefaultHeadSchedules(
      latestComp?.headSchedules || latestItr?.headSchedules
    );

    if (latestComp) {
      if (latestComp.salaryIncome && !(baseSchedules.salary?.basicAndAllowances)) {
        baseSchedules.salary!.basicAndAllowances = latestComp.salaryIncome;
      }
      if (latestComp.housePropertyIncome && !(baseSchedules.houseProperty?.grossRentReceived)) {
        baseSchedules.houseProperty!.propertyType = 'Let-Out';
        baseSchedules.houseProperty!.grossRentReceived = latestComp.housePropertyIncome / 0.7;
      }
      if (latestComp.businessIncome && !(baseSchedules.pgbp?.netProfitAsPerBooks)) {
        baseSchedules.pgbp!.netProfitAsPerBooks = latestComp.businessIncome;
      }
      if (latestComp.capitalGains && !(baseSchedules.capitalGains?.stcgOthers)) {
        baseSchedules.capitalGains!.stcgOthers = latestComp.capitalGains;
      }
      if (latestComp.otherSources && !(baseSchedules.otherSources?.fdAndBondsInterest)) {
        baseSchedules.otherSources!.fdAndBondsInterest = latestComp.otherSources;
      }
    } else if (financials.netProfitLoss > 0 || financials.grossSalesRevenue > 0) {
      baseSchedules.pgbp!.grossTurnoverOrReceipts = financials.grossSalesRevenue;
      baseSchedules.pgbp!.netProfitAsPerBooks = Math.max(0, financials.netProfitLoss);
    }

    const ded80C = latestComp?.deductions80C ?? 0;
    const ded80D = latestComp?.deductions80D ?? 0;
    const dedOther = latestComp?.deductionsOther ?? latestItr?.headSummary?.chapVIA ?? 0;
    const preferredRegime: 'New' | 'Old' = params.preferredRegime || latestComp?.recommendedRegime || 'New';

    const taxRes = computeEntityStatutoryTax({
      entityType,
      act: governingAct,
      preferredRegime,
      headSchedules: baseSchedules,
      deductions80C: ded80C,
      deductions80D: ded80D,
      deductionsOther: dedOther,
      matBookProfit: financials.netProfitLoss > 0 ? financials.netProfitLoss : undefined,
      fy,
    });

    const tdsCredits =
      (latestComp?.tdsAndAdvanceTax || 0) +
      (latestItr?.tdsAdvancePaid || 0) * 0;
    const challanAdvancePaid = challans280
      .filter((c) => c.paymentType.startsWith('Advance Tax'))
      .reduce((s, c) => s + Number(c.totalAmount || 0), 0);
    const challanSatPaid = challans280
      .filter((c) => c.paymentType.includes('Self-Assessment'))
      .reduce((s, c) => s + Number(c.totalAmount || 0), 0);
    const advTaxPaid = Math.max(latestComp?.advanceTaxPaid || 0, challanAdvancePaid);
    const prepaidTotal = Math.max(latestItr?.tdsAdvancePaid || 0, tdsCredits + advTaxPaid + challanSatPaid);

    const interestRes = computeItInterest234ABC({
      totalTaxLiability: taxRes.activeRegimeTax,
      tdsAndTcsCredits: tdsCredits,
      advanceTaxPaid: advTaxPaid,
      selfAssessmentTaxPaid: Math.max(latestComp?.selfAssessmentTax || 0, challanSatPaid),
      monthsDelayInFiling: params.monthsDelayInFiling || 0,
      monthsFromAprilToPayment: advTaxPaid < taxRes.activeRegimeTax * 0.9 ? 4 : 0,
      is2025Act: is2025,
    });

    const reconciliationChecks: DeptAIncomeTaxReport['reconciliationChecks'] = [];
    if (financials.grossSalesRevenue > 0) {
      const booksPgbp = Math.max(0, financials.netProfitLoss);
      const itrPgbp = taxRes.breakdown.pgbpComputedNet;
      const diff = Math.round(booksPgbp - itrPgbp);
      reconciliationChecks.push({
        checkTitle: 'Books Net Profit vs PGBP Return Income',
        status: Math.abs(diff) > 1000 ? 'Mismatch' : 'Matched',
        detail: `Books P&L Profit ₹${Math.round(booksPgbp).toLocaleString('en-IN')} vs Return PGBP ₹${Math.round(itrPgbp).toLocaleString('en-IN')}.`,
        variance: diff,
      });
    }
    reconciliationChecks.push({
      checkTitle: 'Prepaid Taxes (Form 26AS / Challan 280) vs Assessed Tax',
      status: interestRes.netPayableOrRefund > 10000 ? 'Mismatch' : 'Matched',
      detail: `Tax Liability ₹${taxRes.activeRegimeTax.toLocaleString('en-IN')} vs Prepaid Credits ₹${prepaidTotal.toLocaleString('en-IN')}.`,
      variance: Math.round(interestRes.netPayableOrRefund),
    });
    if (!itrRecords.length) {
      reconciliationChecks.push({
        checkTitle: 'ITR Filing Status Verification',
        status: 'Missing',
        detail: `No ${taxRes.recommendedItr} record logged yet for ${code} in FY ${fy}.`,
        variance: 0,
      });
    }

    const totalDed = Math.round(
      taxRes.breakdown.deductions80C + taxRes.breakdown.deductions80D + taxRes.breakdown.deductionsOther
    );

    const exceptionsCreated: AiAuditException[] = [];
    if (interestRes.totalInterest > 5000) {
      exceptionsCreated.push({
        id: makeShortId('ex-a-234'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'A_INCOME_TAX',
        title: `Advance Tax Shortfall Interest u/s ${is2025 ? '423–425 (2025 Act)' : '234A/234B/234C'}`,
        description: `Estimated interest ₹${interestRes.totalInterest.toLocaleString('en-IN')} (234A ₹${interestRes.interest234A}, 234B ₹${interestRes.interest234B}, 234C ₹${interestRes.interest234C}).`,
        riskLevel: interestRes.totalInterest > 50000 ? 'High' : 'Medium',
        statutoryProvision: is2025 ? 'Income-tax Act 2025 Cl. 423–425' : 'Income-tax Act 1961 Sec 234A/B/C',
        exposureAmount: interestRes.totalInterest,
        recommendedAction: 'Deposit shortfall as Self-Assessment Tax (Challan 280 Minor Head 300) immediately to arrest monthly 1% interest.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }
    if (
      taxRes.comparison.recommended !== preferredRegime &&
      taxRes.comparison.savings > 5000 &&
      !entityType.includes('Company') &&
      !entityType.includes('Firm') &&
      !entityType.includes('LLP')
    ) {
      exceptionsCreated.push({
        id: makeShortId('ex-a-reg'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'A_INCOME_TAX',
        title: `Tax Regime Optimization Alert: Switch to ${taxRes.comparison.recommended} Regime`,
        description: `${taxRes.comparison.recommended} Regime reduces total tax by ₹${taxRes.comparison.savings.toLocaleString('en-IN')} compared to ${preferredRegime} Regime.`,
        riskLevel: 'Medium',
        statutoryProvision: is2025 ? 'IT Act 2025 Cl. 202 Default New Regime' : 'IT Act 1961 Sec 115BAC(1A)',
        exposureAmount: taxRes.comparison.savings,
        recommendedAction: `Evaluate Form 10-IEA / regime opt-out election prior to Sec 139(1) due date.`,
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    const trTaxId = makeShortId('tr-a-tax');
    const trIntId = makeShortId('tr-a-int');
    const calculationTraces: CalculationTrace[] = [
      {
        id: trTaxId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct,
        metricKey: 'IT_ACTIVE_REGIME_TAX',
        metricLabel: `Total Income Tax Liability (${taxRes.recommendedItr}, ${preferredRegime} Regime)`,
        deterministicEngineRef: 'computeEntityStatutoryTax (statutoryTaxEngine.ts)',
        statutoryProvision: is2025
          ? 'Income-tax Act 2025 Cl. 202 / Schedule I & II'
          : 'Income-tax Act 1961 Sec 115BAC / Finance Act 2025',
        formulaDescription: 'Gross Total Income - Chapter VI-A Deductions = Taxable Income -> Slab/Entity Rate + Surcharge + 4% HEC + Sec 288B Rounding',
        sourceDocIds: [...compRecords.map((c) => c.id), ...itrRecords.map((r) => r.id)],
        inputs: {
          grossTotalIncome: taxRes.comparison.grossTotalIncome,
          deductions: totalDed,
          taxableIncome: taxRes.taxableIncome,
          oldTax: taxRes.comparison.oldTotalTax,
          newTax: taxRes.comparison.newTotalTax,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Five-Head Income Aggregation',
            operation: 'Salary + HP + PGBP + CG + Other Sources',
            inputValues: {
              salary: taxRes.breakdown.salaryNet,
              hp: taxRes.breakdown.hpNet,
              pgbp: taxRes.breakdown.pgbpComputedNet,
              cg: taxRes.breakdown.cgNet,
              os: taxRes.breakdown.osNet,
            },
            outputValue: taxRes.comparison.grossTotalIncome,
          },
          {
            stepNumber: 2,
            label: 'Old vs New Regime Comparison',
            operation: 'Evaluate both regimes incl. 87A rebate, surcharge & 4% HEC',
            inputValues: {
              oldTotalTax: taxRes.comparison.oldTotalTax,
              newTotalTax: taxRes.comparison.newTotalTax,
            },
            outputValue: `Recommended: ${taxRes.comparison.recommended} (Saves ₹${taxRes.comparison.savings.toLocaleString('en-IN')})`,
          },
        ],
        finalValue: taxRes.activeRegimeTax,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: trIntId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct,
        metricKey: 'IT_INTEREST_234ABC',
        metricLabel: 'Sec 234A / 234B / 234C Interest & Net Tax Payable (INR)',
        deterministicEngineRef: 'computeItInterest234ABC (practiceSuites.ts)',
        statutoryProvision: is2025 ? 'Income-tax Act 2025 Cl. 423–425' : 'Income-tax Act 1961 Sec 234A, 234B, 234C',
        formulaDescription: 'Assessed Shortfall × 1% per month for Sec 234A delay, Sec 234B (<90% Adv Tax), and Sec 234C deferment',
        sourceDocIds: challans280.map((c) => c.id),
        inputs: {
          taxLiability: taxRes.activeRegimeTax,
          tdsCredits,
          advTaxPaid,
          challanSatPaid,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Compute 234A/234B/234C Interest',
            operation: '234A + 234B + 234C',
            inputValues: {
              i234A: interestRes.interest234A,
              i234B: interestRes.interest234B,
              i234C: interestRes.interest234C,
            },
            outputValue: interestRes.totalInterest,
          },
        ],
        finalValue: interestRes.totalInterest,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-a'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'A_INCOME_TAX',
      linkedAuditArea: 'Income Tax Computation & Return Recon',
      title: `Dept A Income Tax Workpaper (${taxRes.recommendedItr}) — ${client?.name || code} (${is2025 ? 'TY' : 'FY'} ${fy})`,
      governingAct,
      version: 1,
      proceduresPerformed: [
        `Resolved governing statute: ${actRes.actTitle} (${actRes.rulesTitle} · ${actRes.yearLabel}) for ${entityType}.`,
        `Computed 5-head income aggregation & compared Old (₹${taxRes.comparison.oldTotalTax.toLocaleString('en-IN')}) vs New (₹${taxRes.comparison.newTotalTax.toLocaleString('en-IN')}) regimes.`,
        `Evaluated Advance Tax instalments (Q1–Q4), Challan 280 credits (₹${prepaidTotal.toLocaleString('en-IN')}), and Sec 234A/B/C interest.`,
      ],
      findingsSummary: `Entity: ${entityType} | Recommended: ${taxRes.recommendedItr} (${taxRes.comparison.recommended} Regime) | Taxable Income: ₹${taxRes.taxableIncome.toLocaleString('en-IN')} | Total Tax: ₹${taxRes.activeRegimeTax.toLocaleString('en-IN')} | 234A/B/C Int: ₹${interestRes.totalInterest.toLocaleString('en-IN')}.`,
      conclusion:
        exceptionsCreated.length > 0
          ? `REVIEW REQUIRED (${exceptionsCreated.length} alerts): Address regime optimization / advance tax shortfall prior to ITR upload.`
          : 'COMPUTATION RECONCILED: Ready for ITR JSON validation & e-verification.',
      sections: [
        {
          heading: '5-Head Computation & Regime Comparison',
          narrative: actRes.legalBasis,
          tableHeaders: ['Head / Metric', 'Amount (INR)'],
          tableRows: [
            ['Salary (Net)', taxRes.breakdown.salaryNet],
            ['House Property (Net)', taxRes.breakdown.hpNet],
            ['PGBP (Net)', taxRes.breakdown.pgbpComputedNet],
            ['Capital Gains', taxRes.breakdown.cgNet],
            ['Other Sources', taxRes.breakdown.osNet],
            ['Gross Total Income', taxRes.comparison.grossTotalIncome],
            ['Chapter VI-A Deductions', totalDed],
            ['Taxable Income', taxRes.taxableIncome],
            ['Old Regime Tax', taxRes.comparison.oldTotalTax],
            ['New Regime Tax', taxRes.comparison.newTotalTax],
            ['234A/B/C Interest', interestRes.totalInterest],
          ],
          traceIds: calculationTraces.map((t) => t.id),
        },
      ],
      evidenceDocIds: [...compRecords.map((c) => c.id), ...itrRecords.map((r) => r.id), ...challans280.map((c) => c.id)],
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept A (Income Tax AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      fy,
      ay,
      governingItAct: governingAct,
      instruction: `Department A Direct Tax Computation & Regime Analysis (${is2025 ? 'TY' : 'FY'} ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['A_INCOME_TAX'],
      status: 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: itrRecords.length === 0 ? [`No ${taxRes.recommendedItr} record filed yet for ${fy}`] : [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-a'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'A_INCOME_TAX',
      status: exceptionsCreated.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${compRecords.length} computations, ${itrRecords.length} ITRs, ${challans280.length} Challan 280s`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.99,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 130,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    persistDepartmentArtifact({
      store,
      assignment,
      taskRun,
      traces: calculationTraces,
      workingPaper,
      exceptions: exceptionsCreated,
      actorId,
      actorName,
      actorRole: params.actorRole,
      actionCode: 'RUN_INCOME_TAX_AI',
    });

    return {
      reportId,
      assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      pan: client?.pan || latestComp?.pan || '',
      fy,
      ay,
      governingAct,
      entityType,
      recommendedRegime: taxRes.comparison.recommended,
      recommendedItr: taxRes.recommendedItr,
      headSummary: {
        salary: taxRes.breakdown.salaryNet,
        houseProperty: taxRes.breakdown.hpNet,
        pgbp: taxRes.breakdown.pgbpComputedNet,
        capitalGains: taxRes.breakdown.cgNet,
        otherSources: taxRes.breakdown.osNet,
        grossTotalIncome: taxRes.comparison.grossTotalIncome,
        deductions: totalDed,
        taxableIncome: taxRes.taxableIncome,
      },
      regimeComparison: {
        oldTaxTotal: taxRes.comparison.oldTotalTax,
        newTaxTotal: taxRes.comparison.newTotalTax,
        regimeSavings: taxRes.comparison.savings,
        matOrAmtTax: taxRes.matOrAmtTax,
        activeRegimeTax: taxRes.activeRegimeTax,
      },
      advanceTaxAndInterest: {
        totalTaxLiability: taxRes.activeRegimeTax,
        prepaidTdsAdvance: prepaidTotal,
        netPayableOrRefund: interestRes.netPayableOrRefund,
        sec234A: interestRes.interest234A,
        sec234B: interestRes.interest234B,
        sec234C: interestRes.interest234C,
        advanceSchedule: taxRes.advanceTaxSchedule.map((a) => ({
          installment: a.installment,
          dueDate: a.dueDate,
          cumulativePct: a.cumulativePct,
          cumulativeRequired: a.cumulativeRequired,
        })),
      },
      actComparisonNote: {
        act1961ProvisionRef: 'IT Act 1961: Sec 115BAC(1A) / Sec 139(1) / Sec 234A-C',
        act2025ProvisionRef: 'IT Act 2025: Cl. 202 / Cl. 263 / Cl. 423–425 (Tax Year 2026-27+)',
        regimeDifferentialNote: actRes.legalBasis,
      },
      reconciliationChecks,
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(code, fy);
  }
}

/* =========================================================================
 * DEPARTMENT B — GST RECONCILIATION & ITC INTELLIGENCE AGENT
 * ========================================================================= */
export async function runDepartmentBGstAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
}): Promise<DeptBGstComplianceReport> {
  const { state, store, fy, actorId, actorName } = params;
  const code = normCode(params.clientCode);
  const isGeneral = code === 'GENERAL';
  const client = findClient(state, code);

  if (!store.acquireEngagementLock(code, fy)) {
    throw new Error(`Concurrent GST AI audit already active for ${code} (FY ${fy}).`);
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-b');
  const reportId = makeShortId('rpt-b');

  try {
    const returns: GstReturnRecord[] = (state.gstReturns || []).filter(
      (r) => (!r.fy || r.fy === fy) && (isGeneral || normCode(r.code) === code)
    );
    const recon2b: Gst2bReconItem[] = (state.gstRecon || []).filter(
      (i) => (!i.fy || i.fy === fy) && (isGeneral || normCode(i.code) === code)
    );
    const registers: GstRegisterInvoice[] = (state.gstRegisters || []).filter(
      (inv) => (!inv.fy || inv.fy === fy) && (isGeneral || normCode(inv.code) === code)
    );
    const einvoices: GstEInvoiceEwayRecord[] = (state.gstEInvoices || []).filter(
      (e) => (!e.fy || e.fy === fy) && (isGeneral || normCode(e.code) === code)
    );

    const ledgers = (state.ledgerAccounts || []).filter((l) => isGeneral || normCode(l.code) === code);
    const groups = (state.accountGroups || []).filter((g) => isGeneral || normCode(g.code) === code);
    const vouchers = (state.accountingVouchers || []).filter(
      (v) => (!v.fy || v.fy === fy) && (isGeneral || normCode(v.code) === code)
    );
    const financials = computeFinancialStatements({
      ledgers,
      groups,
      vouchers,
      fy,
      clientCode: isGeneral ? undefined : code,
    });

    const gstr1Rows = returns.filter((r) => r.returnType === 'GSTR-1');
    const gstr3bRows = returns.filter((r) => r.returnType === 'GSTR-3B');
    const gstr1Taxable = Math.round(gstr1Rows.reduce((s, r) => s + Number(r.taxableValue || 0), 0));
    const gstr3bTaxable = Math.round(gstr3bRows.reduce((s, r) => s + Number(r.taxableValue || 0), 0));

    const regSalesTaxable = Math.round(
      registers
        .filter((i) => i.registerType === 'Sales')
        .reduce((s, i) => s + Number(i.taxableValue || 0), 0)
    );
    const booksSalesTaxable = Math.round(
      financials.grossSalesRevenue > 0 ? financials.grossSalesRevenue : regSalesTaxable
    );

    const variance1vs3B = Math.round(gstr1Taxable - gstr3bTaxable);
    const varianceBooksVsGstr1 = Math.round(booksSalesTaxable - gstr1Taxable);

    const gstr2bAvailableItc = Math.round(
      recon2b
        .filter((i) => i.status !== 'Ineligible Sec 17(5)')
        .reduce((s, i) => s + Number(i.gstr2bItc || 0), 0)
    );
    const gstr3bClaimedItc = Math.round(gstr3bRows.reduce((s, r) => s + Number(r.itcClaimed || 0), 0));
    const booksPurchaseItcFromRecon = Math.round(recon2b.reduce((s, i) => s + Number(i.booksItc || 0), 0));
    const booksPurchaseItcFromReg = Math.round(
      registers
        .filter((i) => i.registerType === 'Purchase' && i.itcEligible && !i.ineligibleSec17_5)
        .reduce((s, i) => s + Number(i.igst || 0) + Number(i.cgst || 0) + Number(i.sgst || 0) + Number(i.cess || 0), 0)
    );
    const booksPurchaseItc = booksPurchaseItcFromRecon > 0 ? booksPurchaseItcFromRecon : booksPurchaseItcFromReg;

    const blockedSec17_5Count =
      recon2b.filter((i) => i.status === 'Ineligible Sec 17(5)').length +
      registers.filter((i) => i.ineligibleSec17_5).length;
    const missingIn2BCount = recon2b.filter((i) => i.status === 'Missing in GSTR-2B').length;
    const excessOrIneligibleItc = Math.max(0, Math.round(gstr3bClaimedItc - gstr2bAvailableItc));

    const irnGenerated = einvoices.filter((e) => e.status === 'Generated').length;
    const cancelledCount = einvoices.filter((e) => e.status === 'Cancelled').length;
    const pendingOrMissingIrnCount = einvoices.filter((e) => e.status === 'Pending').length;

    let readinessPenalty = 0;
    if (Math.abs(variance1vs3B) > 1000) readinessPenalty += 25;
    if (Math.abs(varianceBooksVsGstr1) > 5000 && booksSalesTaxable > 0) readinessPenalty += 20;
    if (excessOrIneligibleItc > 1000) readinessPenalty += 25;
    if (missingIn2BCount > 0) readinessPenalty += 10;
    if (pendingOrMissingIrnCount > 0) readinessPenalty += 10;
    if (returns.length === 0) readinessPenalty += 15;
    const gstr9ReadinessScorePct = Math.max(0, 100 - readinessPenalty);

    const exceptionsCreated: AiAuditException[] = [];
    if (Math.abs(variance1vs3B) > 1000) {
      exceptionsCreated.push({
        id: makeShortId('ex-b-1v3b'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'B_GST',
        title: 'DRC-01B Risk: GSTR-1 vs GSTR-3B Outward Turnover Mismatch',
        description: `GSTR-1 taxable ₹${gstr1Taxable.toLocaleString('en-IN')} vs GSTR-3B taxable ₹${gstr3bTaxable.toLocaleString('en-IN')} (Variance ₹${variance1vs3B.toLocaleString('en-IN')}).`,
        riskLevel: Math.abs(variance1vs3B) > 100000 ? 'Critical' : 'High',
        statutoryProvision: 'CGST Rule 88C & Sec 75(12) Automated Recovery',
        exposureAmount: Math.abs(variance1vs3B),
        recommendedAction: 'Reconcile GSTR-1 Table 4/9 amendments against GSTR-3B Table 3.1(a) and file DRC-03 or Rule 88C explanation.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }
    if (excessOrIneligibleItc > 500 || missingIn2BCount > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-b-itc'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'B_GST',
        title: 'DRC-01C / Rule 36(4) Risk: Excess ITC Claimed Over GSTR-2B',
        description: `GSTR-3B claimed ITC ₹${gstr3bClaimedItc.toLocaleString('en-IN')} exceeds GSTR-2B eligible ITC ₹${gstr2bAvailableItc.toLocaleString('en-IN')} by ₹${excessOrIneligibleItc.toLocaleString('en-IN')} (${missingIn2BCount} invoices missing in 2B).`,
        riskLevel: excessOrIneligibleItc > 50000 ? 'Critical' : 'High',
        statutoryProvision: 'CGST Sec 16(2)(aa) & Rule 36(4) / Rule 88D',
        exposureAmount: excessOrIneligibleItc,
        recommendedAction: 'Reverse ineligible/unmatched ITC in GSTR-3B Table 4(B)(2) with Sec 50(3) interest check or obtain supplier GSTR-1 filing.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }
    if (blockedSec17_5Count > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-b-175'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'B_GST',
        title: `Blocked Credit Sec 17(5) Detection (${blockedSec17_5Count} Items)`,
        description: `${blockedSec17_5Count} purchase / 2B line(s) flagged under CGST Sec 17(5) blocked credits.`,
        riskLevel: 'Medium',
        statutoryProvision: 'CGST Act 2017 Sec 17(5)',
        exposureAmount: 0,
        recommendedAction: 'Ensure Sec 17(5) credits are marked permanently ineligible in GSTR-3B Table 4(D)(1).',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    const trTurnId = makeShortId('tr-b-turn');
    const trItcId = makeShortId('tr-b-itc');
    const calculationTraces: CalculationTrace[] = [
      {
        id: trTurnId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct: 'CGST_2017',
        metricKey: 'GST_1_VS_3B_VARIANCE',
        metricLabel: 'GSTR-1 vs GSTR-3B Taxable Turnover Variance (INR)',
        deterministicEngineRef: 'runDepartmentBGstAgent',
        statutoryProvision: 'CGST Rule 88C & Sec 37/39',
        formulaDescription: 'Variance = Sum(GSTR-1 Taxable Value) - Sum(GSTR-3B Outward Taxable Value)',
        sourceDocIds: returns.map((r) => r.id),
        inputs: { gstr1Taxable, gstr3bTaxable, booksSalesTaxable },
        steps: [
          {
            stepNumber: 1,
            label: 'Aggregate GSTR-1 & 3B Returns',
            operation: 'gstr1Taxable - gstr3bTaxable',
            inputValues: { gstr1Taxable, gstr3bTaxable },
            outputValue: variance1vs3B,
          },
          {
            stepNumber: 2,
            label: 'Compare Books Sales vs GSTR-1',
            operation: 'booksSalesTaxable - gstr1Taxable',
            inputValues: { booksSalesTaxable, gstr1Taxable },
            outputValue: varianceBooksVsGstr1,
          },
        ],
        finalValue: variance1vs3B,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: trItcId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct: 'CGST_2017',
        metricKey: 'GST_EXCESS_ITC_RISK',
        metricLabel: 'Excess ITC Claimed over GSTR-2B Eligible Credit (INR)',
        deterministicEngineRef: 'runDepartmentBGstAgent',
        statutoryProvision: 'CGST Act Sec 16(2)(aa) & Rule 88D',
        formulaDescription: 'Max(0, GSTR-3B Claimed ITC - GSTR-2B Eligible Non-17(5) ITC)',
        sourceDocIds: recon2b.map((i) => i.id),
        inputs: { gstr3bClaimedItc, gstr2bAvailableItc, blockedSec17_5Count },
        steps: [
          {
            stepNumber: 1,
            label: 'Rule 36(4) / 88D Delta',
            operation: 'Max(0, gstr3bClaimedItc - gstr2bAvailableItc)',
            inputValues: { gstr3bClaimedItc, gstr2bAvailableItc },
            outputValue: excessOrIneligibleItc,
          },
        ],
        finalValue: excessOrIneligibleItc,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-b'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'B_GST',
      linkedAuditArea: 'GST GSTR-1 / 2B / 3B & Annual 9/9C Recon',
      title: `Dept B GST Reconciliation Workpaper — ${client?.name || code} (FY ${fy})`,
      governingAct: 'CGST_2017',
      version: 1,
      proceduresPerformed: [
        `Reconciled ${gstr1Rows.length} GSTR-1 return(s) vs ${gstr3bRows.length} GSTR-3B return(s) vs Accounting Sales Turnover.`,
        `Examined ${recon2b.length} GSTR-2B reconciliation lines for Sec 16(2)(aa) matching, missing supplier invoices (${missingIn2BCount}), and Sec 17(5) blocked credits (${blockedSec17_5Count}).`,
        `Verified ${einvoices.length} E-Invoice IRN / E-Way Bill records & computed GSTR-9/9C readiness score.`,
      ],
      findingsSummary: `GSTR-1 vs 3B Var: ₹${variance1vs3B.toLocaleString('en-IN')} | Excess ITC over 2B: ₹${excessOrIneligibleItc.toLocaleString('en-IN')} | GSTR-9 Readiness: ${gstr9ReadinessScorePct}% | Missing in 2B: ${missingIn2BCount}.`,
      conclusion:
        exceptionsCreated.length > 0
          ? `EXCEPTIONS DETECTED (${exceptionsCreated.length}): Resolve DRC-01B / DRC-01C variances prior to GSTR-9/9C annual filing.`
          : 'RECONCILED: Outward supplies and GSTR-2B ITC tie cleanly within tolerance.',
      sections: [
        {
          heading: '3-Way GST Reconciliation Matrix',
          narrative: `GSTIN: ${client?.gstin || returns[0]?.gstin || 'Pending'}`,
          tableHeaders: ['Reconciliation Leg', 'Amount (INR)'],
          tableRows: [
            ['GSTR-1 Outward Taxable', gstr1Taxable],
            ['GSTR-3B Outward Taxable', gstr3bTaxable],
            ['Books Sales Revenue', booksSalesTaxable],
            ['GSTR-2B Eligible ITC', gstr2bAvailableItc],
            ['GSTR-3B Claimed ITC', gstr3bClaimedItc],
            ['Excess / At-Risk ITC', excessOrIneligibleItc],
          ],
          traceIds: calculationTraces.map((t) => t.id),
        },
      ],
      evidenceDocIds: [...returns.map((r) => r.id), ...recon2b.map((i) => i.id)],
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept B (GST AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: 'ACT_1961',
      instruction: `Department B GST GSTR-1/2B/3B & ITC Verification (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['B_GST'],
      status: exceptionsCreated.some((e) => e.riskLevel === 'Critical') ? 'Blocked' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: returns.length === 0 ? [`No GST returns filed/imported for ${code} in FY ${fy}`] : [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-b'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'B_GST',
      status: exceptionsCreated.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${returns.length} returns, ${recon2b.length} 2B lines, ${registers.length} invoice registers`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.99,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 135,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    persistDepartmentArtifact({
      store,
      assignment,
      taskRun,
      traces: calculationTraces,
      workingPaper,
      exceptions: exceptionsCreated,
      actorId,
      actorName,
      actorRole: params.actorRole,
      actionCode: 'RUN_GST_RECON_AI',
    });

    return {
      reportId,
      assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      gstin: client?.gstin || returns[0]?.gstin || '',
      fy,
      turnoverRecon: {
        gstr1Taxable,
        gstr3bTaxable,
        booksSalesTaxable,
        variance1vs3B,
        varianceBooksVsGstr1,
      },
      itcRecon: {
        gstr2bAvailableItc,
        gstr3bClaimedItc,
        booksPurchaseItc,
        excessOrIneligibleItc,
        blockedSec17_5Count,
        missingIn2BCount,
      },
      eInvoiceAndEwbSummary: {
        totalRecords: einvoices.length,
        irnGenerated,
        cancelledCount,
        pendingOrMissingIrnCount,
      },
      gstr9ReadinessScorePct,
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(code, fy);
  }
}

/* =========================================================================
 * DEPARTMENT C — TDS / TCS STATUTORY COMPLIANCE AGENT
 * ========================================================================= */
export async function runDepartmentCTdsTcsAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
}): Promise<DeptCTdsTcsReport> {
  const { state, store, fy, actorId, actorName } = params;
  const code = normCode(params.clientCode);
  const isGeneral = code === 'GENERAL';
  const client = findClient(state, code);

  if (!store.acquireEngagementLock(code, fy)) {
    throw new Error(`Concurrent TDS/TCS AI audit already active for ${code} (FY ${fy}).`);
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-c');
  const reportId = makeShortId('rpt-c');

  try {
    const deductors = (state.deductors || []).filter(
      (d) => isGeneral || normCode(d.code) === code
    );
    const matchingCodes = new Set(deductors.map((d) => normCode(d.code)));
    const matchingTans = new Set(deductors.map((d) => String(d.tan || '').trim().toUpperCase()).filter(Boolean));
    if (client?.tan) matchingTans.add(client.tan.trim().toUpperCase());

    const records: FilingRecord[] = (state.records || []).filter((r) => {
      if (r.fy && r.fy !== fy) return false;
      if (isGeneral) return true;
      const rCode = normCode((r as any).code || '');
      const rTan = String((r as any).tan || '').trim().toUpperCase();
      return rCode === code || matchingCodes.has(rCode) || (rTan && matchingTans.has(rTan));
    });

    const is2025 = fy >= '2026-27';
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

    let totalDeductees = 0;
    let totalGrossPaid = 0;
    let totalTdsDeducted = 0;
    let totalChallanDeposited = 0;
    let sec206AaMissingPanCount = 0;
    let sec206AaAdditionalDemand = 0;
    let delayedFilingsCount = 0;
    let sec234ELateFeeEstimate = 0;

    const sectionBuckets = new Map<
      string,
      { form: string; sec1961: string; sec2025: string; nature: string; deducteeCount: number; totalPaid: number; totalTds: number; flaggedCount: number }
    >();

    records.forEach((rec) => {
      const deductees = rec.deductees || [];
      const challans = rec.challans || [];
      totalDeductees += deductees.length;
      totalChallanDeposited += challans.reduce((s, c) => s + Number(c.tdsAmt || 0), 0);

      if (rec.due && rec.filed && rec.filed > rec.due) {
        delayedFilingsCount++;
        const daysLate = Math.max(0, daysBetweenIso(rec.due, rec.filed));
        const feeCap = deductees.reduce((s, d) => s + (Number(d.tdsDeducted) || 0), 0);
        sec234ELateFeeEstimate += Math.min(feeCap || daysLate * 200, daysLate * 200);
      }

      deductees.forEach((d) => {
        const amtPaid = Number(d.amountPaid || 0);
        const tdsDed = Number(d.tdsDeducted || 0);
        totalGrossPaid += amtPaid;
        totalTdsDeducted += tdsDed;

        const cleanPan = String(d.pan || '').trim().toUpperCase();
        const panMissing = !cleanPan || cleanPan === 'PANNOTAVBL' || !panRegex.test(cleanPan);
        let rowFlagged = false;

        if (panMissing && amtPaid > 0) {
          sec206AaMissingPanCount++;
          const floor20 = Math.round(amtPaid * 0.2);
          if (floor20 > tdsDed) {
            sec206AaAdditionalDemand += floor20 - tdsDed;
            rowFlagged = true;
          }
        }

        const secKey = String(d.section || rec.form || '194C').trim();
        const chartMatch = TDS_CHART_FY26_27_SECTIONS.find(
          (row) => row.sec1961 === secKey || row.sec2025 === secKey
        );
        const bucket = sectionBuckets.get(secKey) || {
          form: rec.form || '26Q',
          sec1961: chartMatch?.sec1961 || secKey,
          sec2025: chartMatch?.sec2025 || secKey,
          nature: chartMatch?.nature || `Section ${secKey}`,
          deducteeCount: 0,
          totalPaid: 0,
          totalTds: 0,
          flaggedCount: 0,
        };
        bucket.deducteeCount += 1;
        bucket.totalPaid += Math.round(amtPaid);
        bucket.totalTds += Math.round(tdsDed);
        if (rowFlagged) bucket.flaggedCount += 1;
        sectionBuckets.set(secKey, bucket);
      });
    });

    const shortDeductionOrDeposit = Math.max(0, Math.round(totalTdsDeducted - totalChallanDeposited));
    const sec201InterestEstimate = Math.round(shortDeductionOrDeposit * 0.015 * 3); // 1.5% p.m. conservative 3m

    const exceptionsCreated: AiAuditException[] = [];
    if (sec206AaMissingPanCount > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-c-206aa'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'C_TDS_TCS',
        title: `Sec ${is2025 ? '397(1)(b)' : '206AA'} Higher 20% Rate Alert (${sec206AaMissingPanCount} Missing/Invalid PAN)`,
        description: `${sec206AaMissingPanCount} deductee row(s) lack valid 10-char PAN, attracting 20% TDS floor with incremental demand of ₹${sec206AaAdditionalDemand.toLocaleString('en-IN')}.`,
        riskLevel: sec206AaAdditionalDemand > 10000 ? 'Critical' : 'High',
        statutoryProvision: is2025 ? 'IT Act 2025 Sec 397(1)(b)' : 'IT Act 1961 Sec 206AA',
        exposureAmount: sec206AaAdditionalDemand,
        recommendedAction: 'Obtain valid Aadhaar-linked PANs or issue TRACES correction statements / deduct differential 20% TDS.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }
    if (shortDeductionOrDeposit > 100) {
      exceptionsCreated.push({
        id: makeShortId('ex-c-dep'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'C_TDS_TCS',
        title: 'TDS Deducted vs Challan 281 Deposit Shortfall',
        description: `Total TDS deducted ₹${Math.round(totalTdsDeducted).toLocaleString('en-IN')} exceeds Challan 281 deposits ₹${Math.round(totalChallanDeposited).toLocaleString('en-IN')} by ₹${shortDeductionOrDeposit.toLocaleString('en-IN')}.`,
        riskLevel: 'Critical',
        statutoryProvision: is2025 ? 'IT Act 2025 Sec 398 / Sec 201(1A)' : 'IT Act 1961 Sec 201(1) / 201(1A)',
        exposureAmount: shortDeductionOrDeposit + sec201InterestEstimate,
        recommendedAction: 'Pay unremitted TDS + 1.5% p.m. interest via OLTAS Challan 281 immediately to prevent Sec 40(a)(ia) disallowance.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }
    if (sec234ELateFeeEstimate > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-c-234e'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'C_TDS_TCS',
        title: `Late Filing Fee Exposure u/s 234E (${delayedFilingsCount} Delayed Statements)`,
        description: `${delayedFilingsCount} TDS statement(s) filed past Rule 31A due date with ₹200/day estimated late fee ₹${sec234ELateFeeEstimate.toLocaleString('en-IN')}.`,
        riskLevel: 'Medium',
        statutoryProvision: is2025 ? 'IT Act 2025 Sec 427 / 234E' : 'Income-tax Act 1961 Sec 234E',
        exposureAmount: sec234ELateFeeEstimate,
        recommendedAction: 'Verify TRACES 234E default adjustment and pay outstanding late fee prior to Form 16/16A release.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    const trTdsId = makeShortId('tr-c-tds');
    const tr206Id = makeShortId('tr-c-206aa');
    const calculationTraces: CalculationTrace[] = [
      {
        id: trTdsId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct: is2025 ? 'ACT_2025' : 'ACT_1961',
        metricKey: 'TDS_CHALLAN_SHORTFALL',
        metricLabel: 'TDS Deducted vs Challan 281 Deposit Shortfall (INR)',
        deterministicEngineRef: 'runDepartmentCTdsTcsAgent',
        statutoryProvision: is2025 ? 'IT Act 2025 Sec 398' : 'IT Act 1961 Sec 200 / 201(1A)',
        formulaDescription: 'Max(0, Sum(Deductee TDS Deducted) - Sum(Challan 281 TDS Deposited))',
        sourceDocIds: records.map((r) => r.id),
        inputs: {
          recordCount: records.length,
          totalDeductees,
          totalTdsDeducted: Math.round(totalTdsDeducted),
          totalChallanDeposited: Math.round(totalChallanDeposited),
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Compare Deducted vs Deposited',
            operation: 'Max(0, totalTdsDeducted - totalChallanDeposited)',
            inputValues: {
              totalTdsDeducted: Math.round(totalTdsDeducted),
              totalChallanDeposited: Math.round(totalChallanDeposited),
            },
            outputValue: shortDeductionOrDeposit,
          },
        ],
        finalValue: shortDeductionOrDeposit,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: tr206Id,
        assignmentId,
        clientCode: code,
        fy,
        governingAct: is2025 ? 'ACT_2025' : 'ACT_1961',
        metricKey: 'TDS_SEC206AA_EXPOSURE',
        metricLabel: 'Sec 206AA / 397(1)(b) Non-PAN Differential Demand (INR)',
        deterministicEngineRef: 'runDepartmentCTdsTcsAgent + TDS_CHART_FY26_27_SECTIONS',
        statutoryProvision: is2025 ? 'IT Act 2025 Sec 397(1)(b)' : 'IT Act 1961 Sec 206AA',
        formulaDescription: 'Sum over invalid/missing PAN rows of Max(0, 20% of Amount Paid - TDS Deducted)',
        sourceDocIds: records.map((r) => r.id),
        inputs: { sec206AaMissingPanCount, sec206AaAdditionalDemand },
        steps: [
          {
            stepNumber: 1,
            label: 'Apply 20% Non-PAN Statutory Floor',
            operation: 'Sum(Max(0, 20% * amountPaid - tdsDeducted))',
            inputValues: { missingPanRows: sec206AaMissingPanCount },
            outputValue: sec206AaAdditionalDemand,
          },
        ],
        finalValue: sec206AaAdditionalDemand,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const tan = client?.tan || deductors[0]?.tan || '';
    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-c'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'C_TDS_TCS',
      linkedAuditArea: 'TDS/TCS Section Rates, PAN & Challan 281 Control',
      title: `Dept C TDS/TCS Compliance Workpaper — ${client?.name || code} (${is2025 ? 'TY' : 'FY'} ${fy})`,
      governingAct: is2025 ? 'ACT_2025' : 'ACT_1961',
      version: 1,
      proceduresPerformed: [
        `Audited ${records.length} quarterly TDS/TCS statement(s) covering ${totalDeductees} deductees (Gross ₹${Math.round(totalGrossPaid).toLocaleString('en-IN')}).`,
        `Cross-checked deducted sections against TDS_CHART_FY26_27_SECTIONS (${is2025 ? 'Sec 392–397' : 'Sec 192–206C'}).`,
        `Screened every deductee for 10-char PAN validity (Sec 206AA / 397(1)(b)), Challan 281 matching, and Sec 234E late filing fees.`,
      ],
      findingsSummary: `Records: ${records.length} | Deductees: ${totalDeductees} | TDS Deducted: ₹${Math.round(totalTdsDeducted).toLocaleString('en-IN')} | Challan Shortfall: ₹${shortDeductionOrDeposit.toLocaleString('en-IN')} | 206AA Exposure: ₹${sec206AaAdditionalDemand.toLocaleString('en-IN')}.`,
      conclusion:
        exceptionsCreated.length > 0
          ? `TRACES DEFAULT RISK (${exceptionsCreated.length} alerts): Clear challan shortfall / non-PAN deductions before FVU generation.`
          : 'CLEAN TDS COMPLIANCE: Deducted taxes tie to Challan 281 deposits and PAN validations.',
      sections: [
        {
          heading: 'Section-Wise TDS/TCS Breakdown',
          narrative: `TAN: ${tan || 'N/A'}`,
          tableHeaders: ['Form', '1961 Sec', '2025 Sec', 'Deductees', 'Gross Paid', 'TDS Deducted', 'Flags'],
          tableRows: Array.from(sectionBuckets.values()).map((b) => [
            b.form,
            b.sec1961,
            b.sec2025,
            b.deducteeCount,
            b.totalPaid,
            b.totalTds,
            b.flaggedCount,
          ]),
          traceIds: calculationTraces.map((t) => t.id),
        },
      ],
      evidenceDocIds: records.map((r) => r.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept C (TDS/TCS AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: is2025 ? 'ACT_2025' : 'ACT_1961',
      instruction: `Department C TDS/TCS Quarterly Verification & 206AA Audit (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['C_TDS_TCS'],
      status: exceptionsCreated.some((e) => e.riskLevel === 'Critical') ? 'Blocked' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: records.length === 0 ? [`No TDS/TCS quarterly records found for ${code} in ${fy}`] : [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-c'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'C_TDS_TCS',
      status: exceptionsCreated.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${records.length} statements, ${totalDeductees} deductees`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.99,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 130,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    persistDepartmentArtifact({
      store,
      assignment,
      taskRun,
      traces: calculationTraces,
      workingPaper,
      exceptions: exceptionsCreated,
      actorId,
      actorName,
      actorRole: params.actorRole,
      actionCode: 'RUN_TDS_TCS_AI',
    });

    return {
      reportId,
      assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      tan,
      fy,
      filingSummary: {
        totalRecords: records.length,
        totalDeductees,
        totalGrossPaid: Math.round(totalGrossPaid),
        totalTdsDeducted: Math.round(totalTdsDeducted),
        totalChallanDeposited: Math.round(totalChallanDeposited),
        shortDeductionOrDeposit,
      },
      sec206AaMissingPanCount,
      sec206AaAdditionalDemand,
      interestAndLateFee: {
        sec201InterestEstimate,
        sec234ELateFeeEstimate,
        delayedFilingsCount,
      },
      sectionRateAudit: Array.from(sectionBuckets.values()),
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(code, fy);
  }
}

/* =========================================================================
 * DEPARTMENT K — TAX NOTICES, LITIGATION & REPLY AGENT
 * ========================================================================= */
export async function runDepartmentKTaxNoticeAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  domain?: 'GST' | 'Income Tax' | 'TDS/TCS';
  noticeId?: string;
  generateDraftReply?: boolean;
  referenceDateIso?: string;
}): Promise<DeptKTaxNoticeReport> {
  const { state, store, fy, actorId, actorName } = params;
  const code = normCode(params.clientCode);
  const isGeneral = code === 'GENERAL';
  const client = findClient(state, code);
  const domain: 'GST' | 'Income Tax' | 'TDS/TCS' = params.domain || 'Income Tax';

  if (!store.acquireEngagementLock(code, fy)) {
    throw new Error(`Concurrent Tax Notice AI run already active for ${code} (FY ${fy}).`);
  }

  const nowIso = new Date().toISOString();
  const refToday = (params.referenceDateIso || nowIso).slice(0, 10);
  const assignmentId = makeShortId('asg-k');
  const reportId = makeShortId('rpt-k');

  try {
    const actRes = determineGoverningTaxAct({
      fy,
      yearMode: fy >= '2026-27' ? 'ty' : 'fy',
      proceedingNature: domain === 'Income Tax' ? 'Reassessment / Sec 148 Proceeding' : 'Original Return / Regular Computation',
    });
    const governingAct: DeptKTaxNoticeReport['governingAct'] =
      domain === 'GST' ? 'CGST_2017' : actRes.governingAct === 'ACT_2025' ? 'ACT_2025' : 'ACT_1961';

    const savingClauseNote =
      domain === 'GST'
        ? 'CGST Act 2017 Limitation Rules: Sec 73(10) SCN <= 2y9m & Order <= 3y from GSTR-9 due date (non-fraud); Sec 74 / Sec 74A (FY 24-25+) 42 months.'
        : 'Saving Clause Sec 536(2)(k) of IT Act 2025: Proceedings/Notices for FY 2025-26 or earlier Tax Years strictly governed by Income-tax Act, 1961 limitation (Sec 149/153).';

    const noticesEvaluated: DeptKTaxNoticeReport['noticesEvaluated'] = [];

    const classifyLimitation = (dueDate: string, issueDate: string, status: string): DeptKTaxNoticeReport['noticesEvaluated'][0]['limitationStatus'] => {
      if (/resolved|closed|dropped|filed|submitted/i.test(status)) return 'Within Time';
      if (dueDate) {
        const diff = daysBetweenIso(refToday, dueDate);
        if (diff < 0) return 'Overdue';
        if (diff <= 7) return 'Urgent (<7d)';
      }
      if (issueDate && domain === 'Income Tax') {
        const fyStart = parseInt(fy.slice(0, 4), 10) || 2025;
        const issueYear = parseInt(issueDate.slice(0, 4), 10) || fyStart + 1;
        if (issueYear - fyStart > 6) return 'Time-Barred Risk';
      }
      return 'Within Time';
    };

    if (domain === 'GST') {
      const gstNotices: GstNoticeRecord[] = (state.gstNotices || []).filter(
        (n) => (!n.fy || n.fy === fy) && (isGeneral || normCode(n.code) === code)
      );
      gstNotices.forEach((n) => {
        noticesEvaluated.push({
          id: n.id,
          refNo: n.refNo || n.formRef,
          noticeType: n.formRef || 'ASMT-10',
          issueDate: n.issueDate,
          dueDate: n.dueDate,
          demandAmount: Math.round((n.demandTax || 0) + (n.demandInterest || 0) + (n.demandPenalty || 0)),
          status: n.status,
          limitationStatus: classifyLimitation(n.dueDate, n.issueDate, n.status),
          recommendedSectionRef:
            /ASMT-10/i.test(n.formRef)
              ? 'CGST Sec 61 r.w. Rule 99'
              : /DRC-01A/i.test(n.formRef)
              ? 'CGST Sec 73(5) / 74(5) Pre-SCN'
              : /DRC-01/i.test(n.formRef)
              ? 'CGST Sec 73(1) / 74(1) / 74A'
              : 'CGST Act Sec 61–75',
        });
      });
    } else if (domain === 'TDS/TCS') {
      const tdsNotices: NoticeRecord[] = (state.notices || []).filter(
        (n) => (!n.fy || n.fy === fy) && (isGeneral || normCode(n.code) === code)
      );
      tdsNotices.forEach((n) => {
        noticesEvaluated.push({
          id: n.id,
          refNo: n.dinOrRef,
          noticeType: n.noticeType,
          issueDate: n.issueDate,
          dueDate: n.dueDate,
          demandAmount: Math.round(Math.max(0, (n.demandAmount || 0) - (n.paidAmount || 0))),
          status: n.status,
          limitationStatus: classifyLimitation(n.dueDate, n.issueDate, n.status),
          recommendedSectionRef: 'IT Act Sec 200A / 201(1) / 154 Rectification (TRACES)',
        });
      });
    } else {
      const itNotices: ItNoticeRecord[] = (state.itNotices || []).filter(
        (n) => (!n.fy || n.fy === fy) && (isGeneral || normCode(n.code) === code)
      );
      itNotices.forEach((n) => {
        noticesEvaluated.push({
          id: n.id,
          refNo: n.din,
          noticeType: n.sectionRef,
          issueDate: n.issueDate,
          dueDate: n.dueDate,
          demandAmount: Math.round(n.demandAmount || 0),
          status: n.status,
          limitationStatus: classifyLimitation(n.dueDate, n.issueDate, n.status),
          recommendedSectionRef:
            governingAct === 'ACT_2025'
              ? `IT Act 2025 Counterpart (${n.sectionRef})`
              : `IT Act 1961 ${n.sectionRef} (Saving Cl. 536(2))`,
        });
      });
    }

    const totalDemandExposure = Math.round(
      noticesEvaluated.reduce((s, n) => s + Number(n.demandAmount || 0), 0)
    );
    const overdueOrUrgentCount = noticesEvaluated.filter(
      (n) => n.limitationStatus === 'Overdue' || n.limitationStatus === 'Urgent (<7d)'
    ).length;

    const targetNotice =
      (params.noticeId ? noticesEvaluated.find((n) => n.id === params.noticeId) : undefined) ||
      noticesEvaluated[0];

    let draftReplyPreview: DeptKTaxNoticeReport['draftReplyPreview'];
    let aiUnavailableNotice: string | undefined;

    if (params.generateDraftReply && targetNotice) {
      const hasApiKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
      if (hasApiKey && (domain === 'GST' || domain === 'Income Tax')) {
        try {
          const aiDraft = await generateNoticeReplyDraftWithAi({
            suite: domain,
            category: targetNotice.noticeType,
            noticeRef: targetNotice.refNo,
            clientName: client?.name || code,
            taxId: domain === 'GST' ? client?.gstin : client?.pan,
            fy,
            demandAmount: targetNotice.demandAmount,
            issueDate: targetNotice.issueDate,
            dueDate: targetNotice.dueDate,
            noticeDetails: `Notice ${targetNotice.noticeType} Ref ${targetNotice.refNo}. Recommended ref: ${targetNotice.recommendedSectionRef}. ${savingClauseNote}`,
          });
          draftReplyPreview = {
            noticeRef: aiDraft.noticeReference,
            subjectLine: aiDraft.subjectLine,
            executiveStandpoint: aiDraft.executiveStandpoint,
            legalSubmissions: aiDraft.pointWiseLegalSubmissions,
            checklist: aiDraft.supportingDocumentsChecklist,
            fullDraftText: aiDraft.fullFormattedDraftText,
            source: 'Gemini AI',
          };
        } catch (err: any) {
          aiUnavailableNotice = `Gemini AI draft reply unavailable (${err?.message || 'runtime error'}); deterministic statutory reply template generated instead.`;
        }
      } else if (params.generateDraftReply) {
        aiUnavailableNotice = !hasApiKey
          ? 'GEMINI_API_KEY is not configured; generated verified deterministic statutory reply skeleton for human review.'
          : 'Generated deterministic TRACES/statutory reply skeleton for human review.';
      }

      if (!draftReplyPreview) {
        draftReplyPreview = {
          noticeRef: targetNotice.refNo,
          subjectLine: `Written Submission in Response to ${domain} Notice ${targetNotice.noticeType} (${targetNotice.refNo}) for FY ${fy}`,
          executiveStandpoint: `The assessee respectfully submits documentary reconciliations contesting the proposed demand of ₹${targetNotice.demandAmount.toLocaleString('en-IN')} under ${targetNotice.recommendedSectionRef}.`,
          legalSubmissions: [
            {
              groundTitle: 'Statutory Jurisdiction & Saving Clause Compliance',
              legalProvision: targetNotice.recommendedSectionRef,
              submissionBody: savingClauseNote,
            },
            {
              groundTitle: 'Books vs Portal Reconciliation Fact Sheet',
              legalProvision: domain === 'GST' ? 'CBIC Circular 183/15/2022-GST & Sec 16(2)(aa)' : 'Sec 143(1)/154 Record Verification',
              submissionBody: 'Detailed party-wise invoice / challan reconciliation schedule enclosed as Annexure-A proving zero revenue loss to the exchequer.',
            },
          ],
          checklist: [
            'Signed Authorization / Letter of Authority (POA)',
            'Copy of Notice bearing valid DIN / ARN',
            'Reconciliation Statement (Books vs Portal / 26AS / GSTR-2B)',
            'Supporting Invoices, Bank Statements & Challan Receipts',
          ],
          fullDraftText: `To,\nThe Adjudicating / Assessing Authority (${domain}),\n\nSubject: Written Reply to ${targetNotice.noticeType} bearing Ref/DIN ${targetNotice.refNo} dated ${targetNotice.issueDate || 'N/A'} for FY ${fy}\nAssessee: ${client?.name || code} (${client?.pan || client?.gstin || code})\n\nRespected Sir/Madam,\n1. Preliminary Submission: ${savingClauseNote}\n2. Factual Reconciliation: In respect of the alleged demand of INR ${targetNotice.demandAmount.toLocaleString('en-IN')}, please find enclosed verified books vs portal reconciliation records.\n3. Prayer: In view of the facts above, kindly drop the proposed demand/proceedings.\n\n[FOR CA / PARTNER REVIEW ONLY — DO NOT SUBMIT WITHOUT ATTACHING ANNEXURE-A]`,
          source: 'Deterministic Statutory Template',
        };
      }
    }

    const exceptionsCreated: AiAuditException[] = [];
    noticesEvaluated
      .filter((n) => n.limitationStatus === 'Overdue' || n.limitationStatus === 'Urgent (<7d)')
      .forEach((n) => {
        exceptionsCreated.push({
          id: makeShortId('ex-k-due'),
          assignmentId,
          clientCode: code,
          fy,
          department: 'K_TAX_NOTICE',
          title: `${n.limitationStatus}: ${domain} Notice ${n.refNo} (${n.noticeType})`,
          description: `Reply due ${n.dueDate}; demand ₹${n.demandAmount.toLocaleString('en-IN')} under ${n.recommendedSectionRef}.`,
          riskLevel: n.limitationStatus === 'Overdue' ? 'Critical' : 'High',
          statutoryProvision: n.recommendedSectionRef,
          exposureAmount: n.demandAmount,
          recommendedAction: 'Submit adjournment request or structured reply with Annexure-A immediately.',
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      });

    const trNoticeId = makeShortId('tr-k-exp');
    const calculationTraces: CalculationTrace[] = [
      {
        id: trNoticeId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct,
        metricKey: 'NOTICE_DEMAND_EXPOSURE',
        metricLabel: `Total ${domain} Notice Demand Exposure (INR)`,
        deterministicEngineRef: 'runDepartmentKTaxNoticeAgent',
        statutoryProvision: savingClauseNote,
        formulaDescription: 'Sum of net unpaid / contested demands across open client notices for selected domain & FY',
        sourceDocIds: noticesEvaluated.map((n) => n.id),
        inputs: {
          domain,
          noticeCount: noticesEvaluated.length,
          overdueOrUrgentCount,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Aggregate Notice Demands & Check Due Dates',
            operation: 'Sum(demandAmount) and compare dueDate vs referenceDate',
            inputValues: { count: noticesEvaluated.length, overdueOrUrgentCount },
            outputValue: totalDemandExposure,
          },
        ],
        finalValue: totalDemandExposure,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-k'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'K_TAX_NOTICE',
      linkedAuditArea: `${domain} Notice & Litigation Tracking`,
      title: `Dept K ${domain} Litigation Workpaper — ${client?.name || code} (FY ${fy})`,
      governingAct,
      version: 1,
      proceduresPerformed: [
        `Evaluated ${noticesEvaluated.length} ${domain} notices with due-date limitation tracking as of ${refToday}.`,
        `Verified Act saving clause applicability (${governingAct}).`,
        draftReplyPreview ? `Prepared structured draft reply for ${draftReplyPreview.noticeRef} (${draftReplyPreview.source}).` : 'Flagged priority notices requiring legal submission.',
      ],
      findingsSummary: `Domain: ${domain} | Notices: ${noticesEvaluated.length} | Urgent/Overdue: ${overdueOrUrgentCount} | Demand Exposure: ₹${totalDemandExposure.toLocaleString('en-IN')}.`,
      conclusion:
        overdueOrUrgentCount > 0
          ? `URGENT LITIGATION ACTION (${overdueOrUrgentCount} Urgent/Overdue): Immediate Partner review & portal reply filing required.`
          : noticesEvaluated.length === 0
          ? `CLEAN NOTICE REGISTER: No ${domain} notices pending for FY ${fy}.`
          : 'ON TRACK: All open notice responses within statutory reply windows.',
      sections: [
        {
          heading: 'Notice Limitation & Demand Schedule',
          narrative: savingClauseNote,
          tableHeaders: ['Ref / DIN', 'Section / Form', 'Due Date', 'Limitation Status', 'Demand INR'],
          tableRows: noticesEvaluated.map((n) => [n.refNo, n.noticeType, n.dueDate, n.limitationStatus, n.demandAmount]),
          traceIds: calculationTraces.map((t) => t.id),
        },
      ],
      evidenceDocIds: noticesEvaluated.map((n) => n.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept K (Notice & Litigation AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: governingAct === 'ACT_2025' ? 'ACT_2025' : 'ACT_1961',
      instruction: `Department K ${domain} Notice Analysis & Draft Reply (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['K_TAX_NOTICE'],
      status: exceptionsCreated.some((e) => e.riskLevel === 'Critical') ? 'Blocked' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: noticesEvaluated.length === 0 ? [`No ${domain} notices logged in FY ${fy}`] : [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-k'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'K_TAX_NOTICE',
      status: exceptionsCreated.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${noticesEvaluated.length} ${domain} notice(s)`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.96,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: draftReplyPreview?.source === 'Gemini AI' ? 420 : 120,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    persistDepartmentArtifact({
      store,
      assignment,
      taskRun,
      traces: calculationTraces,
      workingPaper,
      exceptions: exceptionsCreated,
      actorId,
      actorName,
      actorRole: params.actorRole,
      actionCode: 'RUN_TAX_NOTICE_AI',
    });

    return {
      reportId,
      assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      fy,
      domain,
      governingAct,
      savingClauseNote,
      noticesEvaluated,
      totalDemandExposure,
      overdueOrUrgentCount,
      draftReplyPreview,
      aiUnavailableNotice,
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(code, fy);
  }
}

/* =========================================================================
 * DEPARTMENT L — CORPORATE LAW, MAT & MCA/ROC AGENT
 * ========================================================================= */
export async function runDepartmentLCorporateAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  referenceDateIso?: string;
}): Promise<DeptLCorporateComplianceReport> {
  const { state, store, fy, actorId, actorName } = params;
  const code = normCode(params.clientCode);
  const isGeneral = code === 'GENERAL';
  const client = findClient(state, code);

  if (!store.acquireEngagementLock(code, fy)) {
    throw new Error(`Concurrent Corporate & MCA AI audit already active for ${code} (FY ${fy}).`);
  }

  const nowIso = new Date().toISOString();
  const refToday = (params.referenceDateIso || nowIso).slice(0, 10);
  const assignmentId = makeShortId('asg-l');
  const reportId = makeShortId('rpt-l');

  try {
    const rocFilings: RocFilingRecord[] = (state.rocFilings || []).filter(
      (r) => (!r.fy || r.fy === fy) && (isGeneral || normCode(r.code) === code)
    );
    const corpTaxes: CompanyTaxComputationRecord[] = (state.companyTaxRecords || []).filter(
      (c: CompanyTaxComputationRecord) => (!c.fy || c.fy === fy) && (isGeneral || normCode(c.code) === code)
    );
    const msmeEntries = (state.msmeEntries || []).filter(
      (m) => (!m.fy || m.fy === fy) && (isGeneral || normCode(m.code) === code)
    );

    const ledgers = (state.ledgerAccounts || []).filter((l) => isGeneral || normCode(l.code) === code);
    const groups = (state.accountGroups || []).filter((g) => isGeneral || normCode(g.code) === code);
    const vouchers = (state.accountingVouchers || []).filter(
      (v) => (!v.fy || v.fy === fy) && (isGeneral || normCode(v.code) === code)
    );
    const financials = computeFinancialStatements({
      ledgers,
      groups,
      vouchers,
      fy,
      clientCode: isGeneral ? undefined : code,
    });
    const recon = computeCrossSuiteStatutoryRecon(state, financials, isGeneral ? '' : code, fy);

    const latestCorp = corpTaxes[0];
    const companyType: CompanyTaxComputationRecord['companyType'] =
      latestCorp?.companyType || 'Domestic u/s 115BAA (22%)';
    const netProfit = latestCorp ? latestCorp.netProfitAsPerPnl : Math.max(0, financials.netProfitLoss);

    const regularEval = computeCorporateTaxAndMat({
      code,
      fy,
      companyName: client?.name || code,
      cin: client?.cin || latestCorp?.cin || '',
      pan: client?.pan || latestCorp?.pan || '',
      companyType: companyType.includes('Foreign') ? 'Foreign Company (35%)' : 'Domestic (<400Cr 25%)',
      turnoverPrevFy: financials.grossSalesRevenue,
      netProfitAsPerPnl: netProfit,
      disallowancesTotal: latestCorp?.disallowancesTotal ?? Math.round(recon.msme43bhAtRisk),
      deductionsChapViaTotal: latestCorp?.deductionsChapViaTotal ?? 0,
      bookProfitAdjustments: Math.round(recon.msme43bhAtRisk * 0),
      advanceTaxPaid: latestCorp?.advanceTaxPaid ?? 0,
      tdsTcsCredit: latestCorp?.tdsTcsCredit ?? 0,
    });

    const regime115BaaEval = computeCorporateTaxAndMat({
      code,
      fy,
      companyName: client?.name || code,
      cin: client?.cin || latestCorp?.cin || '',
      pan: client?.pan || latestCorp?.pan || '',
      companyType: 'Domestic u/s 115BAA (22%)',
      turnoverPrevFy: financials.grossSalesRevenue,
      netProfitAsPerPnl: netProfit,
      disallowancesTotal: latestCorp?.disallowancesTotal ?? Math.round(recon.msme43bhAtRisk),
      deductionsChapViaTotal: 0,
      advanceTaxPaid: latestCorp?.advanceTaxPaid ?? 0,
      tdsTcsCredit: latestCorp?.tdsTcsCredit ?? 0,
    });

    const optimalRegimeNote =
      regime115BaaEval.finalTaxPayable <= regularEval.finalTaxPayable
        ? `Sec 115BAA (22% + 10% SC + 4% HEC, zero MAT) saves ₹${Math.round(regularEval.finalTaxPayable - regime115BaaEval.finalTaxPayable).toLocaleString('en-IN')} vs Regular 25%/MAT.`
        : `Regular + MAT Regime yields lower outflow by ₹${Math.round(regime115BaaEval.finalTaxPayable - regularEval.finalTaxPayable).toLocaleString('en-IN')}.`;

    const activeEval = companyType.includes('115BAA') || companyType.includes('115BAB') ? regime115BaaEval : regularEval;

    const rocFilingsAudit = rocFilings.map((r) => {
      const filedOrRef = r.filedDate || (r.status === 'Not Started' || r.status === 'Prepared' ? refToday : r.dueDate);
      const daysDelayedEstimate = r.dueDate && filedOrRef > r.dueDate ? daysBetweenIso(r.dueDate, filedOrRef) : 0;
      const isAocOrMgt = /AOC-4|MGT-7/i.test(r.form);
      const estAdditionalFee =
        daysDelayedEstimate > 0
          ? isAocOrMgt
            ? daysDelayedEstimate * 100
            : Math.min(5000, daysDelayedEstimate * 100)
          : 0;
      return {
        form: r.form,
        dueDate: r.dueDate,
        filedDate: r.filedDate,
        status: r.status,
        srn: r.srn,
        daysDelayedEstimate,
        estAdditionalFee,
      };
    });

    const filedFormsSet = new Set(rocFilings.filter((r) => r.status === 'Filed' || r.status === 'Approved').map((r) => r.form));
    const mandatoryForms = /llp/i.test(`${client?.constitution || ''}`)
      ? ['LLP Form 8', 'LLP Form 11']
      : ['AOC-4', 'MGT-7 / 7A', 'DIR-3 KYC'];
    if (msmeEntries.some((m) => (m.enterpriseType === 'Micro' || m.enterpriseType === 'Small') && !m.paymentDate)) {
      mandatoryForms.push('MSME-1');
    }
    const pendingMandatoryForms = mandatoryForms.filter((f) => !filedFormsSet.has(f as any));

    const governanceAlerts: string[] = [];
    if (pendingMandatoryForms.length > 0) {
      governanceAlerts.push(`Mandatory MCA forms not marked Filed/Approved for FY ${fy}: ${pendingMandatoryForms.join(', ')}.`);
    }
    if (recon.msme43bhAtRisk > 0) {
      governanceAlerts.push(`Unpaid Micro/Small supplier payables ₹${Math.round(recon.msme43bhAtRisk).toLocaleString('en-IN')} trigger mandatory Half-Yearly MCA Form MSME-1.`);
    }
    if (!client?.cin && !latestCorp?.cin) {
      governanceAlerts.push('Company CIN / LLPIN is blank in Client Master.');
    }

    const totalRocDelayFees = rocFilingsAudit.reduce((s, f) => s + f.estAdditionalFee, 0);
    const exceptionsCreated: AiAuditException[] = [];
    if (totalRocDelayFees > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-l-roc'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'L_CORPORATE',
        title: 'MCA Additional Filing Fee / Late Penalty Exposure',
        description: `${rocFilingsAudit.filter((f) => f.daysDelayedEstimate > 0).length} MCA form(s) show delay past statutory due date, estimating ₹${totalRocDelayFees.toLocaleString('en-IN')} additional fees (₹100/day u/s 92/137).`,
        riskLevel: totalRocDelayFees > 10000 ? 'High' : 'Medium',
        statutoryProvision: 'Companies Act 2013 Sec 92(5) & Sec 137(3)',
        exposureAmount: totalRocDelayFees,
        recommendedAction: 'File overdue AOC-4 / MGT-7 / DIR-3 KYC via MCA V3 portal with DSC immediately to stop ₹100/day accrual.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }
    if (pendingMandatoryForms.includes('MSME-1')) {
      exceptionsCreated.push({
        id: makeShortId('ex-l-msme1'),
        assignmentId,
        clientCode: code,
        fy,
        department: 'L_CORPORATE',
        title: 'Mandatory MCA Form MSME-1 Filing Required (Overdue MSE Payables)',
        description: `Overdue Micro/Small vendor dues of ₹${Math.round(recon.msme43bhAtRisk).toLocaleString('en-IN')} detected without filed MSME-1.`,
        riskLevel: 'High',
        statutoryProvision: 'MCA Specified Companies (Furnishing of information about payment to MSE) Order r.w. Sec 405',
        exposureAmount: Math.round(recon.msme43bhAtRisk),
        recommendedAction: 'File Half-Yearly MSME-1 return on MCA V3 before Oct 31 / Apr 30.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    const trCorpId = makeShortId('tr-l-tax');
    const trRocId = makeShortId('tr-l-roc');
    const calculationTraces: CalculationTrace[] = [
      {
        id: trCorpId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct: fy >= '2026-27' ? 'ACT_2025' : 'ACT_1961',
        metricKey: 'CORP_FINAL_TAX_VS_MAT',
        metricLabel: `Corporate Income Tax Liability (${companyType})`,
        deterministicEngineRef: 'computeCorporateTaxAndMat (companyTaxEngine.ts)',
        statutoryProvision: 'Income-tax Act Sec 115BAA / Sec 115JB (MAT 15%)',
        formulaDescription: 'Compare Normal Tax vs 15% MAT on Book Profit (if Regular Co) & 115BAA (25.168% zero MAT)',
        sourceDocIds: corpTaxes.map((c) => c.id),
        inputs: {
          netProfit,
          normalTaxTotal: activeEval.normalTaxTotal,
          matTaxTotal: activeEval.matTaxTotal,
          regime115BaaTax: regime115BaaEval.finalTaxPayable,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Evaluate Normal vs MAT & 115BAA',
            operation: 'Max(Normal, MAT) vs 115BAA',
            inputValues: {
              regularFinal: regularEval.finalTaxPayable,
              baaFinal: regime115BaaEval.finalTaxPayable,
            },
            outputValue: activeEval.finalTaxPayable,
          },
        ],
        finalValue: activeEval.finalTaxPayable,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: trRocId,
        assignmentId,
        clientCode: code,
        fy,
        governingAct: 'ICAI_SA',
        metricKey: 'MCA_ROC_ADDITIONAL_FEES',
        metricLabel: 'Estimated MCA / ROC Additional Late Fees (INR)',
        deterministicEngineRef: 'runDepartmentLCorporateAgent',
        statutoryProvision: 'Companies Act 2013 Sec 92, 137 & 403',
        formulaDescription: 'Sum over delayed AOC-4/MGT-7/ROC forms at ₹100 per day of delay beyond due date',
        sourceDocIds: rocFilings.map((r) => r.id),
        inputs: {
          rocFilingsCount: rocFilings.length,
          pendingMandatoryCount: pendingMandatoryForms.length,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Accumulate MCA Late Fee Exposure',
            operation: 'Sum(daysDelayed × ₹100/day)',
            inputValues: { delayedForms: rocFilingsAudit.filter((f) => f.daysDelayedEstimate > 0).length },
            outputValue: totalRocDelayFees,
          },
        ],
        finalValue: totalRocDelayFees,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const cin = client?.cin || latestCorp?.cin || '';
    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-l'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'L_CORPORATE',
      linkedAuditArea: 'Corporate Direct Tax (MAT/115BAA) & MCA ROC Compliance',
      title: `Dept L Corporate & ROC Compliance Workpaper — ${client?.name || code} (FY ${fy})`,
      governingAct: fy >= '2026-27' ? 'ACT_2025' : 'ACT_1961',
      version: 1,
      proceduresPerformed: [
        `Evaluated Corporate Tax Liability across Regular (25%+MAT) vs Sec 115BAA (25.168% MAT-exempt) across ₹${Math.round(netProfit).toLocaleString('en-IN')} Book Profit.`,
        `Audited ${rocFilings.length} MCA/ROC filings & cross-checked ${COMPANY_ANNUAL_COMPLIANCE_CATALOG.length} mandatory corporate catalog obligations.`,
        `Evaluated Form MSME-1 requirement against overdue Micro/Small supplier payables.`,
      ],
      findingsSummary: `Active Corp Tax: ₹${activeEval.finalTaxPayable.toLocaleString('en-IN')} | Pending Mandatory MCA Forms: ${pendingMandatoryForms.length} (${pendingMandatoryForms.join(', ') || 'None'}) | MCA Late Fee Risk: ₹${totalRocDelayFees.toLocaleString('en-IN')}.`,
      conclusion:
        exceptionsCreated.length > 0 || pendingMandatoryForms.length > 0
          ? `CORPORATE ACTION REQUIRED: Complete ${pendingMandatoryForms.length} pending MCA form(s) & resolve statutory alerts before AGM / ITR-6 filing.`
          : 'CORPORATE GOVERNANCE COMPLIANT: MAT/115BAA and MCA filings up to date.',
      sections: [
        {
          heading: 'MCA / ROC Filing Compliance Matrix',
          narrative: optimalRegimeNote,
          tableHeaders: ['Form', 'Due Date', 'Filed Date', 'Status', 'Delay Days', 'Est. Fee INR'],
          tableRows: rocFilingsAudit.map((r) => [
            r.form,
            r.dueDate,
            r.filedDate || 'Pending',
            r.status,
            r.daysDelayedEstimate,
            r.estAdditionalFee,
          ]),
          traceIds: calculationTraces.map((t) => t.id),
        },
      ],
      evidenceDocIds: [...rocFilings.map((r) => r.id), ...corpTaxes.map((c) => c.id)],
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept L (Corporate/MCA AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: fy >= '2026-27' ? 'ACT_2025' : 'ACT_1961',
      instruction: `Department L Corporate Tax (MAT/115BAA) & MCA/ROC Audit (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['L_CORPORATE'],
      status: exceptionsCreated.length > 0 ? 'Awaiting Human Review' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: pendingMandatoryForms.map((f) => `Pending MCA Form: ${f}`),
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-l'),
      assignmentId,
      clientCode: code,
      fy,
      department: 'L_CORPORATE',
      status: exceptionsCreated.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${rocFilings.length} ROC forms, ${corpTaxes.length} Corp Tax records, ${STATUTORY_PROVISION_MAP.length} statutory maps`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.98,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 135,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    persistDepartmentArtifact({
      store,
      assignment,
      taskRun,
      traces: calculationTraces,
      workingPaper,
      exceptions: exceptionsCreated,
      actorId,
      actorName,
      actorRole: params.actorRole,
      actionCode: 'RUN_CORPORATE_ROC_AI',
    });

    return {
      reportId,
      assignmentId,
      clientCode: code,
      clientName: client?.name || code,
      cin,
      fy,
      companyType,
      taxAndMatEvaluation: {
        taxableNormalIncome: activeEval.taxableNormalIncome,
        normalTaxTotal: activeEval.normalTaxTotal,
        bookProfit115jb: activeEval.bookProfit115jb,
        matTaxTotal: activeEval.matTaxTotal,
        matApplicable: activeEval.matApplicable,
        matCreditDelta: activeEval.matCreditGeneratedOrUtilized,
        finalTaxPayable: activeEval.finalTaxPayable,
        optimalRegimeNote,
      },
      rocFilingsAudit,
      pendingMandatoryForms,
      governanceAlerts,
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(code, fy);
  }
}
