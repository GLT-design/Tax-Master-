import { SuiteId } from '../types';
import { ManagedSuiteId } from './suiteRegistry';

export type SuiteMenuCategoryId =
  | 'masters'
  | 'transactions'
  | 'compliance'
  | 'reconciliation'
  | 'reports'
  | 'admin';

export interface SuiteMenuCategoryMeta {
  id: SuiteMenuCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export const SUITE_MENU_CATEGORIES: SuiteMenuCategoryMeta[] = [
  {
    id: 'masters',
    label: 'Master Data',
    shortLabel: 'Masters',
    description: 'Entity masters, registrations, directories & statutory rate tables',
  },
  {
    id: 'transactions',
    label: 'Transactions & Computation',
    shortLabel: 'Compute',
    description: 'Vouchers, ledgers, tax computations, challans & working sheets',
  },
  {
    id: 'compliance',
    label: 'Compliance & Filings',
    shortLabel: 'Compliance',
    description: 'Return preparation, statutory filings, certificates & forms',
  },
  {
    id: 'reconciliation',
    label: 'Reconciliation & Audit',
    shortLabel: 'Recon & Audit',
    description: '2B/26AS/BRS matching, FVU validation, disallowances & notices',
  },
  {
    id: 'reports',
    label: 'Reports & Analytics',
    shortLabel: 'Reports',
    description: 'Financial statements, executive MIS, comparisons & exports',
  },
  {
    id: 'admin',
    label: 'Administration & Portals',
    shortLabel: 'Admin',
    description: 'Due date calendars, portal access, backups, security & settings',
  },
];

export type SuiteMenuIconKey =
  | 'dashboard'
  | 'layers'
  | 'book'
  | 'receipt'
  | 'building'
  | 'users'
  | 'wallet'
  | 'gavel'
  | 'json'
  | 'calendar'
  | 'calculator'
  | 'file-check'
  | 'scale'
  | 'compare'
  | 'spreadsheet'
  | 'folder'
  | 'award'
  | 'terminal'
  | 'printer'
  | 'sparkles'
  | 'checklist'
  | 'bell'
  | 'archive'
  | 'database'
  | 'key'
  | 'shield'
  | 'settings'
  | 'sliders'
  | 'clipboard'
  | 'lifebuoy'
  | 'library'
  | 'landmark'
  | 'credit-card'
  | 'globe'
  | 'upload'
  | 'bar-chart'
  | 'refresh'
  | 'history'
  | 'server';

export interface SuiteSubAction {
  kind:
    | 'itr_form'
    | 'itr_1961_form'
    | 'itr_2025_form'
    | 'gst_form'
    | 'gst_reg_tab'
    | 'tds_form'
    | 'tds_fvu'
    | 'payroll_sub';
  value: string;
}

export interface SuiteSubMenuItem {
  id: string;
  targetMenuId: string;
  label: string;
  description: string;
  subAction?: SuiteSubAction;
}

export interface SuiteMenuBlueprint {
  id: string;
  label: string;
  description: string;
  category: SuiteMenuCategoryId;
  frequentlyUsed?: boolean;
  iconKey: SuiteMenuIconKey;
  children?: SuiteSubMenuItem[];
}

export const SUITE_MENU_BLUEPRINTS: Record<ManagedSuiteId, SuiteMenuBlueprint[]> = {
  incometax: [
    {
      id: 'dashboard',
      label: 'IT Compliance Hub & ITR Forms',
      description: 'Executive assessee KPIs, interactive ITR-1..7 & ITR-U studio & readiness',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'dashboard',
    },
    {
      id: 'imports',
      label: 'Pre-filled / Docs / 26AS',
      description: 'JSON prefill ingestion, AIS/TIS credit match & Form 26AS import',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'json',
    },
    {
      id: 'statutory_engine',
      label: '1961 vs 2025 Engine & Map',
      description: 'Section-to-clause statutory crosswalk and transitional applicability',
      category: 'transactions',
      iconKey: 'scale',
    },
    {
      id: 'tracker',
      label: 'ITR Tracker & Tax Engine',
      description: 'Client-wise computation tracker, Old vs New regime & Ack register',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'calculator',
    },
    {
      id: 'losses',
      label: 'Losses & Challan 280',
      description: '8-year loss carry-forward schedule & self-assessment/advance tax',
      category: 'reconciliation',
      iconKey: 'wallet',
    },
    {
      id: 'notices',
      label: 'IT Notices & Appeals',
      description: 'Sec 143(1)/148/156 notice tracking, e-proceedings & appeal drafts',
      category: 'reconciliation',
      iconKey: 'gavel',
    },
    {
      id: 'compare',
      label: 'Client Comparison',
      description: 'Multi-client & YoY effective tax rate comparison analytics',
      category: 'reports',
      iconKey: 'compare',
    },
    {
      id: 'calendar',
      label: 'IT Due Dates & Portals',
      description: 'Statutory advance tax/ITR due dates & IT e-Filing portal monitor',
      category: 'admin',
      iconKey: 'calendar',
    },
  ],

  gst: [
    {
      id: 'dashboard',
      label: 'GST 15-Module Hub',
      description: 'Practice-wide GST filing overview, ITC risk KPIs & quick launch',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'dashboard',
    },
    {
      id: 'returns_hub',
      label: 'GSTR-1..11 Return Forms',
      description: 'Full suite of monthly, quarterly, annual & special GST return workbenches',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'layers',
      children: [
        { id: 'gstr-1', targetMenuId: 'returns_hub', label: 'GSTR-1 & 1A (Outward)', description: 'B2B, B2CL, B2CS, exports, CDNR & HSN summary', subAction: { kind: 'gst_form', value: 'GSTR-1' } },
        { id: 'gstr-3b', targetMenuId: 'returns_hub', label: 'GSTR-3B (Summary & Offset)', description: 'Rule 88A ITC utilization, RCM liability & cash payment', subAction: { kind: 'gst_form', value: 'GSTR-3B' } },
        { id: 'gstr-4', targetMenuId: 'returns_hub', label: 'CMP-08 & GSTR-4 (Comp)', description: 'Composition taxpayer quarterly & annual filings', subAction: { kind: 'gst_form', value: 'GSTR-4' } },
        { id: 'gstr-6', targetMenuId: 'returns_hub', label: 'GSTR-6 / 7 / 8 (ISD/TDS/TCS)', description: 'Input service distribution, Govt TDS & e-commerce TCS', subAction: { kind: 'gst_form', value: 'GSTR-6' } },
        { id: 'gstr-9', targetMenuId: 'returns_hub', label: 'GSTR-9 & 9C (Annual)', description: 'Annual return & reconciliation statement with audit tables', subAction: { kind: 'gst_form', value: 'GSTR-9' } },
      ],
    },
    {
      id: 'registers_ledgers',
      label: 'Sales/Pur/RCM & Ledgers',
      description: 'Taxable supply registers, Rule 88A electronic ledgers & E-Invoice/EWB',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'book',
      children: [
        { id: 'reg-sales', targetMenuId: 'registers_ledgers', label: 'Sales Register (Outward)', description: 'Invoice-level outward B2B/B2C/Export tax register', subAction: { kind: 'gst_reg_tab', value: 'sales' } },
        { id: 'reg-pur', targetMenuId: 'registers_ledgers', label: 'Purchase Register (Inward)', description: 'Eligible input tax credit register & vendor GSTINs', subAction: { kind: 'gst_reg_tab', value: 'purchase' } },
        { id: 'reg-rcm', targetMenuId: 'registers_ledgers', label: 'RCM & Blocked ITC 17(5)', description: 'Reverse charge liabilities & ineligible credit tracker', subAction: { kind: 'gst_reg_tab', value: 'rcm' } },
        { id: 'reg-ledgers', targetMenuId: 'registers_ledgers', label: 'Electronic Cash/Credit Ledgers', description: 'Live Rule 88A offset calculator & PMT-06 balance', subAction: { kind: 'gst_reg_tab', value: 'ledgers' } },
        { id: 'reg-einv', targetMenuId: 'registers_ledgers', label: 'E-Invoice (IRN) & E-Way Bill', description: 'IRN generation tracking & EWB movement register', subAction: { kind: 'gst_reg_tab', value: 'einvoice' } },
      ],
    },
    {
      id: 'challans',
      label: 'Challans & Cash Ledger',
      description: 'PMT-06 challan creation, CPIN tracking & electronic cash ledger',
      category: 'transactions',
      iconKey: 'wallet',
    },
    {
      id: 'registrations',
      label: 'GST Registrations',
      description: 'Client GSTIN directory, state codes, scheme types & ARN records',
      category: 'masters',
      iconKey: 'building',
    },
    {
      id: 'masters',
      label: 'Vendors, Parties & HSN',
      description: 'GST party master, vendor GSTIN validation & HSN/SAC tax rate master',
      category: 'masters',
      iconKey: 'users',
    },
    {
      id: 'workspace',
      label: '2B Recon & Register',
      description: 'Books vs GSTR-2B ITC matching, mismatches & supplier follow-up',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'receipt',
    },
    {
      id: 'notices',
      label: 'Notices & AI Reply',
      description: 'DRC-01 / ASMT-10 notice log & structured statutory reply drafting',
      category: 'reconciliation',
      iconKey: 'gavel',
    },
    {
      id: 'json',
      label: 'GSTN JSON Import / Export',
      description: 'Offline GSTN JSON schema import/export & batch validation',
      category: 'reports',
      iconKey: 'json',
    },
    {
      id: 'calendar',
      label: 'Due Dates & GSTN Portal',
      description: 'Monthly/QRMP due date schedule & GSTN portal connectivity check',
      category: 'admin',
      iconKey: 'calendar',
    },
  ],

  tds: [
    {
      id: 'welcome',
      label: 'TDS / TCS Welcome',
      description: 'Dual-act TDS/TCS launchpad, quick actions & active sections overview',
      category: 'compliance',
      iconKey: 'dashboard',
    },
    {
      id: 'invoice_tds',
      label: 'AI Invoice TDS Analyzer',
      description: 'AI invoice reading, dual-act 1961/2025 calculation, working papers & register sync',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'sparkles',
    },
    {
      id: 'filing',
      label: 'Quarterly Returns',
      description: 'Q1–Q4 return tracker across 24Q, 26Q, 27Q & 27EQ with recurring setup',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'file-check',
      children: [
        { id: 'tds-all', targetMenuId: 'filing', label: 'All Forms (Q1–Q4 Register)', description: 'Combined view across all TDS/TCS forms', subAction: { kind: 'tds_form', value: 'all' } },
        { id: 'tds-24q', targetMenuId: 'filing', label: 'Form 24Q (Salary · 192/392)', description: 'Quarterly employee salary TDS returns', subAction: { kind: 'tds_form', value: '24Q' } },
        { id: 'tds-26q', targetMenuId: 'filing', label: 'Form 26Q (Domestic Non-Salary)', description: 'Vendor, professional, rent & contractor TDS returns', subAction: { kind: 'tds_form', value: '26Q' } },
        { id: 'tds-27q', targetMenuId: 'filing', label: 'Form 27Q (NRI Payments)', description: 'Non-resident remittances u/s 195 / Cl. 395', subAction: { kind: 'tds_form', value: '27Q' } },
        { id: 'tds-27eq', targetMenuId: 'filing', label: 'Form 27EQ (TCS Collection)', description: 'Tax collected at source quarterly statements', subAction: { kind: 'tds_form', value: '27EQ' } },
      ],
    },
    {
      id: 'statutory_centre',
      label: 'Statutory Centre (2025/1961)',
      description: 'Unified Act 1961 vs Act 2025 / Rules 2026 forms, schema versions & transition tracker',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'layers',
    },
    {
      id: 'certificates',
      label: 'Certificates (130–133 / 16)',
      description: 'TDS/TCS certificates (Forms 130–133 & legacy 16/16A/27D), Form 141 lock & PDF register',
      category: 'compliance',
      iconKey: 'award',
    },
    {
      id: 'ldc',
      label: 'LDC Certificates (197)',
      description: 'Lower & Nil deduction certificate validation, limit tracking, charts & PDF register',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'shield',
    },
    {
      id: 'challans',
      label: 'Challan 281 & Pay Online',
      description: 'Integrated Challan 281 preparation, official portal payment & receipt vault',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'wallet',
    },
    {
      id: 'deductors',
      label: 'Deductors',
      description: 'TAN directory, TRACES portal credentials & quarterly status timeline',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'users',
    },
    {
      id: 'sections',
      label: 'All Sections & Rates',
      description: 'Complete 1961 (Sec 192–206C) & 2025 (Cl. 392–394) rate & threshold matrix',
      category: 'masters',
      iconKey: 'book',
    },
    {
      id: 'fvu_deductees',
      label: 'Deductee Breakup',
      description: 'PAN-wise deductee transaction register, rate checks & 206AB flags',
      category: 'transactions',
      iconKey: 'users',
    },
    {
      id: 'fvu',
      label: 'FVU / TXT & AI Audit',
      description: 'NSDL RPU/FVU TXT file parser, error diagnostics & batch return sync',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'terminal',
      children: [
        { id: 'fvu-upload', targetMenuId: 'fvu', label: 'NSDL TXT Upload & Validation', description: 'Validate & parse FVU/RPU text batches', subAction: { kind: 'tds_fvu', value: 'upload' } },
        { id: 'fvu-challan', targetMenuId: 'fvu', label: 'Challan Verification', description: 'Match BSR code, date & challan serial balance', subAction: { kind: 'tds_fvu', value: 'challans' } },
      ],
    },
    {
      id: 'consolidated',
      label: 'TRACES Conso Files',
      description: 'Encrypted ZIP extraction, 12-tab inspection & non-mutating correction preparation',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'archive',
    },
    {
      id: 'justification',
      label: 'Justification Defaults',
      description: 'Departmental default vs independent TAXMASTER PRO recalculation & 9-stage resolution',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'gavel',
    },
    {
      id: 'master_recon',
      label: 'Master Tax Recon',
      description: 'Cross-suite 11-domain reconciliation across 26AS, 168, AIS, TIS, returns & challans',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'compare',
    },
    {
      id: 'fvu_recon',
      label: 'Challan & Q-Recon',
      description: 'Quarter-wise challan utilization vs deductee tax reconciliation',
      category: 'reconciliation',
      iconKey: 'scale',
    },
    {
      id: 'documents',
      label: 'Docs, 26AS & Notices',
      description: 'Supporting documents, TRACES justification/defaults & notice tracker',
      category: 'reconciliation',
      iconKey: 'folder',
    },
    {
      id: 'control_centre',
      label: '5-Stage Control Centre',
      description: 'End-to-end 5-stage TDS workflow verification & maker-checker sign-off',
      category: 'reconciliation',
      iconKey: 'checklist',
    },
    {
      id: 'overview',
      label: 'Executive Overview',
      description: 'Due date analytics chart, filing velocity & deductor compliance grid',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'spreadsheet',
    },
    {
      id: 'fvu_reports',
      label: 'TDS Reports (10)',
      description: '10 formatted statutory TDS/TCS audit, variance & MIS reports',
      category: 'reports',
      iconKey: 'printer',
    },
    {
      id: 'ai_insights',
      label: 'AI Insights & Savings',
      description: 'Automated anomaly detection, interest exposure & 40(a)(ia) alerts',
      category: 'reports',
      iconKey: 'sparkles',
    },
    {
      id: 'summary',
      label: 'Client Dossier',
      description: 'Single-client consolidated TAN profile, quarters & certificate history',
      category: 'reports',
      iconKey: 'users',
    },
    {
      id: 'notifications',
      label: 'Due Date Alerts',
      description: 'Overdue & 7-day approaching TDS statutory return and deposit alerts',
      category: 'admin',
      iconKey: 'bell',
    },
  ],

  accounting: [
    {
      id: 'masters',
      label: 'COA & Ledgers',
      description: 'Schedule III Chart of Accounts, ledger groups & opening balances',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'book',
    },
    {
      id: 'vouchers',
      label: 'Vouchers (Dr = Cr)',
      description: 'Double-entry journal, payment, receipt, contra, sales & purchase entry',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'spreadsheet',
    },
    {
      id: 'ledger',
      label: 'Ledger Register',
      description: 'Running account statements with period filters & voucher drill-down',
      category: 'transactions',
      iconKey: 'clipboard',
    },
    {
      id: 'assets_dep',
      label: 'Fixed Assets & Deferred Tax',
      description: 'Companies Act vs IT Act 1961/2025 block depreciation & DTA/DTL',
      category: 'transactions',
      iconKey: 'calculator',
    },
    {
      id: 'proforma_books',
      label: 'Entity Proformas & Books',
      description: 'Cash/Bank/Petty Cash day books & entity-specific statutory formats',
      category: 'compliance',
      iconKey: 'library',
    },
    {
      id: 'legacy',
      label: 'Legacy BRS Log',
      description: 'Historical accounting entries & bank reconciliation audit register',
      category: 'reconciliation',
      iconKey: 'landmark',
    },
    {
      id: 'dashboard',
      label: 'Accounting Overview',
      description: 'Revenue, expense, net profit KPIs & quick Trial Balance/XML upload',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'dashboard',
    },
    {
      id: 'statements',
      label: 'TB · P&L · BS · 43B(h)',
      description: 'Trial Balance, Profit & Loss, Schedule III Balance Sheet & 43B(h) aging',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'scale',
    },
    {
      id: 'workbench',
      label: 'Data Prep Workbench',
      description: '18-register import, mapping, 18-check scrutiny, extended TB, 17 adjustments & 9-stage finalization',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'layers',
    },
    {
      id: 'integrations',
      label: 'Tally XML & Zoho',
      description: 'Automated Tally XML, Zoho JSON/CSV & Trial Balance import bridge',
      category: 'admin',
      iconKey: 'compare',
    },
  ],

  banking: [
    {
      id: 'accounts',
      label: 'Accounts & Bank Directory',
      description: 'Client bank accounts, IFSC masters & Indian bank directory lookup',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'credit-card',
    },
    {
      id: 'import',
      label: 'Statement Import & Integrity',
      description: 'Multi-bank CSV/Excel statement upload with balance continuity checks',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'upload',
    },
    {
      id: 'brs',
      label: 'Smart BRS & Match',
      description: 'Automated cheque/UTR matching between bank statement & books',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'compare',
    },
    {
      id: 'tax_recon',
      label: 'Income Tax & Challan Recon',
      description: 'Cross-reconcile bank debits against Challan 280/281 & tax refunds',
      category: 'reconciliation',
      iconKey: 'scale',
    },
    {
      id: 'dashboard',
      label: 'Banking Overview',
      description: 'Consolidated cash/bank liquidity & unmatched line telemetry',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'dashboard',
    },
    {
      id: 'reports',
      label: 'Formal BRS (XLSX / PDF)',
      description: 'Audit-ready Bank Reconciliation Statement exports & print packs',
      category: 'reports',
      iconKey: 'spreadsheet',
    },
    {
      id: 'portal_access',
      label: 'Bank Portal Access',
      description: 'Direct corporate & retail net-banking portal launch links',
      category: 'admin',
      iconKey: 'globe',
    },
    {
      id: 'aa_integration',
      label: 'AA Consent (RBI)',
      description: 'RBI Account Aggregator consent lifecycle & financial info pulls',
      category: 'admin',
      iconKey: 'key',
    },
  ],

  company_tax: [
    {
      id: 'resolutions_registers',
      label: 'Board & Statutory Registers',
      description: 'Board/AGM resolutions & Companies Act statutory registers (MBP/MGT)',
      category: 'masters',
      iconKey: 'book',
    },
    {
      id: 'tax_mat',
      label: 'Tax & MAT (115JB / 115BAA)',
      description: 'Normal vs 115BAA/115BAB vs MAT u/s 115JB corporate tax optimizer',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'calculator',
    },
    {
      id: 'assets_dep',
      label: 'Fixed Assets & Dep (Sch II / IT)',
      description: 'Companies Act Schedule II SLM & Income Tax Act Block WDV schedule',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'spreadsheet',
    },
    {
      id: 'mca_filings',
      label: 'MCA / ROC Filings',
      description: 'AOC-4, MGT-7, DPT-3, ADT-1 & DIR-3 KYC SRN tracker',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'building',
    },
    {
      id: 'disallowances',
      label: '43B(h) · 40(a) · 14A · 197',
      description: 'Corporate statutory disallowance & Form 3CD Clause 21/26 schedules',
      category: 'reconciliation',
      iconKey: 'scale',
    },
    {
      id: 'dashboard',
      label: 'Corporate Hub',
      description: 'Company tax position, MAT credit & ROC compliance status overview',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'dashboard',
    },
    {
      id: 'calendar',
      label: 'Annual Calendar & ITR-6',
      description: 'Statutory corporate compliance calendar & direct ITR-6 link',
      category: 'admin',
      iconKey: 'calendar',
    },
  ],

  global_tax: [
    {
      id: 'residency',
      label: 'Residential Status (Sec 6)',
      description: 'Day-count ROR / RNOR / NR determination under Sec 6 / 2025 Act',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'globe',
    },
    {
      id: 'foreign_income',
      label: 'Foreign Income & Sched FA',
      description: 'Foreign bank/equity assets (Schedule FA) & overseas income ledger',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'wallet',
    },
    {
      id: 'dtaa',
      label: 'DTAA Matrix & Comparator',
      description: 'Bilateral treaty rate lookup & Sec 90/91 tax relief comparator',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'scale',
    },
    {
      id: 'ftc',
      label: 'FTC & Form 67 (Rule 128)',
      description: 'Foreign Tax Credit computation & Form 67 country-wise working',
      category: 'compliance',
      iconKey: 'file-check',
    },
    {
      id: 'transfer_pricing',
      label: 'Transfer Pricing & 3CEB',
      description: 'Arm-length price benchmarking (CUP/TNMM) & Form 3CEB schedules',
      category: 'reconciliation',
      iconKey: 'compare',
    },
    {
      id: 'global_corp',
      label: 'Global CIT Matrix',
      description: 'Cross-border corporate tax, Pillar Two & PE exposure reference',
      category: 'reports',
      iconKey: 'building',
    },
    {
      id: 'structuring',
      label: 'International Structuring',
      description: 'Cross-border holding, FEMA/LRS & treaty structuring memos',
      category: 'reports',
      iconKey: 'layers',
    },
  ],

  audit: [
    {
      id: 'planning',
      label: 'Materiality & Risk (SA 315/320)',
      description: 'Engagement planning, overall & performance materiality benchmark',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'calculator',
    },
    {
      id: 'dashboard',
      label: 'Engagement Matrix (23 Areas)',
      description: 'ICAI SA 200–700 audit program across 23 statutory & tax areas',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'shield',
    },
    {
      id: 'workpapers',
      label: 'Working Paper Editor',
      description: 'Audit evidence, sampling remarks, verification status & review sign-off',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'clipboard',
    },
    {
      id: 'reports',
      label: 'Observations, MRL & 3CD/UDIN',
      description: 'Audit findings, Management Representation Letter & 18-digit UDIN log',
      category: 'reports',
      iconKey: 'award',
    },
    {
      id: 'cash_test_44ab',
      label: 'Sec 44AB(a) 5% Cash Test',
      description: 'Dual-gate 5% cash receipts & payments eligibility verifier for ₹10 Cr limit',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'scale',
    },
    {
      id: 'firm_tax_audit',
      label: 'Partnership Firm Tax Audit Suite',
      description: 'Areas 1–10 checklist, Sec 40(b) remuneration, Sec 32 Dep & MSME Sec 43B(h)',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'shield',
    },
  ],

  payroll: [
    {
      id: 'dashboard',
      label: 'HR, Login & Payroll Command Desk',
      description: 'Role-scoped KPIs, live logins, attendance snapshot, announcements & birthday alerts',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'dashboard',
    },
    {
      id: 'employees',
      label: 'A. Employee Administration',
      description: 'Central Employee Master, ID Cards w/ QR, Vault, Org Chart, Onboarding & Exit',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'users',
      children: [
        { id: 'emp_master', targetMenuId: 'employees', label: '1. Employee Master', description: 'Single centralized employee directory', subAction: { kind: 'payroll_sub', value: 'emp_master' } },
        { id: 'emp_profile', targetMenuId: 'employees', label: '2. Profile & Photograph', description: 'Employee profiles, photo upload & KYC', subAction: { kind: 'payroll_sub', value: 'emp_profile' } },
        { id: 'emp_id_card', targetMenuId: 'employees', label: '3. Digital Employee ID Card', description: 'Printable ID card with photo & QR code', subAction: { kind: 'payroll_sub', value: 'emp_id_card' } },
        { id: 'emp_docs', targetMenuId: 'employees', label: '4. Employee Documents Vault', description: 'Appointment letters, PAN, Aadhaar & certs', subAction: { kind: 'payroll_sub', value: 'emp_docs' } },
        { id: 'emp_departments', targetMenuId: 'employees', label: '5. Department Master', description: 'Practice & client delivery departments', subAction: { kind: 'payroll_sub', value: 'emp_departments' } },
        { id: 'emp_designations', targetMenuId: 'employees', label: '6. Designation Master', description: 'Grades, designations & pay benchmarks', subAction: { kind: 'payroll_sub', value: 'emp_designations' } },
        { id: 'emp_hierarchy', targetMenuId: 'employees', label: '7. Reporting Hierarchy', description: 'Partner → Manager → TL → Articles tree', subAction: { kind: 'payroll_sub', value: 'emp_hierarchy' } },
        { id: 'emp_onboarding', targetMenuId: 'employees', label: '8. Joining & Onboarding', description: 'New joiner verification & login checklist', subAction: { kind: 'payroll_sub', value: 'emp_onboarding' } },
        { id: 'emp_exit', targetMenuId: 'employees', label: '9. Resignation & Exit', description: 'Notice period, handover & relieving workflow', subAction: { kind: 'payroll_sub', value: 'emp_exit' } },
        { id: 'emp_assets', targetMenuId: 'employees', label: '10. Employee Asset Register', description: 'Laptops, monitors, scanners & DSC tokens', subAction: { kind: 'payroll_sub', value: 'emp_assets' } },
      ],
    },
    {
      id: 'login_access',
      label: 'B. User Login & Access Control',
      description: 'Admin/Manager/TL/Articles logins, sessions, RBAC matrix & audit trail',
      category: 'admin',
      frequentlyUsed: true,
      iconKey: 'shield',
      children: [
        { id: 'usr_admin', targetMenuId: 'login_access', label: '1. Admin Login Management', description: 'Principal Partner & system admin accounts', subAction: { kind: 'payroll_sub', value: 'usr_admin' } },
        { id: 'usr_manager', targetMenuId: 'login_access', label: '2. Manager Login Management', description: 'Department & engagement manager logins', subAction: { kind: 'payroll_sub', value: 'usr_manager' } },
        { id: 'usr_team_leader', targetMenuId: 'login_access', label: '3. Team Leader Login Mgmt', description: 'Senior executive & team lead logins', subAction: { kind: 'payroll_sub', value: 'usr_team_leader' } },
        { id: 'usr_articles', targetMenuId: 'login_access', label: '4. Articles Login Management', description: 'CA article assistants & staff logins', subAction: { kind: 'payroll_sub', value: 'usr_articles' } },
        { id: 'usr_create', targetMenuId: 'login_access', label: '5. Create New User', description: 'Provision login linked to Employee Master', subAction: { kind: 'payroll_sub', value: 'usr_create' } },
        { id: 'usr_credentials', targetMenuId: 'login_access', label: '6. User ID & Password Mgmt', description: 'Credential reset, suspend & expiry policy', subAction: { kind: 'payroll_sub', value: 'usr_credentials' } },
        { id: 'usr_login_hist', targetMenuId: 'login_access', label: '7. Login History', description: 'Timestamped operator sign-in log', subAction: { kind: 'payroll_sub', value: 'usr_login_hist' } },
        { id: 'usr_logout_hist', targetMenuId: 'login_access', label: '8. Logout History', description: 'Session termination & lock history', subAction: { kind: 'payroll_sub', value: 'usr_logout_hist' } },
        { id: 'usr_sessions', targetMenuId: 'login_access', label: '9. Active Sessions', description: 'Currently logged-in users & force logout', subAction: { kind: 'payroll_sub', value: 'usr_sessions' } },
        { id: 'usr_failed_logins', targetMenuId: 'login_access', label: '10. Failed Login Attempts', description: 'Invalid credential & lock-out alerts', subAction: { kind: 'payroll_sub', value: 'usr_failed_logins' } },
        { id: 'usr_roles', targetMenuId: 'login_access', label: '11. Role & Action Permissions', description: 'Default-deny View/Add/Edit/Delete/Approve/Print', subAction: { kind: 'payroll_sub', value: 'usr_roles' } },
        { id: 'usr_suite_access', targetMenuId: 'login_access', label: '12. Suite-wise Access Control', description: 'Authorize or lock all 13 TaxMaster suites', subAction: { kind: 'payroll_sub', value: 'usr_suite_access' } },
        { id: 'usr_module_access', targetMenuId: 'login_access', label: '13. Module-wise Access Control', description: 'Granular Payroll submodule permissions', subAction: { kind: 'payroll_sub', value: 'usr_module_access' } },
        { id: 'usr_client_access', targetMenuId: 'login_access', label: '14. Client-wise Access Control', description: 'Restrict user visibility to specific clients', subAction: { kind: 'payroll_sub', value: 'usr_client_access' } },
        { id: 'usr_audit_trail', targetMenuId: 'login_access', label: '15. User Activity Audit Trail', description: 'End-to-end compliance & RBAC change log', subAction: { kind: 'payroll_sub', value: 'usr_audit_trail' } },
      ],
    },
    {
      id: 'attendance',
      label: 'C. Attendance Management',
      description: 'Daily/Monthly registers, login-logout tracking, biometric CSV & approvals',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'calendar',
      children: [
        { id: 'att_daily', targetMenuId: 'attendance', label: '1. Daily Attendance Register', description: 'Day-wise punch & status register', subAction: { kind: 'payroll_sub', value: 'att_daily' } },
        { id: 'att_monthly', targetMenuId: 'attendance', label: '2. Monthly Attendance Matrix', description: 'Month calendar summary per employee', subAction: { kind: 'payroll_sub', value: 'att_monthly' } },
        { id: 'att_employee', targetMenuId: 'attendance', label: '3. Employee-wise Attendance', description: 'Individual drill-down & shift rules', subAction: { kind: 'payroll_sub', value: 'att_employee' } },
        { id: 'att_login_logout', targetMenuId: 'attendance', label: '4. Login & Logout Attendance', description: 'Auto punch-in/out linked to software login', subAction: { kind: 'payroll_sub', value: 'att_login_logout' } },
        { id: 'att_late', targetMenuId: 'attendance', label: '5. Late Arrival Register', description: 'Grace period breaches & penalty count', subAction: { kind: 'payroll_sub', value: 'att_late' } },
        { id: 'att_early', targetMenuId: 'attendance', label: '6. Early Departure Register', description: 'Early shift sign-off log', subAction: { kind: 'payroll_sub', value: 'att_early' } },
        { id: 'att_halfday', targetMenuId: 'attendance', label: '7. Half-Day Register', description: 'Hours below half-day threshold', subAction: { kind: 'payroll_sub', value: 'att_halfday' } },
        { id: 'att_absent', targetMenuId: 'attendance', label: '8. Absentee Register', description: 'Unapproved absences & LWP triggers', subAction: { kind: 'payroll_sub', value: 'att_absent' } },
        { id: 'att_overtime', targetMenuId: 'attendance', label: '9. Overtime Register', description: 'Extra hours & OT multiplier calculation', subAction: { kind: 'payroll_sub', value: 'att_overtime' } },
        { id: 'att_holidays', targetMenuId: 'attendance', label: '10. Holiday & Weekly Offs', description: 'Gazetted holidays & configurable weekly offs', subAction: { kind: 'payroll_sub', value: 'att_holidays' } },
        { id: 'att_wfh', targetMenuId: 'attendance', label: '11. Work From Home Register', description: 'Remote & client-site WFH check-ins', subAction: { kind: 'payroll_sub', value: 'att_wfh' } },
        { id: 'att_regularisation', targetMenuId: 'attendance', label: '12. Attendance Regularisation', description: 'Missed punch & outstation requests', subAction: { kind: 'payroll_sub', value: 'att_regularisation' } },
        { id: 'att_biometric', targetMenuId: 'attendance', label: '13. Biometric Integration', description: 'Hardware device setup & CSV punch parser', subAction: { kind: 'payroll_sub', value: 'att_biometric' } },
        { id: 'att_approval', targetMenuId: 'attendance', label: '14. Attendance Approval Gate', description: 'Mandatory verification prior to payroll', subAction: { kind: 'payroll_sub', value: 'att_approval' } },
      ],
    },
    {
      id: 'leave',
      label: 'D. Leave Management',
      description: 'Applications, approvals, leave balances, encashment, Comp-Off & LWP',
      category: 'transactions',
      iconKey: 'checklist',
      children: [
        { id: 'lv_apply', targetMenuId: 'leave', label: '1. Leave Application', description: 'Apply for CL, SL, EL, Comp-Off or LWP', subAction: { kind: 'payroll_sub', value: 'lv_apply' } },
        { id: 'lv_approve', targetMenuId: 'leave', label: '2. Leave Approval Queue', description: 'Manager/Admin leave review & sanction', subAction: { kind: 'payroll_sub', value: 'lv_approve' } },
        { id: 'lv_types', targetMenuId: 'leave', label: '3. Leave Types Master', description: 'Configure annual quotas & paid/LWP flags', subAction: { kind: 'payroll_sub', value: 'lv_types' } },
        { id: 'lv_balance', targetMenuId: 'leave', label: '4. Leave Balance Register', description: 'FY opening, availed & closing balances', subAction: { kind: 'payroll_sub', value: 'lv_balance' } },
        { id: 'lv_encash', targetMenuId: 'leave', label: '5. Leave Encashment', description: 'EL encashment computation & payout', subAction: { kind: 'payroll_sub', value: 'lv_encash' } },
        { id: 'lv_compoff', targetMenuId: 'leave', label: '6. Compensatory Off', description: 'Holiday/weekend extra duty credit', subAction: { kind: 'payroll_sub', value: 'lv_compoff' } },
        { id: 'lv_lwp', targetMenuId: 'leave', label: '7. Leave Without Pay (LWP)', description: 'Unpaid leave linked to salary deductions', subAction: { kind: 'payroll_sub', value: 'lv_lwp' } },
        { id: 'lv_history', targetMenuId: 'leave', label: '8. Employee Leave History', description: 'Complete chronological leave audit', subAction: { kind: 'payroll_sub', value: 'lv_history' } },
        { id: 'lv_summary', targetMenuId: 'leave', label: '9. Monthly Leave Summary', description: 'Department-wise monthly absenteeism & leave', subAction: { kind: 'payroll_sub', value: 'lv_summary' } },
      ],
    },
    {
      id: 'runs',
      label: 'E. Salary & Payroll Runs',
      description: 'Attendance-linked processing, verification, payslips, NEFT export & F&F',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'spreadsheet',
      children: [
        { id: 'pay_processing', targetMenuId: 'runs', label: '1. Monthly Payroll Processing', description: 'Attendance-linked monthly salary computation', subAction: { kind: 'payroll_sub', value: 'pay_processing' } },
        { id: 'pay_salary_master', targetMenuId: 'runs', label: '2. Employee Salary Master', description: 'CTC components, Basic/HRA/Special Allow.', subAction: { kind: 'payroll_sub', value: 'pay_salary_master' } },
        { id: 'pay_structure', targetMenuId: 'runs', label: '3. Salary Structure & Regimes', description: 'Old vs New tax regime & EPF/ESI rules', subAction: { kind: 'payroll_sub', value: 'pay_structure' } },
        { id: 'pay_attendance_calc', targetMenuId: 'runs', label: '4. Attendance-Linked Preview', description: 'Payable days, LWP & OT math inspection', subAction: { kind: 'payroll_sub', value: 'pay_attendance_calc' } },
        { id: 'pay_arrears', targetMenuId: 'runs', label: '5. Salary Arrears & Revisions', description: 'Retrospective increment arrears', subAction: { kind: 'payroll_sub', value: 'pay_arrears' } },
        { id: 'pay_bonus', targetMenuId: 'runs', label: '6. Incentives & Bonus', description: 'Performance bonus & statutory incentives', subAction: { kind: 'payroll_sub', value: 'pay_bonus' } },
        { id: 'pay_overtime', targetMenuId: 'runs', label: '7. Overtime Payment', description: 'Verified OT hours payout computation', subAction: { kind: 'payroll_sub', value: 'pay_overtime' } },
        { id: 'pay_deductions', targetMenuId: 'runs', label: '8. Salary Deductions', description: 'Advances, loans, LWP & statutory deductions', subAction: { kind: 'payroll_sub', value: 'pay_deductions' } },
        { id: 'pay_verify', targetMenuId: 'runs', label: '9. Payroll Verification', description: 'Maker verification against attendance gate', subAction: { kind: 'payroll_sub', value: 'pay_verify' } },
        { id: 'pay_approve', targetMenuId: 'runs', label: '10. Payroll Approval', description: 'Partner/Admin final payroll sanction', subAction: { kind: 'payroll_sub', value: 'pay_approve' } },
        { id: 'pay_register', targetMenuId: 'runs', label: '11. Salary Payment Register', description: 'Approved net pay register & UTR tracking', subAction: { kind: 'payroll_sub', value: 'pay_register' } },
        { id: 'pay_payslips', targetMenuId: 'runs', label: '12. Employee Payslips', description: 'Download/Print official monthly payslip PDF', subAction: { kind: 'payroll_sub', value: 'pay_payslips' } },
        { id: 'pay_bank_export', targetMenuId: 'runs', label: '13. Bank Payment Export (NEFT)', description: 'NEFT/RTGS/CSV bank transfer batch file', subAction: { kind: 'payroll_sub', value: 'pay_bank_export' } },
        { id: 'pay_fnf', targetMenuId: 'runs', label: '14. Full & Final Settlement', description: 'Exit settlement: gratuity, encashment & notice', subAction: { kind: 'payroll_sub', value: 'pay_fnf' } },
        { id: 'pay_lock', targetMenuId: 'runs', label: '15. Payroll Lock & Reopening', description: 'Freeze approved months & audit reopenings', subAction: { kind: 'payroll_sub', value: 'pay_lock' } },
      ],
    },
    {
      id: 'tds24q',
      label: 'F. Employee Statutory Compliance',
      description: 'EPF, ESI, PT, LWF, Sec 192 / Cl. 392 Salary TDS, Form 16 & Due Dates',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'scale',
      children: [
        { id: 'stat_form16', targetMenuId: 'tds24q', label: '1. Form 24Q & 16 Projection', description: 'Annual salary tax projection & Part B', subAction: { kind: 'payroll_sub', value: 'stat_form16' } },
        { id: 'stat_epf', targetMenuId: 'tds24q', label: '2. EPF (12% + 12% ECR)', description: 'Provident fund & EPS contribution register', subAction: { kind: 'payroll_sub', value: 'stat_epf' } },
        { id: 'stat_esi', targetMenuId: 'tds24q', label: '3. ESI (0.75% + 3.25%)', description: 'ESIC monthly applicability & challans', subAction: { kind: 'payroll_sub', value: 'stat_esi' } },
        { id: 'stat_pt', targetMenuId: 'tds24q', label: '4. Professional Tax (State)', description: 'State-wise PT slab computation & returns', subAction: { kind: 'payroll_sub', value: 'stat_pt' } },
        { id: 'stat_lwf', targetMenuId: 'tds24q', label: '5. Labour Welfare Fund (LWF)', description: 'Employee & employer LWF compliance', subAction: { kind: 'payroll_sub', value: 'stat_lwf' } },
        { id: 'stat_tds', targetMenuId: 'tds24q', label: '6. TDS on Salary (192/392)', description: 'Dual IT Act 1961 vs 2025 deduction matrix', subAction: { kind: 'payroll_sub', value: 'stat_tds' } },
        { id: 'stat_challans', targetMenuId: 'tds24q', label: '7. Statutory Returns & Challans', description: 'TRRN, ESIC, Challan 281 & payment log', subAction: { kind: 'payroll_sub', value: 'stat_challans' } },
        { id: 'stat_register', targetMenuId: 'tds24q', label: '8. Employee Contribution Reg.', description: 'Employee-wise EPF/ESI/PT/LWF/TDS register', subAction: { kind: 'payroll_sub', value: 'stat_register' } },
        { id: 'stat_recon', targetMenuId: 'tds24q', label: '9. Monthly Statutory Recon', description: 'Payroll books vs challan deposited match', subAction: { kind: 'payroll_sub', value: 'stat_recon' } },
        { id: 'stat_due_dates', targetMenuId: 'tds24q', label: '10. Compliance Due Date Tracker', description: 'TDS 7th, EPF/ESI 15th & PT deadlines', subAction: { kind: 'payroll_sub', value: 'stat_due_dates' } },
      ],
    },
    {
      id: 'tasks_perf',
      label: 'G. Task & Performance',
      description: 'Work allocation, daily work register, appraisals & increment recommendations',
      category: 'reconciliation',
      iconKey: 'clipboard',
      children: [
        { id: 'tsk_allocate', targetMenuId: 'tasks_perf', label: '1. Task Allocation', description: 'Assign engagement tasks to staff/articles', subAction: { kind: 'payroll_sub', value: 'tsk_allocate' } },
        { id: 'tsk_daily', targetMenuId: 'tasks_perf', label: '2. Daily Work Register', description: 'Timesheet & daily deliverable logs', subAction: { kind: 'payroll_sub', value: 'tsk_daily' } },
        { id: 'tsk_pending', targetMenuId: 'tasks_perf', label: '3. Pending Work Monitoring', description: 'Overdue & active task tracker', subAction: { kind: 'payroll_sub', value: 'tsk_pending' } },
        { id: 'tsk_completed', targetMenuId: 'tasks_perf', label: '4. Task Completion Register', description: 'Verified completed assignments', subAction: { kind: 'payroll_sub', value: 'tsk_completed' } },
        { id: 'tsk_team', targetMenuId: 'tasks_perf', label: '5. Team-wise Allocation', description: 'Workload distribution across leaders/teams', subAction: { kind: 'payroll_sub', value: 'tsk_team' } },
        { id: 'tsk_appraisal', targetMenuId: 'tasks_perf', label: '6. Performance Assessment', description: 'Monthly/annual competency scorecards', subAction: { kind: 'payroll_sub', value: 'tsk_appraisal' } },
        { id: 'tsk_perf_reports', targetMenuId: 'tasks_perf', label: '7. Performance Reports', description: 'Attendance, delivery & accuracy analytics', subAction: { kind: 'payroll_sub', value: 'tsk_perf_reports' } },
        { id: 'tsk_increments', targetMenuId: 'tasks_perf', label: '8. Appraisal & Revisions', description: 'Salary increment & promotion proposals', subAction: { kind: 'payroll_sub', value: 'tsk_increments' } },
      ],
    },
    {
      id: 'payroll_reports',
      label: 'H. Reports, Self-Service & Backup',
      description: '12 Excel/PDF reports, Employee Self-Service portal & suite backup',
      category: 'reports',
      iconKey: 'printer',
      children: [
        { id: 'rep_suite', targetMenuId: 'payroll_reports', label: '1. All 12 Statutory & HR Reports', description: 'Export Master, Attendance, Payroll & Compliance to Excel/PDF', subAction: { kind: 'payroll_sub', value: 'rep_suite' } },
        { id: 'ess_portal', targetMenuId: 'payroll_reports', label: '2. Employee Self-Service Desk', description: 'My attendance, apply leave, tasks & download payslips', subAction: { kind: 'payroll_sub', value: 'ess_portal' } },
        { id: 'pay_backup', targetMenuId: 'payroll_reports', label: '3. Suite Backup & Recovery', description: 'Export/Restore Payroll, HR & RBAC JSON snapshot', subAction: { kind: 'payroll_sub', value: 'pay_backup' } },
      ],
    },
  ],

  mis: [
    {
      id: 'taximpact',
      label: '1961 vs 2025 Tax & ETR',
      description: 'Effective Tax Rate benchmarking & statutory act impact modeling',
      category: 'transactions',
      frequentlyUsed: true,
      iconKey: 'scale',
    },
    {
      id: 'compliance',
      label: 'Practice Compliance Matrix',
      description: 'Cross-suite filing completion matrix across ITR, GST, TDS & ROC',
      category: 'reconciliation',
      frequentlyUsed: true,
      iconKey: 'clipboard',
    },
    {
      id: 'dashboard',
      label: 'Executive Ratios & KPIs',
      description: 'Liquidity, profitability, leverage & partner MIS financial ratios',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'bar-chart',
    },
  ],

  proformas: [
    {
      id: 'catalog',
      label: 'Categories A–M & Editor',
      description: '45+ ICAI-aligned entity proformas with Dual IT Act tags & CY/PY',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'library',
    },
    {
      id: 'saved',
      label: 'Saved & Approved Register',
      description: 'Maker-checker approved client proforma working papers & exports',
      category: 'reports',
      frequentlyUsed: true,
      iconKey: 'clipboard',
    },
  ],

  utilities: [
    {
      id: 'clients',
      label: 'Client Master & Merge',
      description: 'Unified 1:1 Client Master synced across GST, Income Tax & TDS',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'users',
    },
    {
      id: 'master_data',
      label: '20 Governance Masters',
      description: 'Central governance registers across 20 practice masters with version history & approval',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'database',
    },
    {
      id: 'vault',
      label: 'Records Storage Vault',
      description: 'Verified client document archive with OCR metadata & tagging',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'archive',
    },
    {
      id: 'bookmark_nav',
      label: 'Document Bookmark Navigator',
      description: 'PDF/DOCX outline tree, pin bookmarks, merged clickable TOC & HTML index',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'library',
    },
    {
      id: 'dsc',
      label: 'DSC Maintenance',
      description: 'Digital Signature token registry & 30-day expiry tracking',
      category: 'compliance',
      iconKey: 'key',
    },
    {
      id: 'checklists',
      label: 'Compliance Checklist',
      description: 'Practice-wide statutory checklists across ITR, GST, TDS & Audit',
      category: 'compliance',
      iconKey: 'checklist',
    },
    {
      id: 'maintenance',
      label: 'Due Dates & Diagnostics',
      description: 'Statutory due date extensions, error logs & data diagnostics',
      category: 'reconciliation',
      iconKey: 'sliders',
    },
    {
      id: 'shared',
      label: 'Audit / ROC / Connect',
      description: 'Shared practice logs, ROC snapshots & client screen-share bridge',
      category: 'reports',
      iconKey: 'clipboard',
    },
    {
      id: 'welcome',
      label: 'Utilities Home',
      description: 'Practice governance telemetry, client stats & vault overview',
      category: 'admin',
      iconKey: 'dashboard',
    },
    {
      id: 'backup',
      label: 'Backup & DB Health',
      description: 'SHA-256 verified JSON backups, restores & database diagnostics',
      category: 'admin',
      frequentlyUsed: true,
      iconKey: 'database',
    },
    {
      id: 'users',
      label: 'Admin Governance Centre',
      description: 'User accounts, suite & client allocation, Individual Dashboard Studio & RBAC policy',
      category: 'admin',
      iconKey: 'shield',
    },
    {
      id: 'settings',
      label: 'Firm & App Settings',
      description: 'Firm letterhead, FRN, signatory details & calculation preferences',
      category: 'admin',
      iconKey: 'settings',
    },
    {
      id: 'cloud_sync',
      label: 'Firebase Cloud Sync',
      description: 'Firestore real-time sync, Firebase Storage, conflict queue & Microsoft 365 auth',
      category: 'admin',
      frequentlyUsed: true,
      iconKey: 'server',
    },
    {
      id: 'support',
      label: 'Client Support Desk',
      description: 'Admin ticket queue for client assistance & remote support requests',
      category: 'admin',
      iconKey: 'lifebuoy',
    },
  ],

  updates: [
    {
      id: 'suites',
      label: 'Suite Versions (11 + Master)',
      description: 'Version alignment across all 13 TaxMaster Pro compliance suites',
      category: 'masters',
      frequentlyUsed: true,
      iconKey: 'layers',
    },
    {
      id: 'rules',
      label: 'Statutory Rule Versions',
      description: 'Published CBDT, CBIC, MCA & ICAI rule tables and effective dates',
      category: 'masters',
      iconKey: 'book',
    },
    {
      id: 'overview',
      label: 'Update Feed & Actions',
      description: 'Pending statutory updates, one-click suite patch & release feed',
      category: 'compliance',
      frequentlyUsed: true,
      iconKey: 'refresh',
    },
    {
      id: 'sources',
      label: 'Official Portal Monitor',
      description: 'Live reachability checks for ITD, GSTN, TRACES & MCA portals',
      category: 'reconciliation',
      iconKey: 'globe',
    },
    {
      id: 'history',
      label: 'History & Rollback',
      description: 'Signed release installation log & safe version rollback',
      category: 'reports',
      iconKey: 'history',
    },
    {
      id: 'policy',
      label: 'Admin Policy & Auto-Update',
      description: 'Staging, approval workflow & automated update scheduling policy',
      category: 'admin',
      iconKey: 'sliders',
    },
    {
      id: 'architecture',
      label: 'Deployment & Security',
      description: 'Runtime package signature verification & enterprise security posture',
      category: 'admin',
      iconKey: 'server',
    },
  ],
};

export type WelcomeSuiteGroupId =
  | 'all'
  | 'direct_tax'
  | 'indirect_tax'
  | 'accounting_audit'
  | 'practice_admin';

export interface WelcomeSuiteGroupMeta {
  id: WelcomeSuiteGroupId;
  label: string;
  description: string;
  suiteIds: ManagedSuiteId[];
}

export const WELCOME_SUITE_GROUPS: WelcomeSuiteGroupMeta[] = [
  {
    id: 'all',
    label: 'All Suites',
    description: 'Complete enterprise suite catalog across Direct Tax, GST, TDS, Accounting & Governance',
    suiteIds: [
      'accounting',
      'incometax',
      'gst',
      'tds',
      'audit',
      'proformas',
      'payroll',
      'banking',
      'mis',
      'global_tax',
      'company_tax',
      'utilities',
      'updates',
    ],
  },
  {
    id: 'direct_tax',
    label: 'Direct & Corporate Tax',
    description: 'Income Tax ITR-1..7, Corporate MAT/ROC, Global DTAA & Form 3CEB',
    suiteIds: ['incometax', 'company_tax', 'global_tax', 'tds', 'payroll'],
  },
  {
    id: 'indirect_tax',
    label: 'GST & Indirect Tax',
    description: 'GSTR-1..11, 2B ITC reconciliation, E-Invoice/EWB & notices',
    suiteIds: ['gst'],
  },
  {
    id: 'accounting_audit',
    label: 'Accounting, Audit & Banking',
    description: 'Schedule III Financials, Bank BRS, SA 200–700 Audit, Proformas & MIS',
    suiteIds: ['accounting', 'banking', 'audit', 'proformas', 'mis'],
  },
  {
    id: 'practice_admin',
    label: 'Practice & Governance',
    description: 'Client Master, Verified Vault, DSC Tokens, Backups & Statutory Updates',
    suiteIds: ['utilities', 'updates'],
  },
];

export interface WelcomeQuickShortcut {
  id: string;
  suiteId: ManagedSuiteId;
  subTab: string;
  label: string;
  subtitle: string;
  iconKey: SuiteMenuIconKey;
}

export const WELCOME_FREQUENT_SHORTCUTS: WelcomeQuickShortcut[] = [
  {
    id: 'ql-itr-master',
    suiteId: 'incometax',
    subTab: 'tracker',
    label: 'Computation & Master Working',
    subtitle: '5 Heads · 15-Entity Workbook',
    iconKey: 'calculator',
  },
  {
    id: 'ql-itr-forms',
    suiteId: 'incometax',
    subTab: 'dashboard',
    label: 'ITR Forms (1–7 & U)',
    subtitle: 'Interactive Studio & JSON',
    iconKey: 'file-check',
  },
  {
    id: 'ql-gst-returns',
    suiteId: 'gst',
    subTab: 'returns_hub',
    label: 'GSTR-1..11 Returns',
    subtitle: '3B · 2B Recon · JSON',
    iconKey: 'layers',
  },
  {
    id: 'ql-tds-filing',
    suiteId: 'tds',
    subTab: 'filing',
    label: 'TDS Quarterly Returns',
    subtitle: '24Q · 26Q · 27Q · 27EQ',
    iconKey: 'file-check',
  },
  {
    id: 'ql-acct-statements',
    suiteId: 'accounting',
    subTab: 'statements',
    label: 'Financial Statements',
    subtitle: 'TB · P&L · Schedule III BS',
    iconKey: 'scale',
  },
  {
    id: 'ql-util-clients',
    suiteId: 'utilities',
    subTab: 'clients',
    label: 'Client Master & Vault',
    subtitle: '1:1 Synced Entities',
    iconKey: 'users',
  },
];

export function getSuiteBlueprintMap(suite: ManagedSuiteId): Map<string, SuiteMenuBlueprint> {
  const list = SUITE_MENU_BLUEPRINTS[suite] || [];
  return new Map(list.map((b) => [b.id, b]));
}

export function getSuiteQuickLinks(suite: ManagedSuiteId, limit = 3): SuiteMenuBlueprint[] {
  const list = SUITE_MENU_BLUEPRINTS[suite] || [];
  const frequent = list.filter((x) => x.frequentlyUsed);
  return (frequent.length >= limit ? frequent : list).slice(0, limit);
}

export function getWelcomeSuiteCategoryLabel(suite: SuiteId): string {
  if (suite === 'welcome') return 'Portal';
  if (['incometax', 'company_tax', 'global_tax', 'tds', 'payroll'].includes(suite)) {
    return 'Direct & Corporate Tax';
  }
  if (suite === 'gst') return 'GST & Indirect Tax';
  if (['accounting', 'banking', 'audit', 'proformas', 'mis'].includes(suite)) {
    return 'Accounting & Audit';
  }
  return 'Practice & Governance';
}
