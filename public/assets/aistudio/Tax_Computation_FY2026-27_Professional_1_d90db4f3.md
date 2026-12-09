# Workbook: Tax_Computation_FY2026-27_Professional_1.xlsx

Format: each line is `CELL | value` or, for formulas, `CELL | =FORMULA | cached result`. Rows are listed top to bottom; use these formulas to rebuild the same calculations in code.

## Sheet: Dashboard  (range A1:G54, state: visible)
Merged: A24:B24, A15:B15, A35:D35, E33:F33, A38:G38, A42:G42, E6:G6, E35:F35, A13:G13, A16:B16, E36:G36, E29:F29, E27:G27, E28:F28, A18:B18, E31:F31, A36:D36, A45:G45, E34:F34, A21:B21, E30:F30, A54:G54, A14:B14, A25:G25, A23:B23, A17:B17, A22:B22, A20:B20, A27:D27, E32:F32, A3:G3, A19:B19, A6:C6, A2:G2, A5:G5

A2 | 📊  INCOME TAX DASHBOARD  —  FY 2026-27  |  AY 2027-28  |  IT Act 2025
A3 |   🟡 Yellow cells in source sheets = Input   🟢 Teal = Auto-calculated   All values auto-update when you fill data in the 4 source sheets
A5 |   👤  ASSESSEE PROFILE
A6 |    Personal Particulars
E6 |    Residential Status & Filing Info
B7 | Assessee Name
C7 | ='Assessee Details'!D7 | None
E7 | Residential Status
F7 | ='Assessee Details'!D25 | None
B8 | PAN Number
C8 | ='Assessee Details'!D11 | None
E8 | Taxability Scope
F8 | ='Assessee Details'!D26 | None
B9 | Date of Birth
C9 | ='Assessee Details'!D8 | None
E9 | Age Category
F9 | ='Assessee Details'!D10 | None
B10 | Age (as on 31-Mar-2027)
C10 | ='Assessee Details'!D9 | None
E10 | Assessee Status
F10 | ='Assessee Details'!D13 | None
B11 | Tax Year
C11 | ='Assessee Details'!D14 | None
E11 | Filing Type
F11 | ='Assessee Details'!D15 | None
A13 |   🧮  TAX COMPUTATION SUMMARY  (FY 2026-27)
A14 |   Particulars
C14 | New Regime (₹)
E14 | Old Regime (₹)
F14 | Difference (₹)
A15 |   Gross Total Income (GTI)
C15 | ='Tax Computation'!E68 | None
E15 | ='Tax Computation'!H68 | None
F15 | ='Tax Computation'!H68-'Tax Computation'!E68 | None
A16 |   Less: Chapter VI-A Deductions
C16 | ='Tax Computation'!E77 | None
E16 | ='Tax Computation'!H77 | None
F16 | ='Tax Computation'!H77-'Tax Computation'!E77 | None
A17 |   Total Taxable Income (TTI)
C17 | ='Tax Computation'!E79 | None
E17 | ='Tax Computation'!H79 | None
F17 | ='Tax Computation'!H79-'Tax Computation'!E79 | None
A18 |   Tax on Normal Income (before rebate)
C18 | ='Tax Computation'!E88 | None
E18 | ='Tax Computation'!H88 | None
F18 | ='Tax Computation'!H88-'Tax Computation'!E88 | None
A19 |   Less: Rebate u/s 87A
C19 | ='Tax Computation'!E98 | None
E19 | ='Tax Computation'!H98 | None
F19 | ='Tax Computation'!H98-'Tax Computation'!E98 | None
A20 |   Tax on Special Rate Incomes
C20 | ='Tax Computation'!E96 | None
E20 | ='Tax Computation'!H96 | None
F20 | ='Tax Computation'!H96-'Tax Computation'!E96 | None
A21 |   Health & Education Cess (4%)
C21 | ='Tax Computation'!E103 | None
E21 | ='Tax Computation'!H103 | None
F21 | ='Tax Computation'!H103-'Tax Computation'!E103 | None
A22 |   ★ TOTAL TAX LIABILITY (incl. Cess)
C22 | ='Tax Computation'!E104 | None
E22 | ='Tax Computation'!H104 | None
F22 | ='Tax Computation'!H104-'Tax Computation'!E104 | None
A23 |   Effective Tax Rate
C23 | ='Tax Computation'!E105 | None
E23 | ='Tax Computation'!H105 | None
A24 |    Effective Tax Rate
C24 | ='Tax Computation'!E106 | None
E24 | ='Tax Computation'!H106 | None
F24 | ='Tax Computation'!H106-'Tax Computation'!E106 | None
A25 | =IF('Tax Computation'!E104<'Tax Computation'!H104,"✅  RECOMMENDED: NEW REGIME saves ₹"&TEXT(ABS('Tax Computation'!H104-'Tax Computation'!E104),"#,##0")&" vs Old Regime","✅  RECOMMENDED: OLD REGIME saves ₹"&TEXT(ABS('Tax Computation'!E104-'Tax Computation'!H104),"#,##0")&" vs New Regime") | None
A27 |   📊  TAX PAYABLE / REFUND SUMMARY  (FY 2026-27)
E27 |    📋  TDS CREDIT (26AS / AIS)
A28 |   Particulars
B28 | New Regime (₹)
C28 | Old Regime (₹)
E28 |   Particulars
G28 | Amount (₹)
A29 |   Total Tax Liability (incl. Cess)
B29 | ='Tax Computation'!E104 | None
C29 | ='Tax Computation'!H104 | None
E29 |   TDS as per Form 26AS / AIS
G29 | ='TDS Credit - 26AS'!J31 | None
A30 |   Less: TDS / TCS as per Form 26AS
B30 | ='TDS Credit - 26AS'!J31 | None
C30 | ='TDS Credit - 26AS'!J31 | None
E30 |   TDS as per Books / Form 16
G30 | ='TDS Credit - 26AS'!K31 | None
A31 |   Less: Advance Tax Paid (Q1–Q4)
B31 | ='Tax Computation'!E126 | None
C31 | ='Tax Computation'!E126 | None
E31 |   Difference (26AS vs Books)
G31 | ='TDS Credit - 26AS'!L31 | None
A32 |   Less: Self-Assessment Tax Paid
B32 | ='Tax Computation'!E148 | None
C32 | ='Tax Computation'!E148 | None
E32 |   Advance Tax Paid (cumulative)
G32 | ='Tax Computation'!E126 | None
A33 |   Add: Interest u/s 234A + 234B + 234C
B33 | ='Tax Computation'!E141 | None
C33 | ='Tax Computation'!H141 | None
E33 |   Self-Assessment Tax Paid
G33 | ='Tax Computation'!E148 | None
A34 |   ★  NET TAX PAYABLE / (REFUND DUE)
B34 | ='Tax Computation'!E156 | None
C34 | ='Tax Computation'!H156 | None
E34 |   Total Tax Credits (TDS + AT + SAT)
G34 | ='TDS Credit - 26AS'!J31+'Tax Computation'!E126+'Tax Computation'!E148 | None
A35 | ='Tax Computation'!C157 | None
E35 |   Total Tax Liability (New Regime)
G35 | ='Tax Computation'!E104 | None
A36 | ='Tax Computation'!E108 | None
E36 | =IF('TDS Credit - 26AS'!L31=0,"✅  All TDS entries MATCHED","⚠  Mismatch — check 26AS sheet") | None
A38 |   🗂  QUICK NAVIGATION — Click to jump to any sheet
B39 |   1️⃣  Assessee Details
C39 |   2️⃣  Tax Computation
E39 |   3️⃣  Advance Tax
F39 |   4️⃣  TDS Credit - 26AS
B40 |   5️⃣  Foreign Tax Credit
C40 |   6️⃣  Foreign Assets & Income
E40 |   7️⃣  Quick Comparison
F40 |   8️⃣  Quick Reference
A42 |   ⚠  This dashboard updates automatically when you enter data in the source sheets. Enter all inputs in yellow cells only. | IT Act 2025 | FY 2026-27 (AY 2027-28)
A45 |   🌐  NON-RESIDENT TAX SUMMARY  —  NR Provisions Auto-active when Residential Status = NR
A46 |   Particulars
C46 | NR Amount (₹)
E46 | Section
F46 | Remarks
A47 |   Residential Status
C47 | ='Assessee Details'!D25 | None
E47 | Sec 6
F47 | Auto from Assessee Details — NR / RNOR / ROR
A48 |   Taxability Scope
C48 | ='Assessee Details'!D26 | None
E48 | Sec 5(2)
F48 | NR = India-source income only
A49 |   Total India-Sourced Income (NR)
C49 | ='Tax Computation'!E177 | None
E49 | Sec 5(2)
F49 | Auto-summed from NR income section
A50 |   Total NR Tax (Special Rates — Sec 115A/115E)
C50 | ='Tax Computation'!G209 | None
E50 | Sec 115A/115E
F50 | 20%/10% flat on investment income/LTCG
A51 |   Surcharge on NR Tax
C51 | ='Tax Computation'!G210 | None
E51 | Sec 2(37A)
F51 | Same surcharge schedule as residents
A52 |   Cess on NR Tax (4%)
C52 | ='Tax Computation'!G211 | None
E52 | Sec 2(37A)
F52 | 4% H&E Cess
A53 |   ★ TOTAL NR TAX LIABILITY (incl. Cess)
C53 | ='Tax Computation'!G212 | None
E53 | Sec 115A + 115E
F53 | Complete NR tax outgo
A54 |   ⚠  NR KEY: No Sec 87A rebate | No age-based exemption | No Chapter VI-A on 115A income | Sec 195 TDS mandatory | DTAA may reduce withholding rates | TRC + Form 10F required for DTAA benefit

## Sheet: Assessee Details  (range A1:H65, state: visible)
Merged: E45:H45, E26:H26, C40:H40, E7:H7, E25:H25, B5:H5, E32:H32, E37:H37, B62:H65, E22:H22, B41:H41, E43:H43, E12:H12, B4:H4, E21:H21, E33:H33, B3:H3, E24:H24, E42:H42, E14:H14, E23:H23, E39:H39, B27:H27, B18:H18, E8:H8, E35:H35, E20:H20, E44:H44, E38:H38, E29:H29, B2:H2, E19:H19, E10:H10, E13:H13, B55:C55, E9:H9, B17:H17, E31:H31, E34:H34, E6:H6, E30:H30, E46:H46, E15:H15, E11:H11, B28:H28, E36:H36
Dropdowns/validation: D13 list "Individual,HUF,AOP / BOI,Firm / LLP,Company"; D15 list "Original Return,Revised Return,Belated Return,Updated Return (ITR-U)"; D23:D24 list "Yes,No"

B2 | ASSESSEE DETAILS  |  Income Tax Act 2025  |  FY 2026-27 (AY 2027-28)
B3 | Personal particulars, Residential Status & Address — Cross-referenced across all computation sheets
B4 |    🔵 Yellow cells = Input (enter your data)   🟢 Teal cells = Auto-calculated   All amounts in Indian Rupees (₹)
B5 | SECTION A — PERSONAL PARTICULARS
B6 | Ref
C6 | Field
D6 | Details / Value
E6 | Notes
B7 | A.1
C7 | Assessee Full Name
E7 | Enter name exactly as on PAN Card
B8 | A.2
C8 | Date of Birth
E8 | Format: DD-MMM-YYYY  |  Age auto-calculates from this
B9 | A.3
C9 | Age as on 31-Mar-2027 (last day of FY 2026-27)
D9 | =IF(D8="","—  (Enter DOB above)",DATEDIF(D8,DATE(2028,3,31),"Y")&" years") | None
E9 | Auto-calculated from DOB above. Drives Old Regime age-based slab selection.
B10 | A.4
C10 | Age Category (drives Old Regime tax slabs)
D10 | =IF(D8="","—  (Enter DOB above)",IF(IFERROR(DATEDIF(D8,DATE(2028,3,31),"Y"),0)>=80,"Super Senior Citizen (80+ yrs)",IF(IFERROR(DATEDIF(D8,DATE(2028,3,31),"Y"),0)>=60,"Senior Citizen (60-79 yrs)","Individual (Below 60 yrs)"))) | None
E10 | Below 60 = standard slabs | Senior (60–79) = ₹3L exemption | Super Senior (80+) = ₹5L exemption
B11 | A.5
C11 | PAN Number (Permanent Account Number)
E11 | 10-character alphanumeric — mandatory for filing
B12 | A.6
C12 | Aadhaar Number (12-digit)
E12 | Mandatory for e-filing (exempt if NRI with valid RNOR/NR status)
B13 | A.7
C13 | Status of Assessee
D13 | Individual
E13 | Select: Individual / HUF / AOP / BOI / Firm / LLP / Company
B14 | A.8
C14 | Previous Year (Tax Year)
D14 | 2026-27
E14 | FY 2026-27  |  Assessment Year: 2027-28
B15 | A.9
C15 | Filing Type
D15 | Original Return
E15 | Original / Revised / Belated / Updated (ITR-U)
B17 | SECTION B — DETERMINATION OF RESIDENTIAL STATUS  [Section 6, IT Act 1961]
B18 | How to determine: A person is RESIDENT if: (i) ≥ 182 days in India in FY, OR (ii) ≥ 60 days in FY AND ≥ 365 days in preceding 4 FYs. Exception: Indian citizens going abroad for employment / crew of Indian ships use only condition (i). RNOR if NR in 9 of 10 preceding FYs OR ≤ 729 days in preceding 7 FYs.
B19 | Ref
C19 | Input Criteria
D19 | Your Answer
E19 | Remarks
B20 | B.1
C20 | No. of days stayed in India during FY 2026-27
D20 | 0
E20 | Count actual days physically present in India (1 Apr 2026 – 31 Mar 2027). Max = 365.
B21 | B.2
C21 | Total days in India during preceding 4 FYs (FY 2022-23 + 2023-24 + 2024-25 + 2025-26)
D21 | 0
E21 | Sum of actual days in India in each of the 4 preceding previous years.
B22 | B.3
C22 | Total days in India during preceding 4 FYs (FY 2022-23 + 2023-24 + 2024-25 + 2025-26)
D22 | 0
E22 | Sum of actual days in India in each of the 4 preceding previous years (FY 2022-23 to 2025-26).
B23 | B.4
C23 | Total days in India during preceding 7 FYs (FY 2019-20 to 2025-26)
D23 | No
E23 | Needed to determine RNOR status (≤ 729 days = RNOR). Sum of FY 2019-20 to 2025-26 (7 FYs).
B24 | B.5
C24 | Were you Non-Resident in 9 out of the preceding 10 Previous Years?
D24 | No
E24 | If YES → qualifies for RNOR status (taxed only on India-sourced income).
B25 | ★
C25 | AUTO-DETERMINED: RESIDENTIAL STATUS
D25 | =IF(OR(D20>=182,AND(D20>=60,D21>=365,D23="No")),IF(OR(D24="Yes",D22<=729),"RNOR — Resident but Not Ordinarily Resident","ROR — Resident and Ordinarily Resident"),"NR — Non-Resident") | None
E25 | ROR → World-wide income taxable in India. RNOR → India income + India-controlled foreign business. NR → India-sourced income only.
C26 | Taxability Scope
D26 | =IF(D25="ROR — Resident and Ordinarily Resident","Global income taxable in India (all foreign income + Indian income)",IF(D25="RNOR — Resident but Not Ordinarily Resident","India-sourced income + Income from business/profession set up in India","Only India-sourced income taxable in India")) | None
E26 | Sec 6(1) & 6(6), Income Tax Act, 1961
B27 | SECTION B-NR — ADDITIONAL DETAILS FOR NON-RESIDENT (NR) ASSESSEES  [Sec 115A–115I, 115D–115G, IT Act 1961]
B28 |   ℹ  Complete ONLY if Residential Status (above) = 'NR — Non-Resident'. NR is taxed ONLY on India-sourced income. Special rates apply u/s 115A, 115C–115I, 115E. Aadhaar not mandatory for genuine NR. Deemed resident rule (Sec 6(1A)) applies to Indian citizens with nil tax abroad.
B29 | Ref
C29 | NR Criteria / Field
D29 | Your Answer
E29 | Section / Remarks
B30 | B.NR1
C30 | Nature of NR Stay / Employment Status
D30 | NRI — Employment abroad
E30 | Select: NRI — Employment abroad | NRI — Business abroad | NRI — Seafarer/Ship crew | Deemed NR (Sec 6(1A)) | Foreign national in India | Other NR
B31 | B.NR2
C31 | Country of Residence (current tax year)
E31 | Enter full country name. Required to identify applicable DTAA.
B32 | B.NR3
C32 | Did Indian income include interest on NRE/FCNR(B) accounts?
D32 | No
E32 | NRE/FCNR(B) interest is EXEMPT from Indian tax [Sec 10(4)]. Enter Yes/No.
B33 | B.NR4
C33 | Did Indian income include investment income from foreign-currency assets? [Sec 115A]
D33 | No
E33 | Enter Yes if you have: dividends from Indian cos. paid in FC, interest on bonds/securities in FC, or royalty/technical fees from Govt / Indian concern under approved agreements.
B34 | B.NR5
C34 | Do you have long-term capital gains on foreign-currency assets? [Sec 115A/115E]
D34 | No
E34 | LTCG on shares/debentures of Indian company acquired in foreign currency or LTCG on GDRs/ADRs — taxable @ 10% without indexation benefit [Sec 115A(1)(b), 115E].
B35 | B.NR6
C35 | Are you a Non-Resident Indian (NRI) eligible for Chapter XII-A? [Sec 115C–115I]
D35 | =IF(D30="NRI — Employment abroad","Yes — Chapter XII-A applicable",IF(D30="NRI — Business abroad","Yes — Chapter XII-A applicable",IF(D30="NRI — Seafarer/Ship crew","Yes — Chapter XII-A applicable","No — Normal NR provisions apply"))) | None
E35 | Chapter XII-A (Sec 115C–115I) applies to NRIs (Indian citizens or PIOs) with investment income. Concessional rates, no Chapter VI-A deductions, no return required if tax fully withheld.
B36 | B.NR7
C36 | Aadhaar Mandatory? (NR exemption u/s 139AA Proviso)
D36 | =IF(OR(D25="NR — Non-Resident",D25="RNOR — Resident but Not Ordinarily Resident"),"Exempt — Aadhaar not mandatory for NR/RNOR","Mandatory — must be linked with PAN") | None
E36 | NR/RNOR assessees are exempt from Aadhaar-PAN linking requirement. [Sec 139AA Proviso, IT Act 1961 | CBDT Circular No. 7/2022]
B37 | B.NR8
C37 | Deemed Resident — Sec 6(1A) applicable?
D37 | =IF(AND(D25="NR — Non-Resident",D30="NRI — Employment abroad"),"Check: If nil/no tax in country of residence → Deemed Resident [Sec 6(1A)]","Not applicable") | None
E37 | Sec 6(1A) introduced via Finance Act 2020: Indian citizen (not liable to tax in any other country / territory) → deemed resident. Taxed as RNOR (India-source + India-controlled business income).
B38 | B.NR9
C38 | ITR Form to be Filed
D38 | =IF(D25="NR — Non-Resident","ITR-2 (or ITR-3 if business income) — NR cannot file ITR-1",IF(D25="RNOR — Resident but Not Ordinarily Resident","ITR-2 or ITR-3 — RNOR cannot file ITR-1","ITR-1 / ITR-2 / ITR-3 depending on income type")) | None
E38 | NR / RNOR cannot use ITR-1 (Sahaj). Must use ITR-2 (no business income) or ITR-3 (business income). Schedule FSI, Schedule FA and Schedule TR mandatory.
B39 | B.NR10
C39 | Return Filing Exemption u/s 115G applicable?
D39 | =IF(AND(D35="Yes",OR(D36="Yes — Chapter XII-A applicable",ISNUMBER(SEARCH("Chapter XII-A",D36)))),"Possibly Exempt — verify: income only investment income + LTCG, tax fully withheld at source","Not applicable — return must be filed") | None
E39 | Sec 115G: NRI need NOT file return IF: (i) only investment income + LTCG under Chapter XII-A, AND (ii) TDS fully covers tax liability. If any other India income exists → return is mandatory.
B40 | ⚠  NR KEY REMINDERS:
C40 | (1) NR taxed ONLY on India-sourced income [Sec 5(2)].  (2) Sec 115A special rates override normal slab rates on investment income.  (3) No Chapter VI-A deductions (80C–80U) allowed against income taxable u/s 115A.  (4) Sec 87A rebate NOT available to NR assessees [Sec 87A — 'resident individual' only].  (5) Surcharge and 4% cess still applicable.  (6) DTAA may provide lower withholding rates — check country-specific treaty.
B42 | SECTION C — RESIDENCE ADDRESS  (for ITR filing)
B43 | Ref
C43 | Field
D43 | Enter Details
E43 | Instructions
B44 | C.1
C44 | Flat / Door / Block No.
E44 | Residential / Registered address
B45 | C.2
C45 | Name of Premises / Building / Village
E45 | As applicable
B46 | C.3
C46 | Road / Street / Post Office
E46 | Enter full street name
B47 | C.4
C47 | Area / Locality
E47 | Neighbourhood / Colony / Layout
B48 | C.5
C48 | District
E48 | District Name
B49 | C.6
C49 | State
E49 | As per ITR dropdown — State/Union Territory
B50 | C.7
C50 | PIN Code
E50 | 6-digit postal code
B51 | C.8
C51 | Country
E51 | India (or country of residence for NR/RNOR)
B52 | C.9
C52 | Email Address
E52 | Active email — used for e-filing OTP
B53 | C.10
C53 | Mobile / Phone Number
E53 | 10-digit mobile — used for e-filing verification
B55 | SECTION D — BANK ACCOUNT FOR REFUND  [Mandatory for claiming refund]
B56 | Ref
C56 | Field
D56 | Enter Details
E56 | Instructions
B57 | D.1
C57 | Bank Name
E57 | Bank where account is held
B58 | D.2
C58 | Account Number (Savings / Current)
E58 | As per bank records — for ECS refund
B59 | D.3
C59 | IFSC Code
E59 | 11-character IFSC — mandatory for refund
B60 | D.4
C60 | Account Type
E60 | Select: Savings / Current / NRE / NRO
B62 | IMPORTANT: All details in this sheet cross-reference to the Tax Computation sheet. Age Category (A.4) automatically adjusts Old Regime tax slabs. Residential Status (B.★) determines taxability of foreign income. Ensure all yellow input cells are filled before computing tax.

## Sheet: Tax Computation  (range A1:I237, state: visible)
Merged: C36:I36, E235:I235, C150:I150, B109:I109, C8:I8, B3:I3, B199:I199, C67:I67, E234:I234, B214:I214, E231:I231, C69:I69, C18:I18, H6:I6, C78:I78, B2:I2, E236:I236, B229:I229, E230:I230, C62:I62, C108:I108, B6:B7, B166:I166, B179:I179, C89:I89, C97:I97, E6:F6, E232:I232, C26:I26, C128:I128, C35:I35, B4:I4, C143:I143, C54:I54, C47:I47, C120:I120, C55:I55, E237:I237, C44:I44, C9:I9, C80:I80, B164:I164, B51:I51, C43:I43, B160:I160, E233:I233, B189:I189, C6:C7, B110:I110, B163:I163, C27:I27, B221:I221

B2 | INCOME TAX COMPUTATION STATEMENT — FY 2026-27  |  Income Tax Act 2025
B3 | All 5 Heads of Income  |  New Regime (Sec 202) vs Old Regime  |  Effective 1 April 2026
B4 |    🔵 Blue cells = Input (edit these)   ⚫ Black cells = Formulas   Source: IT Act 2025 — Sec 16–19 (Salaries), 20–24 (HP), 26–34 (PGBP), 67–76 (CG), 100–109 (OS), 202 (New Regime)
B6 | Ref
C6 | Particulars
E6 | NEW REGIME  (Default — Section 202)
H6 | OLD REGIME  (Optional — Opt-in required)
E7 | Amount (₹)
F7 | Notes / Section (IT Act 1961)
H7 | Amount (₹)
I7 | Notes / Section (IT Act 1961)
B8 | S.1
C8 |   HEAD 1 — INCOME FROM SALARIES  [Sec 14(a) | Sec 15–17, IT Act 1961]
C9 |      Gross Salary Components
B10 | 16(a)
C10 |      Basic Salary + DA (≥50% of CTC per Labour Code)
E10 | 0
F10 | ≥50% CTC — Labour Code, Nov 2024
H10 | 0
I10 | Same — Labour Code applies
B11 | 16(b)
C11 |      HRA Received
E11 | =E10*0.4 | None
F11 | 40% of Basic (typical)
H11 | =H10*0.4 | None
I11 | 40% of Basic
B12 | 16(c)
C12 |      Special Allowance
E12 | 0
F12 | Edit as applicable
H12 | 0
I12 | Edit as applicable
B13 | 16(d)
C13 |      Leave Travel Allowance (LTA)
E13 | 0
F13 | Edit as applicable
H13 | 0
I13 | Edit as applicable
B14 | 16(e)
C14 |      Bonus / Performance Pay
E14 | 0
F14 | Fully taxable
H14 | 0
I14 | Fully taxable
B15 | 16(f)
C15 |      Perquisites (Car/ESOP/Accommodation etc.)
E15 | 0
F15 | Valued as per IT Rules, 1962
H15 | 0
I15 | Valued as per IT Rules, 1962
B16 | 16(g)
C16 |      Other Salary Income
E16 | 0
F16 | Commission, Leave encashment etc.
H16 | 0
I16 | Leave encashment exempt up to limits
C17 |   GROSS SALARY
E17 | =E10+E11+E12+E13+E14+E15+E16 | None
H17 | =H10+H11+H12+H13+H14+H15+H16 | None
C18 |      Less: Exemptions & Standard Deduction (Sec 16(ia))
B19 | Sch.II
C19 |      Less: HRA Exemption u/s 10(13A)
E19 | 0
F19 | N/A — Not available in New Regime
H19 | =MIN(H11,H10*0.5,MAX(0,180000-H10*0.1)) | None
I19 | Min(Actual HRA, 50% Basic, Rent-10%Basic) [Sch.II, IT Act 1961]
B20 | Sch.II
C20 |      Less: LTA Exemption
E20 | 0
F20 | N/A — New Regime
H20 | =MIN(H13,25000) | None
I20 | Up to actual LTA [Sec 10(5)]
B21 | Sch.II
C21 |      Less: Children's Education Allowance
E21 | 0
F21 | N/A — New Regime
H21 | 0
I21 | ₹3,000/child/month × 2 children [IT Act 1961]
B22 | Sch.II
C22 |      Less: Hostel Allowance
E22 | 0
F22 | N/A — New Regime
H22 | 0
I22 | ₹9,000/child/month × 2 children [IT Act 1961]
B23 | Sec 19
C23 |      Less: Standard Deduction
E23 | 75000
F23 | ₹75,000 — Sec 19, IT Act 2025
H23 | 50000
I23 | ₹50,000 [Sec 19, IT Act 2025]
B24 | Sec 19
C24 |      Less: Professional Tax
E24 | 0
F24 | N/A — New Regime
H24 | 2500
I24 | Max ₹2,400 p.a.
C25 |   NET INCOME FROM SALARIES (A)
E25 | =MAX(0,E17-E19-E20-E21-E22-E23-E24) | None
H25 | =MAX(0,H17-H19-H20-H21-H22-H23-H24) | None
B26 | S.2
C26 |   HEAD 2 — INCOME FROM HOUSE PROPERTY  [Sec 14(b) | Sec 22–27, IT Act 1961]
C27 |      Property Details
B28 | Sec 20
C28 |      Gross Annual Rent Received / Receivable
E28 | 0
F28 | Enter annual rent received
H28 | 0
I28 | Enter annual rent received
B29 | Sec 21
C29 |      Less: Municipal Tax Paid
E29 | 0
F29 | Actual taxes paid to local body
H29 | 0
I29 | Actual taxes paid to local body
B30 | Sec 21
C30 |      Net Annual Value (NAV)
E30 | =MAX(0,E28-E29) | None
H30 | =MAX(0,H28-H29) | None
B31 | Sec 22
C31 |      Less: Standard Deduction @ 30% of NAV
E31 | =E30*0.3 | None
F31 | 30% of NAV [Sec 24, IT Act 1961]
H31 | =H30*0.3 | None
I31 | 30% of NAV [Sec 24, IT Act 1961]
B32 | Sec 22
C32 |      Less: Home Loan Interest (Let-out)
E32 | 0
F32 | Actual interest paid (no limit for let-out)
H32 | 0
I32 | Actual interest — no limit for let-out
B33 | Sec 22
C33 |      Less: Home Loan Interest (Self-occupied)
E33 | 0
F33 | N/A — New Regime (let-out only)
H33 | 0
I33 | Max ₹2,00,000 [Sec 24, IT Act 1961]
C34 |   NET INCOME FROM HOUSE PROPERTY (B)
E34 | =E30-E31-E32-E33 | None
H34 | =H30-H31-H32-H33 | None
B35 | S.3
C35 |   HEAD 3 — PROFITS & GAINS OF BUSINESS / PROFESSION  [Sec 14(c) | Sec 28–44, IT Act 1961]
C36 |      Business / Professional Income
B37 | Sec 26
C37 |      Gross Revenue / Turnover from Business
E37 | 0
F37 | Enter total business receipts
H37 | 0
I37 | Enter total business receipts
B38 | Sec 32
C38 |      Less: Allowable Business Expenses
E38 | 0
F38 | Rent, salaries, utilities, etc.
H38 | 0
I38 | Rent, salaries, utilities, etc.
B39 | Sec 33
C39 |      Less: Depreciation
E39 | 0
F39 | As per IT Act 1961 Schedule
H39 | 0
I39 | As per IT Act 1961 Schedule
B40 | Sec 34
C40 |      Less: Other Deductions (Sec 34)
E40 | 0
F40 | R&D, scientific research etc.
H40 | 0
I40 | R&D, scientific research etc.
B41 | Sec 58
C41 |      Presumptive Income [Sec 44AD/44ADA]
E41 | 0
F41 | 8%/6% of turnover (if applicable)
H41 | 0
I41 | 8%/6% of turnover (if applicable)
C42 |   NET INCOME FROM BUSINESS / PROFESSION (C)
E42 | =MAX(0,E37-E38-E39-E40+E41) | None
H42 | =MAX(0,H37-H38-H39-H40+H41) | None
B43 | S.4
C43 |   HEAD 4 — CAPITAL GAINS  [Sec 14(d) | Sec 45–55A, IT Act 1961]  ★ SPECIAL RATES
C44 |      Short-Term Capital Gains (STCG)
B45 | Sec 111A
C45 |      STCG — Listed Equity Shares / Equity MFs (STT paid)
F45 | ★ Special Rate: 20% flat (no slab)
H45 | 0
I45 | ★ Special Rate: 20% flat (no slab)
B46 | Sec 67
C46 |      STCG — Other Assets (Debt MF, Gold, Property held <24m)
E46 | 0
F46 | At slab rates (new regime slabs apply)
H46 | 0
I46 | At old regime slab rates
C47 |      Long-Term Capital Gains (LTCG)
B48 | Sec 112A
C48 |      LTCG — Listed Equity Shares / Equity MFs (held >12m)
E48 | 0
F48 | ★ Special Rate: 12.5% on (LTCG − ₹1,25,000 exemption)
H48 | 0
I48 | ★ Same: 12.5% on (LTCG − ₹1,25,000)
B49 | Sec 74
C49 |      LTCG — Immovable Property (held >24m, after 23 Jul 2024)
E49 | 0
F49 | ★ Special Rate: 12.5% (no indexation from 23-Jul-24)
H49 | 0
I49 | ★ 12.5% or 20%+indexation (pre 23-Jul-24 option)
B50 | Sec 74
C50 |      LTCG — Other Assets (Bonds, Gold, Unlisted shares)
E50 | 0
F50 | ★ Special Rate: 12.5% (w/o indexation)
H50 | 0
I50 | ★ Special Rate: 12.5% (w/o indexation)
B51 |   ⚠️  Capital Gains are taxed at SPECIAL RATES — NOT added to normal taxable income. Tax on CG is computed separately on the "Special Tax Rates" sheet. See Sheet 2 for full calculation.
C52 |      Capital Gains chargeable at SLAB RATE (STCG-Other)
E52 | =E46 | None
F52 | Added to normal income (slab rates)
H52 | =H46 | None
I52 | Added to normal income (old slab rates)
C53 |   NET CAPITAL GAINS AT SLAB RATE (D)  [Special rate CG → Sheet 2]
E53 | =E52 | None
H53 | =H52 | None
B54 | S.5
C54 |   HEAD 5 — INCOME FROM OTHER SOURCES  [Sec 14(e) | Sec 56–59, IT Act 1961]
C55 |      Income at Normal Slab Rates
B56 | Sec 100
C56 |      Interest — Savings Bank Account
E56 | 0
F56 | Add actual interest earned
H56 | 0
I56 | Add actual interest earned
B57 | Sec 100
C57 |      Interest — Fixed Deposits / Bonds / Debentures
E57 | 0
F57 | Fully taxable
H57 | 0
I57 | Fully taxable
B58 | Sec 100
C58 |      Dividends (Indian Companies)
E58 | 0
F58 | Taxable at slab rates [Sec 56]
H58 | 0
I58 | Taxable at slab rates
B59 | Sec 102
C59 |      Gifts Received (taxable)
E59 | 0
F59 | Gifts > ₹50,000 in a year are taxable
H59 | 0
I59 | Gifts > ₹50,000 are taxable
B60 | Sec 100
C60 |      Family Pension (1/3rd or ₹25K deductible in old)
E60 | 0
F60 | Enter gross family pension
H60 | 0
I60 | Enter gross family pension
B61 | Sec 100
C61 |      Any Other Income from Other Sources
E61 | 0
F61 | Enter all other income
H61 | 0
I61 | Enter all other income
C62 |      Income at Special Rates (Sec 115BB/115BBH) ★
B63 | Sec 115BB/115BBH
C63 |      Lottery / Gambling / Game Show Winnings
E63 | 0
F63 | ★ Special: 30% flat (+ 4% cess). No rebate 87A.
H63 | 0
I63 | ★ Special: 30% flat (+ 4% cess). No rebate 87A.
B64 | Sec 115BB/115BBH
C64 |      VDA / Crypto / NFT Gains
E64 | 0
F64 | ★ Special: 30% flat. 1% TDS on buyer. No loss set-off.
H64 | 0
I64 | ★ Special: 30% flat. 1% TDS on buyer.
C65 |      Other Sources at SLAB RATE
E65 | =E56+E57+E58+E59+E60+E61 | None
H65 | =H56+H57+H58+H59+H60+H61 | None
C66 |   NET INCOME FROM OTHER SOURCES — SLAB RATE (E)
E66 | =E65 | None
F66 | Special rate incomes (Lottery/VDA) → Sheet 2
H66 | =H65 | None
I66 | Special rate incomes → Sheet 2
B67 | GTI
C67 |   GROSS TOTAL INCOME  [A + B + C + D + E]
C68 |   GROSS TOTAL INCOME (GTI)
E68 | =E25+E34+E42+E53+E66 | None
H68 | =H25+H34+H42+H53+H66 | None
B69 | CH.VI
C69 |   CHAPTER VI-A DEDUCTIONS  [Sec 80C–80U, IT Act 1961]  — OLD REGIME ONLY
B70 | Sec 80C
C70 |      Sec 80C — PF/ELSS/PPF/LIC/Tuition
E70 | 0
F70 | N/A — New Regime
H70 | 150000
I70 | Max ₹1,50,000
B71 | Sec 80CCD
C71 |      Sec 80CCD(1B) — NPS Additional
E71 | 0
F71 | N/A — New Regime
H71 | 50000
I71 | Max ₹50,000
B72 | Sec 80CCD
C72 |      Sec 80CCD(2) — Employer NPS (Both Regimes)
E72 | 0
F72 | 14% of salary — allowed in BOTH regimes
H72 | 0
I72 | 14% of salary — allowed in BOTH regimes
B73 | Sec 80D
C73 |      Sec 80D — Health Insurance
E73 | 0
F73 | N/A — New Regime
H73 | 25000
I73 | Self: ₹25K | Senior parent: ₹50K
B74 | Sec 80E
C74 |      Sec 80E — Education Loan Interest
E74 | 0
F74 | N/A — New Regime
H74 | 0
I74 | Actual amount; edit if applicable
B75 | Sec 80G
C75 |      Sec 80G — Donations
E75 | 0
F75 | N/A — New Regime
H75 | 0
I75 | As per proof; edit if applicable
B76 | Sec 80TTA
C76 |      Sec 80TTA — Savings Interest Deduction
E76 | 0
F76 | N/A — New Regime
H76 | 10000
I76 | Max ₹10,000 [Sec 80TTA]
C77 |   TOTAL CHAPTER VI-A DEDUCTIONS
E77 | =E70+E71+E72+E73+E74+E75+E76 | None
H77 | =H70+H71+H72+H73+H74+H75+H76 | None
B78 | TTI
C78 |   TOTAL TAXABLE INCOME  [GTI − Chapter VI-A]
C79 |   TOTAL TAXABLE INCOME (TTI)
E79 | =MAX(0,E68-E77) | None
H79 | =MAX(0,H68-H77) | None
B80 | TAX
C80 |   TAX ON NORMAL TAXABLE INCOME — SLAB-WISE  [Sec 202, IT Act 2025]
C81 | Nil — Up to ₹4,00,000
E81 | 0
F81 | Nil
H81 | 0
I81 | ≤₹2.5L(Below 60) / ≤₹3L(Senior 60-79) / ≤₹5L(Super Senior 80+) — Auto from Assessee Details
C82 | 5% — ₹4L to ₹8L
E82 | =MAX(0,MIN(E79,800000)-400000)*0.05 | None
F82 | @ 5%
H82 | =IF('Assessee Details'!D10="Super Senior Citizen (80+ yrs)",0,IF('Assessee Details'!D10="Senior Citizen (60-79 yrs)",MAX(0,MIN(H79,500000)-300000)*0.05,MAX(0,MIN(H79,500000)-250000)*0.05)) | None
I82 | @ 5% — Auto age-adjusted: <60:₹2.5-5L | Sr:₹3-5L | Super Sr: NIL [via Assessee Details]
C83 | 10% — ₹8L to ₹12L
E83 | =MAX(0,MIN(E79,1200000)-800000)*0.1 | None
F83 | @ 10%
H83 | =MAX(0,MIN(H79,1000000)-500000)*0.2 | None
I83 | @ 20% — ₹5L to ₹10L (same for all age groups)
C84 | 15% — ₹12L to ₹16L
E84 | =MAX(0,MIN(E79,1600000)-1200000)*0.15 | None
F84 | @ 15%
H84 | =MAX(0,H79-1000000)*0.3 | None
I84 | @ 30% — Above ₹10L (same for all age groups)
C85 | 20% — ₹16L to ₹20L
E85 | =MAX(0,MIN(E79,2000000)-1600000)*0.2 | None
F85 | @ 20%
I85 | N/A
C86 | 25% — ₹20L to ₹24L
E86 | =MAX(0,MIN(E79,2400000)-2000000)*0.25 | None
F86 | @ 25%
I86 | N/A
C87 | 30% — Above ₹24L
E87 | =MAX(0,E79-2400000)*0.3 | None
F87 | @ 30%
I87 | N/A
C88 |   TAX ON NORMAL INCOME (Before Rebate)
E88 | =SUM(E81:E87) | None
H88 | =SUM(H81:H87) | None
B89 | SP
C89 |   TAX ON SPECIAL RATE INCOMES  ★  [Sec 111A, 112A, 112, 115BB, 115BBH — computed separately]
B90 | Sec 111A
C90 |      Tax on STCG — Equity @ 20%
E90 | =E45*0.2 | None
F90 | 20% FLAT (Auto: E45×20%) — No slab | No 87A rebate | Surcharge capped @ 15%
H90 | =H45*0.2 | None
I90 | 20% FLAT (Auto: H45×20%) — No slab | No 87A rebate | Surcharge capped @ 15%
B91 | Sec 112A
C91 |      Tax on LTCG — Equity @ 12.5% (above ₹1.25L)
E91 | =MAX(0,E48-125000)*0.125 | None
F91 | 12.5% on (LTCG−₹1,25,000) Auto: MAX(0,E48−125000)×12.5% | No 87A rebate
H91 | =MAX(0,H48-125000)*0.125 | None
I91 | 12.5% on (LTCG−₹1,25,000) Auto: MAX(0,H48−125000)×12.5% | No 87A rebate
B92 | Sec 74
C92 |      Tax on LTCG — Property @ 12.5%
E92 | =E49*0.125 | None
F92 | 12.5% FLAT (Auto: E49×12.5%) — No indexation from 23-Jul-2024 | No 87A rebate
H92 | =H49*0.125 | None
I92 | 12.5% FLAT (Auto: H49×12.5%) — No indexation from 23-Jul-2024 | No 87A rebate
B93 | Sec 74
C93 |      Tax on LTCG — Other Assets @ 12.5%
E93 | =E50*0.125 | None
F93 | 12.5% — No indexation | No 87A rebate
H93 | =H50*0.125 | None
I93 | 12.5% | No 87A rebate
B94 | Sec 115BB/115BBH
C94 |      Tax on Lottery / Gambling / Games @ 30%
E94 | =E63*0.3 | None
F94 | 30% flat — No deduction, No rebate, TDS u/s
H94 | =H63*0.3 | None
I94 | 30% flat — No deduction, No rebate
B95 | Sec 115BB/115BBH
C95 |      Tax on VDA / Crypto / NFT @ 30%
E95 | =E64*0.3 | None
F95 | 30% flat. 1% TDS on buyer. No loss set-off allowed.
H95 | =H64*0.3 | None
I95 | 30% flat. 1% TDS on buyer.
C96 |   TOTAL TAX ON SPECIAL RATE INCOMES
E96 | =E90+E91+E92+E93+E94+E95 | None
H96 | =H90+H91+H92+H93+H94+H95 | None
B97 | REB
C97 |   REBATE (Sec 87A), SURCHARGE & CESS
B98 | Sec 87A
C98 |      Rebate u/s 87A
E98 | =IF((E79+E45+E48+E49+E50+E63+E64)<=1200000,E88,0) | None
F98 | ⚠ Total Income (incl. CG/Lottery/VDA) must be ≤₹12L for New Regime rebate (max ₹60,000). Special rate incomes NOT rebatable. [Sec 87A, IT Act 2025]
H98 | =IF((H79+H45+H48+H49+H50+H63+H64)<=500000,MIN(H88,12500),0) | None
I98 | ⚠ Total Income must be ≤₹5L for Old Regime rebate (₹12,500 max). Special rate incomes excluded. [Sec 87A, IT Act 2025]
C99 |      Normal Tax after Rebate
E99 | =MAX(0,E88-E98) | None
H99 | =MAX(0,H88-H98) | None
C100 |   Total Tax (Normal + Special) Before Surcharge
E100 | =E99+E96 | None
F100 | Surcharge threshold: TOTAL income below (Normal + CG + Lottery/VDA) — see row 101
H100 | =H99+H96 | None
B101 | SRCH
C101 |      Surcharge — based on TOTAL income (Normal + CG + Lottery + VDA)
E101 | =ROUND((E99+E94+E95)*IF((E79+E45+E48+E49+E50+E63+E64)>20000000,0.25,IF((E79+E45+E48+E49+E50+E63+E64)>10000000,0.15,IF((E79+E45+E48+E49+E50+E63+E64)>5000000,0.1,0)))+(E90+E91+E92+E93)*MIN(IF((E79+E45+E48+E49+E50+E63+E64)>20000000,0.25,IF((E79+E45+E48+E49+E50+E63+E64)>10000000,0.15,IF((E79+E45+E48+E49+E50+E63+E64)>5000000,0.1,0))),0.15),0) | None
F101 | 10%>₹50L | 15%>₹1Cr | 25%>₹2Cr (New Regime: MAX 25%; 37% removed). Based on TOTAL income (incl. CG/Lottery/VDA). CG surcharge CAPPED at 15%.
H101 | =ROUND((H99+H94+H95)*IF((H79+H45+H48+H49+H50+H63+H64)>50000000,0.37,IF((H79+H45+H48+H49+H50+H63+H64)>20000000,0.25,IF((H79+H45+H48+H49+H50+H63+H64)>10000000,0.15,IF((H79+H45+H48+H49+H50+H63+H64)>5000000,0.1,0))))+(H90+H91+H92+H93)*MIN(IF((H79+H45+H48+H49+H50+H63+H64)>50000000,0.37,IF((H79+H45+H48+H49+H50+H63+H64)>20000000,0.25,IF((H79+H45+H48+H49+H50+H63+H64)>10000000,0.15,IF((H79+H45+H48+H49+H50+H63+H64)>5000000,0.1,0)))),0.15),0) | None
I101 | 10%>₹50L | 15%>₹1Cr | 25%>₹2Cr | 37%>₹5Cr (Old Regime). Based on TOTAL income. CG surcharge CAPPED at 15%. [IT Act 1961]
C102 |   Tax + Surcharge
E102 | =E100+E101 | None
H102 | =H100+H101 | None
C103 |      Health & Education Cess @ 4%
E103 | =E102*0.04 | None
F103 | 4% on (tax + surcharge) — both regimes
H103 | =H102*0.04 | None
I103 | 4% on (tax + surcharge)
C104 |   TOTAL TAX LIABILITY (incl. Cess)
E104 | =ROUND(E102+E103,0) | None
F104 | Include TDS already deducted via Form 24Q / Sec 393
H104 | =ROUND(H102+H103,0) | None
I104 | Include TDS already deducted via Form 24Q / Sec 393
C105 |      Effective Tax Rate
E105 | =IFERROR(E104/E68,0) | None
H105 | =IFERROR(H104/H68,0) | None
C106 |   TAX SAVING vs Old Regime
E106 | =H104-E104 | None
F106 | → Positive = New Regime is beneficial
C107 |      RECOMMENDED REGIME
E107 | =IF(E104<H104,"✅  NEW REGIME  (Lower Tax)","⚠️  OLD REGIME  (Lower Tax)") | None
H107 | =IF(H104<E104,"✅  OLD REGIME  (Lower Tax)","⚠️  NEW REGIME  (Lower Tax)") | None
B108 | SO
C108 |   📋  SET-OFF OF LOSSES — INTRA-HEAD & INTER-HEAD  [Sec 70–78, IT Act 1961]  — AUTO LINKED FROM INCOME HEADS
B110 | Ref
B111 | SO.1
C111 |      Head 1 — Salaries [Auto: Net from row 25]
E111 | ='Tax Computation'!E25 | None
F111 | Salary losses cannot be set off against any head
H111 | ='Tax Computation'!H25 | None
I111 | Salary losses cannot be set off against any head
B112 | SO.2
C112 |      Head 2 — House Property [Auto: Net from row 34]
E112 | ='Tax Computation'!E34 | None
F112 | HP loss can set off against any head EXCEPT salaries; max ₹2L loss from self-occ HP per yr
H112 | ='Tax Computation'!H34 | None
I112 | HP loss (max ₹2L self-occ) can set off against salaries & other heads; unabsorbed HP → 8yr c/f
B113 | SO.3
C113 |      Head 3 — Business / Profession [Auto: Net from row 42]
E113 | ='Tax Computation'!E42 | None
F113 | Business loss can set off against any head except salaries (not speculative); c/f 8 yrs
H113 | ='Tax Computation'!H42 | None
I113 | Business loss (non-speculative) set off against any head except salary; c/f 8 yrs
B114 | SO.4
C114 |      Head 4a — STCG at Slab Rate [Auto: row 53 — slab rate CG only]
E114 | ='Tax Computation'!E53 | None
F114 | STCG at slab rate loss can set off against STCG only; LTCG cannot absorb STCG loss [Sec 71, ITA]
H114 | ='Tax Computation'!H53 | None
I114 | STCG at slab rate loss set off vs STCG only (not LTCG); c/f 8 yrs
B115 | SO.5
C115 |      Head 4b — LTCG Brought Forward Loss (enter as positive number)
E115 | 0
F115 | ★ Enter LTCG c/f from prev years — LTCG loss can ONLY set off vs LTCG [Sec 72, IT Act 1961]
H115 | 0
I115 | ★ LTCG loss (c/f) only vs LTCG — not against STCG or other heads; c/f 8 yrs
B116 | SO.6
C116 |      Head 5 — Other Sources at Slab Rate [Auto: row 66]
E116 | ='Tax Computation'!E66 | None
F116 | Other source losses (race horse etc.) can set off within same head only [Sec 71, IT Act 1961]
H116 | ='Tax Computation'!H66 | None
I116 | Other source losses (horse racing etc.) — intra-head only; c/f 4 yrs [Sec 71, IT Act 1961]
B117 | SO.7
C117 |      Unabsorbed Depreciation / Other B/F Business Loss (enter as positive)
E117 | 0
F117 | ★ Enter b/f losses from prior years — Unabsorbed depreciation can c/f indefinitely [Sec 32]
H117 | 0
I117 | ★ Unabsorbed depreciation c/f indefinitely; business loss c/f 8 yrs — from assessment order/ITR
C118 |   ★  NET TOTAL INCOME AFTER SET-OFF OF LOSSES  [Informational — feeds to GTI above]
E118 | =MAX(0,E111+E112+E113+E114+E116-E115-E117) | None
F118 | Verify this matches GTI at row 68. Losses of special rate income heads (Lottery/VDA) CANNOT be set off.
H118 | =MAX(0,H111+H112+H113+H114+H116-H115-H117) | None
I118 | Verify this matches GTI at row 68. Unabsorbed HP loss limited to ₹2L p.a. in Old Regime.
B120 | AT
C120 |   💰  ADVANCE TAX PAID DETAILS  [Sec 207–211, IT Act 1961]  — Enter Challan 280 payments (Code 100)
B121 | Instalment
C121 |   Due Date / Particulars
E121 | Amount Paid (₹)
F121 | BSR Code
H121 | Challan No.
I121 | Date of Payment (DD-MMM-YYYY)
B122 | Q1 — 15% by 15-Jun-2026
C122 |      Advance Tax Instalment — Due: 15-Jun-2026
E122 | 0
B123 | Q2 — 45% by 15-Sep-2026
C123 |      Advance Tax Instalment — Due: 15-Sep-2026
E123 | 0
B124 | Q3 — 75% by 15-Dec-2026
C124 |      Advance Tax Instalment — Due: 15-Dec-2026
E124 | 0
B125 | Q4 — 100% by 15-Mar-2027
C125 |      Advance Tax Instalment — Due: 15-Mar-2027
E125 | 0
B126 | Total
C126 |   TOTAL ADVANCE TAX PAID
E126 | =SUM(E122:E125) | None
B128 | INT
C128 |   ⚠  INTEREST UNDER SECTION 234A, 234B & 234C  [IT Act 1961]  — Auto-calculated based on inputs
B129 | Sec 234A
C129 |   SECTION 234A — Interest for Delay in Filing Return
B130 | A.1
C130 |      Return filed after due date? (Yes/No) — 1% p.m. on tax due after TDS/AT
E130 | No
F130 | Enter "Yes" if return filed after 31-Jul-2027 (non-audit). 234A interest = 1% per month on tax payable after TDS & advance tax.
H130 | No
I130 | Same for Old Regime — Enter "Yes" if delayed filing
B131 | A.2
C131 |      No. of months of delay (full months or part thereof)
E131 | 0
F131 | Count from 31-Jul-2027 to actual filing date. Each part month = full month.
H131 | 0
I131 | Same — enter months of delay
B132 | A.3
C132 |   Interest u/s 234A  [Auto: 1% × months × MAX(0, Tax Liability − TDS − AT)]
E132 | =IF(UPPER(E130)="YES",ROUND(0.01*E131*MAX(0,E104-'TDS Credit - 26AS'!J31-E126),0),0) | None
F132 | 1% × No. of months × (Total Tax − TDS − Advance Tax). Applicable when return filed after 31-Jul-2027.
H132 | =IF(UPPER(H130)="YES",ROUND(0.01*H131*MAX(0,H104-'TDS Credit - 26AS'!J31-E126),0),0) | None
I132 | 1% × No. of months × (Tax − TDS − AT) Old Regime
B133 | Sec 234B
C133 |   SECTION 234B — Interest for Default in Payment of Advance Tax
B134 | B.1
C134 |      Months from 1-Apr-2027 to date of payment of self-assessment tax / filing
E134 | 0
F134 | Count Apr-2027 to month of SAT payment. 234B applies if total AT paid < 90% of assessed tax.
H134 | 0
I134 | Same — months from 1-Apr-2026 to SAT payment date
B135 | B.2
C135 |   Interest u/s 234B  [Auto: 1% × months × shortfall if AT < 90% of tax]
E135 | =IF(E126<0.9*MAX(0,E104-'TDS Credit - 26AS'!J31),ROUND(0.01*E134*MAX(0,E104-'TDS Credit - 26AS'!J31-E126),0),0) | None
F135 | 1% × months (Apr-27 to SAT date) × shortfall. Shortfall = Tax − TDS − AT paid. Applicable if AT < 90% of assessed tax.
H135 | =IF(E126<0.9*MAX(0,H104-'TDS Credit - 26AS'!J31),ROUND(0.01*H134*MAX(0,H104-'TDS Credit - 26AS'!J31-E126),0),0) | None
I135 | 1% × months × shortfall (Old Regime)
B136 | Sec 234C
C136 |   SECTION 234C — Interest for Deferment of Advance Tax Instalments
B137 | C.1
C137 |      Shortfall at Q1 (15-Jun-2026): [Reqd = 15% of net AT] − Q1 paid
E137 | =MAX(0,0.15*MAX(0,E104-'TDS Credit - 26AS'!J31)-E122) | None
F137 | Shortfall = MAX(0, 15% × Net AT payable − Q1 cumulative paid)
H137 | =MAX(0,0.15*MAX(0,H104-'TDS Credit - 26AS'!J31)-E122) | None
I137 | Same formula — Old Regime
B138 | C.2
C138 |      Shortfall at Q2 (15-Sep-2026): [Reqd = 45% of net AT] − Cum Q1+Q2 paid
E138 | =MAX(0,0.45*MAX(0,E104-'TDS Credit - 26AS'!J31)-(E122+E123)) | None
F138 | Shortfall = MAX(0, 45% × Net AT − cumulative Q1+Q2 paid)
H138 | =MAX(0,0.45*MAX(0,H104-'TDS Credit - 26AS'!J31)-(E122+E123)) | None
I138 | Same — Old Regime
B139 | C.3
C139 |      Shortfall at Q3 (15-Dec-2026): [Reqd = 75% of net AT] − Cum Q1+Q2+Q3
E139 | =MAX(0,0.75*MAX(0,E104-'TDS Credit - 26AS'!J31)-(E122+E123+E124)) | None
F139 | Shortfall = MAX(0, 75% × Net AT − cumulative Q1+Q2+Q3 paid)
H139 | =MAX(0,0.75*MAX(0,H104-'TDS Credit - 26AS'!J31)-(E122+E123+E124)) | None
I139 | Same — Old Regime
B140 | C.4
C140 |   Interest u/s 234C  [Auto: 1% × 3m (Q1/Q2/Q3 shortfall) + 1% × 1m (Q4 shortfall)]
E140 | =ROUND(0.01*3*E137+0.01*3*E138+0.01*3*E139+0.01*1*MAX(0,E104-'TDS Credit - 26AS'!J31-E126),0) | None
F140 | (1%×3×Q1 shortfall) + (1%×3×Q2 shortfall) + (1%×3×Q3 shortfall) + (1%×1×Q4 shortfall))
H140 | =ROUND(0.01*3*H137+0.01*3*H138+0.01*3*H139+0.01*1*MAX(0,H104-'TDS Credit - 26AS'!J31-E126),0) | None
I140 | Same formula as E140 for Old Regime
B141 | ★
C141 |   TOTAL INTEREST U/S 234A + 234B + 234C
E141 | =E132+E135+E140 | None
F141 | Sum of 234A + 234B + 234C interest. This adds to total tax outgo.
H141 | =H132+H135+H140 | None
I141 | Old Regime total interest
B143 | SAT
C143 |   🏦  SELF-ASSESSMENT TAX (SAT) PAID  [Sec 140A, IT Act 1961]  — Enter Challan 280 (Code 300) payments
B144 | Challan
C144 |   Particulars
E144 | Amount Paid (₹)
F144 | BSR Code
H144 | Challan No.
I144 | Date of Payment (DD-MMM-YYYY)
B145 | SAT-1
C145 |      Self-Assessment Tax — Challan 280 (Code 300)
E145 | 0
B146 | SAT-2
C146 |      Self-Assessment Tax — Challan 280 (Code 300)
E146 | 0
B147 | SAT-3
C147 |      Self-Assessment Tax — Challan 280 (Code 300)
E147 | 0
B148 | Total
C148 |   TOTAL SELF-ASSESSMENT TAX PAID
E148 | =SUM(E145:E147) | None
B150 | ★★
C150 |   ★  FINAL TAX PAYABLE / REFUND DUE  —  Summary after all Credits & Interest  [FY 2026-27]
B151 | F.1
C151 |   Total Tax Liability (incl. Cess)  [from row 104]
E151 | =E104 | None
F151 | Total tax liability as computed above
H151 | =H104 | None
I151 | Old Regime tax liability
B152 | F.2
C152 |      Less: TDS as per Form 26AS / AIS  [from TDS Credit sheet]
E152 | ='TDS Credit - 26AS'!J31 | None
F152 | Auto-linked from TDS Credit — 26AS sheet
H152 | ='TDS Credit - 26AS'!J31 | None
I152 | Same TDS credit for both regimes
B153 | F.3
C153 |      Less: Advance Tax Paid (all instalments — Q1 to Q4)
E153 | =E126 | None
F153 | Auto-linked from Advance Tax Paid section above
H153 | =E126 | None
I153 | Same advance tax for both regimes
B154 | F.4
C154 |      Less: Self-Assessment Tax Paid
E154 | =E148 | None
F154 | Auto-linked from SAT Paid section above
H154 | =E148 | None
I154 | Same SAT credit for both regimes
B155 | F.5
C155 |      Add: Total Interest u/s 234A + 234B + 234C
E155 | =E141 | None
F155 | Auto-linked from interest section above
H155 | =H141 | None
I155 | Old Regime interest
B156 | ★★★
C156 |   ★  NET TAX PAYABLE / (REFUND DUE)  [F.1 − F.2 − F.3 − F.4 + F.5]
E156 | =ROUND(E151-E152-E153-E154+E155,0) | None
F156 | Positive = Tax Payable (pay via Challan 280 Code 300). Negative = REFUND DUE from IT Dept.
H156 | =ROUND(H151-H152-H153-H154+H155,0) | None
I156 | Old Regime — Positive = Payable | Negative = Refund
C157 | =IF(E156>0,"⚠  TAX PAYABLE of ₹"&TEXT(E156,"#,##0")&" — Pay via Challan 280 (Code 300) before filing ITR","✅  REFUND DUE of ₹"&TEXT(ABS(E156),"#,##0")&" — Claim refund in ITR | Credited to bank account on file") | None
B160 | NOTES: (1) Sec 87A rebate not available on CG at special rates, Lottery, VDA — even if normal income ≤ ₹12L. (2) Basic+DA ≥ 50% CTC (New Labour Code) — higher EPF base increases Sec 123 [80C] deduction in old regime. (3) Debt MF, MLDs, Unlisted Bonds: STCG at slab rates from 1-Apr-2023 regardless of holding period. (4) VDA: 1% TDS deducted by buyer u/s 393 [old: 194S]. No loss set-off/carry-forward allowed [Sec 109]. (5) Property LTCG (pre 23-Jul-24): taxpayer may choose lower of 12.5% (no indexation) or 20% (with CII indexation) [Sec 74]. (6) AGE-BASED SLABS: Old Regime slabs auto-adjust from Assessee Details sheet — Senior (60-79 yrs): NIL up to ₹3L; Super Senior (80+ yrs): NIL up to ₹5L. (7) SURCHARGE: New Regime max surcharge = 25% (37% slab removed). CG surcharge capped at 15%. (8) SPECIAL INCOME: Tax on STCG [Sec 75], LTCG Equity [Sec 76], LTCG Property [Sec 74] auto-calculated from CG inputs in Head 4. New Regime is DEFAULT from FY 2026-27 [Sec 202, IT Act 2025].
B163 | NR — NON-RESIDENT PROVISIONS  |  INCOME DETERMINATION & SPECIAL TAX RATES  [Sec 5(2), 115A, 115C–115I, IT Act 2025]
B164 |   ℹ  This section is APPLICABLE only when Residential Status (Assessee Details → B.★) = 'NR — Non-Resident'.  Auto-conditional formulas suppress NR tax when status is ROR/RNOR.  NR is taxed on India-sourced income ONLY [Sec 5(2)].  No Sec 87A rebate.  Sec 115A/115E flat rates apply.
B165 | Ref
C165 | Particulars
E165 | NR Amount (₹)
F165 | Section / Rate
H165 | Remarks
B166 |   NR.A — INDIA-SOURCED INCOME DETERMINATION  [Sec 5(2), IT Act 1961]
B167 | NR.1
C167 |      Salary income received / accrued in India [Sec 15 r/w Sec 5(2)(b)]
E167 | 0
F167 | Taxable in India regardless of payment location if SERVICES rendered in India. [Sec 9(1)(ii)]
H167 | Enter gross salary from Indian employer / services rendered in India
B168 | NR.2
C168 |      Rental income from immovable property situated in India [Sec 22 r/w Sec 9(1)(i)]
E168 | 0
F168 | Any rent from India property taxable in India — irrespective of receipt location.
H168 | Gross rent; standard deduction 30% applies [Sec 24(a)]
B169 | NR.3
C169 |      Business income — from business set up / controlled from India [Sec 9(1)(i)]
E169 | 0
F169 | Income from business connection in India or assets/source of income in India.
H169 | Sec 9(1)(i) — business income with Indian connection
B170 | NR.4
C170 |      Capital gains on assets situated in India [Sec 9(1)(i) r/w Sec 45]
E170 | 0
F170 | Transfer of any capital asset situated in India (shares, property, etc.) — taxable in India.
H170 | Enter India-situs CG; CG rates as per Sec 111A/112A/112 apply
B171 | NR.5
C171 |      Interest from Indian residents / Government of India [Sec 9(1)(v)]
E171 | 0
F171 | Interest paid by resident person or GoI is deemed India-sourced. TDS u/s 194A/195 applies.
H171 | Sec 9(1)(v) — interest from Indian source
B172 | NR.6
C172 |      Royalty / Technical fees from Indian residents or GoI [Sec 9(1)(vi)/(vii)]
E172 | 0
F172 | Royalty and FTS (fees for technical services) from Indian source. Special rate u/s 115A.
H172 | Sec 9(1)(vi)/(vii) — taxed @ 10%/20% u/s 115A
B173 | NR.7
C173 |      Dividend from Indian company [Sec 8 r/w Sec 115A]
E173 | 0
F173 | Dividends from Indian companies — taxed in hands of NR @ 20% u/s 115A (or lower DTAA rate).
H173 | Sec 115A(1)(a)(i) — 20% flat on dividends; TDS u/s 195
B174 | NR.8
C174 |      Interest on securities / bonds from Indian source [Sec 115A]
E174 | 0
F174 | Interest on securities / bonds — taxed @ 20% u/s 115A. Interest on NRE/FCNR(B) is EXEMPT.
H174 | Sec 115A(1)(a)(ii) — 20% flat; NRE/FCNR exempt u/s 10(4)
B175 | NR.9
C175 |      Income from foreign-currency assets (Chapter XII-A NRI) [Sec 115E]
E175 | 0
F175 | Investment income from foreign-currency assets (NRI, Chapter XII-A) — taxed @ 20%. LTCG on such assets @ 10%.
H175 | Sec 115E — 20% on investment income; 10% on LTCG from FC assets
B176 | NR.10
C176 |      Any other India-sourced income
E176 | 0
F176 | Enter any India-sourced income not covered above.
H176 | Sec 5(2), IT Act 1961
C177 |   TOTAL INDIA-SOURCED INCOME (NR)
E177 | =SUM(E169:E176) | None
B179 |   NR.B — ALLOWABLE DEDUCTIONS FOR NON-RESIDENT [IT Act 1961]
B180 | NR.D1
C180 |      Less: Standard Deduction u/s 16(ia) — from Salary Income
E180 | =IF(E169>0,MIN(75000,E169),0) | None
F180 | ₹75,000 or actual salary — whichever is lower. Available to NR with salary income. [Sec 19, IT Act 2025]
H180 | Sec 16(ia) — allowed for NR with Indian salary income
B181 | NR.D2
C181 |      Less: Deduction from House Property u/s 24(a) — 30% of NAV
E181 | =E170*0.3 | None
F181 | 30% of Net Annual Value (standard deduction). Available to NR with Indian HP income.
H181 | Sec 24(a) — 30% standard deduction on Indian HP
B182 | NR.D3
C182 |      Less: Home Loan Interest u/s 24(b) — let-out / SOP (India property)
E182 | 0
F182 | Actual interest paid on loan for India property. Let-out: no limit. SOP: max ₹2,00,000.
H182 | Sec 24(b) — interest on borrowed capital for Indian property
B183 | NR.D4
C183 |      Less: Business expenses u/s 30–37 — India business income
E183 | 0
F183 | Allowable business expenses against India-source PGBP income. Same rules as resident.
H183 | Sec 30–37 — normal business deductions apply to NR India business
B184 | NR.D5
C184 |      Less: Depreciation u/s 32 — India business assets
E184 | 0
F184 | Depreciation on assets used in India business. Normal schedule applies.
H184 | Sec 32 — depreciation on Indian business assets
B185 | NR.D6
C185 |      Less: Sec 80CCD(2) — Employer NPS contribution (if applicable)
E185 | 0
F185 | 14% of salary — available in BOTH regimes. Applicable only if NR has Indian salary.
H185 | Sec 80CCD(2) — allowed even for NR if Indian employer NPS
B186 | NR.D7
C186 |      Less: Deduction u/s 80G — Donations to eligible institutions in India
E186 | 0
F186 | NR can claim 80G for donations to Indian institutions. Subject to normal limits.
H186 | Sec 80G — available to NR; 50%/100% as per institution category
C187 |   TOTAL ALLOWABLE DEDUCTIONS (NR)
E187 | =SUM(E180:E186) | None
B189 |   NR.C — NON-ALLOWABLE DEDUCTIONS / EXEMPTIONS FOR NON-RESIDENT [IT Act 1961]
B190 | NR.NA1
C190 |      ✗ Sec 87A Rebate — NOT available to NR
E190 | NOT APPLICABLE
F190 | Sec 87A is available ONLY to 'resident individual'. NR cannot claim rebate even if income ≤ ₹12L.
H190 | Sec 87A — 'resident individual' only; NR excluded
B191 | NR.NA2
C191 |      ✗ Chapter VI-A Deductions (80C, 80D, 80E, 80TTA etc.) on 115A income — NOT available
E191 | NOT APPLICABLE
F191 | No Chapter VI-A deductions allowed against income taxable at special rates u/s 115A. [Sec 115A(2)]. However, 80G and 80CCD(2) may be claimed against other heads.
H191 | Sec 115A(2) — no deductions from investment income / LTCG
B192 | NR.NA3
C192 |      ✗ HRA Exemption u/s 10(13A) — NOT available to NR
E192 | NOT APPLICABLE
F192 | HRA exemption requires employee to pay rent for residential accommodation. NR working abroad typically does not have Indian residential accommodation.
H192 | Sec 10(13A) — HRA exemption inapplicable for NR (no Indian residence)
B193 | NR.NA4
C193 |      ✗ LTA Exemption u/s 10(5) — NOT available to NR
E193 | NOT APPLICABLE
F193 | LTA exemption is for travel within India. NR residing abroad cannot claim LTA.
H193 | Sec 10(5) — LTA not available to NR
B194 | NR.NA5
C194 |      ✗ RNOR exclusion of foreign income — NOT available to NR (NR taxed on India income only)
E194 | NOT APPLICABLE
F194 | NR is already taxed ONLY on India-sourced income. No special exclusion needed — foreign income is simply not taxable in India for NR.
H194 | Sec 5(2) — NR scope limited to India income; no exclusion formula needed
B195 | NR.NA6
C195 |      ✗ Sec 54/54F/54EC Capital Gains exemptions — partially available
E195 | Subject to conditions
F195 | Sec 54 (sale of residential property reinvestment) and Sec 54EC (REC/NHAI bonds) are available to NR IF the property sold is in India AND reinvestment is in India. Verify DTAA provisions.
H195 | Sec 54, 54F, 54EC — apply to NR for India-situs property; DTAA may modify
B196 | NR.NA7
C196 |      ✗ Indexation benefit on LTCG — NOT available u/s 115A on FC assets
E196 | NOT APPLICABLE
F196 | NR opting for Sec 115A / 115E special rate forgoes indexation benefit. No inflation-adjusted cost allowed. Applicable for shares / debentures acquired in FC.
H196 | Sec 115A(1)(b) / 115E — no indexation on FC-denominated assets
B197 | NR.NA8
C197 |      ✗ Deductions u/s 28–44 (PGBP) against Sec 115A income — NOT available
E197 | NOT APPLICABLE
F197 | Business deductions cannot be claimed against income taxed at flat rate u/s 115A. However, expenses against India-business income (non-115A) are allowable.
H197 | Sec 115A(2) — no deductions against 115A special-rate income
B199 |   NR.D — NR SPECIAL RATE TAX CALCULATION  [Sec 115A, 115C–115I, 115E, IT Act 1961]
B200 | Ref
C200 | Type of NR Income
E200 | Income Amount (₹)
F200 | Tax Rate
G200 | Tax (₹)
H200 | Section
B201 | NR.T1
C201 |      Investment income (dividends from Indian co.) in foreign currency [Sec 115A(1)(a)(i)]
E201 | 0
F201 | 20%
G201 | =E201*0.2 | None
H201 | Sec 115A(1)(a)(i) ⏎ No Chapter VI-A ⏎ No 87A rebate
B202 | NR.T2
C202 |      Interest on securities / bonds from India source [Sec 115A(1)(a)(ii)]
E202 | 0
F202 | 20%
G202 | =E202*0.2 | None
H202 | Sec 115A(1)(a)(ii) ⏎ TDS u/s 195
B203 | NR.T3
C203 |      Royalty / Technical fees from GoI or Indian concern [Sec 115A(1)(b)]
E203 | 0
F203 | 10%
G203 | =E203*0.1 | None
H203 | Sec 115A(1)(b) — 10% (under DTAA may be lower; check treaty)
B204 | NR.T4
C204 |      LTCG on foreign-currency assets / securities [Sec 115A(1)(b) / 115E]
E204 | 0
F204 | 10%
G204 | =E204*0.1 | None
H204 | Sec 115E / 115A — 10% on LTCG from FC-denominated assets ⏎ (no indexation, no ₹1.25L exemption)
B205 | NR.T5
C205 |      Investment income of NRI under Chapter XII-A [Sec 115E]
E205 | 0
F205 | 20%
G205 | =E205*0.2 | None
H205 | Sec 115E — 20% on NRI investment income (FC-denominated assets) ⏎ Chapter XII-A election
B206 | NR.T6
C206 |      LTCG on equity / units (same as resident) [Sec 112A — common rate]
E206 | 0
F206 | 12.5%
G206 | =MAX(0,E206-125000)*0.125 | None
H206 | Sec 112A — 12.5% above ₹1.25L exemption ⏎ Applies equally to NR (no separate NR rate)
B207 | NR.T7
C207 |      STCG on equity / units STT paid [Sec 111A — common rate]
E207 | 0
F207 | 20%
G207 | =E207*0.2 | None
H207 | Sec 111A — 20% flat ⏎ Same rate for NR; no 87A rebate for NR
B208 | NR.T8
C208 |      Income at normal slab rate (salary, India HP, other India income)
E208 | =E177 | None
F208 | Slab
G208 | See normal tax computation above
H208 | Normal slab-rate tax already computed above; this is informational only
C209 |   TOTAL NR TAX ON SPECIAL RATE INCOMES (before cess)
G209 | =SUM(G201:G208) | None
B210 | NR.SC
C210 |      Surcharge on NR Tax  [10%>₹50L | 15%>₹1Cr | 25%>₹2Cr | 37%>₹5Cr — same schedule as residents]
F210 | 10%/15%/25%/37%
G210 | =ROUND(G209*IF(E177>50000000,0.37,IF(E177>20000000,0.25,IF(E177>10000000,0.15,IF(E177>5000000,0.1,0)))),0) | None
H210 | Surcharge: same thresholds as resident. CG surcharge capped @ 15% [Sec 2(37A)]
B211 | NR.CE
C211 |      Health & Education Cess @ 4%  [on tax + surcharge]
F211 | 4%
G211 | =(G209+G210)*0.04 | None
H211 | 4% H&E Cess — same as residents. Sec 2(37A).
C212 |   ★  TOTAL NR TAX LIABILITY (incl. Cess)  [Sec 115A + 115E + Normal Slabs + Surcharge + Cess]
G212 | =ROUND(G209+G210+G211,0) | None
B214 |   NR.E — TDS APPLICABLE ON NR INCOME  [Sec 195, IT Act 1961 — Higher of treaty rate or 20% + cess]
B215 | Sec 195
C215 |      TDS on dividends paid to NR — higher of treaty rate or 20%
E215 | 20% or DTAA rate
F215 | Payer must deduct TDS u/s 195. NR must obtain TRC to claim DTAA benefit. Form 10F if TRC incomplete.
B216 | Sec 195
C216 |      TDS on interest paid to NR
E216 | 20% + surcharge + cess OR DTAA rate
F216 | Interest income u/s 9(1)(v). DTAA may provide reduced rate (e.g., 10–15% in most DTAAs).
B217 | Sec 195
C217 |      TDS on royalty / FTS paid to NR
E217 | 10% OR DTAA rate
F217 | Sec 115A rate 10% applies. Many DTAAs cap at 10–15%. NR must furnish TRC + Form 10F.
B218 | Sec 195
C218 |      TDS on capital gains to NR
E218 | CG rate (12.5%/20%) + surcharge + cess
F218 | Buyer must deduct TDS on full sale consideration. NR must apply for lower deduction certificate (Sec 197).
B219 | Sec 194
C219 |      TDS on any sum to NR (Sec 195 — catch-all)
E219 | Rates u/s 115A / 115E / slab
F219 | Any sum chargeable to tax in India paid to NR — payer responsible for TDS u/s 195.
B221 |   NR.F — DTAA TREATY BENEFIT CHECKER  [Sec 90, IT Act 1961 — Lower of Treaty Rate or Domestic Rate]
B222 | Country
C222 | Income Type
E222 | Domestic Rate (%)
F222 | DTAA Rate (%)
G222 | Applicable Rate (₹)
H222 | Treaty Article
B223 | DTAA.1
G223 | =IF(AND(E223>0,F223>0),MIN(E223,F223),IF(E223>0,E223,0)) | None
H223 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B224 | DTAA.2
G224 | =IF(AND(E224>0,F224>0),MIN(E224,F224),IF(E224>0,E224,0)) | None
H224 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B225 | DTAA.3
G225 | =IF(AND(E225>0,F225>0),MIN(E225,F225),IF(E225>0,E225,0)) | None
H225 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B226 | DTAA.4
G226 | =IF(AND(E226>0,F226>0),MIN(E226,F226),IF(E226>0,E226,0)) | None
H226 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B227 | DTAA.5
G227 | =IF(AND(E227>0,F227>0),MIN(E227,F227),IF(E227>0,E227,0)) | None
H227 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B229 |   NR.G — KEY NOTES ON NON-RESIDENT TAX PROVISIONS  [IT Act 1961]
B230 | (1)
C230 | Sec 87A Rebate:
E230 | Rebate u/s 87A is available ONLY to 'resident individual'. Non-Residents (NR) are categorically EXCLUDED even if total income ≤ ₹12L. [Sec 87A, IT Act 1961]
B231 | (2)
C231 | Chapter VI-A Deductions:
E231 | No deduction under Chapter VI-A (80C–80U) is allowed against income taxable at special rates u/s 115A. Only 80G (donations) and 80CCD(2) (employer NPS) may be claimed against other income heads. [Sec 115A(2)]
B232 | (3)
C232 | Sec 115A — Special Rate Income:
E232 | Investment income (dividends, interest, royalty, FTS) and LTCG from foreign-currency assets → taxed at 20%/10% flat. No deductions, no indexation, no basic exemption limit offset. NR has option to compute tax under normal provisions if more beneficial. [Sec 115A(3)]
B233 | (4)
C233 | Chapter XII-A (Sec 115C–115I):
E233 | Applies to NRIs (Indian citizen / PIO) with income from foreign-currency assets. Investment income @ 20%, LTCG on FC assets @ 10%, no indexation. Return filing exemption if tax fully withheld. NRI may opt OUT and compute tax under normal slab provisions if more favourable. [Sec 115I]
B234 | (5)
C234 | DTAA Override:
E234 | India has DTAAs with 90+ countries. Where DTAA rate < domestic rate, the DTAA rate applies. NR must furnish: (a) Tax Residency Certificate (TRC) from foreign country, (b) Form 10F if TRC incomplete. Without TRC, DTAA benefit denied — tax at domestic rate. [Sec 90 + Rule 21AB]
B235 | (6)
C235 | Sec 195 TDS Obligations:
E235 | Any person making payment to a Non-Resident MUST deduct TDS u/s 195 (at applicable rate) before remittance. Failure = assessee (payer) treated as 'in default' + interest u/s 201. NR receiving India-source income must verify TDS has been deducted correctly.
B236 | (7)
C236 | Sec 115G — Return Exemption:
E236 | NRI need NOT file return if: (a) income consists ONLY of investment income/LTCG under Chapter XII-A, AND (b) TDS has been deducted at applicable rates. If ANY other India income exists → mandatory to file return. [Sec 115G, IT Act 1961]
B237 | (8)
C237 | Basic Exemption Limit:
E237 | NR assessees are NOT entitled to age-based enhanced basic exemption limits (₹3L for senior, ₹5L for super senior) available under Old Regime. NR basic exemption = ₹2,50,000 only under Old Regime. Under New Regime: nil-rate slab up to ₹4L applies uniformly.

## Sheet: Advance Tax  (range A1:K39, state: visible)
Merged: H28:K28, E36:K36, E17:E18, E28:G28, H27:K27, I17:J18, B23:G23, E31:G31, F19:G19, B17:B18, H12:K12, B15:K15, B6:K6, E30:G30, B33:K33, C17:D18, E37:K37, C20:D20, F21:G21, H30:K30, E27:G27, H26:K26, H17:H18, B4:K4, H8:K8, F20:G20, E26:G26, B25:K25, H29:K29, C22:D22, B16:K16, H10:K10, B3:K3, E39:K39, C21:D21, H9:K9, K17:K18, H31:K31, E35:K35, E38:K38, F22:G22, B2:K2, H11:K11, C19:D19, E34:K34, E29:G29, F17:G18

B2 | ADVANCE TAX SCHEDULE  |  Income Tax Act 2025  |  FY 2026-27 (AY 2027-28)
B3 | Sec 208 | Payable if estimated tax ≥ ₹10,000  |  Sec 234B & 234C interest on non-payment / deferment  |  Challan 280 on incometax.gov.in
B4 |    🟡 Yellow cells = Input (enter your data)   🟢 Teal cells = Auto-calculated   All amounts in Indian Rupees (₹)
B6 | SECTION A — ESTIMATED TAX LIABILITY
B7 | Ref
C7 | Particulars
E7 | New Regime (₹)
F7 | Old Regime (₹)
H7 | Notes / Section
B8 | AT.1
C8 |      Total Tax Liability — New Regime (from Tax Computation)
E8 | ='Tax Computation'!E104 | None
F8 | ='Tax Computation'!H104 | None
H8 | Auto-linked from Tax Computation sheet — E104 & H104
B9 | AT.2
C9 |      Less: TDS already deducted at source (estimate)
E9 | 0
F9 | 0
H9 | Enter expected TDS from employer / bank for full year
B10 | AT.3
C10 |      Less: TCS credited (if any)
E10 | 0
F10 | 0
H10 | Tax Collected at Source — from Form 26AS Part C
B11 | AT.4
C11 |      NET ADVANCE TAX PAYABLE  [AT.1 − AT.2 − AT.3]
E11 | =IF(E8-E9-E10<0,0,E8-E9-E10) | None
F11 | =IF(F8-F9-F10<0,0,F8-F9-F10) | None
H11 | Advance tax is payable only if this amount ≥ ₹10,000 (Sec 208)
B12 | AT.5
C12 |      Advance Tax Applicable? (≥ ₹10,000)
E12 | =IF(E11>=10000,"YES — Advance Tax Payable","NO — Below ₹10,000 threshold") | None
F12 | =IF(F11>=10000,"YES — Advance Tax Payable","NO — Below ₹10,000 threshold") | None
H12 | Senior Citizens (≥60) with no business income are exempt — Sec 208
B15 | SECTION B — QUARTER-WISE ADVANCE TAX SCHEDULE  [Sec 208, IT Act 1961]
B16 | Instalments are CUMULATIVE — each quarter requires total % of annual advance tax from inception. Use NET ADVANCE TAX PAYABLE (AT.1 above) as the base figure.
B17 | Quarter
C17 | Period Covered
E17 | Due Date
F17 | Cumulative % ⏎ Required
H17 | Cumulative Amount ⏎ Required (₹)
I17 | Cumulative Amount ⏎ Paid So Far (₹)
K17 | Status / 234C ⏎ Interest Risk
B19 | Q1
C19 | April – June 2026
E19 | 15-Jun-2026
F19 | 0.15
H19 | =ROUND(E11*F19,0) | None
I19 | 0
K19 | =MAX(0,H19-I19) | None
B20 | Q2
C20 | July – September 2026
E20 | 15-Sep-2026
F20 | 0.45
H20 | =ROUND(E11*F20,0) | None
I20 | 0
K20 | =MAX(0,H20-I20) | None
B21 | Q3
C21 | October – December 2026
E21 | 15-Dec-2026
F21 | 0.75
H21 | =ROUND(E11*F21,0) | None
I21 | 0
K21 | =MAX(0,H21-I21) | None
B22 | Q4
C22 | January – March 2027
E22 | 15-Mar-2027
F22 | 1
H22 | =ROUND(E11*F22,0) | None
I22 | 0
K22 | =MAX(0,H22-I22) | None
B23 |   TOTAL ADVANCE TAX
H23 | =E11 | None
I23 | =SUM(I19:I22) | None
K23 | =SUM(K19:K22) | None
B25 | SECTION C — INTEREST ON DEFERMENT  [Sec 234B & 234C, IT Act 1961]
B26 | INT.1
C26 | Sec 234B — Default in payment of advance tax
E26 | 1% per month (or part thereof) on shortfall if advance tax < 90% of assessed tax
H26 | Calculated at time of filing; if total advance tax paid < 90% of final liability
B27 | INT.2
C27 | Sec 234C — Deferment of advance tax instalment (Q1)
E27 | 1% per month × 3 months on shortfall (15% cumulative required by 15-Jun-2026)
H27 | If Q1 cumulative paid (I19) < 15% of net advance tax (H19)
B28 | INT.3
C28 | Sec 234C — Deferment of advance tax instalment (Q2)
E28 | 1% per month × 3 months on shortfall (45% cumulative required by 15-Sep-2026)
H28 | If Q2 cumulative paid (I20) < 45% of net advance tax (H20)
B29 | INT.4
C29 | Sec 234C — Deferment of advance tax instalment (Q3)
E29 | 1% per month × 3 months on shortfall (75% cumulative required by 15-Dec-2026)
H29 | If Q3 cumulative paid (I21) < 75% of net advance tax (H21)
B30 | INT.5
C30 | Sec 234C — Deferment of advance tax instalment (Q4)
E30 | 1% per month × 1 month on shortfall (100% cumulative required by 15-Mar-2027)
H30 | If Q4 cumulative paid (I22) < 100% of net advance tax (H22)
B31 | INT.6
C31 | Sec 234C — Exemption: Senior Citizen (≥60 yrs, no business income)
E31 | Completely EXEMPT from Advance Tax — no Sec 234B / 234C interest
H31 | Sec 208 Proviso: Senior citizens with ONLY salary/pension/other sources are exempt
B33 | KEY NOTES — ADVANCE TAX
B34 | N.1
C34 |   Threshold
E34 | Advance tax is payable if estimated tax liability (after TDS) ≥ ₹10,000 [Sec 208, IT Act 1961].
B35 | N.2
C35 |   Cumulative Schedule
E35 | Q1: 15% by 15-Jun-2026  |  Q2: 45% by 15-Sep-2026  |  Q3: 75% by 15-Dec-2026  |  Q4: 100% by 15-Mar-2027. Each instalment is CUMULATIVE — not incremental.
B36 | N.3
C36 |   Challan 280
E36 | Make payment at incometax.gov.in → e-Pay Tax → Challan 280 (Advance Tax = Code 100). Save BSR Code, Challan Serial No. and Date — required at ITR filing.
B37 | N.4
C37 |   Update Quarterly
E37 | Re-estimate income and tax each quarter; revise the TDS estimate (AT.2) if employer increases TDS. This keeps the advance tax schedule current.
B38 | N.5
C38 |   Special Incomes
E38 | Advance tax on capital gains (STCG/LTCG), lottery, VDA: payable in remaining instalments after the event. If gain arises in Q4, entire tax may be paid by 15-Mar-2027 without 234C interest.
B39 | N.6
C39 |   Self-Assessment Tax
E39 | Any tax still due after 31-Mar-2027 becomes Self-Assessment Tax — pay via Challan 280 (Code 300) before filing ITR. Sec 234B interest applies from 1-Apr-2027 till payment.

## Sheet: TDS Credit - 26AS  (range A1:N41, state: visible)
Merged: E36:N36, E11:N11, H20:I20, C24:D24, C30:D30, H29:I29, G18:I18, E7:N7, B31:I31, B33:N33, B6:N6, C26:D26, E41:N41, C20:D20, H25:I25, H21:I21, E37:N37, C29:D29, C25:D25, B4:N4, E12:N12, C22:D22, B3:N3, E14:N14, C21:D21, E39:N39, E8:N8, C27:D27, H19:I19, E35:N35, H28:I28, E38:N38, H22:I22, C23:D23, B2:N2, E10:N10, H27:I27, E13:N13, H24:I24, E40:N40, E34:N34, C19:D19, B17:N17, E9:N9, C28:D28, H23:I23, E15:N15, C18:D18, H30:I30, H26:I26

B2 | TDS CREDIT CLAIM AS PER FORM 26AS / AIS  |  Income Tax Act 2025  |  FY 2026-27 (AY 2027-28)
B3 | Sec 199 r/w Rule 37BA  |  TDS credit allowed in year of deduction  |  Match with Form 26AS (TRACES) & AIS downloaded from incometax.gov.in
B4 |    🟡 Yellow cells = Input (enter data from your Form 26AS / AIS)   🟢 Teal cells = Auto-calculated   All amounts in Indian Rupees (₹)
B6 | SECTION A — RECONCILIATION SUMMARY
B7 | T.1
C7 |      Total TDS as per Form 26AS / AIS  (auto-sum from detail below)
E7 | Auto-summed from detail entries below (rows 19 onwards). Verify with 26AS total.
B8 | T.2
C8 |      Total TDS as per Books / Salary Slips / Bank Certificates
E8 | Enter manually — sum of TDS as per your own records / Form 16 / bank TDS certs
B9 | T.3
C9 |      Difference  [T.1 − T.2]  (should be NIL if matched)
E9 | ⚠  Non-zero = mismatch. Contact deductor for correction statement before filing.
B10 | T.4
C10 |      Total TCS Credited (Part C of 26AS)
E10 | Tax Collected at Source — also eligible as credit [Sec 206C, IT Act 1961]
B11 | T.5
C11 |      Advance Tax Paid (from Advance Tax sheet)
E11 | Auto-linked from Advance Tax sheet — cumulative paid (I23)
B12 | T.6
C12 |      Self-Assessment Tax Paid (Challan 280 — Code 300)
E12 | Enter Self-Assessment Tax paid via Challan 280 before / at time of filing ITR
B13 | T.7
C13 |      TOTAL TAX CREDITS  [T.1 + T.4 + T.5 + T.6]
E13 | Total credits available to offset against final tax liability in ITR
B14 | T.8
C14 |      Total Tax Liability (New Regime — from Tax Computation)
E14 | Auto-linked — New Regime total tax liability (E104 in Tax Computation)
B15 | T.9
C15 |      TAX PAYABLE / (REFUND DUE)  [T.8 − T.7]
E15 | Positive = tax payable as self-assessment | Negative = refund due from IT Dept
B17 | SECTION B — TDS DETAIL  (Enter line by line from Form 26AS / AIS — Part A & A1)
B18 | S.No
C18 | Deductor Name ⏎ (as in Form 26AS)
E18 | TAN of ⏎ Deductor
F18 | Section ⏎ Code
J18 | TDS Amount ⏎ as per 26AS (₹)
K18 | TDS Amount ⏎ as per Books (₹)
L18 | Difference ⏎ (₹)
N18 | Remarks / Status
B19 | 1
C19 | Employer / Company Name
E19 | XXXXXXXXXXX
F19 | Sec 192
H19 | Salary Income — TDS by employer via Form 24Q
J19 | 0
K19 | 0
L19 | =J19-K19 | None
N19 | =IF(L19=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B20 | 2
C20 | Bank — Savings Interest
E20 | XXXXXXXXXXX
F20 | Sec 194A
H20 | Interest on Savings Bank Account
J20 | 0
K20 | 0
L20 | =J20-K20 | None
N20 | =IF(L20=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B21 | 3
C21 | Bank — Fixed Deposit (FD)
E21 | XXXXXXXXXXX
F21 | Sec 194A
H21 | Interest on Fixed Deposit / Recurring Deposit
J21 | 0
K21 | 0
L21 | =J21-K21 | None
N21 | =IF(L21=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B22 | 4
C22 | Mutual Fund — Dividend
E22 | XXXXXXXXXXX
F22 | Sec 194K
H22 | Dividend paid by Mutual Fund (equity/hybrid)
J22 | 0
K22 | 0
L22 | =J22-K22 | None
N22 | =IF(L22=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B23 | 5
C23 | Rent Payer (if applicable)
E23 | XXXXXXXXXXX
F23 | Sec 194I
H23 | Rent — deductor is individual/HUF (if >₹50K/month)
J23 | 0
K23 | 0
L23 | =J23-K23 | None
N23 | =IF(L23=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B24 | 6
C24 | Professional Fee Payer
E24 | XXXXXXXXXXX
F24 | Sec 194J
H24 | Professional / Technical Services fees
J24 | 0
K24 | 0
L24 | =J24-K24 | None
N24 | =IF(L24=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B25 | 7
C25 | VDA / Crypto Buyer
E25 | XXXXXXXXXXX
F25 | Sec 194S
H25 | VDA — 1% TDS deducted by buyer [Sec 115BB/115BBH, IT Act 1961]
J25 | 0
K25 | 0
L25 | =J25-K25 | None
N25 | =IF(L25=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B26 | 8
C26 | Online Gaming Platform
E26 | XXXXXXXXXXX
F26 | Sec 194BA
H26 | Online Gaming — 30% TDS on winnings [Sec 115BB/115BBH]
J26 | 0
K26 | 0
L26 | =J26-K26 | None
N26 | =IF(L26=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B27 | 9
C27 | Other Deductor — Specify
E27 | XXXXXXXXXXX
H27 | Enter nature of payment from your Form 26AS
J27 | 0
K27 | 0
L27 | =J27-K27 | None
N27 | =IF(L27=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B28 | 10
C28 | Other Deductor — Specify
E28 | XXXXXXXXXXX
H28 | Enter nature of payment from your Form 26AS
J28 | 0
K28 | 0
L28 | =J28-K28 | None
N28 | =IF(L28=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B29 | 11
C29 | Other Deductor — Specify
E29 | XXXXXXXXXXX
H29 | Enter nature of payment from your Form 26AS
J29 | 0
K29 | 0
L29 | =J29-K29 | None
N29 | =IF(L29=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B30 | 12
C30 | Other Deductor — Specify
E30 | XXXXXXXXXXX
H30 | Enter nature of payment from your Form 26AS
J30 | 0
K30 | 0
L30 | =J30-K30 | None
N30 | =IF(L30=0,"✅  Matched","⚠  Mismatch — verify with deductor") | None
B31 |   TOTAL TDS (Rows 19–30)
J31 | =SUM(J19:J30) | None
K31 | =SUM(K19:K30) | None
L31 | =SUM(L19:L30) | None
N31 | ← J31 feeds into Summary T.1 above
B33 | SECTION C — 26AS / AIS VERIFICATION CHECKLIST
B34 | CK.1
C34 |   Download Form 26AS
E34 | Go to incometax.gov.in → Login → e-File → Income Tax Returns → View Form 26AS (TRACES). Download for FY 2026-27 (Tax Year). Also download AIS (Annual Information Statement) from the same portal.
B35 | CK.2
C35 |   Verify each TDS entry
E35 | Match every TDS row in Section B above with Part A (TDS on salary) and Part A1 (TDS on non-salary) of Form 26AS. Verify TAN, deductor name, amount, and quarter carefully.
B36 | CK.3
C36 |   Check TCS credits
E36 | Part C of Form 26AS shows Tax Collected at Source — include in T.4 (Summary above). Common: TCS on foreign remittance (LRS), car purchase (>₹10L), luxury goods.
B37 | CK.4
C37 |   Mismatch resolution
E37 | If 26AS TDS ≠ Books TDS: (a) Contact deductor to check if TDS was deposited against correct PAN, (b) Ask deductor to file a TDS correction statement u/s 200A, (c) Do NOT claim TDS not in 26AS.
B38 | CK.5
C38 |   Section codes (IT Act 1961)
E38 | 393[192] Salary | 393[193] Securities | 393[194] Dividend | 393[194A] Other Interest | 393[194C] Contractor | 393[194D] Insurance | 393[194H] Commission | 393[194I] Rent | 393[194J] Professional | 393[194K] MF Dividend | 393[194S]/[194BA] VDA/Gaming
B39 | CK.6
C39 |   Rule 37BA — year of credit
E39 | TDS credit is allowed in the year of DEDUCTION (not the year of income receipt). If TDS was deducted in FY 2026-27, claim credit in AY 2027-28 ITR regardless of when income was earned.
B40 | CK.7
C40 |   Advance tax & self-assessment
E40 | Challan 280 payments (Advance Tax Code 100 / Self-Assessment Code 300) appear in Part C of 26AS. Verify challan BSR Code, serial number and date match your payment receipts.
B41 | CK.8
C41 |   ITR Form
E41 | Claim TDS credit in the correct ITR schedule: ITR-1/2 → Schedule TDS1 (salary) & TDS2 (other). ITR-3 → Schedule TDS1, TDS2, TDS3 (business). The amounts should match Form 26AS exactly.

## Sheet: Foreign Tax Credit  (range A1:I65, state: visible)
Merged: A65:I65, G43:H43, G52:H52, B54:F54, D58:G58, A37:C37, C8:F8, G42:H42, G11:H11, H63:I63, C7:F7, A27:I27, A3:I3, G8:H8, H58:I58, A26:I26, B52:F52, G24:I24, B43:F43, A57:I57, H59:I59, A2:I2, D59:G59, A47:I47, G7:H7, A5:I5, B42:F42, H60:I60, D60:G60, A14:I14, G10:H10, C6:F6, G53:H53, A24:D24, D63:G63, G6:H6, H61:I61, B50:F50, B53:F53, G49:H49, B44:F44, A13:I13, G45:H45, A39:I39, C10:F10, A48:I48, B40:F40, G55:H55, B49:F49, G51:H51, C9:F9, D61:G61, B55:F55, G54:H54, H62:I62, B51:F51, G41:H41, A1:I1, G50:H50, B45:F45, G44:H44, C11:F11, G40:H40, G9:H9, B41:F41, D62:G62

A1 | FOREIGN TAX CREDIT (FTC) COMPUTATION  |  Income Tax Act 2025  |  FY 2026-27 (AY 2027-28)
A2 | Sec 90 [DTAA Relief]  |  Sec 91 [Unilateral Relief]  |  Rule 128, IT Rules 2026  |  Form 67 — Mandatory Filing
A3 |    🔵 Yellow = Input (enter your data)   🟢 Teal = Auto-calculated   Convert foreign currency at RBI TT buying rate on last day of each quarter
A5 | SECTION A — ELIGIBILITY CHECK  [Section 238 & 240, IT Act 1961]
A6 | Ref
B6 | Particulars
C6 | Status (Auto)
G6 | Eligibility
I6 | Remarks
A7 | A.1
B7 | Residential Status (from Assessee Details)
C7 | See Assessee Details Sheet
I7 | Resident (ROR/RNOR) eligible for FTC. NR eligible only on India-source income doubly taxed abroad.
A8 | A.2
B8 | Eligible for FTC?
C8 | ROR / RNOR / NR
I8 | ROR: All foreign income eligible. RNOR: FTC on India-controlled foreign business income. NR: FTC on India-source income.
A9 | A.3
B9 | Did you pay tax in a foreign country on income also taxed in India?
C9 | Yes / No
I9 | If YES → complete Sections B & C. If NO → FTC claim does not arise.
A10 | A.4
B10 | Is there a DTAA between India and the foreign country?
C10 | Yes / No
I10 | Check India's DTAA list at https://incometax.gov.in. Sec 90 applies if YES; Sec 91 if NO.
A11 | A.5
B11 | Was Form 67 filed before due date of ITR?
C11 | Yes / No
I11 | MANDATORY — FTC disallowed if Form 67 not filed on time [Rule 128(9), IT Rules 2026]
A13 | SECTION B — FOREIGN INCOME & TAX DETAILS (Enter country-wise)  [Rule 128, IT Rules 2026 | Form 67]
A14 |   ⚠  Enter all foreign income separately per country. Use RBI TT Buying Rate for INR conversion. Disputed foreign taxes must NOT be claimed unless paid under protest and dispute proceedings pending.
A15 | S.No
B15 | Country Name
C15 | DTAA Exists? ⏎ (Sec 90/240)
D15 | Nature of Income ⏎ (Salary/Div/Int/CG etc.)
E15 | Gross Foreign ⏎ Income (₹)
F15 | Foreign Tax Paid ⏎ (₹ Equivalent)
G15 | RBI TT Rate ⏎ Used (₹/FC)
H15 | Treaty Article / ⏎ Applicable Rate (%)
I15 | Source Document ⏎ / TRC Details
A16 | 1
E16 | 0
F16 | 0
G16 | 0
A17 | 2
E17 | 0
F17 | 0
G17 | 0
A18 | 3
E18 | 0
F18 | 0
G18 | 0
A19 | 4
E19 | 0
F19 | 0
G19 | 0
A20 | 5
E20 | 0
F20 | 0
G20 | 0
A21 | 6
E21 | 0
F21 | 0
G21 | 0
A22 | 7
E22 | 0
F22 | 0
G22 | 0
A23 | 8
E23 | 0
F23 | 0
G23 | 0
A24 | TOTAL FOREIGN INCOME & TAX
E24 | =SUM(E16:E23) | None
F24 | =SUM(F16:F23) | None
A26 | SECTION C — FTC COMPUTATION  [Section 238 / 240, IT Act 1961 | Rule 128(6), IT Rules 2026]
A27 |   ℹ  FTC = LOWER OF (a) Foreign Tax Paid on that income, OR (b) Indian Tax payable on that income. For DTAA countries, also capped at lower of treaty rate & Indian rate. FTC cannot exceed Indian tax on total income.
A28 | S.No
B28 | Country & Nature of Income
C28 | DTAA / ⏎ Sec Applicable
D28 | Foreign Tax ⏎ Paid (₹) [B]
E28 | Indian Tax Rate ⏎ on Foreign Income
F28 | Indian Tax on ⏎ Foreign Income (₹) [A]
G28 | FTC Allowable ⏎ MIN(A,B) (₹)
H28 | Excess Foreign ⏎ Tax (B−A) (₹)
I28 | Relief Under ⏎ Section
A29 | 1
C29 | Sec 90
D29 | 0
E29 | 0
F29 | 0
G29 | =MIN(D29,F29) | None
H29 | =MAX(0,D29-F29) | None
I29 | Sec 90 / 240
A30 | 2
C30 | Sec 90
D30 | 0
E30 | 0
F30 | 0
G30 | =MIN(D30,F30) | None
H30 | =MAX(0,D30-F30) | None
I30 | Sec 90 / 240
A31 | 3
C31 | Sec 90
D31 | 0
E31 | 0
F31 | 0
G31 | =MIN(D31,F31) | None
H31 | =MAX(0,D31-F31) | None
I31 | Sec 90 / 240
A32 | 4
C32 | Sec 90
D32 | 0
E32 | 0
F32 | 0
G32 | =MIN(D32,F32) | None
H32 | =MAX(0,D32-F32) | None
I32 | Sec 90 / 240
A33 | 5
C33 | Sec 90
D33 | 0
E33 | 0
F33 | 0
G33 | =MIN(D33,F33) | None
H33 | =MAX(0,D33-F33) | None
I33 | Sec 90 / 240
A34 | 6
C34 | Sec 90
D34 | 0
E34 | 0
F34 | 0
G34 | =MIN(D34,F34) | None
H34 | =MAX(0,D34-F34) | None
I34 | Sec 90 / 240
A35 | 7
C35 | Sec 90
D35 | 0
E35 | 0
F35 | 0
G35 | =MIN(D35,F35) | None
H35 | =MAX(0,D35-F35) | None
I35 | Sec 90 / 240
A36 | 8
C36 | Sec 90
D36 | 0
E36 | 0
F36 | 0
G36 | =MIN(D36,F36) | None
H36 | =MAX(0,D36-F36) | None
I36 | Sec 90 / 240
A37 | TOTAL FTC ALLOWABLE
D37 | =SUM(D29:D36) | None
F37 | =SUM(F29:F36) | None
G37 | =SUM(G29:G36) | None
H37 | =SUM(H29:H36) | None
I37 | Enter Sec 90 for DTAA | Sec 91 for non-DTAA
A39 | SECTION D — NET TAX POSITION AFTER FTC  [Section 238 / 240, IT Act 1961]
A40 | D.1
B40 | Total Gross Tax Liability (from Tax Computation sheet)
G40 | ='Tax Computation'!E114 | None
I40 | Gross tax before TDS credits — from Tax Computation sheet (New Regime)
A41 | D.2
B41 | Total FTC Allowable (from Section C above)
G41 | =G37 | None
I41 | FTC = MIN(foreign tax paid, Indian tax on foreign income) per Rule 128
A42 | D.3
B42 | FTC Cannot Exceed Indian Tax on Foreign Income
G42 | =MIN(G37,F37) | None
I42 | Auto-checked: FTC capped at Indian tax on foreign income component only
A43 | D.4
B43 | Net Indian Tax After FTC
G43 | =MAX(0,'Tax Computation'!E114-G37) | None
I43 | Net tax payable after claiming FTC. Cannot be negative.
A44 | D.5
B44 | Excess Foreign Tax Not Allowed as Credit
G44 | =H37 | None
I44 | Excess foreign tax (B−A) cannot be refunded or carried forward under Indian law
A45 | D.6
B45 | Unilateral Relief (Sec 91) — Non-DTAA Countries Only
G45 | 0
I45 | Enter amount separately if claiming Sec 91 relief — 50% of doubly taxed amount (if reciprocal arrangement exists)
A47 | SECTION E — FORM 67 COMPLIANCE CHECKLIST  [Rule 128, IT Rules 2026 — MANDATORY for FTC]
A48 |   ⚠  CRITICAL: Form 67 must be filed on or before the due date for filing ITR (usually 31 July). FTC will be DISALLOWED if Form 67 is not filed in time — even if tax was genuinely paid abroad. [Rule 128(9), IT Rules 2026 | CBDT Circular No. 9/2021 still applicable]
A49 | E.1
B49 | Form 67 filed on e-filing portal (incometax.gov.in)?
G49 | Yes / No
I49 | File at: www.incometax.gov.in → e-File → Income Tax Forms → Form 67. File BEFORE ITR.
A50 | E.2
B50 | Date of filing Form 67
G50 | DD-MMM-YYYY
I50 | Must be ≤ ITR due date (31 Jul 2027 for non-audit; 31 Oct 2027 for audit cases)
A51 | E.3
B51 | Tax Residency Certificate (TRC) obtained from foreign country?
G51 | Yes / No
I51 | TRC mandatory for DTAA benefit claims [Sec 90 + Rule 21AB, IT Rules 2026]
A52 | E.4
B52 | Self-declaration in Form 10F filed (if TRC incomplete)?
G52 | Yes / No
I52 | Form 10F required if TRC does not contain all mandatory information per Rule 21AB
A53 | E.5
B53 | Documentary evidence of foreign tax payment retained?
G53 | Yes / No
I53 | Keep: Foreign tax return, tax payment receipts, bank statements, TDS certificates from foreign country
A54 | E.6
B54 | Foreign bank account reported in Schedule FA of ITR?
G54 | Yes / No
I54 | Mandatory for ROR. See Foreign Assets sheet. Non-disclosure = ₹10L penalty under Black Money Act.
A55 | E.7
B55 | Currency conversion evidence at RBI TT rates retained?
G55 | Yes / No
I55 | Maintain RBI TT buying rate for each quarter — used for INR conversion of foreign income & tax
A57 | SECTION F — PENALTY & CONSEQUENCES FOR FTC NON-COMPLIANCE  [IT Act 1961]
A58 | Ref
B58 | Default / Violation
C58 | Consequence
D58 | Remarks
H58 | Provision
A59 | F.1
B59 | Non-filing / Late Filing of Form 67
C59 | FTC DISALLOWED in full
D59 | FTC claim rejected even if tax genuinely paid abroad. File Form 67 BEFORE ITR.
H59 | Rule 128(9), IT Rules 2026
A60 | F.2
B60 | Underreporting of Income (due to excess FTC claimed)
C60 | Penalty = 50% of tax on under-reported income
D60 | If FTC overstated, ITO will add back income + levy penalty
H60 | Sec 270A, IT Act 1961
A61 | F.3
B61 | Misreporting / Fraudulent FTC Claim
C61 | Penalty = 200% of tax evaded
D61 | Applies if foreign tax documents are fabricated or foreign income concealed
H61 | Sec 270A, IT Act 1961
A62 | F.4
B62 | No TRC / Form 10F for DTAA Claim
C62 | DTAA benefit denied
D62 | DTAA rate cannot be applied. Tax at Indian domestic rate instead.
H62 | Sec 90 + Rule 21AB
A63 | F.5
B63 | Foreign tax disputed & not yet paid — claimed as FTC
C63 | FTC disallowed
D63 | Only PAID taxes qualify. Disputed taxes excluded unless paid under protest.
H63 | Rule 128(8), IT Rules 2026
A65 | KEY NOTES: (1) FTC is available to RESIDENTS (ROR & RNOR) on foreign taxes paid on income also taxable in India. (2) DTAA countries [Sec 90]: FTC = MIN(foreign tax, Indian tax, treaty rate). Consult specific DTAA article for rates. (3) Non-DTAA countries [Sec 91]: FTC = MIN(foreign tax paid, 50% of doubly taxed income in India). (4) SOURCE-WISE limit: FTC per country, per source of income — NOT pooled across countries/income types. (5) Foreign tax includes TDS/WHT deducted by foreign payer — attach foreign TDS certificate. (6) RBI TT Buying Rate: Use rate on last day of each quarter in which income is received. (7) Advance tax & self-assessment tax: Net tax after FTC must be paid as advance tax to avoid interest u/s 234B/234C. (8) MAT Liability: FTC is first set off against normal tax, then against MAT (if applicable) [Sec 90A, IT Act 1961].

## Sheet: Foreign Assets & Income  (range A1:J97, state: visible)
Merged: I81:J81, F76:H76, I95:J95, C80:E80, I89:J89, A43:J43, B88:G88, I76:J76, A15:D15, A49:J49, A6:J6, A76:B76, I83:J83, F78:H78, C77:E77, A75:J75, A3:J3, I94:J94, A55:J55, I84:J84, I77:J77, A97:J97, C84:E84, I80:J80, A4:J4, A79:B79, B87:G87, A31:J31, A67:J67, F77:H77, C81:E81, A7:J7, A25:J25, B91:G91, I88:J88, I82:J82, A18:J18, C79:E79, B93:G93, A2:J2, A86:J86, A77:B77, A83:B83, F79:H79, F81:H81, A78:B78, A80:B80, H15:J15, B95:G95, I87:J87, B89:G89, F82:H82, A61:J61, C78:E78, I79:J79, B90:G90, A74:J74, F84:H84, I90:J90, F80:H80, A82:B82, A17:J17, A19:J19, I91:J91, C76:E76, A84:B84, B92:G92, I93:J93, C82:E82, A1:J1, I92:J92, B94:G94, C83:E83, A37:J37, A81:B81, I78:J78, F83:H83

A1 | FOREIGN ASSET & INCOME DISCLOSURE  |  IT Act 2025  |  Black Money Act, 2015  |  FY 2026-27 (AY 2027-28)
A2 | Schedule FSI — Foreign Source Income  |  Schedule FA — Foreign Assets  |  Black Money (Undisclosed Foreign Income & Assets) Act, 2015
A3 |    ⚠  MANDATORY for ROR Assessees — Schedule FA must be filled even if no income earned from foreign assets. Penalty ₹10 Lakh for non-disclosure. Prosecution up to 10 years for wilful evasion [Black Money Act, 2015]
A4 |    🔵 Yellow = Input   🟢 Teal = Auto   Obligation: ROR Assessee MUST disclose ALL foreign assets & income. RNOR/NR: Disclose India-controlled foreign business income in Schedule FSI.
A6 | SCHEDULE FSI — FOREIGN SOURCE INCOME DETAILS  [ITR Schedule FSI | Sec 90/240, IT Act 1961]
A7 |   ℹ  Report ALL income from foreign sources here — whether remitted to India or retained abroad. ROR must report worldwide income. This feeds into the FTC claim in the "Foreign Tax Credit" sheet.
A8 | S.No
B8 | Country Name & Code
C8 | Head of Income ⏎ (Salary/HP/PGBP/CG/OS)
D8 | DTAA Article ⏎ (if applicable)
E8 | Gross Income ⏎ from that Country (₹)
F8 | Taxes Paid / ⏎ Deducted Abroad (₹)
G8 | FTC Claimed ⏎ in India (₹)
H8 | Taxable in ⏎ India? (Y/N)
I8 | Applicable ⏎ Tax Rate
J8 | Remarks / Source
A9 | 1
E9 | 0
F9 | 0
G9 | 0
H9 | Yes
A10 | 2
E10 | 0
F10 | 0
G10 | 0
H10 | Yes
A11 | 3
E11 | 0
F11 | 0
G11 | 0
H11 | Yes
A12 | 4
E12 | 0
F12 | 0
G12 | 0
H12 | Yes
A13 | 5
E13 | 0
F13 | 0
G13 | 0
H13 | Yes
A14 | 6
E14 | 0
F14 | 0
G14 | 0
H14 | Yes
A15 | TOTALS
E15 | =SUM(E9:E14) | None
F15 | =SUM(F9:F14) | None
G15 | =SUM(G9:G14) | None
A17 | SCHEDULE FA — FOREIGN ASSET DISCLOSURE  [ITR Schedule FA | Black Money Act, 2015 | Sec 285, IT Act 1961]
A18 |   ⚠  MANDATORY for ALL Resident Ordinarily Resident (ROR) Assessees — regardless of whether income earned. Report peak balance/investment value and total gross income from each asset during FY 2026-27 (1 Apr 2026 – 31 Mar 2027).
A19 | FA-1 — FOREIGN DEPOSITORY ACCOUNTS  [Savings, Chequing, Fixed Deposit, etc.]
A20 | Category
B20 | Country & Institution Name
C20 | Account No. / ⏎ Asset Identifier
D20 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E20 | Peak Value during ⏎ FY 2026-27 (₹)
F20 | Closing Value ⏎ 31 Mar 2027 (₹)
G20 | Gross Income ⏎ from Asset (₹)
H20 | Income ⏎ Head
I20 | Taxes Paid ⏎ Abroad (₹)
J20 | FTC Claimed ⏎ (₹)
A21 | FA-1.1
E21 | 0
F21 | 0
G21 | 0
I21 | 0
J21 | 0
A22 | FA-1.2
E22 | 0
F22 | 0
G22 | 0
I22 | 0
J22 | 0
A23 | FA-1.3
E23 | 0
F23 | 0
G23 | 0
I23 | 0
J23 | 0
A25 | FA-2 — FOREIGN CUSTODIAL ACCOUNTS  [Brokerage, Demat, Securities accounts held with foreign custodian]
A26 | Category
B26 | Country & Institution Name
C26 | Account No. / ⏎ Asset Identifier
D26 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E26 | Peak Value during ⏎ FY 2026-27 (₹)
F26 | Closing Value ⏎ 31 Mar 2027 (₹)
G26 | Gross Income ⏎ from Asset (₹)
H26 | Income ⏎ Head
I26 | Taxes Paid ⏎ Abroad (₹)
J26 | FTC Claimed ⏎ (₹)
A27 | FA-2.1
E27 | 0
F27 | 0
G27 | 0
I27 | 0
J27 | 0
A28 | FA-2.2
E28 | 0
F28 | 0
G28 | 0
I28 | 0
J28 | 0
A29 | FA-2.3
E29 | 0
F29 | 0
G29 | 0
I29 | 0
J29 | 0
A31 | FA-3 — FOREIGN EQUITY & DEBT INTEREST  [Shares, Bonds, Debentures, MF units in foreign entities]
A32 | Category
B32 | Country & Institution Name
C32 | Account No. / ⏎ Asset Identifier
D32 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E32 | Peak Value during ⏎ FY 2026-27 (₹)
F32 | Closing Value ⏎ 31 Mar 2027 (₹)
G32 | Gross Income ⏎ from Asset (₹)
H32 | Income ⏎ Head
I32 | Taxes Paid ⏎ Abroad (₹)
J32 | FTC Claimed ⏎ (₹)
A33 | FA-3.1
E33 | 0
F33 | 0
G33 | 0
I33 | 0
J33 | 0
A34 | FA-3.2
E34 | 0
F34 | 0
G34 | 0
I34 | 0
J34 | 0
A35 | FA-3.3
E35 | 0
F35 | 0
G35 | 0
I35 | 0
J35 | 0
A37 | FA-4 — FOREIGN CASH VALUE INSURANCE / ANNUITY CONTRACTS
A38 | Category
B38 | Country & Institution Name
C38 | Account No. / ⏎ Asset Identifier
D38 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E38 | Peak Value during ⏎ FY 2026-27 (₹)
F38 | Closing Value ⏎ 31 Mar 2027 (₹)
G38 | Gross Income ⏎ from Asset (₹)
H38 | Income ⏎ Head
I38 | Taxes Paid ⏎ Abroad (₹)
J38 | FTC Claimed ⏎ (₹)
A39 | FA-4.1
E39 | 0
F39 | 0
G39 | 0
I39 | 0
J39 | 0
A40 | FA-4.2
E40 | 0
F40 | 0
G40 | 0
I40 | 0
J40 | 0
A41 | FA-4.3
E41 | 0
F41 | 0
G41 | 0
I41 | 0
J41 | 0
A43 | FA-5 — FINANCIAL INTEREST IN FOREIGN ENTITY  [Proprietorship, Partnership, LLC, Trust beneficial interest]
A44 | Category
B44 | Country & Institution Name
C44 | Account No. / ⏎ Asset Identifier
D44 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E44 | Peak Value during ⏎ FY 2026-27 (₹)
F44 | Closing Value ⏎ 31 Mar 2027 (₹)
G44 | Gross Income ⏎ from Asset (₹)
H44 | Income ⏎ Head
I44 | Taxes Paid ⏎ Abroad (₹)
J44 | FTC Claimed ⏎ (₹)
A45 | FA-5.1
E45 | 0
F45 | 0
G45 | 0
I45 | 0
J45 | 0
A46 | FA-5.2
E46 | 0
F46 | 0
G46 | 0
I46 | 0
J46 | 0
A47 | FA-5.3
E47 | 0
F47 | 0
G47 | 0
I47 | 0
J47 | 0
A49 | FA-6 — IMMOVABLE PROPERTY OUTSIDE INDIA  [Land, Building, Apartment, Commercial property]
A50 | Category
B50 | Country & Institution Name
C50 | Account No. / ⏎ Asset Identifier
D50 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E50 | Peak Value during ⏎ FY 2026-27 (₹)
F50 | Closing Value ⏎ 31 Mar 2027 (₹)
G50 | Gross Income ⏎ from Asset (₹)
H50 | Income ⏎ Head
I50 | Taxes Paid ⏎ Abroad (₹)
J50 | FTC Claimed ⏎ (₹)
A51 | FA-6.1
E51 | 0
F51 | 0
G51 | 0
I51 | 0
J51 | 0
A52 | FA-6.2
E52 | 0
F52 | 0
G52 | 0
I52 | 0
J52 | 0
A53 | FA-6.3
E53 | 0
F53 | 0
G53 | 0
I53 | 0
J53 | 0
A55 | FA-7 — OTHER CAPITAL ASSETS OUTSIDE INDIA  [Gold, Jewellery, Art, Vehicles, any other asset]
A56 | Category
B56 | Country & Institution Name
C56 | Account No. / ⏎ Asset Identifier
D56 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E56 | Peak Value during ⏎ FY 2026-27 (₹)
F56 | Closing Value ⏎ 31 Mar 2027 (₹)
G56 | Gross Income ⏎ from Asset (₹)
H56 | Income ⏎ Head
I56 | Taxes Paid ⏎ Abroad (₹)
J56 | FTC Claimed ⏎ (₹)
A57 | FA-7.1
E57 | 0
F57 | 0
G57 | 0
I57 | 0
J57 | 0
A58 | FA-7.2
E58 | 0
F58 | 0
G58 | 0
I58 | 0
J58 | 0
A59 | FA-7.3
E59 | 0
F59 | 0
G59 | 0
I59 | 0
J59 | 0
A61 | FA-8 — SIGNING AUTHORITY IN FOREIGN ACCOUNTS  [Accounts where you have signing rights but not beneficial owner]
A62 | Category
B62 | Country & Institution Name
C62 | Account No. / ⏎ Asset Identifier
D62 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E62 | Peak Value during ⏎ FY 2026-27 (₹)
F62 | Closing Value ⏎ 31 Mar 2027 (₹)
G62 | Gross Income ⏎ from Asset (₹)
H62 | Income ⏎ Head
I62 | Taxes Paid ⏎ Abroad (₹)
J62 | FTC Claimed ⏎ (₹)
A63 | FA-8.1
E63 | 0
F63 | 0
G63 | 0
I63 | 0
J63 | 0
A64 | FA-8.2
E64 | 0
F64 | 0
G64 | 0
I64 | 0
J64 | 0
A65 | FA-8.3
E65 | 0
F65 | 0
G65 | 0
I65 | 0
J65 | 0
A67 | FA-9 — TRUSTS CREATED OUTSIDE INDIA  [Settlor / Trustee / Beneficiary position in foreign trust]
A68 | Category
B68 | Country & Institution Name
C68 | Account No. / ⏎ Asset Identifier
D68 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
E68 | Peak Value during ⏎ FY 2026-27 (₹)
F68 | Closing Value ⏎ 31 Mar 2027 (₹)
G68 | Gross Income ⏎ from Asset (₹)
H68 | Income ⏎ Head
I68 | Taxes Paid ⏎ Abroad (₹)
J68 | FTC Claimed ⏎ (₹)
A69 | FA-9.1
E69 | 0
F69 | 0
G69 | 0
I69 | 0
J69 | 0
A70 | FA-9.2
E70 | 0
F70 | 0
G70 | 0
I70 | 0
J70 | 0
A71 | FA-9.3
E71 | 0
F71 | 0
G71 | 0
I71 | 0
J71 | 0
A74 | BLACK MONEY (UNDISCLOSED FOREIGN INCOME & ASSETS) IMPOSITION OF TAX ACT, 2015 — PENALTY & PROSECUTION SUMMARY
A75 |   ⚠  The Black Money Act is a SEPARATE legislation — penalties and prosecutions are IN ADDITION to income tax liability under IT Act 1961.
A76 | Section (BMA 2015)
C76 | Default / Non-compliance
F76 | Penalty / Tax / Consequence
I76 | Additional Notes
A77 | Sec 10, BMA
C77 | Tax on Undisclosed Foreign Income / Asset
F77 | Tax @ 30% of FMV of undisclosed foreign income/asset (in addition to regular income tax)
I77 | FMV as per BMA Rules. NO deductions, exemptions or set-off allowed.
A78 | Sec 41, BMA
C78 | Penalty for Undisclosed Foreign Income / Asset
F78 | Penalty = 3 × Tax payable = 90% of FMV of undisclosed asset
I78 | Penalty is 3 TIMES the tax (30%). Total burden = 30% tax + 90% penalty = 120% of FMV.
A79 | Sec 43, BMA
C79 | Failure to disclose Foreign Asset in ITR / Schedule FA
F79 | Penalty = ₹10,00,000 (₹10 Lakh) — flat
I79 | Per non-disclosed asset. Even if no income — existence of asset not reported = ₹10L per asset.
A80 | Sec 44, BMA
C80 | Failure to file ITR (when required due to foreign assets)
F80 | Penalty = ₹5,00,000 (₹5 Lakh) — flat
I80 | Applies when assessee fails to file return despite holding foreign assets.
A81 | Sec 49, BMA
C81 | Prosecution for wilful attempt to evade tax on foreign income
F81 | Rigorous Imprisonment: 3 to 10 years + Fine
I81 | No compounding allowed. Separate from prosecution under IT Act 1961.
A82 | Sec 50, BMA
C82 | Failure to furnish Return / Schedule FA
F82 | Rigorous Imprisonment: 6 months to 7 years + Fine
I82 | Criminal prosecution in addition to civil penalties above.
A83 | Sec 85, BMA
C83 | Agreements with foreign jurisdictions for information exchange
F83 | Information received under FATCA / CRS / FEMA used for BMA proceedings
I83 | India has CRS/FATCA agreements with 100+ countries. Foreign bank data auto-shared with India.
A84 | IT Act, Sec 270A
C84 | Underreporting of income (includes undisclosed foreign income)
F84 | 50% of tax (underreporting) or 200% of tax (misreporting)
I84 | In addition to BMA penalties. Both laws apply simultaneously.
A86 | FOREIGN INCOME & ASSET COMPLIANCE CHECKLIST — FY 2026-27
A87 | Ref
B87 | Compliance Item
H87 | Status
I87 | Notes
A88 | CL-1
B88 | Schedule FSI filled in ITR for all foreign source income?
H88 | Yes / No / NA
I88 | Mandatory for ROR. Required for all heads of income sourced from foreign country.
A89 | CL-2
B89 | Schedule FA filled for ALL foreign assets (FA-1 to FA-9)?
H89 | Yes / No / NA
I89 | Even nil-income assets must be disclosed. Peak value + closing value required.
A90 | CL-3
B90 | Form 67 filed for Foreign Tax Credit (FTC)?
H90 | Yes / No / NA
I90 | Must be filed BEFORE ITR. FTC disallowed if Form 67 not filed on time.
A91 | CL-4
B91 | TRC (Tax Residency Certificate) obtained from foreign country?
H91 | Yes / No / NA
I91 | Mandatory for DTAA benefit [Sec 90, IT Act 1961 + Rule 21AB].
A92 | CL-5
B92 | FEMA compliance for foreign assets (RBI reporting, ODI forms)?
H92 | Yes / No / NA
I92 | Foreign investments may require FEMA-LRS, ODI, or OPI reporting to RBI. Consult CA.
A93 | CL-6
B93 | FATCA/CRS self-certification submitted to Indian financial institutions?
H93 | Yes / No / NA
I93 | Indian banks/brokers share data with foreign jurisdictions. Ensure consistency.
A94 | CL-7
B94 | Foreign income included in advance tax computation?
H94 | Yes / No / NA
I94 | FTC reduces Indian tax but advance tax must be paid on net Indian tax liability.
A95 | CL-8
B95 | ITR form selection correct? (ITR-2 / ITR-3 required for foreign assets)
H95 | Yes / No / NA
I95 | ITR-1 (Sahaj) CANNOT be used if foreign assets or foreign income exist.
A97 | KEY NOTES: (1) India has signed DTAA with 90+ countries — check applicable treaty on incometax.gov.in. (2) CRS/FATCA: India receives auto-data on Indian residents' foreign accounts from 100+ countries — FULL DISCLOSURE MANDATORY. (3) RNOR assessees: Only India-controlled foreign business income to be reported in Schedule FSI; foreign assets must still be in Schedule FA. (4) NR assessees: Not required to report foreign assets in Schedule FA, but India-source income taxed abroad may qualify for FTC. (5) ITR Form: Use ITR-2 (no business income) or ITR-3 (with business income) — ITR-1 not applicable when foreign income/assets exist. (6) Revised Return: If foreign assets/income were missed, file revised return before 31 Dec 2027 to avoid BMA prosecution. (7) Double taxation: Even if full FTC available, non-disclosure of foreign assets is a separate BMA offence — do not confuse. (8) Legal advice: Foreign asset taxation is complex — consult a qualified CA / tax counsel before filing.

## Sheet: Special Tax Rates  (range A1:H36, state: visible)
Merged: B36:H36, B8:H8, B17:H17, B26:H26, B4:H4, B2:H2, B3:H3, B5:H5, B31:H31

B2 | SPECIAL INCOME TAX RATES — INCOME TAX ACT 2025  |  FY 2026-27
B3 | Incomes taxed at FLAT / SPECIAL rates — NOT at normal slab rates | Sec 74, 75, 76, 109 | IT Act 2025
B4 |   ⚠  Rebate u/s 87A is NOT available on special rate incomes. Surcharge & 4% Cess applicable on all.
B6 | Ref
C6 | Type of Special Income
D6 | Holding Period / Condition
E6 | Tax Rate
F6 | New Regime
G6 | Old Regime
H6 | Section (IT Act 2025)
B8 |   ► SHORT-TERM CAPITAL GAINS
B9 | Sec 75
C9 | Listed Equity Shares (STT paid)
D9 | ≤ 12 months
E9 | 20%
F9 | 20% FLAT
G9 | 20% FLAT
H9 | Sec 75 [Old: 111A]
B10 | Sec 75
C10 | Units of Equity-Oriented Mutual Funds (STT paid)
D10 | ≤ 12 months
E10 | 20%
F10 | 20% FLAT
G10 | 20% FLAT
H10 | Sec 75 [Old: 111A]
B11 | Sec 75
C11 | Units of Business Trust (STT paid)
D11 | ≤ 12 months
E11 | 20%
F11 | 20% FLAT
G11 | 20% FLAT
H11 | Sec 75 [Old: 111A]
B12 | Sec 67
C12 | Immovable Property
D12 | ≤ 24 months
E12 | Slab Rate
F12 | Normal Slabs
G12 | Normal Slabs
H12 | Sec 67
B13 | Sec 67
C13 | Gold / Jewellery
D13 | ≤ 24 months
E13 | Slab Rate
F13 | Normal Slabs
G13 | Normal Slabs
H13 | Sec 67
B14 | Sec 67
C14 | Debt Mutual Funds (from 1-Apr-2023)
D14 | Any period
E14 | Slab Rate
F14 | Normal Slabs
G14 | Normal Slabs
H14 | Sec 67 (always STCG)
B15 | Sec 67
C15 | Unlisted Bonds / Debentures (from 1-Apr-2023)
D15 | Any period
E15 | Slab Rate
F15 | Normal Slabs
G15 | Normal Slabs
H15 | Sec 67 (always STCG)
B16 | Sec 67
C16 | Any Other Capital Asset (not above)
D16 | ≤ 36 months
E16 | Slab Rate
F16 | Normal Slabs
G16 | Normal Slabs
H16 | Sec 67
B17 |   ► LONG-TERM CAPITAL GAINS
B18 | Sec 76
C18 | Listed Equity Shares (STT paid) — Gains > ₹1.25L
D18 | > 12 months
E18 | 12.5%
F18 | 12.5% FLAT (above ₹1.25L exempt)
G18 | 12.5% FLAT (above ₹1.25L exempt)
H18 | Sec 76 [Old: 112A]
B19 | Sec 76
C19 | Equity-Oriented Mutual Funds (STT paid)
D19 | > 12 months
E19 | 12.5%
F19 | 12.5% (above ₹1.25L exempt)
G19 | 12.5% (above ₹1.25L exempt)
H19 | Sec 76 [Old: 112A]
B20 | Sec 74
C20 | Immovable Property (after 23-Jul-2024)
D20 | > 24 months
E20 | 12.5%
F20 | 12.5% (NO indexation)
G20 | 12.5% (NO indexation)
H20 | Sec 74 [Old: 112]
B21 | Sec 74
C21 | Immovable Property (before 23-Jul-2024)
D21 | > 24 months
E21 | Choice
F21 | 12.5% w/o idx OR 20% w/ idx
G21 | 12.5% w/o idx OR 20% w/ idx
H21 | Sec 74 [Old: 112]
B22 | Sec 74
C22 | Gold / Jewellery (after 23-Jul-2024)
D22 | > 24 months
E22 | 12.5%
F22 | 12.5% (NO indexation)
G22 | 12.5% (NO indexation)
H22 | Sec 74 [Old: 112]
B23 | Sec 74
C23 | Listed Bonds / Debentures
D23 | > 12 months
E23 | 12.5%
F23 | 12.5% (NO indexation)
G23 | 12.5% (NO indexation)
H23 | Sec 74 [Old: 112]
B24 | Sec 74
C24 | Unlisted Shares
D24 | > 24 months
E24 | 12.5%
F24 | 12.5% (NO indexation)
G24 | 12.5% (NO indexation)
H24 | Sec 74 [Old: 112]
B25 | Sec 74
C25 | Any Other Asset
D25 | > 36 months
E25 | 12.5%
F25 | 12.5% (NO indexation)
G25 | 12.5% (NO indexation)
H25 | Sec 74 [Old: 112]
B26 |   ► OTHER SOURCES — FLAT RATE SPECIAL INCOMES
B27 | Sec 109
C27 | Lottery / Crossword / Puzzle / Game Shows
D27 | -
E27 | 30%
F27 | 30% FLAT (NO deduction)
G27 | 30% FLAT (NO deduction)
H27 | Sec 109 [Old: 115BB]
B28 | Sec 109
C28 | Horse Racing Winnings
D28 | -
E28 | 30%
F28 | 30% FLAT
G28 | 30% FLAT
H28 | Sec 109 [Old: 115BB]
B29 | Sec 109
C29 | VDA / Crypto / NFT (Virtual Digital Assets)
D29 | -
E29 | 30%
F29 | 30% FLAT (NO loss set-off)
G29 | 30% FLAT (NO loss set-off)
H29 | Sec 109 [Old: 115BBH]
B30 | Sec 109
C30 | Online Gaming Winnings (each win)
D30 | -
E30 | 30%
F30 | 30% FLAT (TDS u/s 393)
G30 | 30% FLAT (TDS u/s 393)
H30 | Sec 109 [Old: 115BBJ]
B31 |   ► NRI — SPECIAL TAX RATES
B32 | Sec 77
C32 | NRI — Interest on Foreign Currency Bonds/NRE
D32 | -
E32 | Exempt/Special
F32 | As per treaty / exempt
G32 | As per treaty / exempt
H32 | Sec 77 [Old: 115A]
B33 | Sec 77
C33 | NRI — Dividend on Foreign Currency Shares
D33 | -
E33 | 20%
F33 | 20% (no deductions)
G33 | 20% (no deductions)
H33 | Sec 77 [Old: 115A]
B34 | Sec 77
C34 | NRI — LTCG on Foreign Currency Assets
D34 | -
E34 | 12.5%
F34 | 12.5% (no indexation)
G34 | 12.5% (no indexation)
H34 | Sec 77 [Old: 115A]
B36 | IMPORTANT NOTES ON SPECIAL RATE INCOMES (IT Act 2025): ⏎  ⏎ 1. REBATE u/s 87A: NOT available on incomes taxed at special rates. Even if your total normal income is below ₹12L (new regime zero-tax), you MUST pay full tax on STCG, LTCG, Lottery, VDA, Online Gaming. ⏎  ⏎ 2. STCG EQUITY (Sec 75): Rate raised from 15% → 20% w.e.f. 23-Jul-2024 (Finance Act 2024). Applies to listed equity shares & equity MFs (STT-paid transactions). ⏎  ⏎ 3. LTCG EQUITY (Sec 76): Exemption threshold ₹1.25 lakh per Tax Year (raised from ₹1L). Rate 12.5% (raised from 10%). Grandfathering: Cost = higher of actual or 31-Jan-2018 market price. ⏎  ⏎ 4. PROPERTY LTCG (Sec 74): After 23-Jul-2024 — 12.5% WITHOUT indexation. For property purchased before 23-Jul-2024 — taxpayer may choose lower of: 12.5% (no idx) or 20% (with CII indexation). ⏎  ⏎ 5. VDA / CRYPTO (Sec 109): 30% flat. 1% TDS deducted by buyer u/s 393 [old: 194S]. NO deduction for cost of acquisition (except purchase cost). NO loss set-off with any other head. No carry forward of losses. ⏎  ⏎ 6. ONLINE GAMING (Sec 109): 30% on each winning (net of entry fee). TDS at source u/s 393 [old: 194BA]. No slab benefit. No 87A rebate. ⏎  ⏎ 7. DEBT MF / MLDs (from 1-Apr-2023): Always STCG regardless of holding period — taxed at normal slab rates. ⏎  ⏎ 8. SURCHARGE & CESS: 4% H&E Cess applies on ALL tax including special rate taxes. Surcharge applies at normal rates on special rate incomes too.

## Sheet: Section Mapping  (range A1:E56, state: visible)
Merged: B8:E8, B6:E6, B29:E29, B15:E15, B24:E24, B19:E19, B34:E34, B2:E2, B3:E3, B42:E42, A49:D49

B2 | SECTION MAPPING: Income Tax Act 1961 → Income Tax Act 2025
B3 | For reference while filing returns from Tax Year 2026-27 (AY 2027-28 onwards)
B5 | Old Section (1961)
C5 | Description
D5 | New Section (2025)
E5 | Remarks
B6 |   ► HEAD OF INCOME
B7 | Sec 14
C7 | Heads of Income
D7 | Sec 13
E7 | Same 5 heads retained
B8 |   ► SALARY
B9 | Sec 15
C9 | Salaries — Chargeability
D9 | Sec 16
E9 | Consolidated salary provisions
B10 | Sec 16
C10 | Deductions from Salary (Std Ded)
D10 | Sec 19
E10 | Std ded: ₹75K (new) / ₹50K (old)
B11 | Sec 17
C11 | Perquisites / Profits in lieu
D11 | Sec 17/18
E11 | Perquisite valuation: IT Rules 2026
B12 | Sec 10(13A)
C12 | HRA Exemption
D12 | Schedule II
E12 | Moved to Schedule II
B13 | Sec 10(5)
C13 | LTA Exemption
D13 | Schedule II
E13 | Moved to Schedule II
B14 | Sec 10(14)
C14 | Children Edu Allowance
D14 | Schedule II
E14 | Raised: ₹3,000/child/month
B15 |   ► HOUSE PROPERTY
B16 | Sec 22-27
C16 | Income from House Property
D16 | Sec 20–24
E16 | Consolidated HP provisions
B17 | Sec 23
C17 | Annual Value Determination
D17 | Sec 21
E17 | Clarified for vacant/deemed let-out
B18 | Sec 24
C18 | Deductions (Std+Loan Interest)
D18 | Sec 22
E18 | 30% std ded + interest; explicit for SOP+LOP
B19 |   ► PGBP
B20 | Sec 28
C20 | Chargeability of PGBP
D20 | Sec 26
E20 | Consolidated PGBP
B21 | Sec 30-37
C21 | Allowable Deductions
D21 | Sec 28–34
E21 | Sec 37 general ded → Sec 34
B22 | Sec 44AD/ADA
C22 | Presumptive Taxation
D22 | Sec 58
E22 | 44AD+44ADA+44AE merged into Sec 58
B23 | Sec 44AB
C23 | Tax Audit Threshold
D23 | Sec 63
E23 | Threshold: ₹10Cr (digital), ₹5Cr (cash)
B24 |   ► CAPITAL GAINS
B25 | Sec 45
C25 | Capital Gains — Chargeability
D25 | Sec 67
E25 | Capital gains provisions
B26 | Sec 111A
C26 | STCG — Equity @ 15%/20%
D26 | Sec 75
E26 | Rate: 20% (from 23-Jul-2024)
B27 | Sec 112A
C27 | LTCG — Equity @ 10%/12.5%
D27 | Sec 76
E27 | Rate: 12.5%; Exempt: ₹1.25L
B28 | Sec 112
C28 | LTCG — Other Assets @ 20%
D28 | Sec 74
E28 | Rate: 12.5% (no indexation)
B29 |   ► OTHER SOURCES
B30 | Sec 56
C30 | Income from Other Sources
D30 | Sec 100
E30 | Residual head
B31 | Sec 115BB
C31 | Lottery/Gambling @ 30%
D31 | Sec 109
E31 | 30% flat — no deductions
B32 | Sec 115BBH
C32 | VDA / Crypto @ 30%
D32 | Sec 109
E32 | 30% flat — no loss set-off
B33 | Sec 115BBJ
C33 | Online Gaming @ 30%
D33 | Sec 109
E33 | 30% on each win
B34 |   ► DEDUCTIONS
B35 | Sec 80C
C35 | PF/ELSS/PPF/LIC deduction
D35 | Sec 123
E35 | Max ₹1.5L — old regime only
B36 | Sec 80CCD(1B)
C36 | NPS Additional
D36 | Sec 126
E36 | Max ₹50K — old regime only
B37 | Sec 80CCD(2)
C37 | Employer NPS contribution
D37 | Sec 126
E37 | 14% salary — BOTH regimes
B38 | Sec 80D
C38 | Health Insurance
D38 | Sec 124
E38 | Old regime only
B39 | Sec 80E
C39 | Education Loan Interest
D39 | Sec 125
E39 | Old regime only
B40 | Sec 80G
C40 | Donations
D40 | Sec 128
E40 | Old regime only
B41 | Sec 80TTA/80TTB
C41 | Interest Deduction
D41 | Sec 130
E41 | Old regime — max ₹10K/₹50K
B42 |   ► TAX & COMPLIANCE
B43 | Sec 87A
C43 | Rebate
D43 | Sec 87A (unchanged)
E43 | New: ≤₹12L=full rebate; Old: ≤₹5L=₹12,500
B44 | Sec 202
C44 | New Tax Regime
D44 | Sec 202
E44 | Default regime from 1-Apr-2026 (IT Act 2025)
B45 | Sec 192
C45 | TDS on Salary
D45 | Sec 393
E45 | All TDS consolidated under Sec 393
B46 | Sec 194S
C46 | TDS on VDA
D46 | Sec 393
E46 | 1% TDS on VDA transfers
B47 | Sec 139
C47 | Return Filing
D47 | Sec 432–440
E47 | Due dates unchanged
A49 | ► FOREIGN TAX CREDIT & FOREIGN ASSETS
A50 | Sec 90
B50 | Double Tax Relief — DTAA
C50 | Sec 238
D50 | Same relief; TRC + Form 67 mandatory
A51 | Sec 90A
B51 | DTAA with specified territories/associations
C51 | Sec 239
D51 | Same as old 90A
A52 | Sec 91
B52 | Unilateral Relief (Non-DTAA)
C52 | Sec 240
D52 | 50% of doubly taxed income; reciprocal basis
A53 | Rule 128
B53 | FTC Computation & Form 67
C53 | Rule 128, IT Rules 2026
D53 | Form 67 — file before ITR due date
A54 | Sch FA
B54 | Foreign Asset Disclosure in ITR
C54 | Schedule FA (ITR)
D54 | BMA 2015: ₹10L penalty per non-disclosed asset
A55 | Sch FSI
B55 | Foreign Source Income in ITR
C55 | Schedule FSI (ITR)
D55 | Country-wise, head-wise; links to FTC claim
A56 | Sec 139(1)
B56 | Return with foreign asset/income
C56 | Sec 432-440
D56 | ITR-2 or ITR-3 mandatory; ITR-1 not allowed

## Sheet: Quick Comparison  (range A1:E25, state: visible)
Merged: B2:E2

B2 | QUICK COMPARISON — New Regime vs Old Regime | IT Act 2025 | FY 2026-27 (AY 2027-28)
C3 | NEW REGIME (Sec 202)
B4 | Provision
C4 | NEW REGIME (Sec 202)
D4 | OLD REGIME (Optional)
E4 | Remark
B5 | Default / Opt-in
C5 | DEFAULT from 1-Apr-2026 (IT Act 2025)
D5 | Requires annual opt-in (Form 10IEA for business)
E5 | No switching mid-year for business/profession
B6 | Standard Deduction
C6 | ₹75,000
D6 | ₹50,000
E6 | Raised in IT Act 2025 for new regime
B7 | Children's Edu Allowance
C7 | NOT available
D7 | ₹3,000/child/month (2 children)
E7 | Raised from ₹100 to ₹3,000 in IT Act 2025
B8 | Hostel Allowance
C8 | NOT available
D8 | ₹9,000/child/month (2 children)
E8 | Raised from ₹300 to ₹9,000 in IT Act 2025
B9 | HRA Exemption
C9 | NOT available
D9 | Available — actual formula
E9 | Min(HRA, 50% basic, excess rent)
B10 | LTA Exemption
C10 | NOT available
D10 | Available with proof
E10 | 2 journeys in 4-year block
B11 | Home Loan Interest (SOP)
C11 | NOT available
D11 | Up to ₹2,00,000
E11 | Sec 22, IT Act 2025
B12 | Sec 123 [80C] Deduction
C12 | NOT available
D12 | Up to ₹1,50,000
E12 | PF, ELSS, PPF, LIC, Tuition
B13 | Sec 126 [80CCD(1B)] NPS
C13 | NOT available
D13 | Up to ₹50,000
E13 | Additional NPS contribution
B14 | Employer NPS [80CCD(2)]
C14 | 14% of salary — ALLOWED
D14 | 14% of salary — ALLOWED
E14 | Allowed in BOTH regimes [Sec 126]
B15 | Sec 124 [80D] Health Ins.
C15 | NOT available
D15 | ₹25K self / ₹50K senior parent
E15 | Old regime only
B16 | Sec 130 [80TTA/TTB]
C16 | NOT available
D16 | ₹10K savings / ₹50K senior
E16 | Old regime only
B17 | Professional Tax
C17 | NOT available
D17 | Actual (max ₹2,400)
E17 | Sec 19, IT Act 2025
B18 | Tax Year Zero-tax Limit
C18 | ₹12,00,000 (with rebate)
D18 | ₹5,00,000 (with rebate)
E18 | 87A rebate: new→₹12L; old→₹5L
B19 | LTCG / STCG (special rates)
C19 | SAME RATES as old regime
D19 | SAME RATES as new regime
E19 | Rates uniform across both regimes
B20 | Lottery / VDA / Crypto (30%)
C20 | 30% FLAT — same
D20 | 30% FLAT — same
E20 | No regime distinction for special rates
B21 | Surcharge
C21 | 10% to 37%
D21 | 10% to 37%
E21 | Identical structure, both regimes
B22 | Cess
C22 | 4% H&E Cess
D22 | 4% H&E Cess
E22 | On tax + surcharge
B23 | TDS (Salary)
C23 | Form 24Q — revised format
D23 | Form 24Q — revised format
E23 | Sec 393, IT Act 2025
B24 | Form 16
C24 | New format from FY 2026-27
D24 | New format from FY 2026-27
E24 | IT Rules 2026 — new Part A & B
B25 | Return Filing
C25 | ITR forms — TY 2026-27
D25 | ITR forms — TY 2026-27
E25 | Available from Apr 2027
