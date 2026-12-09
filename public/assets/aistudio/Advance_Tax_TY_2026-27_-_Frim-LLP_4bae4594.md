# Workbook: Advance_Tax_TY_2026-27_-_Frim-LLP.xlsx

Format: each line is `CELL | value` or, for formulas, `CELL | =FORMULA | cached result`. Rows are listed top to bottom; use these formulas to rebuild the same calculations in code.

## Sheet: Tax Computation  (range B1:E52, state: visible)
Merged: D8:E8, B31:E31, D6:E6, D7:E7, B3:B8, E47:E49, B52:E52, B44:E44, D5:E5, B39:E39, B11:E11, D4:E4, B24:E24, B47:B49, B1:E2, D3:E3, B46:E46

B1 | INCOME TAX COMPUTATION  |  Firm / LLP  |  FY 2026-27 (A.Y. 2027-28)
B3 | ENTITY DETAILS
C3 | Name of Firm / LLP
C4 | PAN
C5 | Registration No.
C6 | Address
C7 | Assessment Year
D7 | 2027-28
C8 | Financial Year
D8 | 2026-27
B10 | PARTICULARS
C10 | NOTES / REF
D10 | AMOUNT (₹)
E10 | TOTAL (₹)
B11 | SECTION A  –  COMPUTATION OF TOTAL INCOME
B12 | Business / Professional Income (Net Profit as per P&L)
C12 | ITR-5 / P&L
D12 | 0
B13 |   Add: Inadmissible Expenses (Sec 40/40A/43B etc.)
C13 | Sec 40/40A
D13 | 0
B14 |   Less: Deductions u/s 30–37 not claimed in books
C14 | Sec 30-37
D14 | 0
B15 | Income from Business / Profession
C15 | Auto
D15 | =D12+D13-D14 | 0
E15 | =D15 | 0
B16 | House Property Income (Net)
C16 | Sec 22-27
D16 | 0
B17 | Capital Gains – Short Term (15% / 30%)
C17 | Sec 111A/115AD
D17 | 0
B18 | Capital Gains – Long Term (20% / 12.5%)
C18 | Sec 112/112A
D18 | 0
B19 | Income from Other Sources
C19 | Sec 56
D19 | 0
B20 | Gross Total Income
C20 | Auto
E20 | =D15+D16+D17+D18+D19 | 0
B21 | Less: Deductions u/s 80G / 80GGA / 80GGB
C21 | Chap VI-A
D21 | 0
B22 | TOTAL INCOME (Rounded off u/s 288A)
C22 | Auto
E22 | =ROUND(E20-D21,-1) | 0
B24 | SECTION B  –  COMPUTATION OF TAX LIABILITY
B25 | Tax @ 30% on Total Income [Sec 2(31), Finance Act 2025]
C25 | Sec 2(31)
D25 | =E22*0.3 | 0
B26 | Surcharge @ 12% [Total Income > ₹1 Crore]
C26 | Sec 2(31)
D26 | =IF(E22>10000000,D25*0.12,0) | 0
E26 | =IF(E22>10000000,D25*0.12,0) | 0
B27 | Tax + Surcharge
C27 | Auto
D27 | =D25+D26 | 0
E27 | =D25+D26 | 0
B28 | Health & Education Cess @ 4%
C28 | Sec 2(11C)
D28 | =D27*0.04 | 0
B29 | TOTAL TAX (before MAT check)
C29 | Auto
E29 | =D27+D28 | 0
B31 | SECTION C  –  ALTERNATE MINIMUM TAX (Sec 115JC)
B32 | Adjusted Total Income (ATI = Total Income + Deductions u/s 80H-80RRB, 10AA etc.)
C32 | Sec 115JC
D32 | 0
B33 | AMT @ 18.5% on ATI
C33 | Sec 115JC
D33 | =D32*0.185 | 0
E33 | =D32*0.185 | 0
B34 | Surcharge on AMT @ 12% (if ATI > ₹1 Cr)
C34 | Sec 115JC
D34 | =IF(D32>10000000,D33*0.12,0) | 0
E34 | =IF(D32>10000000,D33*0.12,0) | 0
B35 | Cess @ 4% on AMT + Surcharge
C35 | Sec 115JE
D35 | =(D33+D34)*0.04 | 0
E35 | =(D33+D34)*0.04 | 0
B36 | Total AMT Liability
C36 | Auto
E36 | =D33+D34+D35 | 0
B37 | FINAL TAX LIABILITY (Higher of Normal Tax or AMT)
C37 | Sec 115JC
E37 | =MAX(E29,E36) | 0
B39 | SECTION D  –  TDS / TCS / ADVANCE TAX RECONCILIATION
B40 | TDS Deducted (as per Form 26AS / AIS)
C40 | Form 26AS
D40 | 0
B41 | TCS Collected (as per Form 26AS / AIS)
C41 | Form 26AS
D41 | 0
B42 | Net Tax Payable as Advance Tax
C42 | Auto
E42 | =E37-D40-D41 | 0
B43 | 90% of Net Advance Tax (234B threshold)
C43 | Sec 234B
E43 | =E42*0.9 | 0
B44 | ⚑  The Net Tax Payable (E42) above is automatically referenced in the Advance Tax Schedule sheet for quarter-wise computation.
B46 | SECTION E  –  SURCHARGE RATE QUICK REFERENCE (Firm / LLP)
B47 | Surcharge
C47 | Slab of Total Income
D47 | Rate of Surcharge
E47 | Notes
C48 | Up to ₹1,00,00,000
D48 | NIL
C49 | Above ₹1,00,00,000
D49 | 12%
C50 | Marginal Relief
D50 | Yes
B52 | Source: Finance Act 2025 | Income Tax Act 1961 | Applicable to Firms & LLPs for AY 2027-28

## Sheet: Advance Tax Schedule  (range B1:H50, state: visible)
Merged: B25:F25, G27:H27, G36:H36, G23:H23, B5:H5, B27:F27, B45:H45, G39:H39, B19:G19, B32:H32, B50:H50, B39:F39, G38:H38, E3:H3, B11:C11, G37:H37, B47:H47, G28:H28, B23:F23, B1:H2, B46:H46, G34:H34, B29:F29, B38:F38, G30:H30, B34:F34, G24:H24, B21:H21, G33:H33, B43:H43, B28:F28, B37:F37, B48:H48, B42:H42, B40:F40, G26:H26, G35:H35, B30:F30, G29:H29, B3:D3, B24:F24, B13:H13, B44:H44, B33:F33, G25:H25, B36:F36, G40:H40, B26:F26, B35:F35

B1 | ADVANCE TAX SCHEDULE  |  Firm / LLP  |  FY 2026-27 (A.Y. 2027-28)
B3 | Net Advance Tax Payable (from Tax Computation Sheet)
E3 | ='Tax Computation'!E42 | 0
B5 | PART 1  –  QUARTER-WISE ADVANCE TAX PAYMENT SCHEDULE
B6 | QUARTER
C6 | DUE DATE
D6 | CUMUL. % ⏎ REQUIRED
E6 | CUMUL. AMT ⏎ REQUIRED (₹)
F6 | AMOUNT PAID ⏎ IN QUARTER (₹)
G6 | CUMULATIVE ⏎ PAID (₹)
H6 | SHORTFALL / ⏎ (EXCESS) (₹)
B7 | Q1 – 1st Instalment
C7 | 15-Jun-2026
D7 | 0.15
E7 | =$E$3*D7 | 0
F7 | 0
G7 | =F7 | 0
H7 | =MAX(0,E7-G7) | 0
B8 | Q2 – 2nd Instalment
C8 | 15-Sep-2026
D8 | 0.45
E8 | =$E$3*D8 | 0
F8 | 0
G8 | =G7+F8 | 0
H8 | =MAX(0,E8-G8) | 0
B9 | Q3 – 3rd Instalment
C9 | 15-Dec-2026
D9 | 0.75
E9 | =$E$3*D9 | 0
F9 | 0
G9 | =G8+F9 | 0
H9 | =MAX(0,E9-G9) | 0
B10 | Q4 – 4th Instalment
C10 | 15-Mar-2027
D10 | 1
E10 | =$E$3*D10 | 0
F10 | 0
G10 | =G9+F10 | 0
H10 | =MAX(0,E10-G10) | 0
B11 | TOTAL ADVANCE TAX PAID
F11 | =SUM(F7:F10) | 0
G11 | =G10 | 0
B13 | PART 2  –  INTEREST U/S 234C (Deferment of Advance Tax Instalments)
B14 | QUARTER
C14 | REQUIRED ⏎ CUMUL. AMT (₹)
D14 | ACTUAL ⏎ CUMUL. PAID (₹)
E14 | SHORTFALL ⏎ (₹)
F14 | RATE
G14 | MONTHS
H14 | INTEREST ⏎ U/S 234C (₹)
B15 | Q1 (by 15-Jun-2026)
C15 | =E7 | 0
D15 | =G7 | 0
E15 | =MAX(0,C15-D15) | 0
F15 | 0.01
G15 | 3
H15 | =E15*F15*G15 | 0
B16 | Q2 (by 15-Sep-2026)
C16 | =E8 | 0
D16 | =G8 | 0
E16 | =MAX(0,C16-D16) | 0
F16 | 0.01
G16 | 3
H16 | =E16*F16*G16 | 0
B17 | Q3 (by 15-Dec-2026)
C17 | =E9 | 0
D17 | =G9 | 0
E17 | =MAX(0,C17-D17) | 0
F17 | 0.01
G17 | 3
H17 | =E17*F17*G17 | 0
B18 | Q4 (by 15-Mar-2027)
C18 | =E10 | 0
D18 | =G10 | 0
E18 | =MAX(0,C18-D18) | 0
F18 | 0.01
G18 | 1
H18 | =E18*F18*G18 | 0
B19 | TOTAL INTEREST U/S 234C
H19 | =SUM(H15:H18) | 0
B21 | PART 3  –  INTEREST U/S 234B (Shortfall in Advance Tax)
B22 | PARTICULARS
D22 | AMOUNT (₹)
B23 | Assessed Tax (= Final Tax Liability from Tax Computation)
G23 | ='Tax Computation'!E37 | 0
B24 | 90% of Assessed Tax (Threshold for Sec 234B)
G24 | =G23*0.9 | 0
B25 | Total Advance Tax Actually Paid (up to 31 Mar 2027)
G25 | =G11 | 0
B26 | Shortfall for 234B (Assessed Tax – Advance Tax Paid)
G26 | =MAX(0,G23-G25) | 0
B27 | Is Sec 234B Applicable? (Advance Tax < 90% of Assessed Tax)?
G27 | =IF(G25<G24,"YES – Interest Applicable","NO – Not Applicable") | NO – Not Applicable
B28 | Rate of Interest u/s 234B
G28 | =0.01 | 0.01
B29 | Number of Months (1 Apr 2027 to date of payment) — Enter Months
G29 | 0
B30 | INTEREST U/S 234B (= Shortfall × 1% × Months)
G30 | =IF(G25<G24,G26*G28*G29,0) | 0
B32 | PART 4  –  SUMMARY OF TAX & INTEREST LIABILITY
B33 | Final Tax Liability (Normal Tax or AMT, whichever higher)
G33 | ='Tax Computation'!E37 | 0
B34 | Less: TDS / TCS (Form 26AS / AIS)
G34 | ='Tax Computation'!D40+'Tax Computation'!D41 | 0
B35 | Net Advance Tax Payable
G35 | =$E$3 | 0
B36 | Total Advance Tax Actually Paid
G36 | =G11 | 0
B37 | Balance Tax Payable / (Refundable) [Self-Assessment]
G37 | =G35-G36 | 0
B38 | Add: Interest u/s 234C (Deferment)
G38 | =H19 | 0
B39 | Add: Interest u/s 234B (Shortfall)
G39 | =G30 | 0
B40 | TOTAL AMOUNT PAYABLE WITH RETURN (incl. Interest)
G40 | =G37+G38+G39 | 0
B42 | NOTES
B43 | 1. Enter actual advance tax paid in Column F (Rows 7-10) in the yellow-input cells (blue text).
B44 | 2. Enter number of months for Sec 234B in Part 3 (count from 1 Apr 2027 to date of payment).
B45 | 3. Sec 234C interest does NOT apply if shortfall is due to capital gains / casual income first becoming assessable in Q4.
B46 | 4. Surcharge @ 12% applies if Total Income exceeds ₹1,00,00,000. Marginal relief may apply.
B47 | 5. AMT u/s 115JC: Applicable where adjusted total income includes deductions u/s 80H to 80RRB, 10AA etc.
B48 | 6. All amounts in Indian Rupees (₹). Rounded as per Sec 288A / 288B of the Income Tax Act, 1961.
B50 | Source: Sec 207-219 (Advance Tax), Sec 234B, 234C, 115JC | Income Tax Act 1961 | Finance Act 2025

## Sheet: Cover  (range B1:D41, state: visible)
Merged: B5:D5, B1:D4, B14:D14, B41:D41, B35:D35, B30:D30, B21:D21, B7:D7

B1 | ADVANCE TAX CALCULATOR ⏎ Firm / LLP  |  Financial Year 2026-27 (A.Y. 2027-28)
B5 | Income Tax Act, 1961  |  Finance Act 2025  |  As Applicable to Firms & LLPs
B7 | TAX RATES APPLICABLE – FIRM / LLP
B8 | Income Tax
C8 | 30% on Total Income (flat rate – no slab)
B9 | Surcharge
C9 | 12% of Income Tax (where Total Income > ₹1 Crore)
B10 | Health & Education Cess
C10 | 4% on (Tax + Surcharge)
B11 | AMT (Section 115JC)
C11 | 18.5% of Adjusted Total Income (if applicable)
B12 | Rebate u/s 87A
C12 | NOT applicable to Firms / LLPs
B14 | ADVANCE TAX DUE DATES – FY 2026-27
B15 | Instalment
C15 | Due Date
D15 | Cumulative % of Advance Tax
B16 | 1st Instalment (Q1)
C16 | 15 June 2026
D16 | 15%
B17 | 2nd Instalment (Q2)
C17 | 15 September 2026
D17 | 45%
B18 | 3rd Instalment (Q3)
C18 | 15 December 2026
D18 | 75%
B19 | 4th Instalment (Q4)
C19 | 15 March 2027
D19 | 100%
B21 | INTEREST PROVISIONS
B22 | Section 234B
C22 | Shortfall in Advance Tax (< 90% of Assessed Tax paid by 31 Mar)
C23 | Interest @ 1% per month or part thereof from 1 Apr 2027
B24 | Section 234C
C24 | Deferment of individual instalments
B25 |   Q1 shortfall
C25 | 1% p.m. × 3 months × (15% of AT – Q1 paid)
B26 |   Q2 shortfall
C26 | 1% p.m. × 3 months × (45% of AT – Cumul paid up to Q2)
B27 |   Q3 shortfall
C27 | 1% p.m. × 3 months × (75% of AT – Cumul paid up to Q3)
B28 |   Q4 shortfall
C28 | 1% p.m. × 1 month  × (100% of AT – Cumul paid up to Q4)
B30 | WORKSHEET GUIDE
B31 | Sheet
C31 | Purpose
D31 | Action Required
B32 | Tax Computation
C32 | Compute tax liability on total income
D32 | Enter income & TDS details
B33 | Advance Tax Schedule
C33 | Quarter-wise payments & interest
D33 | Enter actual payments made
B35 | COLOR GUIDE
B36 | Blue text
C36 | Input cells – enter your data here
B37 | Black text
C37 | Formulas – auto-calculated
B38 | Green text
C38 | Cross-sheet links
B39 | Yellow background
C39 | Cells requiring your attention
B41 | Prepared as per provisions of Income Tax Act, 1961 & Finance Act 2025 | FY 2026-27 (A.Y. 2027-28)
