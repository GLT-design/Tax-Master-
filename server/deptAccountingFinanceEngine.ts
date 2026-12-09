import crypto from 'crypto';
import type {
  AiAgentTaskRun,
  AiAssignment,
  AiAuditException,
  AiWorkingPaper,
  BenfordDigitStat,
  CalculationTrace,
  DeptGAccountingReport,
  DeptIFinancialAnalysisReport,
  DeptIMonthlyAnomaly,
  DeptMErpSyncReport,
} from '../src/types/aiWorkforce';
import type { AccountingVoucher, AppState, ClientMaster } from '../src/types';
import { computeFinancialStatements } from '../src/utils/accountingEngine';
import {
  buildExtendedTrialBalanceViews,
  computeAccountingRatiosAndFundsFlow,
  computeCrossSuiteStatutoryRecon,
  generateDeterministicLedgerMappingSuggestions,
  run18CheckLedgerScrutiny,
} from '../src/utils/accountingWorkbenchEngine';
import { buildUniversalConnectorCatalog } from '../src/utils/erpConnectorsEngine';
import { parseErpFileUnified } from '../src/utils/erpUnifiedUploader';
import { computeAyFromFy } from '../src/utils/documentRepositoryEngine';
import { determineGoverningTaxAct } from '../src/utils/statutoryTaxEngine';
import { analyzeAccountingStatementsWithAi } from './aiService';
import { sanitizeJsonValueForAi, wrapUntrustedAiInput } from './aiDlpGuard';
import type { AiWorkforceStore } from './aiWorkforceStore';

const BENFORD_EXPECTED_PCT: Record<number, number> = {
  1: 30.1,
  2: 17.6,
  3: 12.5,
  4: 9.7,
  5: 7.9,
  6: 6.7,
  7: 5.8,
  8: 5.1,
  9: 4.6,
};

function resolveEntityFrameworkLabel(client?: ClientMaster): string {
  const c = `${client?.constitution || ''} ${client?.category || ''}`.toLowerCase();
  if (c.includes('public')) return 'Public Limited Company';
  if (c.includes('pvt') || c.includes('private') || c.includes('company')) return 'Private Limited Company';
  if (c.includes('llp')) return 'LLP';
  if (c.includes('partner')) return 'Partnership Firm';
  if (c.includes('trust') || c.includes('society') || c.includes('aop')) return 'Trust / Society';
  if (c.includes('proprietor') || c.includes('individual')) return 'Sole Proprietorship';
  return 'Other Entities';
}

function resolveClientDataset(state: AppState, clientCode: string, fy: string) {
  const normalizedCode = String(clientCode || '').trim().toUpperCase() || 'GENERAL';
  const isGeneral = normalizedCode === 'GENERAL';
  const client = (state.clients || []).find(
    (c) => String(c.code || '').trim().toUpperCase() === normalizedCode
  );
  const groups = (state.accountGroups || []).filter(
    (g) => isGeneral || String(g.code || '').trim().toUpperCase() === normalizedCode
  );
  const ledgers = (state.ledgerAccounts || []).filter(
    (l) => isGeneral || String(l.code || '').trim().toUpperCase() === normalizedCode
  );
  const costCentres = (state.costCentres || []).filter(
    (c) => isGeneral || String(c.code || '').trim().toUpperCase() === normalizedCode
  );
  const vouchers = (state.accountingVouchers || []).filter(
    (v) =>
      (!fy || v.fy === fy) &&
      (isGeneral || String(v.code || '').trim().toUpperCase() === normalizedCode)
  );
  const msmeEntries = (state.msmeEntries || []).filter(
    (m) => isGeneral || String(m.code || '').trim().toUpperCase() === normalizedCode
  );
  const financials = computeFinancialStatements({
    ledgers,
    groups,
    vouchers,
    fy,
    clientCode: isGeneral ? undefined : normalizedCode,
  });

  return {
    normalizedCode,
    isGeneral,
    client,
    groups,
    ledgers,
    costCentres,
    vouchers,
    msmeEntries,
    financials,
  };
}

function makeShortId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
}

/**
 * Department G: Accounting & 18-Check Scrutiny AI Agent
 */
export async function runDepartmentGAccountingAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
}): Promise<DeptGAccountingReport> {
  const { state, store, fy, actorId, actorName } = params;
  const ds = resolveClientDataset(state, params.clientCode, fy);
  const { normalizedCode, client, groups, ledgers, vouchers, msmeEntries, financials } = ds;

  if (!store.acquireEngagementLock(normalizedCode, fy)) {
    throw new Error(
      `Concurrent Accounting examination already active for ${normalizedCode} (FY ${fy}). Please retry shortly.`
    );
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-g');
  const reportId = makeShortId('rpt-g');

  try {
    const scrutiny = run18CheckLedgerScrutiny({
      ledgers,
      groups,
      vouchers,
      msmeEntries,
      financials,
      clientCode: normalizedCode,
      fy,
    });

    const existingRules = (state.accountingWorkbench?.mappingRules || []).filter(
      (r) => !ds.isGeneral && r.targetLedgerId ? ledgers.some((l) => l.id === r.targetLedgerId) : true
    );
    const mappingSuggestions = generateDeterministicLedgerMappingSuggestions({
      ledgers,
      groups,
      existingRules,
    });

    const statutoryRecon = computeCrossSuiteStatutoryRecon(
      state,
      financials,
      ds.isGeneral ? '' : normalizedCode,
      fy
    );

    const unbalancedVouchers = vouchers.filter(
      (v) => v.status !== 'Cancelled' && Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)) > 0.01
    );

    const exceptionsCreated: AiAuditException[] = [];

    if (!financials.trialBalanced) {
      exceptionsCreated.push({
        id: makeShortId('ex-g'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'G_ACCOUNTING',
        title: 'Trial Balance Out of Balance (Dr ≠ Cr)',
        description: `Closing Debit ₹${financials.totalClosingDr.toLocaleString('en-IN')} differs from Closing Credit ₹${financials.totalClosingCr.toLocaleString('en-IN')}.`,
        riskLevel: 'Critical',
        statutoryProvision: 'Schedule III / Double-Entry Equilibrium',
        exposureAmount: Math.abs(financials.totalClosingDr - financials.totalClosingCr),
        recommendedAction: 'Resolve unbalanced vouchers or opening balance differences before Schedule III finalization.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (unbalancedVouchers.length > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-g'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'G_ACCOUNTING',
        title: `${unbalancedVouchers.length} Unbalanced Voucher(s) in Books`,
        description: `Voucher(s) ${unbalancedVouchers.slice(0, 5).map((v) => v.voucherNo).join(', ')} fail Dr=Cr validation.`,
        riskLevel: 'High',
        statutoryProvision: 'ICAI Audit Trail & Double-Entry Integrity',
        exposureAmount: unbalancedVouchers.reduce((s, v) => s + Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)), 0),
        recommendedAction: 'Correct line entries on flagged vouchers and re-post approved journal.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    scrutiny.forEach((f) => {
      exceptionsCreated.push({
        id: makeShortId('ex-g-scr'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'G_ACCOUNTING',
        title: f.checkTitle,
        description: `${f.ledgerName}: ${f.description}`,
        riskLevel: f.severity === 'High' ? 'High' : f.severity === 'Medium' ? 'Medium' : 'Low',
        statutoryProvision: f.statutoryRef,
        exposureAmount: Number(f.amount || 0),
        recommendedAction: `Verify ledger "${f.ledgerName}"${f.voucherRef ? ` (${f.voucherRef})` : ''} and pass reclassification/statutory adjustment if required.`,
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    });

    if (Math.abs(statutoryRecon.gstVariance) > 1000 && (statutoryRecon.gstBooksSales > 0 || statutoryRecon.gstPortalSales > 0)) {
      exceptionsCreated.push({
        id: makeShortId('ex-g-gst'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'G_ACCOUNTING',
        title: 'Books Turnover vs GST Returns Variance',
        description: `Books sales ₹${statutoryRecon.gstBooksSales.toLocaleString('en-IN')} vs GST portal ₹${statutoryRecon.gstPortalSales.toLocaleString('en-IN')} (variance ₹${statutoryRecon.gstVariance.toLocaleString('en-IN')}).`,
        riskLevel: 'High',
        statutoryProvision: 'GSTR-1 / GSTR-3B / GSTR-9C Reconciliation',
        exposureAmount: Math.abs(statutoryRecon.gstVariance),
        recommendedAction: 'Prepare GSTR-9C Table 5 turnover reconciliation working paper.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (statutoryRecon.msme43bhAtRisk > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-g-msme'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'G_ACCOUNTING',
        title: 'Sec 43B(h) Micro/Small Supplier Overdue Payables',
        description: `MSME supplier dues of ₹${statutoryRecon.msme43bhAtRisk.toLocaleString('en-IN')} exceeded statutory 15/45-day payment window.`,
        riskLevel: 'High',
        statutoryProvision: 'Income-tax Act Sec 43B(h) & MSMED Act Sec 15',
        exposureAmount: statutoryRecon.msme43bhAtRisk,
        recommendedAction: 'Disclose in Form 3CD Clause 22 / 26 and add back unpaid year-end dues in tax computation.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    const tracePnlId = makeShortId('tr-g-pnl');
    const traceTbId = makeShortId('tr-g-tb');
    const traceMsmeId = makeShortId('tr-g-msme');

    const tracePnl: CalculationTrace = {
      id: tracePnlId,
      assignmentId,
      clientCode: normalizedCode,
      fy,
      governingAct: 'ICAI_SA',
      metricKey: 'NET_PROFIT_LOSS',
      metricLabel: 'Net Profit / (Loss) Before Tax (INR)',
      deterministicEngineRef: 'computeFinancialStatements (accountingEngine.ts)',
      statutoryProvision: `${resolveEntityFrameworkLabel(client)} Financial Presentation & AS-1`,
      formulaDescription: 'Net Profit/(Loss) = (Gross Sales + Other Income + Closing Stock) − (Opening Stock + Purchases + Direct/Indirect Expenses)',
      sourceDocIds: vouchers.slice(0, 50).map((v) => v.id),
      inputs: {
        grossSalesRevenue: financials.grossSalesRevenue,
        otherIncome: financials.otherOperatingAndNonOpIncome,
        openingStock: financials.openingStock,
        purchasesAndDirectCosts: financials.purchasesAndDirectCosts,
        closingStock: financials.closingStock,
        costOfGoodsSold: financials.costOfGoodsSold,
        indirectOperatingExpense: financials.indirectOperatingExpense,
      },
      steps: [
        {
          stepNumber: 1,
          label: 'Total Operating & Other Revenue',
          operation: 'Sum Credit closing balances of Revenue & Other Income ledgers',
          inputValues: { sales: financials.grossSalesRevenue, other: financials.otherOperatingAndNonOpIncome },
          outputValue: Math.round(financials.totalIncome),
          statutoryRef: 'AS-9 Revenue Recognition',
        },
        {
          stepNumber: 2,
          label: 'Cost of Goods Sold & Gross Profit',
          operation: 'Opening Stock + Purchases + Direct Exp − Closing Stock',
          inputValues: { purchases: financials.purchasesAndDirectCosts, closingStock: financials.closingStock },
          outputValue: Math.round(financials.grossProfitLoss),
        },
        {
          stepNumber: 3,
          label: 'Net Profit / (Loss)',
          operation: 'Total Income − Total Expense',
          inputValues: { totalIncome: financials.totalIncome, totalExpense: financials.totalExpense },
          outputValue: Math.round(financials.netProfitLoss),
          statutoryRef: 'Schedule III Statement of P&L',
        },
      ],
      finalValue: Math.round(financials.netProfitLoss),
      ruleVersion: 'v2026.1',
      validatedByQualityControl: false,
      computedAt: nowIso,
    };

    const traceTb: CalculationTrace = {
      id: traceTbId,
      assignmentId,
      clientCode: normalizedCode,
      fy,
      governingAct: 'ICAI_SA',
      metricKey: 'TRIAL_BALANCE_EQUILIBRIUM',
      metricLabel: 'Trial Balance Closing Equilibrium Check',
      deterministicEngineRef: 'computeFinancialStatements',
      statutoryProvision: 'Double-Entry Accounting Verification',
      formulaDescription: 'Difference = |Total Closing Debit − Total Closing Credit| <= ₹0.01',
      sourceDocIds: ledgers.slice(0, 50).map((l) => l.id),
      inputs: {
        ledgerCount: ledgers.length,
        voucherCount: vouchers.length,
        totalClosingDr: financials.totalClosingDr,
        totalClosingCr: financials.totalClosingCr,
      },
      steps: [
        {
          stepNumber: 1,
          label: 'Opening Balances Check',
          operation: 'Aggregate opening Dr vs Cr across active ledgers',
          inputValues: { openDr: financials.totalOpeningDr, openCr: financials.totalOpeningCr },
          outputValue: Math.round(financials.totalOpeningDr - financials.totalOpeningCr),
        },
        {
          stepNumber: 2,
          label: 'Closing Trial Balance Variance',
          operation: 'Total Closing Dr − Total Closing Cr',
          inputValues: { closeDr: financials.totalClosingDr, closeCr: financials.totalClosingCr },
          outputValue: financials.trialBalanced ? 'BALANCED (0)' : `DIFF ₹${Math.abs(financials.totalClosingDr - financials.totalClosingCr).toFixed(2)}`,
        },
      ],
      finalValue: financials.trialBalanced ? 'Balanced' : 'Imbalanced',
      ruleVersion: 'v2026.1',
      validatedByQualityControl: false,
      computedAt: nowIso,
    };

    const traceMsme: CalculationTrace = {
      id: traceMsmeId,
      assignmentId,
      clientCode: normalizedCode,
      fy,
      governingAct: 'ACT_1961',
      metricKey: 'MSME_43BH_AT_RISK',
      metricLabel: 'Sec 43B(h) Micro/Small Supplier Disallowance Exposure',
      deterministicEngineRef: 'computeCrossSuiteStatutoryRecon',
      statutoryProvision: 'Income-tax Act Sec 43B(h)',
      formulaDescription: 'Sum unpaid or late-settled (>15/45 days) Micro & Small Enterprise supplier invoices',
      sourceDocIds: msmeEntries.map((m) => m.id),
      inputs: {
        msmeRecordCount: msmeEntries.length,
      },
      steps: [
        {
          stepNumber: 1,
          label: 'Filter Overdue/Unpaid MSME Payables',
          operation: 'Identify MSME records lacking timely settlement by statutory dueDate',
          inputValues: { totalRecords: msmeEntries.length },
          outputValue: Math.round(statutoryRecon.msme43bhAtRisk),
          statutoryRef: 'Sec 43B(h) / Form 3CD Cl. 22',
        },
      ],
      finalValue: Math.round(statutoryRecon.msme43bhAtRisk),
      ruleVersion: 'v2026.1',
      validatedByQualityControl: false,
      computedAt: nowIso,
    };

    const calculationTraces = [tracePnl, traceTb, traceMsme];
    const entityFramework = resolveEntityFrameworkLabel(client);
    const highCount = scrutiny.filter((s) => s.severity === 'High').length;
    const mediumCount = scrutiny.filter((s) => s.severity === 'Medium').length;
    const lowCount = scrutiny.filter((s) => s.severity === 'Low').length;

    const actResolution = determineGoverningTaxAct({ fy, yearMode: 'fy' });
    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-g'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'G_ACCOUNTING',
      linkedAuditArea: 'Financial Statements & Scrutiny',
      title: `Dept G Accounting & 18-Check Scrutiny Workpaper — ${client?.name || normalizedCode} (FY ${fy})`,
      governingAct: 'ICAI_SA',
      version: 1,
      proceduresPerformed: [
        `Recomputed Trial Balance, Trading & P&L, Balance Sheet and AS-3 Cash Flow across ${ledgers.length} ledger(s) and ${vouchers.length} voucher(s).`,
        `Executed full 18-Check Ledger Scrutiny covering negative cash, suspense balances, Sec 40A(3) cash > ₹10,000, TDS omission, and duplicates.`,
        `Cross-reconciled Books turnover/ITC/TDS and MSME Sec 43B(h) ageing under ${entityFramework} framework.`,
      ],
      findingsSummary: `Net P&L: ₹${Math.round(financials.netProfitLoss).toLocaleString('en-IN')} | TB Balanced: ${financials.trialBalanced ? 'Yes' : 'No'} | 18-Check Scrutiny Findings: ${scrutiny.length} (High: ${highCount}, Med: ${mediumCount}, Low: ${lowCount}) | GST Variance: ₹${Math.round(statutoryRecon.gstVariance).toLocaleString('en-IN')}.`,
      conclusion:
        !financials.trialBalanced || unbalancedVouchers.length > 0
          ? 'HOLD FINALIZATION: Resolve Trial Balance / unbalanced voucher discrepancies prior to Schedule III approval.'
          : highCount > 0 || statutoryRecon.msme43bhAtRisk > 0
          ? 'REVIEW REQUIRED: High-severity scrutiny alerts or Sec 43B(h) MSME disclosures require Partner verification & adjustment entries.'
          : 'CLEAN BOOKS: Trial Balance & Balance Sheet balance cleanly with zero high-risk scrutiny flags.',
      sections: [
        {
          heading: 'Trial Balance & Financial Position Summary',
          narrative: `Framework: ${entityFramework}. Closing Dr ₹${financials.totalClosingDr.toLocaleString('en-IN')} vs Closing Cr ₹${financials.totalClosingCr.toLocaleString('en-IN')}.`,
          tableHeaders: ['Metric', 'Amount / Status'],
          tableRows: [
            ['Total Income', Math.round(financials.totalIncome)],
            ['Total Expense', Math.round(financials.totalExpense)],
            ['Net Profit / (Loss)', Math.round(financials.netProfitLoss)],
            ['Total Assets', Math.round(financials.totalAssets)],
            ['Total Liabilities & Equity', Math.round(financials.totalLiabilitiesAndEquity)],
            ['MSME 43B(h) At Risk', Math.round(statutoryRecon.msme43bhAtRisk)],
          ],
          traceIds: [tracePnlId, traceTbId, traceMsmeId],
        },
        {
          heading: '18-Check Automated Scrutiny Alerts',
          narrative: `${scrutiny.length} finding(s) raised across ledger & voucher audit rules.`,
          tableHeaders: ['Check', 'Severity', 'Ledger', 'Amount', 'Statutory Ref'],
          tableRows: scrutiny.slice(0, 40).map((f) => [
            f.checkTitle,
            f.severity,
            f.ledgerName,
            Math.round(f.amount),
            f.statutoryRef,
          ]),
        },
      ],
      evidenceDocIds: vouchers.slice(0, 50).map((v) => v.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept G (Accounting AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: actResolution.governingAct,
      instruction: `Department G Accounting Examination & 18-Check Ledger Scrutiny (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['G_ACCOUNTING'],
      status: !financials.trialBalanced ? 'Blocked' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.filter((e) => e.riskLevel === 'Critical' || e.riskLevel === 'High').map((e) => e.title),
      missingInformation: financials.unmappedVoucherLines?.length ? [`${financials.unmappedVoucherLines.length} unmapped voucher line(s)`] : [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-g'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'G_ACCOUNTING',
      status: !financials.trialBalanced ? 'Conflict' : 'Completed',
      inputSummary: `${ledgers.length} ledgers, ${vouchers.length} vouchers, ${msmeEntries.length} MSME entries`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.99,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 120,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    store.saveAssignment(assignment);
    store.saveAgentRun(taskRun);
    calculationTraces.forEach((t) => store.saveCalculationTrace(t));
    store.saveWorkingPaper(workingPaper);
    store.saveExceptions(exceptionsCreated);
    store.appendAuditLog({
      userId: actorId,
      userName: actorName,
      userRole: params.actorRole || 'Operator',
      clientCode: normalizedCode,
      fy,
      department: 'G_ACCOUNTING',
      action: 'RUN_ACCOUNTING_SCRUTINY',
      outcome: 'Completed',
      summary: workingPaper.findingsSummary,
    });

    return {
      reportId,
      assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      entityFramework,
      fy,
      financialSnapshot: {
        trialBalanced: financials.trialBalanced,
        balanceSheetBalanced: financials.balanceSheetBalanced,
        totalOpeningDr: financials.totalOpeningDr,
        totalOpeningCr: financials.totalOpeningCr,
        totalClosingDr: financials.totalClosingDr,
        totalClosingCr: financials.totalClosingCr,
        grossSalesRevenue: financials.grossSalesRevenue,
        totalIncome: financials.totalIncome,
        totalExpense: financials.totalExpense,
        grossProfitLoss: financials.grossProfitLoss,
        netProfitLoss: financials.netProfitLoss,
        totalAssets: financials.totalAssets,
        totalLiabilitiesAndEquity: financials.totalLiabilitiesAndEquity,
        suspenseLedgersCount: financials.suspenseLedgersCount || 0,
        unmappedVoucherLinesCount: financials.unmappedVoucherLines?.length || 0,
        unbalancedVouchersCount: unbalancedVouchers.length,
      },
      statutoryRecon,
      scrutinySummary: {
        totalFindings: scrutiny.length,
        highCount,
        mediumCount,
        lowCount,
        findings: scrutiny.slice(0, 100).map((f) => ({
          id: f.id,
          checkCode: f.checkCode,
          checkTitle: f.checkTitle,
          severity: f.severity,
          ledgerName: f.ledgerName,
          voucherRef: f.voucherRef,
          amount: f.amount,
          description: f.description,
          statutoryRef: f.statutoryRef,
        })),
      },
      mappingSuggestionsCount: mappingSuggestions.length,
      sampleMappingSuggestions: mappingSuggestions.slice(0, 25).map((m) => ({
        sourceLedgerName: m.sourceLedgerName,
        scheduleIIIHead: m.scheduleIIIHead,
        gstTag: m.gstTag,
        tdsSectionTag: m.tdsSectionTag,
        itAllowabilityTag: m.itAllowabilityTag,
      })),
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(normalizedCode, fy);
  }
}

/**
 * Department M: Tally / Zoho / SAP ERP Sync & Data Integrity Agent
 */
export async function runDepartmentMErpSyncAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  erpFilePayload?: {
    fileName: string;
    preferredKind?: 'auto' | 'xml' | 'tally' | 'zoho' | 'sap_b1' | 'sap_s4hana' | 'tb';
    textContent?: string;
    base64Data?: string;
  };
}): Promise<DeptMErpSyncReport> {
  const { state, store, fy, actorId, actorName, erpFilePayload } = params;
  const ds = resolveClientDataset(state, params.clientCode, fy);
  const { normalizedCode, isGeneral, client, vouchers: stateVouchers, ledgers: stateLedgers, groups: stateGroups } = ds;

  if (!store.acquireEngagementLock(normalizedCode, fy)) {
    throw new Error(
      `Concurrent ERP Sync examination already active for ${normalizedCode} (FY ${fy}). Please retry shortly.`
    );
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-m');
  const reportId = makeShortId('rpt-m');

  try {
    let uploadedPayloadExamined: DeptMErpSyncReport['uploadedPayloadExamined'];
    let effectiveVouchers: AccountingVoucher[] = stateVouchers;
    let effectiveLedgers = stateLedgers;
    let effectiveGroups = stateGroups;

    const exceptionsCreated: AiAuditException[] = [];

    if (erpFilePayload && (erpFilePayload.textContent || erpFilePayload.base64Data)) {
      const buf = erpFilePayload.base64Data
        ? Buffer.from(
            erpFilePayload.base64Data.includes(',')
              ? erpFilePayload.base64Data.split(',')[1]
              : erpFilePayload.base64Data,
            'base64'
          )
        : Buffer.from(erpFilePayload.textContent || '', 'utf-8');

      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
      const parsed = await parseErpFileUnified({
        file: {
          name: erpFilePayload.fileName || 'erp_export.xml',
          size: buf.byteLength,
          arrayBuffer: async () => ab,
        },
        preferredKind: erpFilePayload.preferredKind || 'auto',
        clientCodeHint: normalizedCode,
        fyHint: fy,
      });

      uploadedPayloadExamined = {
        fileName: parsed.fileName,
        sourceSoftware: parsed.sourceSoftware,
        connectorFamily: parsed.connectorFamily,
        companyName: parsed.companyName,
        fyDetected: parsed.fyDetected,
        ledgersCount: parsed.ledgers.length,
        vouchersCount: parsed.vouchers.length,
        detailSummary: parsed.detailSummary,
        warnings: parsed.warnings,
      };

      if (parsed.vouchers.length > 0) {
        effectiveVouchers = [...parsed.vouchers, ...stateVouchers];
      }
      if (parsed.ledgers.length > 0) {
        effectiveLedgers = [...parsed.ledgers, ...stateLedgers];
      }
      if (parsed.groups.length > 0) {
        effectiveGroups = [...parsed.groups, ...stateGroups];
      }

      if (parsed.fyDetected && parsed.fyDetected !== fy) {
        exceptionsCreated.push({
          id: makeShortId('ex-m-fy'),
          assignmentId,
          clientCode: normalizedCode,
          fy,
          department: 'M_ERP_SYNC',
          title: `ERP Payload FY Mismatch (${parsed.fyDetected} vs ${fy})`,
          description: `Uploaded ${parsed.sourceSoftware} payload "${parsed.fileName}" belongs to FY ${parsed.fyDetected}, whereas active workspace period is FY ${fy}.`,
          riskLevel: 'High',
          statutoryProvision: 'Accounting Period Cutoff & ERP Import Hygiene',
          exposureAmount: 0,
          recommendedAction: 'Switch workspace Financial Year or confirm period cutoff before committing import.',
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      }
    }

    const financialsForErp = computeFinancialStatements({
      ledgers: effectiveLedgers,
      groups: effectiveGroups,
      vouchers: effectiveVouchers,
      fy,
      clientCode: isGeneral ? undefined : normalizedCode,
    });

    const unbalancedVouchers = effectiveVouchers.filter(
      (v) => v.status !== 'Cancelled' && Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)) > 0.01
    );
    const fyStartYear = Number(fy.slice(0, 4));
    const outOfFyVouchers =
      fyStartYear > 2000
        ? effectiveVouchers.filter((v) => {
            if (v.status === 'Cancelled' || !v.voucherDate) return false;
            return v.voucherDate < `${fyStartYear}-04-01` || v.voucherDate > `${fyStartYear + 1}-03-31`;
          })
        : [];

    const importBatches = (state.accountingImports || []).filter(
      (b) => isGeneral || String(b.code || '').trim().toUpperCase() === normalizedCode
    );
    const stagedImports = (state.accountingWorkbench?.stagedImports || []).filter(
      (s) => isGeneral || String(s.clientCode || '').trim().toUpperCase() === normalizedCode
    );
    const hashCounts = new Map<string, number>();
    stagedImports.forEach((s) => {
      if (s.fileHashSha256) hashCounts.set(s.fileHashSha256, (hashCounts.get(s.fileHashSha256) || 0) + 1);
    });
    const duplicateBatchCount = Array.from(hashCounts.values()).filter((c) => c > 1).reduce((s, c) => s + (c - 1), 0);
    const unmappedVoucherLinesCount = financialsForErp.unmappedVoucherLines?.length || 0;

    if (unbalancedVouchers.length > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-m-unbal'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'M_ERP_SYNC',
        title: `ERP Voucher Imbalance (${unbalancedVouchers.length} voucher(s))`,
        description: `Imported/synced vouchers contain Dr≠Cr imbalance (${unbalancedVouchers.slice(0, 3).map((v) => v.voucherNo).join(', ')}).`,
        riskLevel: 'Critical',
        statutoryProvision: 'ERP Sync Double-Entry Guard',
        exposureAmount: unbalancedVouchers.reduce((s, v) => s + Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)), 0),
        recommendedAction: 'Reject unbalanced ERP payload lines and re-export complete voucher allocations.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (unmappedVoucherLinesCount > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-m-map'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'M_ERP_SYNC',
        title: `${unmappedVoucherLinesCount} Unmapped ERP Ledger Line(s)`,
        description: `ERP voucher lines reference ledger names missing from the client's Chart of Accounts.`,
        riskLevel: 'Medium',
        statutoryProvision: 'Chart of Accounts Synchronization',
        exposureAmount: 0,
        recommendedAction: 'Run Ledger Auto-Synthesize or map source ledgers in Workbench Tab 3.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (outOfFyVouchers.length > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-m-date'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'M_ERP_SYNC',
        title: `${outOfFyVouchers.length} Out-of-FY ERP Voucher(s)`,
        description: `ERP vouchers dated outside FY ${fy} (${outOfFyVouchers.slice(0, 3).map((v) => v.voucherDate).join(', ')}).`,
        riskLevel: 'High',
        statutoryProvision: 'Financial Year Period Cutoff',
        exposureAmount: outOfFyVouchers.reduce((s, v) => s + (v.totalDebit || 0), 0),
        recommendedAction: 'Exclude prior/subsequent period vouchers from FY books.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    const totalChecked = Math.max(1, effectiveVouchers.length);
    const defectiveVouchers = new Set([
      ...unbalancedVouchers.map((v) => v.id),
      ...outOfFyVouchers.map((v) => v.id),
    ]).size;
    const linePenalty = unmappedVoucherLinesCount > 0 ? Math.min(20, unmappedVoucherLinesCount * 2) : 0;
    const rawIntegrity = Math.max(
      0,
      Math.min(100, Math.round(((totalChecked - defectiveVouchers) / totalChecked) * 10000) / 100 - linePenalty)
    );
    const syncIntegrityPct = effectiveVouchers.length === 0 && unmappedVoucherLinesCount === 0 ? 100 : rawIntegrity;

    const connectorsEvaluated = buildUniversalConnectorCatalog(state).map((c) => ({
      connectorType: c.connectorType,
      displayName: c.displayName,
      category: c.category,
      status: c.status,
      organizationName: c.organizationName,
      endpointOrTenant: c.endpointOrTenant,
      lastSyncedAt: c.lastSyncedAt,
    }));

    const traceId = makeShortId('tr-m');
    const calculationTrace: CalculationTrace = {
      id: traceId,
      assignmentId,
      clientCode: normalizedCode,
      fy,
      governingAct: 'ICAI_SA',
      metricKey: 'ERP_SYNC_INTEGRITY_PCT',
      metricLabel: 'ERP Connector & Voucher Sync Integrity (%)',
      deterministicEngineRef: 'parseErpFileUnified + computeFinancialStatements',
      statutoryProvision: 'MCA Audit Trail & ERP Books Reconciliation',
      formulaDescription: 'Integrity % = ((Total Vouchers − Defective Vouchers) / Total Vouchers × 100) − Unmapped Ledger Penalty',
      sourceDocIds: effectiveVouchers.slice(0, 50).map((v) => v.id),
      inputs: {
        vouchersChecked: effectiveVouchers.length,
        unbalancedVouchersCount: unbalancedVouchers.length,
        outOfFyVouchersCount: outOfFyVouchers.length,
        unmappedVoucherLinesCount,
        duplicateBatchCount,
      },
      steps: [
        {
          stepNumber: 1,
          label: 'ERP Voucher Validation Pool',
          operation: 'Count active vouchers across state + examined ERP payload',
          inputValues: { stateVouchers: stateVouchers.length },
          outputValue: effectiveVouchers.length,
        },
        {
          stepNumber: 2,
          label: 'Defect & Cutoff Exclusion',
          operation: 'Identify unbalanced Dr≠Cr or out-of-FY vouchers',
          inputValues: { unbalanced: unbalancedVouchers.length, outOfFy: outOfFyVouchers.length },
          outputValue: defectiveVouchers,
        },
        {
          stepNumber: 3,
          label: 'Sync Integrity Score',
          operation: 'Compute clean voucher ratio less unmapped ledger penalty',
          inputValues: { linePenalty },
          outputValue: `${syncIntegrityPct}%`,
        },
      ],
      finalValue: `${syncIntegrityPct}%`,
      ruleVersion: 'v2026.1',
      validatedByQualityControl: false,
      computedAt: nowIso,
    };

    const actResolution = determineGoverningTaxAct({ fy, yearMode: 'fy' });
    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-m'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'M_ERP_SYNC',
      linkedAuditArea: 'ERP & Connector Integrity',
      title: `Dept M Tally/Zoho/SAP Sync Integrity Workpaper — ${client?.name || normalizedCode} (FY ${fy})`,
      governingAct: 'ICAI_SA',
      version: 1,
      proceduresPerformed: [
        `Audited ${connectorsEvaluated.length} configured ERP & cloud connectors (TallyPrime, Zoho Books, SAP B1, SAP S/4HANA, OneDrive/SharePoint).`,
        uploadedPayloadExamined
          ? `Validated ${uploadedPayloadExamined.sourceSoftware} payload "${uploadedPayloadExamined.fileName}" (${uploadedPayloadExamined.detailSummary}) with XXE protection.`
          : `Inspected ${effectiveVouchers.length} persisted ERP voucher(s) & ${importBatches.length} import batch(es).`,
        `Checked voucher Dr=Cr balance, FY date cutoffs, duplicate batch hashes, and Chart-of-Accounts mapping completeness.`,
      ],
      findingsSummary: `ERP Sync Integrity: ${syncIntegrityPct}% | Vouchers Checked: ${effectiveVouchers.length} | Unbalanced: ${unbalancedVouchers.length} | Unmapped Lines: ${unmappedVoucherLinesCount} | Out-of-FY: ${outOfFyVouchers.length}.`,
      conclusion:
        unbalancedVouchers.length > 0
          ? 'HOLD SYNC: Correct unbalanced ERP vouchers before committing to general ledger.'
          : unmappedVoucherLinesCount > 0 || outOfFyVouchers.length > 0
          ? 'REVIEW RECOMMENDED: Resolve unmapped COA ledgers or out-of-FY vouchers prior to finalization.'
          : 'VERIFIED CLEAN: ERP vouchers and connector pipelines pass double-entry & cutoff integrity checks.',
      sections: [
        {
          heading: 'ERP Sync Verification Summary',
          narrative: uploadedPayloadExamined
            ? `Examined payload: ${uploadedPayloadExamined.sourceSoftware} (${uploadedPayloadExamined.companyName || 'Entity unspecified'}).`
            : 'Evaluated synced client ERP ledger & voucher store.',
          tableHeaders: ['Metric', 'Count / Value'],
          tableRows: [
            ['Sync Integrity Score', `${syncIntegrityPct}%`],
            ['Vouchers Audited', effectiveVouchers.length],
            ['Import Batches', importBatches.length],
            ['Unbalanced Vouchers', unbalancedVouchers.length],
            ['Unmapped Voucher Lines', unmappedVoucherLinesCount],
            ['Out-of-FY Vouchers', outOfFyVouchers.length],
            ['Duplicate Staged Batches', duplicateBatchCount],
          ],
          traceIds: [traceId],
        },
      ],
      evidenceDocIds: effectiveVouchers.slice(0, 50).map((v) => v.id),
      calculationTraceIds: [traceId],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept M (ERP Sync AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: actResolution.governingAct,
      instruction: `Department M ERP Sync & Connector Verification (${effectiveVouchers.length} vouchers)`,
      autonomyLevel: 2,
      departmentsDispatched: ['M_ERP_SYNC'],
      status: unbalancedVouchers.length > 0 ? 'Blocked' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.filter((e) => e.riskLevel === 'Critical' || e.riskLevel === 'High').map((e) => e.title),
      missingInformation: [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: [traceId],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-m'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'M_ERP_SYNC',
      status: unbalancedVouchers.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: uploadedPayloadExamined
        ? `${uploadedPayloadExamined.sourceSoftware}: ${uploadedPayloadExamined.fileName}`
        : `${effectiveVouchers.length} ERP vouchers inspected`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.98,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: [traceId],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 120,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    store.saveAssignment(assignment);
    store.saveAgentRun(taskRun);
    store.saveCalculationTrace(calculationTrace);
    store.saveWorkingPaper(workingPaper);
    store.saveExceptions(exceptionsCreated);
    store.appendAuditLog({
      userId: actorId,
      userName: actorName,
      userRole: params.actorRole || 'Operator',
      clientCode: normalizedCode,
      fy,
      department: 'M_ERP_SYNC',
      action: 'EXAMINE_ERP_SYNC',
      outcome: 'Completed',
      summary: workingPaper.findingsSummary,
    });

    return {
      reportId,
      assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      syncIntegrityPct,
      connectorsEvaluated,
      importBatchesCount: importBatches.length,
      stagedImportsCount: stagedImports.length,
      duplicateBatchCount,
      vouchersChecked: effectiveVouchers.length,
      unbalancedVouchersCount: unbalancedVouchers.length,
      unmappedVoucherLinesCount,
      outOfFyVouchersCount: outOfFyVouchers.length,
      uploadedPayloadExamined,
      exceptionsCreated,
      calculationTrace,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(normalizedCode, fy);
  }
}

/**
 * Department I: Financial Analysis & Predictive Audit AI Agent (SA 520 + Benford's Law)
 */
export async function runDepartmentIFinancialAnalysisAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  allowAiNarrative?: boolean;
}): Promise<DeptIFinancialAnalysisReport> {
  const { state, store, fy, actorId, actorName } = params;
  const ds = resolveClientDataset(state, params.clientCode, fy);
  const { normalizedCode, client, vouchers, costCentres, financials } = ds;

  if (!store.acquireEngagementLock(normalizedCode, fy)) {
    throw new Error(
      `Concurrent Financial Analysis job already active for ${normalizedCode} (FY ${fy}). Please retry shortly.`
    );
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-i');
  const reportId = makeShortId('rpt-i');

  try {
    const baseRatios = computeAccountingRatiosAndFundsFlow(financials);
    const extendedTb = buildExtendedTrialBalanceViews(financials, vouchers, costCentres);

    const salesTurnover = Math.max(0, financials.grossSalesRevenue || financials.totalIncome);
    const debtorDaysProxy =
      salesTurnover > 0 ? Math.round((baseRatios.debtors / salesTurnover) * 365) : 0;
    const purchasesBase = Math.max(0, financials.purchasesAndDirectCosts || financials.totalExpense);
    const creditorDaysProxy =
      purchasesBase > 0 ? Math.round((baseRatios.creditors / purchasesBase) * 365) : 0;

    const ratios = {
      currentAssets: Math.round(baseRatios.currentAssets),
      currentLiabilities: Math.round(baseRatios.currentLiabilities),
      fixedAssets: Math.round(baseRatios.fixedAssets),
      borrowings: Math.round(baseRatios.borrowings),
      effectiveEquity: Math.round(baseRatios.effectiveEquity),
      debtors: Math.round(baseRatios.debtors),
      creditors: Math.round(baseRatios.creditors),
      workingCapital: Math.round(baseRatios.workingCapital),
      currentRatio: baseRatios.currentRatio,
      debtEquityRatio: baseRatios.debtEquityRatio,
      netProfitMarginPct: baseRatios.netProfitMarginPct,
      returnOnEquityPct: baseRatios.returnOnEquityPct,
      debtorDaysProxy,
      creditorDaysProxy,
    };

    // Benford's Law First-Digit Frequency on Non-Zero Voucher Amounts
    const digitCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
    let sampleSize = 0;
    vouchers
      .filter((v) => v.status !== 'Cancelled' && v.voucherType !== 'Opening Balance')
      .forEach((v) => {
        const amt = Math.abs(Number(v.totalDebit || 0));
        if (amt >= 1) {
          const firstChar = String(Math.floor(amt)).charAt(0);
          const d = Number(firstChar);
          if (d >= 1 && d <= 9) {
            digitCounts[d]++;
            sampleSize++;
          }
        }
      });

    let chiSquareProxy = 0;
    const anomalousDigits: number[] = [];
    const digits: BenfordDigitStat[] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => {
      const observedCount = digitCounts[digit];
      const observedPct = sampleSize > 0 ? Math.round((observedCount / sampleSize) * 10000) / 100 : 0;
      const expectedPct = BENFORD_EXPECTED_PCT[digit];
      const deviationPct = Math.round((observedPct - expectedPct) * 100) / 100;
      const expectedCount = (expectedPct / 100) * sampleSize;
      if (sampleSize > 0 && expectedCount > 0) {
        chiSquareProxy += Math.pow(observedCount - expectedCount, 2) / expectedCount;
      }
      const flagged = sampleSize >= 10 && Math.abs(deviationPct) >= 12;
      if (flagged) anomalousDigits.push(digit);
      return {
        digit,
        observedCount,
        observedPct,
        expectedPct,
        deviationPct,
        flagged,
      };
    });
    chiSquareProxy = Math.round(chiSquareProxy * 100) / 100;

    // Monthly Z-Score Spike Detection (SA 520 Analytical Procedures)
    const debits = extendedTb.monthlyMovement.map((m) => m.totalDebit);
    const meanDebit = debits.length > 0 ? debits.reduce((s, d) => s + d, 0) / debits.length : 0;
    const variance =
      debits.length > 1
        ? debits.reduce((s, d) => s + Math.pow(d - meanDebit, 2), 0) / debits.length
        : 0;
    const stdDev = Math.sqrt(variance);

    const monthlyAnomalies: DeptIMonthlyAnomaly[] = extendedTb.monthlyMovement.map((m) => {
      const zScoreDebit = stdDev > 0 ? Math.round(((m.totalDebit - meanDebit) / stdDev) * 100) / 100 : 0;
      return {
        monthLabel: m.monthLabel,
        totalDebit: Math.round(m.totalDebit),
        totalCredit: Math.round(m.totalCredit),
        voucherCount: m.voucherCount,
        zScoreDebit,
        flaggedSpike: debits.length >= 3 && zScoreDebit >= 1.8,
      };
    });

    const yoyTopVariances = [...extendedTb.comparativeYoY]
      .sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance))
      .slice(0, 12);

    const predictiveRisks: string[] = [];
    const exceptionsCreated: AiAuditException[] = [];

    if (ratios.currentLiabilities > 0 && ratios.currentRatio < 1.0) {
      const msg = `Working capital liquidity squeeze: Current Ratio is ${ratios.currentRatio} (< 1.00 threshold).`;
      predictiveRisks.push(msg);
      exceptionsCreated.push({
        id: makeShortId('ex-i-liq'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'I_FINANCIAL_ANALYSIS',
        title: 'Going Concern / Short-Term Liquidity Risk (Current Ratio < 1.0)',
        description: msg,
        riskLevel: 'High',
        statutoryProvision: 'SA 570 Going Concern & Bank Credit Monitoring',
        exposureAmount: Math.abs(ratios.workingCapital),
        recommendedAction: 'Review short-term liabilities & debtor collection cycle for SA 570 working paper.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (ratios.debtEquityRatio > 2.5) {
      const msg = `High leverage alert: Debt-Equity Ratio reached ${ratios.debtEquityRatio} (> 2.50 threshold).`;
      predictiveRisks.push(msg);
      exceptionsCreated.push({
        id: makeShortId('ex-i-lev'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'I_FINANCIAL_ANALYSIS',
        title: 'High Debt-Equity Leverage Alert (> 2.5x)',
        description: msg,
        riskLevel: 'Medium',
        statutoryProvision: 'Schedule III Ratio Disclosure (Note 40) & Sec 94B Interest Cap',
        exposureAmount: ratios.borrowings,
        recommendedAction: 'Test Sec 94B thin-capitalization interest limitation if non-resident group debt exists.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (debtorDaysProxy > 120) {
      const msg = `Elevated receivables collection period (${debtorDaysProxy} debtor days); verify doubtful debt provisioning.`;
      predictiveRisks.push(msg);
    }

    if (anomalousDigits.length > 0) {
      const msg = `Benford's Law first-digit deviation (>=12%) observed on leading digit(s): ${anomalousDigits.join(', ')} (n=${sampleSize}).`;
      predictiveRisks.push(msg);
      exceptionsCreated.push({
        id: makeShortId('ex-i-benf'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'I_FINANCIAL_ANALYSIS',
        title: `Benford's Law Voucher Digit Anomaly (Digits ${anomalousDigits.join(', ')})`,
        description: msg,
        riskLevel: 'Medium',
        statutoryProvision: 'SA 240 & SA 520 Forensic Analytical Procedures',
        exposureAmount: 0,
        recommendedAction: 'Sample vouchers starting with flagged leading digits to verify invoice authenticity & split billing.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    monthlyAnomalies
      .filter((m) => m.flaggedSpike)
      .forEach((m) => {
        const msg = `Monthly posting spike in ${m.monthLabel} (Debit ₹${m.totalDebit.toLocaleString('en-IN')}, Z-score ${m.zScoreDebit}).`;
        predictiveRisks.push(msg);
        exceptionsCreated.push({
          id: makeShortId('ex-i-spike'),
          assignmentId,
          clientCode: normalizedCode,
          fy,
          department: 'I_FINANCIAL_ANALYSIS',
          title: `Monthly Ledger Cutoff / Volume Spike (${m.monthLabel})`,
          description: msg,
          riskLevel: 'Medium',
          statutoryProvision: 'SA 520 Analytical Procedures & Year-End Cutoff',
          exposureAmount: m.totalDebit,
          recommendedAction: 'Inspect large/unusual journal vouchers in spike month for window-dressing or cutoff shifts.',
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      });

    // Optional AI Executive Narrative (never invents figures)
    let aiExecutiveNarrative: string | undefined;
    let aiUnavailableNotice: string | undefined;
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
    if (params.allowAiNarrative !== false && geminiConfigured) {
      try {
        const safePayload = sanitizeJsonValueForAi({
          clientName: client?.name || normalizedCode,
          fy,
          ratios,
          benfordSampleSize: sampleSize,
          anomalousDigits,
          predictiveRisks,
        });
        const wrapped = wrapUntrustedAiInput(
          `dept_i_summary_${normalizedCode}_${fy}.json`,
          JSON.stringify(safePayload.sanitized),
          12000
        );
        const aiRes = await analyzeAccountingStatementsWithAi({
          clientName: client?.name || normalizedCode,
          fy,
          financialSummaryJson: wrapped,
          question: 'Synthesize concise CA SA 520 analytical commentary focusing strictly on supplied ratios, Benford digits, and risks.',
        });
        aiExecutiveNarrative = aiRes.executiveNarrative;
      } catch (aiErr: any) {
        aiUnavailableNotice = `AI analytical narrative unavailable (${aiErr?.message || 'Service unavailable'}). All deterministic ratios & Benford checks remain complete.`;
      }
    } else if (params.allowAiNarrative !== false) {
      aiUnavailableNotice = 'GEMINI_API_KEY not configured on server; deterministic SA 520 ratios, Benford & Z-score analytics computed without AI prose.';
    }

    const traceCurrId = makeShortId('tr-i-cr');
    const traceMarginId = makeShortId('tr-i-npm');
    const traceDeId = makeShortId('tr-i-de');

    const calculationTraces: CalculationTrace[] = [
      {
        id: traceCurrId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct: 'ICAI_SA',
        metricKey: 'CURRENT_RATIO',
        metricLabel: 'Current Liquidity Ratio (CA / CL)',
        deterministicEngineRef: 'computeAccountingRatiosAndFundsFlow',
        statutoryProvision: 'Schedule III Division I Note 40 — Key Financial Ratios',
        formulaDescription: 'Current Ratio = Current Assets ÷ Current Liabilities',
        sourceDocIds: [],
        inputs: {
          currentAssets: ratios.currentAssets,
          currentLiabilities: ratios.currentLiabilities,
          workingCapital: ratios.workingCapital,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Total Current Assets',
            operation: 'Sum non-fixed Asset ledgers closing Dr balances',
            inputValues: {},
            outputValue: ratios.currentAssets,
          },
          {
            stepNumber: 2,
            label: 'Total Current Liabilities',
            operation: 'Sum non-borrowing Liability ledgers closing Cr balances',
            inputValues: {},
            outputValue: ratios.currentLiabilities,
          },
          {
            stepNumber: 3,
            label: 'Compute Ratio',
            operation: 'Current Assets ÷ Current Liabilities (rounded to 2 decimals)',
            inputValues: { ca: ratios.currentAssets, cl: ratios.currentLiabilities },
            outputValue: ratios.currentRatio,
          },
        ],
        finalValue: ratios.currentRatio,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: traceMarginId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct: 'ICAI_SA',
        metricKey: 'NET_PROFIT_MARGIN_PCT',
        metricLabel: 'Net Profit Margin (%)',
        deterministicEngineRef: 'computeAccountingRatiosAndFundsFlow',
        statutoryProvision: 'Schedule III Note 40 Profitability Ratio',
        formulaDescription: 'Net Profit Margin % = (Net Profit ÷ Total Income) × 100',
        sourceDocIds: [],
        inputs: {
          netProfitLoss: Math.round(financials.netProfitLoss),
          totalIncome: Math.round(financials.totalIncome),
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Ratio Percentage',
            operation: '(Net Profit / Total Income) × 100',
            inputValues: { netProfit: Math.round(financials.netProfitLoss), income: Math.round(financials.totalIncome) },
            outputValue: `${ratios.netProfitMarginPct}%`,
          },
        ],
        finalValue: `${ratios.netProfitMarginPct}%`,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: traceDeId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct: 'ICAI_SA',
        metricKey: 'DEBT_EQUITY_RATIO',
        metricLabel: 'Debt-Equity Ratio (Borrowings / Effective Equity)',
        deterministicEngineRef: 'computeAccountingRatiosAndFundsFlow',
        statutoryProvision: 'Schedule III Note 40 Leverage Ratio',
        formulaDescription: 'Debt-Equity Ratio = Total Borrowings ÷ (Capital & Reserves + Net Profit/Loss)',
        sourceDocIds: [],
        inputs: {
          borrowings: ratios.borrowings,
          effectiveEquity: ratios.effectiveEquity,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Divide Borrowings by Effective Equity',
            operation: 'Borrowings ÷ Effective Equity',
            inputValues: { borrowings: ratios.borrowings, effectiveEquity: ratios.effectiveEquity },
            outputValue: ratios.debtEquityRatio,
          },
        ],
        finalValue: ratios.debtEquityRatio,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const actResolution = determineGoverningTaxAct({ fy, yearMode: 'fy' });
    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-i'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'I_FINANCIAL_ANALYSIS',
      linkedAuditArea: 'Analytical Procedures SA 520',
      title: `Dept I Financial Analysis & Predictive Audit Workpaper — ${client?.name || normalizedCode} (FY ${fy})`,
      governingAct: 'ICAI_SA',
      version: 1,
      proceduresPerformed: [
        `Computed Schedule III liquidity, leverage, profitability, and turnover ratios from audited Trial Balance.`,
        `Executed Benford's Law first-digit anomaly testing across ${sampleSize} non-opening voucher entries.`,
        `Evaluated monthly voucher posting Z-scores across ${monthlyAnomalies.length} active period(s) for SA 520 cutoff review.`,
      ],
      findingsSummary: `Current Ratio: ${ratios.currentRatio} | Debt/Equity: ${ratios.debtEquityRatio} | Net Margin: ${ratios.netProfitMarginPct}% | Benford Sample: ${sampleSize} (Anomalous Digits: ${anomalousDigits.length ? anomalousDigits.join(', ') : 'None'}) | Predictive Risks: ${predictiveRisks.length}.`,
      conclusion:
        predictiveRisks.length > 0
          ? `ANALYTICAL FLAGS (${predictiveRisks.length}): Review highlighted liquidity/leverage/Benford/month-spike signals prior to SA 520 analytical sign-off.`
          : 'NORMAL ANALYTICAL PROFILE: Key financial ratios, Benford distribution, and monthly trends fall within normal bands.',
      sections: [
        {
          heading: 'Key Financial Ratios (Schedule III Note 40)',
          narrative: 'Deterministic computation directly from ledger closing balances.',
          tableHeaders: ['Ratio / Metric', 'Value'],
          tableRows: [
            ['Current Ratio', ratios.currentRatio],
            ['Debt-Equity Ratio', ratios.debtEquityRatio],
            ['Net Profit Margin (%)', `${ratios.netProfitMarginPct}%`],
            ['Return on Equity (%)', `${ratios.returnOnEquityPct}%`],
            ['Working Capital (INR)', ratios.workingCapital],
            ['Debtor Days (Proxy)', ratios.debtorDaysProxy],
            ['Creditor Days (Proxy)', ratios.creditorDaysProxy],
          ],
          traceIds: calculationTraces.map((t) => t.id),
        },
        {
          heading: "Benford's Law First-Digit Distribution",
          narrative: `Evaluated ${sampleSize} voucher debit totals against theoretical Benford frequencies.`,
          tableHeaders: ['Leading Digit', 'Observed Count', 'Observed %', 'Expected %', 'Deviation %', 'Flag'],
          tableRows: digits.map((d) => [
            d.digit,
            d.observedCount,
            `${d.observedPct}%`,
            `${d.expectedPct}%`,
            `${d.deviationPct}%`,
            d.flagged ? 'FLAG' : 'OK',
          ]),
        },
      ],
      evidenceDocIds: vouchers.slice(0, 50).map((v) => v.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept I (Financial Analysis AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: actResolution.governingAct,
      instruction: `Department I Financial Ratio & Predictive Audit Analysis (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['I_FINANCIAL_ANALYSIS'],
      status: 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: sampleSize === 0 ? ['Zero active vouchers available for Benford / monthly Z-score trends'] : [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-i'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'I_FINANCIAL_ANALYSIS',
      status: exceptionsCreated.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: `FY ${fy}: ${vouchers.length} vouchers, ${yoyTopVariances.length} top YoY ledger variances`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.97,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: aiExecutiveNarrative ? 1200 : 120,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    store.saveAssignment(assignment);
    store.saveAgentRun(taskRun);
    calculationTraces.forEach((t) => store.saveCalculationTrace(t));
    store.saveWorkingPaper(workingPaper);
    store.saveExceptions(exceptionsCreated);
    store.appendAuditLog({
      userId: actorId,
      userName: actorName,
      userRole: params.actorRole || 'Operator',
      clientCode: normalizedCode,
      fy,
      department: 'I_FINANCIAL_ANALYSIS',
      action: 'RUN_FINANCIAL_ANALYSIS_SA520',
      outcome: 'Completed',
      summary: workingPaper.findingsSummary,
      redactionApplied: Boolean(aiExecutiveNarrative),
    });

    return {
      reportId,
      assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ratios,
      benfordAnalysis: {
        sampleSize,
        chiSquareProxy,
        anomalousDigits,
        digits,
      },
      monthlyAnomalies,
      yoyTopVariances,
      predictiveRisks,
      aiExecutiveNarrative,
      aiUnavailableNotice,
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(normalizedCode, fy);
  }
}
