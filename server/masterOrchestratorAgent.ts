import crypto from 'crypto';
import type { AppState, AppUser } from '../src/types';
import type {
  AiApprovalGate,
  AiAssignment,
  AiDepartmentCode,
  AiWorkingPaper,
  DeptAIncomeTaxReport,
  DeptBGstComplianceReport,
  DeptCTdsTcsReport,
  DeptDTaxAuditReport,
  DeptEStatutoryAuditReport,
  DeptFInternalAuditReport,
  DeptGAccountingReport,
  DeptIFinancialAnalysisReport,
  DeptJRegulatoryIntelReport,
  DeptKTaxNoticeReport,
  DeptLCorporateComplianceReport,
  DeptMErpSyncReport,
  MasterDispatchDeptSummary,
  MasterOrchestrationResult,
} from '../src/types/aiWorkforce';
import {
  isUserAuthorizedForAiDepartment,
  resolveUserAiWorkforceAccess,
} from '../src/utils/accessGovernanceEngine';
import { determineGoverningTaxAct } from '../src/utils/statutoryTaxEngine';
import { ayOf } from '../src/utils/tds';
import type { AiWorkforceStore } from './aiWorkforceStore';
import { buildMissingDocsSummary } from './deptDocIntelEngine';
import {
  runDepartmentGAccountingAgent,
  runDepartmentIFinancialAnalysisAgent,
  runDepartmentMErpSyncAgent,
} from './deptAccountingFinanceEngine';
import {
  runDepartmentDTaxAuditAgent,
  runDepartmentEStatutoryAuditAgent,
  runDepartmentFInternalAuditAgent,
} from './deptAuditEngine';
import { runDepartmentOQualityControlAgent } from './deptQualityPracticeEngine';
import { runDepartmentJRegulatoryIntelAgent } from './deptRegulatoryIntelEngine';
import {
  runDepartmentAIncomeTaxAgent,
  runDepartmentBGstAgent,
  runDepartmentCTdsTcsAgent,
  runDepartmentKTaxNoticeAgent,
  runDepartmentLCorporateAgent,
} from './deptTaxAndComplianceEngine';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function fmtINR(val: number): string {
  return `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;
}

export function routeDepartmentsFromInstruction(
  instruction: string,
  requestedDepartments?: AiDepartmentCode[]
): AiDepartmentCode[] {
  if (Array.isArray(requestedDepartments) && requestedDepartments.length > 0) {
    return Array.from(new Set(requestedDepartments)).filter(
      (d) => d !== 'O_QUALITY_CONTROL' && d !== 'N_PRACTICE_MGMT' && d !== 'H_DOC_INTEL'
    );
  }

  const text = String(instruction || '').toLowerCase();
  const picked = new Set<AiDepartmentCode>();

  if (/\b(tax audit|44ab|3cd|3ca|3cb|form 26|43b|msme|40a|clause)\b/.test(text)) picked.add('D_TAX_AUDIT');
  if (/\b(statutory audit|caro|materiality|udin|schedule iii|sa\s*[23567]\d{2})\b/.test(text)) picked.add('E_STATUTORY_AUDIT');
  if (/\b(internal audit|ifc|control|sod|segregation|split invoice|p2p|o2c)\b/.test(text)) picked.add('F_INTERNAL_AUDIT');
  if (/\b(income tax|itr|115bac|234a|234b|234c|advance tax|capital gain|salary|regime)\b/.test(text)) picked.add('A_INCOME_TAX');
  if (/\b(gst|gstr|2b|itc|e-invoice|eway|e-way|irn|turnover recon)\b/.test(text)) picked.add('B_GST');
  if (/\b(tds|tcs|24q|26q|27q|27eq|challan|26as|withholding|fvu)\b/.test(text)) picked.add('C_TDS_TCS');
  if (/\b(accounting|trial balance|ledger|scrutiny|brs|voucher|books|p&l|balance sheet)\b/.test(text)) picked.add('G_ACCOUNTING');
  if (/\b(ratio|benford|anomaly|variance|predictive|financial analysis)\b/.test(text)) picked.add('I_FINANCIAL_ANALYSIS');
  if (/\b(notice|143\(1\)|148|drc-01|asmt-10|litigation|reply|scn)\b/.test(text)) picked.add('K_TAX_NOTICE');
  if (/\b(roc|mca|aoc-4|mgt-7|mat|115jb|115baa|corporate|company tax)\b/.test(text)) picked.add('L_CORPORATE');
  if (/\b(erp|tally|zoho|sap)\b/.test(text)) picked.add('M_ERP_SYNC');
  if (/\b(legal|circular|notification|cbdt|cbic|research|1961|2025|saving clause)\b/.test(text)) picked.add('J_LEGAL_RESEARCH');

  if (/\b(full|comprehensive|year-end|year end|entire|all suites|end-to-end|complete review)\b/.test(text)) {
    ['G_ACCOUNTING', 'B_GST', 'C_TDS_TCS', 'D_TAX_AUDIT', 'A_INCOME_TAX', 'E_STATUTORY_AUDIT'].forEach((d) =>
      picked.add(d as AiDepartmentCode)
    );
  }

  if (picked.size === 0) {
    ['G_ACCOUNTING', 'B_GST', 'D_TAX_AUDIT', 'A_INCOME_TAX'].forEach((d) =>
      picked.add(d as AiDepartmentCode)
    );
  }

  return Array.from(picked);
}

export async function runMasterOrchestratorAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  actor: AppUser;
  clientCode: string;
  fy: string;
  instruction: string;
  requestedDepartments?: AiDepartmentCode[];
  runQualityControl?: boolean;
}): Promise<MasterOrchestrationResult> {
  const { state, store, actor, fy, instruction, requestedDepartments, runQualityControl = true } = params;
  const normCode = String(params.clientCode || 'GENERAL').trim().toUpperCase();
  const lockCode = `MASTER_${normCode}`;

  if (!store.acquireEngagementLock(lockCode, fy)) {
    throw new Error(
      `Concurrent Master AI Orchestration already active for ${normCode} (FY ${fy}). Please wait for the active engagement run to finish.`
    );
  }

  const now = new Date().toISOString();
  const masterAssignmentId = uid('master');
  const actorName = actor.name || actor.username || 'Operator';
  const access = resolveUserAiWorkforceAccess(actor);

  try {
    const client = (state.clients || []).find((c) => String(c.code || '').trim().toUpperCase() === normCode);
    const clientName = client?.name || (normCode === 'GENERAL' ? 'Practice Portfolio' : normCode);
    const governingInfo = determineGoverningTaxAct({ fy, yearMode: 'fy' });
    const ay = ayOf(fy);

    const candidateDepartments = routeDepartmentsFromInstruction(instruction, requestedDepartments);

    const dispatchedDepartments: MasterDispatchDeptSummary[] = [];
    const skippedDepartments: Array<{ department: AiDepartmentCode; reason: string }> = [];
    const completedDeptCodes: AiDepartmentCode[] = [];

    const allWpIds: string[] = [];
    const allExIds: string[] = [];
    const allTraceIds: string[] = [];
    const consolidatedSections: AiWorkingPaper['sections'] = [];

    let deptA: DeptAIncomeTaxReport | undefined;
    let deptB: DeptBGstComplianceReport | undefined;
    let deptC: DeptCTdsTcsReport | undefined;
    let deptD: DeptDTaxAuditReport | undefined;
    let deptE: DeptEStatutoryAuditReport | undefined;
    let deptF: DeptFInternalAuditReport | undefined;
    let deptG: DeptGAccountingReport | undefined;
    let deptI: DeptIFinancialAnalysisReport | undefined;
    let deptJ: DeptJRegulatoryIntelReport | undefined;
    let deptK: DeptKTaxNoticeReport | undefined;
    let deptL: DeptLCorporateComplianceReport | undefined;
    let deptM: DeptMErpSyncReport | undefined;

    for (const dept of candidateDepartments) {
      if (!isUserAuthorizedForAiDepartment(actor, dept)) {
        skippedDepartments.push({
          department: dept,
          reason: `Operator lacks AI Workforce / Suite authorization for ${dept}.`,
        });
        dispatchedDepartments.push({
          department: dept,
          status: 'Skipped (ACL)',
          exceptionsCount: 0,
          tracesCount: 0,
          headlineSummary: 'Skipped due to department RBAC/Suite boundary.',
        });
        continue;
      }

      try {
        if (dept === 'G_ACCOUNTING') {
          deptG = await runDepartmentGAccountingAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptG.workingPaper.id);
          deptG.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptG.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          consolidatedSections.push({
            heading: 'Dept G — Accounting & Schedule III Summary',
            narrative: `TB Balanced: ${deptG.financialSnapshot.trialBalanced ? 'Yes' : 'NO'} | Gross Sales: ${fmtINR(deptG.financialSnapshot.grossSalesRevenue)} | Net P&L: ${fmtINR(deptG.financialSnapshot.netProfitLoss)} | Scrutiny findings: ${deptG.scrutinySummary.totalFindings}`,
            traceIds: deptG.calculationTraces.map((t) => t.id),
          });
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptG.assignmentId,
            workingPaperId: deptG.workingPaper.id,
            exceptionsCount: deptG.exceptionsCreated.length,
            tracesCount: deptG.calculationTraces.length,
            headlineSummary: `TB ${deptG.financialSnapshot.trialBalanced ? 'Balanced' : 'Out of Balance'} · Gross Sales ${fmtINR(deptG.financialSnapshot.grossSalesRevenue)}`,
          });
        } else if (dept === 'B_GST') {
          deptB = await runDepartmentBGstAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptB.workingPaper.id);
          deptB.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptB.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          consolidatedSections.push({
            heading: 'Dept B — GST Turnover & 2B/3B ITC Reconciliation',
            narrative: `GSTR-1: ${fmtINR(deptB.turnoverRecon.gstr1Taxable)} | GSTR-3B: ${fmtINR(deptB.turnoverRecon.gstr3bTaxable)} | 2B ITC: ${fmtINR(deptB.itcRecon.gstr2bAvailableItc)} vs 3B Claimed: ${fmtINR(deptB.itcRecon.gstr3bClaimedItc)} | GSTR-9 Readiness: ${deptB.gstr9ReadinessScorePct}%`,
            traceIds: deptB.calculationTraces.map((t) => t.id),
          });
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptB.assignmentId,
            workingPaperId: deptB.workingPaper.id,
            exceptionsCount: deptB.exceptionsCreated.length,
            tracesCount: deptB.calculationTraces.length,
            headlineSummary: `GSTR-1 ${fmtINR(deptB.turnoverRecon.gstr1Taxable)} · GSTR-9 Readiness ${deptB.gstr9ReadinessScorePct}%`,
          });
        } else if (dept === 'C_TDS_TCS') {
          deptC = await runDepartmentCTdsTcsAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptC.workingPaper.id);
          deptC.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptC.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          const interestLateTotal =
            (deptC.interestAndLateFee?.sec201InterestEstimate || 0) +
            (deptC.interestAndLateFee?.sec234ELateFeeEstimate || 0);
          consolidatedSections.push({
            heading: 'Dept C — TDS/TCS Withholding & Challan Control',
            narrative: `Deducted: ${fmtINR(deptC.filingSummary.totalTdsDeducted)} | Deposited: ${fmtINR(deptC.filingSummary.totalChallanDeposited)} | Shortfall: ${fmtINR(deptC.filingSummary.shortDeductionOrDeposit)} | Late/Interest Exposure: ${fmtINR(interestLateTotal)}`,
            traceIds: deptC.calculationTraces.map((t) => t.id),
          });
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptC.assignmentId,
            workingPaperId: deptC.workingPaper.id,
            exceptionsCount: deptC.exceptionsCreated.length,
            tracesCount: deptC.calculationTraces.length,
            headlineSummary: `Deducted ${fmtINR(deptC.filingSummary.totalTdsDeducted)} · Deposited ${fmtINR(deptC.filingSummary.totalChallanDeposited)}`,
          });
        } else if (dept === 'D_TAX_AUDIT') {
          deptD = await runDepartmentDTaxAuditAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptD.workingPaper.id);
          deptD.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptD.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          consolidatedSections.push({
            heading: `Dept D — Tax Audit (${deptD.recommendedAuditForm})`,
            narrative: `Turnover: ${fmtINR(deptD.sec44AbAssessment.turnover)} | Limit: ${fmtINR(deptD.sec44AbAssessment.applicableLimitRupees)} (${deptD.sec44AbAssessment.verdictLabel}) | Potential Disallowances: ${fmtINR(deptD.totalPotentialDisallowance)}`,
            traceIds: deptD.calculationTraces.map((t) => t.id),
          });
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptD.assignmentId,
            workingPaperId: deptD.workingPaper.id,
            exceptionsCount: deptD.exceptionsCreated.length,
            tracesCount: deptD.calculationTraces.length,
            headlineSummary: `${deptD.sec44AbAssessment.verdictLabel} · Potential Disallowances ${fmtINR(deptD.totalPotentialDisallowance)}`,
          });
        } else if (dept === 'A_INCOME_TAX') {
          deptA = await runDepartmentAIncomeTaxAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptA.workingPaper.id);
          deptA.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptA.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          consolidatedSections.push({
            heading: `Dept A — Income Tax & Regime (${deptA.recommendedRegime})`,
            narrative: `GTI: ${fmtINR(deptA.headSummary.grossTotalIncome)} | Recommended: ${deptA.recommendedRegime} Regime (${deptA.recommendedItr}) | Old Tax: ${fmtINR(deptA.regimeComparison.oldTaxTotal)} vs New Tax: ${fmtINR(deptA.regimeComparison.newTaxTotal)}`,
            traceIds: deptA.calculationTraces.map((t) => t.id),
          });
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptA.assignmentId,
            workingPaperId: deptA.workingPaper.id,
            exceptionsCount: deptA.exceptionsCreated.length,
            tracesCount: deptA.calculationTraces.length,
            headlineSummary: `Recommended ${deptA.recommendedRegime} (${deptA.recommendedItr}) · Tax ${fmtINR(deptA.regimeComparison.activeRegimeTax)}`,
          });
        } else if (dept === 'E_STATUTORY_AUDIT') {
          deptE = await runDepartmentEStatutoryAuditAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptE.workingPaper.id);
          deptE.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptE.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          consolidatedSections.push({
            heading: 'Dept E — Statutory Audit & CARO 2020',
            narrative: `SA 320 Materiality: ${fmtINR(deptE.materiality.overallMateriality)} | ICAI Progress: ${deptE.engagementProgress.completionPct}% (${deptE.engagementProgress.documentedAreas}/23 areas)`,
            traceIds: deptE.calculationTraces.map((t) => t.id),
          });
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptE.assignmentId,
            workingPaperId: deptE.workingPaper.id,
            exceptionsCount: deptE.exceptionsCreated.length,
            tracesCount: deptE.calculationTraces.length,
            headlineSummary: `SA 320 Materiality ${fmtINR(deptE.materiality.overallMateriality)} · ${deptE.engagementProgress.completionPct}% documented`,
          });
        } else if (dept === 'F_INTERNAL_AUDIT') {
          deptF = await runDepartmentFInternalAuditAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptF.workingPaper.id);
          deptF.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptF.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptF.assignmentId,
            workingPaperId: deptF.workingPaper.id,
            exceptionsCount: deptF.exceptionsCreated.length,
            tracesCount: deptF.calculationTraces.length,
            headlineSummary: `IFC Effectiveness ${deptF.ifcEffectivenessScorePct}% (${deptF.overallControlRating})`,
          });
        } else if (dept === 'I_FINANCIAL_ANALYSIS') {
          deptI = await runDepartmentIFinancialAnalysisAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptI.workingPaper.id);
          deptI.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptI.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptI.assignmentId,
            workingPaperId: deptI.workingPaper.id,
            exceptionsCount: deptI.exceptionsCreated.length,
            tracesCount: deptI.calculationTraces.length,
            headlineSummary: `Current Ratio ${deptI.ratios.currentRatio} · Benford anomalies: ${deptI.benfordAnalysis.anomalousDigits.length}`,
          });
        } else if (dept === 'J_LEGAL_RESEARCH') {
          deptJ = await runDepartmentJRegulatoryIntelAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            query: instruction,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptJ.workingPaper.id);
          deptJ.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptJ.assignmentId,
            workingPaperId: deptJ.workingPaper.id,
            exceptionsCount: 0,
            tracesCount: deptJ.calculationTraces.length,
            headlineSummary: `${deptJ.matchedProvisionMaps.length} mappings & ${deptJ.regulatoryRulesCorpus.length} rules (${deptJ.governingAct})`,
          });
        } else if (dept === 'K_TAX_NOTICE') {
          deptK = await runDepartmentKTaxNoticeAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
            generateDraftReply: true,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptK.workingPaper.id);
          deptK.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptK.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptK.assignmentId,
            workingPaperId: deptK.workingPaper.id,
            exceptionsCount: deptK.exceptionsCreated.length,
            tracesCount: deptK.calculationTraces.length,
            headlineSummary: `${deptK.noticesEvaluated.length} notice(s) evaluated · Demand Exposure ${fmtINR(deptK.totalDemandExposure)}`,
          });
        } else if (dept === 'L_CORPORATE') {
          deptL = await runDepartmentLCorporateAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptL.workingPaper.id);
          deptL.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          deptL.calculationTraces.forEach((t) => allTraceIds.push(t.id));
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptL.assignmentId,
            workingPaperId: deptL.workingPaper.id,
            exceptionsCount: deptL.exceptionsCreated.length,
            tracesCount: deptL.calculationTraces.length,
            headlineSummary: `Company Tax Payable ${fmtINR(deptL.taxAndMatEvaluation.finalTaxPayable)} · Pending ROC Forms: ${deptL.pendingMandatoryForms.length}`,
          });
        } else if (dept === 'M_ERP_SYNC') {
          deptM = await runDepartmentMErpSyncAgent({
            state,
            store,
            clientCode: normCode,
            fy,
            actorId: actor.id,
            actorName,
            actorRole: actor.role,
          });
          completedDeptCodes.push(dept);
          allWpIds.push(deptM.workingPaper.id);
          deptM.exceptionsCreated.forEach((e) => allExIds.push(e.id));
          allTraceIds.push(deptM.calculationTrace.id);
          dispatchedDepartments.push({
            department: dept,
            status: 'Completed',
            assignmentId: deptM.assignmentId,
            workingPaperId: deptM.workingPaper.id,
            exceptionsCount: deptM.exceptionsCreated.length,
            tracesCount: 1,
            headlineSummary: `ERP Sync Integrity ${deptM.syncIntegrityPct}% · ${deptM.vouchersChecked} vouchers checked`,
          });
        }
      } catch (err: any) {
        dispatchedDepartments.push({
          department: dept,
          status: 'Failed',
          exceptionsCount: 0,
          tracesCount: 0,
          headlineSummary: err?.message || 'Specialist execution error',
        });
      }
    }

    // ---- Cross-Suite Consistency & Contradiction Analysis ----
    const crossSuiteConflicts: string[] = [];
    if (deptB && deptG && deptG.financialSnapshot.grossSalesRevenue > 0 && deptB.turnoverRecon.gstr1Taxable > 0) {
      const diff = Math.abs(deptB.turnoverRecon.gstr1Taxable - deptG.financialSnapshot.grossSalesRevenue);
      if (diff > 1000) {
        crossSuiteConflicts.push(
          `Turnover Conflict (Dept B GST vs Dept G Books): GSTR-1 taxable value (${fmtINR(deptB.turnoverRecon.gstr1Taxable)}) differs from Accounting Gross Sales (${fmtINR(deptG.financialSnapshot.grossSalesRevenue)}) by ${fmtINR(diff)}.`
        );
      }
    }
    if (deptB && deptD && deptB.turnoverRecon.gstr3bTaxable > 0 && deptD.sec44AbAssessment.turnover > 0) {
      const diff = Math.abs(deptB.turnoverRecon.gstr3bTaxable - deptD.sec44AbAssessment.turnover);
      if (diff > 1000) {
        crossSuiteConflicts.push(
          `Sec 44AB vs GSTR-3B Turnover Mismatch (Dept D vs Dept B): ${fmtINR(deptD.sec44AbAssessment.turnover)} vs ${fmtINR(deptB.turnoverRecon.gstr3bTaxable)} (Variance ${fmtINR(diff)}).`
        );
      }
    }
    if (deptC && deptD && deptC.filingSummary.shortDeductionOrDeposit > 0) {
      crossSuiteConflicts.push(
        `TDS Deposit Shortfall Impact on Sec 40(a)(ia) (Dept C vs Dept D): TDS deposit variance of ${fmtINR(deptC.filingSummary.shortDeductionOrDeposit)} triggers Tax Audit Clause 21(b) / 34 disallowance review.`
      );
    }
    if (deptA && deptG && Math.abs(deptA.headSummary.pgbp - deptG.financialSnapshot.netProfitLoss) > 50000 && deptA.headSummary.pgbp > 0 && deptG.financialSnapshot.netProfitLoss > 0) {
      crossSuiteConflicts.push(
        `PGBP vs Net Profit Variance (Dept A vs Dept G): ITR Business Profit (${fmtINR(deptA.headSummary.pgbp)}) differs from Books Net Profit (${fmtINR(deptG.financialSnapshot.netProfitLoss)}) — verify Schedule BP adjustments & Sec 43B/32 reconciliation.`
      );
    }

    // ---- Missing Repository Documents Summary ----
    const missingSummary = buildMissingDocsSummary(
      client,
      Array.isArray(state.centralDocuments) ? state.centralDocuments : [],
      fy
    );
    const missingInformation = (missingSummary.items || [])
      .filter((item) => item.mandatory && item.status === 'Missing')
      .map(
        (item) =>
          `Missing mandatory "${item.label}" [${item.subfolderName}] for ${normCode} (FY ${fy})`
      );

    const uniqueWpIds = Array.from(new Set(allWpIds));
    const uniqueExIds = Array.from(new Set(allExIds));
    const uniqueTraceIds = Array.from(new Set(allTraceIds));

    // Create unified Master Consolidated Working Paper
    const masterWpId = uid('wp-master');
    const consolidatedReportMarkdown = [
      `# CA360 Master AI Workforce Engagement Brief`,
      `- **Client**: ${clientName} (\`${normCode}\`)`,
      `- **Period**: FY ${fy} (${governingInfo.yearLabel}) · **Governing Act**: ${governingInfo.actTitle}`,
      `- **Instruction**: ${instruction}`,
      `- **Departments Dispatched (${completedDeptCodes.length})**: ${completedDeptCodes.join(', ') || 'None'}`,
      skippedDepartments.length > 0
        ? `- **Skipped (RBAC ACL)**: ${skippedDepartments.map((s) => `${s.department} (${s.reason})`).join('; ')}`
        : `- **RBAC ACL Status**: All routed departments authorized.`,
      ``,
      `## Cross-Suite Consistency & Conflict Findings (${crossSuiteConflicts.length})`,
      ...(crossSuiteConflicts.length > 0
        ? crossSuiteConflicts.map((c) => `- **CONFLICT**: ${c}`)
        : ['- No cross-suite turnover, TDS/40(a), or profit contradictions detected across dispatched departments.']),
      ``,
      `## Missing Statutory Evidence (${missingInformation.length})`,
      ...(missingInformation.length > 0
        ? missingInformation.map((m) => `- ${m}`)
        : ['- Core statutory document categories present in Central Repository.']),
      ``,
      `## Departmental Work Summaries`,
      ...dispatchedDepartments.map(
        (d) =>
          `- **${d.department}** [${d.status}]: ${d.headlineSummary} (Exceptions: ${d.exceptionsCount}, Provenance Traces: ${d.tracesCount})`
      ),
    ].join('\n');

    const masterWp: AiWorkingPaper = {
      id: masterWpId,
      assignmentId: masterAssignmentId,
      clientCode: normCode,
      fy,
      department: 'O_QUALITY_CONTROL',
      linkedAuditArea: 'Master Multi-Agent Consolidated Review',
      title: `Master AI Workforce Consolidated Engagement Pack — ${clientName} (FY ${fy})`,
      governingAct: governingInfo.governingAct,
      version: 1,
      proceduresPerformed: [
        `Interpreted engagement instruction & routed across ${candidateDepartments.length} candidate department(s).`,
        `Executed ${completedDeptCodes.length} authorized specialist agent(s) deterministically with provenance.`,
        `Evaluated cross-suite consistency across GST, Accounting, TDS/TCS, Tax Audit & Income Tax.`,
      ],
      findingsSummary: `Generated ${uniqueExIds.length} exception(s), ${uniqueTraceIds.length} calculation trace(s), and ${crossSuiteConflicts.length} cross-suite conflict note(s).`,
      conclusion:
        uniqueExIds.length > 0 || crossSuiteConflicts.length > 0
          ? 'Review highlighted exceptions and cross-suite conflicts before Stage 3/4 sign-off.'
          : 'All dispatched specialist checks completed cleanly; ready for Quality Control and Professional Review.',
      sections: [
        ...consolidatedSections,
        {
          heading: 'Cross-Suite Conflicts & Missing Records',
          narrative: [...crossSuiteConflicts, ...missingInformation].join('\n') || 'None',
          traceIds: uniqueTraceIds.slice(0, 10),
        },
      ],
      evidenceDocIds: [],
      calculationTraceIds: uniqueTraceIds,
      exceptionIds: uniqueExIds,
      approvalStage: 'AI_PREPARATION',
      preparedBy: `CA360 Master AI Agent (${actorName})`,
      createdAt: now,
      updatedAt: now,
    };
    store.saveWorkingPaper(masterWp);
    uniqueWpIds.unshift(masterWpId);

    const assignment: AiAssignment = {
      id: masterAssignmentId,
      clientCode: normCode,
      clientName,
      fy,
      ay,
      governingItAct: governingInfo.governingAct,
      instruction,
      autonomyLevel: access.maxAutonomyLevel,
      departmentsDispatched: completedDeptCodes,
      status: 'Quality Check',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actor.id,
      requestedByUserName: actorName,
      consolidatedReportMarkdown,
      conflictSummary: crossSuiteConflicts,
      missingInformation,
      workingPaperIds: uniqueWpIds,
      exceptionIds: uniqueExIds,
      calculationTraceIds: uniqueTraceIds,
      createdAt: now,
      updatedAt: now,
    };
    store.saveAssignment(assignment);

    let approvalGate: AiApprovalGate = {
      id: uid('gate'),
      assignmentId: masterAssignmentId,
      clientCode: normCode,
      fy,
      currentStage: 'AI_PREPARATION',
      stage1CompletedAt: now,
      stage1Actor: actorName,
      stage2Blockers: [],
    };
    store.saveApprovalGate(approvalGate);

    let qcReport;
    if (runQualityControl && isUserAuthorizedForAiDepartment(actor, 'O_QUALITY_CONTROL')) {
      qcReport = runDepartmentOQualityControlAgent({
        state,
        store,
        assignmentId: masterAssignmentId,
        actorId: actor.id,
        actorName,
        actorRole: actor.role,
      });
      approvalGate = qcReport.approvalGate;
    }

    const latestAssignment = store.getAssignmentById(masterAssignmentId) || assignment;
    store.appendAuditLog({
      userId: actor.id,
      userName: actorName,
      userRole: actor.role || 'Staff',
      clientCode: normCode,
      fy,
      department: 'MASTER',
      action: 'MASTER_ORCHESTRATE_WORKFORCE',
      outcome: 'Completed',
      summary: `Master AI Orchestrator ran [${completedDeptCodes.join(', ')}] (skipped: ${skippedDepartments.length}) for ${normCode} FY ${fy}.`,
    });

    return {
      assignment: latestAssignment,
      approvalGate,
      dispatchedDepartments,
      skippedDepartments,
      crossSuiteConflicts,
      missingInformation,
      qcReport,
      totalExceptionsCount: uniqueExIds.length,
      totalCalculationTracesCount: uniqueTraceIds.length,
      totalWorkingPapersCount: uniqueWpIds.length,
      consolidatedReportMarkdown,
    };
  } finally {
    store.releaseEngagementLock(lockCode, fy);
  }
}
