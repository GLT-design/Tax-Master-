import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiApprovalGate,
  AiApprovalStage,
  AiAssignment,
  AiAuditException,
  AiDepartmentCode,
  AiWorkingPaper,
  AppState,
  AppUser,
  CalculationTrace,
  DeptJRegulatoryIntelReport,
  DeptNPracticeSummaryReport,
  DocIntelBatchReport,
  DocIntelFileInput,
  MasterOrchestrationResult,
} from '../../types';
import { AI_WORKFORCE_DEPARTMENTS } from '../../types/aiWorkforce';
import type { ManagedSuiteId } from '../../config/suiteRegistry';
import {
  isAdminUser,
  isUserAuthorizedForAiDepartment,
  resolveEffectiveAllowedClientCodes,
  resolveUserAiWorkforceAccess,
} from '../../utils/accessGovernanceEngine';
import { ayOf } from '../../utils/tds';
import {
  exportAiWorkingPaperApi,
  fetchAiAssignmentDetailApi,
  fetchAiAssignmentsApi,
  fetchAiWorkforceStatusApi,
  resolveAiExceptionApi,
  runDeptHBatchExaminationApi,
  runDeptJRegulatoryIntelApi,
  runDeptNPracticeMgmtApi,
  runDeptOQualityCheckApi,
  runMasterOrchestratorApi,
  transitionAssignmentStageApi,
} from '../../utils/sync';
import { UnifiedEmailOfficePanel } from './UnifiedEmailOfficePanel';
import { GoogleSheetsWorkbenchPanel } from '../accounting/GoogleSheetsWorkbenchPanel';
import { GoogleWorkspaceHubPanel } from './GoogleWorkspaceHubPanel';
import { CentralPracticeManagerPanel } from './CentralPracticeManagerPanel';
import { unpackSuiteFiles } from '../../utils/suiteUploadKit';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  BrainCircuit,
  Briefcase,
  Calculator,
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Layers,
  LayoutGrid,
  ListChecks,
  Loader2,
  Mail,
  Play,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { auth } from '../../firebase';
import { syncLiveAiWorkforceToCloud } from '../../services/aiWorkforceCloudSync';

export type AiCommandCenterTab =
  | 'practice_manager'
  | 'assistant'
  | 'directory'
  | 'assignments'
  | 'email_office'
  | 'sheets'
  | 'workspace'
  | 'practice'
  | 'regulatory';

interface AiWorkforceCommandCenterProps {
  state: AppState;
  currentUser: AppUser | null;
  fullPage?: boolean;
  initialTab?: AiCommandCenterTab;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  onBackToDashboard?: () => void;
  onOpenSuite?: (suite: ManagedSuiteId, subTab?: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface MasterChatMessage {
  id: string;
  role: 'user' | 'assistant';
  timestamp: string;
  clientCode: string;
  fy: string;
  text: string;
  assignmentId?: string;
  dispatchedDepartments?: string[];
  exceptionsCount?: number;
  tracesCount?: number;
}

interface DirectoryCardDef {
  id: string;
  deptCode?: AiDepartmentCode;
  title: string;
  subtitle: string;
  linkedSuiteId: ManagedSuiteId | 'cross_suite';
  defaultPrompt: string;
  specialTab?: AiCommandCenterTab;
}

const DIRECTORY_CATALOG: DirectoryCardDef[] = [
  {
    id: 'income_tax',
    deptCode: 'A_INCOME_TAX',
    title: 'Income Tax AI',
    subtitle: 'Income computation, Old vs New regime, Sec 234A/B/C, ITR reconciliation & 1961/2025 comparison.',
    linkedSuiteId: 'incometax',
    defaultPrompt: 'Evaluate Income Tax computation, Old vs New regime comparison, Sec 234A/B/C interest, and ITR reconciliation.',
  },
  {
    id: 'gst',
    deptCode: 'B_GST',
    title: 'GST AI',
    subtitle: 'GSTR-1/2B/3B reconciliation, ITC eligibility, Rule 36(4)/42/88A & E-Invoice verification.',
    linkedSuiteId: 'gst',
    defaultPrompt: 'Run GST GSTR-1 vs 3B vs 2B reconciliation, ITC eligibility check, and turnover verification.',
  },
  {
    id: 'tds',
    deptCode: 'C_TDS_TCS',
    title: 'TDS/TCS AI',
    subtitle: 'Section/clause-wise rate checks, 24Q/26Q/27Q/27EQ challan verification & FVU control.',
    linkedSuiteId: 'tds',
    defaultPrompt: 'Run TDS/TCS 24Q/26Q/27Q scrutiny, challan matching, and short-deduction default checks.',
  },
  {
    id: 'tax_audit',
    deptCode: 'D_TAX_AUDIT',
    title: 'Tax Audit AI',
    subtitle: 'Sec 44AB 5% cash threshold test, Form 3CD / Form 26 clauses, Sec 43B(h) MSME & 40A(3).',
    linkedSuiteId: 'audit',
    defaultPrompt: 'Run Tax Audit Sec 44AB readiness, Form 3CD / Form 26 clause verification, and 43B(h) MSME audit.',
  },
  {
    id: 'stat_audit',
    deptCode: 'E_STATUTORY_AUDIT',
    title: 'Statutory Audit AI',
    subtitle: 'ICAI SA 200–700 audit program, materiality, CARO 2020 & 23 statutory audit areas.',
    linkedSuiteId: 'audit',
    defaultPrompt: 'Execute Statutory Audit materiality checks, CARO 2020 tests, and ICAI audit working papers.',
  },
  {
    id: 'internal_audit',
    deptCode: 'F_INTERNAL_AUDIT',
    title: 'Internal Audit AI',
    subtitle: 'IFC testing, maker-checker walkthroughs, P2P / O2C controls & RPT anomaly checks.',
    linkedSuiteId: 'audit',
    defaultPrompt: 'Perform Internal Audit IFC testing, procure-to-pay & order-to-cash control walkthroughs.',
  },
  {
    id: 'accounting',
    deptCode: 'G_ACCOUNTING',
    title: 'Accounting AI',
    subtitle: '18-check Trial Balance & voucher scrutiny, BRS validation & year-end closing adjustments.',
    linkedSuiteId: 'accounting',
    defaultPrompt: 'Run Accounting Trial Balance 18-point scrutiny, voucher Dr=Cr audit, and BRS validation.',
  },
  {
    id: 'financial_statements',
    deptCode: 'G_ACCOUNTING',
    title: 'Financial Statements AI',
    subtitle: 'Schedule III Balance Sheet & P&L preparation, ratios, notes & audit assertion alignment.',
    linkedSuiteId: 'accounting',
    defaultPrompt: 'Compile and validate Schedule III Financial Statements, Balance Sheet & P&L disclosures.',
  },
  {
    id: 'doc_intel',
    deptCode: 'H_DOC_INTEL',
    title: 'Document Intelligence AI',
    subtitle: 'OCR/structured extraction for AIS, 26AS, Form 16, GSTR-2B, bank PDFs & missing doc checks.',
    linkedSuiteId: 'utilities',
    defaultPrompt: 'Inspect Client Repository documents, verify missing statutory filings, and extract key tax figures.',
  },
  {
    id: 'legal_research',
    deptCode: 'J_LEGAL_RESEARCH',
    title: 'Legal Research AI',
    subtitle: 'Period-locked CBDT, CBIC, MCA, ICAI & RBI statutory provisions (1961 Act vs 2025 Act).',
    linkedSuiteId: 'updates',
    defaultPrompt: 'Research applicable statutory sections, notifications, and 1961 vs 2025 Income-tax Act transition clauses.',
    specialTab: 'regulatory',
  },
  {
    id: 'tax_notice',
    deptCode: 'K_TAX_NOTICE',
    title: 'Tax Notice AI',
    subtitle: 'Sec 143(1)/148A/148 & CGST Sec 61/73/74 notice examination & structured reply drafting.',
    linkedSuiteId: 'cross_suite',
    defaultPrompt: 'Examine open Income Tax, GST, and TDS notices and formulate legal defense reply grounds.',
  },
  {
    id: 'fin_analysis',
    deptCode: 'I_FINANCIAL_ANALYSIS',
    title: 'Financial Analysis AI',
    subtitle: 'Predictive risk scoring, YoY variance radar, working capital & profitability diagnostics.',
    linkedSuiteId: 'mis',
    defaultPrompt: 'Generate Financial Analysis risk score, YoY margin & liquidity ratios, and anomaly radar.',
  },
  {
    id: 'erp_sync',
    deptCode: 'M_ERP_SYNC',
    title: 'Tally/Zoho/SAP Integration AI',
    subtitle: 'Two-way Tally XML, Zoho Books, SAP B1/S4HANA Trial Balance & GSTIN mapping verification.',
    linkedSuiteId: 'accounting',
    defaultPrompt: 'Inspect Tally / Zoho / SAP ERP ledger synchronization and highlight mapping variances.',
  },
  {
    id: 'practice_mgmt',
    deptCode: 'N_PRACTICE_MGMT',
    title: 'Practice Management AI',
    subtitle: 'Statutory SLA radar, overdue deadlines, workload priority & staff allocation guidance.',
    linkedSuiteId: 'cross_suite',
    defaultPrompt: 'Scan firm-wide statutory deadlines and generate partner workload allocation guidance.',
    specialTab: 'practice',
  },
  {
    id: 'quality_control',
    deptCode: 'O_QUALITY_CONTROL',
    title: 'Quality Control AI',
    subtitle: 'Calculation provenance verification, cross-suite contradiction audit & Stage-4 readiness.',
    linkedSuiteId: 'cross_suite',
    defaultPrompt: 'Run Department O Quality Control verification across open working papers and calculation traces.',
    specialTab: 'assignments',
  },
  {
    id: 'email_office',
    title: 'CA AI Office (Gmail & Outlook)',
    subtitle: 'Unified firm inbox, AI notice classification, repo attachment capture, 12-category drafts & follow-ups.',
    linkedSuiteId: 'cross_suite',
    defaultPrompt: 'Open CA AI Office Unified Email Hub.',
    specialTab: 'email_office',
  },
  {
    id: 'google_workspace',
    title: 'Google Workspace (Drive · Meet · Calendar · Slides)',
    subtitle: 'Client Drive vaults, compliance Calendar due dates, instant Google Meet spaces & Partner Review Slides.',
    linkedSuiteId: 'cross_suite',
    defaultPrompt: 'Open Google Workspace Suite Hub.',
    specialTab: 'workspace',
  },
];

const STAGE_STEPS: Array<{ key: AiApprovalStage; label: string }> = [
  { key: 'AI_PREPARATION', label: '1. AI Prep' },
  { key: 'AI_QUALITY_CHECK', label: '2. Dept O QC' },
  { key: 'PROFESSIONAL_REVIEW', label: '3. Prof. Review' },
  { key: 'FINAL_AUTHORISATION', label: '4. Partner Sign-off' },
];

const QUICK_INSTRUCTIONS = [
  {
    label: 'Full Tax Audit, Accounting & GST Check',
    text: 'Run full Tax Audit Sec 44AB readiness, Accounting TB scrutiny, and GST 2B/3B turnover reconciliation.',
  },
  {
    label: 'Income Tax Regime & Advance Tax',
    text: 'Evaluate Income Tax Old vs New regime comparison, Sec 234A/B/C interest, and ITR reconciliation.',
  },
  {
    label: 'Corporate Tax, MAT & MCA Filings',
    text: 'Audit Corporate Tax MAT vs 115BAA and pending MCA ROC AOC-4 / MGT-7 filings.',
  },
  {
    label: 'Notice Defense & TDS Reconciliation',
    text: 'Examine open Tax/GST notices and reconcile TDS 24Q/26Q/27Q defaults.',
  },
];

function downloadBase64File(fileName: string, mimeType: string, base64Content: string) {
  const byteChars = atob(base64Content);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i += 1) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function readFileAsDocInput(file: File): Promise<DocIntelFileInput> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = typeof reader.result === 'string' ? reader.result : '';
      const base64Data = resultStr.includes(',') ? resultStr.split(',')[1] : resultStr;
      resolve({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
      });
    };
    reader.onerror = () =>
      resolve({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
      });
    reader.readAsDataURL(file);
  });
}

export const AiWorkforceCommandCenter: React.FC<AiWorkforceCommandCenterProps> = ({
  state,
  currentUser,
  fullPage = false,
  initialTab = 'practice_manager',
  onMutateState,
  onBackToDashboard,
  onOpenSuite,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<AiCommandCenterTab>(initialTab);
  const docUploadRef = useRef<HTMLInputElement>(null);

  const allowedClientScope = useMemo(
    () => resolveEffectiveAllowedClientCodes(currentUser, state),
    [currentUser, state]
  );

  const scopedClients = useMemo(
    () =>
      (state.clients || []).filter(
        (c) =>
          !c.archived &&
          (allowedClientScope === 'ALL' ||
            allowedClientScope.has(String(c.code || '').trim().toUpperCase()))
      ),
    [state.clients, allowedClientScope]
  );

  const [clientCode, setClientCode] = useState<string>(
    () => state.ui.client || scopedClients[0]?.code || (isAdminUser(currentUser) ? 'GENERAL' : '')
  );
  const [fy, setFy] = useState<string>(() => state.ui.fy || '2026-27');
  const [selectedTopDept, setSelectedTopDept] = useState<AiDepartmentCode | 'AUTO'>('AUTO');
  const [instruction, setInstruction] = useState<string>(QUICK_INSTRUCTIONS[0].text);
  const [selectedDepts, setSelectedDepts] = useState<AiDepartmentCode[]>([]);
  const [dispatching, setDispatching] = useState(false);

  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [lastDocIntelReport, setLastDocIntelReport] = useState<DocIntelBatchReport | null>(null);

  const [chatHistory, setChatHistory] = useState<MasterChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      timestamp: new Date().toISOString(),
      clientCode: state.ui.client || 'GENERAL',
      fy: state.ui.fy || '2026-27',
      text: 'CA360 Master AI Agent ready. Select a client and Financial/Tax Year above, upload supporting files if needed, or instruct any specialist department below.',
    },
  ]);

  const [workforceMeta, setWorkforceMeta] = useState<{
    geminiConfigured: boolean;
    jobsToday: number;
    dailyJobLimit: number;
  } | null>(null);

  const [assignments, setAssignments] = useState<AiAssignment[]>([]);
  const [activeMasterResult, setActiveMasterResult] = useState<MasterOrchestrationResult | null>(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const [detailData, setDetailData] = useState<{
    assignment: AiAssignment;
    approvalGate: AiApprovalGate | null;
    workingPapers: AiWorkingPaper[];
    exceptions: AiAuditException[];
    traces: CalculationTrace[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [stageNotes, setStageNotes] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [traceModal, setTraceModal] = useState<CalculationTrace | null>(null);

  // Assignment Dashboard Filters
  const [filterClient, setFilterClient] = useState<string>('');
  const [filterDept, setFilterDept] = useState<string>('');
  const [filterStaff, setFilterStaff] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  // Practice SLA Radar (Dept N)
  const [practiceReport, setPracticeReport] = useState<DeptNPracticeSummaryReport | null>(null);
  const [practiceBusy, setPracticeBusy] = useState(false);

  // Regulatory Intel (Dept J)
  const [regQuery, setRegQuery] = useState('Sec 44AB Tax Year Form 26 saving clause');
  const [regAuthority, setRegAuthority] = useState('ALL');
  const [regReport, setRegReport] = useState<DeptJRegulatoryIntelReport | null>(null);
  const [regBusy, setRegBusy] = useState(false);
  const [syncingAiCloud, setSyncingAiCloud] = useState(false);

  const access = useMemo(() => resolveUserAiWorkforceAccess(currentUser), [currentUser]);
  const userIsAdmin = isAdminUser(currentUser);
  const computedAyOrTy = fy === '2026-27' ? 'TY 2026-27 (IT Act, 2025)' : `AY ${ayOf(fy)} (IT Act, 1961)`;

  const loadAssignmentsAndStatus = async () => {
    const [statusRes, listRes] = await Promise.all([
      fetchAiWorkforceStatusApi(),
      fetchAiAssignmentsApi({ fy }),
    ]);
    if (statusRes.success) {
      setWorkforceMeta({
        geminiConfigured: Boolean(statusRes.geminiConfigured),
        jobsToday: statusRes.quotaUsage?.jobsToday || 0,
        dailyJobLimit: statusRes.userAccess?.dailyJobLimit || access.dailyJobLimit,
      });
    }
    if (listRes.success && Array.isArray(listRes.assignments)) {
      setAssignments(listRes.assignments);
      if (!selectedAssignmentId && listRes.assignments.length > 0) {
        setSelectedAssignmentId(listRes.assignments[0].id);
      }
    }
  };

  useEffect(() => {
    void loadAssignmentsAndStatus();
  }, [fy]);

  useEffect(() => {
    if (!selectedAssignmentId) {
      setDetailData(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetchAiAssignmentDetailApi(selectedAssignmentId).then((res) => {
      if (cancelled) return;
      setDetailLoading(false);
      if (res.success && res.assignment) {
        setDetailData({
          assignment: res.assignment,
          approvalGate: res.approvalGate || null,
          workingPapers: res.workingPapers || [],
          exceptions: res.exceptions || [],
          traces: res.traces || [],
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedAssignmentId]);

  const assignmentMetrics = useMemo(() => {
    const total = assignments.length;
    const completed = assignments.filter(
      (a) => a.status === 'Approved' || a.status === 'Awaiting Human Review'
    ).length;
    const inProgress = assignments.filter(
      (a) => a.status === 'Queued' || a.status === 'Running' || a.status === 'Quality Check'
    ).length;
    const pendingInfo = assignments.filter((a) => (a.missingInformation?.length || 0) > 0).length;
    const awaitingCaReview = assignments.filter(
      (a) => a.status === 'Awaiting Human Review'
    ).length;
    const approved = assignments.filter((a) => a.status === 'Approved').length;
    const failed = assignments.filter(
      (a) => a.status === 'Blocked' || a.status === 'Rejected'
    ).length;
    return { total, completed, inProgress, pendingInfo, awaitingCaReview, approved, failed };
  }, [assignments]);

  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (filterClient && a.clientCode !== filterClient) return false;
      if (filterDept && !a.departmentsDispatched.includes(filterDept as AiDepartmentCode)) return false;
      if (filterStaff && a.requestedByUserId !== filterStaff) return false;
      if (filterStatus) {
        if (filterStatus === 'Pending Info') {
          if ((a.missingInformation?.length || 0) === 0) return false;
        } else if (a.status !== filterStatus) {
          return false;
        }
      }
      return true;
    });
  }, [assignments, filterClient, filterDept, filterStaff, filterStatus]);

  const dispatchMasterTask = async (
    promptText: string,
    explicitDepts?: AiDepartmentCode[]
  ) => {
    if (!clientCode) {
      onNotify?.('Select an authorized client first.', 'warning');
      return;
    }
    if (!promptText.trim()) {
      onNotify?.('Enter an instruction for the Master AI Agent.', 'warning');
      return;
    }

    const reqDepts =
      explicitDepts && explicitDepts.length > 0
        ? explicitDepts
        : selectedDepts.length > 0
        ? selectedDepts
        : selectedTopDept !== 'AUTO'
        ? [selectedTopDept]
        : undefined;

    setChatHistory((prev) => [
      ...prev,
      {
        id: `usr-${Date.now()}`,
        role: 'user',
        timestamp: new Date().toISOString(),
        clientCode,
        fy,
        text: promptText.trim(),
      },
    ]);

    setDispatching(true);
    const res = await runMasterOrchestratorApi({
      clientCode,
      fy,
      instruction: promptText.trim(),
      requestedDepartments: reqDepts,
      runQualityControl: true,
    });
    setDispatching(false);

    if (!res.success || !res.result) {
      onNotify?.(res.error || 'Master AI orchestration blocked or failed.', 'error');
      setChatHistory((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          clientCode,
          fy,
          text: `Task execution stopped: ${res.error || 'Access / validation blocked.'}`,
        },
      ]);
      return;
    }

    setActiveMasterResult(res.result);
    setSelectedAssignmentId(res.result.assignment.id);
    setChatHistory((prev) => [
      ...prev,
      {
        id: `ast-${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        clientCode,
        fy,
        text:
          res.result!.consolidatedReportMarkdown ||
          `Coordinated ${res.result!.dispatchedDepartments.length} specialist agent(s) for ${clientCode} (${fy}). Working papers compiled and queued for review.`,
        assignmentId: res.result!.assignment.id,
        dispatchedDepartments: res.result!.assignment.departmentsDispatched,
        exceptionsCount: res.result!.totalExceptionsCount,
        tracesCount: res.result!.totalCalculationTracesCount,
      },
    ]);

    onNotify?.(
      `Master AI dispatched ${res.result.assignment.departmentsDispatched.length} specialist(s) for ${clientCode} (FY ${fy}).`,
      'success'
    );
    await loadAssignmentsAndStatus();
  };

  const handleDispatchMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    await dispatchMasterTask(instruction);
  };

  const handleUploadDocumentsBatch = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingDocs(true);
    try {
      const { items, skipped } = await unpackSuiteFiles(files, { unpackZip: true });
      for (const s of skipped) {
        onNotify?.(`Skipped ${s.fileName}: ${s.reason}`, 'warning');
      }
      if (items.length === 0) return;

      const vaultIds = await Promise.all(
        items.map(async (it) => {
          try {
            const vRes = await uploadFileToServerVault({
              fileName: it.originalFileName,
              mimeType: it.mimeType,
              bytes: it.bytes,
              suite: 'Common',
              clientCode: clientCode && clientCode !== 'GENERAL' ? clientCode : 'GENERAL',
              fy: fy || '2026-27',
              remarks: 'CA360 AI Workforce Uploader',
            });
            return vRes.ok ? vRes.meta?.fileId : undefined;
          } catch {
            return undefined;
          }
        })
      );

      onMutateState?.((prev) => {
        let next = prev;
        items.forEach((it, idx) => {
          next = registerRecognizedUploadIntoState(next, {
            fileName: it.originalFileName,
            mimeType: it.mimeType,
            bytes: it.bytes,
            sha256Hash: it.sha256Hash,
            serverFileId: vaultIds[idx],
            originSuiteId: 'utilities',
            sourceUploader: 'CA360 AI Workforce Uploader',
            clientCodeHint: clientCode && clientCode !== 'GENERAL' ? clientCode : undefined,
            fyHint: fy,
            actorName: currentUser?.name,
            actorUserId: currentUser?.id,
          }).nextState;
        });
        return next;
      });

      if (!clientCode || clientCode === 'GENERAL') {
        onNotify?.(
          `Recognized & archived ${items.length} file(s) into Master Repository & Client Master. Select a specific client to also run Dept H examination.`,
          'info'
        );
        return;
      }

      let totalAnalyzed = 0;
      let latestReport: DocIntelBatchReport | null = null;
      for (let offset = 0; offset < items.length; offset += 8) {
        const chunk = items.slice(offset, offset + 8).map((it) => it.file);
        const parsedFiles = await Promise.all(chunk.map(readFileAsDocInput));
        const res = await runDeptHBatchExaminationApi({
          clientCode,
          fy,
          files: parsedFiles,
          allowAiOcr: true,
        });
        if (!res.success || !res.report) {
          onNotify?.(res.error || 'Document Intelligence inspection failed.', 'error');
          return;
        }
        totalAnalyzed += res.report.filesAnalyzed;
        latestReport = latestReport
          ? {
              ...res.report,
              filesAnalyzed: totalAnalyzed,
              results: [...latestReport.results, ...res.report.results],
            }
          : res.report;
      }

      if (latestReport) {
        setLastDocIntelReport(latestReport);
        setChatHistory((prev) => [
          ...prev,
          {
            id: `doc-${Date.now()}`,
            role: 'assistant',
            timestamp: new Date().toISOString(),
            clientCode,
            fy,
            text: `Document Intelligence AI scanned ${latestReport!.filesAnalyzed} file(s) for ${clientCode} (FY ${fy}). Classified ${latestReport!.results.length} document(s); Missing statutory checklists flagged: ${latestReport!.missingSummary.missingMandatory}.`,
          },
        ]);
        onNotify?.(`Examined ${latestReport.filesAnalyzed} document(s) via Dept H Document Intelligence.`, 'success');
      }
    } finally {
      setUploadingDocs(false);
    }
  };

  const refreshSelectedDetail = async (id: string) => {
    const res = await fetchAiAssignmentDetailApi(id);
    if (res.success && res.assignment) {
      setDetailData({
        assignment: res.assignment,
        approvalGate: res.approvalGate || null,
        workingPapers: res.workingPapers || [],
        exceptions: res.exceptions || [],
        traces: res.traces || [],
      });
    }
    await loadAssignmentsAndStatus();
  };

  const handleRunQc = async () => {
    if (!detailData) return;
    setBusyAction('qc');
    const res = await runDeptOQualityCheckApi({ assignmentId: detailData.assignment.id });
    setBusyAction(null);
    if (!res.success || !res.report) {
      onNotify?.(res.error || 'Dept O Quality Control failed.', 'error');
      return;
    }
    onNotify?.(
      res.report.passed
        ? `Dept O Quality Control PASSED (${res.report.tracesValidatedCount} traces validated).`
        : `Dept O Quality Control BLOCKED: ${res.report.blockers[0] || 'Check open exceptions.'}`,
      res.report.passed ? 'success' : 'warning'
    );
    await refreshSelectedDetail(detailData.assignment.id);
  };

  const handleStageTransition = async (
    targetStage: AiApprovalStage,
    decision: 'Approved' | 'Rejected' = 'Approved'
  ) => {
    if (!detailData) return;
    setBusyAction(targetStage);
    const res = await transitionAssignmentStageApi({
      assignmentId: detailData.assignment.id,
      targetStage,
      notes: stageNotes.trim(),
      decision,
    });
    setBusyAction(null);
    if (!res.success || !res.result) {
      onNotify?.(res.error || 'Stage transition rejected.', 'error');
      return;
    }
    setStageNotes('');
    onNotify?.(
      `Stage updated: ${res.result.previousStage} -> ${res.result.newStage} (${res.result.decision}).`,
      res.result.decision === 'Rejected' ? 'warning' : 'success'
    );
    await refreshSelectedDetail(detailData.assignment.id);
  };

  const handleResolveException = async (exId: string, status: AiAuditException['resolutionStatus']) => {
    if (!detailData) return;
    setBusyAction(exId);
    const res = await resolveAiExceptionApi({
      exceptionId: exId,
      resolutionStatus: status,
      resolutionNote: `Updated via CA360 AI Workforce Command Center (${status}).`,
    });
    setBusyAction(null);
    if (!res.success) {
      onNotify?.(res.error || 'Failed to update exception.', 'error');
      return;
    }
    onNotify?.(`Exception marked ${status}.`, 'info');
    await refreshSelectedDetail(detailData.assignment.id);
  };

  const handleExportWorkingPaper = async (wpId: string, format: 'xlsx' | 'docx' | 'json') => {
    setBusyAction(`exp-${wpId}-${format}`);
    const res = await exportAiWorkingPaperApi({ workingPaperId: wpId, format });
    setBusyAction(null);
    if (!res.success || !res.exportPack) {
      onNotify?.(res.error || 'Working paper export failed.', 'error');
      return;
    }
    downloadBase64File(
      res.exportPack.fileName,
      res.exportPack.mimeType,
      res.exportPack.base64Content
    );
    onNotify?.(
      `Downloaded ${res.exportPack.fileName} (${res.exportPack.isWatermarkDraft ? 'DRAFT Watermark' : 'PARTNER AUTHORISED'}).`,
      'success'
    );
  };

  const handleRunPracticeMgmt = async () => {
    setPracticeBusy(true);
    const res = await runDeptNPracticeMgmtApi({ fy });
    setPracticeBusy(false);
    if (!res.success || !res.report) {
      onNotify?.(res.error || 'Practice SLA scan failed.', 'error');
      return;
    }
    setPracticeReport(res.report);
  };

  const handleRunRegulatoryIntel = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegBusy(true);
    const res = await runDeptJRegulatoryIntelApi({
      clientCode: clientCode || 'GENERAL',
      fy,
      query: regQuery.trim(),
      authorityFilter: regAuthority,
      includeAiSummary: true,
    });
    setRegBusy(false);
    if (!res.success || !res.report) {
      onNotify?.(res.error || 'Regulatory research failed.', 'error');
      return;
    }
    setRegReport(res.report);
  };

  const handleSyncAiCloud = async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      onNotify?.(
        'Open Common Utilities → Firebase Cloud Sync and sign in with Google first to push AI Workforce data to Cloud.',
        'warning'
      );
      return;
    }
    setSyncingAiCloud(true);
    try {
      const res = await syncLiveAiWorkforceToCloud({
        firmName: state.firm?.name || 'TaxMaster Pro Practice',
        actorName: currentUser?.name || auth.currentUser.displayName || 'Partner',
        policyOverride: state.aiWorkforcePolicy || null,
      });
      onNotify?.(
        `AI Workforce Cloud Synced: ${res.syncedAssignments} assignments, ${res.syncedWorkingPapers} working papers, ${res.syncedExceptions} exceptions, ${res.syncedCalcTraces} traces.`,
        'success'
      );
    } catch (err: any) {
      onNotify?.(err?.message || 'AI Workforce Cloud Sync failed.', 'error');
    } finally {
      setSyncingAiCloud(false);
    }
  };

  if (!access.enabled) {
    return (
      <div className="p-5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2">
        <div className="font-bold flex items-center gap-1.5 text-sm">
          <AlertTriangle className="w-4 h-4 text-[#881337]" /> CA360 AI Workforce Access Disabled
        </div>
        <p>
          Your operator profile currently has AI Workforce access disabled. Request enablement from the Practice Administrator in Common Utilities → Admin Governance Centre → AI Workforce RBAC.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* FULL-PAGE ENTERPRISE COMMAND HEADER + SELECTORS */}
      {fullPage && (
        <div className="rounded-2xl border border-[#0f2145]/20 bg-white shadow-xs overflow-hidden">
          <div className="bg-gradient-to-r from-[#0f2145] via-[#152d5c] to-[#881337] px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-[#f5d061]/45 flex items-center justify-center shrink-0">
                <BrainCircuit className="w-5 h-5 text-[#f5d061]" />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-2">
                  <span>CA360 AI WORKFORCE COMMAND CENTRE</span>
                </h1>
                <p className="text-[11px] text-blue-100">
                  Autonomous Chartered Accountant &amp; Tax Audit Multi-Agent Practice Hub · Strict Client &amp; RBAC Isolation
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {workforceMeta && (
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/20 text-[11px] font-mono">
                  L{access.maxAutonomyLevel} · Quota {workforceMeta.jobsToday}/{workforceMeta.dailyJobLimit}
                </span>
              )}
              <button
                type="button"
                disabled={syncingAiCloud}
                onClick={() => void handleSyncAiCloud()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                {syncingAiCloud ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f5d061]" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5 text-[#f5d061]" />
                )}
                <span>{syncingAiCloud ? 'Syncing AI Cloud...' : 'Sync AI Cloud'}</span>
              </button>
              {onOpenSuite && (
                <button
                  type="button"
                  onClick={() => onOpenSuite('utilities', 'vault')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#f5d061]" /> Client Vault
                </button>
              )}
              {onBackToDashboard && (
                <button
                  type="button"
                  onClick={onBackToDashboard}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#0f2145] hover:bg-slate-100 text-[11px] font-bold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
                </button>
              )}
            </div>
          </div>

          {/* Client, FY, AY/TY, AI Department, Upload & Assign Bar */}
          <div className="p-4 bg-slate-50/70 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
            <label className="flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-bold text-[#0f2145]">Select Client (Authorized Scope)</span>
              <select
                value={clientCode}
                onChange={(e) => setClientCode(e.target.value)}
                className="border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold text-slate-900"
              >
                {userIsAdmin && <option value="GENERAL">GENERAL (Authorized Firm Portfolio)</option>}
                {scopedClients.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-[#0f2145]">Financial Year</span>
              <select
                value={fy}
                onChange={(e) => setFy(e.target.value)}
                className="border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold text-slate-900"
              >
                <option value="2025-26">FY 2025-26</option>
                <option value="2026-27">FY 2026-27</option>
              </select>
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-[#0f2145]">Assessment / Tax Year</span>
              <div className="border border-slate-200 rounded-lg px-2.5 py-2 bg-slate-100 font-mono text-[11px] font-bold text-[#881337] truncate">
                {computedAyOrTy}
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-[#0f2145]">AI Department</span>
              <select
                value={selectedTopDept}
                onChange={(e) => setSelectedTopDept(e.target.value as AiDepartmentCode | 'AUTO')}
                className="border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold text-slate-900"
              >
                <option value="AUTO">Master Auto-Router (Recommended)</option>
                {AI_WORKFORCE_DEPARTMENTS.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.letter}. {d.shortTitle}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-1.5">
              <input
                ref={docUploadRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleUploadDocumentsBatch(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploadingDocs}
                onClick={() => docUploadRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold cursor-pointer disabled:opacity-50"
                title="Upload supporting PDF/Excel/JSON/XML for AI Doc Intel"
              >
                {uploadingDocs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>Upload</span>
              </button>
              <button
                type="button"
                disabled={dispatching}
                onClick={() => {
                  setActiveTab('assistant');
                  void dispatchMasterTask(instruction);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 text-[#f5d061]" />
                <span>Assign Task</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'practice_manager' as const, label: 'Central AI Practice Manager', icon: <Briefcase className="w-3.5 h-3.5 text-[#d4af37]" /> },
            { id: 'assistant' as const, label: 'Master AI Assistant', icon: <Bot className="w-3.5 h-3.5" /> },
            { id: 'directory' as const, label: 'AI Department Directory (16)', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
            { id: 'assignments' as const, label: `AI Working Papers (${assignments.length})`, icon: <ListChecks className="w-3.5 h-3.5" /> },
            { id: 'email_office' as const, label: 'CA AI Office (Gmail & Outlook)', icon: <Mail className="w-3.5 h-3.5" /> },
            { id: 'sheets' as const, label: 'Google Sheets Sync', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
            { id: 'workspace' as const, label: 'Google Workspace (Drive · Meet · Calendar · Slides)', icon: <HardDrive className="w-3.5 h-3.5" /> },
            { id: 'practice' as const, label: 'Dept N Practice & SLA', icon: <Layers className="w-3.5 h-3.5" /> },
            { id: 'regulatory' as const, label: 'Dept J Regulatory Intel', icon: <Scale className="w-3.5 h-3.5" /> },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setActiveTab(m.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                activeTab === m.id
                  ? 'bg-[#0f2145] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          ))}
        </div>

        {!fullPage && (
          <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500">
            <span>Level {access.maxAutonomyLevel}</span>
            {workforceMeta && (
              <span>
                Quota: {workforceMeta.jobsToday}/{workforceMeta.dailyJobLimit} today
              </span>
            )}
          </div>
        )}
      </div>

      {/* VIEW 0: CENTRAL AI PRACTICE MANAGER (12 ENTERPRISE PANELS) */}
      {activeTab === 'practice_manager' && (
        <CentralPracticeManagerPanel
          state={state}
          currentUser={currentUser}
          onMutateState={onMutateState}
          onOpenSuite={onOpenSuite}
          onDispatchToAiDepartment={(cCode, targetFy, prompt) => {
            setClientCode(cCode);
            setFy(targetFy);
            setInstruction(prompt);
            setActiveTab('assistant');
          }}
          onNotify={onNotify}
        />
      )}

      {/* VIEW 1: MASTER AI ASSISTANT */}
      {activeTab === 'assistant' && (
        <div className="space-y-4">
          {lastDocIntelReport && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-1.5">
              <div className="font-bold text-[#0f2145] flex items-center justify-between">
                <span>
                  Document Intelligence Scan ({lastDocIntelReport.clientCode} · {lastDocIntelReport.fy})
                </span>
                <button
                  type="button"
                  onClick={() => setLastDocIntelReport(null)}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-[11px] text-slate-700">
                Scanned {lastDocIntelReport.filesAnalyzed} file(s) · Classified{' '}
                {lastDocIntelReport.results.length} · Missing documents flagged:{' '}
                <strong>{lastDocIntelReport.missingSummary.missingMandatory}</strong>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Conversational Transcript + Prompt Dispatcher */}
            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white flex flex-col overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="font-black text-[#0f2145] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#881337]" />
                  <span>Master AI Conversation &amp; Task Dispatcher</span>
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  {fy === '2025-26' ? 'IT Act, 1961' : 'IT Act, 2025'}
                </span>
              </div>

              <div className="p-4 space-y-3 bg-slate-50/30">
                {chatHistory.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3 space-y-1.5 ${
                      msg.role === 'user'
                        ? 'bg-[#0f2145] text-white ml-8'
                        : 'bg-white border border-slate-200 text-slate-800 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] opacity-80 font-mono">
                      <span>
                        {msg.role === 'user' ? 'CA / Partner Instruction' : 'CA360 Master AI Agent'} · {msg.clientCode} ({msg.fy})
                      </span>
                      <span>{new Date(msg.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                    {msg.assignmentId && (
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAssignmentId(msg.assignmentId!);
                            setActiveTab('assignments');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#eef3fa] text-[#0f2145] font-bold text-[11px] cursor-pointer"
                        >
                          Inspect Working Papers ({msg.tracesCount || 0} traces · {msg.exceptionsCount || 0} findings)
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={handleDispatchMaster} className="p-4 border-t border-slate-200 bg-white space-y-3">
                {!fullPage && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      value={clientCode}
                      onChange={(e) => setClientCode(e.target.value)}
                      className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold"
                    >
                      {userIsAdmin && <option value="GENERAL">GENERAL (Firm Portfolio)</option>}
                      {scopedClients.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={fy}
                      onChange={(e) => setFy(e.target.value)}
                      className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold"
                    >
                      <option value="2025-26">FY 2025-26 (IT Act, 1961)</option>
                      <option value="2026-27">TY 2026-27 (IT Act, 2025)</option>
                    </select>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_INSTRUCTIONS.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => setInstruction(q.text)}
                      className="px-2 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                    >
                      + {q.label}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder="Give natural-language CA instructions (e.g., Audit FY 2026-27 GSTR-2B mismatches, check Sec 43B(h) MSME compliance, and compile working papers)..."
                  className="w-full border border-slate-300 rounded-lg p-2.5"
                />

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-slate-600">
                    Optional Specialist Pinning (leave empty for automatic Master Agent routing):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {AI_WORKFORCE_DEPARTMENTS.filter(
                      (d) => !['O_QUALITY_CONTROL', 'N_PRACTICE_MGMT', 'H_DOC_INTEL'].includes(d.code)
                    ).map((d) => {
                      const allowed = isUserAuthorizedForAiDepartment(currentUser, d.code);
                      const active = selectedDepts.includes(d.code);
                      return (
                        <button
                          key={d.code}
                          type="button"
                          disabled={!allowed}
                          onClick={() =>
                            setSelectedDepts((prev) =>
                              prev.includes(d.code) ? prev.filter((x) => x !== d.code) : [...prev, d.code]
                            )
                          }
                          className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer disabled:opacity-40 ${
                            active
                              ? 'bg-[#881337] text-white border-[#881337]'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {d.letter}. {d.shortTitle}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={dispatching}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {dispatching ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f5d061]" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-[#f5d061]" />
                    )}
                    <span>{dispatching ? 'Coordinating Agents...' : 'Dispatch Master AI Workforce'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Right Column: Live Summary + Active Master Output */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="font-bold text-[#0f2145] flex items-center justify-between">
                  <span>Live Assignment Snapshot ({fy})</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('assignments')}
                    className="text-[11px] font-bold text-[#881337] hover:underline cursor-pointer"
                  >
                    Open Full Dashboard →
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { label: 'Total', val: assignmentMetrics.total },
                    { label: 'Awaiting CA', val: assignmentMetrics.awaitingCaReview },
                    { label: 'Approved', val: assignmentMetrics.approved },
                    { label: 'Pending Info', val: assignmentMetrics.pendingInfo },
                  ].map((k) => (
                    <div key={k.label} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10.5px] text-slate-500">{k.label}</div>
                      <div className="text-base font-black text-[#0f2145] tabular-nums">{k.val}</div>
                    </div>
                  ))}
                </div>
              </div>

              {activeMasterResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                  <div className="font-bold text-emerald-950 flex items-center justify-between">
                    <span>Latest Consolidated Execution</span>
                    <span className="font-mono text-[11px]">
                      {activeMasterResult.totalCalculationTracesCount} traces · {activeMasterResult.totalExceptionsCount} flags
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-900">
                    Dispatched: {activeMasterResult.dispatchedDepartments.join(', ')}
                  </div>
                  {activeMasterResult.crossSuiteConflicts.length > 0 && (
                    <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                      <div className="font-bold text-[11px]">Cross-Suite Contradictions Flagged:</div>
                      {activeMasterResult.crossSuiteConflicts.map((c, idx) => (
                        <div key={idx} className="text-[11px]">• {c}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="font-bold text-[#0f2145]">Quick Specialist Launchers</div>
                <div className="grid grid-cols-2 gap-2">
                  {DIRECTORY_CATALOG.slice(0, 6).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setInstruction(item.defaultPrompt);
                        if (item.deptCode) setSelectedDepts([item.deptCode]);
                      }}
                      className="p-2.5 rounded-lg border border-slate-200 hover:border-[#0f2145]/40 hover:bg-slate-50 text-left cursor-pointer"
                    >
                      <div className="font-bold text-[#0f2145] truncate">{item.title}</div>
                      <div className="text-[10.5px] text-slate-500 truncate">{item.subtitle}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: AI DEPARTMENT DIRECTORY (ALL 16 DEPARTMENTS) */}
      {activeTab === 'directory' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-black text-sm text-[#0f2145]">
                Specialized CA360 AI Department Directory
              </h2>
              <p className="text-[11px] text-slate-500">
                Each department operates strictly on authorized client records with automatic Working Paper compilation &amp; Human CA sign-off gates.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {DIRECTORY_CATALOG.map((card) => {
              const allowed = card.deptCode
                ? isUserAuthorizedForAiDepartment(currentUser, card.deptCode)
                : true;
              return (
                <div
                  key={card.id}
                  className={`rounded-xl border p-4 bg-white flex flex-col justify-between gap-3 ${
                    allowed ? 'border-slate-200' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-[#0f2145] text-[13px]">{card.title}</span>
                      <span className="text-[10px] font-mono uppercase text-slate-400">
                        {card.linkedSuiteId.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{card.subtitle}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={!allowed}
                      onClick={() => {
                        if (card.specialTab) {
                          setActiveTab(card.specialTab);
                          return;
                        }
                        if (card.deptCode) setSelectedDepts([card.deptCode]);
                        setInstruction(card.defaultPrompt);
                        setActiveTab('assistant');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white font-bold text-[11px] cursor-pointer disabled:opacity-40"
                    >
                      <span>{card.specialTab ? 'Open Workspace' : 'Assign AI Task'}</span>
                      <ArrowRight className="w-3 h-3 text-[#f5d061]" />
                    </button>
                    {onOpenSuite && card.linkedSuiteId !== 'cross_suite' && (
                      <button
                        type="button"
                        onClick={() => onOpenSuite(card.linkedSuiteId as ManagedSuiteId)}
                        className="text-[11px] font-bold text-[#881337] hover:underline cursor-pointer"
                      >
                        Suite →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: AI ASSIGNMENT DASHBOARD (7 KPI METRICS + FILTERS + PIPELINE) */}
      {activeTab === 'assignments' && (
        <div className="space-y-4">
          {/* Exact 7 AI Assignment Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {[
              { label: 'Total Assignments', val: assignmentMetrics.total, tone: 'text-[#0f2145]' },
              { label: 'Completed', val: assignmentMetrics.completed, tone: 'text-emerald-700' },
              { label: 'In Progress', val: assignmentMetrics.inProgress, tone: 'text-indigo-700' },
              { label: 'Pending Info', val: assignmentMetrics.pendingInfo, tone: 'text-amber-700' },
              { label: 'Awaiting CA Review', val: assignmentMetrics.awaitingCaReview, tone: 'text-[#881337]' },
              { label: 'Approved', val: assignmentMetrics.approved, tone: 'text-emerald-800' },
              { label: 'Failed / Blocked', val: assignmentMetrics.failed, tone: 'text-rose-700' },
            ].map((m) => (
              <div key={m.label} className="p-3 rounded-xl border border-slate-200 bg-white">
                <div className="text-[10.5px] text-slate-500 truncate">{m.label}</div>
                <div className={`text-lg font-black tabular-nums ${m.tone}`}>{m.val}</div>
              </div>
            ))}
          </div>

          {/* Dashboard Filters */}
          <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-wrap items-center gap-2">
            <select
              value={filterClient}
              onChange={(e) => setFilterClient(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <option value="">All Clients</option>
              {scopedClients.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            <select
              value={filterDept}
              onChange={(e) => setFilterDept(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <option value="">All AI Departments</option>
              {AI_WORKFORCE_DEPARTMENTS.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.letter}. {d.shortTitle}
                </option>
              ))}
            </select>
            <select
              value={filterStaff}
              onChange={(e) => setFilterStaff(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <option value="">All Assigned Staff</option>
              {(state.appUsers || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <option value="">All Statuses</option>
              <option value="Queued">Queued</option>
              <option value="Running">Running</option>
              <option value="Quality Check">Quality Check</option>
              <option value="Awaiting Human Review">Awaiting CA Review</option>
              <option value="Approved">Approved</option>
              <option value="Pending Info">Pending Information</option>
              <option value="Blocked">Failed / Blocked</option>
              <option value="Rejected">Rejected</option>
            </select>
            {(filterClient || filterDept || filterStaff || filterStatus) && (
              <button
                type="button"
                onClick={() => {
                  setFilterClient('');
                  setFilterDept('');
                  setFilterStaff('');
                  setFilterStatus('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>

          {/* Engagement Queue & Active Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Assignment List */}
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-[#0f2145] flex items-center justify-between">
                <span>AI Engagements ({filteredAssignments.length})</span>
              </div>
              <div className="divide-y divide-slate-200">
                {filteredAssignments.length === 0 && (
                  <div className="p-4 text-slate-500 text-center">
                    No AI engagements match your filter for FY {fy}.
                  </div>
                )}
                {filteredAssignments.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAssignmentId(a.id)}
                    className={`w-full text-left p-3 hover:bg-slate-50 cursor-pointer space-y-1 ${
                      selectedAssignmentId === a.id
                        ? 'bg-[#eef3fa] border-l-4 border-l-[#0f2145]'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[#0f2145] truncate">
                        {a.clientCode} · {a.fy}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          a.status === 'Approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : a.status === 'Blocked' || a.status === 'Rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {a.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 line-clamp-2">{a.instruction}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      Stage: {a.approvalStage} · By: {a.requestedByUserName}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Detail Inspector, 4-Stage Pipeline & Working Paper Export */}
            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              {detailLoading && (
                <div className="py-10 text-center text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading engagement working papers...
                </div>
              )}

              {!detailLoading && !detailData && (
                <div className="py-10 text-center text-slate-500">
                  Select an AI engagement on the left or dispatch a new Master AI run from Assistant.
                </div>
              )}

              {!detailLoading && detailData && (
                <>
                  {/* 4-Stage Human Review Pipeline */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-black text-sm text-[#0f2145]">
                          {detailData.assignment.clientName} ({detailData.assignment.clientCode})
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {detailData.assignment.governingItAct} · {detailData.assignment.fy} · Status:{' '}
                          <strong>{detailData.assignment.status}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {STAGE_STEPS.map((st, idx) => {
                        const activeIdx = STAGE_STEPS.findIndex(
                          (x) => x.key === detailData.assignment.approvalStage
                        );
                        const done = idx <= activeIdx;
                        return (
                          <div
                            key={st.key}
                            className={`px-2 py-1.5 rounded-lg border text-center text-[10.5px] font-bold ${
                              done
                                ? 'bg-[#0f2145] text-white border-[#0f2145]'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {st.label}
                          </div>
                        );
                      })}
                    </div>

                    {/* Stage Gate Actions */}
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {detailData.assignment.approvalStage === 'AI_PREPARATION' && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={handleRunQc}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer disabled:opacity-50"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>
                              {busyAction === 'qc' ? 'Running QC...' : 'Run Dept O Quality Control (Stage 2)'}
                            </span>
                          </button>
                        )}

                        {detailData.assignment.approvalStage === 'AI_QUALITY_CHECK' &&
                          (access.canApproveStage3 || userIsAdmin) && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => handleStageTransition('PROFESSIONAL_REVIEW', 'Approved')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve Stage 3 Professional Review</span>
                            </button>
                          )}

                        {detailData.assignment.approvalStage === 'PROFESSIONAL_REVIEW' &&
                          (access.canAuthorizeStage4 || userIsAdmin) && (
                            <>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleStageTransition('FINAL_AUTHORISATION', 'Approved')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-50"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 text-[#f5d061]" />
                                <span>Partner Stage 4 Final Authorisation</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleStageTransition('FINAL_AUTHORISATION', 'Rejected')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 font-bold cursor-pointer disabled:opacity-50"
                              >
                                Return / Reject
                              </button>
                            </>
                          )}
                      </div>

                      {detailData.assignment.approvalStage !== 'FINAL_AUTHORISATION' && (
                        <input
                          type="text"
                          value={stageNotes}
                          onChange={(e) => setStageNotes(e.target.value)}
                          placeholder="Optional review / Partner authorisation sign-off note..."
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-[11px] bg-white"
                        />
                      )}
                    </div>
                  </div>

                  {/* Working Papers & Export */}
                  <div className="space-y-2">
                    <div className="font-bold text-[#0f2145] flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      <span>Working Papers ({detailData.workingPapers.length})</span>
                    </div>
                    <div className="space-y-2">
                      {detailData.workingPapers.map((wp) => (
                        <div
                          key={wp.id}
                          className="p-2.5 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{wp.title}</div>
                            <div className="text-[11px] text-slate-500">
                              {wp.department} · Stage: {wp.approvalStage} · Prepared by {wp.preparedBy}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {(['xlsx', 'docx', 'json'] as const).map((fmt) => (
                              <button
                                key={fmt}
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleExportWorkingPaper(wp.id, fmt)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 font-bold uppercase text-[10.5px] cursor-pointer"
                              >
                                <Download className="w-3 h-3" /> {fmt}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Open Exceptions */}
                  {detailData.exceptions.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-bold text-[#881337] flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Exceptions &amp; Findings ({detailData.exceptions.length})</span>
                      </div>
                      <div className="space-y-1.5">
                        {detailData.exceptions.map((ex) => (
                          <div
                            key={ex.id}
                            className="p-2.5 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-bold flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                                    ex.riskLevel === 'Critical'
                                      ? 'bg-rose-100 text-rose-800'
                                      : ex.riskLevel === 'High'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {ex.riskLevel}
                                </span>
                                <span className="truncate">{ex.title}</span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {ex.statutoryProvision} · Status: <strong>{ex.resolutionStatus}</strong>
                              </div>
                            </div>
                            {(ex.resolutionStatus === 'Open' || ex.resolutionStatus === 'Under Review') && (
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() => handleResolveException(ex.id, 'Resolved')}
                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10.5px] cursor-pointer"
                                >
                                  Resolve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() => handleResolveException(ex.id, 'Accepted Risk')}
                                  className="px-2 py-1 rounded border border-slate-300 text-[10.5px] font-bold cursor-pointer"
                                >
                                  Accept Risk
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Calculation Traces ("Why This Number?") */}
                  {detailData.traces.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-bold text-[#0f2145] flex items-center gap-1.5">
                        <Calculator className="w-3.5 h-3.5" />
                        <span>Calculation Provenance ("Why This Number?")</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {detailData.traces.map((tr) => (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => setTraceModal(tr)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-[#eef3fa] text-[11px] font-semibold cursor-pointer"
                          >
                            <span>{tr.metricLabel}</span>
                            {tr.validatedByQualityControl && (
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: CA AI OFFICE — UNIFIED GMAIL & MICROSOFT 365 */}
      {activeTab === 'email_office' && (
        <UnifiedEmailOfficePanel
          state={state}
          currentUser={currentUser}
          selectedClientCode={clientCode}
          selectedFy={fy}
          onNotify={onNotify}
        />
      )}

      {/* VIEW 5: DEPT N PRACTICE MANAGEMENT & SLA RADAR */}
      {activeTab === 'practice' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-black text-sm text-[#0f2145]">
                Department N — Practice Workload &amp; Statutory SLA Radar
              </h3>
              <p className="text-[11px] text-slate-500">
                Strictly filtered to clients within your active access allocation.
              </p>
            </div>
            <button
              type="button"
              disabled={practiceBusy}
              onClick={handleRunPracticeMgmt}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {practiceBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5 text-[#f5d061]" />}
              <span>Scan Practice SLA ({fy})</span>
            </button>
          </div>

          {practiceReport && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[11px] text-slate-500">Scoped Clients</div>
                  <div className="text-lg font-black text-[#0f2145] tabular-nums">{practiceReport.scopedClientCount}</div>
                </div>
                <div className="p-3 rounded-lg border border-rose-200 bg-rose-50/70">
                  <div className="text-[11px] text-rose-700">Overdue Deadlines</div>
                  <div className="text-lg font-black text-rose-900 tabular-nums">{practiceReport.overdueDeadlinesCount}</div>
                </div>
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70">
                  <div className="text-[11px] text-amber-800">Open Compliance Tasks</div>
                  <div className="text-lg font-black text-amber-900 tabular-nums">{practiceReport.openComplianceTasksCount}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[11px] text-slate-500">Critical Open Exceptions</div>
                  <div className="text-lg font-black text-[#881337] tabular-nums">{practiceReport.openCriticalExceptionsCount}</div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#0f2145] text-white text-[11px]">
                    <tr>
                      <th className="py-2 px-3">Client</th>
                      <th className="py-2 px-3 text-center">Priority Score</th>
                      <th className="py-2 px-3 text-center">Missing Docs</th>
                      <th className="py-2 px-3 text-center">Open Exceptions</th>
                      <th className="py-2 px-3">Suggested Staff Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {practiceReport.staffAllocationGuidance.map((row) => (
                      <tr key={row.clientCode}>
                        <td className="py-2 px-3 font-bold">
                          {row.clientCode} — {row.clientName}
                        </td>
                        <td className="py-2 px-3 text-center font-mono font-bold tabular-nums">{row.priorityScore}/100</td>
                        <td className="py-2 px-3 text-center tabular-nums">{row.missingDocsCount}</td>
                        <td className="py-2 px-3 text-center tabular-nums">{row.openExceptionsCount}</td>
                        <td className="py-2 px-3">{row.suggestedRole}</td>
                      </tr>
                    ))}
                    {practiceReport.staffAllocationGuidance.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          No allocated clients matched in Client Master.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 6: DEPT J REGULATORY INTEL */}
      {activeTab === 'regulatory' && (
        <div className="space-y-3">
          <form onSubmit={handleRunRegulatoryIntel} className="flex flex-wrap gap-2">
            <select
              value={fy}
              onChange={(e) => setFy(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold"
            >
              <option value="2025-26">FY 2025-26 (IT Act, 1961)</option>
              <option value="2026-27">TY 2026-27 (IT Act, 2025)</option>
            </select>
            <select
              value={regAuthority}
              onChange={(e) => setRegAuthority(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold"
            >
              <option value="ALL">All Authorities</option>
              <option value="CBDT">CBDT</option>
              <option value="CBIC">CBIC</option>
              <option value="MCA">MCA</option>
              <option value="ICAI">ICAI</option>
              <option value="RBI">RBI</option>
            </select>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={regQuery}
                onChange={(e) => setRegQuery(e.target.value)}
                placeholder="Search sections, clauses, Tax Year, Form 26, TDS..."
                className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-2 bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={regBusy}
              className="px-4 py-2 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {regBusy ? 'Searching...' : 'Query Corpus'}
            </button>
          </form>

          {regReport && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-[#0f2145]">
                  Period-Locked Act: {regReport.governingAct} ({regReport.fy} · {regReport.ay})
                </div>
                {regReport.aiResearchMemo && (
                  <p className="mt-1.5 text-[11px] whitespace-pre-wrap">{regReport.aiResearchMemo}</p>
                )}
                {regReport.aiUnavailableNotice && (
                  <p className="mt-1 text-[11px] text-amber-800">{regReport.aiUnavailableNotice}</p>
                )}
              </div>

              <div className="space-y-1.5">
                {regReport.regulatoryRulesCorpus.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <div className="font-bold">
                      [{rule.authority}] {rule.sectionOrClause} — {rule.title}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">{rule.summary}</div>
                    <div className="text-[10px] font-mono text-slate-400 mt-1">
                      Ref: {rule.circularOrNotificationRef} · Effective: FY {rule.effectiveFromFy}
                      {rule.effectiveToFy ? ` to ${rule.effectiveToFy}` : '+'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 7: GOOGLE SHEETS WORKSPACE SYNC */}
      {activeTab === 'sheets' && (
        <GoogleSheetsWorkbenchPanel
          state={state}
          clientCode={clientCode}
          fy={fy}
          onNotify={onNotify}
        />
      )}

      {/* VIEW 8: GOOGLE WORKSPACE HUB (DRIVE, MEET, CALENDAR, SLIDES) */}
      {activeTab === 'workspace' && (
        <GoogleWorkspaceHubPanel
          state={state}
          clientCode={clientCode}
          fy={fy}
          onNotify={onNotify}
        />
      )}

      {/* CalculationTrace "Why This Number?" Modal */}
      {traceModal && (
        <div className="fixed inset-0 z-60 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-[#0f2145] text-white flex items-center justify-between">
              <strong className="text-xs flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-[#f5d061]" /> Why This Number? — {traceModal.metricLabel}
              </strong>
              <button type="button" onClick={() => setTraceModal(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div>
                <strong>Statutory Provision:</strong> {traceModal.statutoryProvision} ({traceModal.governingAct})
              </div>
              <div>
                <strong>Formula:</strong> {traceModal.formulaDescription}
              </div>
              <div>
                <strong>Final Computed Value:</strong>{' '}
                <span className="font-mono font-black text-[#881337]">
                  {typeof traceModal.finalValue === 'number'
                    ? traceModal.finalValue.toLocaleString('en-IN')
                    : traceModal.finalValue}
                </span>
              </div>
              <div className="space-y-1">
                <strong>Step-by-Step Provenance:</strong>
                {traceModal.steps.map((s) => (
                  <div key={s.stepNumber} className="p-2 rounded bg-slate-50 font-mono text-[11px]">
                    {s.stepNumber}. {s.label} ({s.operation}) → {String(s.outputValue)}
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-slate-500">
                QC Verification: {traceModal.validatedByQualityControl ? traceModal.qcValidationNote || 'Passed' : 'Pending Dept O Quality Control'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
