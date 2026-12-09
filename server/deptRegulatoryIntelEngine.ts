import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  AiAgentTaskRun,
  AiAssignment,
  AiWorkingPaper,
  CalculationTrace,
  DeptJRegulatoryIntelReport,
  RegulatoryRuleRecord,
} from '../src/types/aiWorkforce';
import type { AppState, StatutoryRuleVersion } from '../src/types';
import { computeAyFromFy } from '../src/utils/documentRepositoryEngine';
import { TDS_CHART_FY26_27_SECTIONS } from '../src/utils/statutoryCalculators';
import {
  determineGoverningTaxAct,
  STATUTORY_PROVISION_MAP,
} from '../src/utils/statutoryTaxEngine';
import { sanitizeTextForAi, wrapUntrustedAiInput } from './aiDlpGuard';
import type { AiWorkforceStore } from './aiWorkforceStore';

function makeShortId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
}

export const DEFAULT_REGULATORY_CORPUS: RegulatoryRuleRecord[] = [
  {
    id: 'reg-cbdt-1961-44ab',
    authority: 'CBDT',
    governingAct: 'Income-tax Act, 1961',
    sectionOrClause: 'Sec 44AB(a) Proviso & Form 3CA/3CB-3CD',
    effectiveFromFy: '2021-22',
    effectiveToFy: '2025-26',
    title: 'Tax Audit Threshold (₹1 Cr / ₹10 Cr 5% Cash Rule) & Sec 43B(h) MSME Cl. 22',
    summary:
      'Audit threshold increases to ₹10 Cr where both cash receipts & cash payments <= 5%. Micro & Small vendor dues past 15/45-day MSMED window are disallowed until paid.',
    circularOrNotificationRef: 'Finance Act 2023 / CBDT Notification 27/2024',
    versionTag: 'v2025-26.1',
    verifiedAt: '2026-04-01T00:00:00.000Z',
  },
  {
    id: 'reg-cbdt-2025-cl202',
    authority: 'CBDT',
    governingAct: 'Income-tax Act, 2025',
    sectionOrClause: 'Cl. 3 (Tax Year), Cl. 63 (Tax Audit Form 26), Cl. 202 (Default Regime)',
    effectiveFromFy: '2026-27',
    title: 'Unified Tax Year 2026-27 Framework & Form 26 Tax Audit Transition',
    summary:
      'Replaces AY/PY duality with Unified Tax Year from 01-Apr-2026. Cl. 392-394 govern TDS/TCS; Sec 536(2)(k) saving clause preserves 1961 Act for FY <= 2025-26 proceedings.',
    circularOrNotificationRef: 'Income-tax Act, 2025 (No. 30 of 2025) & Rules, 2026',
    versionTag: 'v2026-27.1',
    verifiedAt: '2026-04-01T00:00:00.000Z',
  },
  {
    id: 'reg-cbdt-2025-saving536',
    authority: 'CBDT',
    governingAct: 'Income-tax Act, 2025 · Saving Clause',
    sectionOrClause: 'Sec 536(2)(k) IT Act 2025 r.w. Sec 148/149 IT Act 1961',
    effectiveFromFy: '2025-26',
    title: 'Saving Clause for Pre-2026-27 Assessments, Reassessments & Appeals',
    summary:
      'Any notice, reassessment u/s 148/148A, penalty, or appeal relating to FY 2025-26 or earlier remains strictly governed by Income-tax Act, 1961 limitations.',
    circularOrNotificationRef: 'Sec 536 Repeal & Savings, IT Act 2025',
    versionTag: 'v2026.1',
    verifiedAt: '2026-04-01T00:00:00.000Z',
  },
  {
    id: 'reg-cbic-rule88cd',
    authority: 'CBIC',
    governingAct: 'CGST Act, 2017 & Rules, 2017',
    sectionOrClause: 'Rule 88C (DRC-01B), Rule 88D (DRC-01C), Sec 16(2)(aa), Sec 74A',
    effectiveFromFy: '2024-25',
    title: 'Automated GST Turnover & ITC Mismatch Intimations + Unified Sec 74A Adjudication',
    summary:
      'Rule 88C/88D automate intimation when GSTR-1 exceeds 3B or 3B ITC exceeds 2B. Sec 74A unifies non-fraud & fraud determination limitation from FY 2024-25 onwards.',
    circularOrNotificationRef: 'CBIC Notification 12/2024-CT & Circular 183/15/2022',
    versionTag: 'v2026.1',
    verifiedAt: '2026-04-01T00:00:00.000Z',
  },
  {
    id: 'reg-mca-msme1-audittrail',
    authority: 'MCA',
    governingAct: 'Companies Act, 2013',
    sectionOrClause: 'Rule 11(g) Audit Trail, Sec 137 AOC-4, Sec 92 MGT-7, Form MSME-1',
    effectiveFromFy: '2023-24',
    title: 'Mandatory Accounting Software Audit Trail & Half-Yearly MSME-1 Disclosures',
    summary:
      'Auditors must report daily edit-log audit trail compliance under Rule 11(g). Companies with MSE payables > 45 days must file half-yearly Form MSME-1.',
    circularOrNotificationRef: 'MCA Companies (Audit & Auditors) Amendment Rules / V3 Portal',
    versionTag: 'v2026.1',
    verifiedAt: '2026-04-01T00:00:00.000Z',
  },
  {
    id: 'reg-icai-sa320-caro',
    authority: 'ICAI',
    governingAct: 'ICAI Standards on Auditing & CARO 2020',
    sectionOrClause: 'SA 230, SA 320, SA 520, CARO 2020 Cl. 3(i)/(vii)/(xiv)/(xix)',
    effectiveFromFy: '2022-23',
    title: 'Engagement Documentation, Analytical Procedures & Mandatory 18-Digit UDIN',
    summary:
      'Requires complete 23-area SA 230 workpapers, SA 320 documented materiality, SA 520 analytical variance investigation, and UDIN registration within 60 days.',
    circularOrNotificationRef: 'ICAI AASB Compendium & UDIN Council Mandate',
    versionTag: 'v2026.1',
    verifiedAt: '2026-04-01T00:00:00.000Z',
  },
];

export function ensureRegulatoryCorpusSeeded(store: AiWorkforceStore): RegulatoryRuleRecord[] {
  const existing = store.listRegulatoryRules();
  if (existing.length > 0) return existing;
  return store.upsertRegulatoryRules(DEFAULT_REGULATORY_CORPUS);
}

export async function runDepartmentJRegulatoryIntelAgent(params: {
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  query: string;
  authorityFilter?: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  includeAiSummary?: boolean;
}): Promise<DeptJRegulatoryIntelReport> {
  const { state, store, fy, actorId, actorName } = params;
  const code = String(params.clientCode || 'GENERAL').trim().toUpperCase() || 'GENERAL';
  const query = String(params.query || '1961 vs 2025 compliance').trim().slice(0, 400);
  const authorityFilter = String(params.authorityFilter || 'ALL').trim().toUpperCase();

  ensureRegulatoryCorpusSeeded(store);

  const nowIso = new Date().toISOString();
  const assignmentId = makeShortId('asg-j');
  const reportId = makeShortId('rpt-j');

  const actRes = determineGoverningTaxAct({
    fy,
    yearMode: fy >= '2026-27' ? 'ty' : 'fy',
  });
  const governingAct: 'ACT_1961' | 'ACT_2025' =
    actRes.governingAct === 'ACT_2025' ? 'ACT_2025' : 'ACT_1961';
  const ay = computeAyFromFy(fy);

  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9()./-]+/)
    .filter((t) => t.length >= 2);

  const matchesQuery = (haystack: string): boolean => {
    if (tokens.length === 0) return true;
    const low = haystack.toLowerCase();
    return tokens.some((t) => low.includes(t));
  };

  const matchedProvisionMaps = STATUTORY_PROVISION_MAP.filter((p) =>
    matchesQuery(`${p.category} ${p.section1961} ${p.section2025} ${p.subject} ${p.keyDifference2025}`)
  ).map((p) => ({
    id: p.id,
    category: p.category,
    section1961: p.section1961,
    section2025: p.section2025,
    title: p.subject,
    keyChangeSummary: p.keyDifference2025,
    periodApplicabilityNote:
      governingAct === 'ACT_2025'
        ? `Primary TY ${fy}: Apply ${p.section2025} (${p.effectiveDate} onwards).`
        : `Primary FY ${fy}: Apply ${p.section1961}; ${p.section2025} begins 01-Apr-2026.`,
  }));

  const matchedTdsSections = TDS_CHART_FY26_27_SECTIONS.filter((s) =>
    matchesQuery(`${s.sec1961} ${s.sec2025} ${s.nature} ${s.group} ${s.rateLabel}`)
  ).map((s) => ({
    id: s.id,
    sec1961: s.sec1961,
    sec2025: s.sec2025,
    nature: s.nature,
    threshold: s.threshold,
    rateLabel: s.rateLabel,
    nonPanRateNote: s.nonPanRateNote,
  }));

  const corpusAll = store.listRegulatoryRules({
    fy,
    authority: authorityFilter !== 'ALL' ? authorityFilter : undefined,
  });
  const regulatoryRulesCorpus = corpusAll.filter((r) =>
    matchesQuery(`${r.authority} ${r.governingAct} ${r.sectionOrClause} ${r.title} ${r.summary}`)
  );

  const stateRules: StatutoryRuleVersion[] = (state.statutoryRuleVersions || []).filter(
    (rv) => (!rv.fy || rv.fy === fy) && matchesQuery(`${rv.act} ${rv.section} ${rv.form} ${rv.validationRule}`)
  );
  const statutoryRuleVersions = stateRules.slice(0, 20).map((rv) => ({
    id: rv.id,
    suite: rv.act,
    versionTag: rv.notification || rv.circular || 'Rule-Ver',
    effectiveDate: rv.effectiveDate,
    summary: `${rv.section} (${rv.form}): ${rv.validationRule || rv.statutoryRate}`,
  }));

  let aiResearchMemo: string | undefined;
  let aiUnavailableNotice: string | undefined;
  if (params.includeAiSummary) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey.trim()) {
      try {
        const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
        const groundedCorpusJson = JSON.stringify({
          fy,
          ay,
          governingAct,
          provisions: matchedProvisionMaps.slice(0, 8),
          tds: matchedTdsSections.slice(0, 8),
          rules: regulatoryRulesCorpus.slice(0, 8),
        });
        const safeContext = wrapUntrustedAiInput(
          'regulatory_corpus',
          sanitizeTextForAi(groundedCorpusJson).sanitizedText,
          16000
        );
        const resp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Research Question (FY ${fy}, Governing Statute: ${governingAct}): ${sanitizeTextForAi(query).sanitizedText}\n\nVerified Period-Specific Statutory Corpus:\n${safeContext}`,
          config: {
            systemInstruction:
              'You are a Senior Indian Tax & Corporate Law Research Partner (Dept J). Synthesize a concise statutory research memo strictly from the supplied period-specific rules and section mappings without inventing circulars or case citations.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        aiResearchMemo = String(resp.text || '').trim();
      } catch (err: any) {
        aiUnavailableNotice = `Gemini Regulatory Memo unavailable (${err?.message || 'API error'}); verified deterministic corpus displayed below.`;
      }
    } else {
      aiUnavailableNotice =
        'GEMINI_API_KEY is not configured; returning verified deterministic period-locked statutory research corpus.';
    }
  }

  const trId = makeShortId('tr-j-res');
  const calculationTraces: CalculationTrace[] = [
    {
      id: trId,
      assignmentId,
      clientCode: code,
      fy,
      governingAct,
      metricKey: 'REGULATORY_PERIOD_MATCH_COUNT',
      metricLabel: `Period-Locked Regulatory Corpus Matches (${governingAct}, FY ${fy})`,
      deterministicEngineRef: 'runDepartmentJRegulatoryIntelAgent',
      statutoryProvision: `${actRes.actTitle} · ${actRes.legalBasis}`,
      formulaDescription:
        'Filter Statutory Provision Maps + TDS Chart + Period-Bounded Regulatory Rules by effectiveFromFy <= fy <= effectiveToFy and query terms',
      sourceDocIds: regulatoryRulesCorpus.map((r) => r.id),
      inputs: {
        fy,
        governingAct,
        authorityFilter,
        provisionMatches: matchedProvisionMaps.length,
        tdsMatches: matchedTdsSections.length,
        corpusMatches: regulatoryRulesCorpus.length,
      },
      steps: [
        {
          stepNumber: 1,
          label: 'Resolve Governing Act Period Lock',
          operation: 'determineGoverningTaxAct(fy)',
          inputValues: { fy },
          outputValue: governingAct,
        },
        {
          stepNumber: 2,
          label: 'Count Period-Eligible Matches',
          operation: 'provisions + tds + corpusRules',
          inputValues: {
            provisions: matchedProvisionMaps.length,
            tds: matchedTdsSections.length,
            corpus: regulatoryRulesCorpus.length,
          },
          outputValue:
            matchedProvisionMaps.length + matchedTdsSections.length + regulatoryRulesCorpus.length,
        },
      ],
      finalValue:
        matchedProvisionMaps.length + matchedTdsSections.length + regulatoryRulesCorpus.length,
      ruleVersion: 'v2026.1',
      validatedByQualityControl: false,
      computedAt: nowIso,
    },
  ];

  const workingPaper: AiWorkingPaper = {
    id: makeShortId('awp-j'),
    assignmentId,
    clientCode: code,
    fy,
    department: 'J_LEGAL_RESEARCH',
    linkedAuditArea: 'Regulatory Research & Dual-Act Applicability',
    title: `Dept J Regulatory Research Memo — "${query.slice(0, 60)}" (FY ${fy})`,
    governingAct,
    version: 1,
    proceduresPerformed: [
      `Locked statutory research scope strictly to ${governingAct} for ${governingAct === 'ACT_2025' ? 'Tax Year' : 'FY'} ${fy}.`,
      `Searched ${STATUTORY_PROVISION_MAP.length} 1961<->2025 provision mappings, ${TDS_CHART_FY26_27_SECTIONS.length} TDS chart rates, and ${corpusAll.length} period-bounded regulatory circulars.`,
    ],
    findingsSummary: `Query "${query}" matched ${matchedProvisionMaps.length} Dual-Act provision map(s), ${matchedTdsSections.length} TDS section(s), and ${regulatoryRulesCorpus.length} active authority rule(s) for FY ${fy}.`,
    conclusion:
      'STATUTORY RESEARCH COMPLETED: Period-appropriate citations compiled for working paper attachment.',
    sections: [
      {
        heading: `Applicable Statutory Mappings (${governingAct})`,
        narrative: actRes.legalBasis,
        tableHeaders: ['Category', 'IT Act 1961', 'IT Act 2025', 'Period Rule'],
        tableRows: matchedProvisionMaps
          .slice(0, 12)
          .map((m) => [m.category, m.section1961, m.section2025, m.periodApplicabilityNote]),
        traceIds: [trId],
      },
    ],
    evidenceDocIds: regulatoryRulesCorpus.map((r) => r.id),
    calculationTraceIds: [trId],
    exceptionIds: [],
    approvalStage: 'AI_PREPARATION',
    preparedBy: `Dept J (Regulatory AI) · Triggered by ${actorName}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const assignment: AiAssignment = {
    id: assignmentId,
    clientCode: code,
    clientName: code,
    fy,
    ay,
    governingItAct: governingAct,
    instruction: `Department J Regulatory Research: ${query}`,
    autonomyLevel: 2,
    departmentsDispatched: ['J_LEGAL_RESEARCH'],
    status: 'Awaiting Human Review',
    approvalStage: 'AI_PREPARATION',
    requestedByUserId: actorId,
    requestedByUserName: actorName,
    consolidatedReportMarkdown: workingPaper.findingsSummary,
    conflictSummary: [],
    missingInformation: [],
    workingPaperIds: [workingPaper.id],
    exceptionIds: [],
    calculationTraceIds: [trId],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const taskRun: AiAgentTaskRun = {
    id: makeShortId('run-j'),
    assignmentId,
    clientCode: code,
    fy,
    department: 'J_LEGAL_RESEARCH',
    status: 'Completed',
    inputSummary: `Query="${query}", FY=${fy}, Authority=${authorityFilter}`,
    outputSummary: workingPaper.findingsSummary,
    confidenceScore: 0.98,
    conflictNotes: [],
    calculationTraceIds: [trId],
    exceptionIds: [],
    workingPaperIds: [workingPaper.id],
    tokensEstimated: aiResearchMemo ? 350 : 90,
    startedAt: nowIso,
    completedAt: new Date().toISOString(),
  };

  store.saveAssignment(assignment);
  store.saveAgentRun(taskRun);
  store.saveCalculationTrace(calculationTraces[0]);
  store.saveWorkingPaper(workingPaper);
  store.appendAuditLog({
    userId: actorId,
    userName: actorName,
    userRole: params.actorRole || 'Operator',
    clientCode: code,
    fy,
    department: 'J_LEGAL_RESEARCH',
    action: 'RUN_REGULATORY_RESEARCH',
    outcome: 'Completed',
    summary: workingPaper.findingsSummary,
  });

  return {
    reportId,
    assignmentId,
    clientCode: code,
    fy,
    ay,
    governingAct,
    authorityFilter,
    query,
    matchedProvisionMaps: matchedProvisionMaps.slice(0, 15),
    matchedTdsSections: matchedTdsSections.slice(0, 15),
    regulatoryRulesCorpus: regulatoryRulesCorpus.slice(0, 20),
    statutoryRuleVersions,
    aiResearchMemo,
    aiUnavailableNotice,
    calculationTraces,
    workingPaper,
    createdAt: nowIso,
  };
}
