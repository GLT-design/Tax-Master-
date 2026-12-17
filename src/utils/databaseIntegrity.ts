/**
 * Database Integrity, Non-Destructive Schema Migration & Duplicate Client Merger
 */

import { AppState, ClientMaster } from '../types';
import { hydrateAppState } from './tds';
import { validateClientComplianceIdentity } from './validationEngine';

export interface DuplicateClientGroup {
  matchKey: string;
  reason: 'Duplicate PAN' | 'Duplicate TAN' | 'Duplicate GSTIN' | 'Similar Normalized Name';
  clients: ClientMaster[];
}

export interface IntegrityFinding {
  id: string;
  severity: 'error' | 'warning' | 'info';
  collection: string;
  message: string;
  autoFixable: boolean;
}

export interface IntegrityScanReport {
  scannedAt: string;
  schemaVersion: number;
  totalEntities: number;
  duplicateGroups: DuplicateClientGroup[];
  findings: IntegrityFinding[];
  healthy: boolean;
}

export const CURRENT_SCHEMA_VERSION = 5;

function normalizeName(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|m\/s|messrs|co|company|inc)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Non-destructive schema migration bringing older persisted states to v5
 * without overwriting or deleting existing user records.
 */
export function runNonDestructiveSchemaMigration(rawState: AppState): {
  state: AppState;
  migrated: boolean;
  notes: string[];
} {
  const prevVersion = rawState.schemaVersion || 1;
  const next = hydrateAppState(rawState);
  const notes: string[] = [];

  if (prevVersion < 5) {
    next.schemaVersion = CURRENT_SCHEMA_VERSION;
    notes.push(`Upgraded database schema marker v${prevVersion} → v${CURRENT_SCHEMA_VERSION} cleanly.`);
  }

  // Ensure every client has an active suitesActive object and valid uppercase identifiers
  const normalizedClients = (next.clients || []).map((c) => ({
    ...c,
    code: String(c.code || '').trim(),
    pan: String(c.pan || '').trim().toUpperCase(),
    tan: String(c.tan || '').trim().toUpperCase(),
    gstin: String(c.gstin || '').trim().toUpperCase(),
    suitesActive: {
      ...(c.suitesActive || {}),
      gst: Boolean(c.suitesActive?.gst),
      incometax: Boolean(c.suitesActive?.incometax),
      tds: Boolean(c.suitesActive?.tds),
    },
  }));
  next.clients = normalizedClients;

  // Backfill linked bank accounts from existing accountingEntries if bankAccounts is empty
  if ((next.bankAccounts || []).length === 0 && (next.accountingEntries || []).length > 0) {
    const seen = new Set<string>();
    const createdAccounts = [];
    for (const entry of next.accountingEntries || []) {
      const key = `${entry.code}|${entry.bankName}|${entry.accountName}`;
      if (!seen.has(key) && entry.bankName) {
        seen.add(key);
        createdAccounts.push({
          id: `bank-${createdAccounts.length + 1}`,
          code: entry.code,
          accountHolderName: entry.accountName || entry.code,
          bankName: entry.bankName,
          branchName: 'Main Branch',
          accountNumber: 'XXXX-XXXX-0000',
          accountType: 'Current' as const,
          ifscCode: '',
          openingBalance: 0,
          openingBalanceDate: entry.txnDate || `${entry.fy.slice(0, 4)}-04-01`,
          active: true,
          remarks: 'Backfilled from legacy recon entry during v5 migration',
        });
      }
    }
    if (createdAccounts.length > 0) {
      next.bankAccounts = createdAccounts;
      notes.push(`Backfilled ${createdAccounts.length} Bank Account master(s) from legacy recon entries.`);
    }
  }

  return {
    state: next,
    migrated: prevVersion < CURRENT_SCHEMA_VERSION || notes.length > 0,
    notes,
  };
}

/**
 * Detect potential duplicate client profiles across Centralized Master Data
 */
export function detectDuplicateClients(clients: ClientMaster[]): DuplicateClientGroup[] {
  const groups: DuplicateClientGroup[] = [];
  const addedKeys = new Set<string>();

  const checkBucket = (
    bucket: Map<string, ClientMaster[]>,
    reason: DuplicateClientGroup['reason']
  ) => {
    bucket.forEach((list, key) => {
      if (list.length > 1) {
        const signature = list.map((c) => c.code).sort().join('|');
        if (!addedKeys.has(signature)) {
          addedKeys.add(signature);
          groups.push({ matchKey: key, reason, clients: list });
        }
      }
    });
  };

  const byPan = new Map<string, ClientMaster[]>();
  const byTan = new Map<string, ClientMaster[]>();
  const byGstin = new Map<string, ClientMaster[]>();
  const byName = new Map<string, ClientMaster[]>();

  for (const c of clients || []) {
    const pan = (c.pan || '').trim().toUpperCase();
    if (pan && pan.length === 10) byPan.set(pan, [...(byPan.get(pan) || []), c]);

    const tan = (c.tan || '').trim().toUpperCase();
    if (tan && tan.length === 10) byTan.set(tan, [...(byTan.get(tan) || []), c]);

    const gstin = (c.gstin || '').trim().toUpperCase();
    if (gstin && gstin.length === 15) byGstin.set(gstin, [...(byGstin.get(gstin) || []), c]);

    const nm = normalizeName(c.name);
    if (nm.length >= 5) byName.set(nm, [...(byName.get(nm) || []), c]);
  }

  checkBucket(byPan, 'Duplicate PAN');
  checkBucket(byTan, 'Duplicate TAN');
  checkBucket(byGstin, 'Duplicate GSTIN');
  checkBucket(byName, 'Similar Normalized Name');

  return groups;
}

/**
 * Scan cross-suite foreign keys, duplicates, and statutory ID integrity
 */
export function scanDatabaseIntegrity(state: AppState): IntegrityScanReport {
  const clients = state.clients || [];
  const deductors = state.deductors || [];
  const validCodes = new Set<string>([
    ...clients.map((c) => c.code),
    ...deductors.map((d) => d.code),
  ]);

  const findings: IntegrityFinding[] = [];
  const duplicateGroups = detectDuplicateClients(clients);

  duplicateGroups.forEach((g, idx) => {
    findings.push({
      id: `dup-${idx}`,
      severity: 'warning',
      collection: 'Client Master',
      message: `${g.reason} (${g.matchKey}): matched codes ${g.clients.map((c) => c.code).join(', ')}. Use Merge Tool to consolidate without data loss.`,
      autoFixable: false,
    });
  });

  clients.forEach((c) => {
    const issues = validateClientComplianceIdentity(c);
    issues.forEach((iss, idx) => {
      findings.push({
        id: `id-${c.code}-${idx}`,
        severity: iss.severity === 'error' ? 'error' : 'warning',
        collection: `Client ${c.code}`,
        message: `${c.name || c.code}: ${iss.message}`,
        autoFixable: false,
      });
    });
  });

  const checkFk = (label: string, items: Array<{ code?: string }> | undefined) => {
    let orphans = 0;
    (items || []).forEach((it) => {
      if (it.code && !validCodes.has(it.code)) orphans++;
    });
    if (orphans > 0) {
      findings.push({
        id: `fk-${label}`,
        severity: 'warning',
        collection: label,
        message: `${orphans} record(s) reference a client code not present in Client Master / Deductors.`,
        autoFixable: true,
      });
    }
  };

  checkFk('TDS Filings', state.records);
  checkFk('GST Returns', state.gstReturns);
  checkFk('ITR Filings', state.itrFilings);
  checkFk('Tax Computations', state.taxComputations);
  checkFk('Documents', state.documents);
  checkFk('Accounting Vouchers', state.accountingVouchers);
  checkFk('Bank Accounts', state.bankAccounts);

  // Check unbalanced accounting vouchers
  const unbalanced = (state.accountingVouchers || []).filter(
    (v) => v.status !== 'Cancelled' && Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)) > 0.01
  );
  if (unbalanced.length > 0) {
    findings.push({
      id: 'acct-unbalanced',
      severity: 'error',
      collection: 'Accounting Vouchers',
      message: `${unbalanced.length} voucher(s) violate Debit === Credit double-entry invariant.`,
      autoFixable: false,
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    schemaVersion: state.schemaVersion || CURRENT_SCHEMA_VERSION,
    totalEntities:
      clients.length +
      (state.records?.length || 0) +
      (state.gstReturns?.length || 0) +
      (state.itrFilings?.length || 0) +
      (state.accountingVouchers?.length || 0) +
      (state.bankStatementLines?.length || 0),
    duplicateGroups,
    findings,
    healthy: findings.filter((f) => f.severity === 'error').length === 0,
  };
}

/**
 * Safely merge duplicate client `sourceCode` into surviving `targetCode`,
 * re-pointing every suite record and preserving all documents, returns, vouchers, and bank data.
 */
export function mergeClientsNonDestructive(
  state: AppState,
  targetCode: string,
  sourceCode: string
): { state: AppState; movedRecords: number } {
  if (!targetCode || !sourceCode || targetCode === sourceCode) {
    return { state, movedRecords: 0 };
  }

  const targetClient = (state.clients || []).find((c) => c.code === targetCode);
  const sourceClient = (state.clients || []).find((c) => c.code === sourceCode);
  if (!targetClient || !sourceClient) {
    return { state, movedRecords: 0 };
  }

  let movedRecords = 0;
  const repoint = <T extends { code?: string }>(arr: T[] | undefined): T[] =>
    (arr || []).map((item) => {
      if (item.code === sourceCode) {
        movedRecords++;
        return { ...item, code: targetCode };
      }
      return item;
    });

  const mergedTarget: ClientMaster = {
    ...targetClient,
    pan: targetClient.pan || sourceClient.pan,
    tan: targetClient.tan || sourceClient.tan,
    gstin: targetClient.gstin || sourceClient.gstin,
    cin: targetClient.cin || sourceClient.cin,
    msmeTag: targetClient.msmeTag || sourceClient.msmeTag,
    address: targetClient.address || sourceClient.address,
    email: targetClient.email || sourceClient.email,
    mobile: targetClient.mobile || sourceClient.mobile,
    suitesActive: {
      gst: Boolean(targetClient.suitesActive?.gst || sourceClient.suitesActive?.gst),
      incometax: Boolean(targetClient.suitesActive?.incometax || sourceClient.suitesActive?.incometax),
      tds: Boolean(targetClient.suitesActive?.tds || sourceClient.suitesActive?.tds),
    },
    updatedAt: new Date().toISOString(),
    auditHistory: [
      {
        id: `merge-${Date.now().toString(36)}`,
        timestamp: new Date().toISOString(),
        action: 'Updated',
        fieldSummary: `Merged duplicate profile ${sourceCode} (${sourceClient.name}) into ${targetCode}`,
        actor: 'Master Integrity Engine',
      },
      ...(targetClient.auditHistory || []),
    ],
  };

  const nextState: AppState = {
    ...state,
    clients: (state.clients || [])
      .filter((c) => c.code !== sourceCode)
      .map((c) => (c.code === targetCode ? mergedTarget : c)),
    deductors: (state.deductors || []).filter((d) => d.code !== sourceCode),
    records: repoint(state.records),
    documents: repoint(state.documents),
    reconItems: repoint(state.reconItems),
    notices: repoint(state.notices),
    gstReturns: repoint(state.gstReturns),
    gstRegistrations: repoint(state.gstRegistrations),
    gstBranches: repoint(state.gstBranches),
    gstParties: repoint(state.gstParties),
    gstChallans: repoint(state.gstChallans),
    gstNotices: repoint(state.gstNotices),
    gstImports: repoint(state.gstImports),
    gstRecon: repoint(state.gstRecon),
    itrFilings: repoint(state.itrFilings),
    taxComputations: repoint(state.taxComputations),
    itImports: repoint(state.itImports),
    lossCarryForwards: repoint(state.lossCarryForwards),
    itChallans280: repoint(state.itChallans280),
    itNotices: repoint(state.itNotices),
    tdsCertificates: repoint(state.tdsCertificates),
    fvuRecords: repoint(state.fvuRecords),
    ldcCertificates: repoint(state.ldcCertificates),
    unifiedChallans: repoint(state.unifiedChallans),
    challanAuditLogs: repoint(state.challanAuditLogs),
    form141Schedules: repoint(state.form141Schedules),
    form142VdaEntries: repoint(state.form142VdaEntries),
    tracesConsolidatedFiles: repoint(state.tracesConsolidatedFiles),
    justificationReports: repoint(state.justificationReports),
    masterTaxReconciliationRuns: repoint(state.masterTaxReconciliationRuns),
    masterReconTransfers: repoint(state.masterReconTransfers),
    auditClauses: repoint(state.auditClauses),
    msmeEntries: repoint(state.msmeEntries),
    udinRegister: repoint(state.udinRegister),
    rocFilings: repoint(state.rocFilings),
    dscTokens: repoint(state.dscTokens),
    feeInvoices: repoint(state.feeInvoices),
    clientComms: repoint(state.clientComms),
    complianceTasks: repoint(state.complianceTasks),
    accountGroups: repoint(state.accountGroups),
    ledgerAccounts: repoint(state.ledgerAccounts),
    costCentres: repoint(state.costCentres),
    accountingVouchers: repoint(state.accountingVouchers),
    bankAccounts: repoint(state.bankAccounts),
    bankStatementLines: repoint(state.bankStatementLines),
    bankImportBatches: repoint(state.bankImportBatches),
    accountingEntries: repoint(state.accountingEntries),
  };

  return { state: nextState, movedRecords };
}
