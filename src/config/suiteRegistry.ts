import { AppUser, SuiteId } from '../types';

export type ManagedSuiteId = Exclude<SuiteId, 'welcome'>;

export type SuiteIconKey =
  | 'receipt'
  | 'calculator'
  | 'file-check'
  | 'landmark'
  | 'credit-card'
  | 'library'
  | 'shield-check'
  | 'users-round'
  | 'bar-chart'
  | 'globe'
  | 'building-2'
  | 'folder-cog'
  | 'refresh-cw';

export interface SuiteRegistryItem {
  id: ManagedSuiteId;
  name: string;
  shortName: string;
  subtitle: string;
  description: string;
  route: string;
  iconKey: SuiteIconKey;
  accessPermissionKey: keyof AppUser['suiteAccess'];
  requiresAuth: boolean;
  enabled: boolean;
  defaultSubTab: string;
  allowedRoles: AppUser['role'][];
}

export const SUITE_REGISTRY: SuiteRegistryItem[] = [
  {
    id: 'accounting',
    name: 'Professional Accounting & Financial Reporting',
    shortName: 'Accounting',
    subtitle: 'Schedule III · Ledgers · Books vs IT Dep (1961/2025) · TB/P&L/BS',
    description:
      'Double-entry vouchers, General/Cash/Bank/Petty Cash books, Fixed Assets & Dual Tax Depreciation, Entity P&L/BS, Deferred Tax & Tally XML.',
    route: '/suite/accounting',
    iconKey: 'landmark',
    accessPermissionKey: 'accounting',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'incometax',
    name: 'Direct Taxation & Income Tax Compliance',
    shortName: 'Income Tax',
    subtitle: 'Dual Engine (IT Act 1961 & 2025) · ITR-1..7 & ITR-U · AIS/26AS',
    description:
      'Separate IT Act 1961 & 2025 statutory engines, 20-module assessee hub, dedicated ITR-1..7 & ITR-U schedules, 44AB audit, Advance Tax & notices.',
    route: '/suite/incometax',
    iconKey: 'calculator',
    accessPermissionKey: 'incometax',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'gst',
    name: 'GST Returns, Reconciliation & Compliance',
    shortName: 'GST Suite',
    subtitle: 'GSTR-1..11 · CMP-08 · ITC-04 · E-Invoice/EWB · Rule 88A · Dual IT Link',
    description:
      'Dedicated GSTR-1..11 workbenches, Sales/Purchase/RCM/E-Invoice registers, GSTR-2B recon, Electronic Ledgers & Income-tax cross-compliance.',
    route: '/suite/gst',
    iconKey: 'receipt',
    accessPermissionKey: 'gst',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'tds',
    name: 'TDS, TCS & Withholding Tax Management',
    shortName: 'TDS / TCS',
    subtitle: '1961 (24Q..27EQ) & 2025 (Cl. 392–394) · FVU/TXT · Form 16/16A/27D',
    description:
      'Dual-law TDS/TCS rate tables, RPU/FVU/TXT parser & quarter reconciliation, challan matching, Form 16/16A/27D certificates & 10 reports.',
    route: '/suite/tds',
    iconKey: 'file-check',
    accessPermissionKey: 'tds',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'welcome',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'audit',
    name: 'Audit, Assurance & Working Paper Management',
    shortName: 'Audit & Assurance',
    subtitle: 'ICAI SA 200–700 · 23 Audit Areas · 44AB / Statutory / Bank LFAR',
    description:
      'Planning, materiality, risk assessment, cash/bank/debtor/inventory/FA verification, GST/TDS & Dual IT Act checks, UDIN & reviewer sign-off.',
    route: '/suite/audit',
    iconKey: 'shield-check',
    accessPermissionKey: 'audit',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'proformas',
    name: 'ICAI Central Proforma Management Library',
    shortName: 'Proforma Library',
    subtitle: 'Categories A–M · 45+ Entity & Law-Specific Interactive Templates',
    description:
      'Centralised ICAI-aligned statutory templates with CY/PY columns, Dual IT Act 1961/2025 tags, maker-checker approval, Excel/PDF/Print.',
    route: '/suite/proformas',
    iconKey: 'library',
    accessPermissionKey: 'proformas',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'catalog',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'payroll',
    name: 'Payroll & Employee Statutory Compliance',
    shortName: 'Payroll & 24Q',
    subtitle: 'Sec 192 / Cl. 392 TDS · Old vs New Regime · EPF · ESI · PT · Form 16',
    description:
      'Employee salary structures, perquisites, EPF/ESI/PT deductions, Dual IT Act 1961/2025 monthly TDS withholding & Form 24Q/16 readiness.',
    route: '/suite/payroll',
    iconKey: 'users-round',
    accessPermissionKey: 'payroll',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'banking',
    name: 'Banking, Statements & Reconciliation',
    shortName: 'Banking & BRS',
    subtitle: 'Multi-Bank · AI Statement OCR · Auto-Match BRS · Tax Challan Recon',
    description:
      'Bank account masters, Excel/AI statement parsing, automated BRS matching & Income-tax Challan 280/281 & Interest/Refund reconciliation.',
    route: '/suite/banking',
    iconKey: 'credit-card',
    accessPermissionKey: 'banking',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'mis',
    name: 'Financial Analysis & Management Reporting',
    shortName: 'MIS & Analytics',
    subtitle: 'Ratios · 1961 vs 2025 Tax Impact · Effective Tax Rate · Executive MIS',
    description:
      'Comparative financial ratios, Book vs Tax depreciation variance, Old vs New & 1961 vs 2025 tax liability benchmarking & partner MIS packs.',
    route: '/suite/mis',
    iconKey: 'bar-chart',
    accessPermissionKey: 'mis',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'global_tax',
    name: 'Global Taxation & International Tax Advisory',
    shortName: 'Global Tax & DTAA',
    subtitle: 'Sec 6 Residency · DTAA Matrix · Rule 128 FTC (Form 67) · Form 3CEB TP',
    description:
      'Foreign income & Schedule FA, Residential Status (ROR/RNOR/NR), Bilateral DTAA comparator, Foreign Tax Credit Form 67, Transfer Pricing ALP & Structuring.',
    route: '/suite/global_tax',
    iconKey: 'globe',
    accessPermissionKey: 'global_tax',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'residency',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'company_tax',
    name: 'Company Taxation & Corporate Compliance',
    shortName: 'Corporate Tax & MCA',
    subtitle: '115BAA/BAB vs MAT 115JB · 43B(h)/40(a)/14A · ITR-6/3CD · ROC AOC-4/MGT-7',
    description:
      'Corporate tax & MAT computation, statutory disallowance schedules, ITR-6 & 44AB readiness, MCA ROC filings, Board resolutions & statutory registers.',
    route: '/suite/company_tax',
    iconKey: 'building-2',
    accessPermissionKey: 'company_tax',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'dashboard',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'utilities',
    name: 'Company Compliance, Vault & Client Governance',
    shortName: 'Company & Vault',
    subtitle: 'Client Master · Verified OCR Vault · ROC/LLP · DSC · Backup & RBAC',
    description:
      '1:1 Client Master governance, OCR Document Vault with mandatory manual verification, ROC/MCA & LLP filings, DSC tokens, SHA-256 backup & RBAC.',
    route: '/suite/utilities',
    iconKey: 'folder-cog',
    accessPermissionKey: 'utilities',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'welcome',
    allowedRoles: ['Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
  {
    id: 'updates',
    name: 'Statutory & Professional Update Centre',
    shortName: 'Update Centre',
    subtitle: 'ICAI · CBDT · CBIC · IT Act 1961/2025 Rules · Template Version Control',
    description:
      'Signed statutory update packages across ICAI, ITD, GSTN & MCA, historical version retention, portal monitors & admin approval workflow.',
    route: '/suite/updates',
    iconKey: 'refresh-cw',
    accessPermissionKey: 'updates',
    requiresAuth: true,
    enabled: true,
    defaultSubTab: 'overview',
    allowedRoles: ['Super Admin', 'Admin', 'Manager', 'Team Leader', 'Articles', 'Reviewer', 'Staff'],
  },
];

export function getSuiteRegistryEntry(id: SuiteId): SuiteRegistryItem | undefined {
  if (id === 'welcome') return undefined;
  return SUITE_REGISTRY.find((s) => s.id === id);
}

export function getSuiteRoute(id: SuiteId): string {
  if (id === 'welcome') return '/welcome';
  return getSuiteRegistryEntry(id)?.route || '/welcome';
}

export function isPublicSupportPathname(pathname: string, search = ''): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/support' || clean === '/client-support') return true;
  if (search) {
    const params = new URLSearchParams(search);
    const p = (params.get('page') || params.get('support') || '').toLowerCase();
    if (p === 'support' || p === '1' || p === 'true') return true;
  }
  return false;
}

export function parseSuiteFromPathname(pathname: string): {
  suite: SuiteId | null;
  valid: boolean;
} {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/welcome') {
    return { suite: 'welcome', valid: true };
  }
  if (clean.startsWith('/suite/')) {
    const slug = clean.slice('/suite/'.length).split('/')[0].toLowerCase();
    const match = SUITE_REGISTRY.find((s) => s.id === slug);
    if (match) {
      return { suite: match.id, valid: true };
    }
    return { suite: null, valid: false };
  }
  return { suite: 'welcome', valid: true };
}

export function isUserAuthorizedForSuite(
  user:
    | Pick<
        AppUser,
        | 'active'
        | 'role'
        | 'suiteAccess'
        | 'canLogin'
        | 'accountStatus'
        | 'permissionDuration'
        | 'permissionExpiresAt'
      >
    | null
    | undefined,
  suiteId: SuiteId
): { authorized: boolean; reason?: string } {
  if (!user) {
    return { authorized: false, reason: 'Operator authentication is required.' };
  }
  const acctStatus = user.accountStatus || (user.active ? 'Active' : 'Suspended');
  if (!user.active || user.canLogin === false || acctStatus !== 'Active') {
    return {
      authorized: false,
      reason:
        acctStatus === 'Pending Setup'
          ? 'Operator account is pending administrator activation and suite allocation.'
          : acctStatus === 'Locked'
          ? 'Operator account is locked due to security policy.'
          : 'Operator account is suspended or login access is revoked.',
    };
  }
  if (user.permissionDuration === 'Temporary' && user.permissionExpiresAt) {
    const expMs = new Date(user.permissionExpiresAt).getTime();
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(user.permissionExpiresAt);
    const adjusted = isDateOnly ? expMs + 24 * 60 * 60 * 1000 - 1 : expMs;
    if (!Number.isNaN(adjusted) && Date.now() > adjusted) {
      return {
        authorized: false,
        reason: 'Temporary access permissions have expired. Contact Administrator.',
      };
    }
  }
  if (suiteId === 'welcome') {
    return { authorized: true };
  }
  const entry = getSuiteRegistryEntry(suiteId);
  if (!entry) {
    return { authorized: false, reason: 'Unknown suite identifier.' };
  }
  if (!entry.enabled) {
    return { authorized: false, reason: `${entry.name} is currently disabled by administrator policy.` };
  }
  if (user.role === 'Super Admin') {
    return { authorized: true };
  }
  const rawFlag = (user.suiteAccess as Record<string, boolean | undefined> | undefined)?.[
    entry.accessPermissionKey
  ];
  const hasPermission = Boolean(rawFlag);
  if (!hasPermission) {
    return {
      authorized: false,
      reason: `Access Locked: Your account (${user.role}) does not have an active allocation for ${entry.name}.`,
    };
  }
  return { authorized: true };
}
