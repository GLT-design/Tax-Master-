import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  AppState,
  AppUser,
  ChallanAuditEntry,
  ChallanPaymentStatus,
  ChallanRow,
  ComplianceDocument,
  GstChallanRecord,
  GstElectronicLedgerRecord,
  ManagedSuiteId,
  OfficialPortalUrlConfig,
  QuarterKey,
  TaxChallan280Record,
  UnifiedChallanModule,
  UnifiedChallanRecord,
} from '../types';
import {
  ayOf,
  fmtD,
  formOf,
  mkRec,
  money,
  okGstin,
  okPan,
  okTan,
  todayISO,
  uid,
} from './tds';
import { syncSuiteDocToCentralRepo } from './documentRepositoryEngine';
import {
  assertSafeHttpsUrl,
  containsProhibitedSecretField,
} from './govPortalDirectory';
import {
  hasSuiteFeaturePermission,
  isAdminUser,
  isSuperAdminUser,
} from './accessGovernanceEngine';

export const DEFAULT_OFFICIAL_PORTAL_URLS: OfficialPortalUrlConfig[] = [
  {
    id: 'portal-it-epay',
    key: 'it_epay_tax',
    label: 'Income Tax e-Pay Tax (Challan 280)',
    suite: 'incometax',
    url: 'https://eportal.incometax.gov.in/iec/foservices/#/e-pay-tax-prelogin',
    description: 'Official Income Tax e-Filing e-Pay Tax portal for Advance Tax, Self-Assessment Tax & Regular Assessment (Challan 280).',
  },
  {
    id: 'portal-tds-epay',
    key: 'tds_epay_tax',
    label: 'TDS / TCS e-Pay Tax (Challan 281)',
    suite: 'tds',
    url: 'https://eportal.incometax.gov.in/iec/foservices/#/e-pay-tax-prelogin',
    description: 'Official Income Tax e-Pay Tax service for TAN-based TDS/TCS Challan 281 deposit.',
  },
  {
    id: 'portal-tds-traces',
    key: 'tds_traces',
    label: 'TRACES (CPC-TDS Portal)',
    suite: 'tds',
    url: 'https://www.tdscpc.gov.in/app/login.xhtml',
    description: 'Official TRACES portal for Challan Status Inquiry (CSI), OLTAS verification & demand payment.',
  },
  {
    id: 'portal-gst-pmt06',
    key: 'gst_pmt06',
    label: 'GST Portal · Create Challan (PMT-06)',
    suite: 'gst',
    url: 'https://payment.gst.gov.in/payment/',
    description: 'Official GST Common Portal PMT-06 challan & CPIN generation / electronic cash ledger payment.',
  },
];

export const IT_280_MAJOR_HEADS = [
  { code: '0021', label: '0021 — Income Tax (Other than Companies)' },
  { code: '0020', label: '0020 — Corporation Tax (Companies)' },
] as const;

export const IT_280_MINOR_HEADS = [
  { code: '100', label: '100 — Advance Tax', paymentType: 'Advance Tax Q1' as TaxChallan280Record['paymentType'] },
  { code: '300', label: '300 — Self-Assessment Tax', paymentType: 'Self-Assessment Tax (300)' as TaxChallan280Record['paymentType'] },
  { code: '400', label: '400 — Tax on Regular Assessment', paymentType: 'Regular Assessment (400)' as TaxChallan280Record['paymentType'] },
  { code: '106', label: '106 — Tax on Distributed Income (115QA / 115TD)', paymentType: 'Self-Assessment Tax (300)' as TaxChallan280Record['paymentType'] },
  { code: '107', label: '107 — Tax on Undisclosed Income', paymentType: 'Regular Assessment (400)' as TaxChallan280Record['paymentType'] },
] as const;

export const TDS_281_MAJOR_HEADS = [
  { code: '0021', label: '0021 — Non-Company Deductees' },
  { code: '0020', label: '0020 — Company Deductees' },
] as const;

export const TDS_281_MINOR_HEADS = [
  { code: '200', label: '200 — TDS/TCS Payable by Taxpayer' },
  { code: '400', label: '400 — TDS/TCS Regular Assessment (Demand)' },
] as const;

export const GST_PMT06_RETURN_TYPES = [
  'Monthly GSTR-3B',
  'QRMP Fixed Sum (35%)',
  'QRMP Self-Assessment',
  'CMP-08 (Composition)',
  'DRC-03 Voluntary Payment',
  'Annual GSTR-9 / 9C',
] as const;

export function moduleToSuiteId(module: UnifiedChallanModule): ManagedSuiteId {
  if (module === 'Income Tax (Challan 280)') return 'incometax';
  if (module === 'GST (PMT-06)') return 'gst';
  return 'tds';
}

export function getEffectivePortalConfigs(state?: Partial<AppState> | null): OfficialPortalUrlConfig[] {
  const configured = state?.officialPortalConfigs || [];
  const byKey = new Map(configured.map((p) => [p.key, p]));
  return DEFAULT_OFFICIAL_PORTAL_URLS.map((def) => byKey.get(def.key) || def);
}

export function getDefaultPortalKeyForModule(module: UnifiedChallanModule): OfficialPortalUrlConfig['key'] {
  if (module === 'Income Tax (Challan 280)') return 'it_epay_tax';
  if (module === 'GST (PMT-06)') return 'gst_pmt06';
  return 'tds_epay_tax';
}

export function validateOfficialPortalUrl(rawUrl: string): { ok: boolean; normalizedUrl?: string; error?: string } {
  const clean = String(rawUrl || '').trim();
  if (!clean) return { ok: false, error: 'Portal URL is required.' };
  const safe = assertSafeHttpsUrl(clean);
  if (!safe) {
    return {
      ok: false,
      error: 'Only valid HTTPS official government portal URLs (https://...) are allowed.',
    };
  }
  const lower = safe.toLowerCase();
  if (/password=|passwd=|otp=|pin=|secret=|token=/i.test(lower)) {
    return {
      ok: false,
      error: 'Portal URL must never include credentials or secret query parameters.',
    };
  }
  return { ok: true, normalizedUrl: safe };
}

export function updateOfficialPortalConfigs(
  prev: AppState,
  user: AppUser | null | undefined,
  updates: Array<{ key: OfficialPortalUrlConfig['key']; url: string }>,
): { nextState: AppState; error?: string } {
  if (!user || (!isAdminUser(user) && !isSuperAdminUser(user))) {
    return {
      nextState: prev,
      error: 'Permission denied: only Admin / Super Admin users may configure official payment portal URLs.',
    };
  }

  const current = getEffectivePortalConfigs(prev);
  const nextList: OfficialPortalUrlConfig[] = [...current];
  const actor = user.name || user.username || 'Admin';
  const now = new Date().toISOString();

  for (const upd of updates) {
    const check = validateOfficialPortalUrl(upd.url);
    if (!check.ok || !check.normalizedUrl) {
      return { nextState: prev, error: `${upd.key}: ${check.error}` };
    }
    const idx = nextList.findIndex((c) => c.key === upd.key);
    if (idx >= 0) {
      nextList[idx] = {
        ...nextList[idx],
        url: check.normalizedUrl,
        updatedAt: now,
        updatedBy: actor,
      };
    }
  }

  const auditItem: ChallanAuditEntry = {
    id: `caud-${uid()}`,
    challanId: 'PORTAL_CONFIG',
    code: 'SYSTEM',
    module: 'TDS / TCS (Challan 281)',
    action: 'PORTAL_URLS_UPDATED',
    actorId: user.id,
    actorName: actor,
    actorRole: user.role,
    timestamp: now,
    details: `Admin updated official payment portal URLs (${updates.map((u) => u.key).join(', ')})`,
  };

  return {
    nextState: {
      ...prev,
      officialPortalConfigs: nextList,
      challanAuditLogs: [auditItem, ...(prev.challanAuditLogs || [])].slice(0, 500),
      auditLogs: [
        {
          id: uid(),
          timestamp: now,
          module: 'Security' as const,
          summary: auditItem.details,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    },
  };
}

export function computeUnifiedChallanTotal(draft: Partial<UnifiedChallanRecord>): number {
  if (draft.module === 'GST (PMT-06)') {
    const sum =
      Number(draft.igst || 0) +
      Number(draft.cgst || 0) +
      Number(draft.sgst || 0) +
      Number(draft.interest || 0) +
      Number(draft.fee234eOrLateFee || 0) +
      Number(draft.penalty || 0) +
      Number(draft.otherAmount || 0);
    return Math.round(sum * 100) / 100;
  }
  const sum =
    Number(draft.taxAmount || 0) +
    Number(draft.surcharge || 0) +
    Number(draft.cess || 0) +
    Number(draft.interest || 0) +
    Number(draft.fee234eOrLateFee || 0) +
    Number(draft.penalty || 0) +
    Number(draft.otherAmount || 0);
  return Math.round(sum * 100) / 100;
}

export function validateUnifiedChallanDraft(
  draft: Partial<UnifiedChallanRecord>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (containsProhibitedSecretField(draft as unknown as Record<string, unknown>)) {
    errors.push('Prohibited credential/secret fields are strictly forbidden on challan records.');
  }

  const total = computeUnifiedChallanTotal(draft);
  if (total <= 0) {
    errors.push('Total challan amount must be greater than ₹0.');
  }

  if (!draft.code || !String(draft.code).trim()) {
    errors.push('Client selection is required.');
  }

  if (draft.module === 'Income Tax (Challan 280)') {
    if (!draft.pan || !okPan(draft.pan)) {
      errors.push('Valid 10-character PAN is required for Challan 280.');
    }
    if (!draft.majorHead || !['0020', '0021'].includes(draft.majorHead)) {
      errors.push('Major Head (0020 or 0021) is required for Challan 280.');
    }
    if (!draft.minorHead) {
      errors.push('Minor Head (100 / 300 / 400 / 106 / 107) is required for Challan 280.');
    }
  } else if (draft.module === 'TDS / TCS (Challan 281)') {
    if (draft.tan && !okTan(draft.tan)) {
      errors.push('TAN must be a valid 10-character format (e.g., DELM12345E).');
    }
    if (!draft.tan) {
      errors.push('Deductor TAN is required for Challan 281.');
    }
    if (!draft.section || !String(draft.section).trim()) {
      errors.push('TDS/TCS section code is required for Challan 281.');
    }
    if (!draft.majorHead || !['0020', '0021'].includes(draft.majorHead)) {
      errors.push('Major Head (0020 Company / 0021 Non-Company) is required.');
    }
    if (!draft.minorHead || !['200', '400'].includes(draft.minorHead)) {
      errors.push('Minor Head (200 Payable / 400 Regular Assessment) is required.');
    }
  } else if (draft.module === 'GST (PMT-06)') {
    if (!draft.gstin || !okGstin(draft.gstin)) {
      errors.push('Valid 15-character GSTIN is required for PMT-06 challan.');
    }
    if (!draft.taxPeriod || !String(draft.taxPeriod).trim()) {
      errors.push('Tax period (e.g., Apr 2026) is required for PMT-06.');
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface DuplicateChallanMatch {
  matchedId: string;
  reason: string;
  severity: 'blocking' | 'warning';
}

export function detectDuplicateChallanPayment(
  candidate: {
    id?: string;
    code: string;
    module: UnifiedChallanModule;
    cin?: string;
    cpin?: string;
    bsrCode?: string;
    challanSerialNo?: string;
    paymentDate?: string;
    totalAmount?: number;
  },
  existingChallans: UnifiedChallanRecord[],
): DuplicateChallanMatch | null {
  const cin = String(candidate.cin || '').trim().toUpperCase();
  const cpin = String(candidate.cpin || '').trim().toUpperCase();
  const bsr = String(candidate.bsrCode || '').trim().replace(/^0+/, '');
  const serial = String(candidate.challanSerialNo || '').trim().replace(/^0+/, '');
  const payDate = String(candidate.paymentDate || '').trim();
  const amt = Math.round(Number(candidate.totalAmount || 0));

  for (const ch of existingChallans) {
    if (candidate.id && ch.id === candidate.id) continue;
    if (ch.status === 'Cancelled' || ch.status === 'Failed') continue;

    if (cin && ch.cin && ch.cin.trim().toUpperCase() === cin) {
      return {
        matchedId: ch.id,
        reason: `Duplicate CIN "${cin}" already recorded on challan ${ch.id} (${ch.status}).`,
        severity: 'blocking',
      };
    }
    if (cpin && ch.cpin && ch.cpin.trim().toUpperCase() === cpin) {
      return {
        matchedId: ch.id,
        reason: `Duplicate CPIN "${cpin}" already recorded on challan ${ch.id} (${ch.status}).`,
        severity: 'blocking',
      };
    }
    if (
      bsr &&
      serial &&
      payDate &&
      String(ch.bsrCode || '').trim().replace(/^0+/, '') === bsr &&
      String(ch.challanSerialNo || '').trim().replace(/^0+/, '') === serial &&
      String(ch.paymentDate || '').trim() === payDate
    ) {
      return {
        matchedId: ch.id,
        reason: `Duplicate BSR (${candidate.bsrCode}) + Challan Serial (${candidate.challanSerialNo}) + Date (${payDate}) matches challan ${ch.id}.`,
        severity: 'blocking',
      };
    }
    if (
      ch.status === 'Paid – Verified' &&
      ch.code === candidate.code &&
      ch.module === candidate.module &&
      payDate &&
      ch.paymentDate === payDate &&
      amt > 0 &&
      Math.round(ch.totalAmount) === amt
    ) {
      return {
        matchedId: ch.id,
        reason: `Potential duplicate: Verified payment of ${money(amt)} on ${payDate} already exists for ${ch.code} (${ch.id}).`,
        severity: 'warning',
      };
    }
  }
  return null;
}

export function prepareOrUpdateUnifiedChallan(
  prev: AppState,
  user: AppUser | null | undefined,
  input: Omit<
    UnifiedChallanRecord,
    'id' | 'createdAt' | 'updatedAt' | 'totalAmount' | 'portalId' | 'portalName' | 'portalUrl' | 'challanType'
  > & {
    id?: string;
    targetStatus?: 'Draft' | 'Prepared';
  },
): { nextState: AppState; challan?: UnifiedChallanRecord; error?: string } {
  const suiteId = moduleToSuiteId(input.module);
  if (!hasSuiteFeaturePermission(user, suiteId, 'prepareChallan') && !isAdminUser(user)) {
    return {
      nextState: prev,
      error: `Permission denied: "${user?.role || 'Guest'}" cannot prepare challans in ${suiteId.toUpperCase()}.`,
    };
  }

  const portals = getEffectivePortalConfigs(prev);
  const portalKey = getDefaultPortalKeyForModule(input.module);
  const portal = portals.find((p) => p.key === portalKey) || portals[0];
  const urlCheck = validateOfficialPortalUrl(portal.url);
  if (!urlCheck.ok || !urlCheck.normalizedUrl) {
    return { nextState: prev, error: urlCheck.error };
  }

  const challanType: UnifiedChallanRecord['challanType'] =
    input.module === 'Income Tax (Challan 280)'
      ? 'Challan 280'
      : input.module === 'GST (PMT-06)'
      ? 'PMT-06'
      : 'Challan 281';

  const totalAmount = computeUnifiedChallanTotal(input);
  const now = new Date().toISOString();
  const actor = user?.name || user?.username || 'Operator';

  const existing = input.id ? (prev.unifiedChallans || []).find((c) => c.id === input.id) : undefined;
  const status: ChallanPaymentStatus =
    input.targetStatus === 'Draft' ? 'Draft' : 'Prepared';

  const candidate: UnifiedChallanRecord = {
    ...existing,
    ...input,
    id: existing?.id || `uch-${uid()}`,
    challanType,
    ay: input.ay || ayOf(input.fy) || '2027-28',
    totalAmount,
    status,
    portalId: portal.id,
    portalName: portal.label,
    portalUrl: urlCheck.normalizedUrl,
    preparedBy: actor,
    preparedAt: now,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  if (status === 'Prepared') {
    const check = validateUnifiedChallanDraft(candidate);
    if (!check.valid) {
      return { nextState: prev, error: check.errors.join(' ') };
    }
  } else if (containsProhibitedSecretField(candidate as unknown as Record<string, unknown>)) {
    return { nextState: prev, error: 'Prohibited credential fields detected.' };
  }

  const nextChallans = existing
    ? (prev.unifiedChallans || []).map((c) => (c.id === candidate.id ? candidate : c))
    : [candidate, ...(prev.unifiedChallans || [])];

  const auditEntry: ChallanAuditEntry = {
    id: `caud-${uid()}`,
    challanId: candidate.id,
    code: candidate.code,
    module: candidate.module,
    action: existing ? 'CHALLAN_UPDATED' : 'CHALLAN_CREATED',
    fromStatus: existing?.status,
    toStatus: candidate.status,
    actorId: user?.id || 'operator',
    actorName: actor,
    actorRole: user?.role || 'Staff',
    timestamp: now,
    details: `${candidate.challanType} ${candidate.status} for ${candidate.code} · ${money(candidate.totalAmount)}`,
    portalUrl: candidate.portalUrl,
  };

  return {
    challan: candidate,
    nextState: {
      ...prev,
      unifiedChallans: nextChallans,
      challanAuditLogs: [auditEntry, ...(prev.challanAuditLogs || [])].slice(0, 500),
      auditLogs: [
        {
          id: uid(),
          timestamp: now,
          module: (candidate.module === 'Income Tax (Challan 280)' ? 'Income Tax' : candidate.module === 'GST (PMT-06)' ? 'GST' : 'TDS Control') as 'Income Tax' | 'GST' | 'TDS Control',
          summary: auditEntry.details,
          code: candidate.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    },
  };
}

export function reviewUnifiedChallan(
  prev: AppState,
  user: AppUser | null | undefined,
  challanId: string,
  remarks?: string,
): { nextState: AppState; error?: string } {
  const target = (prev.unifiedChallans || []).find((c) => c.id === challanId);
  if (!target) return { nextState: prev, error: 'Challan record not found.' };

  const suiteId = moduleToSuiteId(target.module);
  if (!hasSuiteFeaturePermission(user, suiteId, 'reviewChallan') && !isAdminUser(user)) {
    return { nextState: prev, error: 'Permission denied: reviewChallan right is required.' };
  }

  const check = validateUnifiedChallanDraft(target);
  if (!check.valid) {
    return { nextState: prev, error: check.errors.join(' ') };
  }

  const now = new Date().toISOString();
  const actor = user?.name || user?.username || 'Reviewer';
  const nextChallan: UnifiedChallanRecord = {
    ...target,
    status: 'Awaiting Payment',
    reviewedBy: actor,
    reviewedAt: now,
    remarks: remarks ? `${target.remarks ? `${target.remarks} · ` : ''}${remarks}` : target.remarks,
    updatedAt: now,
  };

  const auditEntry: ChallanAuditEntry = {
    id: `caud-${uid()}`,
    challanId: target.id,
    code: target.code,
    module: target.module,
    action: 'CHALLAN_REVIEWED_READY_FOR_PAYMENT',
    fromStatus: target.status,
    toStatus: 'Awaiting Payment',
    actorId: user?.id || 'reviewer',
    actorName: actor,
    actorRole: user?.role || 'Reviewer',
    timestamp: now,
    details: `${target.challanType} reviewed & marked Awaiting Payment (${money(target.totalAmount)})`,
  };

  return {
    nextState: {
      ...prev,
      unifiedChallans: (prev.unifiedChallans || []).map((c) => (c.id === target.id ? nextChallan : c)),
      challanAuditLogs: [auditEntry, ...(prev.challanAuditLogs || [])].slice(0, 500),
      auditLogs: [
        {
          id: uid(),
          timestamp: now,
          module: (target.module === 'Income Tax (Challan 280)' ? 'Income Tax' : target.module === 'GST (PMT-06)' ? 'GST' : 'TDS Control') as 'Income Tax' | 'GST' | 'TDS Control',
          summary: auditEntry.details,
          code: target.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    },
  };
}

/**
 * Guided handoff to the official government portal.
 * STRICT RULE: ONLY sets status to 'Payment Initiated' — NEVER simulates bank success or marks 'Paid – Verified'.
 */
export function initiateOfficialPortalPayment(
  prev: AppState,
  user: AppUser | null | undefined,
  challanId: string,
  portalKey?: OfficialPortalUrlConfig['key'],
): { nextState: AppState; portalUrl?: string; error?: string } {
  const target = (prev.unifiedChallans || []).find((c) => c.id === challanId);
  if (!target) return { nextState: prev, error: 'Challan record not found.' };

  const suiteId = moduleToSuiteId(target.module);
  if (!hasSuiteFeaturePermission(user, suiteId, 'authorizePayment')) {
    return {
      nextState: prev,
      error: `Permission denied: "${user?.role || 'User'}" lacks authorizePayment right. Only authorized senior/partner/admin users can initiate official portal payment.`,
    };
  }

  if (target.status === 'Paid – Verified' || target.status === 'Cancelled') {
    return {
      nextState: prev,
      error: `Cannot initiate payment when challan status is "${target.status}".`,
    };
  }

  const check = validateUnifiedChallanDraft(target);
  if (!check.valid) {
    return { nextState: prev, error: check.errors.join(' ') };
  }

  const portals = getEffectivePortalConfigs(prev);
  const chosenPortal =
    (portalKey ? portals.find((p) => p.key === portalKey) : undefined) ||
    portals.find((p) => p.key === getDefaultPortalKeyForModule(target.module)) ||
    portals[0];

  const urlCheck = validateOfficialPortalUrl(chosenPortal.url);
  if (!urlCheck.ok || !urlCheck.normalizedUrl) {
    return { nextState: prev, error: urlCheck.error };
  }

  const now = new Date().toISOString();
  const actor = user?.name || user?.username || 'Authorizer';

  const nextChallan: UnifiedChallanRecord = {
    ...target,
    status: 'Payment Initiated',
    portalId: chosenPortal.id,
    portalName: chosenPortal.label,
    portalUrl: urlCheck.normalizedUrl,
    authorizedBy: target.authorizedBy || actor,
    authorizedAt: target.authorizedAt || now,
    initiatedBy: actor,
    initiatedAt: now,
    reconciledToSuite: false,
    updatedAt: now,
  };

  const auditEntry: ChallanAuditEntry = {
    id: `caud-${uid()}`,
    challanId: target.id,
    code: target.code,
    module: target.module,
    action: 'OFFICIAL_PORTAL_HANDOFF_INITIATED',
    fromStatus: target.status,
    toStatus: 'Payment Initiated',
    actorId: user?.id || 'authorizer',
    actorName: actor,
    actorRole: user?.role || 'Authorizer',
    timestamp: now,
    details: `Guided handoff opened for ${chosenPortal.label} (${money(target.totalAmount)}). Awaiting user OTP/CAPTCHA/DSC & bank completion on official portal.`,
    portalUrl: urlCheck.normalizedUrl,
  };

  return {
    portalUrl: urlCheck.normalizedUrl,
    nextState: {
      ...prev,
      unifiedChallans: (prev.unifiedChallans || []).map((c) => (c.id === target.id ? nextChallan : c)),
      challanAuditLogs: [auditEntry, ...(prev.challanAuditLogs || [])].slice(0, 500),
      auditLogs: [
        {
          id: uid(),
          timestamp: now,
          module: (target.module === 'Income Tax (Challan 280)' ? 'Income Tax' : target.module === 'GST (PMT-06)' ? 'GST' : 'TDS Control') as 'Income Tax' | 'GST' | 'TDS Control',
          summary: auditEntry.details,
          code: target.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    },
  };
}

export function archiveChallanReceiptToState(
  prev: AppState,
  challan: UnifiedChallanRecord,
  actor = 'Practice Operator',
): AppState {
  if (!challan.receiptFileName && !challan.receiptVaultFileId && !challan.cin && !challan.cpin) {
    return prev;
  }
  const suiteLabel: ComplianceDocument['suite'] =
    challan.module === 'Income Tax (Challan 280)'
      ? 'Income Tax'
      : challan.module === 'GST (PMT-06)'
      ? 'GST'
      : 'TDS/TCS';

  const docCategory: ComplianceDocument['category'] =
    challan.module === 'Income Tax (Challan 280)'
      ? 'Other Supporting Doc'
      : challan.module === 'GST (PMT-06)'
      ? 'Other Supporting Doc'
      : 'Challan 281 Counterfoil';

  const docId = challan.receiptDocId || `doc-ch-${challan.id}`;
  const refNo = challan.cin || challan.cpin || challan.challanSerialNo || challan.id;
  const nowIso = new Date().toISOString();

  const doc: ComplianceDocument = {
    id: docId,
    code: challan.code,
    fy: challan.fy,
    q: challan.quarter || 'Q1',
    form: challan.challanType,
    category: docCategory,
    title: `${challan.challanType} Receipt · ${refNo} · ${money(challan.totalAmount)}`,
    docDate: challan.paymentDate || todayISO(),
    status: challan.status === 'Paid – Verified' ? 'Verified' : 'Pending Review',
    refNo,
    fileName: challan.receiptFileName || `${challan.challanType.replace(/\s+/g, '_')}_${refNo}.pdf`,
    serverFileId: challan.receiptVaultFileId,
    version: 1,
    suite: suiteLabel,
    remarks: `Portal: ${challan.sourcePortal || challan.portalName} · BSR: ${challan.bsrCode || '—'} · CIN/CPIN: ${refNo}`,
    updatedAt: nowIso,
  };

  const existingDocs = prev.documents || [];
  const nextDocs = existingDocs.some((d) => d.id === docId)
    ? existingDocs.map((d) => (d.id === docId ? doc : d))
    : [doc, ...existingDocs];

  return syncSuiteDocToCentralRepo(
    {
      ...prev,
      documents: nextDocs,
    },
    doc,
    actor
  );
}

/**
 * Reconciles ONLY challans with status === 'Paid – Verified' into IT 280, TDS 281, or GST PMT-06 / Cash Ledger.
 * Rejects any unverified status ('Payment Initiated', 'Payment Pending Confirmation', etc.).
 */
export function reconcileVerifiedChallanIntoState(
  prev: AppState,
  challan: UnifiedChallanRecord,
  actor = 'Authorizer',
): AppState {
  if (challan.status !== 'Paid – Verified') return prev;
  if (!challan.cin && !challan.cpin && !challan.challanSerialNo) return prev;

  let nextState = archiveChallanReceiptToState(prev, challan, actor);
  const payDate = challan.paymentDate || todayISO();

  if (challan.module === 'Income Tax (Challan 280)') {
    const minorMeta = IT_280_MINOR_HEADS.find((m) => m.code === challan.minorHead);
    const recId = challan.reconciledRef || `ch280-${challan.id}`;
    const row: TaxChallan280Record = {
      id: recId,
      code: challan.code,
      fy: challan.fy,
      pan: challan.pan || '',
      paymentType: minorMeta?.paymentType || 'Self-Assessment Tax (300)',
      bsrCode: challan.bsrCode || '',
      challanNo: challan.challanSerialNo || challan.cin || '',
      depositDate: payDate,
      taxAmount: challan.taxAmount,
      surcharge: challan.surcharge,
      cess: challan.cess,
      interest: challan.interest,
      totalAmount: challan.totalAmount,
      status: 'Verified',
      remarks: `Verified via ${challan.sourcePortal || challan.portalName}${challan.cin ? ` · CIN ${challan.cin}` : ''}`,
    };
    const existing = nextState.itChallans280 || [];
    const nextList = existing.some((r) => r.id === recId)
      ? existing.map((r) => (r.id === recId ? row : r))
      : [row, ...existing];

    nextState = {
      ...nextState,
      itChallans280: nextList,
      unifiedChallans: (nextState.unifiedChallans || []).map((c) =>
        c.id === challan.id
          ? { ...c, reconciledToSuite: true, reconciledRef: recId, receiptDocId: `doc-ch-${challan.id}` }
          : c
      ),
    };
    return nextState;
  }

  if (challan.module === 'TDS / TCS (Challan 281)') {
    const q: QuarterKey = challan.quarter || 'Q1';
    const filings = [...(nextState.records || [])];
    const targetIdx = filings.findIndex(
      (f) =>
        (challan.linkedFilingId && f.id === challan.linkedFilingId) ||
        (f.code === challan.code && f.fy === challan.fy && f.q === q)
    );
    const chRowId = challan.reconciledRef || `tds281-${challan.id}`;
    const chRow: ChallanRow = {
      id: chRowId,
      fy: challan.fy,
      ay: challan.ay,
      majorHead: challan.majorHead,
      minorHead: challan.minorHead,
      natureOfPayment: challan.natureOfPayment,
      section: challan.section || '194C',
      paymentType: challan.minorHead === '400' ? 'Demand Payment' : 'Regular',
      bankName: challan.bankName,
      bsr: challan.bsrCode || '',
      date: payDate,
      challanNo: challan.challanSerialNo || challan.cin || '',
      tdsAmt: String(challan.taxAmount),
      surch: String(challan.surcharge || 0),
      cess: String(challan.cess || 0),
      interest: String(challan.interest || 0),
      fee234e: String(challan.fee234eOrLateFee || 0),
      total: String(challan.totalAmount),
      status: 'Verified',
    };

    if (targetIdx >= 0) {
      const f = filings[targetIdx];
      const existingRows = f.challans || [];
      const nextRows = existingRows.some((r) => r.id === chRowId)
        ? existingRows.map((r) => (r.id === chRowId ? chRow : r))
        : [chRow, ...existingRows];
      filings[targetIdx] = { ...f, challans: nextRows };
    } else {
      const secUpper = String(challan.section || '').toUpperCase();
      const formName = secUpper.startsWith('206') || secUpper.startsWith('406')
        ? formOf('27EQ').f
        : secUpper.startsWith('195')
        ? formOf('27Q').f
        : secUpper === '192' || secUpper === '392'
        ? formOf('24Q').f
        : formOf('26Q').f;

      const created = mkRec({
        code: challan.code,
        fy: challan.fy,
        q,
        form: formName,
        status: 'In Preparation',
      });
      created.notes = 'Created from Verified Challan 281 Payment';
      created.challans = [chRow];
      filings.unshift(created);
    }

    nextState = {
      ...nextState,
      records: filings,
      unifiedChallans: (nextState.unifiedChallans || []).map((c) =>
        c.id === challan.id
          ? { ...c, reconciledToSuite: true, reconciledRef: chRowId, receiptDocId: `doc-ch-${challan.id}` }
          : c
      ),
    };
    return nextState;
  }

  // GST (PMT-06) -> upsert gstChallans & credit gstLedgers once
  const gstChId = challan.reconciledRef || `gstch-${challan.id}`;
  const period = challan.taxPeriod || 'Monthly';
  const gstRow: GstChallanRecord = {
    id: gstChId,
    code: challan.code,
    fy: challan.fy,
    gstin: challan.gstin || '',
    cpin: challan.cpin || challan.cin || '',
    challanDate: payDate,
    period,
    igst: challan.igst,
    cgst: challan.cgst,
    sgst: challan.sgst,
    cess: challan.otherAmount || 0,
    interest: challan.interest,
    lateFee: challan.fee234eOrLateFee,
    totalAmount: challan.totalAmount,
    paymentMode:
      challan.paymentMode === 'NEFT/RTGS' ||
      challan.paymentMode === 'UPI' ||
      challan.paymentMode === 'Over the Counter'
        ? challan.paymentMode
        : 'Net Banking',
    status: 'Paid',
    remarks: `Verified via ${challan.sourcePortal || 'GST Portal'}${challan.cin ? ` · CIN ${challan.cin}` : ''}`,
  };

  const existingGstCh = nextState.gstChallans || [];
  const nextGstCh = existingGstCh.some((r) => r.id === gstChId)
    ? existingGstCh.map((r) => (r.id === gstChId ? gstRow : r))
    : [gstRow, ...existingGstCh];

  let nextLedgers = [...(nextState.gstLedgers || [])];
  if (!challan.gstCashLedgerPosted) {
    const ledIdx = nextLedgers.findIndex(
      (l) => l.code === challan.code && l.fy === challan.fy && (!challan.gstin || l.gstin === challan.gstin)
    );
    if (ledIdx >= 0) {
      const l = nextLedgers[ledIdx];
      nextLedgers[ledIdx] = {
        ...l,
        cashIgst: (l.cashIgst || 0) + (challan.igst || 0),
        cashCgst: (l.cashCgst || 0) + (challan.cgst || 0),
        cashSgst: (l.cashSgst || 0) + (challan.sgst || 0),
        cashCess: (l.cashCess || 0) + (challan.otherAmount || 0),
      };
    } else {
      const createdLedger: GstElectronicLedgerRecord = {
        id: `gled-${uid()}`,
        code: challan.code,
        fy: challan.fy,
        period,
        gstin: challan.gstin || '',
        cashIgst: challan.igst || 0,
        cashCgst: challan.cgst || 0,
        cashSgst: challan.sgst || 0,
        cashCess: challan.otherAmount || 0,
        creditIgst: 0,
        creditCgst: 0,
        creditSgst: 0,
        creditCess: 0,
        liabilityIgst: 0,
        liabilityCgst: 0,
        liabilitySgst: 0,
        liabilityCess: 0,
        interestDue: 0,
        lateFeeDue: 0,
        updatedAt: new Date().toISOString(),
      };
      nextLedgers = [createdLedger, ...nextLedgers];
    }
  }

  return {
    ...nextState,
    gstChallans: nextGstCh,
    gstLedgers: nextLedgers,
    unifiedChallans: (nextState.unifiedChallans || []).map((c) =>
      c.id === challan.id
        ? {
            ...c,
            reconciledToSuite: true,
            gstCashLedgerPosted: true,
            reconciledRef: gstChId,
            receiptDocId: `doc-ch-${challan.id}`,
          }
        : c
    ),
  };
}

export function recordOfficialPaymentOutcome(
  prev: AppState,
  user: AppUser | null | undefined,
  params: {
    challanId: string;
    outcomeStatus: Extract<
      ChallanPaymentStatus,
      | 'Paid – Verified'
      | 'Payment Pending Confirmation'
      | 'Failed'
      | 'Cancelled'
      | 'Requires Manual Verification'
    >;
    cin?: string;
    crn?: string;
    cpin?: string;
    bsrCode?: string;
    challanSerialNo?: string;
    bankRefNo?: string;
    bankName?: string;
    paymentDate?: string;
    sourcePortal?: string;
    receiptFileName?: string;
    receiptVaultFileId?: string;
    remarks?: string;
    acknowledgeDuplicateWarning?: boolean;
  },
): { nextState: AppState; duplicateMatch?: DuplicateChallanMatch | null; error?: string } {
  const target = (prev.unifiedChallans || []).find((c) => c.id === params.challanId);
  if (!target) return { nextState: prev, error: 'Challan record not found.' };

  const suiteId = moduleToSuiteId(target.module);
  if (params.outcomeStatus === 'Paid – Verified') {
    if (!hasSuiteFeaturePermission(user, suiteId, 'authorizePayment')) {
      return {
        nextState: prev,
        error: 'Permission denied: authorizePayment permission is required to verify and post official portal payments.',
      };
    }
  } else if (
    !hasSuiteFeaturePermission(user, suiteId, 'authorizePayment') &&
    !hasSuiteFeaturePermission(user, suiteId, 'reviewChallan')
  ) {
    return {
      nextState: prev,
      error: 'Permission denied: reviewChallan or authorizePayment permission is required to update payment status.',
    };
  }

  if (containsProhibitedSecretField(params as unknown as Record<string, unknown>)) {
    return { nextState: prev, error: 'Prohibited secret fields are not accepted.' };
  }

  if (params.outcomeStatus === 'Paid – Verified') {
    const hasOfficialRef = Boolean(
      (params.cin && params.cin.trim()) ||
      (params.cpin && params.cpin.trim()) ||
      (params.challanSerialNo && params.challanSerialNo.trim())
    );
    if (!hasOfficialRef) {
      return {
        nextState: prev,
        error: 'CIN, CPIN, or Challan Serial Number from the official portal receipt is mandatory before marking Paid – Verified.',
      };
    }
    if (!params.paymentDate) {
      return { nextState: prev, error: 'Official payment / deposit date is mandatory.' };
    }
  }

  const dup = detectDuplicateChallanPayment(
    {
      id: target.id,
      code: target.code,
      module: target.module,
      cin: params.cin,
      cpin: params.cpin,
      bsrCode: params.bsrCode,
      challanSerialNo: params.challanSerialNo,
      paymentDate: params.paymentDate,
      totalAmount: target.totalAmount,
    },
    prev.unifiedChallans || []
  );

  if (dup && params.outcomeStatus === 'Paid – Verified') {
    if (dup.severity === 'blocking' || !params.acknowledgeDuplicateWarning) {
      return { nextState: prev, duplicateMatch: dup, error: dup.reason };
    }
  }

  const now = new Date().toISOString();
  const actor = user?.name || user?.username || 'Authorizer';

  const updated: UnifiedChallanRecord = {
    ...target,
    status: params.outcomeStatus,
    cin: params.cin?.trim().toUpperCase() || target.cin,
    crn: params.crn?.trim().toUpperCase() || target.crn,
    cpin: params.cpin?.trim().toUpperCase() || target.cpin,
    bsrCode: params.bsrCode?.trim() || target.bsrCode,
    challanSerialNo: params.challanSerialNo?.trim() || target.challanSerialNo,
    bankRefNo: params.bankRefNo?.trim() || target.bankRefNo,
    bankName: params.bankName?.trim() || target.bankName,
    paymentDate: params.paymentDate || target.paymentDate,
    sourcePortal: params.sourcePortal?.trim() || target.sourcePortal || target.portalName,
    receiptFileName: params.receiptFileName || target.receiptFileName,
    receiptVaultFileId: params.receiptVaultFileId || target.receiptVaultFileId,
    duplicateWarningAcknowledged: Boolean(dup && params.acknowledgeDuplicateWarning),
    verifiedBy: params.outcomeStatus === 'Paid – Verified' ? actor : target.verifiedBy,
    verifiedAt: params.outcomeStatus === 'Paid – Verified' ? now : target.verifiedAt,
    reconciledToSuite: params.outcomeStatus === 'Paid – Verified' ? target.reconciledToSuite : false,
    remarks: params.remarks || target.remarks,
    updatedAt: now,
  };

  let nextState: AppState = {
    ...prev,
    unifiedChallans: (prev.unifiedChallans || []).map((c) => (c.id === target.id ? updated : c)),
  };

  if (params.outcomeStatus === 'Paid – Verified') {
    nextState = reconcileVerifiedChallanIntoState(nextState, updated, actor);
  } else if (updated.receiptFileName || updated.receiptVaultFileId) {
    nextState = archiveChallanReceiptToState(nextState, updated, actor);
  }

  const auditEntry: ChallanAuditEntry = {
    id: `caud-${uid()}`,
    challanId: updated.id,
    code: updated.code,
    module: updated.module,
    action:
      params.outcomeStatus === 'Paid – Verified'
        ? 'PAYMENT_VERIFIED_AND_RECONCILED'
        : 'PAYMENT_OUTCOME_RECORDED',
    fromStatus: target.status,
    toStatus: params.outcomeStatus,
    actorId: user?.id || 'operator',
    actorName: actor,
    actorRole: user?.role || 'Operator',
    timestamp: now,
    details: `${updated.challanType} marked "${params.outcomeStatus}" (${money(updated.totalAmount)})${
      updated.cin ? ` · CIN ${updated.cin}` : updated.cpin ? ` · CPIN ${updated.cpin}` : ''
    }`,
    portalUrl: updated.portalUrl,
  };

  return {
    duplicateMatch: dup,
    nextState: {
      ...nextState,
      challanAuditLogs: [auditEntry, ...(nextState.challanAuditLogs || [])].slice(0, 500),
      auditLogs: [
        {
          id: uid(),
          timestamp: now,
          module: (updated.module === 'Income Tax (Challan 280)' ? 'Income Tax' : updated.module === 'GST (PMT-06)' ? 'GST' : 'TDS Control') as 'Income Tax' | 'GST' | 'TDS Control',
          summary: auditEntry.details,
          code: updated.code,
        },
        ...(nextState.auditLogs || []),
      ].slice(0, 200),
    },
  };
}

export function buildChallanRegisterExportRows(
  challans: UnifiedChallanRecord[],
): Array<Record<string, string | number>> {
  return challans.map((c, idx) => ({
    'Sr.': idx + 1,
    'Challan ID': c.id,
    'Module': c.module,
    'Type': c.challanType,
    'Client Code': c.code,
    'Client Name': c.clientName,
    'PAN / TAN / GSTIN': c.pan || c.tan || c.gstin || '—',
    'FY / Period': `${c.fy}${c.quarter ? ` ${c.quarter}` : c.taxPeriod ? ` ${c.taxPeriod}` : ''}`,
    'Major / Minor Head': c.module === 'GST (PMT-06)' ? 'GST Cash Ledger' : `${c.majorHead} / ${c.minorHead}`,
    'Section': c.section || '—',
    'Total Amount (INR)': c.totalAmount,
    'Status': c.status,
    'CIN / CPIN': c.cin || c.cpin || '—',
    'BSR / Serial': [c.bsrCode, c.challanSerialNo].filter(Boolean).join(' / ') || '—',
    'Payment Date': fmtD(c.paymentDate) || c.paymentDate || '—',
    'Reconciled': c.reconciledToSuite ? 'Yes' : 'No',
    'Prepared By': c.preparedBy || '—',
    'Verified By': c.verifiedBy || '—',
  }));
}

export function exportChallanRegisterExcel(
  challans: UnifiedChallanRecord[],
  fileName?: string,
): void {
  const rows = buildChallanRegisterExportRows(challans);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0 ? rows : [{ Info: 'No challan payment records available.' }]
  );
  XLSX.utils.book_append_sheet(wb, ws, 'Challan Payment Register');
  XLSX.writeFile(wb, fileName || `Challan_Payment_Register_${todayISO()}.xlsx`);
}

export function exportChallanRegisterPdf(
  challans: UnifiedChallanRecord[],
  fileName?: string,
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const rows = buildChallanRegisterExportRows(challans);

  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text('TAXMASTER PRO · Integrated Tax Challan & Official Portal Payment Register', 10, 9);
  doc.setFontSize(8);
  doc.text(`Generated ${todayISO()} · Total Records: ${rows.length}`, 10, 15.5);

  doc.setTextColor(30, 41, 59);
  let y = 28;
  if (rows.length === 0) {
    doc.setFontSize(10);
    doc.text('No challan records available for selected filters.', 12, y);
    doc.save(fileName || `Challan_Payment_Register_${todayISO()}.pdf`);
    return;
  }

  const cols = ['Type', 'Client Code', 'PAN / TAN / GSTIN', 'FY / Period', 'Total Amount (INR)', 'Status', 'CIN / CPIN', 'Payment Date'];
  const colW = Math.floor(277 / cols.length);

  const drawHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(10, topY - 4, 277, 7, 'F');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    cols.forEach((h, i) => doc.text(h.slice(0, 18), 11 + i * colW, topY));
  };

  drawHeader(y);
  y += 7;
  doc.setFontSize(7);
  for (const r of rows) {
    if (y > 195) {
      doc.addPage();
      y = 18;
      drawHeader(y);
      y += 7;
    }
    cols.forEach((c, i) => {
      doc.text(String(r[c] ?? '—').slice(0, 22), 11 + i * colW, y);
    });
    y += 5.5;
  }
  doc.save(fileName || `Challan_Payment_Register_${todayISO()}.pdf`);
}
