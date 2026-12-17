import ExcelJS from 'exceljs';
import type { FirmAssetBlockInput, FirmMsmeVendorInput } from './statutoryCalculators';

export type FirmChecklistSheetId =
  | 'sheet1_partnership'
  | 'sheet2_books'
  | 'sheet3_3cd'
  | 'sheet4_pnl'
  | 'sheet5_remuneration'
  | 'sheet6_tds'
  | 'sheet7_gst'
  | 'sheet8_disallowances'
  | 'sheet9_capital_bs'
  | 'sheet10_adv_tax';

export type FirmPdfStatus = '☑ Complied' | '✘ Non-Complied' | 'N/A' | 'P Partially Complied' | '';

export interface FirmAuditChecklistRow {
  id: string;
  sheetId: FirmChecklistSheetId;
  sheetNo: number;
  sheetTitle: string;
  clauseRef: string;
  particulars: string;
  statutoryRef: string;
  status: FirmPdfStatus;
  remarks: string;
}

export interface FirmPartnerRowInput {
  id: string;
  partnerName: string;
  workingPartner: 'Yes' | 'No';
  eligibleCapitalBase: number;
  actualInterestPaid: number;
  actualRemunerationPaid: number;
}

export interface FirmAdditionalDepRowInput {
  id: string;
  assetDescription: string;
  eligible32iia: 'Yes' | 'No';
  actualCostAdded: number;
  putToUseLt180Days: 'Yes' | 'No';
}

export interface FirmMsmeSheetRowInput extends FirmMsmeVendorInput {
  agreedCreditDays?: number;
}

export interface FirmDisclosureRow {
  id: string;
  section: string;
  particular: string;
  status: 'Yes' | 'No' | 'N/A' | '';
  amountOrDetail: string;
}

export interface FirmFormulaRegisterEntry {
  sheet: string;
  cellRef: string;
  description: string;
  formula: string;
  methodNote: string;
}

export const FIRM_AUDIT_WORKSHEET_INDEX = [
  { no: 1, id: '1. Partnership Compliance', title: '1. Partnership Compliance', itemCount: 12, scope: 'Partnership Act 1932, Deed Clauses, Sec 40(b) Authorization, Sec 184' },
  { no: 2, id: '2. Books of Account', title: '2. Books of Account', itemCount: 10, scope: 'Sec 44AA, Cash Book, Ledger, Method of Accounting Sec 145, Stock 145A & ICDS' },
  { no: 3, id: '3. Form 3CD Clauses', title: '3. Form 3CD Clauses', itemCount: 44, scope: 'Clauses 1–44 Master Audit Sign-Off (PDF prints 44 clause rows; Index mentions 48)' },
  { no: 4, id: '4. Income Heads P&L', title: '4. Income Heads P&L', itemCount: 14, scope: 'P&L Revenue vs GST, AIS/26AS Other Income, HP/CG/OS & Ratio Analysis' },
  { no: 5, id: '5. Remuneration & Interest', title: '5. Remuneration & Interest', itemCount: 10, scope: 'Sec 40(b) Working Partner Slabs, 12% Interest Cap & Sec 194T 10% TDS' },
  { no: 6, id: '6. TDS Compliance', title: '6. TDS Compliance', itemCount: 18, scope: 'TAN, 24Q/26Q/27Q, 40(a)(ia) 30%, 194T, 206AA, 234E & LDC 197' },
  { no: 7, id: '7. GST Cross-Verification', title: '7. GST Cross-Verification', itemCount: 10, scope: 'GSTR-1/3B vs Books, 2B ITC, Rule 37, RCM, GSTR-9/9C & 3CD Clause 44' },
  { no: 8, id: '8. Disallowances', title: '8. Disallowances', itemCount: 16, scope: 'Sec 37, 40A(3) > ₹10k, 40A(2) RPT, 43B, 36(1)(va), 43B(h) MSME, 14A' },
  { no: 9, id: '9. Capital & Balance Sheet', title: '9. Capital & Balance Sheet', itemCount: 10, scope: 'Partner Capital/Current A/c, Drawings, Sec 269SS/269T > ₹20k & Fixed Assets' },
  { no: 10, id: '10. Advance Tax', title: '10. Advance Tax', itemCount: 8, scope: 'Sec 208 >= ₹10k, Q1–Q4 15/45/75/100%, 234B/234C & AMT 115JC' },
  { no: 11, id: '11. Remuneration Calc', title: '11. Remuneration Calc', itemCount: 5, scope: 'Book Profit Expl. 3, FA 2024 ₹6L/90%/60%/₹3L Floor, 5-Partner Table & 12% Interest' },
  { no: 12, id: '12. Depreciation Calc', title: '12. Depreciation Calc', itemCount: 12, scope: '9 Asset Blocks Sec 32 + <180d Oct 3 Half-Rate + 3-Row 20% Addl Dep 32(1)(iia)' },
  { no: 13, id: '13. MSME Sec43B(h)', title: '13. MSME Sec43B(h)', itemCount: 10, scope: '10-Vendor 15/45-Day Statutory Due Date & Year-End Disallowance Calculator' },
  { no: 14, id: '14. Disclosures', title: '14. Disclosures', itemCount: 20, scope: 'Sec A–E Audit Disclosures + Sec F Firm Tax Summary (30%, 12% SC >1Cr, 4% Cess)' },
  { no: 15, id: '15. Tax Audit Applicability', title: '15. Tax Audit Applicability', itemCount: 12, scope: '44AB(a) ₹1Cr / ₹10Cr (<=5% Cash), 44AB(b) 50L, 44AD 8%/6% & Effective Rate' },
] as const;

function row(
  id: string,
  sheetId: FirmChecklistSheetId,
  sheetNo: number,
  sheetTitle: string,
  clauseRef: string,
  particulars: string,
  statutoryRef: string
): FirmAuditChecklistRow {
  return { id, sheetId, sheetNo, sheetTitle, clauseRef, particulars, statutoryRef, status: '', remarks: '' };
}

export function createDefaultFirmChecklistRows(): FirmAuditChecklistRow[] {
  return [
    // Sheet 1: Partnership Compliance (12 items)
    row('s1_1', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.1', 'Inspect duly stamped and executed Partnership Deed & all supplementary deeds', 'Indian Partnership Act, 1932 / Sec 184'),
    row('s1_2', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.2', 'Verify Registrar of Firms (ROF) registration certificate & Form G/E amendments', 'Sec 58–69 Partnership Act'),
    row('s1_3', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.3', 'Confirm individual profit-sharing ratios & loss-sharing ratios match deed clauses', 'Sec 184(2)'),
    row('s1_4', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.4', 'Check specific authorization of Working Partners in Partnership Deed', 'Sec 40(b)(i)'),
    row('s1_5', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.5', 'Verify remuneration mode/formula/cap specified in Partnership Deed (non-retrospective)', 'Sec 40(b)(ii) & CBDT Circular 739'),
    row('s1_6', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.6', 'Verify interest on partner capital/current A/c authorized by deed & <= 12% p.a. simple interest', 'Sec 40(b)(iv)'),
    row('s1_7', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.7', 'Check change in constitution / admission / retirement / death of partner during PY', 'Sec 184(4) & Sec 187'),
    row('s1_8', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.8', 'Verify Capital Gains implication u/s 45(4) & 9B on reconstitution / asset distribution', 'Sec 45(4) & Sec 9B'),
    row('s1_9', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.9', 'Verify Sec 194T 10% TDS compliance on partner salary/remuneration/commission/interest > ₹20,000', 'Sec 194T (FA 2024)'),
    row('s1_10', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.10', 'Confirm certified copy of Partnership Deed filed with ITR-5 on change in constitution', 'Sec 184(2)/(4)'),
    row('s1_11', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.11', 'Verify minor admitted only to benefits of partnership (if any) & capital lock-in', 'Sec 30 Partnership Act'),
    row('s1_12', 'sheet1_partnership', 1, '1. Partnership Compliance', '1.12', 'Verify bank mandate, authorized signatories & partner KYC / PAN linkage', 'RBI / KYC & Sec 139A'),

    // Sheet 2: Books of Account (10 items)
    row('s2_1', 'sheet2_books', 2, '2. Books of Account', '2.1', 'Verify Cash Book, Journal, General Ledger & Subsidiary Ledgers maintained u/s 44AA', 'Sec 44AA / Rule 6F'),
    row('s2_2', 'sheet2_books', 2, '2. Books of Account', '2.2', 'Verify books maintained at principal place of business & branch books consolidated', '3CD Cl. 11(a)-(b)'),
    row('s2_3', 'sheet2_books', 2, '2. Books of Account', '2.3', 'Check consistency of Method of Accounting (Mercantile vs Cash) with prior year', 'Sec 145(1) / 3CD Cl. 13(a)-(b)'),
    row('s2_4', 'sheet2_books', 2, '2. Books of Account', '2.4', 'Check impact of any change in accounting method or deviation from ICDS I–X on P&L', 'Sec 145(2) / 3CD Cl. 13(d)-(f)'),
    row('s2_5', 'sheet2_books', 2, '2. Books of Account', '2.5', 'Verify inventory valuation method (Cost vs NRV) and Sec 145A inclusive tax adjustment', 'Sec 145A / ICDS-II / 3CD Cl. 14'),
    row('s2_6', 'sheet2_books', 2, '2. Books of Account', '2.6', 'Verify Opening Balances carried forward match audited Balance Sheet of preceding PY', 'Trial Balance Continuity'),
    row('s2_7', 'sheet2_books', 2, '2. Books of Account', '2.7', 'Review Trial Balance completeness & ensure zero unexplained suspense/difference balances', 'ICAI SA 500'),
    row('s2_8', 'sheet2_books', 2, '2. Books of Account', '2.8', 'Inspect Audit Trail / Edit Log continuity across accounting software during FY', 'Audit Evidence / SA 315'),
    row('s2_9', 'sheet2_books', 2, '2. Books of Account', '2.9', 'Verify quantitative stock records of raw material, WIP & finished goods (where applicable)', '3CD Cl. 35(a)-(b)'),
    row('s2_10', 'sheet2_books', 2, '2. Books of Account', '2.10', 'Obtain signed Financial Statements (Balance Sheet, P&L, Schedules) from Partners prior to 3CB/3CD', 'Sec 44AB / SA 580'),

    // Sheet 3: Form 3CD Clauses (44 rows matching PDF pages 4-7)
    row('s3_1', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 1–3', 'Name, Address, PAN / Aadhaar of Partnership Firm', 'Form 3CD Part A Cl. 1–3'),
    row('s3_2', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 4', 'Indirect Tax Registration Numbers (GSTIN, Excise, Customs, etc.)', 'Form 3CD Cl. 4'),
    row('s3_3', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 5–7', 'Status (Firm), Previous Year, Assessment Year & Form 3CB selection', 'Form 3CD Cl. 5–7'),
    row('s3_4', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 8', 'Relevant clause of Sec 44AB under which Tax Audit is conducted', 'Form 3CD Cl. 8'),
    row('s3_5', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 8a', 'Whether assessee opted for special tax regime (N/A for Partnership Firms)', 'Form 3CD Cl. 8a'),
    row('s3_6', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 9(a)-(b)', 'Names of Partners, Profit-Sharing Ratios & any change in partners/ratios', 'Form 3CD Cl. 9'),
    row('s3_7', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 10(a)-(b)', 'Nature of business/profession & NIC sector codes and changes therein', 'Form 3CD Cl. 10'),
    row('s3_8', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 11(a)-(c)', 'Prescribed books u/s 44AA, books maintained & list of books examined', 'Form 3CD Cl. 11'),
    row('s3_9', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 12', 'Whether P&L includes presumptive profits u/s 44AD / 44ADA / 44AE', 'Form 3CD Cl. 12'),
    row('s3_10', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 13(a)-(f)', 'Method of accounting, changes, ICDS I–X adjustments & disclosures', 'Form 3CD Cl. 13'),
    row('s3_11', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 14(a)-(b)', 'Method of valuation of closing stock & Sec 145A deviation impact on profit', 'Form 3CD Cl. 14'),
    row('s3_12', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 15', 'Amounts of capital asset converted into stock-in-trade u/s 45(2)', 'Form 3CD Cl. 15'),
    row('s3_13', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 16(a)-(d)', 'Items not credited to P&L (Sec 28, proforma credits, escalation, capital receipts)', 'Form 3CD Cl. 16'),
    row('s3_14', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 17', 'Transfer of land/building below stamp duty value u/s 43CA / 50C', 'Form 3CD Cl. 17'),
    row('s3_15', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 18', 'Particulars of Depreciation allowable u/s 32 (Block-wise WDV, <180d, 32(1)(iia))', 'Form 3CD Cl. 18'),
    row('s3_16', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 19', 'Deductions admissible u/s 32AC / 32AD / 33AB / 35 / 35D / 35DD etc.', 'Form 3CD Cl. 19'),
    row('s3_17', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 20(a)-(b)', 'Employee bonus/commission 36(1)(ii) & Employee PF/ESI contributions u/s 36(1)(va)', 'Form 3CD Cl. 20'),
    row('s3_18', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 21(a)', 'Capital, personal, advertisement, club, penalty/offence, CSR expenses debited to P&L', 'Form 3CD Cl. 21(a)'),
    row('s3_19', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 21(b)', 'Amounts inadmissible u/s 40(a): 40(a)(i) 100% NR, 40(a)(ia) 30% Res, 40(a)(ib)/(ic)/(iii)', 'Form 3CD Cl. 21(b)'),
    row('s3_20', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 21(c)', 'Interest, salary, bonus, commission disallowed u/s 40(b) (Partnership Firm core check)', 'Form 3CD Cl. 21(c)'),
    row('s3_21', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 21(d)', 'Disallowance u/s 40A(3) / 40A(3A) cash payments > ₹10,000 (₹35,000 transporter)', 'Form 3CD Cl. 21(d)'),
    row('s3_22', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 21(e)-(i)', 'Gratuity 40A(7), 40A(9), contingent liabilities, Sec 14A & Sec 94B interest cap', 'Form 3CD Cl. 21(e)-(i)'),
    row('s3_23', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 22', 'Interest inadmissible u/s 23 MSMED Act & Sec 43B(h) Micro/Small overdue amounts', 'Form 3CD Cl. 22 (note PDF cites 23(1)-(3))'),
    row('s3_24', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 23', 'Payments to specified persons u/s 40A(2)(b) (Partners, Relatives, Associate Firms)', 'Form 3CD Cl. 23'),
    row('s3_25', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 24', 'Amounts deemed to be profits u/s 32AC / 33AB / 33ABA / 33AC', 'Form 3CD Cl. 24'),
    row('s3_26', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 25', 'Any amount of profit chargeable to tax u/s 41 (remission/cessation of trading liability)', 'Form 3CD Cl. 25'),
    row('s3_27', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 26', 'Sums referred to in Sec 43B(a)-(h) paid vs unpaid before due date of Sec 139(1)', 'Form 3CD Cl. 26'),
    row('s3_28', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 27(a)-(b)', 'Central Value Added Tax / GST ITC availed/utilised & prior period income/expenditure', 'Form 3CD Cl. 27'),
    row('s3_29', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 28–29B', 'Receipt of shares 56(2)(viia) / issue consideration 56(2)(viib) / 56(2)(ix)/(x)', 'Form 3CD Cl. 28–29B'),
    row('s3_30', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 30–30C', 'Hundi borrowing/repayment 69D, Secondary TP 92CE, 94B limitation, GAAR 96', 'Form 3CD Cl. 30–30C'),
    row('s3_31', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 31(a)-(e)', 'Loans/deposits/advances accepted or repaid > ₹20,000 u/s 269SS / 269ST / 269T', 'Form 3CD Cl. 31'),
    row('s3_32', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 32(a)-(e)', 'Brought forward loss / unabsorbed depreciation, 79 shareholding change & speculation', 'Form 3CD Cl. 32'),
    row('s3_33', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 33', 'Chapter VI-A & Sec 10A/10AA deductions claimed (80G, 80JJAA, 80IBA, etc.)', 'Form 3CD Cl. 33'),
    row('s3_34', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 34(a)-(c)', 'TDS/TCS deduction & deposit verification, quarterly statement dates & 201(1A)/206C(7) interest', 'Form 3CD Cl. 34'),
    row('s3_35', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 35(a)-(b)', 'Quantitative details of principal items traded / manufactured & yield/shortage', 'Form 3CD Cl. 35'),
    row('s3_36', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 36A', 'Deemed dividend u/s 2(22)(e) received (where applicable)', 'Form 3CD Cl. 36A'),
    row('s3_37', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 36B', 'Buyback consideration received u/s 2(22)(f) (Finance Act 2024)', 'Form 3CD Cl. 36B'),
    row('s3_38', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 37–39', 'Cost audit (Sec 148), Excise audit (72A) & Service/Goods Valuation audit', 'Form 3CD Cl. 37–39'),
    row('s3_39', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 40', 'Accounting ratios: Total Turnover, GP/Turnover, NP/Turnover, Stock-in-trade/Turnover, Material Consumed', 'Form 3CD Cl. 40'),
    row('s3_40', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 41', 'Details of demand raised or refund issued under tax laws other than Income Tax (GST, Customs, etc.)', 'Form 3CD Cl. 41'),
    row('s3_41', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 42', 'Furnishing of Statement of Financial Transaction (Form 61 / 61A / 61B)', 'Form 3CD Cl. 42'),
    row('s3_42', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 43', 'Country-by-Country Report (Form 3CEAD) u/s 286(2)', 'Form 3CD Cl. 43'),
    row('s3_43', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 44', 'Break-up of total expenditure into GST-registered (Composition / Other) & Unregistered entities', 'Form 3CD Cl. 44'),
    row('s3_44', 'sheet3_3cd', 3, '3. Form 3CD Clauses', 'Cl. 22 (MSME Ref)', 'PDF Reference Note: Sheet 3 row 34 repeats MSME Sec 43B(h) overdue check alongside Cl. 22/26', 'Sec 43B(h) / MSMED Act'),

    // Sheet 4: Income Heads P&L (14 items)
    row('s4_1', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.1', 'Reconcile Gross Sales / Turnover per P&L with GSTR-1, GSTR-3B & e-Invoice portal', 'Sec 28 / GSTR-9 Table 5'),
    row('s4_2', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.2', 'Verify cut-off of March sales/purchases, credit notes & goods in transit', 'SA 500 / AS-9'),
    row('s4_3', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.3', 'Reconcile Interest Income, Dividend, Commission & Rent in P&L with AIS / Form 26AS', 'AIS / 26AS Recon'),
    row('s4_4', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.4', 'Segregate income taxable under House Property (let-out commercial/residential assets)', 'Sec 22–24 / ITR-5 Sch HP'),
    row('s4_5', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.5', 'Segregate Capital Gains (Sale of fixed assets u/s 50, land/bldg u/s 50C, shares/MF)', 'Sec 45–55 / ITR-5 Sch CG'),
    row('s4_6', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.6', 'Segregate Income from Other Sources (FD interest, IT refund interest, dividend)', 'Sec 56 / ITR-5 Sch OS'),
    row('s4_7', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.7', 'Identify Exempt Income u/s 10 (agricultural, share of profit from other firm) & Sec 14A link', 'Sec 10 & Sec 14A'),
    row('s4_8', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.8', 'Verify Duty Drawback, RoDTEP, Export Incentives & GST refunds credited to P&L', 'Sec 28(iiia)-(iiie) / ICDS VII'),
    row('s4_9', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.9', 'Verify Foreign Exchange gain/loss restatement on monetary items at 31-Mar TTBR', 'ICDS VI / AS-11'),
    row('s4_10', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.10', 'Verify Scrap sales, Insurance claims & Liability write-backs u/s 41(1)', 'Sec 41(1)'),
    row('s4_11', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.11', 'Verify Closing Stock physically & ensure exclusive-of-ITC / Sec 145A compliance', 'Sec 145A / ICDS II'),
    row('s4_12', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.12', 'Verify Bad Debts written off actually squared off against debtor accounts', 'Sec 36(1)(vii)'),
    row('s4_13', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.13', 'Compare GP Margin, NP Margin & Expense Ratios YoY and document variance', '3CD Cl. 40 / SA 520'),
    row('s4_14', 'sheet4_pnl', 4, '4. Income Heads P&L', '4.14', 'Ensure Profit before tax (PBT) reconciles exactly between Schedule BP & Audited P&L', 'ITR-5 Sch BP A1'),

    // Sheet 5: Remuneration & Interest (10 items)
    row('s5_1', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.1', 'Confirm Working Partner status (active engagement in business conduct)', 'Sec 40(b) Expl. 4'),
    row('s5_2', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.2', 'Verify remuneration & interest authorization exists prospectively in Partnership Deed', 'Sec 40(b)(i)-(ii)'),
    row('s5_3', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.3', 'Compute Book Profit strictly per Explanation 3 to Sec 40(b) (add back remun, less HP/CG/OS & B/F dep)', 'Sec 40(b) Expl. 3'),
    row('s5_4', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.4', 'Check Finance Act 2024 Slab I: First ₹6,00,000 (or loss) -> Higher of ₹3,00,000 or 90% of Book Profit', 'Sec 40(b)(v) (AY 2025-26+)'),
    row('s5_5', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.5', 'Check Finance Act 2024 Slab II: 60% on Book Profit exceeding ₹6,00,000', 'Sec 40(b)(v)'),
    row('s5_6', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.6', 'Verify partner interest does not exceed 12% p.a. simple interest on daily/weighted capital', 'Sec 40(b)(iv)'),
    row('s5_7', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.7', 'Check disallowance where partner capital is negative/overdrawn yet interest is paid', 'Sec 40(b)(iv)'),
    row('s5_8', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.8', 'Verify Sec 194T 10% TDS deducted on Partner Salary/Remuneration/Commission/Bonus/Interest > ₹20,000 p.a.', 'Sec 194T (w.e.f. 01-Apr-2025)'),
    row('s5_9', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.9', 'Cross-verify partner ITR-3 income reporting matches allowable 40(b) sum under Sec 28(v)', 'Sec 28(v)'),
    row('s5_10', 'sheet5_remuneration', 5, '5. Remuneration & Interest', '5.10', 'Disclose excess disallowed remuneration & interest under Form 3CD Clause 21(c)', 'Form 3CD Cl. 21(c)'),

    // Sheet 6: TDS Compliance (18 items)
    row('s6_1', 'sheet6_tds', 6, '6. TDS Compliance', '6.1', 'Verify Active TAN & TRACES registration of the Partnership Firm', 'Sec 203A'),
    row('s6_2', 'sheet6_tds', 6, '6. TDS Compliance', '6.2', 'Verify Sec 192 Salary TDS on staff, Form 16 issuance & regime declarations', 'Sec 192 / Form 24Q'),
    row('s6_3', 'sheet6_tds', 6, '6. TDS Compliance', '6.3', 'Verify Sec 194C Contractor TDS (1% Ind/HUF, 2% Others; ₹30k single / ₹1L aggregate)', 'Sec 194C'),
    row('s6_4', 'sheet6_tds', 6, '6. TDS Compliance', '6.4', 'Verify Sec 194H Commission/Brokerage (2% w.e.f. Oct 2024; ₹20,000 threshold from FY 25-26)', 'Sec 194H'),
    row('s6_5', 'sheet6_tds', 6, '6. TDS Compliance', '6.5', 'Verify Sec 194I Rent TDS (2% Plant/Machinery, 10% Land/Bldg; ₹50k/month w.e.f. FY 25-26)', 'Sec 194I'),
    row('s6_6', 'sheet6_tds', 6, '6. TDS Compliance', '6.6', 'Verify Sec 194J Professional/Technical Fees (2% Tech/Call Ctr, 10% Prof/Royalty; ₹50k FY 25-26)', 'Sec 194J'),
    row('s6_7', 'sheet6_tds', 6, '6. TDS Compliance', '6.7', 'Verify Sec 194A Interest other than securities (10%; non-bank ₹10,000 threshold)', 'Sec 194A'),
    row('s6_8', 'sheet6_tds', 6, '6. TDS Compliance', '6.8', 'Verify Sec 194Q Purchase of Goods > ₹50 Lakh (0.1% on excess if Turnover > ₹10 Cr in prior PY)', 'Sec 194Q'),
    row('s6_9', 'sheet6_tds', 6, '6. TDS Compliance', '6.9', 'Verify Sec 194T Partner Remuneration/Interest TDS @ 10% > ₹20,000 aggregate', 'Sec 194T'),
    row('s6_10', 'sheet6_tds', 6, '6. TDS Compliance', '6.10', 'Verify Sec 195 Foreign Remittances (Form 15CA / 15CB CA Certificate & TRC/10F)', 'Sec 195 / Rule 37BB'),
    row('s6_11', 'sheet6_tds', 6, '6. TDS Compliance', '6.11', 'Check higher 20% TDS u/s 206AA for invalid / missing deductee PANs (5% for 194Q)', 'Sec 206AA'),
    row('s6_12', 'sheet6_tds', 6, '6. TDS Compliance', '6.12', 'Verify Lower/Nil Deduction Certificates u/s 197 validity dates & utilization caps', 'Sec 197 / TRACES LDC'),
    row('s6_13', 'sheet6_tds', 6, '6. TDS Compliance', '6.13', 'Verify monthly Challan 281 deposits before 7th of next month (30th April for March)', 'Rule 30'),
    row('s6_14', 'sheet6_tds', 6, '6. TDS Compliance', '6.14', 'Verify Q1–Q4 TDS returns (24Q/26Q/27Q) filed within due dates (31 Jul/31 Oct/31 Jan/31 May)', 'Rule 31A'),
    row('s6_15', 'sheet6_tds', 6, '6. TDS Compliance', '6.15', 'Reconcile total expense ledgers in P&L with TDS return gross amounts (3CD Cl. 34)', '3CD Cl. 34(a)'),
    row('s6_16', 'sheet6_tds', 6, '6. TDS Compliance', '6.16', 'Compute 30% disallowance u/s 40(a)(ia) on default in TDS deduction or late deposit beyond 139(1)', 'Sec 40(a)(ia) / Cl. 21(b)'),
    row('s6_17', 'sheet6_tds', 6, '6. TDS Compliance', '6.17', 'Verify Sec 201(1A) interest (1%/1.5% p.m.) & Sec 234E late fee ₹200/day', 'Sec 201(1A) / 234E'),
    row('s6_18', 'sheet6_tds', 6, '6. TDS Compliance', '6.18', 'Check Form 26A CA Certificate if seeking relief from 40(a)(ia) disallowance on payee return filing', 'First Proviso Sec 201(1)'),

    // Sheet 7: GST Cross-Verification (10 items)
    row('s7_1', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.1', 'Reconcile Monthly/Quarterly GSTR-1 Outward Supplies with Sales Register & Credit Notes', 'CGST Act Sec 37 / P&L'),
    row('s7_2', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.2', 'Reconcile GSTR-3B Taxable Value & Output Tax with Books & GSTR-1', 'GSTR-1 vs 3B vs Books'),
    row('s7_3', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.3', 'Reconcile Input Tax Credit claimed in GSTR-3B strictly with GSTR-2B (Rule 36(4) / Sec 16(2)(aa))', 'Sec 16(2)(aa)'),
    row('s7_4', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.4', 'Verify blocked ITC u/s 17(5) (motor vehicles, food, club, works contract, personal) expensed properly', 'Sec 17(5) CGST Act'),
    row('s7_5', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.5', 'Verify Rule 37 180-day creditor unpaid ITC reversal & Rule 42/43 exempt supply reversal', 'CGST Rules 37 / 42 / 43'),
    row('s7_6', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.6', 'Verify Reverse Charge Mechanism (RCM) paid on GTA, Legal Services, Security, Import of Services', 'Sec 9(3)/(4) CGST Act'),
    row('s7_7', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.7', 'Verify Electronic Cash/Credit Ledger closing balances match Balance Sheet GST Ledgers as on 31-Mar', '3CD Cl. 27 / Sch III'),
    row('s7_8', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.8', 'Check e-Invoice IRN generation (if AATO > ₹5 Cr) & e-Way Bill movement reconciliation', 'Rule 48(4) / Rule 138'),
    row('s7_9', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.9', 'Prepare GST Annual Return GSTR-9 & Reconciliation Statement GSTR-9C (> ₹5 Cr)', 'Sec 44 CGST Act'),
    row('s7_10', 'sheet7_gst', 7, '7. GST Cross-Verification', '7.10', 'Prepare 3CD Clause 44 expenditure breakup: Total Exp vs Regd (Comp/Other) vs Unregistered', 'Form 3CD Cl. 44'),

    // Sheet 8: Disallowances (16 items)
    row('s8_1', 'sheet8_disallowances', 8, '8. Disallowances', '8.1', 'Screen P&L for Capital Expenditure wrongly debited as Repairs/Revenue', 'Sec 37(1) / Cl. 21(a)'),
    row('s8_2', 'sheet8_disallowances', 8, '8. Disallowances', '8.2', 'Screen P&L for Personal Expenses of partners (travel, club, vehicle, domestic staff)', 'Sec 37(1) / Cl. 21(a)'),
    row('s8_3', 'sheet8_disallowances', 8, '8. Disallowances', '8.3', 'Disallow Penalties, Fines & Compounding Fees for infraction of law (e.g. GST/Traffic/ROC penalties)', 'Expl. 1 to Sec 37(1)'),
    row('s8_4', 'sheet8_disallowances', 8, '8. Disallowances', '8.4', 'Verify Single-day Cash Expenditure > ₹10,000 (₹35,000 goods carriage) disallowed u/s 40A(3)', 'Sec 40A(3) / Rule 6DD'),
    row('s8_5', 'sheet8_disallowances', 8, '8. Disallowances', '8.5', 'Verify Arm’s Length reasonableness of payments to Related Parties / Partners u/s 40A(2)(b)', 'Sec 40A(2)(b) / Cl. 23'),
    row('s8_6', 'sheet8_disallowances', 8, '8. Disallowances', '8.6', 'Verify Income Tax, Surcharge, Cess, Wealth Tax debited to P&L added back u/s 40(a)(ii)', 'Sec 40(a)(ii)'),
    row('s8_7', 'sheet8_disallowances', 8, '8. Disallowances', '8.7', 'Verify Employee Share of PF/ESI deposited strictly on or before respective Act due date (Checkmate SC)', 'Sec 36(1)(va) / Cl. 20(b)'),
    row('s8_8', 'sheet8_disallowances', 8, '8. Disallowances', '8.8', 'Verify Employer PF/ESI, Bonus, Leave Encashment, GST/PT & Bank Interest paid before 139(1) due date', 'Sec 43B(a)-(g) / Cl. 26'),
    row('s8_9', 'sheet8_disallowances', 8, '8. Disallowances', '8.9', 'Verify Micro & Small MSME Supplier balances overdue > 15/45 days unpaid on 31-Mar disallowed u/s 43B(h)', 'Sec 43B(h) / Cl. 22 & 26'),
    row('s8_10', 'sheet8_disallowances', 8, '8. Disallowances', '8.10', 'Verify 30% disallowance on resident expenses without TDS & 100% on non-resident without 195 TDS', 'Sec 40(a)(ia) / 40(a)(i)'),
    row('s8_11', 'sheet8_disallowances', 8, '8. Disallowances', '8.11', 'Check Sec 14A + Rule 8D disallowance if firm earned exempt income (e.g. share of profit)', 'Sec 14A / Rule 8D'),
    row('s8_12', 'sheet8_disallowances', 8, '8. Disallowances', '8.12', 'Disallow Provisions for Gratuity (unapproved), Doubtful Debts, Diminution or Contingencies', 'Sec 40A(7) / Sec 36(1)(vii)'),
    row('s8_13', 'sheet8_disallowances', 8, '8. Disallowances', '8.13', 'Disallow Donations debited to P&L (claim admissible Sec 80G separately from GTI)', 'Sec 37 / Sec 80G'),
    row('s8_14', 'sheet8_disallowances', 8, '8. Disallowances', '8.14', 'Verify Prior Period Expenses & Interest on delayed GST/TDS/Income Tax payments', 'Sec 37 / Cl. 27(b)'),
    row('s8_15', 'sheet8_disallowances', 8, '8. Disallowances', '8.15', 'Check disallowance of interest on borrowed funds diverted to interest-free partner/related advances', 'Sec 36(1)(iii)'),
    row('s8_16', 'sheet8_disallowances', 8, '8. Disallowances', '8.16', 'Reconcile total Book Depreciation added back vs Income-tax Act Sec 32 Depreciation claimed', 'Sec 32 / Sch BP'),

    // Sheet 9: Capital & Balance Sheet (10 items)
    row('s9_1', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.1', 'Reconcile Partner Fixed Capital & Current Accounts (Opening + Introduced + Interest + Remun + Profit - Drawings)', 'ITR-5 Balance Sheet'),
    row('s9_2', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.2', 'Verify source of fresh Capital introduced by partners (bank trail, gift deed, Sec 68 creditworthiness)', 'Sec 68 / SA 500'),
    row('s9_3', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.3', 'Check Sec 269SS (loan/deposit accepted >= ₹20,000 in cash) & Sec 269T (repaid >= ₹20,000 in cash)', '3CD Cl. 31 / 271D & 271E'),
    row('s9_4', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.4', 'Check Sec 269ST (no receipt >= ₹2,00,000 in cash in aggregate from single person/event/day)', 'Sec 269ST / Cl. 31(ba)-(bd)'),
    row('s9_5', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.5', 'Verify Bank Balances against closing Bank Statements & prepare Bank Reconciliation Statements (BRS)', 'SA 505'),
    row('s9_6', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.6', 'Verify Physical Cash-in-Hand certificate as on 31st March & ensure zero negative cash days', 'SA 501 / Ledger Scrutiny'),
    row('s9_7', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.7', 'Obtain Sundry Debtors & Creditors Ageing + External Balance Confirmations for material balances', 'SA 505 / 43B(h)'),
    row('s9_8', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.8', 'Verify Fixed Asset Register (FAR) physical existence, invoices, stamp duty & date put to use', '3CD Cl. 18 / Sec 32'),
    row('s9_9', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.9', 'Verify TDS / Advance Tax / GST Electronic Credit & Cash asset balances match portal statements', '26AS / GST Portal'),
    row('s9_10', 'sheet9_capital_bs', 9, '9. Capital & Balance Sheet', '9.10', 'Confirm Balance Sheet Assets = Liabilities + Partner Funds & Current Ratio / Solvency review', 'ITR-5 Part A-BS'),

    // Sheet 10: Advance Tax (8 items)
    row('s10_1', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.1', 'Check Sec 208 Advance Tax applicability (Estimated Net Tax after TDS/TCS >= ₹10,000)', 'Sec 208'),
    row('s10_2', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.2', 'Verify Q1 Installment >= 15% of Net Tax paid on or before 15th June', 'Sec 211 / 234C'),
    row('s10_3', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.3', 'Verify Q2 Installment >= 45% cumulative paid on or before 15th September', 'Sec 211 / 234C'),
    row('s10_4', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.4', 'Verify Q3 Installment >= 75% cumulative paid on or before 15th December', 'Sec 211 / 234C'),
    row('s10_5', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.5', 'Verify Q4 Installment = 100% cumulative paid on or before 15th March', 'Sec 211 / 234C'),
    row('s10_6', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.6', 'Compute Sec 234B interest @ 1% p.m. if Advance Tax paid < 90% of Assessed Tax', 'Sec 234B'),
    row('s10_7', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.7', 'Compute Sec 234C deferment interest @ 1% p.m. (3m for Q1-Q3, 1m for Q4; apply 12%/36% safe harbour)', 'Sec 234C'),
    row('s10_8', 'sheet10_adv_tax', 10, '10. Advance Tax', '10.8', 'Verify Challan 280 BSR Code, Date, CIN & Minor Head (100 Adv Tax / 300 Self-Asst) + AMT 115JC check', 'Challan 280 / Sec 115JC'),
  ];
}

export function createEmptyFirmPartners(): FirmPartnerRowInput[] {
  return [1, 2, 3, 4, 5].map((n) => ({
    id: `p${n}`,
    partnerName: `Partner ${n}`,
    workingPartner: 'Yes',
    eligibleCapitalBase: 0,
    actualInterestPaid: 0,
    actualRemunerationPaid: 0,
  }));
}

export function createEmptyFirmAssetBlocks(): FirmAssetBlockInput[] {
  return [
    { id: 'b1', blockName: 'Building - Residential', ratePct: 5, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b2', blockName: 'Building - Non-Residential / Office / Factory', ratePct: 10, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b3', blockName: 'Furniture & Fittings', ratePct: 10, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b4', blockName: 'Plant & Machinery - General', ratePct: 15, eligibleForAddlDep32iia: true, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b5', blockName: 'Motor Vehicles - Commercial / Buses', ratePct: 30, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b6', blockName: 'Computers, Laptops & Software', ratePct: 40, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b7', blockName: 'Renewable Energy / Pollution Control Equipment', ratePct: 40, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b8', blockName: 'Intangible Assets (Know-how, Patents, Trademarks)', ratePct: 25, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
    { id: 'b9', blockName: 'Ships & Vessels', ratePct: 20, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
  ];
}

export function createEmptyAdditionalDepRows(): FirmAdditionalDepRowInput[] {
  return [1, 2, 3].map((n) => ({
    id: `ad${n}`,
    assetDescription: '',
    eligible32iia: 'No',
    actualCostAdded: 0,
    putToUseLt180Days: 'No',
  }));
}

export function createEmptyMsmeSheetRows(): FirmMsmeSheetRowInput[] {
  return Array.from({ length: 10 }, (_, idx) => ({
    id: `msme_${idx + 1}`,
    vendorName: '',
    msmeCategory: 'Micro',
    writtenAgreement: false,
    invoiceDate: '',
    dueDate: '',
    paymentDate: '',
    amount: 0,
    agreedCreditDays: 15,
  }));
}

export function createDefaultDisclosureRows(): FirmDisclosureRow[] {
  return [
    // Section A: General & Statutory Audit Disclosures
    { id: 'd_a1', section: 'A. Statutory & Audit Disclosures', particular: 'Partnership Deed & Supplementary Deeds verified and compliant u/s 184', status: '', amountOrDetail: '' },
    { id: 'd_a2', section: 'A. Statutory & Audit Disclosures', particular: 'Method of Accounting & Stock Valuation disclosed u/s 145 / 145A (Cl. 13 & 14)', status: '', amountOrDetail: '' },
    { id: 'd_a3', section: 'A. Statutory & Audit Disclosures', particular: 'ICDS I to X Impact Computation & Disclosure verified (Cl. 13(e)-(f))', status: '', amountOrDetail: '' },
    { id: 'd_a4', section: 'A. Statutory & Audit Disclosures', particular: 'Related Party Transactions u/s 40A(2)(b) verified at Fair Market Value (Cl. 23)', status: '', amountOrDetail: '' },
    // Section B: Sec 43B & Employee Welfare Dues
    { id: 'd_b1', section: 'B. Sec 43B & 36(1)(va) Disclosures', particular: 'Employee PF / ESI contributions deposited on or before statutory Act due dates', status: '', amountOrDetail: '' },
    { id: 'd_b2', section: 'B. Sec 43B & 36(1)(va) Disclosures', particular: 'GST, Bonus, Leave Encashment & Bank Interest paid prior to Sec 139(1) due date', status: '', amountOrDetail: '' },
    { id: 'd_b3', section: 'B. Sec 43B & 36(1)(va) Disclosures', particular: 'MSME Micro & Small Supplier balances > 15/45 days disallowed u/s 43B(h)', status: '', amountOrDetail: '' },
    // Section C: Cash & Loans (269SS / 269T / 269ST / 40A(3))
    { id: 'd_c1', section: 'C. Cash & Specified Loan Compliance', particular: 'No cash expense > ₹10,000 (₹35,000 transporter) violated u/s 40A(3)', status: '', amountOrDetail: '' },
    { id: 'd_c2', section: 'C. Cash & Specified Loan Compliance', particular: 'No loan/deposit accepted or repaid >= ₹20,000 in cash u/s 269SS / 269T', status: '', amountOrDetail: '' },
    { id: 'd_c3', section: 'C. Cash & Specified Loan Compliance', particular: 'No cash receipt >= ₹2,00,000 violated u/s 269ST', status: '', amountOrDetail: '' },
    // Section D: TDS & GST Reconciliation
    { id: 'd_d1', section: 'D. TDS / TCS & GST Cross-Verification', particular: 'All TDS returns (24Q/26Q/27Q) & Sec 194T Partner TDS reconciled with P&L', status: '', amountOrDetail: '' },
    { id: 'd_d2', section: 'D. TDS / TCS & GST Cross-Verification', particular: 'GSTR-1 / 3B Turnover & GSTR-2B ITC reconciled with Books; Cl. 44 compiled', status: '', amountOrDetail: '' },
    // Section E: UDIN & Signing Governance
    { id: 'd_e1', section: 'E. Form 3CB-3CD & ICAI UDIN Sign-off', particular: 'Audited Balance Sheet, P&L & Form 3CB-3CD signed before statutory due date', status: '', amountOrDetail: '' },
    { id: 'd_e2', section: 'E. Form 3CB-3CD & ICAI UDIN Sign-off', particular: '18-digit ICAI UDIN generated on udin.icai.org within 60 days', status: '', amountOrDetail: '' },
  ];
}

export const FIRM_AUDIT_FORMULA_REGISTER: FirmFormulaRegisterEntry[] = [
  { sheet: '11. Remuneration Calc', cellRef: 'C11', description: 'Book Profit (Expl. 3 to Sec 40(b))', formula: '=C6+C7+C8+C9-C10', methodNote: 'Net Profit per P&L + Partner Remun debited + Excess Partner Int + Inadmissible Items - Other Head Income / B/F Dep' },
  { sheet: '11. Remuneration Calc', cellRef: 'D15', description: 'Slab I Base Book Profit', formula: '=MIN(C11,600000)', methodNote: 'Caps Slab I base at ₹6,00,000 (Finance Act 2024)' },
  { sheet: '11. Remuneration Calc', cellRef: 'E15', description: 'Slab I Permissible Remuneration', formula: '=IF(C11<=0,300000,MAX(300000,MIN(C11,600000)*0.9))', methodNote: 'Minimum ₹3,00,000 guaranteed even on loss or low profit (Note: PDF text says ₹2.7L while Excel formula correctly uses ₹3,00,000)' },
  { sheet: '11. Remuneration Calc', cellRef: 'E16', description: 'Slab II Permissible Remuneration', formula: '=MAX(0,C11-600000)*0.6', methodNote: '60% of Book Profit exceeding ₹6,00,000' },
  { sheet: '11. Remuneration Calc', cellRef: 'C17', description: 'Total Max Allowable Remuneration', formula: '=E15+E16', methodNote: 'Sum of Slab I and Slab II permissible limits' },
  { sheet: '11. Remuneration Calc', cellRef: 'C28', description: 'Excess Remuneration Disallowed', formula: '=MAX(0,D26-C17)', methodNote: 'Sum of 5-Partner Remuneration Paid minus Max Allowable Limit' },
  { sheet: '11. Remuneration Calc', cellRef: 'H31:H35', description: 'Partner-wise Excess Interest > 12%', formula: '=MAX(0,F31-D31*0.12)', methodNote: 'Actual Interest Paid minus 12% p.a. on Eligible Capital Base' },
  { sheet: '11. Remuneration Calc', cellRef: 'C42', description: 'Total Sec 40(b) Disallowance', formula: '=C40+C41', methodNote: 'Disallowed Remuneration (C28) + Disallowed Interest (H37)' },
  { sheet: '12. Depreciation Calc', cellRef: 'H7:H15', description: 'Net Block Value (9 Asset Blocks)', formula: '=D7+E7-G7', methodNote: 'Opening WDV + Additions - Deletions' },
  { sheet: '12. Depreciation Calc', cellRef: 'J7:J15', description: 'Half-Rate Restriction (<180 Days)', formula: '=IF(F7>DATE(2025,10,3),MAX(0,MIN(E7,H7)),0)*C7*0.5', methodNote: 'Additions put to use after 03-Oct receive 50% of normal rate' },
  { sheet: '12. Depreciation Calc', cellRef: 'K7:K15', description: 'Total Normal Depreciation', formula: '=MAX(0,H7-IF(F7>DATE(2025,10,3),MAX(0,MIN(E7,H7)),0))*C7+J7', methodNote: 'Full-rate depreciation on balance + half-rate on <180d additions' },
  { sheet: '12. Depreciation Calc', cellRef: 'F21:F23', description: '20% Additional Dep u/s 32(1)(iia)', formula: '=IF(D21="Yes",C21*E21*IF(L21="Yes",0.5,1),0)', methodNote: '20% for manufacturing plant & machinery (10% if <180d)' },
  { sheet: '13. MSME Sec43B(h)', cellRef: 'G6:G15', description: 'Days Outstanding', formula: '=IF(D6="","",IF(F6="",DATE(2026,3,31),F6)-D6)', methodNote: 'Days elapsed between Invoice Date and Payment Date (or 31-Mar year end)' },
  { sheet: '13. MSME Sec43B(h)', cellRef: 'H6:H15', description: 'Statutory Due Date (15 / 45 Days)', formula: '=IF(D6="","",D6+IF(J6="",15,MIN(J6,45)))', methodNote: 'Invoice Date + MIN(Agreed Credit Days, 45) or 15 days default' },
  { sheet: '13. MSME Sec43B(h)', cellRef: 'I6:I15', description: '43B(h) Disallowed Amount', formula: '=IF(OR(D6="",E6=0),0,IF(F6="",IF(H6<DATE(2026,3,31),E6,0),IF(AND(F6>H6,F6>DATE(2026,3,31)),E6,0)))', methodNote: 'Disallowed if overdue on 31-Mar and unpaid or paid late after 31-Mar' },
  { sheet: '14. Disclosures', cellRef: 'Sec F', description: 'Firm Income Tax (30% + 12% + 4%)', formula: 'Basic=30% | SC=IF(TI>1Cr,Basic*12%,0) | Cess=(Basic+SC)*4%', methodNote: 'Flat 30% tax + 12% surcharge above ₹1 Crore + 4% Health & Education Cess' },
  { sheet: '15. Tax Audit Applicability', cellRef: 'Sec A–G', description: '44AB(a) 1Cr vs 10Cr Proviso & 44AD', formula: 'Cash%<=5% -> 10Cr else 1Cr; 44AD=6% Digital + 8% Cash', methodNote: 'Evaluates 5% cash receipt & payment proviso and presumptive margins' },
];

export interface FirmTaxAuditExcelParams {
  firmName: string;
  clientCode: string;
  pan: string;
  fy: string;
  ay: string;
  auditorName: string;
  auditDate: string;
  checklistRows: FirmAuditChecklistRow[];
  partners: FirmPartnerRowInput[];
  bookProfitInputs: {
    netProfitPerPnl: number;
    addBackRemunerationDebited: number;
    addBackInterestAbove12OrUnauth: number;
    addBackTaxProvisionOrDisallowed: number;
    lessIncomeTaxableOtherHeads: number;
    lessBroughtForwardDep: number;
    authorizedByDeed: boolean;
  };
  assetBlocks: FirmAssetBlockInput[];
  addlDepRows: FirmAdditionalDepRowInput[];
  msmeRows: FirmMsmeSheetRowInput[];
  disclosures: FirmDisclosureRow[];
  taxSummary: {
    taxableFirmIncome: number;
    firmBasicTax30: number;
    firmSurcharge12: number;
    firmCess4: number;
    firmTotalTax: number;
  };
  applicability: {
    turnover: number;
    digitalReceiptsPct: number;
    cashPaymentsPct: number;
    optedOut44AdWithin5Yrs: boolean;
    qualifies10CrProviso: boolean;
    auditLimit44AB: number;
    sec44abRequired: boolean;
    presumptiveProfit44AD: number;
  };
}

export async function buildFirmTaxAuditExcelJSBuffer(params: FirmTaxAuditExcelParams): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TAXMASTER PRO';
  wb.created = new Date();

  const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2145' } };
  const SUBHEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  const INPUT_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEFCE8' } }; // Soft Yellow user input
  const OUTPUT_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }; // Amber Key Output
  const BLUE_INPUT_FONT: Partial<ExcelJS.Font> = { color: { argb: 'FF174EA6' }, bold: true, size: 10 };
  const BLACK_FORMULA_FONT: Partial<ExcelJS.Font> = { color: { argb: 'FF0F172A' }, bold: false, size: 10 };
  const OUTPUT_FONT: Partial<ExcelJS.Font> = { color: { argb: 'FF78350F' }, bold: true, size: 10 };
  const HEADER_FONT: Partial<ExcelJS.Font> = { color: { argb: 'FFFFFFFF' }, bold: true, size: 10 };

  const styleCell = (cell: ExcelJS.Cell, kind: 'header' | 'input' | 'formula' | 'output' | 'sub') => {
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
    if (kind === 'header') {
      cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
    } else if (kind === 'sub') {
      cell.fill = SUBHEADER_FILL;
      cell.font = { bold: true, size: 10, color: { argb: 'FF0F2145' } };
    } else if (kind === 'input') {
      cell.fill = INPUT_FILL;
      cell.font = BLUE_INPUT_FONT;
    } else if (kind === 'output') {
      cell.fill = OUTPUT_FILL;
      cell.font = OUTPUT_FONT;
    } else {
      cell.font = BLACK_FORMULA_FONT;
    }
  };

  // 0. Index Sheet
  const idxWs = wb.addWorksheet('Index');
  idxWs.views = [{ state: 'frozen', ySplit: 4 }];
  idxWs.mergeCells('A1:E1');
  idxWs.getCell('A1').value = `PARTNERSHIP FIRM TAX AUDIT WORKBOOK (FY ${params.fy} / AY ${params.ay})`;
  styleCell(idxWs.getCell('A1'), 'header');
  idxWs.addRow(['Firm Name', params.firmName, 'PAN', params.pan || '', '']);
  idxWs.addRow(['Auditor Name', params.auditorName || '', 'Audit Date', params.auditDate || '', 'Form 3CB / 3CD']);
  idxWs.addRow(['Color Legend:', 'Blue Text / Yellow Fill = User Input', 'Black Text = Formula (Auto)', 'Amber Banner = Key Output', 'Status Dropdown Active']);
  styleCell(idxWs.getCell('B4'), 'input');
  styleCell(idxWs.getCell('C4'), 'formula');
  styleCell(idxWs.getCell('D4'), 'output');

  const idxHdr = idxWs.addRow(['Sheet No', 'Worksheet Name', 'Item Count', 'Statutory Scope', 'Status Summary']);
  idxHdr.eachCell((c) => styleCell(c, 'header'));
  FIRM_AUDIT_WORKSHEET_INDEX.forEach((s) => {
    const r = idxWs.addRow([s.no, s.title, s.itemCount, s.scope, 'Active']);
    r.eachCell((c) => styleCell(c, 'formula'));
  });
  idxWs.columns = [{ width: 10 }, { width: 28 }, { width: 12 }, { width: 64 }, { width: 18 }];

  // Sheets 1 to 10 (Checklist Sheets)
  const sheetGroups: Array<{ no: number; id: FirmChecklistSheetId; name: string }> = [
    { no: 1, id: 'sheet1_partnership', name: '1. Partnership Compliance' },
    { no: 2, id: 'sheet2_books', name: '2. Books of Account' },
    { no: 3, id: 'sheet3_3cd', name: '3. Form 3CD Clauses' },
    { no: 4, id: 'sheet4_pnl', name: '4. Income Heads P&L' },
    { no: 5, id: 'sheet5_remuneration', name: '5. Remuneration & Interest' },
    { no: 6, id: 'sheet6_tds', name: '6. TDS Compliance' },
    { no: 7, id: 'sheet7_gst', name: '7. GST Cross-Verification' },
    { no: 8, id: 'sheet8_disallowances', name: '8. Disallowances' },
    { no: 9, id: 'sheet9_capital_bs', name: '9. Capital & Balance Sheet' },
    { no: 10, id: 'sheet10_adv_tax', name: '10. Advance Tax' },
  ];

  sheetGroups.forEach((grp) => {
    const ws = wb.addWorksheet(grp.name.slice(0, 31));
    ws.views = [{ state: 'frozen', ySplit: 2 }];
    ws.mergeCells('A1:E1');
    ws.getCell('A1').value = `${grp.name} — ${params.firmName} (FY ${params.fy})`;
    styleCell(ws.getCell('A1'), 'header');
    const hdr = ws.addRow(['Ref', 'Verification Particulars', 'Statutory Ref', 'Status', 'Auditor Remarks']);
    hdr.eachCell((c) => styleCell(c, 'sub'));
    const rows = params.checklistRows.filter((r) => r.sheetId === grp.id);
    rows.forEach((item) => {
      const r = ws.addRow([item.clauseRef, item.particulars, item.statutoryRef, item.status || '', item.remarks || '']);
      r.getCell(1).font = { bold: true, size: 10 };
      styleCell(r.getCell(4), 'input');
      styleCell(r.getCell(5), 'input');
      r.getCell(4).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: ['"☑ Complied,✘ Non-Complied,N/A,P Partially Complied"'],
      };
    });
    ws.columns = [{ width: 14 }, { width: 62 }, { width: 26 }, { width: 20 }, { width: 34 }];
  });

  // Sheet 11: 11. Remuneration Calc (Exact cell coordinate parity C6..C42!)
  const s11 = wb.addWorksheet('11. Remuneration Calc');
  s11.mergeCells('A1:H1');
  s11.getCell('A1').value = 'SECTION 40(b) BOOK PROFIT, REMUNERATION & 12% PARTNER INTEREST CALCULATOR';
  styleCell(s11.getCell('A1'), 'header');
  s11.getCell('A5').value = 'Section A: Computation of Book Profit (Explanation 3 to Sec 40(b))';
  styleCell(s11.getCell('A5'), 'sub');
  const set11Row = (rIdx: number, label: string, val: number | { formula: string }, kind: 'input' | 'formula' | 'output') => {
    s11.getCell(`B${rIdx}`).value = label;
    s11.getCell(`C${rIdx}`).value = val;
    s11.getCell(`C${rIdx}`).numFmt = '#,##0';
    styleCell(s11.getCell(`B${rIdx}`), kind === 'output' ? 'output' : 'formula');
    styleCell(s11.getCell(`C${rIdx}`), kind);
  };
  set11Row(6, 'Net Profit as per P&L Account', params.bookProfitInputs.netProfitPerPnl, 'input');
  set11Row(7, 'Add: Partner Remuneration debited to P&L', params.bookProfitInputs.addBackRemunerationDebited, 'input');
  set11Row(8, 'Add: Partner Interest > 12% / Unauthorized', params.bookProfitInputs.addBackInterestAbove12OrUnauth, 'input');
  set11Row(9, 'Add: Inadmissible Provisions / Tax / Disallowances', params.bookProfitInputs.addBackTaxProvisionOrDisallowed, 'input');
  set11Row(10, 'Less: Income Taxable under Other Heads / B/F Dep', params.bookProfitInputs.lessIncomeTaxableOtherHeads + params.bookProfitInputs.lessBroughtForwardDep, 'input');
  set11Row(11, 'Book Profit (Explanation 3 to Sec 40(b))', { formula: 'C6+C7+C8+C9-C10' }, 'output');

  s11.getCell('A14').value = 'Section B: Permissible Remuneration Slabs (Finance Act 2024)';
  styleCell(s11.getCell('A14'), 'sub');
  s11.getCell('B15').value = 'Slab I (First ₹6,00,000 or Loss: Higher of ₹3,00,000 or 90%)';
  s11.getCell('D15').value = { formula: 'MIN(C11,600000)' };
  s11.getCell('E15').value = { formula: 'IF(C11<=0,300000,MAX(300000,MIN(C11,600000)*0.9))' };
  s11.getCell('B16').value = 'Slab II (Balance Book Profit > ₹6,00,000 @ 60%)';
  s11.getCell('D16').value = { formula: 'MAX(0,C11-600000)' };
  s11.getCell('E16').value = { formula: 'D16*0.6' };
  s11.getCell('B17').value = 'Total Maximum Allowable Remuneration u/s 40(b)(v)';
  s11.getCell('C17').value = { formula: 'E15+E16' };
  [15, 16].forEach((r) => {
    s11.getCell(`D${r}`).numFmt = '#,##0';
    s11.getCell(`E${r}`).numFmt = '#,##0';
    styleCell(s11.getCell(`D${r}`), 'formula');
    styleCell(s11.getCell(`E${r}`), 'formula');
  });
  s11.getCell('C17').numFmt = '#,##0';
  styleCell(s11.getCell('B17'), 'output');
  styleCell(s11.getCell('C17'), 'output');

  // Section C: 5-Partner Remuneration Paid
  s11.getCell('A20').value = 'Section C: Partner-wise Remuneration Schedule';
  s11.getCell('B20').value = 'Partner Name';
  s11.getCell('C20').value = 'Working Partner';
  s11.getCell('D20').value = 'Actual Remuneration Paid';
  ['A20', 'B20', 'C20', 'D20'].forEach((ref) => styleCell(s11.getCell(ref), 'sub'));
  params.partners.slice(0, 5).forEach((p, idx) => {
    const r = 21 + idx;
    s11.getCell(`A${r}`).value = idx + 1;
    s11.getCell(`B${r}`).value = p.partnerName;
    s11.getCell(`C${r}`).value = p.workingPartner;
    s11.getCell(`D${r}`).value = p.actualRemunerationPaid;
    s11.getCell(`D${r}`).numFmt = '#,##0';
    styleCell(s11.getCell(`B${r}`), 'input');
    styleCell(s11.getCell(`C${r}`), 'input');
    styleCell(s11.getCell(`D${r}`), 'input');
  });
  s11.getCell('B26').value = 'Total Actual Remuneration Debited';
  s11.getCell('D26').value = { formula: 'SUM(D21:D25)' };
  s11.getCell('D26').numFmt = '#,##0';
  styleCell(s11.getCell('D26'), 'formula');
  s11.getCell('B27').value = 'Maximum Allowable u/s 40(b)';
  s11.getCell('D27').value = { formula: 'C17' };
  s11.getCell('D27').numFmt = '#,##0';
  s11.getCell('B28').value = 'Excess Remuneration Disallowed u/s 40(b)(v)';
  s11.getCell('C28').value = { formula: 'MAX(0,D26-D27)' };
  s11.getCell('C28').numFmt = '#,##0';
  styleCell(s11.getCell('B28'), 'output');
  styleCell(s11.getCell('C28'), 'output');

  // Section D: 5-Partner 12% Interest Schedule
  s11.getCell('B30').value = 'Partner Name';
  s11.getCell('C30').value = 'Eligible Capital Base';
  s11.getCell('D30').value = 'Capital Base (Used)';
  s11.getCell('E30').value = 'Max Rate';
  s11.getCell('F30').value = 'Actual Interest Paid';
  s11.getCell('G30').value = 'Max Allowable (12%)';
  s11.getCell('H30').value = 'Excess Interest Disallowed';
  ['B30', 'C30', 'D30', 'E30', 'F30', 'G30', 'H30'].forEach((ref) => styleCell(s11.getCell(ref), 'sub'));
  params.partners.slice(0, 5).forEach((p, idx) => {
    const r = 31 + idx;
    s11.getCell(`B${r}`).value = p.partnerName;
    s11.getCell(`C${r}`).value = p.eligibleCapitalBase;
    s11.getCell(`D${r}`).value = { formula: `C${r}` };
    s11.getCell(`E${r}`).value = 0.12;
    s11.getCell(`E${r}`).numFmt = '0.0%';
    s11.getCell(`F${r}`).value = p.actualInterestPaid;
    s11.getCell(`G${r}`).value = { formula: `D${r}*0.12` };
    s11.getCell(`H${r}`).value = { formula: `MAX(0,F${r}-G${r})` };
    ['C', 'D', 'F', 'G', 'H'].forEach((col) => {
      s11.getCell(`${col}${r}`).numFmt = '#,##0';
    });
    styleCell(s11.getCell(`C${r}`), 'input');
    styleCell(s11.getCell(`F${r}`), 'input');
    styleCell(s11.getCell(`G${r}`), 'formula');
    styleCell(s11.getCell(`H${r}`), 'formula');
  });
  s11.getCell('B37').value = 'Total Interest Disallowed (> 12% p.a.)';
  s11.getCell('H37').value = { formula: 'SUM(H31:H35)' };
  s11.getCell('H37').numFmt = '#,##0';
  styleCell(s11.getCell('H37'), 'output');

  set11Row(40, 'Excess Remuneration Disallowed u/s 40(b)(v)', { formula: 'C28' }, 'formula');
  set11Row(41, 'Excess Partner Interest Disallowed u/s 40(b)(iv)', { formula: 'H37' }, 'formula');
  set11Row(42, 'Total Sec 40(b) Disallowance (Clause 21(c))', { formula: 'C40+C41' }, 'output');
  s11.columns = [{ width: 8 }, { width: 42 }, { width: 18 }, { width: 18 }, { width: 16 }, { width: 18 }, { width: 18 }, { width: 20 }];

  // Sheet 12: 12. Depreciation Calc
  const s12 = wb.addWorksheet('12. Depreciation Calc');
  s12.mergeCells('A1:K1');
  s12.getCell('A1').value = 'SECTION 32 BLOCK-OF-ASSETS DEPRECIATION & 20% ADDITIONAL DEPRECIATION SCHEDULE';
  styleCell(s12.getCell('A1'), 'header');
  const s12Hdr = s12.addRow(['Sr', 'Asset Block', 'Rate %', 'Opening WDV', 'Additions >=180d', 'Additions <180d', 'Deletions', 'Net Block (H)', 'Normal Full Dep', 'Half-Rate <180d', 'Closing WDV']);
  s12Hdr.eachCell((c) => styleCell(c, 'sub'));
  params.assetBlocks.forEach((b, idx) => {
    const r = 3 + idx;
    const rowObj = s12.addRow([
      idx + 1,
      b.blockName,
      b.ratePct / 100,
      b.openingWdv,
      b.additionsGt180Days,
      b.additionsLt180Days,
      b.deletions,
      { formula: `MAX(0,D${r}+E${r}+F${r}-G${r})` },
      { formula: `ROUND(MAX(0,D${r}+E${r}-G${r})*C${r},0)` },
      { formula: `ROUND(F${r}*C${r}*0.5,0)` },
      { formula: `MAX(0,H${r}-I${r}-J${r})` },
    ]);
    rowObj.getCell(3).numFmt = '0%';
    [4, 5, 6, 7, 8, 9, 10, 11].forEach((ci) => {
      rowObj.getCell(ci).numFmt = '#,##0';
      styleCell(rowObj.getCell(ci), ci <= 7 ? 'input' : 'formula');
    });
  });
  s12.columns = [{ width: 6 }, { width: 38 }, { width: 10 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }];

  // Sheet 13: 13. MSME Sec43B(h)
  const s13 = wb.addWorksheet('13. MSME Sec43B(h)');
  s13.mergeCells('A1:J1');
  s13.getCell('A1').value = 'SECTION 43B(h) MSME MICRO & SMALL SUPPLIER OVERDUE DISALLOWANCE TRACKER';
  styleCell(s13.getCell('A1'), 'header');
  const s13Hdr = s13.addRow(['Sr', 'Vendor Name', 'Category', 'Invoice Date', 'Amount (₹)', 'Payment Date', 'Days Outstd', 'Statutory Due Date', 'Disallowed u/s 43B(h)', 'Agreed Credit Days']);
  s13Hdr.eachCell((c) => styleCell(c, 'sub'));
  const fyEndYear = Number(params.fy.slice(0, 4)) + 1;
  params.msmeRows.slice(0, 10).forEach((m, idx) => {
    const r = 3 + idx;
    const rowObj = s13.addRow([
      idx + 1,
      m.vendorName || '',
      m.msmeCategory,
      m.invoiceDate || '',
      m.amount || 0,
      m.paymentDate || '',
      { formula: `IF(D${r}="","",IF(F${r}="",DATE(${fyEndYear},3,31),F${r})-D${r})` },
      { formula: `IF(D${r}="","",D${r}+IF(J${r}="",15,MIN(J${r},45)))` },
      { formula: `IF(OR(D${r}="",E${r}=0),0,IF(AND(C${r}<>"Micro",C${r}<>"Small"),0,IF(F${r}="",IF(H${r}<DATE(${fyEndYear},3,31),E${r},0),IF(AND(F${r}>H${r},F${r}>DATE(${fyEndYear},3,31)),E${r},0))))` },
      m.agreedCreditDays ?? (m.writtenAgreement ? 45 : 15),
    ]);
    rowObj.getCell(5).numFmt = '#,##0';
    rowObj.getCell(9).numFmt = '#,##0';
    styleCell(rowObj.getCell(2), 'input');
    styleCell(rowObj.getCell(3), 'input');
    styleCell(rowObj.getCell(4), 'input');
    styleCell(rowObj.getCell(5), 'input');
    styleCell(rowObj.getCell(6), 'input');
    styleCell(rowObj.getCell(9), 'output');
    styleCell(rowObj.getCell(10), 'input');
  });
  s13.columns = [{ width: 6 }, { width: 32 }, { width: 12 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 12 }, { width: 16 }, { width: 18 }, { width: 16 }];

  // Sheet 14: 14. Disclosures & Sec F Tax Summary
  const s14 = wb.addWorksheet('14. Disclosures');
  s14.mergeCells('A1:D1');
  s14.getCell('A1').value = 'STATUTORY AUDIT DISCLOSURES (SEC A–E) & FIRM TAX SUMMARY (SEC F)';
  styleCell(s14.getCell('A1'), 'header');
  const dHdr = s14.addRow(['Section', 'Disclosure Particular', 'Status', 'Amount / Remark']);
  dHdr.eachCell((c) => styleCell(c, 'sub'));
  params.disclosures.forEach((d) => {
    const r = s14.addRow([d.section, d.particular, d.status || '', d.amountOrDetail || '']);
    styleCell(r.getCell(3), 'input');
    styleCell(r.getCell(4), 'input');
  });
  s14.addRow([]);
  const tfHdr = s14.addRow(['Section F', 'Firm Income Tax Computation Summary (IT Act)', 'Rate', 'Amount (₹)']);
  tfHdr.eachCell((c) => styleCell(c, 'header'));
  const tiRow = s14.addRow(['F.1', 'Estimated Taxable Firm Income', '—', params.taxSummary.taxableFirmIncome]);
  tiRow.getCell(4).numFmt = '#,##0';
  styleCell(tiRow.getCell(4), 'input');
  const btRow = s14.addRow(['F.2', 'Basic Income Tax on Firm', '30%', { formula: `ROUND(D${tiRow.number}*0.3,0)` }]);
  btRow.getCell(4).numFmt = '#,##0';
  const scRow = s14.addRow(['F.3', 'Surcharge (12% if Total Income > ₹1 Crore)', '12%', { formula: `IF(D${tiRow.number}>10000000,ROUND(D${btRow.number}*0.12,0),0)` }]);
  scRow.getCell(4).numFmt = '#,##0';
  const csRow = s14.addRow(['F.4', 'Health & Education Cess', '4%', { formula: `ROUND((D${btRow.number}+D${scRow.number})*0.04,0)` }]);
  csRow.getCell(4).numFmt = '#,##0';
  const totRow = s14.addRow(['F.5', 'Total Partnership Firm Tax Payable', 'Effective', { formula: `D${btRow.number}+D${scRow.number}+D${csRow.number}` }]);
  totRow.getCell(4).numFmt = '#,##0';
  totRow.eachCell((c) => styleCell(c, 'output'));
  s14.columns = [{ width: 28 }, { width: 58 }, { width: 14 }, { width: 22 }];

  // Sheet 15: 15. Tax Audit Applicability
  const s15 = wb.addWorksheet('15. Tax Audit Applicability');
  s15.mergeCells('A1:D1');
  s15.getCell('A1').value = 'SECTION 44AB & 44AD TAX AUDIT APPLICABILITY CALCULATOR';
  styleCell(s15.getCell('A1'), 'header');
  const appHdr = s15.addRow(['Section', 'Parameter / Threshold Test', 'Value', 'Formula / Rule']);
  appHdr.eachCell((c) => styleCell(c, 'sub'));
  s15.addRow(['A', 'Gross Turnover / Business Receipts (₹)', params.applicability.turnover, 'User Input']);
  s15.addRow(['B', 'Digital / Banking Receipts Share (%)', params.applicability.digitalReceiptsPct, 'Cash Receipts <= 5% required for ₹10 Cr Proviso']);
  s15.addRow(['C', 'Cash Payments Share (%)', params.applicability.cashPaymentsPct, 'Cash Payments <= 5% required for ₹10 Cr Proviso']);
  s15.addRow(['D', '10 Cr Proviso Eligible?', params.applicability.qualifies10CrProviso ? 'Yes' : 'No', 'Sec 44AB(a) Proviso']);
  s15.addRow(['E', 'Applicable 44AB Turnover Limit (₹)', params.applicability.auditLimit44AB, '₹10 Cr if <=5% Cash else ₹1 Cr']);
  const vRow = s15.addRow(['F', 'Tax Audit Mandatory u/s 44AB?', params.applicability.sec44abRequired ? 'YES — FORM 3CB-3CD REQUIRED' : 'NO — EXEMPT', 'Auto Verdict']);
  vRow.eachCell((c) => styleCell(c, 'output'));
  s15.addRow(['G', 'Presumptive Profit u/s 44AD (6% Digital / 8% Cash)', params.applicability.presumptiveProfit44AD, 'Sec 44AD (Eligible Resident Firms only; 44ADA not for LLPs)']);
  s15.columns = [{ width: 12 }, { width: 46 }, { width: 28 }, { width: 44 }];

  // Formula Register Sheet
  const fr = wb.addWorksheet('Formula Register');
  fr.mergeCells('A1:E1');
  fr.getCell('A1').value = 'TAX AUDIT FORMULA REGISTER & CALCULATION METHODS (VERIFIED AGAINST REFERENCE PDF)';
  styleCell(fr.getCell('A1'), 'header');
  const frHdr = fr.addRow(['Worksheet', 'Cell Ref', 'Metric / Description', 'Excel Formula', 'Calculation Method Note']);
  frHdr.eachCell((c) => styleCell(c, 'sub'));
  FIRM_AUDIT_FORMULA_REGISTER.forEach((f) => {
    fr.addRow([f.sheet, f.cellRef, f.description, f.formula, f.methodNote]);
  });
  fr.columns = [{ width: 24 }, { width: 12 }, { width: 30 }, { width: 42 }, { width: 58 }];

  const buf = await wb.xlsx.writeBuffer();
  return buf as ArrayBuffer;
}

export async function exportFirmTaxAuditExcelJS(params: FirmTaxAuditExcelParams): Promise<void> {
  const buf = await buildFirmTaxAuditExcelJSBuffer(params);
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.clientCode}_Firm_Tax_Audit_Workbook_FY_${params.fy}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
