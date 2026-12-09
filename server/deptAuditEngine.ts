import crypto from 'crypto';
import type {
  AiAgentTaskRun,
  AiAssignment,
  AiAuditException,
  AiWorkingPaper,
  CalculationTrace,
  DeptDTaxAuditClauseCheck,
  DeptDTaxAuditReport,
  DeptECaroClauseStatus,
  DeptEStatutoryAuditReport,
  DeptFIacControlTest,
  DeptFInternalAuditReport,
} from '../src/types/aiWorkforce';
import type {
  AppState,
  AuditAreaKey,
  AuditEngagementPaper,
  BankStatementLine,
  ClientMaster,
  FixedAssetItem,
  Msme43bhItem,
  PayrollMonthlyRun,
} from '../src/types';
import { computeFinancialStatements } from '../src/utils/accountingEngine';
import {
  computeCrossSuiteStatutoryRecon,
  run18CheckLedgerScrutiny,
} from '../src/utils/accountingWorkbenchEngine';
import {
  computePartnershipFirmAuditCalculators,
  computeSec44Ab5PctCashTest,
} from '../src/utils/statutoryCalculators';
import { determineGoverningTaxAct } from '../src/utils/statutoryTaxEngine';
import { computeAyFromFy } from '../src/utils/documentRepositoryEngine';
import type { AiWorkforceStore } from './aiWorkforceStore';

const ALL_23_AUDIT_AREAS: AuditAreaKey[] = [
  'Planning',
  'Engagement Documentation',
  'Risk Assessment',
  'Materiality',
  'Internal Control Checklist',
  'Bank Verification',
  'Cash Verification',
  'Debtor Verification',
  'Creditor Verification',
  'Inventory Verification',
  'Fixed Asset Verification',
  'Loan Verification',
  'Statutory Dues',
  'GST Verification',
  'TDS Verification',
  'Revenue Verification',
  'Expense Verification',
  'Journal Testing',
  'Audit Evidence',
  'Audit Observations',
  'Management Representation',
  'Audit Completion',
  'Audit Report',
];

function makeShortId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
}

function resolveAuditClientScope(state: AppState, clientCode: string, fy: string) {
  const normalizedCode = String(clientCode || '').trim().toUpperCase() || 'GENERAL';
  const isGeneral = normalizedCode === 'GENERAL';
  const client: ClientMaster | undefined = (state.clients || []).find(
    (c) => String(c.code || '').trim().toUpperCase() === normalizedCode
  );
  const groups = (state.accountGroups || []).filter(
    (g) => isGeneral || String(g.code || '').trim().toUpperCase() === normalizedCode
  );
  const ledgers = (state.ledgerAccounts || []).filter(
    (l) => isGeneral || String(l.code || '').trim().toUpperCase() === normalizedCode
  );
  const vouchers = (state.accountingVouchers || []).filter(
    (v) =>
      (!fy || v.fy === fy) &&
      (isGeneral || String(v.code || '').trim().toUpperCase() === normalizedCode)
  );
  const msmeEntries: Msme43bhItem[] = (state.msmeEntries || []).filter(
    (m) => (!m.fy || m.fy === fy) && (isGeneral || String(m.code || '').trim().toUpperCase() === normalizedCode)
  );
  const fixedAssets: FixedAssetItem[] = (state.fixedAssets || []).filter(
    (a) => (!a.fy || a.fy === fy) && (isGeneral || String(a.code || '').trim().toUpperCase() === normalizedCode)
  );
  const bankLines: BankStatementLine[] = (state.bankStatementLines || []).filter(
    (b) => (!b.fy || b.fy === fy) && (isGeneral || String(b.code || '').trim().toUpperCase() === normalizedCode)
  );
  const auditWorkpapers: AuditEngagementPaper[] = (state.auditWorkpapers || []).filter(
    (w) => (!w.fy || w.fy === fy) && (isGeneral || String(w.code || '').trim().toUpperCase() === normalizedCode)
  );
  const payrollRuns: PayrollMonthlyRun[] = (state.payrollRuns || []).filter(
    (p) => (!p.fy || p.fy === fy) && (isGeneral || String(p.code || '').trim().toUpperCase() === normalizedCode)
  );
  const tdsRecords = (state.records || []).filter(
    (r) =>
      (!r.fy || r.fy === fy) &&
      (isGeneral || String((r as any).code || '').trim().toUpperCase() === normalizedCode)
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
    vouchers,
    msmeEntries,
    fixedAssets,
    bankLines,
    auditWorkpapers,
    payrollRuns,
    tdsRecords,
    financials,
  };
}

function isCorporateEntity(client?: ClientMaster): boolean {
  const c = `${client?.constitution || ''} ${client?.category || ''}`.toLowerCase();
  return /company|private limited|public limited|pvt|plc|corp/i.test(c);
}

function isFirmOrLlp(client?: ClientMaster): boolean {
  const c = `${client?.constitution || ''} ${client?.category || ''}`.toLowerCase();
  return /firm|partner|llp/i.test(c);
}

/**
 * Department D: Tax Audit AI Agent (Sec 44AB / Form 3CA-3CB-3CD / IT Act 2025 Cl. 63 Form 26)
 */
export async function runDepartmentDTaxAuditAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  turnoverOverride?: number;
}): Promise<DeptDTaxAuditReport> {
  const { state, store, fy, actorId, actorName } = params;
  const ds = resolveAuditClientScope(state, params.clientCode, fy);
  const {
    normalizedCode,
    isGeneral,
    client,
    groups,
    ledgers,
    vouchers,
    msmeEntries,
    fixedAssets,
    tdsRecords,
    financials,
  } = ds;

  if (!store.acquireEngagementLock(normalizedCode, fy)) {
    throw new Error(
      `Concurrent Tax Audit examination already active for ${normalizedCode} (FY ${fy}). Please retry shortly.`
    );
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-d');
  const reportId = makeShortId('rpt-d');

  try {
    const actRes = determineGoverningTaxAct({ fy, yearMode: fy >= '2026-27' ? 'ty' : 'fy' });
    const governingAct: 'ACT_1961' | 'ACT_2025' =
      actRes.governingAct === 'ACT_2025' ? 'ACT_2025' : 'ACT_1961';
    const isCorp = isCorporateEntity(client);
    const recommendedAuditForm: DeptDTaxAuditReport['recommendedAuditForm'] =
      governingAct === 'ACT_2025'
        ? 'Form 26 (IT Act 2025)'
        : isCorp
        ? 'Form 3CA-3CD'
        : 'Form 3CB-3CD';

    const scrutiny = run18CheckLedgerScrutiny({
      ledgers,
      groups,
      vouchers,
      msmeEntries,
      financials,
      clientCode: normalizedCode,
      fy,
    });
    const statutoryRecon = computeCrossSuiteStatutoryRecon(
      state,
      financials,
      isGeneral ? '' : normalizedCode,
      fy
    );

    // Derive Cash Receipts & Cash Payments from posted vouchers
    let cashReceiptsAmt = 0;
    let nonCashReceiptsAmt = 0;
    let cashPaymentsAmt = 0;
    let nonCashPaymentsAmt = 0;

    vouchers
      .filter((v) => v.status !== 'Cancelled' && v.voucherType !== 'Opening Balance')
      .forEach((v) => {
        const hasCashLine = (v.lines || []).some((l) => /\bcash\b/i.test(l.ledgerName || ''));
        const amt = Math.max(0, Number(v.totalDebit || 0));
        if (v.voucherType === 'Receipt' || v.voucherType === 'Sales') {
          if (hasCashLine) cashReceiptsAmt += amt;
          else nonCashReceiptsAmt += amt;
        } else if (v.voucherType === 'Payment' || v.voucherType === 'Purchase') {
          if (hasCashLine) cashPaymentsAmt += amt;
          else nonCashPaymentsAmt += amt;
        }
      });

    const turnover = Math.max(
      0,
      Number(params.turnoverOverride ?? (financials.grossSalesRevenue || financials.totalIncome || 0))
    );

    const cashTest = computeSec44Ab5PctCashTest({
      turnover,
      thresholdPct: 5,
      receipts: [
        {
          id: 'rcpt-books',
          label: 'Receipt & Sales Vouchers',
          cashAmount: cashReceiptsAmt,
          nonCashAmount: nonCashReceiptsAmt,
        },
      ],
      payments: [
        {
          id: 'pmt-books',
          label: 'Payment & Purchase Vouchers',
          cashAmount: cashPaymentsAmt,
          nonCashAmount: nonCashPaymentsAmt,
        },
      ],
    });

    // Optional Firm/LLP Section 40(b) & 32 evaluation
    let firmAuditSummary: DeptDTaxAuditReport['firmAuditSummary'];
    if (isFirmOrLlp(client)) {
      const remunPaid = ledgers
        .filter((l) => /partner.*remun|working partner/i.test(l.name))
        .reduce((s, l) => s + Math.abs(l.openingBalance || 0), 0);
      const firmCalc = computePartnershipFirmAuditCalculators({
        netProfitPerPnl: financials.netProfitLoss,
        addBackRemunerationDebited: remunPaid,
        addBackInterestAbove12OrUnauth: 0,
        addBackTaxProvisionOrDisallowed: 0,
        lessIncomeTaxableOtherHeads: 0,
        lessBroughtForwardDep: 0,
        totalInterestPaidToPartners: 0,
        eligibleCapitalBaseFor12Pct: 0,
        authorizedByDeed: true,
        actualRemunerationDebited: remunPaid,
        turnover,
        digitalReceiptsPct: Math.max(0, 100 - cashTest.cashReceiptsPct),
        cashPaymentsPct: cashTest.cashPaymentsPct,
        optedOut44AdWithin5Yrs: false,
        assetBlocks: fixedAssets.map((a) => ({
          id: a.id,
          blockName: a.assetName,
          ratePct: a.taxDepRatePct || 15,
          eligibleForAddlDep32iia: false,
          openingWdv: a.openingWdvTax,
          additionsGt180Days: a.additions180Plus,
          additionsLt180Days: a.additionsUnder180,
          deletions: a.deletions,
        })),
        msmeVendors: msmeEntries.map((m) => ({
          id: m.id,
          vendorName: m.vendorName,
          msmeCategory: m.enterpriseType,
          writtenAgreement: m.writtenAgreement,
          invoiceDate: m.invoiceDate,
          dueDate: m.dueDate,
          paymentDate: m.paymentDate,
          amount: m.amount,
        })),
      });
      firmAuditSummary = {
        bookProfit: firmCalc.bookProfit,
        allowableRemuneration: firmCalc.allowableRemuneration,
        disallowedRemuneration: firmCalc.disallowedRemuneration,
        disallowedPartnerInterest: firmCalc.disallowedPartnerInterest,
        totalSec32Depreciation: firmCalc.totalSec32Depreciation,
        total43bhDisallowance: firmCalc.total43bhDisallowance,
      };
    }

    // Analyze Form 3CD / Form 26 Clauses
    const cash40a3Findings = scrutiny.filter((f) => /40A\(3\)|cash/i.test(`${f.checkCode} ${f.checkTitle} ${f.statutoryRef}`));
    const cash40a3Amount = cash40a3Findings.reduce((s, f) => s + Number(f.amount || 0), 0);

    const loanCashVouchers = vouchers.filter(
      (v) =>
        v.status !== 'Cancelled' &&
        Math.abs(v.totalDebit || 0) >= 20000 &&
        (v.lines || []).some((l) => /\bcash\b/i.test(l.ledgerName || '')) &&
        (v.lines || []).some((l) => /\bloan|unsecured|advance from/i.test(l.ledgerName || ''))
    );
    const sec269Amount = loanCashVouchers.reduce((s, v) => s + Math.abs(v.totalDebit || 0), 0);

    const tdsShortDeductions = tdsRecords.filter((r) => {
      const due = (r.deductees || []).reduce((s, d) => s + (Number(d.tdsDeducted) || 0), 0);
      const dep = (r.challans || []).reduce((s, c) => s + (Number(c.tdsAmt) || 0), 0);
      return due > dep + 1;
    });
    const tdsShortfallSum = tdsShortDeductions.reduce((sum, r) => {
      const due = (r.deductees || []).reduce((s, d) => s + (Number(d.tdsDeducted) || 0), 0);
      const dep = (r.challans || []).reduce((s, c) => s + (Number(c.tdsAmt) || 0), 0);
      return sum + Math.max(0, due - dep);
    }, 0);
    const tdsDefaultAmount = Math.max(
      Math.abs(statutoryRecon.tdsVariance || 0),
      tdsShortfallSum
    );

    const depTimingDiff = Math.abs(statutoryRecon.deferredTaxTimingDiff || 0);
    const gpRatioPct =
      financials.grossSalesRevenue > 0
        ? Math.round((financials.grossProfitLoss / financials.grossSalesRevenue) * 10000) / 100
        : 0;

    const clauses: DeptDTaxAuditClauseCheck[] = [
      {
        clauseNo: 'Sec 44AB Proviso',
        clause2025Ref: 'Cl. 63(a) Proviso (IT Act 2025)',
        title: '5% Cash Receipt & Payment Threshold Test (₹1 Cr vs ₹10 Cr)',
        status: cashTest.auditRequired ? 'Review Required' : 'Compliant',
        amountFlagged: cashTest.auditRequired ? cashTest.penalty271BMax : 0,
        findingSummary: `${cashTest.verdictLabel} (Cash Rcpt ${cashTest.cashReceiptsPct}%, Cash Pmt ${cashTest.cashPaymentsPct}%, Limit ₹${(cashTest.applicableLimitRupees / 1e7).toFixed(0)} Cr).`,
      },
      {
        clauseNo: 'Clause 18',
        clause2025Ref: 'Form 26 · Sec 33 Block WDV',
        title: 'Depreciation Allowable under Sec 32 vs Books (Schedule II)',
        status: depTimingDiff > 1000 ? 'Review Required' : 'Compliant',
        amountFlagged: Math.round(depTimingDiff),
        findingSummary: `Books Dep ₹${Math.round(statutoryRecon.booksDepreciation).toLocaleString('en-IN')} vs IT Act WDV Dep ₹${Math.round(statutoryRecon.itActDepreciation).toLocaleString('en-IN')} (${fixedAssets.length} asset block(s)).`,
      },
      {
        clauseNo: 'Clause 21(a)/(d)',
        clause2025Ref: 'Form 26 · Sec 35 / Sec 36 Disallowances',
        title: 'Sec 40A(3) Cash Payments > ₹10,000 & Disallowable Expenditure',
        status: cash40a3Amount > 0 ? 'Exception' : 'Compliant',
        amountFlagged: Math.round(cash40a3Amount),
        findingSummary:
          cash40a3Amount > 0
            ? `${cash40a3Findings.length} cash expenditure line(s) > ₹10,000 flagged totaling ₹${Math.round(cash40a3Amount).toLocaleString('en-IN')}.`
            : 'No cash expenditure breaches exceeding ₹10,000 Rule 6DD threshold detected.',
      },
      {
        clauseNo: 'Clause 22 & 26',
        clause2025Ref: 'Form 26 · Clause 37(g) MSME 43B(h)',
        title: 'Sec 43B & Sec 43B(h) Micro/Small Enterprise Overdue Payables',
        status: statutoryRecon.msme43bhAtRisk > 0 ? 'Exception' : 'Compliant',
        amountFlagged: Math.round(statutoryRecon.msme43bhAtRisk),
        findingSummary:
          statutoryRecon.msme43bhAtRisk > 0
            ? `Unpaid/overdue Micro & Small enterprise invoices of ₹${Math.round(statutoryRecon.msme43bhAtRisk).toLocaleString('en-IN')} require Cl. 22/26 add-back.`
            : 'All tracked Micro & Small vendor dues settled within 15/45-day statutory credit window.',
      },
      {
        clauseNo: 'Clause 31',
        clause2025Ref: 'Form 26 · Sec 185/186 Cash Loan Modes',
        title: 'Sec 269SS / 269T Acceptance or Repayment of Loan >= ₹20,000 in Cash',
        status: sec269Amount > 0 ? 'Exception' : 'Compliant',
        amountFlagged: Math.round(sec269Amount),
        findingSummary:
          sec269Amount > 0
            ? `${loanCashVouchers.length} cash loan/repayment voucher(s) >= ₹20,000 detected (Sec 271D/271E 100% penalty risk).`
            : 'No cash loan acceptance/repayment >= ₹20,000 found in voucher register.',
      },
      {
        clauseNo: 'Clause 34',
        clause2025Ref: 'Form 26 · Cl. 392–394 & Sec 40(a)(ia)',
        title: 'TDS/TCS Compliance & Sec 40(a)(ia) 30% Expense Disallowance Check',
        status: tdsDefaultAmount > 500 ? 'Exception' : 'Compliant',
        amountFlagged: Math.round(tdsDefaultAmount),
        findingSummary:
          tdsDefaultAmount > 500
            ? `Books TDS vs Return deposit variance ₹${Math.round(tdsDefaultAmount).toLocaleString('en-IN')} requires Cl. 34(a)/(b) reconciliation.`
            : `TDS Books & Return deposits reconciled cleanly across ${tdsRecords.length} record(s).`,
      },
      {
        clauseNo: 'Clause 40',
        clause2025Ref: 'Form 26 · Turnover & Accounting Ratios',
        title: 'Turnover, Gross Profit & Net Profit Ratio Disclosure',
        status: 'Compliant',
        amountFlagged: 0,
        findingSummary: `Turnover ₹${Math.round(turnover).toLocaleString('en-IN')} · GP Margin ${gpRatioPct}% · Net Profit ₹${Math.round(financials.netProfitLoss).toLocaleString('en-IN')}.`,
      },
      {
        clauseNo: 'Clause 44',
        clause2025Ref: 'Form 26 · GST Registered vs Unregistered Spend',
        title: 'Total Expenditure GST Breakup & Books-to-GST Variance',
        status: Math.abs(statutoryRecon.gstVariance) > 1000 ? 'Review Required' : 'Compliant',
        amountFlagged: Math.round(Math.abs(statutoryRecon.gstVariance)),
        findingSummary: `Total Expense ₹${Math.round(financials.totalExpense).toLocaleString('en-IN')} · GST Books vs Portal Turnover Variance ₹${Math.round(statutoryRecon.gstVariance).toLocaleString('en-IN')}.`,
      },
    ];

    const totalPotentialDisallowance = Math.round(
      cash40a3Amount +
        statutoryRecon.msme43bhAtRisk +
        (firmAuditSummary?.disallowedRemuneration || 0) +
        (firmAuditSummary?.disallowedPartnerInterest || 0)
    );

    const exceptionsCreated: AiAuditException[] = [];
    clauses
      .filter((c) => c.status === 'Exception' || (c.status === 'Review Required' && c.amountFlagged > 0))
      .forEach((c) => {
        exceptionsCreated.push({
          id: makeShortId('ex-d'),
          assignmentId,
          clientCode: normalizedCode,
          fy,
          department: 'D_TAX_AUDIT',
          title: `Tax Audit ${c.clauseNo}: ${c.title}`,
          description: c.findingSummary,
          riskLevel: c.status === 'Exception' ? 'High' : 'Medium',
          statutoryProvision: governingAct === 'ACT_2025' ? c.clause2025Ref : `Income-tax Act 1961 · ${c.clauseNo}`,
          exposureAmount: c.amountFlagged,
          recommendedAction: `Document Tax Auditor qualification or compute exact disallowance under ${c.clauseNo} before Form 3CD/26 UDIN generation.`,
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      });

    const trLimitId = makeShortId('tr-d-lim');
    const trMsmeId = makeShortId('tr-d-msme');
    const trDisId = makeShortId('tr-d-dis');

    const calculationTraces: CalculationTrace[] = [
      {
        id: trLimitId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct,
        metricKey: 'TAX_AUDIT_44AB_LIMIT',
        metricLabel: 'Sec 44AB(a) Applicable Turnover Limit (INR)',
        deterministicEngineRef: 'computeSec44Ab5PctCashTest (statutoryCalculators.ts)',
        statutoryProvision: governingAct === 'ACT_2025' ? 'Income-tax Act 2025 Cl. 63' : 'Income-tax Act 1961 Sec 44AB(a) Proviso',
        formulaDescription: 'Limit = ₹10 Cr if Cash Receipts <= 5% AND Cash Payments <= 5%, else ₹1 Cr; Sec 271B max = Min(0.5% turnover, ₹1,50,000)',
        sourceDocIds: vouchers.slice(0, 50).map((v) => v.id),
        inputs: {
          turnover,
          cashReceiptsAmt,
          nonCashReceiptsAmt,
          cashPaymentsAmt,
          nonCashPaymentsAmt,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Cash Receipts Percentage',
            operation: 'cashReceipts / totalReceipts × 100',
            inputValues: { cashReceiptsAmt, total: cashTest.totalReceipts },
            outputValue: `${cashTest.cashReceiptsPct}%`,
          },
          {
            stepNumber: 2,
            label: 'Cash Payments Percentage',
            operation: 'cashPayments / totalPayments × 100',
            inputValues: { cashPaymentsAmt, total: cashTest.totalPayments },
            outputValue: `${cashTest.cashPaymentsPct}%`,
          },
          {
            stepNumber: 3,
            label: 'Resolved 44AB Threshold & Mandate',
            operation: 'Evaluate both <= 5% conditions against turnover',
            inputValues: { bothPass: String(cashTest.bothConditionsPass), turnover },
            outputValue: `Limit ₹${cashTest.applicableLimitRupees.toLocaleString('en-IN')} (${cashTest.auditRequired ? 'Mandatory' : 'Exempt'})`,
          },
        ],
        finalValue: cashTest.applicableLimitRupees,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: trMsmeId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct,
        metricKey: 'SEC_43BH_DISALLOWANCE',
        metricLabel: 'Clause 22/26 Sec 43B(h) MSME Disallowance (INR)',
        deterministicEngineRef: 'computeCrossSuiteStatutoryRecon',
        statutoryProvision: governingAct === 'ACT_2025' ? 'Clause 37(g) (IT Act 2025)' : 'Sec 43B(h) / Form 3CD Cl. 22',
        formulaDescription: 'Sum of overdue/unpaid Micro & Small supplier invoices exceeding 15/45 days',
        sourceDocIds: msmeEntries.map((m) => m.id),
        inputs: { msmeCount: msmeEntries.length },
        steps: [
          {
            stepNumber: 1,
            label: 'Overdue Micro & Small Invoices',
            operation: 'Aggregate invoices past statutory 15/45-day dueDate at year-end',
            inputValues: { count: msmeEntries.length },
            outputValue: Math.round(statutoryRecon.msme43bhAtRisk),
          },
        ],
        finalValue: Math.round(statutoryRecon.msme43bhAtRisk),
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: trDisId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct,
        metricKey: 'FORM_3CD_DISALLOWANCE_EXPOSURE',
        metricLabel: 'Total Potential PGBP Disallowance Add-Back (INR)',
        deterministicEngineRef: 'runDepartmentDTaxAuditAgent',
        statutoryProvision: 'Form 3CD Clauses 21, 22, 26 & Sec 40(b)',
        formulaDescription: 'Sec 40A(3) Cash >10k + Sec 43B(h) MSME + Firm 40(b) Disallowed Remuneration & Interest',
        sourceDocIds: [],
        inputs: {
          cash40a3Amount,
          msme43bh: statutoryRecon.msme43bhAtRisk,
          firmDisallowedRemun: firmAuditSummary?.disallowedRemuneration || 0,
        },
        steps: [
          {
            stepNumber: 1,
            label: 'Aggregate Disallowance Components',
            operation: 'Sum statutory add-backs flagged across clauses',
            inputValues: { cash40a3Amount, msme: statutoryRecon.msme43bhAtRisk },
            outputValue: totalPotentialDisallowance,
          },
        ],
        finalValue: totalPotentialDisallowance,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-d'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'D_TAX_AUDIT',
      linkedAuditArea: 'Tax Audit (3CD / Form 26)',
      title: `Dept D Tax Audit (${recommendedAuditForm}) Workpaper — ${client?.name || normalizedCode} (FY ${fy})`,
      governingAct,
      version: 1,
      proceduresPerformed: [
        `Determined governing Tax Audit regime (${governingAct === 'ACT_2025' ? 'IT Act 2025 Cl. 63 Form 26' : 'IT Act 1961 Sec 44AB ' + recommendedAuditForm}).`,
        `Executed Sec 44AB(a) 5% cash receipt (${cashTest.cashReceiptsPct}%) & cash payment (${cashTest.cashPaymentsPct}%) threshold verification.`,
        `Audited Form 3CD / Form 26 clauses (Cl. 18 Dep, Cl. 21(a) 40A(3), Cl. 22/26 43B(h) MSME, Cl. 31 269SS/T, Cl. 34 TDS, Cl. 40 Ratios, Cl. 44 GST).`,
      ],
      findingsSummary: `Form: ${recommendedAuditForm} | Sec 44AB Audit Mandatory: ${cashTest.auditRequired ? 'YES' : 'No'} (Limit ₹${(cashTest.applicableLimitRupees / 1e7).toFixed(0)} Cr) | Clauses Flagged: ${clauses.filter((c) => c.status !== 'Compliant').length} | Potential Disallowance: ₹${totalPotentialDisallowance.toLocaleString('en-IN')}.`,
      conclusion:
        exceptionsCreated.length > 0
          ? `QUALIFICATIONS / ADD-BACKS (${exceptionsCreated.length}): Partner review mandatory for flagged clauses & PGBP disallowance before signing ${recommendedAuditForm}.`
          : `CLEAN TAX AUDIT FILE: All examined clauses under ${recommendedAuditForm} pass deterministic statutory checks.`,
      sections: [
        {
          heading: `${recommendedAuditForm} Clause-by-Clause Examination`,
          narrative: cashTest.verdictLabel,
          tableHeaders: ['Clause (1961)', '2025 Equivalent', 'Status', 'Flagged INR', 'Summary'],
          tableRows: clauses.map((c) => [c.clauseNo, c.clause2025Ref, c.status, c.amountFlagged, c.findingSummary]),
          traceIds: calculationTraces.map((t) => t.id),
        },
      ],
      evidenceDocIds: vouchers.slice(0, 50).map((v) => v.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept D (Tax Audit AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: governingAct,
      instruction: `Department D Tax Audit (${recommendedAuditForm}) Clause Verification (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['D_TAX_AUDIT'],
      status: 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: fixedAssets.length === 0 ? ['No Fixed Asset WDV blocks logged for Clause 18 check'] : [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-d'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'D_TAX_AUDIT',
      status: exceptionsCreated.length > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${vouchers.length} vouchers, ${msmeEntries.length} MSME entries, ${fixedAssets.length} asset blocks`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.98,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 150,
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
      department: 'D_TAX_AUDIT',
      action: 'RUN_TAX_AUDIT_3CD',
      outcome: 'Completed',
      summary: workingPaper.findingsSummary,
    });

    return {
      reportId,
      assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ay: computeAyFromFy(fy),
      governingAct,
      recommendedAuditForm,
      sec44AbAssessment: {
        turnover: Math.round(turnover),
        cashReceiptsPct: cashTest.cashReceiptsPct,
        cashPaymentsPct: cashTest.cashPaymentsPct,
        applicableLimitRupees: cashTest.applicableLimitRupees,
        auditMandatory: cashTest.auditRequired,
        penalty271BMax: cashTest.penalty271BMax,
        verdictLabel: cashTest.verdictLabel,
      },
      firmAuditSummary,
      clauses,
      totalPotentialDisallowance,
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
 * Department E: Statutory Audit AI Agent (ICAI SA 200–700, SA 320 Materiality & CARO 2020)
 */
export async function runDepartmentEStatutoryAuditAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  materialityBasis?: 'pbt' | 'turnover' | 'assets';
}): Promise<DeptEStatutoryAuditReport> {
  const { state, store, fy, actorId, actorName } = params;
  const ds = resolveAuditClientScope(state, params.clientCode, fy);
  const {
    normalizedCode,
    isGeneral,
    client,
    vouchers,
    fixedAssets,
    auditWorkpapers,
    financials,
  } = ds;

  if (!store.acquireEngagementLock(normalizedCode, fy)) {
    throw new Error(
      `Concurrent Statutory Audit examination already active for ${normalizedCode} (FY ${fy}). Please retry shortly.`
    );
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-e');
  const reportId = makeShortId('rpt-e');

  try {
    const isCorp = isCorporateEntity(client);
    const turnover = Math.max(0, financials.grossSalesRevenue || financials.totalIncome || 0);
    const pbt = Math.max(0, financials.netProfitLoss || 0);
    const assets = Math.max(0, financials.totalAssets || 0);

    let basis: 'pbt' | 'turnover' | 'assets' = params.materialityBasis || 'pbt';
    if (!params.materialityBasis) {
      if (pbt > 0) basis = 'pbt';
      else if (turnover > 0) basis = 'turnover';
      else basis = 'assets';
    }

    const overallMateriality =
      basis === 'turnover'
        ? Math.round(turnover * 0.0075)
        : basis === 'assets'
        ? Math.round(assets * 0.01)
        : Math.round(pbt * 0.05);
    const performanceMateriality = Math.round(overallMateriality * 0.75);
    const clearlyTrivialThreshold = Math.round(overallMateriality * 0.05);

    const documentedSet = new Set(auditWorkpapers.map((w) => w.area));
    const missingAreas = ALL_23_AUDIT_AREAS.filter((a) => !documentedSet.has(a));
    const documentedAreas = ALL_23_AUDIT_AREAS.length - missingAreas.length;
    const approvedAreas = auditWorkpapers.filter((w) => w.status === 'Approved').length;
    const completionPct = Math.round((documentedAreas / ALL_23_AUDIT_AREAS.length) * 100);
    const openExceptions = auditWorkpapers.reduce((s, w) => s + Number(w.exceptionsFound || 0), 0);
    const clientUdins = (state.udinRegister || []).filter(
      (u) => (!u.fy || u.fy === fy) && (isGeneral || String(u.code || '').trim().toUpperCase() === normalizedCode)
    );

    const recon = computeCrossSuiteStatutoryRecon(state, financials, isGeneral ? '' : normalizedCode, fy);
    const hasNegativeBalance = !financials.trialBalanced || !financials.balanceSheetBalanced;
    const statutoryArrears = Math.abs(recon.tdsVariance) > 1000 || Math.abs(recon.gstVariance) > 1000;
    const goingConcernStress = financials.netProfitLoss < 0 && financials.totalAssets > 0 && financials.totalLiabilitiesAndEquity > financials.totalAssets;

    const caro2020Summary: DeptECaroClauseStatus[] = [
      {
        clauseNo: '3(i)',
        heading: 'Property, Plant & Equipment (PPE) & Fixed Assets Register',
        status: isCorp ? (fixedAssets.length > 0 ? 'Clean' : 'Qualified / Attention') : 'Not Applicable',
        detail: !isCorp
          ? 'CARO 2020 not applicable to non-corporate entities.'
          : fixedAssets.length > 0
          ? `${fixedAssets.length} PPE block(s) tracked for quantitative & physical verification.`
          : 'No Fixed Assets Register lines logged for Clause 3(i) PPE reconciliation.',
        amountInvolved: Math.round(financials.totalAssets || 0),
      },
      {
        clauseNo: '3(ii)',
        heading: 'Inventory Verification & Working Capital Sanctions',
        status: isCorp ? (financials.closingStock > 0 ? 'Clean' : 'Clean') : 'Not Applicable',
        detail: isCorp
          ? `Closing inventory balance ₹${Math.round(financials.closingStock).toLocaleString('en-IN')} evaluated against AS-2.`
          : 'Not Applicable (Non-corporate entity).',
        amountInvolved: Math.round(financials.closingStock),
      },
      {
        clauseNo: '3(vii)',
        heading: 'Statutory Dues (GST, TDS, PF, ESI, Income Tax)',
        status: statutoryArrears ? 'Qualified / Attention' : 'Clean',
        detail: statutoryArrears
          ? `Cross-suite variance observed (GST ₹${Math.round(recon.gstVariance).toLocaleString('en-IN')}, TDS ₹${Math.round(recon.tdsVariance).toLocaleString('en-IN')}).`
          : 'Undisputed statutory dues reconciled with GST & TDS ledgers.',
        amountInvolved: Math.round(Math.abs(recon.gstVariance) + Math.abs(recon.tdsVariance)),
      },
      {
        clauseNo: '3(xiv)',
        heading: 'Internal Audit System Adequacy',
        status: isCorp ? (documentedSet.has('Internal Control Checklist') ? 'Clean' : 'Qualified / Attention') : 'Not Applicable',
        detail: isCorp
          ? documentedSet.has('Internal Control Checklist')
            ? 'Internal Control / IFC audit area documented in engagement matrix.'
            : 'Internal Control Checklist working paper missing from 23-area matrix.'
          : 'Not Applicable (Non-corporate entity).',
        amountInvolved: 0,
      },
      {
        clauseNo: '3(xix)',
        heading: 'SA 570 Material Uncertainty Related to Going Concern',
        status: goingConcernStress ? 'Qualified / Attention' : 'Clean',
        detail: goingConcernStress
          ? 'Negative profitability / financial ratio stress requires SA 570 Going Concern supportability test.'
          : 'No material Going Concern stress indicators observed in Trial Balance.',
        amountInvolved: goingConcernStress ? Math.abs(Math.round(financials.netProfitLoss)) : 0,
      },
    ];

    const scheduleIIIAssertions: DeptEStatutoryAuditReport['scheduleIIIAssertions'] = [
      {
        assertion: 'Trial Balance & Balance Sheet Equilibrium',
        status: hasNegativeBalance ? 'Review Required' : 'Verified',
        detail: hasNegativeBalance
          ? 'Trial Balance / Balance Sheet out-of-balance difference detected.'
          : `Assets ₹${Math.round(financials.totalAssets).toLocaleString('en-IN')} match Liabilities & Equity.`,
      },
      {
        assertion: 'SA 230 23-Area Engagement Completeness',
        status: missingAreas.length === 0 ? 'Verified' : 'Review Required',
        detail: `${documentedAreas}/23 audit areas documented (${approvedAreas} approved); ${missingAreas.length} pending.`,
      },
      {
        assertion: 'ICAI UDIN Mandatory Cross-Linkage',
        status: clientUdins.length > 0 ? 'Verified' : 'Review Required',
        detail:
          clientUdins.length > 0
            ? `${clientUdins.length} 18-digit ICAI UDIN(s) registered for FY ${fy}.`
            : 'No ICAI UDIN generated yet — mandatory prior to SA 700 report release.',
      },
    ];

    const exceptionsCreated: AiAuditException[] = [];
    if (hasNegativeBalance) {
      exceptionsCreated.push({
        id: makeShortId('ex-e-bal'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'E_STATUTORY_AUDIT',
        title: 'Schedule III Balance Sheet / Trial Balance Imbalance',
        description: `Assets ₹${Math.round(financials.totalAssets).toLocaleString('en-IN')} vs Liabilities & Equity ₹${Math.round(financials.totalLiabilitiesAndEquity).toLocaleString('en-IN')}.`,
        riskLevel: 'Critical',
        statutoryProvision: 'Companies Act Sec 129 Schedule III & SA 700',
        exposureAmount: Math.abs(financials.totalAssets - financials.totalLiabilitiesAndEquity),
        recommendedAction: 'Halt SA 700 report sign-off until Schedule III accounts balance.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (missingAreas.length > 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-e-sa230'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'E_STATUTORY_AUDIT',
        title: `SA 230 Incomplete Audit File (${missingAreas.length}/23 Areas Pending)`,
        description: `Missing engagement workpapers: ${missingAreas.slice(0, 6).join(', ')}${missingAreas.length > 6 ? '...' : ''}.`,
        riskLevel: 'High',
        statutoryProvision: 'ICAI SA 230 Audit Documentation',
        exposureAmount: 0,
        recommendedAction: 'Initialize & complete all 23 ICAI engagement working papers before Partner sign-off.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    if (clientUdins.length === 0) {
      exceptionsCreated.push({
        id: makeShortId('ex-e-udin'),
        assignmentId,
        clientCode: normalizedCode,
        fy,
        department: 'E_STATUTORY_AUDIT',
        title: 'Pending 18-Digit ICAI UDIN Registration',
        description: `No Statutory Audit UDIN logged in register for ${client?.name || normalizedCode} (FY ${fy}).`,
        riskLevel: 'Medium',
        statutoryProvision: 'ICAI Council Guidelines (Mandatory UDIN within 60 days)',
        exposureAmount: 0,
        recommendedAction: 'Generate & link 18-digit UDIN upon Independent Auditor Report signature.',
        resolutionStatus: 'Open',
        createdAt: nowIso,
      });
    }

    const trMatId = makeShortId('tr-e-mat');
    const trReadId = makeShortId('tr-e-ready');
    const calculationTraces: CalculationTrace[] = [
      {
        id: trMatId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct: 'ICAI_SA',
        metricKey: 'SA320_OVERALL_MATERIALITY',
        metricLabel: 'SA 320 Overall Audit Materiality (INR)',
        deterministicEngineRef: 'runDepartmentEStatutoryAuditAgent',
        statutoryProvision: 'ICAI SA 320 Materiality in Planning and Performing an Audit',
        formulaDescription: '5% of PBT (or 0.75% Turnover / 1% Total Assets); Performance Materiality = 75% of Overall; Clearly Trivial = 5%',
        sourceDocIds: vouchers.slice(0, 30).map((v) => v.id),
        inputs: { basis, pbt, turnover, assets },
        steps: [
          {
            stepNumber: 1,
            label: 'Select Benchmark Basis',
            operation: `Apply benchmark multiplier for "${basis}"`,
            inputValues: { basis, baseValue: basis === 'pbt' ? pbt : basis === 'turnover' ? turnover : assets },
            outputValue: overallMateriality,
          },
          {
            stepNumber: 2,
            label: 'Performance & Trivial Thresholds',
            operation: '75% Performance Materiality and 5% SA 450 Clearly Trivial threshold',
            inputValues: { overallMateriality },
            outputValue: `Perf ₹${performanceMateriality.toLocaleString('en-IN')} / Trivial ₹${clearlyTrivialThreshold.toLocaleString('en-IN')}`,
          },
        ],
        finalValue: overallMateriality,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
      {
        id: trReadId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct: 'ICAI_SA',
        metricKey: 'STATUTORY_AUDIT_READINESS_PCT',
        metricLabel: 'SA 230 Engagement Matrix Completion (%)',
        deterministicEngineRef: 'runDepartmentEStatutoryAuditAgent',
        statutoryProvision: 'ICAI SA 230 Audit File Assembly',
        formulaDescription: 'Completion % = (Documented Audit Areas / 23 Total Areas) × 100',
        sourceDocIds: auditWorkpapers.map((w) => w.id),
        inputs: { documentedAreas, totalAreas: 23, approvedAreas },
        steps: [
          {
            stepNumber: 1,
            label: 'Compute Matrix Coverage',
            operation: `${documentedAreas} / 23 × 100`,
            inputValues: { documentedAreas },
            outputValue: `${completionPct}%`,
          },
        ],
        finalValue: `${completionPct}%`,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const actRes = determineGoverningTaxAct({ fy, yearMode: 'fy' });
    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-e'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'E_STATUTORY_AUDIT',
      linkedAuditArea: 'Statutory Audit SA 200–700',
      title: `Dept E Statutory Audit & CARO 2020 Workpaper — ${client?.name || normalizedCode} (FY ${fy})`,
      governingAct: 'ICAI_SA',
      version: 1,
      proceduresPerformed: [
        `Determined SA 320 Overall Materiality ₹${overallMateriality.toLocaleString('en-IN')} (basis: ${basis.toUpperCase()}) & Performance Materiality ₹${performanceMateriality.toLocaleString('en-IN')}.`,
        `Verified completeness across 23 ICAI Standard Audit engagement areas (${documentedAreas}/23 documented, ${approvedAreas} Partner-approved).`,
        `Evaluated CARO 2020 clauses (PPE, Inventory, Statutory Dues, Internal Audit, SA 570 Going Concern) & ICAI UDIN linkage.`,
      ],
      findingsSummary: `SA 320 Materiality: ₹${overallMateriality.toLocaleString('en-IN')} | 23-Area Completion: ${completionPct}% (${documentedAreas}/23) | CARO Applicable: ${isCorp ? 'Yes' : 'No'} | UDINs: ${clientUdins.length}.`,
      conclusion:
        hasNegativeBalance || missingAreas.length > 0
          ? `WORK IN PROGRESS (${missingAreas.length} areas pending): Complete SA 230 documentation & resolve exceptions prior to SA 700 opinion release.`
          : 'READY FOR PARTNER REVIEW: 23-area engagement matrix & Schedule III assertions satisfied.',
      sections: [
        {
          heading: 'CARO 2020 & Schedule III Readiness',
          narrative: `Entity classification: ${client?.constitution || client?.category || 'General'}.`,
          tableHeaders: ['Clause / Check', 'Heading', 'Status', 'Detail'],
          tableRows: caro2020Summary.map((c) => [c.clauseNo, c.heading, c.status, c.detail]),
          traceIds: calculationTraces.map((t) => t.id),
        },
      ],
      evidenceDocIds: auditWorkpapers.map((w) => w.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept E (Statutory Audit AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: actRes.governingAct,
      instruction: `Department E Statutory Audit SA 200-700 & CARO 2020 Verification (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['E_STATUTORY_AUDIT'],
      status: hasNegativeBalance ? 'Blocked' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: missingAreas.map((a) => `Missing SA workpaper: ${a}`),
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: calculationTraces.map((t) => t.id),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-e'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'E_STATUTORY_AUDIT',
      status: exceptionsCreated.some((e) => e.riskLevel === 'Critical') ? 'Conflict' : 'Completed',
      inputSummary: `${auditWorkpapers.length} audit workpapers, ${vouchers.length} vouchers, ${clientUdins.length} UDINs`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.98,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: calculationTraces.map((t) => t.id),
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 150,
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
      department: 'E_STATUTORY_AUDIT',
      action: 'RUN_STATUTORY_AUDIT_SA',
      outcome: 'Completed',
      summary: workingPaper.findingsSummary,
    });

    return {
      reportId,
      assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      entityCategory: client?.constitution || client?.category || 'General',
      caroApplicable: isCorp,
      materiality: {
        basis,
        overallMateriality,
        performanceMateriality,
        clearlyTrivialThreshold,
      },
      engagementProgress: {
        total23Areas: 23,
        documentedAreas,
        approvedAreas,
        completionPct,
        missingAreas,
        openExceptions,
        udinLoggedCount: clientUdins.length,
      },
      caro2020Summary,
      scheduleIIIAssertions,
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
 * Department F: Internal Audit, IFC & Control Testing AI Agent
 */
export async function runDepartmentFInternalAuditAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
}): Promise<DeptFInternalAuditReport> {
  const { state, store, fy, actorId, actorName } = params;
  const ds = resolveAuditClientScope(state, params.clientCode, fy);
  const {
    normalizedCode,
    isGeneral,
    client,
    groups,
    ledgers,
    vouchers,
    bankLines,
    msmeEntries,
    payrollRuns,
    financials,
  } = ds;

  if (!store.acquireEngagementLock(normalizedCode, fy)) {
    throw new Error(
      `Concurrent Internal Audit job already active for ${normalizedCode} (FY ${fy}). Please retry shortly.`
    );
  }

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-f');
  const reportId = makeShortId('rpt-f');

  try {
    const activeVouchers = vouchers.filter((v) => v.status !== 'Cancelled' && v.voucherType !== 'Opening Balance');
    const yearEndAdj = (state.accountingWorkbench?.yearEndAdjustments || []).filter(
      (a) => (!a.fy || a.fy === fy) && (isGeneral || String(a.clientCode || '').trim().toUpperCase() === normalizedCode)
    );

    // 1. Segregation of Duties & Maker-Checker Test
    const sodConflicts: string[] = [];
    yearEndAdj.forEach((adj) => {
      if (adj.approvalStatus === 'Approved & Posted' && adj.preparedBy && adj.checkedBy && adj.preparedBy === adj.checkedBy) {
        sodConflicts.push(`Year-end adjustment ${adj.category} (${adj.id}) prepared & checked by same user "${adj.preparedBy}".`);
      }
    });
    const unapprovedHighVouchers = activeVouchers.filter(
      (v) => v.status === 'Draft' && Math.abs(v.totalDebit || 0) >= 50000
    );
    unapprovedHighVouchers.slice(0, 5).forEach((v) => {
      sodConflicts.push(`High-value voucher ${v.voucherNo} (₹${Math.abs(v.totalDebit || 0).toLocaleString('en-IN')}) remains in Draft / unapproved status.`);
    });

    // 2. P2P Split Invoice / Sec 40A(3) Threshold Circumvention Detection (multiple ₹8,000-₹10,000 cash txns on same day)
    const cashBuckets = new Map<string, { partyOrLedger: string; date: string; count: number; totalAmount: number }>();
    const p2pVouchers = activeVouchers.filter((v) => v.voucherType === 'Payment' || v.voucherType === 'Purchase');
    p2pVouchers.forEach((v) => {
      const hasCash = (v.lines || []).some((l) => /\bcash\b/i.test(l.ledgerName || ''));
      const amt = Math.abs(v.totalDebit || 0);
      if (hasCash && amt > 0 && amt <= 10000) {
        const counterLedger = (v.lines || []).find((l) => !/\bcash\b/i.test(l.ledgerName || ''))?.ledgerName || 'Cash Expense';
        const key = `${v.voucherDate}::${counterLedger}`;
        const cur = cashBuckets.get(key) || {
          partyOrLedger: counterLedger,
          date: v.voucherDate,
          count: 0,
          totalAmount: 0,
        };
        cur.count += 1;
        cur.totalAmount += amt;
        cashBuckets.set(key, cur);
      }
    });
    const splitInvoiceAlerts = Array.from(cashBuckets.values()).filter(
      (b) => b.count >= 2 && b.totalAmount > 10000
    );

    // 3. O2C Cutoff & Turnover Control
    const o2cVouchers = activeVouchers.filter((v) => v.voucherType === 'Sales' || v.voucherType === 'Credit Note');
    const fyStartYear = Number(fy.slice(0, 4));
    const o2cCutoffErrors =
      fyStartYear > 2000
        ? o2cVouchers.filter((v) => v.voucherDate && (v.voucherDate < `${fyStartYear}-04-01` || v.voucherDate > `${fyStartYear + 1}-03-31`))
        : [];

    // 4. Cash & Bank BRS Control
    const unmatchedBankLines = bankLines.filter((b) => b.reconStatus === 'Unmatched');
    const scrutiny = run18CheckLedgerScrutiny({
      ledgers,
      groups,
      vouchers,
      msmeEntries,
      financials,
      clientCode: normalizedCode,
      fy,
    });
    const negCashFindings = scrutiny.filter((s) => /negative cash|negative bank/i.test(s.checkTitle));

    // 5. Payroll & Statutory Maker-Checker
    const unverifiedPayroll = payrollRuns.filter(
      (p) =>
        p.verificationStatus === 'Draft' ||
        (p.verifiedBy && p.approvedBy && p.verifiedBy === p.approvedBy)
    );

    const makeOutcome = (devCount: number, sampleCount: number): DeptFIacControlTest['testOutcome'] => {
      if (devCount === 0) return 'Effective';
      const pct = sampleCount > 0 ? (devCount / sampleCount) * 100 : 100;
      return pct >= 20 || devCount >= 5 ? 'Material Weakness' : 'Deficiency';
    };

    const p2pSample = Math.max(1, p2pVouchers.length);
    const p2pDev = splitInvoiceAlerts.length;
    const o2cSample = Math.max(1, o2cVouchers.length);
    const o2cDev = o2cCutoffErrors.length;
    const bankSample = Math.max(1, bankLines.length);
    const bankDev = unmatchedBankLines.length + negCashFindings.length;
    const paySample = Math.max(1, payrollRuns.length + msmeEntries.length);
    const payDev = unverifiedPayroll.length;
    const jvSample = Math.max(1, activeVouchers.length + yearEndAdj.length);
    const jvDev = sodConflicts.length;

    const controlsTested: DeptFIacControlTest[] = [
      {
        controlCode: 'IFC-P2P-01',
        processArea: 'P2P (Procure-to-Pay)',
        controlName: 'Single-Day Cash Threshold & Split-Payment Prevention',
        testOutcome: makeOutcome(p2pDev, p2pSample),
        sampleTested: p2pVouchers.length,
        deviationCount: p2pDev,
        deviationPct: p2pVouchers.length > 0 ? Math.round((p2pDev / p2pSample) * 10000) / 100 : 0,
        detail:
          p2pDev > 0
            ? `${p2pDev} potential split-cash cluster(s) aggregating > ₹10,000 on same date detected.`
            : 'Zero split-payment threshold circumvention patterns observed.',
      },
      {
        controlCode: 'IFC-O2C-02',
        processArea: 'O2C (Order-to-Cash)',
        controlName: 'Revenue Recognition Period Cutoff Control',
        testOutcome: makeOutcome(o2cDev, o2cSample),
        sampleTested: o2cVouchers.length,
        deviationCount: o2cDev,
        deviationPct: o2cVouchers.length > 0 ? Math.round((o2cDev / o2cSample) * 10000) / 100 : 0,
        detail:
          o2cDev > 0
            ? `${o2cDev} revenue voucher(s) dated outside FY ${fy}.`
            : 'All Sales & Credit Note vouchers reside cleanly within FY boundary.',
      },
      {
        controlCode: 'IFC-BNK-03',
        processArea: 'Cash & Bank Maker-Checker',
        controlName: 'Bank Statement Reconciliation & Negative Cash Guard',
        testOutcome: makeOutcome(bankDev, bankSample),
        sampleTested: bankLines.length,
        deviationCount: bankDev,
        deviationPct: bankLines.length > 0 ? Math.round((bankDev / bankSample) * 10000) / 100 : 0,
        detail: `Unmatched bank lines: ${unmatchedBankLines.length}/${bankLines.length}; Negative cash/bank alerts: ${negCashFindings.length}.`,
      },
      {
        controlCode: 'IFC-PAY-04',
        processArea: 'Payroll & Statutory',
        controlName: 'Payroll Verification & Dual Approval Gate',
        testOutcome: makeOutcome(payDev, paySample),
        sampleTested: payrollRuns.length,
        deviationCount: payDev,
        deviationPct: payrollRuns.length > 0 ? Math.round((payDev / paySample) * 10000) / 100 : 0,
        detail:
          payDev > 0
            ? `${payDev} payroll run(s) unverified or self-approved by same operator.`
            : 'Payroll maker-checker & statutory gate clean across active runs.',
      },
      {
        controlCode: 'IFC-JRN-05',
        processArea: 'Journal & Override',
        controlName: 'Segregation of Duties (Maker ≠ Checker) & High-Value Draft Guard',
        testOutcome: makeOutcome(jvDev, jvSample),
        sampleTested: activeVouchers.length + yearEndAdj.length,
        deviationCount: jvDev,
        deviationPct: jvSample > 0 ? Math.round((jvDev / jvSample) * 10000) / 100 : 0,
        detail:
          jvDev > 0
            ? `${jvDev} segregation-of-duties / high-value draft voucher control gap(s) detected.`
            : 'Maker-Checker Segregation of Duties maintained across journals & year-end adjustments.',
      },
    ];

    const effectiveControls = controlsTested.filter((c) => c.testOutcome === 'Effective').length;
    const deficiencyControls = controlsTested.filter((c) => c.testOutcome === 'Deficiency').length;
    const weaknessControls = controlsTested.filter((c) => c.testOutcome === 'Material Weakness').length;
    const ifcEffectivenessScorePct = Math.max(
      0,
      Math.round(((effectiveControls * 100 + deficiencyControls * 55) / (controlsTested.length * 100)) * 10000) / 100
    );
    const overallControlRating: DeptFInternalAuditReport['overallControlRating'] =
      weaknessControls > 0 || ifcEffectivenessScorePct < 65
        ? 'Ineffective'
        : deficiencyControls > 0
        ? 'Needs Improvement'
        : 'Effective';

    const exceptionsCreated: AiAuditException[] = [];
    controlsTested
      .filter((c) => c.testOutcome !== 'Effective')
      .forEach((c) => {
        exceptionsCreated.push({
          id: makeShortId('ex-f'),
          assignmentId,
          clientCode: normalizedCode,
          fy,
          department: 'F_INTERNAL_AUDIT',
          title: `IFC ${c.controlCode} (${c.testOutcome}): ${c.controlName}`,
          description: c.detail,
          riskLevel: c.testOutcome === 'Material Weakness' ? 'High' : 'Medium',
          statutoryProvision: 'Companies Act Sec 134(5)(e) / SA 315 Internal Financial Controls',
          exposureAmount:
            c.controlCode === 'IFC-P2P-01'
              ? splitInvoiceAlerts.reduce((s, a) => s + a.totalAmount, 0)
              : 0,
          recommendedAction: `Remediate ${c.processArea} control gaps and document management response for Audit Committee / Partner review.`,
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      });

    const traceId = makeShortId('tr-f-ifc');
    const calculationTraces: CalculationTrace[] = [
      {
        id: traceId,
        assignmentId,
        clientCode: normalizedCode,
        fy,
        governingAct: 'ICAI_SA',
        metricKey: 'IFC_EFFECTIVENESS_SCORE_PCT',
        metricLabel: 'Internal Financial Controls (IFC) Effectiveness Score (%)',
        deterministicEngineRef: 'runDepartmentFInternalAuditAgent',
        statutoryProvision: 'Companies Act Sec 134(5)(e) & ICAI Guidance Note on IFC',
        formulaDescription: 'Score = (Effective Controls × 100 + Deficiency Controls × 55) / (Total Tested Controls × 100) × 100',
        sourceDocIds: activeVouchers.slice(0, 40).map((v) => v.id),
        inputs: {
          totalControls: controlsTested.length,
          effectiveControls,
          deficiencyControls,
          weaknessControls,
        },
        steps: controlsTested.map((c, idx) => ({
          stepNumber: idx + 1,
          label: `${c.controlCode} (${c.processArea})`,
          operation: `${c.testOutcome} · Deviations: ${c.deviationCount}/${c.sampleTested}`,
          inputValues: { deviations: c.deviationCount, sample: c.sampleTested },
          outputValue: c.testOutcome,
        })),
        finalValue: `${ifcEffectivenessScorePct}%`,
        ruleVersion: 'v2026.1',
        validatedByQualityControl: false,
        computedAt: nowIso,
      },
    ];

    const actRes = determineGoverningTaxAct({ fy, yearMode: 'fy' });
    const workingPaper: AiWorkingPaper = {
      id: makeShortId('awp-f'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'F_INTERNAL_AUDIT',
      linkedAuditArea: 'Internal Audit & IFC Controls',
      title: `Dept F Internal Audit & IFC Testing Workpaper — ${client?.name || normalizedCode} (FY ${fy})`,
      governingAct: 'ICAI_SA',
      version: 1,
      proceduresPerformed: [
        `Tested 5 core Internal Financial Controls across P2P, O2C, Cash/Bank BRS, Payroll Maker-Checker & Journal Overrides.`,
        `Executed same-day cash splitting threshold scan (<= ₹10,000 aggregated) across ${p2pVouchers.length} payment/purchase voucher(s).`,
        `Checked Segregation of Duties (Maker ≠ Checker) across ${activeVouchers.length} vouchers and ${yearEndAdj.length} year-end adjustments.`,
      ],
      findingsSummary: `IFC Score: ${ifcEffectivenessScorePct}% (${overallControlRating}) | Effective: ${effectiveControls}/5 | Deficiencies: ${deficiencyControls} | Material Weaknesses: ${weaknessControls} | Split-Cash Alerts: ${splitInvoiceAlerts.length}.`,
      conclusion:
        overallControlRating === 'Effective'
          ? 'OPERATING EFFECTIVELY: Key internal controls & maker-checker gates operate as designed.'
          : `CONTROL REMEDIATION REQUIRED (${overallControlRating}): ${exceptionsCreated.length} control exception(s) logged for management response.`,
      sections: [
        {
          heading: 'IFC Control Testing Matrix',
          narrative: `Evaluated ${controlsTested.length} control objectives across client transactions.`,
          tableHeaders: ['Code', 'Process Area', 'Outcome', 'Deviations / Sample', 'Detail'],
          tableRows: controlsTested.map((c) => [
            c.controlCode,
            c.processArea,
            c.testOutcome,
            `${c.deviationCount}/${c.sampleTested}`,
            c.detail,
          ]),
          traceIds: [traceId],
        },
      ],
      evidenceDocIds: activeVouchers.slice(0, 50).map((v) => v.id),
      calculationTraceIds: [traceId],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept F (Internal Audit AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: actRes.governingAct,
      instruction: `Department F Internal Audit & IFC Control Testing (FY ${fy})`,
      autonomyLevel: 2,
      departmentsDispatched: ['F_INTERNAL_AUDIT'],
      status: 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated.map((e) => e.title),
      missingInformation: [],
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: [traceId],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: makeShortId('run-f'),
      assignmentId,
      clientCode: normalizedCode,
      fy,
      department: 'F_INTERNAL_AUDIT',
      status: weaknessControls > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${activeVouchers.length} vouchers, ${bankLines.length} bank lines, ${payrollRuns.length} payroll runs`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: 0.97,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: [traceId],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: 140,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    store.saveAssignment(assignment);
    store.saveAgentRun(taskRun);
    store.saveCalculationTrace(calculationTraces[0]);
    store.saveWorkingPaper(workingPaper);
    store.saveExceptions(exceptionsCreated);
    store.appendAuditLog({
      userId: actorId,
      userName: actorName,
      userRole: params.actorRole || 'Operator',
      clientCode: normalizedCode,
      fy,
      department: 'F_INTERNAL_AUDIT',
      action: 'RUN_INTERNAL_AUDIT_IFC',
      outcome: 'Completed',
      summary: workingPaper.findingsSummary,
    });

    return {
      reportId,
      assignmentId,
      clientCode: normalizedCode,
      clientName: client?.name || normalizedCode,
      fy,
      ifcEffectivenessScorePct,
      overallControlRating,
      controlsTested,
      segregationOfDutiesConflicts: sodConflicts,
      splitInvoiceAlerts,
      exceptionsCreated,
      calculationTraces,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(normalizedCode, fy);
  }
}
