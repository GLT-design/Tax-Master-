import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AiActivityAuditLog,
  AiAgentTaskRun,
  AiApprovalGate,
  AiAssignment,
  AiAuditException,
  AiJobRecord,
  AiQuotaUsageRecord,
  AiWorkingPaper,
  CalculationTrace,
  RegulatoryRuleRecord,
} from '../src/types/aiWorkforce';

export interface AiWorkforceQuotaCheckResult {
  allowed: boolean;
  reason?: string;
  usage: AiQuotaUsageRecord;
}

/**
 * Partitioned, file-backed store for CA360 AI Workforce artifacts.
 * Kept strictly separated from monolithic `tds_compliance_state.json` so
 * heavy agent runs, calculation traces, exceptions, and working papers never
 * risk overwriting or slowing down core compliance records.
 */
export class AiWorkforceStore {
  public readonly baseDir: string;
  private readonly files: {
    assignments: string;
    agentRuns: string;
    workingPapers: string;
    exceptions: string;
    calcTraces: string;
    regulatoryCorpus: string;
    approvalsAudit: string;
    jobsQuotas: string;
  };
  private readonly activeEngagementLocks = new Set<string>();

  constructor(dataDir: string) {
    this.baseDir = path.resolve(dataDir, 'ai_workforce');
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
    this.files = {
      assignments: path.resolve(this.baseDir, 'assignments.json'),
      agentRuns: path.resolve(this.baseDir, 'agent_runs.json'),
      workingPapers: path.resolve(this.baseDir, 'working_papers.json'),
      exceptions: path.resolve(this.baseDir, 'exceptions.json'),
      calcTraces: path.resolve(this.baseDir, 'calc_traces.json'),
      regulatoryCorpus: path.resolve(this.baseDir, 'regulatory_corpus.json'),
      approvalsAudit: path.resolve(this.baseDir, 'approvals_audit.json'),
      jobsQuotas: path.resolve(this.baseDir, 'jobs_quotas.json'),
    };
  }

  private assertSafePath(target: string): void {
    const resolved = path.resolve(target);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error(`Unsafe AI Workforce storage path rejected: ${resolved}`);
    }
  }

  private readJsonFile<T>(filePath: string, fallback: T): T {
    this.assertSafePath(filePath);
    try {
      if (!fs.existsSync(filePath)) return fallback;
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (!raw.trim()) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private writeJsonAtomic(filePath: string, payload: unknown): void {
    this.assertSafePath(filePath);
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    this.assertSafePath(tmpPath);
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  }

  public engagementLockKey(clientCode: string, fy: string): string {
    return `${String(clientCode || 'GENERAL').trim().toUpperCase()}::${String(fy || '2025-26').trim()}`;
  }

  public acquireEngagementLock(clientCode: string, fy: string): boolean {
    const key = this.engagementLockKey(clientCode, fy);
    if (this.activeEngagementLocks.has(key)) return false;
    this.activeEngagementLocks.add(key);
    return true;
  }

  public releaseEngagementLock(clientCode: string, fy: string): void {
    this.activeEngagementLocks.delete(this.engagementLockKey(clientCode, fy));
  }

  // ---- Assignments ----
  public listAssignments(filter?: { clientCodes?: 'ALL' | Set<string>; fy?: string }): AiAssignment[] {
    const all = this.readJsonFile<AiAssignment[]>(this.files.assignments, []);
    return all.filter((item) => {
      if (filter?.fy && item.fy !== filter.fy) return false;
      if (filter?.clientCodes && filter.clientCodes !== 'ALL') {
        if (!filter.clientCodes.has(String(item.clientCode || '').trim().toUpperCase())) {
          return false;
        }
      }
      return true;
    });
  }

  public getAssignmentById(id: string): AiAssignment | null {
    const all = this.readJsonFile<AiAssignment[]>(this.files.assignments, []);
    return all.find((a) => a.id === id) || null;
  }

  public saveAssignment(assignment: AiAssignment): AiAssignment {
    const all = this.readJsonFile<AiAssignment[]>(this.files.assignments, []);
    const idx = all.findIndex((a) => a.id === assignment.id);
    if (idx >= 0) {
      all[idx] = assignment;
    } else {
      all.unshift(assignment);
    }
    this.writeJsonAtomic(this.files.assignments, all.slice(0, 1000));
    return assignment;
  }

  // ---- Agent Task Runs ----
  public listAgentRuns(assignmentId?: string): AiAgentTaskRun[] {
    const all = this.readJsonFile<AiAgentTaskRun[]>(this.files.agentRuns, []);
    return assignmentId ? all.filter((r) => r.assignmentId === assignmentId) : all;
  }

  public saveAgentRun(run: AiAgentTaskRun): AiAgentTaskRun {
    const all = this.readJsonFile<AiAgentTaskRun[]>(this.files.agentRuns, []);
    const idx = all.findIndex((r) => r.id === run.id);
    if (idx >= 0) all[idx] = run;
    else all.unshift(run);
    this.writeJsonAtomic(this.files.agentRuns, all.slice(0, 4000));
    return run;
  }

  // ---- Working Papers ----
  public listWorkingPapers(filter?: { clientCode?: string; fy?: string; assignmentId?: string }): AiWorkingPaper[] {
    const all = this.readJsonFile<AiWorkingPaper[]>(this.files.workingPapers, []);
    return all.filter((wp) => {
      if (filter?.assignmentId && wp.assignmentId !== filter.assignmentId) return false;
      if (filter?.fy && wp.fy !== filter.fy) return false;
      if (
        filter?.clientCode &&
        String(wp.clientCode || '').trim().toUpperCase() !== String(filter.clientCode).trim().toUpperCase()
      ) {
        return false;
      }
      return true;
    });
  }

  public saveWorkingPaper(wp: AiWorkingPaper): AiWorkingPaper {
    const all = this.readJsonFile<AiWorkingPaper[]>(this.files.workingPapers, []);
    const idx = all.findIndex((item) => item.id === wp.id);
    if (idx >= 0) all[idx] = wp;
    else all.unshift(wp);
    this.writeJsonAtomic(this.files.workingPapers, all.slice(0, 3000));
    return wp;
  }

  // ---- Audit Exceptions ----
  public listExceptions(filter?: { clientCode?: string; fy?: string; assignmentId?: string }): AiAuditException[] {
    const all = this.readJsonFile<AiAuditException[]>(this.files.exceptions, []);
    return all.filter((ex) => {
      if (filter?.assignmentId && ex.assignmentId !== filter.assignmentId) return false;
      if (filter?.fy && ex.fy !== filter.fy) return false;
      if (
        filter?.clientCode &&
        String(ex.clientCode || '').trim().toUpperCase() !== String(filter.clientCode).trim().toUpperCase()
      ) {
        return false;
      }
      return true;
    });
  }

  public saveExceptions(items: AiAuditException[]): AiAuditException[] {
    if (items.length === 0) return [];
    const all = this.readJsonFile<AiAuditException[]>(this.files.exceptions, []);
    const byId = new Map(all.map((item) => [item.id, item]));
    items.forEach((item) => byId.set(item.id, item));
    const merged = Array.from(byId.values()).slice(0, 10000);
    this.writeJsonAtomic(this.files.exceptions, merged);
    return items;
  }

  // ---- Calculation Provenance ("Why This Number?") ----
  public listCalculationTraces(filter?: { clientCode?: string; fy?: string; assignmentId?: string }): CalculationTrace[] {
    const all = this.readJsonFile<CalculationTrace[]>(this.files.calcTraces, []);
    return all.filter((tr) => {
      if (filter?.assignmentId && tr.assignmentId !== filter.assignmentId) return false;
      if (filter?.fy && tr.fy !== filter.fy) return false;
      if (
        filter?.clientCode &&
        String(tr.clientCode || '').trim().toUpperCase() !== String(filter.clientCode).trim().toUpperCase()
      ) {
        return false;
      }
      return true;
    });
  }

  public saveCalculationTrace(trace: CalculationTrace): CalculationTrace {
    const all = this.readJsonFile<CalculationTrace[]>(this.files.calcTraces, []);
    const idx = all.findIndex((t) => t.id === trace.id);
    if (idx >= 0) all[idx] = trace;
    else all.unshift(trace);
    this.writeJsonAtomic(this.files.calcTraces, all.slice(0, 5000));
    return trace;
  }

  // ---- Period-Specific Regulatory Corpus ----
  public listRegulatoryRules(filter?: { fy?: string; authority?: string }): RegulatoryRuleRecord[] {
    const all = this.readJsonFile<RegulatoryRuleRecord[]>(this.files.regulatoryCorpus, []);
    return all.filter((r) => {
      if (filter?.authority && r.authority !== filter.authority) return false;
      if (filter?.fy && r.effectiveFromFy > filter.fy) return false;
      if (filter?.fy && r.effectiveToFy && r.effectiveToFy < filter.fy) return false;
      return true;
    });
  }

  public upsertRegulatoryRules(rules: RegulatoryRuleRecord[]): RegulatoryRuleRecord[] {
    const all = this.readJsonFile<RegulatoryRuleRecord[]>(this.files.regulatoryCorpus, []);
    const map = new Map(all.map((r) => [r.id, r]));
    rules.forEach((r) => map.set(r.id, r));
    const next = Array.from(map.values()).slice(0, 2500);
    this.writeJsonAtomic(this.files.regulatoryCorpus, next);
    return next;
  }

  // ---- 4-Stage Approvals & Audit Trail ----
  private readApprovalsAudit(): { gates: AiApprovalGate[]; logs: AiActivityAuditLog[] } {
    return this.readJsonFile<{ gates: AiApprovalGate[]; logs: AiActivityAuditLog[] }>(
      this.files.approvalsAudit,
      { gates: [], logs: [] }
    );
  }

  public getApprovalGate(assignmentId: string): AiApprovalGate | null {
    const data = this.readApprovalsAudit();
    return data.gates.find((g) => g.assignmentId === assignmentId) || null;
  }

  public saveApprovalGate(gate: AiApprovalGate): AiApprovalGate {
    const data = this.readApprovalsAudit();
    const idx = data.gates.findIndex((g) => g.assignmentId === gate.assignmentId);
    if (idx >= 0) data.gates[idx] = gate;
    else data.gates.unshift(gate);
    this.writeJsonAtomic(this.files.approvalsAudit, {
      gates: data.gates.slice(0, 1500),
      logs: data.logs,
    });
    return gate;
  }

  public appendAuditLog(entry: Omit<AiActivityAuditLog, 'id' | 'timestamp'>): AiActivityAuditLog {
    const data = this.readApprovalsAudit();
    const record: AiActivityAuditLog = {
      id: `aiaud-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    const nextLogs = [record, ...data.logs].slice(0, 5000);
    this.writeJsonAtomic(this.files.approvalsAudit, {
      gates: data.gates,
      logs: nextLogs,
    });
    return record;
  }

  public listAuditLogs(limit = 200): AiActivityAuditLog[] {
    return this.readApprovalsAudit().logs.slice(0, Math.max(1, Math.min(1000, limit)));
  }

  // ---- Idempotent Jobs & Per-User Quotas ----
  private readJobsQuotas(): { jobs: AiJobRecord[]; quotas: Record<string, AiQuotaUsageRecord> } {
    return this.readJsonFile<{ jobs: AiJobRecord[]; quotas: Record<string, AiQuotaUsageRecord> }>(
      this.files.jobsQuotas,
      { jobs: [], quotas: {} }
    );
  }

  public findJobByIdempotencyKey(key: string): AiJobRecord | null {
    const { jobs } = this.readJobsQuotas();
    return jobs.find((j) => j.idempotencyKey === key) || null;
  }

  public saveJob(job: AiJobRecord): AiJobRecord {
    const state = this.readJobsQuotas();
    const idx = state.jobs.findIndex((j) => j.id === job.id);
    if (idx >= 0) state.jobs[idx] = job;
    else state.jobs.unshift(job);
    this.writeJsonAtomic(this.files.jobsQuotas, {
      jobs: state.jobs.slice(0, 2000),
      quotas: state.quotas,
    });
    return job;
  }

  public listJobs(userId?: string): AiJobRecord[] {
    const { jobs } = this.readJobsQuotas();
    return userId ? jobs.filter((j) => j.requestedByUserId === userId) : jobs;
  }

  public getUserQuotaUsage(userId: string): AiQuotaUsageRecord {
    const now = new Date();
    const dayKey = now.toISOString().slice(0, 10);
    const monthKey = now.toISOString().slice(0, 7);
    const { quotas } = this.readJobsQuotas();
    const existing = quotas[userId];
    if (!existing) {
      return {
        userId,
        dayKey,
        monthKey,
        jobsToday: 0,
        tokensThisMonth: 0,
        lastRequestAt: '',
      };
    }
    return {
      userId,
      dayKey,
      monthKey,
      jobsToday: existing.dayKey === dayKey ? existing.jobsToday : 0,
      tokensThisMonth: existing.monthKey === monthKey ? existing.tokensThisMonth : 0,
      lastRequestAt: existing.lastRequestAt || '',
    };
  }

  public consumeQuota(params: {
    userId: string;
    estimatedTokens: number;
    dailyJobLimit: number;
    monthlyTokenQuota: number;
  }): AiWorkforceQuotaCheckResult {
    const state = this.readJobsQuotas();
    const current = this.getUserQuotaUsage(params.userId);
    if (current.jobsToday + 1 > params.dailyJobLimit) {
      return {
        allowed: false,
        reason: `Daily AI request limit reached (${params.dailyJobLimit} jobs/day). Contact Practice Administrator to adjust quota.`,
        usage: current,
      };
    }
    if (current.tokensThisMonth + params.estimatedTokens > params.monthlyTokenQuota) {
      return {
        allowed: false,
        reason: `Monthly AI token allocation reached (${params.monthlyTokenQuota.toLocaleString('en-IN')} tokens). Contact Practice Administrator to adjust quota.`,
        usage: current,
      };
    }
    const updated: AiQuotaUsageRecord = {
      ...current,
      jobsToday: current.jobsToday + 1,
      tokensThisMonth: current.tokensThisMonth + Math.max(100, Math.round(params.estimatedTokens)),
      lastRequestAt: new Date().toISOString(),
    };
    state.quotas[params.userId] = updated;
    this.writeJsonAtomic(this.files.jobsQuotas, {
      jobs: state.jobs,
      quotas: state.quotas,
    });
    return { allowed: true, usage: updated };
  }

  public getPartitionStats(): {
    baseDir: string;
    assignmentsCount: number;
    agentRunsCount: number;
    workingPapersCount: number;
    exceptionsCount: number;
    calculationTracesCount: number;
    regulatoryRulesCount: number;
    auditLogsCount: number;
    jobsCount: number;
  } {
    const approvalsAudit = this.readApprovalsAudit();
    const jobsQuotas = this.readJobsQuotas();
    return {
      baseDir: this.baseDir,
      assignmentsCount: this.readJsonFile<AiAssignment[]>(this.files.assignments, []).length,
      agentRunsCount: this.readJsonFile<AiAgentTaskRun[]>(this.files.agentRuns, []).length,
      workingPapersCount: this.readJsonFile<AiWorkingPaper[]>(this.files.workingPapers, []).length,
      exceptionsCount: this.readJsonFile<AiAuditException[]>(this.files.exceptions, []).length,
      calculationTracesCount: this.readJsonFile<CalculationTrace[]>(this.files.calcTraces, []).length,
      regulatoryRulesCount: this.readJsonFile<RegulatoryRuleRecord[]>(this.files.regulatoryCorpus, []).length,
      auditLogsCount: approvalsAudit.logs.length,
      jobsCount: jobsQuotas.jobs.length,
    };
  }
}
