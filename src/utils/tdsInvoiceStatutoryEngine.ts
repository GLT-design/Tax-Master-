import {
  DeducteeRow,
  QuarterKey,
  TdsDeducteeMasterProfile,
  TdsInvoiceAiExtraction,
  TdsInvoiceApplicabilityOutcome,
  TdsInvoiceCalculationStep,
  TdsInvoiceLineCalculation,
  TdsInvoiceRecord,
  TdsInvoiceSemanticNatureKey,
  TdsInvoiceStatutoryResult,
  TdsInvoiceStatutoryRule,
  TdsInvoiceWorkflowStatus,
  TdsInvoiceWorkingPaper,
} from '../types';
import { ayOf, tdsDue } from './tds';

/**
 * Version-controlled statutory rate & threshold master covering:
 * - Income-tax Act, 1961 (effective up to 2026-03-31, incl. Finance Act 2024/2025 amendments)
 * - Income-tax Act, 2025 & Rules, 2026 (effective from 2026-04-01, Sec 392 & Sec 393 Tables)
 * Never hardcode rates inside React components; all UI & calculations read from this master or state overrides.
 */
export const DEFAULT_TDS_INVOICE_STATUTORY_RULES: TdsInvoiceStatutoryRule[] = [
  // ================= INCOME-TAX ACT, 2025 (EFFECTIVE >= 2026-04-01) =================
  {
    id: 'RULE_2025_393_1_6_III_B_PROF',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(iii)(b)',
    correspondingSection: '194J(b)',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(iii)(b) — Fees for Professional Services',
    natureKey: 'professional_services',
    natureLabel: 'Fees for Professional Services (CA, Legal, Audit, Medical, Architect, Management Consultancy)',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(iii)(b) & Sec 397(1)(b)',
    circularNotes: 'CBDT Circular 23/2017 excludes GST component if shown separately on invoice.',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_III_A_FTS',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(iii)(a)',
    correspondingSection: '194J(a)',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(iii)(a) — Fees for Technical Services (FTS)',
    natureKey: 'technical_fts',
    natureLabel: 'Fees for Technical Services / IT Engineering / Technical Advisory / Call Centre',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(iii)(a)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_III_C_DIR',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(iii)(c)',
    correspondingSection: '194J(ba)',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(iii)(c) — Director Remuneration / Sitting Fees (Non-Salary)',
    natureKey: 'director_remuneration',
    natureLabel: 'Director Sitting Fees / Non-Salary Commission or Remuneration',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 0,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(iii)(c) — No threshold exemption',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_I_CONTRACTOR',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(i)',
    correspondingSection: '194C',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(i) — Payment to Contractors & Sub-Contractors',
    natureKey: 'contractor_work',
    natureLabel: 'Works / Service Contractor, Fabrication, Event Management, Printing, Catering',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(i) (Single > ₹30,000 or Aggregate > ₹1,00,000)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_I_LABOUR',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(i)',
    correspondingSection: '194C',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(i) — Supply of Labour / Manpower / Security / Housekeeping',
    natureKey: 'labour_manpower',
    natureLabel: 'Labour Contract, Manpower Supply, Housekeeping & Security Services',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(i) (Supply of labour falls under Works/Contract)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_I_AMC',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(i)',
    correspondingSection: '194C',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(i) — Annual Maintenance Contract (AMC) & Routine Repairs',
    natureKey: 'maintenance_amc',
    natureLabel: 'Annual Maintenance Contract (AMC), Preventive Maintenance & Routine Repairs (CBDT Cir. 715)',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(i) & CBDT Circular 715 (Routine AMC is contractual work)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_I_CREW',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(i)',
    correspondingSection: '194C',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(i) — Equipment Operation With Crew (Contract for Work)',
    natureKey: 'equipment_hire_with_crew',
    natureLabel: 'Equipment / Crane / Vehicle Hire Operated by Contractor With Crew (Control NOT Transferred)',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(i) (Control remains with contractor -> Contract, not 393(1) Sl. 2(ii) Rent)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_I_GTA',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(i)',
    correspondingSection: '194C',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(i) — Goods Carriage / Freight Transport',
    natureKey: 'transportation_gta',
    natureLabel: 'Freight / Transportation by Road (Exempt ONLY if Transporter Declaration <=10 carriages & PAN furnished)',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(i) (Verify transporter PAN & <=10 goods carriage declaration)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_2_II_B_RENT_BLDG',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 2(ii)(b)',
    correspondingSection: '194I(b)',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 2(ii)(b) — Rent of Land, Building or Furniture',
    natureKey: 'rent_land_building',
    natureLabel: 'Rent of Land, Building, Office, Warehouse, Godown or Furniture & Fittings',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 50000, // > Rs. 50,000 per month / part of month
    annualThreshold: 600000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 2(ii)(b) (Threshold: > ₹50,000 per month)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_2_II_A_RENT_PM',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 2(ii)(a)',
    correspondingSection: '194I(a)',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 2(ii)(a) — Rent of Plant, Machinery or Equipment',
    natureKey: 'rent_plant_machinery',
    natureLabel: 'Rent / Lease of Plant, Machinery, Equipment or Servers (Possession & Control Transferred)',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 50000,
    annualThreshold: 600000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 2(ii)(a) (Threshold: > ₹50,000 per month)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_1_II_COMM',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 1(ii)',
    correspondingSection: '194H',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 1(ii) — Commission or Brokerage',
    natureKey: 'commission',
    natureLabel: 'Commission (Non-Insurance) & Agency Fee',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 20000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 1(ii) (Rate 2%, Threshold ₹20,000 p.a.)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_1_II_BROK',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 1(ii)',
    correspondingSection: '194H',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 1(ii) — Brokerage Services',
    natureKey: 'brokerage',
    natureLabel: 'Brokerage (Real Estate / Trade / Procurement)',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 20000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 1(ii)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_8_II_GOODS',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 8(ii)',
    correspondingSection: '194Q',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 8(ii) — Purchase of Goods (Excess Over ₹50 Lakhs)',
    natureKey: 'sale_of_goods',
    natureLabel: 'Purchase of Goods / Material Supply (0.1% on excess > ₹50 Lakhs if Buyer Turnover > ₹10 Cr)',
    returnForm: '26Q',
    rateIndHufPct: 0.1,
    rateOthersPct: 0.1,
    rateNoPanPct: 5, // Sec 397(1)(b) proviso: 5% for purchase of goods
    singleThreshold: 0,
    annualThreshold: 5000000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'TURNOVER_10CR',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 8(ii) & Sec 397(1)(b) (5% No-PAN rate)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_6_III_SW_DEV',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(iii)(a)',
    correspondingSection: '194J(a)',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(iii)(a) — Custom Software Development / Technical Services',
    natureKey: 'software_custom_development',
    natureLabel: 'Custom / Bespoke Software Development & Engineering',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(iii)(a)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_SW_COMMERCIAL',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 8(ii) / Notif 21',
    correspondingSection: '194J / 194Q',
    tableAndSerial2025: 'Commercial Software Licence (Check Reseller Declaration / Copyright Transfer)',
    natureKey: 'software_license_commercial',
    natureLabel: 'Commercial Off-the-Shelf Software Licence (Reseller/No-Modification check; Goods vs Royalty)',
    returnForm: '26Q',
    rateIndHufPct: 0.1,
    rateOthersPct: 0.1,
    rateNoPanPct: 5,
    singleThreshold: 0,
    annualThreshold: 5000000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'TURNOVER_10CR',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'SC Engineering Analysis (2021) + CBDT Notif. 21/2012 + Sec 393(1) Sl. 8(ii) if goods > ₹50L',
    circularNotes: 'Shrink-wrapped software licence without right to reproduce is NOT Royalty; verify reseller declaration / >₹50L goods threshold.',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_SAAS',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 6(iii)(a)',
    correspondingSection: '194J(a)',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 6(iii)(a) — SaaS / Cloud Platform Technical Subscription',
    natureKey: 'saas_subscription',
    natureLabel: 'Standardized Cloud SaaS / Hosting Subscription (Review Technical Support vs Copyrighted Product)',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 6(iii)(a) (subject to standardized automated tool review)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_1_5_INT',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(1) · Sl. 5',
    correspondingSection: '194A',
    tableAndSerial2025: 'Section 393(1) · Table Sl. No. 5 — Interest Other Than Interest on Securities',
    natureKey: 'interest_other_than_sec',
    natureLabel: 'Interest on Loans, Deposits & Overdue Commercial Credit (Non-Banking)',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 10000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(1) Table Sl. No. 5 (Threshold ₹10,000 non-bank)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_393_2_17_NRI',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '393(2) · Sl. 17',
    correspondingSection: '195',
    tableAndSerial2025: 'Section 393(2) · Table Sl. No. 17 — Other Sums Chargeable to Non-Resident (Rates in Force / DTAA)',
    natureKey: 'non_resident_remittance',
    natureLabel: 'Payment to Non-Resident / Foreign Entity (Rates in Force + SC + 4% Cess, or DTAA with TRC & Form 10F)',
    returnForm: '27Q',
    rateIndHufPct: 20,
    rateOthersPct: 20,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 0,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: true,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 393(2) Table Sl. No. 17, Sec 395 & Sec 90 DTAA Benefit (TRC + Form 10F)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_392_SALARY',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: '392(1)-(6)',
    correspondingSection: '192',
    tableAndSerial2025: 'Section 392(1)-(6) — Salary Payment at Average Slab Rate',
    natureKey: 'salary',
    natureLabel: 'Salary / Employer-Employee Payroll Payout',
    returnForm: '24Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 400000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: false,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'Income-tax Act, 2025, Sec 392(1)-(6) (Average slab rate under applicable regime)',
    status: 'Active',
  },
  {
    id: 'RULE_2025_REIMB_EXEMPT',
    version: '2026.1',
    act: 'ACT_2025',
    sectionCode: 'CBDT Cir. 715',
    correspondingSection: 'No TDS (Pure Agent)',
    tableAndSerial2025: 'Pure Reimbursement on Actuals Supported by 3rd-Party Vouchers',
    natureKey: 'pure_reimbursement',
    natureLabel: 'Pure Out-of-Pocket Reimbursement (Separate Bills Attached)',
    returnForm: 'N/A',
    rateIndHufPct: 0,
    rateOthersPct: 0,
    rateNoPanPct: 0,
    singleThreshold: 0,
    annualThreshold: 0,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: false,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2026-04-01',
    legalSource: 'CBDT Circular No. 715 & Rule 33 GST Pure Agent principles',
    status: 'Active',
  },

  // ================= INCOME-TAX ACT, 1961 (EFFECTIVE <= 2026-03-31) =================
  {
    id: 'RULE_1961_194J_B_PROF',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194J(b)',
    correspondingSection: '393(1) · Sl. 6(iii)(b)',
    natureKey: 'professional_services',
    natureLabel: 'Fees for Professional Services u/s 194J(1)(a)/(b)',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000, // Finance Act 2025 w.e.f. 01-04-2025 (30k before)
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194J (Threshold raised ₹30,000 → ₹50,000 by Finance Act 2025)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194J_A_FTS',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194J(a)',
    correspondingSection: '393(1) · Sl. 6(iii)(a)',
    natureKey: 'technical_fts',
    natureLabel: 'Fees for Technical Services / Call Centre u/s 194J(1)(b)',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194J(a) (2% FTS; ₹50,000 threshold w.e.f. 01-04-2025)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194J_BA_DIR',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194J(ba)',
    correspondingSection: '393(1) · Sl. 6(iii)(c)',
    natureKey: 'director_remuneration',
    natureLabel: 'Director Sitting Fees / Non-Salary Remuneration u/s 194J(1)(ba)',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 0,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194J(1)(ba) — No threshold',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194C_CONTRACT',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194C',
    correspondingSection: '393(1) · Sl. 6(i)',
    natureKey: 'contractor_work',
    natureLabel: 'Payments to Contractors / Sub-Contractors u/s 194C',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194C (Single ₹30,000 / Annual Aggregate ₹1,00,000)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194C_LABOUR',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194C',
    correspondingSection: '393(1) · Sl. 6(i)',
    natureKey: 'labour_manpower',
    natureLabel: 'Labour / Manpower Supply / Security / Housekeeping u/s 194C',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194C(1)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194C_AMC',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194C',
    correspondingSection: '393(1) · Sl. 6(i)',
    natureKey: 'maintenance_amc',
    natureLabel: 'Annual Maintenance Contract (AMC) u/s 194C (CBDT Circular 715)',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194C & CBDT Circular 715 Q.29',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194C_CREW',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194C',
    correspondingSection: '393(1) · Sl. 6(i)',
    natureKey: 'equipment_hire_with_crew',
    natureLabel: 'Equipment Operation With Crew / Operator u/s 194C',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194C (No transfer of control/possession -> 194C not 194I)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194C_GTA',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194C',
    correspondingSection: '393(1) · Sl. 6(i)',
    natureKey: 'transportation_gta',
    natureLabel: 'Freight / GTA Road Transport u/s 194C (Check 194C(6) Transporter PAN Exemption)',
    returnForm: '26Q',
    rateIndHufPct: 1,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 30000,
    annualThreshold: 100000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194C / 194C(6)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194I_B_BLDG',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194I(b)',
    correspondingSection: '393(1) · Sl. 2(ii)(b)',
    natureKey: 'rent_land_building',
    natureLabel: 'Rent of Land, Building or Furniture u/s 194I(b)',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 50000,
    annualThreshold: 600000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194I(b) (Monthly ₹50,000 threshold w.e.f. 01-04-2025)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194I_A_PM',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194I(a)',
    correspondingSection: '393(1) · Sl. 2(ii)(a)',
    natureKey: 'rent_plant_machinery',
    natureLabel: 'Rent of Plant, Machinery or Equipment u/s 194I(a)',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 50000,
    annualThreshold: 600000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194I(a) (Monthly ₹50,000 threshold w.e.f. 01-04-2025)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194H_COMM',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194H',
    correspondingSection: '393(1) · Sl. 1(ii)',
    natureKey: 'commission',
    natureLabel: 'Commission or Brokerage u/s 194H',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 20000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194H (2% w.e.f. 01-10-2024; ₹20,000 w.e.f. 01-04-2025)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194H_BROK',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194H',
    correspondingSection: '393(1) · Sl. 1(ii)',
    natureKey: 'brokerage',
    natureLabel: 'Brokerage u/s 194H',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 20000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194H',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194Q_GOODS',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194Q',
    correspondingSection: '393(1) · Sl. 8(ii)',
    natureKey: 'sale_of_goods',
    natureLabel: 'Purchase of Goods u/s 194Q (0.1% > ₹50 Lakhs if Buyer Turnover > ₹10 Cr)',
    returnForm: '26Q',
    rateIndHufPct: 0.1,
    rateOthersPct: 0.1,
    rateNoPanPct: 5,
    singleThreshold: 0,
    annualThreshold: 5000000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'TURNOVER_10CR',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2021-07-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194Q & Sec 206AA proviso (5% No-PAN)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194J_SW_DEV',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194J(a)',
    correspondingSection: '393(1) · Sl. 6(iii)(a)',
    natureKey: 'software_custom_development',
    natureLabel: 'Custom Software Development u/s 194J(a)',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194J(a)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_SW_COMMERCIAL',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194Q / Notif 21',
    correspondingSection: '393(1) · Sl. 8(ii)',
    natureKey: 'software_license_commercial',
    natureLabel: 'Commercial Packaged Software Licence (Check Notif. 21/2012 / 194Q)',
    returnForm: '26Q',
    rateIndHufPct: 0.1,
    rateOthersPct: 0.1,
    rateNoPanPct: 5,
    singleThreshold: 0,
    annualThreshold: 5000000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'TURNOVER_10CR',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2021-07-01',
    effectiveTo: '2026-03-31',
    legalSource: 'CBDT Notification 21/2012 & SC Engineering Analysis & Sec 194Q',
    status: 'Active',
  },
  {
    id: 'RULE_1961_SAAS',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194J(a)',
    correspondingSection: '393(1) · Sl. 6(iii)(a)',
    natureKey: 'saas_subscription',
    natureLabel: 'Cloud SaaS / Platform Technical Subscription u/s 194J(a)',
    returnForm: '26Q',
    rateIndHufPct: 2,
    rateOthersPct: 2,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 50000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194J(a)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_194A_INT',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '194A',
    correspondingSection: '393(1) · Sl. 5',
    natureKey: 'interest_other_than_sec',
    natureLabel: 'Interest Other Than Securities u/s 194A',
    returnForm: '26Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 10000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: '44AB_IF_IND_HUF',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 194A (₹10,000 non-bank w.e.f. 01-04-2025)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_195_NRI',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '195',
    correspondingSection: '393(2) · Sl. 17',
    natureKey: 'non_resident_remittance',
    natureLabel: 'Payment to Non-Resident u/s 195 (Rates in Force + SC + 4% Cess / DTAA)',
    returnForm: '27Q',
    rateIndHufPct: 20,
    rateOthersPct: 20,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 0,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: true,
    surchargeAndCessForNonResident: true,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 195 & Sec 90 DTAA (TRC + Form 10F)',
    status: 'Active',
  },
  {
    id: 'RULE_1961_192_SAL',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: '192',
    correspondingSection: '392(1)-(6)',
    natureKey: 'salary',
    natureLabel: 'Salary u/s 192',
    returnForm: '24Q',
    rateIndHufPct: 10,
    rateOthersPct: 10,
    rateNoPanPct: 20,
    singleThreshold: 0,
    annualThreshold: 400000,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: false,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2025-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'Income-tax Act, 1961 Sec 192',
    status: 'Active',
  },
  {
    id: 'RULE_1961_REIMB_EXEMPT',
    version: '2025.2',
    act: 'ACT_1961',
    sectionCode: 'CBDT Cir. 715',
    correspondingSection: 'No TDS (Pure Agent)',
    natureKey: 'pure_reimbursement',
    natureLabel: 'Pure Reimbursement on Actuals Supported by 3rd-Party Bills',
    returnForm: 'N/A',
    rateIndHufPct: 0,
    rateOthersPct: 0,
    rateNoPanPct: 0,
    singleThreshold: 0,
    annualThreshold: 0,
    excludeGstSeparatelyShown: true,
    requiresDeductorAuditOr10Cr: 'NONE',
    lowerDeductionEligible: false,
    surchargeAndCessForNonResident: false,
    effectiveFrom: '2020-04-01',
    effectiveTo: '2026-03-31',
    legalSource: 'CBDT Circular No. 715',
    status: 'Active',
  },
];

export function mergeStatutoryMasterRules(customMaster?: TdsInvoiceStatutoryRule[]): TdsInvoiceStatutoryRule[] {
  if (!Array.isArray(customMaster) || customMaster.length === 0) {
    return DEFAULT_TDS_INVOICE_STATUTORY_RULES;
  }
  const map = new Map<string, TdsInvoiceStatutoryRule>();
  for (const r of DEFAULT_TDS_INVOICE_STATUTORY_RULES) {
    map.set(r.id, r);
  }
  for (const r of customMaster) {
    map.set(r.id, r);
  }
  return Array.from(map.values());
}

export function resolveEventDateAndAct(ext: TdsInvoiceAiExtraction): {
  eventDateUsed: string;
  eventDateBasis: TdsInvoiceStatutoryResult['eventDateBasis'];
  applicableAct: 'ACT_1961' | 'ACT_2025';
  governingActLabel: TdsInvoiceStatutoryResult['governingActLabel'];
  fy: string;
  taxYear: string;
  quarter: QuarterKey;
} {
  const cred = (ext.accountingCreditDate || '').trim();
  const pay = (ext.paymentDate || '').trim();
  const inv = (ext.invoiceDate || '').trim();

  let eventDateUsed = '';
  let eventDateBasis: TdsInvoiceStatutoryResult['eventDateBasis'] = 'Undetermined';

  if (cred && pay) {
    eventDateUsed = cred <= pay ? cred : pay;
    eventDateBasis = 'Earlier of Credit or Payment Date';
  } else if (cred) {
    eventDateUsed = cred;
    eventDateBasis = 'Credit Date Only';
  } else if (pay) {
    eventDateUsed = pay;
    eventDateBasis = 'Payment Date Only';
  } else if (inv) {
    eventDateUsed = inv;
    eventDateBasis = 'Invoice Date Provisional (Credit/Payment Date Missing)';
  }

  const effectiveCheckDate = eventDateUsed || '2026-04-01';
  const is2025 = effectiveCheckDate >= '2026-04-01';
  const applicableAct: 'ACT_1961' | 'ACT_2025' = is2025 ? 'ACT_2025' : 'ACT_1961';
  const governingActLabel = is2025
    ? 'Income-tax Act, 2025 & Rules, 2026'
    : 'Income-tax Act, 1961';

  const yearNum = Number(effectiveCheckDate.slice(0, 4)) || 2026;
  const monthNum = Number(effectiveCheckDate.slice(5, 7)) || 4;
  const fyStart = monthNum >= 4 ? yearNum : yearNum - 1;
  const fy = `${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`;
  const taxYear = `TY ${fy}`;
  const quarter: QuarterKey =
    monthNum >= 4 && monthNum <= 6
      ? 'Q1'
      : monthNum >= 7 && monthNum <= 9
      ? 'Q2'
      : monthNum >= 10 && monthNum <= 12
      ? 'Q3'
      : 'Q4';

  return {
    eventDateUsed,
    eventDateBasis,
    applicableAct,
    governingActLabel,
    fy,
    taxYear,
    quarter,
  };
}

export function computeTdsDepositDueDate(eventDateIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDateIso)) return '';
  const y = Number(eventDateIso.slice(0, 4));
  const m = Number(eventDateIso.slice(5, 7));
  if (m === 3) {
    // March deduction / credit deposit due date is 30th April
    return `${y}-04-30`;
  }
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-07`;
}

export function selectStatutoryRule(params: {
  natureKey: TdsInvoiceSemanticNatureKey;
  applicableAct: 'ACT_1961' | 'ACT_2025';
  eventDateUsed: string;
  isNonResident: boolean;
  rulesMaster: TdsInvoiceStatutoryRule[];
}): TdsInvoiceStatutoryRule | null {
  const targetNature: TdsInvoiceSemanticNatureKey = params.isNonResident
    ? 'non_resident_remittance'
    : params.natureKey;

  const candidates = params.rulesMaster.filter(
    (r) =>
      r.status === 'Active' &&
      r.act === params.applicableAct &&
      r.natureKey === targetNature &&
      (!r.effectiveFrom || !params.eventDateUsed || params.eventDateUsed >= r.effectiveFrom) &&
      (!r.effectiveTo || !params.eventDateUsed || params.eventDateUsed <= r.effectiveTo)
  );
  if (candidates.length > 0) return candidates[0];

  // Relax date window within same act if future/historic date falls slightly outside seeded window
  const fallback = params.rulesMaster.find(
    (r) => r.status === 'Active' && r.act === params.applicableAct && r.natureKey === targetNature
  );
  return fallback || null;
}

export function computeHistoricalAggregateForPayee(params: {
  currentInvoiceId?: string;
  clientCode: string;
  payeePan: string;
  payeeName: string;
  fy: string;
  sectionCode: string;
  correspondingSection: string;
  eventDateUsed: string;
  existingInvoices: TdsInvoiceRecord[];
}): { priorAggregateAmount: number; matchedInvoiceCount: number; matchedRefs: string[] } {
  const normPan = (params.payeePan || '').trim().toUpperCase();
  const normName = (params.payeeName || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  let prior = 0;
  let count = 0;
  const refs: string[] = [];

  for (const inv of params.existingInvoices) {
    if (inv.id === params.currentInvoiceId) continue;
    if (inv.status === 'Rejected') continue;
    if (inv.clientCode !== params.clientCode) continue;
    if (inv.fy !== params.fy) continue;

    const invPan = (inv.effectiveExtraction.payeePan || '').trim().toUpperCase();
    const invName = (inv.effectiveExtraction.payeeName || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const samePayee =
      (normPan && invPan && normPan === invPan) ||
      (!normPan && normName && invName && normName === invName);
    if (!samePayee) continue;

    const invSec = inv.statutoryResult.sectionCode;
    const sameSection =
      invSec === params.sectionCode ||
      invSec === params.correspondingSection ||
      inv.statutoryResult.sectionEquivalent1961 === params.sectionCode ||
      inv.statutoryResult.sectionEquivalent2025 === params.sectionCode;
    if (!sameSection) continue;

    const invDate = inv.statutoryResult.eventDateUsed || inv.effectiveExtraction.invoiceDate || '';
    if (params.eventDateUsed && invDate && invDate > params.eventDateUsed) continue;

    const sign = inv.effectiveExtraction.documentType === 'Credit Note' ? -1 : 1;
    prior += sign * Math.max(0, inv.statutoryResult.netTaxableBaseForTds || 0);
    count += 1;
    refs.push(`${inv.docId} (#${inv.effectiveExtraction.invoiceNumber || 'N/A'})`);
  }

  return {
    priorAggregateAmount: Math.max(0, Math.round(prior * 100) / 100),
    matchedInvoiceCount: count,
    matchedRefs: refs,
  };
}

export function evaluateTdsInvoiceStatutory(params: {
  extraction: TdsInvoiceAiExtraction;
  clientCode: string;
  currentInvoiceId?: string;
  existingInvoices: TdsInvoiceRecord[];
  deducteeProfiles?: TdsDeducteeMasterProfile[];
  statutoryRulesMaster?: TdsInvoiceStatutoryRule[];
  dtaaCustomRatePct?: number;
}): TdsInvoiceStatutoryResult {
  const master = mergeStatutoryMasterRules(params.statutoryRulesMaster);
  const ext = params.extraction;
  const { eventDateUsed, eventDateBasis, applicableAct, governingActLabel, fy, taxYear, quarter } =
    resolveEventDateAndAct(ext);

  const isCreditNote = ext.documentType === 'Credit Note';
  const isProforma = ext.documentType === 'Proforma Invoice';
  const fxRate = ext.currency && ext.currency !== 'INR' ? Math.max(0.01, ext.exchangeRate || 1) : 1;
  const toInr = (val: number) => Math.round((Number(val) || 0) * fxRate * 100) / 100;

  // Merge deductee master LDC/TRC flags if PAN matches
  const matchedProfile = (params.deducteeProfiles || []).find(
    (d) => d.clientCode === params.clientCode && ext.payeePan && d.pan === ext.payeePan
  );
  const ldcNo = ext.lowerDeductionCertNo || matchedProfile?.lowerDeductionCertNo || '';
  const ldcRate = ext.lowerDeductionCertNo
    ? Number(ext.lowerDeductionCertRate || 0)
    : matchedProfile?.lowerDeductionCertNo
    ? Number(matchedProfile.lowerDeductionCertRate || 0)
    : undefined;
  const ldcSection = ext.lowerDeductionCertSection || matchedProfile?.lowerDeductionCertSection || '';
  const ldcValidFrom = ext.lowerDeductionCertValidFrom || matchedProfile?.lowerDeductionCertValidFrom || '';
  const ldcValidTo = ext.lowerDeductionCertValidTo || matchedProfile?.lowerDeductionCertValidTo || '';
  const trcAvail = Boolean(ext.trcAvailable || matchedProfile?.trcAvailable);
  const form10FAvail = Boolean(ext.form10FAvailable || matchedProfile?.form10FAvailable);

  const isNonResident = ext.payeeResidentialStatus === 'Non-Resident' || ext.payeeCategory === 'Non-Resident';

  // Compute GST exclusion & Reimbursement exclusion deterministically
  const rawGstTotal =
    toInr(ext.totalGstAmount) ||
    toInr((ext.cgstAmount || 0) + (ext.sgstAmount || 0) + (ext.igstAmount || 0) + (ext.utgstAmount || 0));
  const rawTaxable =
    toInr(ext.grossTaxableValue) ||
    Math.max(0, toInr(ext.grossInvoiceTotal) - rawGstTotal - toInr(ext.cessAmount));
  const grossInvoiceTotalInr = toInr(ext.grossInvoiceTotal) || rawTaxable + rawGstTotal + toInr(ext.cessAmount);

  const reimbAmtInr = toInr(ext.reimbursementAmount);
  const reimbExcluded = ext.pureAgentReimbursement ? Math.min(reimbAmtInr, rawTaxable) : 0;
  const discountInr = toInr(ext.discountAmount);
  const netBasePreCredit = Math.max(0, Math.round((rawTaxable - reimbExcluded - (rawTaxable > discountInr && ext.grossTaxableValue === 0 ? discountInr : 0)) * 100) / 100);
  const creditNoteAdjustment = isCreditNote ? netBasePreCredit : 0;
  const netTaxableBaseForTds = isCreditNote ? 0 : netBasePreCredit;

  const returnDueDate = tdsDue(quarter, Number(fy.slice(0, 4)) || 2026, isNonResident ? '144 (27Q)' : '140 (26Q)');
  const depositDueDate = computeTdsDepositDueDate(eventDateUsed);

  // Guard 1: Ambiguous / Insufficient Information -> NEVER invent a section!
  if (ext.semanticNatureKey === 'ambiguous_insufficient' || ext.ambiguityFlag) {
    const reason =
      ext.ambiguityReason ||
      'TDS Classification Requires Professional Review — Additional Information Required.';
    return {
      applicableAct,
      governingActLabel,
      eventDateUsed,
      eventDateBasis,
      applicabilityOutcome: 'Professional Review Required',
      sectionCode: 'REVIEW REQUIRED',
      sectionEquivalent1961: 'Indeterminate',
      sectionEquivalent2025: 'Indeterminate',
      tableReference2025: 'Pending Professional Classification',
      returnForm: isNonResident ? '27Q' : '26Q',
      natureOfPaymentLabel: 'Requires Professional Classification',
      ruleId: 'REVIEW_REQUIRED',
      ruleVersion: '2026.1',
      legalCitation: governingActLabel,
      grossInvoiceTotal: grossInvoiceTotalInr,
      gstExcludedAmount: rawGstTotal,
      reimbursementExcludedAmount: reimbExcluded,
      creditNoteAdjustment,
      netTaxableBaseForTds,
      singleTransactionThreshold: 0,
      annualAggregateThreshold: 0,
      priorAggregateInFy: 0,
      cumulativeAmountInFy: netTaxableBaseForTds,
      thresholdCrossed: false,
      thresholdCheckReason: 'Held pending unambiguous classification of transaction nature.',
      standardRatePct: 0,
      effectiveRatePct: 0,
      surchargePct: 0,
      cessPct: 0,
      totalEffectiveRatePct: 0,
      lowerNilCertApplied: false,
      dtaaApplied: false,
      tdsBaseAmount: 0,
      surchargeAmount: 0,
      cessAmount: 0,
      totalTdsDeductible: 0,
      roundingNote: 'Rounded to nearest rupee upon verification',
      netPayableAfterTds: grossInvoiceTotalInr,
      depositDueDate,
      returnQuarter: quarter,
      returnDueDate,
      fy,
      taxYear,
      calculationSteps: [
        {
          stepNo: 1,
          label: 'Classification Hold',
          formulaOrRule: 'Ambiguity / Missing Evidence Guard',
          valueDisplay: 'TDS Classification Requires Professional Review — Additional Information Required.',
        },
        {
          stepNo: 2,
          label: 'Extracted Invoice Total',
          formulaOrRule: `Taxable ₹${rawTaxable.toLocaleString('en-IN')} + GST ₹${rawGstTotal.toLocaleString('en-IN')}`,
          valueDisplay: `₹${grossInvoiceTotalInr.toLocaleString('en-IN')}`,
        },
      ],
      lineItemBreakdown: [],
      explanationSummary: reason,
      notApplicableOrReviewReason: 'TDS Classification Requires Professional Review — Additional Information Required.',
    };
  }

  // Guard 2: Proforma invoice without credit or payment event
  if (isProforma && !ext.accountingCreditDate && !ext.paymentDate) {
    return {
      applicableAct,
      governingActLabel,
      eventDateUsed,
      eventDateBasis,
      applicabilityOutcome: 'Requires Additional Information',
      sectionCode: 'PROFORMA (NO CREDIT/PAYMENT)',
      sectionEquivalent1961: 'Not triggered yet',
      sectionEquivalent2025: 'Not triggered yet',
      tableReference2025: 'Proforma estimate — TDS triggers on earlier of credit or payment',
      returnForm: 'N/A',
      natureOfPaymentLabel: 'Proforma Invoice (No Credit / Payment Event)',
      ruleId: 'PROFORMA_HOLD',
      ruleVersion: '2026.1',
      legalCitation: `${governingActLabel} — TDS deductible at credit to payee account or payment, whichever is earlier`,
      grossInvoiceTotal: grossInvoiceTotalInr,
      gstExcludedAmount: rawGstTotal,
      reimbursementExcludedAmount: reimbExcluded,
      creditNoteAdjustment: 0,
      netTaxableBaseForTds,
      singleTransactionThreshold: 0,
      annualAggregateThreshold: 0,
      priorAggregateInFy: 0,
      cumulativeAmountInFy: 0,
      thresholdCrossed: false,
      thresholdCheckReason: 'Proforma invoice creates no accounting credit or payment liability.',
      standardRatePct: 0,
      effectiveRatePct: 0,
      surchargePct: 0,
      cessPct: 0,
      totalEffectiveRatePct: 0,
      lowerNilCertApplied: false,
      dtaaApplied: false,
      tdsBaseAmount: 0,
      surchargeAmount: 0,
      cessAmount: 0,
      totalTdsDeductible: 0,
      roundingNote: 'Not applicable until final invoice / credit / payment',
      netPayableAfterTds: grossInvoiceTotalInr,
      depositDueDate: '',
      returnQuarter: quarter,
      returnDueDate: '',
      fy,
      taxYear,
      calculationSteps: [
        {
          stepNo: 1,
          label: 'Trigger Event Check',
          formulaOrRule: 'Proforma invoice without credit or payment date',
          valueDisplay: 'No TDS Triggered Yet',
        },
      ],
      lineItemBreakdown: [],
      explanationSummary: 'Proforma Invoice only. Record accounting credit date or payment date once finalized to compute statutory TDS.',
      notApplicableOrReviewReason: 'Proforma invoice does not trigger TDS until accounting credit or payment occurs.',
    };
  }

  const rule = selectStatutoryRule({
    natureKey: ext.semanticNatureKey,
    applicableAct,
    eventDateUsed,
    isNonResident,
    rulesMaster: master,
  });

  if (!rule) {
    return {
      applicableAct,
      governingActLabel,
      eventDateUsed,
      eventDateBasis,
      applicabilityOutcome: 'Professional Review Required',
      sectionCode: 'NO MATCHING RULE',
      sectionEquivalent1961: 'Unmapped',
      sectionEquivalent2025: 'Unmapped',
      tableReference2025: 'Unmapped in Statutory Master',
      returnForm: '26Q',
      natureOfPaymentLabel: ext.semanticNatureKey,
      ruleId: 'UNMAPPED',
      ruleVersion: '2026.1',
      legalCitation: governingActLabel,
      grossInvoiceTotal: grossInvoiceTotalInr,
      gstExcludedAmount: rawGstTotal,
      reimbursementExcludedAmount: reimbExcluded,
      creditNoteAdjustment,
      netTaxableBaseForTds,
      singleTransactionThreshold: 0,
      annualAggregateThreshold: 0,
      priorAggregateInFy: 0,
      cumulativeAmountInFy: netTaxableBaseForTds,
      thresholdCrossed: false,
      thresholdCheckReason: 'No active statutory rule found in master for this category.',
      standardRatePct: 0,
      effectiveRatePct: 0,
      surchargePct: 0,
      cessPct: 0,
      totalEffectiveRatePct: 0,
      lowerNilCertApplied: false,
      dtaaApplied: false,
      tdsBaseAmount: 0,
      surchargeAmount: 0,
      cessAmount: 0,
      totalTdsDeductible: 0,
      roundingNote: 'N/A',
      netPayableAfterTds: grossInvoiceTotalInr,
      depositDueDate,
      returnQuarter: quarter,
      returnDueDate,
      fy,
      taxYear,
      calculationSteps: [],
      lineItemBreakdown: [],
      explanationSummary: 'TDS Classification Requires Professional Review — Additional Information Required.',
      notApplicableOrReviewReason: 'TDS Classification Requires Professional Review — Additional Information Required.',
    };
  }

  // Guard 3: Credit Note Reversal Calculation
  if (isCreditNote) {
    return {
      applicableAct,
      governingActLabel,
      eventDateUsed,
      eventDateBasis,
      applicabilityOutcome: 'Exempt / Statutory Exception',
      sectionCode: rule.sectionCode,
      sectionEquivalent1961: rule.act === 'ACT_1961' ? rule.sectionCode : rule.correspondingSection,
      sectionEquivalent2025: rule.act === 'ACT_2025' ? rule.sectionCode : rule.correspondingSection,
      tableReference2025: rule.tableAndSerial2025 || rule.sectionCode,
      returnForm: rule.returnForm,
      natureOfPaymentLabel: `Credit Note Adjustment (${rule.natureLabel})`,
      ruleId: rule.id,
      ruleVersion: rule.version,
      legalCitation: rule.legalSource,
      grossInvoiceTotal: grossInvoiceTotalInr,
      gstExcludedAmount: rawGstTotal,
      reimbursementExcludedAmount: reimbExcluded,
      creditNoteAdjustment,
      netTaxableBaseForTds: 0,
      singleTransactionThreshold: rule.singleThreshold,
      annualAggregateThreshold: rule.annualThreshold,
      priorAggregateInFy: 0,
      cumulativeAmountInFy: 0,
      thresholdCrossed: false,
      thresholdCheckReason: `Credit Note reduces payee FY aggregate by ₹${creditNoteAdjustment.toLocaleString('en-IN')}. Adjust future payment TDS or file correction if already deposited.`,
      standardRatePct: rule.rateOthersPct,
      effectiveRatePct: 0,
      surchargePct: 0,
      cessPct: 0,
      totalEffectiveRatePct: 0,
      lowerNilCertApplied: false,
      dtaaApplied: false,
      tdsBaseAmount: 0,
      surchargeAmount: 0,
      cessAmount: 0,
      totalTdsDeductible: 0,
      roundingNote: 'Credit Note reduces cumulative liability; no fresh deduction on Credit Note.',
      netPayableAfterTds: grossInvoiceTotalInr,
      depositDueDate: '',
      returnQuarter: quarter,
      returnDueDate,
      fy,
      taxYear,
      calculationSteps: [
        {
          stepNo: 1,
          label: 'Credit Note Recognized',
          formulaOrRule: `Original Base Reduced Under ${rule.sectionCode}`,
          valueDisplay: `-₹${creditNoteAdjustment.toLocaleString('en-IN')}`,
        },
        {
          stepNo: 2,
          label: 'Fresh TDS Deduction',
          formulaOrRule: 'Credit Notes carry ₹0 fresh deduction and reduce vendor FY cumulative base',
          valueDisplay: '₹0',
        },
      ],
      lineItemBreakdown: [],
      explanationSummary: `Credit Note of ₹${creditNoteAdjustment.toLocaleString('en-IN')} (excl. GST) reduces vendor aggregate under ${rule.sectionCode}. Adjust against upcoming bills/revised statement.`,
      notApplicableOrReviewReason: 'Credit Note — adjusts vendor FY cumulative total rather than triggering new TDS deduction.',
    };
  }

  // Guard 4: Pure Agent Reimbursement (CBDT Circular 715)
  if (ext.semanticNatureKey === 'pure_reimbursement' && ext.pureAgentReimbursement) {
    return {
      applicableAct,
      governingActLabel,
      eventDateUsed,
      eventDateBasis,
      applicabilityOutcome: 'Exempt / Statutory Exception',
      sectionCode: 'CBDT Cir. 715',
      sectionEquivalent1961: 'No TDS (Pure Reimbursement)',
      sectionEquivalent2025: 'No TDS (Pure Reimbursement)',
      tableReference2025: 'Pure Agent Reimbursement Supported by 3rd-Party Bills',
      returnForm: 'N/A',
      natureOfPaymentLabel: rule.natureLabel,
      ruleId: rule.id,
      ruleVersion: rule.version,
      legalCitation: rule.legalSource,
      grossInvoiceTotal: grossInvoiceTotalInr,
      gstExcludedAmount: rawGstTotal,
      reimbursementExcludedAmount: netTaxableBaseForTds || reimbAmtInr,
      creditNoteAdjustment: 0,
      netTaxableBaseForTds: 0,
      singleTransactionThreshold: 0,
      annualAggregateThreshold: 0,
      priorAggregateInFy: 0,
      cumulativeAmountInFy: 0,
      thresholdCrossed: false,
      thresholdCheckReason: 'Pure reimbursement strictly on actuals supported by third-party bills is outside TDS scope.',
      standardRatePct: 0,
      effectiveRatePct: 0,
      surchargePct: 0,
      cessPct: 0,
      totalEffectiveRatePct: 0,
      lowerNilCertApplied: false,
      dtaaApplied: false,
      tdsBaseAmount: 0,
      surchargeAmount: 0,
      cessAmount: 0,
      totalTdsDeductible: 0,
      roundingNote: 'No TDS required',
      netPayableAfterTds: grossInvoiceTotalInr,
      depositDueDate: '',
      returnQuarter: quarter,
      returnDueDate: '',
      fy,
      taxYear,
      calculationSteps: [
        {
          stepNo: 1,
          label: 'Pure Agent Verification',
          formulaOrRule: 'Separate reimbursement backed by actual third-party vouchers (CBDT Cir. 715)',
          valueDisplay: 'Exempt — ₹0 TDS',
        },
      ],
      lineItemBreakdown: [],
      explanationSummary: 'Pure out-of-pocket reimbursement on actuals supported by third-party bills is exempt from TDS under CBDT Circular 715.',
      notApplicableOrReviewReason: 'Exempt pure reimbursement backed by third-party actual vouchers (CBDT Cir. 715).',
    };
  }

  // Guard 5: Deductor statutory conditions (194Q / 393(1)(8)(ii) Buyer > ₹10Cr; Ind/HUF 44AB)
  if (rule.requiresDeductorAuditOr10Cr === 'TURNOVER_10CR' && ext.deductorTurnoverAbove10Cr === false) {
    return {
      applicableAct,
      governingActLabel,
      eventDateUsed,
      eventDateBasis,
      applicabilityOutcome: 'TDS Not Applicable',
      sectionCode: rule.sectionCode,
      sectionEquivalent1961: rule.act === 'ACT_1961' ? rule.sectionCode : rule.correspondingSection,
      sectionEquivalent2025: rule.act === 'ACT_2025' ? rule.sectionCode : rule.correspondingSection,
      tableReference2025: rule.tableAndSerial2025 || rule.sectionCode,
      returnForm: 'N/A',
      natureOfPaymentLabel: rule.natureLabel,
      ruleId: rule.id,
      ruleVersion: rule.version,
      legalCitation: rule.legalSource,
      grossInvoiceTotal: grossInvoiceTotalInr,
      gstExcludedAmount: rawGstTotal,
      reimbursementExcludedAmount: reimbExcluded,
      creditNoteAdjustment: 0,
      netTaxableBaseForTds,
      singleTransactionThreshold: rule.singleThreshold,
      annualAggregateThreshold: rule.annualThreshold,
      priorAggregateInFy: 0,
      cumulativeAmountInFy: netTaxableBaseForTds,
      thresholdCrossed: false,
      thresholdCheckReason: 'Buyer / Deductor preceding-year turnover is <= ₹10 Crore, so Purchase of Goods TDS is Not Applicable.',
      standardRatePct: rule.rateOthersPct,
      effectiveRatePct: 0,
      surchargePct: 0,
      cessPct: 0,
      totalEffectiveRatePct: 0,
      lowerNilCertApplied: false,
      dtaaApplied: false,
      tdsBaseAmount: 0,
      surchargeAmount: 0,
      cessAmount: 0,
      totalTdsDeductible: 0,
      roundingNote: 'TDS Not Applicable (Buyer turnover <= ₹10 Cr)',
      netPayableAfterTds: grossInvoiceTotalInr,
      depositDueDate: '',
      returnQuarter: quarter,
      returnDueDate: '',
      fy,
      taxYear,
      calculationSteps: [
        {
          stepNo: 1,
          label: 'Buyer Turnover Eligibility',
          formulaOrRule: `${rule.sectionCode} applies only if buyer preceding-FY turnover > ₹10 Crore`,
          valueDisplay: 'Not Applicable (Turnover <= ₹10 Cr)',
        },
      ],
      lineItemBreakdown: [],
      explanationSummary: `Purchase of goods (${rule.sectionCode}) does not trigger TDS because buyer turnover in preceding FY did not exceed ₹10 Crore.`,
      notApplicableOrReviewReason: 'Buyer preceding-FY turnover <= ₹10 Crore.',
    };
  }

  if (
    rule.requiresDeductorAuditOr10Cr === '44AB_IF_IND_HUF' &&
    (ext.deductorCategory === 'Individual' || ext.deductorCategory === 'HUF') &&
    ext.deductorAuditTurnoverAboveLimit === false
  ) {
    return {
      applicableAct,
      governingActLabel,
      eventDateUsed,
      eventDateBasis,
      applicabilityOutcome: 'TDS Not Applicable',
      sectionCode: rule.sectionCode,
      sectionEquivalent1961: rule.act === 'ACT_1961' ? rule.sectionCode : rule.correspondingSection,
      sectionEquivalent2025: rule.act === 'ACT_2025' ? rule.sectionCode : rule.correspondingSection,
      tableReference2025: rule.tableAndSerial2025 || rule.sectionCode,
      returnForm: 'N/A',
      natureOfPaymentLabel: rule.natureLabel,
      ruleId: rule.id,
      ruleVersion: rule.version,
      legalCitation: rule.legalSource,
      grossInvoiceTotal: grossInvoiceTotalInr,
      gstExcludedAmount: rawGstTotal,
      reimbursementExcludedAmount: reimbExcluded,
      creditNoteAdjustment: 0,
      netTaxableBaseForTds,
      singleTransactionThreshold: rule.singleThreshold,
      annualAggregateThreshold: rule.annualThreshold,
      priorAggregateInFy: 0,
      cumulativeAmountInFy: netTaxableBaseForTds,
      thresholdCrossed: false,
      thresholdCheckReason: 'Individual/HUF payer not subject to tax audit / turnover limit does not fall under this section.',
      standardRatePct: rule.rateOthersPct,
      effectiveRatePct: 0,
      surchargePct: 0,
      cessPct: 0,
      totalEffectiveRatePct: 0,
      lowerNilCertApplied: false,
      dtaaApplied: false,
      tdsBaseAmount: 0,
      surchargeAmount: 0,
      cessAmount: 0,
      totalTdsDeductible: 0,
      roundingNote: 'Exempt (Non-audit Individual/HUF payer)',
      netPayableAfterTds: grossInvoiceTotalInr,
      depositDueDate: '',
      returnQuarter: quarter,
      returnDueDate: '',
      fy,
      taxYear,
      calculationSteps: [],
      lineItemBreakdown: [],
      explanationSummary: `Individual/HUF deductor is below Sec 44AB / statutory turnover threshold for ${rule.sectionCode}.`,
      notApplicableOrReviewReason: 'Individual/HUF deductor below statutory audit/turnover limit.',
    };
  }

  // Prior aggregate lookup across existing invoices for same client + deductee + FY + section
  const agg = computeHistoricalAggregateForPayee({
    currentInvoiceId: params.currentInvoiceId,
    clientCode: params.clientCode,
    payeePan: ext.payeePan,
    payeeName: ext.payeeName,
    fy,
    sectionCode: rule.sectionCode,
    correspondingSection: rule.correspondingSection,
    eventDateUsed,
    existingInvoices: params.existingInvoices,
  });

  const priorAggregateInFy = agg.priorAggregateAmount;
  const cumulativeAmountInFy = Math.round((priorAggregateInFy + netTaxableBaseForTds) * 100) / 100;

  // Determine Threshold Crossing & Chargeable TDS Base
  let thresholdCrossed = false;
  let thresholdCheckReason = '';
  let baseForTdsCalculation = netTaxableBaseForTds;

  if (rule.singleThreshold === 0 && rule.annualThreshold === 0) {
    thresholdCrossed = netTaxableBaseForTds > 0;
    thresholdCheckReason = `No statutory threshold exemption under ${rule.sectionCode}; TDS applies from ₹1.`;
  } else if (rule.natureKey === 'sale_of_goods' || rule.natureKey === 'software_license_commercial') {
    // 194Q / 393(1)(8)(ii): TDS applies ONLY on the amount IN EXCESS OF ₹50,00,000!
    thresholdCrossed = cumulativeAmountInFy > rule.annualThreshold;
    if (thresholdCrossed) {
      const priorExcess = Math.max(0, priorAggregateInFy - rule.annualThreshold);
      const totalExcess = Math.max(0, cumulativeAmountInFy - rule.annualThreshold);
      baseForTdsCalculation = Math.max(0, Math.round((totalExcess - priorExcess) * 100) / 100);
      thresholdCheckReason = `Cumulative purchases ₹${cumulativeAmountInFy.toLocaleString('en-IN')} exceed ₹${rule.annualThreshold.toLocaleString('en-IN')}. Under ${rule.sectionCode}, TDS applies ONLY on excess amount ₹${baseForTdsCalculation.toLocaleString('en-IN')}.`;
    } else {
      baseForTdsCalculation = 0;
      thresholdCheckReason = `Cumulative purchases ₹${cumulativeAmountInFy.toLocaleString('en-IN')} do not exceed ₹${rule.annualThreshold.toLocaleString('en-IN')} annual limit.`;
    }
  } else if (rule.singleThreshold > 0 && rule.annualThreshold > 0 && (rule.natureKey === 'contractor_work' || rule.natureKey === 'labour_manpower' || rule.natureKey === 'maintenance_amc' || rule.natureKey === 'equipment_hire_with_crew' || rule.natureKey === 'transportation_gta')) {
    const singleHit = netTaxableBaseForTds > rule.singleThreshold;
    const annualHit = cumulativeAmountInFy > rule.annualThreshold;
    thresholdCrossed = singleHit || annualHit;
    if (singleHit && !annualHit) {
      thresholdCheckReason = `Single invoice taxable base ₹${netTaxableBaseForTds.toLocaleString('en-IN')} exceeds ₹${rule.singleThreshold.toLocaleString('en-IN')} limit.`;
    } else if (annualHit && priorAggregateInFy <= rule.annualThreshold) {
      // Newly crossed annual ₹1,00,000: cumulative sum becomes subject to TDS!
      baseForTdsCalculation = cumulativeAmountInFy;
      thresholdCheckReason = `Annual aggregate ₹${cumulativeAmountInFy.toLocaleString('en-IN')} crossed ₹${rule.annualThreshold.toLocaleString('en-IN')} (prior ₹${priorAggregateInFy.toLocaleString('en-IN')} + current ₹${netTaxableBaseForTds.toLocaleString('en-IN')}). Prior untaxed aggregate included in TDS base.`;
    } else if (annualHit) {
      thresholdCheckReason = `Annual aggregate already above ₹${rule.annualThreshold.toLocaleString('en-IN')}; current base ₹${netTaxableBaseForTds.toLocaleString('en-IN')} taxable.`;
    } else {
      baseForTdsCalculation = 0;
      thresholdCheckReason = `Neither single limit (₹${rule.singleThreshold.toLocaleString('en-IN')}) nor annual limit (₹${rule.annualThreshold.toLocaleString('en-IN')}; cumulative ₹${cumulativeAmountInFy.toLocaleString('en-IN')}) exceeded.`;
    }
  } else if (rule.natureKey === 'rent_land_building' || rule.natureKey === 'rent_plant_machinery') {
    // Rent threshold w.e.f. 01-04-2025: > ₹50,000 per month (or part of month)
    thresholdCrossed = netTaxableBaseForTds > rule.singleThreshold;
    if (thresholdCrossed) {
      thresholdCheckReason = `Monthly/bill rent ₹${netTaxableBaseForTds.toLocaleString('en-IN')} exceeds ₹${rule.singleThreshold.toLocaleString('en-IN')}/month threshold.`;
    } else {
      baseForTdsCalculation = 0;
      thresholdCheckReason = `Rent ₹${netTaxableBaseForTds.toLocaleString('en-IN')} does not exceed ₹${rule.singleThreshold.toLocaleString('en-IN')} monthly threshold.`;
    }
  } else {
    // General annual aggregate threshold (194J ₹50k, 194H ₹20k, 194A ₹10k)
    thresholdCrossed = cumulativeAmountInFy > rule.annualThreshold;
    if (thresholdCrossed) {
      if (priorAggregateInFy > 0 && priorAggregateInFy <= rule.annualThreshold) {
        baseForTdsCalculation = cumulativeAmountInFy;
        thresholdCheckReason = `Cumulative FY payments ₹${cumulativeAmountInFy.toLocaleString('en-IN')} crossed annual limit ₹${rule.annualThreshold.toLocaleString('en-IN')}. Prior FY amount ₹${priorAggregateInFy.toLocaleString('en-IN')} included in deduction base.`;
      } else {
        thresholdCheckReason = `Cumulative FY payments ₹${cumulativeAmountInFy.toLocaleString('en-IN')} exceed annual threshold ₹${rule.annualThreshold.toLocaleString('en-IN')}.`;
      }
    } else {
      baseForTdsCalculation = 0;
      thresholdCheckReason = `Cumulative FY payments ₹${cumulativeAmountInFy.toLocaleString('en-IN')} (prior ₹${priorAggregateInFy.toLocaleString('en-IN')} + current ₹${netTaxableBaseForTds.toLocaleString('en-IN')}) do not exceed ₹${rule.annualThreshold.toLocaleString('en-IN')}.`;
    }
  }

  // Determine Standard Rate based on Payee Category (Ind/HUF vs Others)
  const isPayeeIndOrHuf =
    ext.payeeCategory === 'Individual' ||
    ext.payeeCategory === 'HUF' ||
    ext.payeeCategory === 'Proprietorship' ||
    (ext.payeePan && ext.payeePan[3] === 'P') ||
    (ext.payeePan && ext.payeePan[3] === 'H');

  let standardRatePct = isPayeeIndOrHuf ? rule.rateIndHufPct : rule.rateOthersPct;
  let effectiveRatePct = standardRatePct;
  let higherRateAppliedReason: string | undefined;
  let lowerNilCertApplied = false;
  let dtaaApplied = false;
  let dtaaNote: string | undefined;
  let surchargePct = 0;
  let cessPct = 0;

  // Check Lower / Nil Deduction Certificate validity (Sec 197 / Sec 395)
  const ldcInDateRange =
    Boolean(ldcNo) &&
    (!ldcValidFrom || !eventDateUsed || eventDateUsed >= ldcValidFrom) &&
    (!ldcValidTo || !eventDateUsed || eventDateUsed <= ldcValidTo);
  const normLdcSec = ldcSection.toUpperCase().trim();
  const normRuleSec = rule.sectionCode.toUpperCase();
  const normCorrSec = rule.correspondingSection.toUpperCase();
  const ldcSectionMatch =
    !normLdcSec ||
    normLdcSec === '197' ||
    normLdcSec === '395' ||
    normRuleSec.includes(normLdcSec) ||
    normLdcSec.includes(normRuleSec) ||
    normCorrSec.includes(normLdcSec) ||
    normLdcSec.includes(normCorrSec);

  if (rule.lowerDeductionEligible && ldcInDateRange && ldcSectionMatch && ldcRate !== undefined && ext.payeePanFormatValid) {
    lowerNilCertApplied = true;
    effectiveRatePct = Math.max(0, ldcRate);
  } else if (isNonResident) {
    // Non-Resident u/s 195 / 393(2) Sl. 17: DTAA with TRC + Form 10F vs Domestic + Surcharge + 4% Cess
    if (trcAvail && form10FAvail) {
      dtaaApplied = true;
      effectiveRatePct = params.dtaaCustomRatePct !== undefined ? params.dtaaCustomRatePct : 10; // Standard India DTAA FTS/Royalty treaty ceiling 10%
      standardRatePct = effectiveRatePct;
      surchargePct = 0;
      cessPct = 0;
      dtaaNote = `DTAA Treaty rate ${effectiveRatePct}% applied based on valid Tax Residency Certificate (TRC) & Form 10F (no additional Cess/Surcharge).`;
    } else {
      standardRatePct = 20;
      effectiveRatePct = 20;
      // Compute surcharge for Non-Resident (>50L -> 10%, >1Cr -> 15% Ind / 2% Foreign Co; simplified transparent tier)
      if (netTaxableBaseForTds > 10000000) {
        surchargePct = ext.payeeCategory === 'Company' ? 2 : 15;
      } else if (netTaxableBaseForTds > 5000000 && ext.payeeCategory !== 'Company') {
        surchargePct = 10;
      }
      cessPct = 4; // 4% Health & Education Cess u/s 195 / 393(2)
      dtaaNote = 'TRC/Form 10F not attached — domestic Non-Resident rate (20%) + Surcharge (if slab crossed) + 4% Health & Education Cess applied.';
    }
  } else if (!ext.payeePan || !ext.payeePanFormatValid) {
    // Missing or Invalid PAN -> Sec 206AA (1961) / Sec 397(1)(b) (2025)
    const penalRate = rule.rateNoPanPct || 20;
    if (penalRate > effectiveRatePct) {
      effectiveRatePct = penalRate;
      higherRateAppliedReason =
        applicableAct === 'ACT_2025'
          ? `Higher TDS Rate ${penalRate}% applied u/s 397(1)(b) (Missing / Invalid Vendor PAN)`
          : `Higher TDS Rate ${penalRate}% applied u/s 206AA (Missing / Invalid Vendor PAN)`;
    }
  }

  let applicabilityOutcome: TdsInvoiceApplicabilityOutcome = 'TDS Applicable';
  let notApplicableOrReviewReason: string | undefined;

  if (!thresholdCrossed) {
    applicabilityOutcome = 'Threshold Not Crossed';
    notApplicableOrReviewReason = thresholdCheckReason;
  } else if (lowerNilCertApplied && effectiveRatePct === 0) {
    applicabilityOutcome = 'Lower / Nil Deduction Certificate Applicable';
    notApplicableOrReviewReason = `Nil Deduction Certificate #${ldcNo} valid for period; TDS = ₹0.`;
  } else if (lowerNilCertApplied) {
    applicabilityOutcome = 'Lower / Nil Deduction Certificate Applicable';
  }

  const rawTdsBase = thresholdCrossed ? (baseForTdsCalculation * effectiveRatePct) / 100 : 0;
  const rawSurcharge = surchargePct > 0 ? (rawTdsBase * surchargePct) / 100 : 0;
  const rawCess = cessPct > 0 ? ((rawTdsBase + rawSurcharge) * cessPct) / 100 : 0;
  const tdsBaseAmount = Math.round(rawTdsBase);
  const surchargeAmount = Math.round(rawSurcharge);
  const cessAmount = Math.round(rawCess);
  const totalTdsDeductible = Math.round(rawTdsBase + rawSurcharge + rawCess);
  const totalEffectiveRatePct =
    Math.round(effectiveRatePct * (1 + surchargePct / 100) * (1 + cessPct / 100) * 1000) / 1000;

  const advanceAndPrev = toInr(ext.advanceAdjusted) + toInr(ext.previousPaymentsSameInvoice);
  const grossPayableRef = Math.max(0, grossInvoiceTotalInr - advanceAndPrev);
  const netPayableAfterTds = Math.max(0, Math.round((grossPayableRef - totalTdsDeductible) * 100) / 100);

  const calculationSteps: TdsInvoiceCalculationStep[] = [
    {
      stepNo: 1,
      label: 'Governing Act & Trigger Event Date',
      formulaOrRule: `${eventDateBasis} (${eventDateUsed || 'Provisional'})`,
      valueDisplay: `${governingActLabel} (${applicableAct === 'ACT_2025' ? 'On/After 01-Apr-2026' : 'Up to 31-Mar-2026'})`,
    },
    {
      stepNo: 2,
      label: 'Gross Invoice Value',
      formulaOrRule: 'Invoice total inclusive of taxes',
      valueDisplay: `₹${grossInvoiceTotalInr.toLocaleString('en-IN')}`,
    },
    {
      stepNo: 3,
      label: 'Less: GST Component Excluded',
      formulaOrRule: 'CBDT Circular 23/2017 & 01/2014 (separately shown GST)',
      valueDisplay: `-₹${rawGstTotal.toLocaleString('en-IN')}`,
    },
    {
      stepNo: 4,
      label: 'Less: Pure Reimbursement Excluded',
      formulaOrRule: ext.pureAgentReimbursement ? 'Backed by 3rd-party vouchers' : 'Composite fee — not excluded',
      valueDisplay: `-₹${reimbExcluded.toLocaleString('en-IN')}`,
    },
    {
      stepNo: 5,
      label: 'Current Invoice Net Taxable Base',
      formulaOrRule: 'Chargeable consideration before threshold adjustment',
      valueDisplay: `₹${netTaxableBaseForTds.toLocaleString('en-IN')}`,
    },
    {
      stepNo: 6,
      label: `Prior FY Aggregate (${fy})`,
      formulaOrRule: `${agg.matchedInvoiceCount} prior invoice(s) for same deductee & section`,
      valueDisplay: `₹${priorAggregateInFy.toLocaleString('en-IN')}`,
    },
    {
      stepNo: 7,
      label: 'Threshold Evaluation & Chargeable TDS Base',
      formulaOrRule: thresholdCheckReason,
      valueDisplay: thresholdCrossed ? `₹${baseForTdsCalculation.toLocaleString('en-IN')} (Crossed)` : '₹0 (Below Limit)',
    },
    {
      stepNo: 8,
      label: 'Applied Statutory Section & Base Rate',
      formulaOrRule: `${rule.sectionCode} · ${rule.natureLabel}`,
      valueDisplay: `${effectiveRatePct}%${higherRateAppliedReason ? ' (No-PAN Override)' : lowerNilCertApplied ? ` (LDC #${ldcNo})` : ''}`,
    },
    {
      stepNo: 9,
      label: 'Basic TDS Amount',
      formulaOrRule: `₹${baseForTdsCalculation.toLocaleString('en-IN')} × ${effectiveRatePct}%`,
      valueDisplay: `₹${tdsBaseAmount.toLocaleString('en-IN')}`,
    },
    {
      stepNo: 10,
      label: 'Surcharge & Health/Ed Cess (4%)',
      formulaOrRule: isNonResident && !dtaaApplied ? `Surcharge ${surchargePct}% + Cess ${cessPct}%` : 'Nil for Resident / DTAA capped payments',
      valueDisplay: `₹${(surchargeAmount + cessAmount).toLocaleString('en-IN')}`,
    },
    {
      stepNo: 11,
      label: 'Total TDS Deductible (Rounded u/s 288B / 397)',
      formulaOrRule: 'Rounded to nearest rupee',
      valueDisplay: `₹${totalTdsDeductible.toLocaleString('en-IN')}`,
    },
    {
      stepNo: 12,
      label: 'Net Balance Payable to Payee',
      formulaOrRule: `Payable Ref ₹${grossPayableRef.toLocaleString('en-IN')} - TDS ₹${totalTdsDeductible.toLocaleString('en-IN')}`,
      valueDisplay: `₹${netPayableAfterTds.toLocaleString('en-IN')}`,
    },
  ];

  const resolveTracesPaymentCode = (sec1961: string): string => {
    const s = String(sec1961 || '').toUpperCase();
    if (s.includes('194J(A)') || s.includes('194J(B)') || s.includes('194J(BA)')) {
      return s.includes('194J(A)') ? '94J(a)' : '94J(b)';
    }
    if (s.includes('194J')) return '94J(b)';
    if (s.includes('194C')) return '94C';
    if (s.includes('194I(A)')) return '94I(a)';
    if (s.includes('194I(B)')) return '94I(b)';
    if (s.includes('194I')) return '94I(b)';
    if (s.includes('194H')) return '94H';
    if (s.includes('194Q')) return '94Q';
    if (s.includes('194A')) return '94A';
    if (s.includes('195')) return '195';
    if (s.includes('192')) return '92B';
    return s.replace(/^SEC\.?\s*/i, '').slice(0, 12) || 'OTHER';
  };

  const lineItemBreakdown: TdsInvoiceLineCalculation[] = (ext.lineItems || []).map((li) => {
    const liTaxable = toInr(li.taxableValue);
    const liGst = toInr(li.gstAmount);
    const lineNature = li.suggestedNatureKey || ext.semanticNatureKey;
    const liExempt = Boolean(
      (li.isReimbursement && (li.reimbursementBackedByThirdPartyBills || ext.pureAgentReimbursement)) ||
        lineNature === 'pure_reimbursement'
    );

    if (liExempt) {
      return {
        lineNo: li.lineNo,
        description: li.description,
        hsnOrSac: li.hsnOrSac,
        taxableAmount: liTaxable,
        gstAmount: liGst,
        classifiedNatureKey: lineNature,
        sectionCode: 'CBDT Cir. 715',
        section1961: 'Exempt (Cir. 715)',
        section2025: 'Exempt (Cir. 715)',
        paymentCode: 'EXEMPT',
        tableRow2025: 'Pure Agent Reimbursement',
        ratePct: 0,
        tdsAmount: 0,
        note: 'Pure reimbursement excluded (CBDT Cir. 715)',
      };
    }

    const lineRule =
      selectStatutoryRule({
        natureKey: lineNature,
        applicableAct,
        eventDateUsed,
        isNonResident,
        rulesMaster: master,
      }) || rule;

    const lineSec1961 = lineRule.act === 'ACT_1961' ? lineRule.sectionCode : lineRule.correspondingSection;
    const lineSec2025 = lineRule.act === 'ACT_2025' ? lineRule.sectionCode : lineRule.correspondingSection;
    const linePayCode = resolveTracesPaymentCode(lineSec1961);

    let lineEffectiveRate = isPayeeIndOrHuf ? lineRule.rateIndHufPct : lineRule.rateOthersPct;
    if (lowerNilCertApplied) {
      lineEffectiveRate = Math.max(0, ldcRate ?? 0);
    } else if (isNonResident) {
      lineEffectiveRate = totalEffectiveRatePct;
    } else if (!ext.payeePan || !ext.payeePanFormatValid) {
      const lineNoPan = lineRule.rateNoPanPct || 20;
      if (lineNoPan > lineEffectiveRate) lineEffectiveRate = lineNoPan;
    }

    const liRate = !thresholdCrossed ? 0 : lineEffectiveRate;
    return {
      lineNo: li.lineNo,
      description: li.description,
      hsnOrSac: li.hsnOrSac,
      taxableAmount: liTaxable,
      gstAmount: liGst,
      classifiedNatureKey: lineNature,
      sectionCode: lineRule.sectionCode,
      section1961: lineSec1961,
      section2025: lineSec2025,
      paymentCode: linePayCode,
      tableRow2025: lineRule.tableAndSerial2025 || lineSec2025,
      ratePct: liRate,
      tdsAmount: Math.round((liTaxable * liRate) / 100),
      note: !thresholdCrossed
        ? `${linePayCode} · Below threshold`
        : `${linePayCode} · ${lineRule.sectionCode} @ ${liRate}%`,
    };
  });

  const explanationSummary = [
    `${governingActLabel} applies based on ${eventDateBasis.toLowerCase()} (${eventDateUsed || 'provisional'}).`,
    `Classified under ${rule.sectionCode} (${rule.natureLabel}).`,
    thresholdCheckReason,
    higherRateAppliedReason || '',
    dtaaNote || '',
    lowerNilCertApplied ? `Lower/Nil Certificate #${ldcNo} applied @ ${effectiveRatePct}%.` : '',
    `Total TDS Deductible: ₹${totalTdsDeductible.toLocaleString('en-IN')} | Net Payable: ₹${netPayableAfterTds.toLocaleString('en-IN')}.`,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    applicableAct,
    governingActLabel,
    eventDateUsed,
    eventDateBasis,
    applicabilityOutcome,
    sectionCode: rule.sectionCode,
    sectionEquivalent1961: rule.act === 'ACT_1961' ? rule.sectionCode : rule.correspondingSection,
    sectionEquivalent2025: rule.act === 'ACT_2025' ? rule.sectionCode : rule.correspondingSection,
    tableReference2025: rule.tableAndSerial2025 || rule.sectionCode,
    returnForm: rule.returnForm,
    natureOfPaymentLabel: rule.natureLabel,
    ruleId: rule.id,
    ruleVersion: rule.version,
    legalCitation: rule.legalSource,
    grossInvoiceTotal: grossInvoiceTotalInr,
    gstExcludedAmount: rawGstTotal,
    reimbursementExcludedAmount: reimbExcluded,
    creditNoteAdjustment,
    netTaxableBaseForTds,
    singleTransactionThreshold: rule.singleThreshold,
    annualAggregateThreshold: rule.annualThreshold,
    priorAggregateInFy,
    cumulativeAmountInFy,
    thresholdCrossed,
    thresholdCheckReason,
    standardRatePct,
    effectiveRatePct,
    surchargePct,
    cessPct,
    totalEffectiveRatePct,
    higherRateAppliedReason,
    lowerNilCertApplied,
    dtaaApplied,
    dtaaNote,
    tdsBaseAmount,
    surchargeAmount,
    cessAmount,
    totalTdsDeductible,
    roundingNote: 'Rounded to nearest rupee u/s 288B (1961) / Sec 397 (2025)',
    netPayableAfterTds,
    depositDueDate,
    returnQuarter: quarter,
    returnDueDate,
    fy,
    taxYear,
    calculationSteps,
    lineItemBreakdown,
    explanationSummary,
    notApplicableOrReviewReason,
  };
}

export function buildTdsInvoiceWorkingPaper(params: {
  docId: string;
  originalFileName: string;
  clientCode: string;
  clientName: string;
  deductorTan?: string;
  effectiveExtraction: TdsInvoiceAiExtraction;
  statutoryResult: TdsInvoiceStatutoryResult;
  status: TdsInvoiceWorkflowStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
}): TdsInvoiceWorkingPaper {
  const { effectiveExtraction: ext, statutoryResult: st } = params;
  return {
    generatedAt: new Date().toISOString(),
    workingPaperRef: `WP-${params.docId}`,
    partA_ClientAndInvoiceIdentity: {
      'Working Paper Ref': `WP-${params.docId}`,
      'Client / Deductor': `${params.clientCode} — ${params.clientName || ext.deductorName}`,
      'Deductor TAN / PAN': `${params.deductorTan || ext.deductorTan || '—'} / ${ext.deductorPan || '—'}`,
      'Source Document': params.originalFileName,
      'Document Type & No.': `${ext.documentType} #${ext.invoiceNumber || 'Not Detected'}`,
      'Invoice Date': ext.invoiceDate || '—',
      'Accounting Credit Date': ext.accountingCreditDate || 'Not Recorded',
      'Payment Date': ext.paymentDate || 'Not Recorded',
      'Trigger Date & Period': `${st.eventDateUsed || 'Provisional'} (${st.fy} · ${st.returnQuarter})`,
    },
    partB_PayeeProfileAndComplianceStatus: {
      'Vendor / Payee Name': ext.payeeName || 'Not Detected',
      'Vendor PAN & Validity': ext.payeePan ? `${ext.payeePan} (${ext.payeePanFormatValid ? 'Valid Format' : 'Invalid Format'})` : 'PAN Not Available (Penal 20%/5%)',
      'Entity Category': ext.payeeCategory,
      'Residential Status': ext.payeeResidentialStatus,
      'Vendor GSTIN': ext.payeeGstin || 'Unregistered / Not Shown',
      'MSME Udyam': ext.msmeRegNo || 'Not Mentioned',
      'LDC / Nil Cert (197/395)': ext.lowerDeductionCertNo ? `${ext.lowerDeductionCertNo} @ ${ext.lowerDeductionCertRate || 0}%` : 'None',
      'DTAA Docs (TRC / 10F)': ext.payeeResidentialStatus === 'Non-Resident' ? `${ext.trcAvailable ? 'TRC Yes' : 'TRC Missing'} / ${ext.form10FAvailable ? '10F Yes' : '10F Missing'}` : 'N/A (Resident)',
    },
    partC_ExtractedInvoiceBreakup: {
      'Currency & FX Rate': `${ext.currency || 'INR'} @ ${ext.exchangeRate || 1}`,
      'Gross Taxable Value (INR)': st.netTaxableBaseForTds + st.reimbursementExcludedAmount,
      'Total GST Excluded (INR)': st.gstExcludedAmount,
      'Pure Reimbursement Excluded (INR)': st.reimbursementExcludedAmount,
      'Discount (INR)': ext.discountAmount || 0,
      'Advance / Prior Payments (INR)': (ext.advanceAdjusted || 0) + (ext.previousPaymentsSameInvoice || 0),
      'Gross Invoice Total (INR)': st.grossInvoiceTotal,
    },
    partD_TransactionClassificationReasoning: {
      selectedNature: `${ext.semanticNatureKey} — ${st.natureOfPaymentLabel}`,
      selectedActAndSection: `${st.governingActLabel} · ${st.sectionCode} (1961: ${st.sectionEquivalent1961} ↔ 2025: ${st.sectionEquivalent2025})`,
      aiReasoning: ext.semanticSummary || ext.narration || 'Classified from extracted commercial line items and contract terms.',
      rejectedAlternatives: ext.rejectedAlternatives || [],
    },
    partE_ThresholdAndPriorAggregateCheck: {
      'Single Transaction Limit (INR)': st.singleTransactionThreshold,
      'Annual Aggregate Limit (INR)': st.annualAggregateThreshold,
      'Prior FY Aggregate Same Payee (INR)': st.priorAggregateInFy,
      'Cumulative FY Total (INR)': st.cumulativeAmountInFy,
      'Threshold Crossed?': st.thresholdCrossed ? 'YES' : 'NO',
      'Threshold Assessment Note': st.thresholdCheckReason,
    },
    partF_TdsCalculationBreakdown: st.calculationSteps,
    partG_ComplianceScheduleAndRegisterImpact: {
      'Applicability Outcome': st.applicabilityOutcome,
      'TDS Return Form & Quarter': `${st.returnForm} · ${st.returnQuarter} (${st.fy} / AY ${ayOf(st.fy)})`,
      'Challan Deposit Due Date': st.depositDueDate || 'N/A',
      'Quarterly Return Due Date': st.returnDueDate || 'N/A',
      'Total TDS Deductible (INR)': `₹${st.totalTdsDeductible.toLocaleString('en-IN')}`,
      'Net Balance Payable (INR)': `₹${st.netPayableAfterTds.toLocaleString('en-IN')}`,
    },
    partH_ReviewerSignOffAuditNotes: {
      status: params.status,
      aiConfidenceScore: ext.confidenceScore,
      reviewerName: params.reviewedBy,
      reviewedAt: params.reviewedAt,
      reviewNotes: params.reviewNotes,
      disclaimer:
        'AI assists with extraction and semantic interpretation only; statutory rates and thresholds are deterministically computed from version-controlled master rules. Mandatory CA review & approval required before quarterly return posting.',
    },
  };
}

/**
 * Converts a VERIFIED / APPROVED TdsInvoiceRecord into a standard DeducteeRow
 * compatible with the existing TDS Suite quarterly return FilingRecord register.
 * Never allows unverified/unapproved invoices to be exported!
 */
export function buildVerifiedDeducteeRowFromInvoice(inv: TdsInvoiceRecord): DeducteeRow {
  const ext = inv.effectiveExtraction;
  const st = inv.statutoryResult;
  const isInd = ext.payeeCategory === 'Individual';
  const deducteeType: DeducteeRow['deducteeType'] =
    isInd
      ? 'Individual'
      : ext.payeeCategory === 'Company'
      ? 'Company'
      : ext.payeeCategory === 'HUF'
      ? 'HUF'
      : ext.payeeCategory === 'LLP'
      ? 'LLP'
      : ext.payeeCategory === 'Partnership'
      ? 'Firm'
      : ext.payeeCategory === 'Government'
      ? 'Government'
      : 'Other';

  return {
    id: `invded-${inv.id}`,
    pan: ext.payeePan || 'PANNOTAVBL',
    name: ext.payeeName || inv.originalFileName,
    deducteeType,
    residentialStatus: ext.payeeResidentialStatus === 'Non-Resident' ? 'Non-Resident' : 'Resident',
    panStatus: ext.payeePanFormatValid ? 'Valid PAN' : 'PAN Not Available',
    section: st.sectionCode,
    natureOfPayment: st.natureOfPaymentLabel,
    creditDate: ext.accountingCreditDate || ext.invoiceDate,
    paymentDate: ext.paymentDate || ext.accountingCreditDate || ext.invoiceDate,
    amountPaid: String(Math.round(st.netTaxableBaseForTds)),
    rate: String(st.totalEffectiveRatePct),
    surchargeApplicable: st.surchargeAmount > 0 ? 'Applicable Rate' : 'Not Applicable',
    cessApplicable: st.cessAmount > 0 ? 'Applicable Rate' : 'Not Applicable',
    lowerDeductionCert: st.lowerNilCertApplied ? 'Yes' : 'No',
    certNo: ext.lowerDeductionCertNo || '',
    deductionType: st.higherRateAppliedReason
      ? 'Higher Rate'
      : st.lowerNilCertApplied && st.effectiveRatePct === 0
      ? 'Nil Rate'
      : st.lowerNilCertApplied
      ? 'Lower Rate'
      : 'Normal Rate',
    deductionTiming: ext.accountingCreditDate && ext.paymentDate ? 'Earlier of the Two' : ext.accountingCreditDate ? 'At Credit' : 'At Payment',
    tdsDeducted: String(st.totalTdsDeductible),
    deductionDate: st.eventDateUsed || ext.invoiceDate,
    remarks: `From Verified Invoice ${inv.docId} (#${ext.invoiceNumber || 'N/A'}) · ${st.governingActLabel}`,
  };
}
