# Workbook: Tax_Computation_FY_2025-26_Professional_1.xlsx

Format: each line is `CELL | value` or, for formulas, `CELL | =FORMULA | cached result`. Rows are listed top to bottom; use these formulas to rebuild the same calculations in code.

## Sheet: Dashboard  (range A1:F54, state: visible)
Merged: A54:F54, A24:B24, D27:F27, A15:B15, D34:E34, A27:C27, A3:F3, D31:E31, A2:F2, A16:B16, A42:F42, A5:F5, D32:E32, A25:F25, A18:B18, A35:C35, A38:F38, A21:B21, A13:F13, D28:E28, A14:B14, A23:B23, A17:B17, A22:B22, A20:B20, A36:C36, D30:E30, D33:E33, A19:B19, D29:E29, A45:F45, A6:C6, D36:F36, D6:F6, D35:E35

A2 | 📊  INCOME TAX DASHBOARD  —  FY 2025-26  |  AY 2026-27  |  IT Act 1961
A3 |   🟡 Yellow cells in source sheets = Input   🟢 Teal = Auto-calculated   All values auto-update when you fill data in the 4 source sheets
A5 |   👤  ASSESSEE PROFILE
A6 |    Personal Particulars
D6 |    Residential Status & Filing Info
B7 | Assessee Name
C7 | ='Assessee Details'!D7 | Anindo Sengupta
D7 | Residential Status
E7 | ='Assessee Details'!D25 | NR — Non-Resident
B8 | PAN Number
C8 | ='Assessee Details'!D11 | AEGPS7894J
D8 | Taxability Scope
E8 | ='Assessee Details'!D26 | Only India-sourced income taxable in India
B9 | Date of Birth
C9 | ='Assessee Details'!D8 | 1976-02-11
D9 | Age Category
E9 | ='Assessee Details'!D10 | Individual (Below 60 yrs)
B10 | Age (as on 31-Mar-2027)
C10 | ='Assessee Details'!D9 | 51 years
D10 | Assessee Status
E10 | ='Assessee Details'!D13 | Individual
B11 | Tax Year
C11 | ='Assessee Details'!D14 | 2025-26
D11 | Filing Type
E11 | ='Assessee Details'!D15 | Original Return
A13 |   🧮  TAX COMPUTATION SUMMARY  (FY 2025-26)
A14 |   Particulars
C14 | New Regime (₹)
D14 | Old Regime (₹)
E14 | Difference (₹)
A15 |   Gross Total Income (GTI)
C15 | ='Tax Computation'!E68 | 642111
D15 | ='Tax Computation'!H68 | 642111
E15 | ='Tax Computation'!H68-'Tax Computation'!E68 | 0
A16 |   Less: Chapter VI-A Deductions
C16 | ='Tax Computation'!E77 | 0
D16 | ='Tax Computation'!H77 | 150000
E16 | ='Tax Computation'!H77-'Tax Computation'!E77 | 150000
A17 |   Total Taxable Income (TTI)
C17 | ='Tax Computation'!E79 | 642111
D17 | ='Tax Computation'!H79 | 492111
E17 | ='Tax Computation'!H79-'Tax Computation'!E79 | -150000
A18 |   Tax on Normal Income (before rebate)
C18 | ='Tax Computation'!E88 | 12105.550000000001
D18 | ='Tax Computation'!H88 | 12105.550000000001
E18 | ='Tax Computation'!H88-'Tax Computation'!E88 | 0
A19 |   Less: Rebate u/s 87A
C19 | ='Tax Computation'!E98 | 0
D19 | ='Tax Computation'!H98 | 0
E19 | ='Tax Computation'!H98-'Tax Computation'!E98 | 0
A20 |   Tax on Special Rate Incomes
C20 | ='Tax Computation'!E96 | 399115.15999999986
D20 | ='Tax Computation'!H96 | 399115.15999999986
E20 | ='Tax Computation'!H96-'Tax Computation'!E96 | 0
A21 |   Health & Education Cess (4%)
C21 | ='Tax Computation'!E103 | 16448.828399999995
D21 | ='Tax Computation'!H103 | 16448.828399999995
E21 | ='Tax Computation'!H103-'Tax Computation'!E103 | 0
A22 |   ★ TOTAL TAX LIABILITY (incl. Cess)
C22 | ='Tax Computation'!E104 | 427670
D22 | ='Tax Computation'!H104 | 427670
E22 | ='Tax Computation'!H104-'Tax Computation'!E104 | 0
A23 |   Effective Tax Rate
C23 | ='Tax Computation'!E105 | 0.6660374919601129
D23 | ='Tax Computation'!H105 | 0.6660374919601129
A24 |    Effective Tax Rate
C24 | ='Tax Computation'!E106 | 0
D24 | ='Tax Computation'!H106 | 0
E24 | ='Tax Computation'!H106-'Tax Computation'!E106 | 0
A25 | =IF('Tax Computation'!E104<'Tax Computation'!H104,"✅  RECOMMENDED: NEW REGIME saves ₹"&TEXT(ABS('Tax Computation'!H104-'Tax Computation'!E104),"#,##0")&" vs Old Regime","✅  RECOMMENDED: OLD REGIME saves ₹"&TEXT(ABS('Tax Computation'!E104-'Tax Computation'!H104),"#,##0")&" vs New Regime") | ✅  RECOMMENDED: OLD REGIME saves ₹0 vs New Regime
A27 |   📊  TAX PAYABLE / REFUND SUMMARY  (FY 2025-26)
D27 |    📋  TDS CREDIT (26AS / AIS)
A28 |   Particulars
B28 | New Regime (₹)
C28 | Old Regime (₹)
D28 |   Particulars
F28 | Amount (₹)
A29 |   Total Tax Liability (incl. Cess)
B29 | ='Tax Computation'!E104 | 427670
C29 | ='Tax Computation'!H104 | 427670
D29 |   TDS as per Form 26AS / AIS
F29 | ='TDS Credit - 26AS'!J31 | 791121
A30 |   Less: TDS / TCS as per Form 26AS
B30 | ='TDS Credit - 26AS'!J31 | 791121
C30 | ='TDS Credit - 26AS'!J31 | 791121
D30 |   TDS as per Books / Form 16
F30 | ='TDS Credit - 26AS'!K31 | 791121
A31 |   Less: Advance Tax Paid (Q1–Q4)
B31 | ='Tax Computation'!E126 | 0
C31 | ='Tax Computation'!E126 | 0
D31 |   Difference (26AS vs Books)
F31 | ='TDS Credit - 26AS'!L31 | 0
A32 |   Less: Self-Assessment Tax Paid
B32 | ='Tax Computation'!E148 | 0
C32 | ='Tax Computation'!E148 | 0
D32 |   Advance Tax Paid (cumulative)
F32 | ='Tax Computation'!E126 | 0
A33 |   Add: Interest u/s 234A + 234B + 234C
B33 | ='Tax Computation'!E141 | 0
C33 | ='Tax Computation'!H141 | 0
D33 |   Self-Assessment Tax Paid
F33 | ='Tax Computation'!E148 | 0
A34 |   ★  NET TAX PAYABLE / (REFUND DUE)
B34 | ='Tax Computation'!E156 | -363451
C34 | ='Tax Computation'!H156 | -363451
D34 |   Total Tax Credits (TDS + AT + SAT)
F34 | ='TDS Credit - 26AS'!J31+'Tax Computation'!E126+'Tax Computation'!E148 | 791121
A35 | ='Tax Computation'!C157 | ✅  REFUND DUE of ₹3,63,451 — Claim refund in ITR | Credited to bank account on file
D35 |   Total Tax Liability (New Regime)
F35 | ='Tax Computation'!E104 | 427670
A36 | ='Tax Computation'!E108 | 0
D36 | =IF('TDS Credit - 26AS'!L31=0,"✅  All TDS entries MATCHED","⚠  Mismatch — check 26AS sheet") | ✅  All TDS entries MATCHED
A38 |   🗂  QUICK NAVIGATION — Click to jump to any sheet
B39 |   1️⃣  Assessee Details
C39 |   2️⃣  Tax Computation
D39 |   3️⃣  Advance Tax
E39 |   4️⃣  TDS Credit - 26AS
B40 |   5️⃣  Foreign Tax Credit
C40 |   6️⃣  Foreign Assets & Income
D40 |   7️⃣  Quick Comparison
E40 |   8️⃣  Quick Reference
A42 |   ⚠  This dashboard updates automatically when you enter data in the source sheets. Enter all inputs in yellow cells only. | IT Act 1961 | FY 2025-26 (AY 2026-27)
A45 |   🌐  NON-RESIDENT TAX SUMMARY  —  NR Provisions Auto-active when Residential Status = NR
A46 |   Particulars
C46 | NR Amount (₹)
D46 | Section
E46 | Remarks
A47 |   Residential Status
C47 | ='Assessee Details'!D25 | NR — Non-Resident
D47 | Sec 6
E47 | Auto from Assessee Details — NR / RNOR / ROR
A48 |   Taxability Scope
C48 | ='Assessee Details'!D26 | Only India-sourced income taxable in India
D48 | Sec 5(2)
E48 | NR = India-source income only
A49 |   Total India-Sourced Income (NR)
C49 | ='Tax Computation'!E177 | 0
D49 | Sec 5(2)
E49 | Auto-summed from NR income section
A50 |   Total NR Tax (Special Rates — Sec 115A/115E)
C50 | ='Tax Computation'!G209 | 0
D50 | Sec 115A/115E
E50 | 20%/10% flat on investment income/LTCG
A51 |   Surcharge on NR Tax
C51 | ='Tax Computation'!G210 | 0
D51 | Sec 2(37A)
E51 | Same surcharge schedule as residents
A52 |   Cess on NR Tax (4%)
C52 | ='Tax Computation'!G211 | 0
D52 | Sec 2(37A)
E52 | 4% H&E Cess
A53 |   ★ TOTAL NR TAX LIABILITY (incl. Cess)
C53 | ='Tax Computation'!G212 | 0
D53 | Sec 115A + 115E
E53 | Complete NR tax outgo
A54 |   ⚠  NR KEY: No Sec 87A rebate | No age-based exemption | No Chapter VI-A on 115A income | Sec 195 TDS mandatory | DTAA may reduce withholding rates | TRC + Form 10F required for DTAA benefit

## Sheet: Assessee Details  (range A1:H65, state: visible)
Merged: E45:H45, E26:H26, C40:H40, E7:H7, E25:H25, E32:H32, B5:H5, E37:H37, B62:H65, E22:H22, B41:H41, B4:H4, E12:H12, E43:H43, E21:H21, E33:H33, B3:H3, E24:H24, E42:H42, E14:H14, E23:H23, E39:H39, E8:H8, B18:H18, B27:H27, E35:H35, E20:H20, E44:H44, E38:H38, E29:H29, B2:H2, E19:H19, E10:H10, E13:H13, B55:C55, E9:H9, B17:H17, E31:H31, E34:H34, E6:H6, E30:H30, E15:H15, E46:H46, E11:H11, B28:H28, E36:H36
Dropdowns/validation: D13 list "Individual,HUF,AOP / BOI,Firm / LLP,Company"; D15 list "Original Return,Revised Return,Belated Return,Updated Return (ITR-U)"; D23:D24 list "Yes,No"

B2 | ASSESSEE DETAILS  |  Income Tax Act, 1961  |  FY 2025-26 (AY 2026-27)
B3 | Personal particulars, Residential Status & Address — Cross-referenced across all computation sheets
B4 |    🔵 Yellow cells = Input (enter your data)   🟢 Teal cells = Auto-calculated   All amounts in Indian Rupees (₹)
B5 | SECTION A — PERSONAL PARTICULARS
B6 | Ref
C6 | Field
D6 | Details / Value
E6 | Notes
B7 | A.1
C7 | Assessee Full Name
D7 | Anindo Sengupta
E7 | Enter name exactly as on PAN Card
B8 | A.2
C8 | Date of Birth
D8 | 1976-02-11
E8 | Format: DD-MMM-YYYY  |  Age auto-calculates from this
B9 | A.3
C9 | Age as on 31-Mar-2026 (last day of FY 2025-26)
D9 | =IF(D8="","—  (Enter DOB above)",DATEDIF(D8,DATE(2027,3,31),"Y")&" years") | 51 years
E9 | Auto-calculated from DOB above. Drives Old Regime age-based slab selection.
B10 | A.4
C10 | Age Category (drives Old Regime tax slabs)
D10 | =IF(D8="","—  (Enter DOB above)",IF(IFERROR(DATEDIF(D8,DATE(2027,3,31),"Y"),0)>=80,"Super Senior Citizen (80+ yrs)",IF(IFERROR(DATEDIF(D8,DATE(2027,3,31),"Y"),0)>=60,"Senior Citizen (60-79 yrs)","Individual (Below 60 yrs)"))) | Individual (Below 60 yrs)
E10 | Below 60 = standard slabs | Senior (60–79) = ₹3L exemption | Super Senior (80+) = ₹5L exemption
B11 | A.5
C11 | PAN Number (Permanent Account Number)
D11 | AEGPS7894J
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
D14 | 2025-26
E14 | FY 2025-26  |  Assessment Year: 2025-26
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
C20 | No. of days stayed in India during FY 2025-26
D20 | 42
E20 | Count actual days physically present in India (1 Apr 2025 – 31 Mar 2026). Max = 366.
B21 | B.2
C21 | Total days in India during preceding 4 FYs (FY 2021-22 + 2022-23 + 2023-24 + 2024-25)
D21 | 140
E21 | Sum of actual days in India in each of the 4 preceding previous years.
B22 | B.3
C22 | Total days in India during preceding 7 FYs (FY 2018-19 to 2024-25)
D22 | 558
E22 | Needed to determine RNOR status (≤ 729 days = RNOR). Sum of preceding 7 FYs.
B23 | B.4
C23 | Are you an Indian Citizen / PIO leaving India for employment abroad, OR crew of an Indian ship?
D23 | No
E23 | If YES: 60-day + 365-day rule (B.2) does NOT apply. Only ≥182 days rule applies.
B24 | B.5
C24 | Were you Non-Resident in 9 out of the preceding 10 Previous Years?
D24 | No
E24 | If YES → qualifies for RNOR status (taxed only on India-sourced income).
B25 | ★
C25 | AUTO-DETERMINED: RESIDENTIAL STATUS
D25 | =IF(OR(D20>=182,AND(D20>=60,D21>=365,D23="No")),IF(OR(D24="Yes",D22<=729),"RNOR — Resident but Not Ordinarily Resident","ROR — Resident and Ordinarily Resident"),"NR — Non-Resident") | NR — Non-Resident
E25 | ROR → World-wide income taxable in India. RNOR → India income + India-controlled foreign business. NR → India-sourced income only.
C26 | Taxability Scope
D26 | =IF(D25="ROR — Resident and Ordinarily Resident","Global income taxable in India (all foreign income + Indian income)",IF(D25="RNOR — Resident but Not Ordinarily Resident","India-sourced income + Income from business/profession set up in India","Only India-sourced income taxable in India")) | Only India-sourced income taxable in India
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
D35 | =IF(D30="NRI — Employment abroad","Yes — Chapter XII-A applicable",IF(D30="NRI — Business abroad","Yes — Chapter XII-A applicable",IF(D30="NRI — Seafarer/Ship crew","Yes — Chapter XII-A applicable","No — Normal NR provisions apply"))) | Yes — Chapter XII-A applicable
E35 | Chapter XII-A (Sec 115C–115I) applies to NRIs (Indian citizens or PIOs) with investment income. Concessional rates, no Chapter VI-A deductions, no return required if tax fully withheld.
B36 | B.NR7
C36 | Aadhaar Mandatory? (NR exemption u/s 139AA Proviso)
D36 | =IF(OR(D25="NR — Non-Resident",D25="RNOR — Resident but Not Ordinarily Resident"),"Exempt — Aadhaar not mandatory for NR/RNOR","Mandatory — must be linked with PAN") | Exempt — Aadhaar not mandatory for NR/RNOR
E36 | NR/RNOR assessees are exempt from Aadhaar-PAN linking requirement. [Sec 139AA Proviso, IT Act 1961 | CBDT Circular No. 7/2022]
B37 | B.NR8
C37 | Deemed Resident — Sec 6(1A) applicable?
D37 | =IF(AND(D25="NR — Non-Resident",D30="NRI — Employment abroad"),"Check: If nil/no tax in country of residence → Deemed Resident [Sec 6(1A)]","Not applicable") | Check: If nil/no tax in country of residence → Deemed Resident [Sec 6(1A)]
E37 | Sec 6(1A) introduced via Finance Act 2020: Indian citizen (not liable to tax in any other country / territory) → deemed resident. Taxed as RNOR (India-source + India-controlled business income).
B38 | B.NR9
C38 | ITR Form to be Filed
D38 | =IF(D25="NR — Non-Resident","ITR-2 (or ITR-3 if business income) — NR cannot file ITR-1",IF(D25="RNOR — Resident but Not Ordinarily Resident","ITR-2 or ITR-3 — RNOR cannot file ITR-1","ITR-1 / ITR-2 / ITR-3 depending on income type")) | ITR-2 (or ITR-3 if business income) — NR cannot file ITR-1
E38 | NR / RNOR cannot use ITR-1 (Sahaj). Must use ITR-2 (no business income) or ITR-3 (business income). Schedule FSI, Schedule FA and Schedule TR mandatory.
B39 | B.NR10
C39 | Return Filing Exemption u/s 115G applicable?
D39 | =IF(AND(D35="Yes",OR(D36="Yes — Chapter XII-A applicable",ISNUMBER(SEARCH("Chapter XII-A",D36)))),"Possibly Exempt — verify: income only investment income + LTCG, tax fully withheld at source","Not applicable — return must be filed") | Not applicable — return must be filed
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
D44 | 3051
E44 | Residential / Registered address
B45 | C.2
C45 | Name of Premises / Building / Village
D45 | Ruby Avenue
E45 | As applicable
B46 | C.3
C46 | Road / Street / Post Office
E46 | Enter full street name
B47 | C.4
C47 | Area / Locality
D47 | San Jose
E47 | Neighbourhood / Colony / Layout
B48 | C.5
C48 | District
E48 | District Name
B49 | C.6
C49 | State
D49 | California
E49 | As per ITR dropdown — State/Union Territory
B50 | C.7
C50 | PIN Code
D50 | 95135
E50 | 6-digit postal code
B51 | C.8
C51 | Country
D51 | United States of America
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
Merged: C36:I36, B109:I109, C150:I150, E235:I235, C8:I8, B3:I3, B199:I199, C67:I67, E234:I234, B214:I214, E231:I231, C69:I69, H6:I6, C18:I18, C78:I78, B221:I221, B2:I2, E236:I236, B229:I229, C62:I62, E230:I230, C108:I108, B6:B7, B166:I166, B179:I179, C89:I89, E6:F6, C97:I97, C26:I26, E232:I232, C128:I128, C35:I35, C47:I47, C54:I54, C143:I143, C120:I120, C55:I55, E237:I237, C44:I44, C9:I9, C80:I80, B51:I51, B164:I164, C43:I43, B160:I160, E233:I233, C6:C7, B189:I189, B110:I110, B163:I163, C27:I27, B4:I4

B2 | INCOME TAX COMPUTATION STATEMENT — FY 2025-26  |  Income Tax Act, 1961
B3 | All 5 Heads of Income  |  New Regime (Sec 115BAC) vs Old Regime  |  Effective 1 April 2025
B4 |    🔵 Blue cells = Input (edit these)   ⚫ Black cells = Formulas   Source: IT Act 1961 — Sec 15–17 (Salaries), 22–27 (HP), 28–44 (PGBP), 45–55A (CG), 56–59 (OS), 115BAC (New Regime)
B6 | Ref
C6 | Particulars
E6 | NEW REGIME  (Default — Section 115BAC)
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
E11 | =E10*0.4 | 0
F11 | 40% of Basic (typical)
H11 | =H10*0.4 | 0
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
E17 | =E10+E11+E12+E13+E14+E15+E16 | 0
H17 | =H10+H11+H12+H13+H14+H15+H16 | 0
C18 |      Less: Exemptions & Standard Deduction (Sec 16(ia))
B19 | Sch.II
C19 |      Less: HRA Exemption u/s 10(13A)
E19 | 0
F19 | N/A — Not available in New Regime
H19 | =MIN(H11,H10*0.5,MAX(0,180000-H10*0.1)) | 0
I19 | Min(Actual HRA, 50% Basic, Rent-10%Basic) [Sch.II, IT Act 1961]
B20 | Sch.II
C20 |      Less: LTA Exemption
E20 | 0
F20 | N/A — New Regime
H20 | =MIN(H13,25000) | 0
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
F23 | ₹75,000 — Sec 16(ia), IT Act 1961
H23 | 50000
I23 | ₹50,000 [Sec 16(ia), IT Act 1961]
B24 | Sec 19
C24 |      Less: Professional Tax
E24 | 0
F24 | N/A — New Regime
H24 | 2500
I24 | Max ₹2,400 p.a.
C25 |   NET INCOME FROM SALARIES (A)
E25 | =MAX(0,E17-E19-E20-E21-E22-E23-E24) | 0
H25 | =MAX(0,H17-H19-H20-H21-H22-H23-H24) | 0
B26 | S.2
C26 |   HEAD 2 — INCOME FROM HOUSE PROPERTY  [Sec 14(b) | Sec 22–27, IT Act 1961]
C27 |      Property Details
B28 | Sec 20
C28 |      Gross Annual Rent Received / Receivable
E28 | 620920
F28 | Enter annual rent received
H28 | 620920
I28 | Enter annual rent received
B29 | Sec 21
C29 |      Less: Municipal Tax Paid
E29 | 0
F29 | Actual taxes paid to local body
H29 | 0
I29 | Actual taxes paid to local body
B30 | Sec 21
C30 |      Net Annual Value (NAV)
E30 | =MAX(0,E28-E29) | 620920
H30 | =MAX(0,H28-H29) | 620920
B31 | Sec 22
C31 |      Less: Standard Deduction @ 30% of NAV
E31 | =E30*0.3 | 186276
F31 | 30% of NAV [Sec 24, IT Act 1961]
H31 | =H30*0.3 | 186276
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
E34 | =E30-E31-E32-E33 | 434644
H34 | =H30-H31-H32-H33 | 434644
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
E42 | =MAX(0,E37-E38-E39-E40+E41) | 0
H42 | =MAX(0,H37-H38-H39-H40+H41) | 0
B43 | S.4
C43 |   HEAD 4 — CAPITAL GAINS  [Sec 14(d) | Sec 45–55A, IT Act 1961]  ★ SPECIAL RATES
C44 |      Short-Term Capital Gains (STCG)
B45 | Sec 111A
C45 |      STCG — Listed Equity Shares / Equity MFs (STT paid)
E45 | 259730
F45 | ★ Special Rate: 20% flat (no slab)
H45 | 259730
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
E48 | 2902353.279999999
F48 | ★ Special Rate: 12.5% on (LTCG − ₹1,25,000 exemption)
H48 | 2902353.279999999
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
E52 | =E46 | 0
F52 | Added to normal income (slab rates)
H52 | =H46 | 0
I52 | Added to normal income (old slab rates)
C53 |   NET CAPITAL GAINS AT SLAB RATE (D)  [Special rate CG → Sheet 2]
E53 | =E52 | 0
H53 | =H52 | 0
B54 | S.5
C54 |   HEAD 5 — INCOME FROM OTHER SOURCES  [Sec 14(e) | Sec 56–59, IT Act 1961]
C55 |      Income at Normal Slab Rates
B56 | Sec 100
C56 |      Interest — Savings Bank Account
E56 | 80383
F56 | Add actual interest earned
H56 | 80383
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
E61 | 127084
F61 | Enter all other income
H61 | 127084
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
E65 | =E56+E57+E58+E59+E60+E61 | 207467
H65 | =H56+H57+H58+H59+H60+H61 | 207467
C66 |   NET INCOME FROM OTHER SOURCES — SLAB RATE (E)
E66 | =E65 | 207467
F66 | Special rate incomes (Lottery/VDA) → Sheet 2
H66 | =H65 | 207467
I66 | Special rate incomes → Sheet 2
B67 | GTI
C67 |   GROSS TOTAL INCOME  [A + B + C + D + E]
C68 |   GROSS TOTAL INCOME (GTI)
E68 | =E25+E34+E42+E53+E66 | 642111
H68 | =H25+H34+H42+H53+H66 | 642111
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
H71 | 0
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
H73 | 0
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
H76 | 0
I76 | Max ₹10,000 [Sec 80TTA]
C77 |   TOTAL CHAPTER VI-A DEDUCTIONS
E77 | =E70+E71+E72+E73+E74+E75+E76 | 0
H77 | =H70+H71+H72+H73+H74+H75+H76 | 150000
B78 | TTI
C78 |   TOTAL TAXABLE INCOME  [GTI − Chapter VI-A]
C79 |   TOTAL TAXABLE INCOME (TTI)
E79 | =MAX(0,E68-E77) | 642111
H79 | =MAX(0,H68-H77) | 492111
B80 | TAX
C80 |   TAX ON NORMAL TAXABLE INCOME — SLAB-WISE  [Sec 115BAC, IT Act 1961]
C81 | Nil — Up to ₹4,00,000
E81 | 0
F81 | Nil
H81 | 0
I81 | ≤₹2.5L(Below 60) / ≤₹3L(Senior 60-79) / ≤₹5L(Super Senior 80+) — Auto from Assessee Details
C82 | 5% — ₹4L to ₹8L
E82 | =MAX(0,MIN(E79,800000)-400000)*0.05 | 12105.550000000001
F82 | @ 5%
H82 | =IF('Assessee Details'!D10="Super Senior Citizen (80+ yrs)",0,IF('Assessee Details'!D10="Senior Citizen (60-79 yrs)",MAX(0,MIN(H79,500000)-300000)*0.05,MAX(0,MIN(H79,500000)-250000)*0.05)) | 12105.550000000001
I82 | @ 5% — Auto age-adjusted: <60:₹2.5-5L | Sr:₹3-5L | Super Sr: NIL [via Assessee Details]
C83 | 10% — ₹8L to ₹12L
E83 | =MAX(0,MIN(E79,1200000)-800000)*0.1 | 0
F83 | @ 10%
H83 | =MAX(0,MIN(H79,1000000)-500000)*0.2 | 0
I83 | @ 20% — ₹5L to ₹10L (same for all age groups)
C84 | 15% — ₹12L to ₹16L
E84 | =MAX(0,MIN(E79,1600000)-1200000)*0.15 | 0
F84 | @ 15%
H84 | =MAX(0,H79-1000000)*0.3 | 0
I84 | @ 30% — Above ₹10L (same for all age groups)
C85 | 20% — ₹16L to ₹20L
E85 | =MAX(0,MIN(E79,2000000)-1600000)*0.2 | 0
F85 | @ 20%
I85 | N/A
C86 | 25% — ₹20L to ₹24L
E86 | =MAX(0,MIN(E79,2400000)-2000000)*0.25 | 0
F86 | @ 25%
I86 | N/A
C87 | 30% — Above ₹24L
E87 | =MAX(0,E79-2400000)*0.3 | 0
F87 | @ 30%
I87 | N/A
C88 |   TAX ON NORMAL INCOME (Before Rebate)
E88 | =SUM(E81:E87) | 12105.550000000001
H88 | =SUM(H81:H87) | 12105.550000000001
B89 | SP
C89 |   TAX ON SPECIAL RATE INCOMES  ★  [Sec 111A, 112A, 112, 115BB, 115BBH — computed separately]
B90 | Sec 111A
C90 |      Tax on STCG — Equity @ 20%
E90 | =E45*0.2 | 51946
F90 | 20% FLAT (Auto: E45×20%) — No slab | No 87A rebate | Surcharge capped @ 15%
H90 | =H45*0.2 | 51946
I90 | 20% FLAT (Auto: H45×20%) — No slab | No 87A rebate | Surcharge capped @ 15%
B91 | Sec 112A
C91 |      Tax on LTCG — Equity @ 12.5% (above ₹1.25L)
E91 | =MAX(0,E48-125000)*0.125 | 347169.15999999986
F91 | 12.5% on (LTCG−₹1,25,000) Auto: MAX(0,E48−125000)×12.5% | No 87A rebate
H91 | =MAX(0,H48-125000)*0.125 | 347169.15999999986
I91 | 12.5% on (LTCG−₹1,25,000) Auto: MAX(0,H48−125000)×12.5% | No 87A rebate
B92 | Sec 74
C92 |      Tax on LTCG — Property @ 12.5%
E92 | =E49*0.125 | 0
F92 | 12.5% FLAT (Auto: E49×12.5%) — No indexation from 23-Jul-2024 | No 87A rebate
H92 | =H49*0.125 | 0
I92 | 12.5% FLAT (Auto: H49×12.5%) — No indexation from 23-Jul-2024 | No 87A rebate
B93 | Sec 74
C93 |      Tax on LTCG — Other Assets @ 12.5%
E93 | =E50*0.125 | 0
F93 | 12.5% — No indexation | No 87A rebate
H93 | =H50*0.125 | 0
I93 | 12.5% | No 87A rebate
B94 | Sec 115BB/115BBH
C94 |      Tax on Lottery / Gambling / Games @ 30%
E94 | =E63*0.3 | 0
F94 | 30% flat — No deduction, No rebate, TDS u/s
H94 | =H63*0.3 | 0
I94 | 30% flat — No deduction, No rebate
B95 | Sec 115BB/115BBH
C95 |      Tax on VDA / Crypto / NFT @ 30%
E95 | =E64*0.3 | 0
F95 | 30% flat. 1% TDS on buyer. No loss set-off allowed.
H95 | =H64*0.3 | 0
I95 | 30% flat. 1% TDS on buyer.
C96 |   TOTAL TAX ON SPECIAL RATE INCOMES
E96 | =E90+E91+E92+E93+E94+E95 | 399115.15999999986
H96 | =H90+H91+H92+H93+H94+H95 | 399115.15999999986
B97 | REB
C97 |   REBATE (Sec 87A), SURCHARGE & CESS
B98 | Sec 87A
C98 |      Rebate u/s 87A
E98 | =IF((E79+E45+E48+E49+E50+E63+E64)<=1200000,E88,0) | 0
F98 | ⚠ Total Income (incl. CG/Lottery/VDA) must be ≤₹12L for New Regime rebate (max ₹60,000). Special rate incomes NOT rebatable. [Sec 87A, IT Act 1961]
H98 | =IF((H79+H45+H48+H49+H50+H63+H64)<=500000,MIN(H88,12500),0) | 0
I98 | ⚠ Total Income must be ≤₹5L for Old Regime rebate (₹12,500 max). Special rate incomes excluded. [Sec 87A, IT Act 1961]
C99 |      Normal Tax after Rebate
E99 | =MAX(0,E88-E98) | 12105.550000000001
H99 | =MAX(0,H88-H98) | 12105.550000000001
C100 |   Total Tax (Normal + Special) Before Surcharge
E100 | =E99+E96 | 411220.70999999985
F100 | Surcharge threshold: TOTAL income below (Normal + CG + Lottery/VDA) — see row 101
H100 | =H99+H96 | 411220.70999999985
B101 | SRCH
C101 |      Surcharge — based on TOTAL income (Normal + CG + Lottery + VDA)
E101 | =ROUND((E99+E94+E95)*IF((E79+E45+E48+E49+E50+E63+E64)>20000000,0.25,IF((E79+E45+E48+E49+E50+E63+E64)>10000000,0.15,IF((E79+E45+E48+E49+E50+E63+E64)>5000000,0.1,0)))+(E90+E91+E92+E93)*MIN(IF((E79+E45+E48+E49+E50+E63+E64)>20000000,0.25,IF((E79+E45+E48+E49+E50+E63+E64)>10000000,0.15,IF((E79+E45+E48+E49+E50+E63+E64)>5000000,0.1,0))),0.15),0) | 0
F101 | 10%>₹50L | 15%>₹1Cr | 25%>₹2Cr (New Regime: MAX 25%; 37% removed). Based on TOTAL income (incl. CG/Lottery/VDA). CG surcharge CAPPED at 15%.
H101 | =ROUND((H99+H94+H95)*IF((H79+H45+H48+H49+H50+H63+H64)>50000000,0.37,IF((H79+H45+H48+H49+H50+H63+H64)>20000000,0.25,IF((H79+H45+H48+H49+H50+H63+H64)>10000000,0.15,IF((H79+H45+H48+H49+H50+H63+H64)>5000000,0.1,0))))+(H90+H91+H92+H93)*MIN(IF((H79+H45+H48+H49+H50+H63+H64)>50000000,0.37,IF((H79+H45+H48+H49+H50+H63+H64)>20000000,0.25,IF((H79+H45+H48+H49+H50+H63+H64)>10000000,0.15,IF((H79+H45+H48+H49+H50+H63+H64)>5000000,0.1,0)))),0.15),0) | 0
I101 | 10%>₹50L | 15%>₹1Cr | 25%>₹2Cr | 37%>₹5Cr (Old Regime). Based on TOTAL income. CG surcharge CAPPED at 15%. [IT Act 1961]
C102 |   Tax + Surcharge
E102 | =E100+E101 | 411220.70999999985
H102 | =H100+H101 | 411220.70999999985
C103 |      Health & Education Cess @ 4%
E103 | =E102*0.04 | 16448.828399999995
F103 | 4% on (tax + surcharge) — both regimes
H103 | =H102*0.04 | 16448.828399999995
I103 | 4% on (tax + surcharge)
C104 |   TOTAL TAX LIABILITY (incl. Cess)
E104 | =ROUND(E102+E103,0) | 427670
F104 | Include TDS already deducted via Form 24Q / Sec 393
H104 | =ROUND(H102+H103,0) | 427670
I104 | Include TDS already deducted via Form 24Q / Sec 393
C105 |      Effective Tax Rate
E105 | =IFERROR(E104/E68,0) | 0.6660374919601129
H105 | =IFERROR(H104/H68,0) | 0.6660374919601129
C106 |   TAX SAVING vs Old Regime
E106 | =H104-E104 | 0
F106 | → Positive = New Regime is beneficial
C107 |      RECOMMENDED REGIME
E107 | =IF(E104<H104,"✅  NEW REGIME  (Lower Tax)","⚠️  OLD REGIME  (Lower Tax)") | ⚠️  OLD REGIME  (Lower Tax)
H107 | =IF(H104<E104,"✅  OLD REGIME  (Lower Tax)","⚠️  NEW REGIME  (Lower Tax)") | ⚠️  NEW REGIME  (Lower Tax)
B108 | SO
C108 |   📋  SET-OFF OF LOSSES — INTRA-HEAD & INTER-HEAD  [Sec 70–78, IT Act 1961]  — AUTO LINKED FROM INCOME HEADS
B110 | Ref
B111 | SO.1
C111 |      Head 1 — Salaries [Auto: Net from row 25]
E111 | ='Tax Computation'!E25 | 0
F111 | Salary losses cannot be set off against any head
H111 | ='Tax Computation'!H25 | 0
I111 | Salary losses cannot be set off against any head
B112 | SO.2
C112 |      Head 2 — House Property [Auto: Net from row 34]
E112 | ='Tax Computation'!E34 | 434644
F112 | HP loss can set off against any head EXCEPT salaries; max ₹2L loss from self-occ HP per yr
H112 | ='Tax Computation'!H34 | 434644
I112 | HP loss (max ₹2L self-occ) can set off against salaries & other heads; unabsorbed HP → 8yr c/f
B113 | SO.3
C113 |      Head 3 — Business / Profession [Auto: Net from row 42]
E113 | ='Tax Computation'!E42 | 0
F113 | Business loss can set off against any head except salaries (not speculative); c/f 8 yrs
H113 | ='Tax Computation'!H42 | 0
I113 | Business loss (non-speculative) set off against any head except salary; c/f 8 yrs
B114 | SO.4
C114 |      Head 4a — STCG at Slab Rate [Auto: row 53 — slab rate CG only]
E114 | ='Tax Computation'!E53 | 0
F114 | STCG at slab rate loss can set off against STCG only; LTCG cannot absorb STCG loss [Sec 71, ITA]
H114 | ='Tax Computation'!H53 | 0
I114 | STCG at slab rate loss set off vs STCG only (not LTCG); c/f 8 yrs
B115 | SO.5
C115 |      Head 4b — LTCG Brought Forward Loss (enter as positive number)
E115 | 0
F115 | ★ Enter LTCG c/f from prev years — LTCG loss can ONLY set off vs LTCG [Sec 72, IT Act 1961]
H115 | 0
I115 | ★ LTCG loss (c/f) only vs LTCG — not against STCG or other heads; c/f 8 yrs
B116 | SO.6
C116 |      Head 5 — Other Sources at Slab Rate [Auto: row 66]
E116 | ='Tax Computation'!E66 | 207467
F116 | Other source losses (race horse etc.) can set off within same head only [Sec 71, IT Act 1961]
H116 | ='Tax Computation'!H66 | 207467
I116 | Other source losses (horse racing etc.) — intra-head only; c/f 4 yrs [Sec 71, IT Act 1961]
B117 | SO.7
C117 |      Unabsorbed Depreciation / Other B/F Business Loss (enter as positive)
E117 | 0
F117 | ★ Enter b/f losses from prior years — Unabsorbed depreciation can c/f indefinitely [Sec 32]
H117 | 0
I117 | ★ Unabsorbed depreciation c/f indefinitely; business loss c/f 8 yrs — from assessment order/ITR
C118 |   ★  NET TOTAL INCOME AFTER SET-OFF OF LOSSES  [Informational — feeds to GTI above]
E118 | =MAX(0,E111+E112+E113+E114+E116-E115-E117) | 642111
F118 | Verify this matches GTI at row 68. Losses of special rate income heads (Lottery/VDA) CANNOT be set off.
H118 | =MAX(0,H111+H112+H113+H114+H116-H115-H117) | 642111
I118 | Verify this matches GTI at row 68. Unabsorbed HP loss limited to ₹2L p.a. in Old Regime.
B120 | AT
C120 |   💰  ADVANCE TAX PAID DETAILS  [Sec 207–211, IT Act 1961]  — Enter Challan 280 payments (Code 100)
B121 | Instalment
C121 |   Due Date / Particulars
E121 | Amount Paid (₹)
F121 | BSR Code
H121 | Challan No.
I121 | Date of Payment (DD-MMM-YYYY)
B122 | Q1 — 15% by 15-Jun-2025
C122 |      Advance Tax Instalment — Due: 15-Jun-2025
E122 | 0
B123 | Q2 — 45% by 15-Sep-2025
C123 |      Advance Tax Instalment — Due: 15-Sep-2025
E123 | 0
B124 | Q3 — 75% by 15-Dec-2025
C124 |      Advance Tax Instalment — Due: 15-Dec-2025
E124 | 0
B125 | Q4 — 100% by 15-Mar-2026
C125 |      Advance Tax Instalment — Due: 15-Mar-2026
E125 | 0
B126 | Total
C126 |   TOTAL ADVANCE TAX PAID
E126 | =SUM(E122:E125) | 0
B128 | INT
C128 |   ⚠  INTEREST UNDER SECTION 234A, 234B & 234C  [IT Act 1961]  — Auto-calculated based on inputs
B129 | Sec 234A
C129 |   SECTION 234A — Interest for Delay in Filing Return
B130 | A.1
C130 |      Return filed after due date? (Yes/No) — 1% p.m. on tax due after TDS/AT
E130 | No
F130 | Enter "Yes" if return filed after 31-Jul-2026 (non-audit). 234A interest = 1% per month on tax payable after TDS & advance tax.
H130 | No
I130 | Same for Old Regime — Enter "Yes" if delayed filing
B131 | A.2
C131 |      No. of months of delay (full months or part thereof)
E131 | 0
F131 | Count from 31-Jul-2026 to actual filing date. Each part month = full month.
H131 | 0
I131 | Same — enter months of delay
B132 | A.3
C132 |   Interest u/s 234A  [Auto: 1% × months × MAX(0, Tax Liability − TDS − AT)]
E132 | =IF(UPPER(E130)="YES",ROUND(0.01*E131*MAX(0,E104-'TDS Credit - 26AS'!J31-E126),0),0) | 0
F132 | 1% × No. of months × (Total Tax − TDS − Advance Tax). Applicable when return filed after 31-Jul-2026.
H132 | =IF(UPPER(H130)="YES",ROUND(0.01*H131*MAX(0,H104-'TDS Credit - 26AS'!J31-E126),0),0) | 0
I132 | 1% × No. of months × (Tax − TDS − AT) Old Regime
B133 | Sec 234B
C133 |   SECTION 234B — Interest for Default in Payment of Advance Tax
B134 | B.1
C134 |      Months from 1-Apr-2026 to date of payment of self-assessment tax / filing
E134 | 0
F134 | Count Apr-2027 to month of SAT payment. 234B applies if total AT paid < 90% of assessed tax.
H134 | 0
I134 | Same — months from 1-Apr-2026 to SAT payment date
B135 | B.2
C135 |   Interest u/s 234B  [Auto: 1% × months × shortfall if AT < 90% of tax]
E135 | =IF(E126<0.9*MAX(0,E104-'TDS Credit - 26AS'!J31),ROUND(0.01*E134*MAX(0,E104-'TDS Credit - 26AS'!J31-E126),0),0) | 0
F135 | 1% × months (Apr-27 to SAT date) × shortfall. Shortfall = Tax − TDS − AT paid. Applicable if AT < 90% of assessed tax.
H135 | =IF(E126<0.9*MAX(0,H104-'TDS Credit - 26AS'!J31),ROUND(0.01*H134*MAX(0,H104-'TDS Credit - 26AS'!J31-E126),0),0) | 0
I135 | 1% × months × shortfall (Old Regime)
B136 | Sec 234C
C136 |   SECTION 234C — Interest for Deferment of Advance Tax Instalments
B137 | C.1
C137 |      Shortfall at Q1 (15-Jun-2025): [Reqd = 15% of net AT] − Q1 paid
E137 | =MAX(0,0.15*MAX(0,E104-'TDS Credit - 26AS'!J31)-E122) | 0
F137 | Shortfall = MAX(0, 15% × Net AT payable − Q1 cumulative paid)
H137 | =MAX(0,0.15*MAX(0,H104-'TDS Credit - 26AS'!J31)-E122) | 0
I137 | Same formula — Old Regime
B138 | C.2
C138 |      Shortfall at Q2 (15-Sep-2025): [Reqd = 45% of net AT] − Cum Q1+Q2 paid
E138 | =MAX(0,0.45*MAX(0,E104-'TDS Credit - 26AS'!J31)-(E122+E123)) | 0
F138 | Shortfall = MAX(0, 45% × Net AT − cumulative Q1+Q2 paid)
H138 | =MAX(0,0.45*MAX(0,H104-'TDS Credit - 26AS'!J31)-(E122+E123)) | 0
I138 | Same — Old Regime
B139 | C.3
C139 |      Shortfall at Q3 (15-Dec-2025): [Reqd = 75% of net AT] − Cum Q1+Q2+Q3
E139 | =MAX(0,0.75*MAX(0,E104-'TDS Credit - 26AS'!J31)-(E122+E123+E124)) | 0
F139 | Shortfall = MAX(0, 75% × Net AT − cumulative Q1+Q2+Q3 paid)
H139 | =MAX(0,0.75*MAX(0,H104-'TDS Credit - 26AS'!J31)-(E122+E123+E124)) | 0
I139 | Same — Old Regime
B140 | C.4
C140 |   Interest u/s 234C  [Auto: 1% × 3m (Q1/Q2/Q3 shortfall) + 1% × 1m (Q4 shortfall)]
E140 | =ROUND(0.01*3*E137+0.01*3*E138+0.01*3*E139+0.01*1*MAX(0,E104-'TDS Credit - 26AS'!J31-E126),0) | 0
F140 | (1%×3×Q1 shortfall) + (1%×3×Q2 shortfall) + (1%×3×Q3 shortfall) + (1%×1×Q4 shortfall))
H140 | =ROUND(0.01*3*H137+0.01*3*H138+0.01*3*H139+0.01*1*MAX(0,H104-'TDS Credit - 26AS'!J31-E126),0) | 0
I140 | Same formula as E140 for Old Regime
B141 | ★
C141 |   TOTAL INTEREST U/S 234A + 234B + 234C
E141 | =E132+E135+E140 | 0
F141 | Sum of 234A + 234B + 234C interest. This adds to total tax outgo.
H141 | =H132+H135+H140 | 0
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
E148 | =SUM(E145:E147) | 0
B150 | ★★
C150 |   ★  FINAL TAX PAYABLE / REFUND DUE  —  Summary after all Credits & Interest  [FY 2025-26]
B151 | F.1
C151 |   Total Tax Liability (incl. Cess)  [from row 104]
E151 | =E104 | 427670
F151 | Total tax liability as computed above
H151 | =H104 | 427670
I151 | Old Regime tax liability
B152 | F.2
C152 |      Less: TDS as per Form 26AS / AIS  [from TDS Credit sheet]
E152 | ='TDS Credit - 26AS'!J31 | 791121
F152 | Auto-linked from TDS Credit — 26AS sheet
H152 | ='TDS Credit - 26AS'!J31 | 791121
I152 | Same TDS credit for both regimes
B153 | F.3
C153 |      Less: Advance Tax Paid (all instalments — Q1 to Q4)
E153 | =E126 | 0
F153 | Auto-linked from Advance Tax Paid section above
H153 | =E126 | 0
I153 | Same advance tax for both regimes
B154 | F.4
C154 |      Less: Self-Assessment Tax Paid
E154 | =E148 | 0
F154 | Auto-linked from SAT Paid section above
H154 | =E148 | 0
I154 | Same SAT credit for both regimes
B155 | F.5
C155 |      Add: Total Interest u/s 234A + 234B + 234C
E155 | =E141 | 0
F155 | Auto-linked from interest section above
H155 | =H141 | 0
I155 | Old Regime interest
B156 | ★★★
C156 |   ★  NET TAX PAYABLE / (REFUND DUE)  [F.1 − F.2 − F.3 − F.4 + F.5]
E156 | =ROUND(E151-E152-E153-E154+E155,0) | -363451
F156 | Positive = Tax Payable (pay via Challan 280 Code 300). Negative = REFUND DUE from IT Dept.
H156 | =ROUND(H151-H152-H153-H154+H155,0) | -363451
I156 | Old Regime — Positive = Payable | Negative = Refund
C157 | =IF(E156>0,"⚠  TAX PAYABLE of ₹"&TEXT(E156,"#,##0")&" — Pay via Challan 280 (Code 300) before filing ITR","✅  REFUND DUE of ₹"&TEXT(ABS(E156),"#,##0")&" — Claim refund in ITR | Credited to bank account on file") | ✅  REFUND DUE of ₹3,63,451 — Claim refund in ITR | Credited to bank account on file
B160 | NOTES: (1) Sec 87A rebate not available on CG at special rates, Lottery, VDA — even if normal income ≤ ₹12L. (2) Basic+DA ≥ 50% CTC (New Labour Code) — higher EPF base increases Sec 80C deduction in old regime. (3) Debt MF, MLDs, Unlisted Bonds: STCG at slab rates from 1-Apr-2023 regardless of holding period. (4) VDA: 1% TDS deducted by buyer u/s 194S. No loss set-off/carry-forward allowed [Sec 115BBH]. (5) Property LTCG (pre 23-Jul-24): taxpayer may choose lower of 12.5% (no indexation) or 20% (with indexation) [Sec 112]. (6) AGE-BASED SLABS: Old Regime slabs auto-adjust from Assessee Details sheet — Senior (60-79 yrs): NIL up to ₹3L; Super Senior (80+ yrs): NIL up to ₹5L. (7) SURCHARGE: New Regime max surcharge = 25% (37% slab removed). CG surcharge capped at 15%. (8) SPECIAL INCOME: Tax on STCG [Sec 111A], LTCG Equity [Sec 112A], LTCG Property [Sec 112] auto-calculated from CG inputs in Head 4.
B163 | NR — NON-RESIDENT PROVISIONS  |  INCOME DETERMINATION & SPECIAL TAX RATES  [Sec 5(2), 115A, 115C–115I, 115D–115G, 115E, IT Act 1961]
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
E177 | =SUM(E169:E176) | 0
B179 |   NR.B — ALLOWABLE DEDUCTIONS FOR NON-RESIDENT [IT Act 1961]
B180 | NR.D1
C180 |      Less: Standard Deduction u/s 16(ia) — from Salary Income
E180 | =IF(E169>0,MIN(75000,E169),0) | 0
F180 | ₹75,000 or actual salary — whichever is lower. Available to NR with salary income.
H180 | Sec 16(ia) — allowed for NR with Indian salary income
B181 | NR.D2
C181 |      Less: Deduction from House Property u/s 24(a) — 30% of NAV
E181 | =E170*0.3 | 0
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
E187 | =SUM(E180:E186) | 0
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
G201 | =E201*0.2 | 0
H201 | Sec 115A(1)(a)(i) ⏎ No Chapter VI-A ⏎ No 87A rebate
B202 | NR.T2
C202 |      Interest on securities / bonds from India source [Sec 115A(1)(a)(ii)]
E202 | 0
F202 | 20%
G202 | =E202*0.2 | 0
H202 | Sec 115A(1)(a)(ii) ⏎ TDS u/s 195
B203 | NR.T3
C203 |      Royalty / Technical fees from GoI or Indian concern [Sec 115A(1)(b)]
E203 | 0
F203 | 10%
G203 | =E203*0.1 | 0
H203 | Sec 115A(1)(b) — 10% (under DTAA may be lower; check treaty)
B204 | NR.T4
C204 |      LTCG on foreign-currency assets / securities [Sec 115A(1)(b) / 115E]
E204 | 0
F204 | 10%
G204 | =E204*0.1 | 0
H204 | Sec 115E / 115A — 10% on LTCG from FC-denominated assets ⏎ (no indexation, no ₹1.25L exemption)
B205 | NR.T5
C205 |      Investment income of NRI under Chapter XII-A [Sec 115E]
E205 | 0
F205 | 20%
G205 | =E205*0.2 | 0
H205 | Sec 115E — 20% on NRI investment income (FC-denominated assets) ⏎ Chapter XII-A election
B206 | NR.T6
C206 |      LTCG on equity / units (same as resident) [Sec 112A — common rate]
E206 | 0
F206 | 12.5%
G206 | =MAX(0,E206-125000)*0.125 | 0
H206 | Sec 112A — 12.5% above ₹1.25L exemption ⏎ Applies equally to NR (no separate NR rate)
B207 | NR.T7
C207 |      STCG on equity / units STT paid [Sec 111A — common rate]
E207 | 0
F207 | 20%
G207 | =E207*0.2 | 0
H207 | Sec 111A — 20% flat ⏎ Same rate for NR; no 87A rebate for NR
B208 | NR.T8
C208 |      Income at normal slab rate (salary, India HP, other India income)
E208 | =E177 | 0
F208 | Slab
G208 | See normal tax computation above
H208 | Normal slab-rate tax already computed above; this is informational only
C209 |   TOTAL NR TAX ON SPECIAL RATE INCOMES (before cess)
G209 | =SUM(G201:G208) | 0
B210 | NR.SC
C210 |      Surcharge on NR Tax  [10%>₹50L | 15%>₹1Cr | 25%>₹2Cr | 37%>₹5Cr — same schedule as residents]
F210 | 10%/15%/25%/37%
G210 | =ROUND(G209*IF(E177>50000000,0.37,IF(E177>20000000,0.25,IF(E177>10000000,0.15,IF(E177>5000000,0.1,0)))),0) | 0
H210 | Surcharge: same thresholds as resident. CG surcharge capped @ 15% [Sec 2(37A)]
B211 | NR.CE
C211 |      Health & Education Cess @ 4%  [on tax + surcharge]
F211 | 4%
G211 | =(G209+G210)*0.04 | 0
H211 | 4% H&E Cess — same as residents. Sec 2(37A).
C212 |   ★  TOTAL NR TAX LIABILITY (incl. Cess)  [Sec 115A + 115E + Normal Slabs + Surcharge + Cess]
G212 | =ROUND(G209+G210+G211,0) | 0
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
G223 | =IF(AND(E223>0,F223>0),MIN(E223,F223),IF(E223>0,E223,0)) | 0
H223 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B224 | DTAA.2
G224 | =IF(AND(E224>0,F224>0),MIN(E224,F224),IF(E224>0,E224,0)) | 0
H224 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B225 | DTAA.3
G225 | =IF(AND(E225>0,F225>0),MIN(E225,F225),IF(E225>0,E225,0)) | 0
H225 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B226 | DTAA.4
G226 | =IF(AND(E226>0,F226>0),MIN(E226,F226),IF(E226>0,E226,0)) | 0
H226 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B227 | DTAA.5
G227 | =IF(AND(E227>0,F227>0),MIN(E227,F227),IF(E227>0,E227,0)) | 0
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
Merged: H28:K28, E36:K36, E17:E18, E28:G28, H27:K27, I17:J18, B23:G23, H12:K12, B17:B18, E31:G31, F19:G19, B15:K15, B6:K6, E30:G30, B33:K33, C17:D18, E37:K37, C20:D20, F21:G21, B4:K4, H8:K8, H17:H18, H26:K26, E27:G27, H30:K30, F20:G20, E26:G26, B25:K25, C22:D22, H29:K29, B16:K16, H10:K10, B3:K3, E39:K39, C21:D21, H9:K9, K17:K18, H31:K31, E35:K35, F22:G22, E38:K38, B2:K2, H11:K11, C19:D19, E34:K34, E29:G29, F17:G18

B2 | ADVANCE TAX SCHEDULE  |  Income Tax Act, 1961  |  FY 2025-26 (AY 2026-27)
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
E8 | ='Tax Computation'!E104 | 427670
F8 | ='Tax Computation'!H104 | 427670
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
E11 | =IF(E8-E9-E10<0,0,E8-E9-E10) | 427670
F11 | =IF(F8-F9-F10<0,0,F8-F9-F10) | 427670
H11 | Advance tax is payable only if this amount ≥ ₹10,000 (Sec 208)
B12 | AT.5
C12 |      Advance Tax Applicable? (≥ ₹10,000)
E12 | =IF(E11>=10000,"YES — Advance Tax Payable","NO — Below ₹10,000 threshold") | YES — Advance Tax Payable
F12 | =IF(F11>=10000,"YES — Advance Tax Payable","NO — Below ₹10,000 threshold") | YES — Advance Tax Payable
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
C19 | April – June 2025
E19 | 15-Jun-2025
F19 | 0.15
H19 | =ROUND(E11*F19,0) | 64151
I19 | 0
K19 | =MAX(0,H19-I19) | 64151
B20 | Q2
C20 | July – September 2025
E20 | 15-Sep-2025
F20 | 0.45
H20 | =ROUND(E11*F20,0) | 192452
I20 | 0
K20 | =MAX(0,H20-I20) | 192452
B21 | Q3
C21 | October – December 2025
E21 | 15-Dec-2025
F21 | 0.75
H21 | =ROUND(E11*F21,0) | 320753
I21 | 0
K21 | =MAX(0,H21-I21) | 320753
B22 | Q4
C22 | January – March 2026
E22 | 15-Mar-2026
F22 | 1
H22 | =ROUND(E11*F22,0) | 427670
I22 | 0
K22 | =MAX(0,H22-I22) | 427670
B23 |   TOTAL ADVANCE TAX
H23 | =E11 | 427670
I23 | =SUM(I19:I22) | 0
K23 | =SUM(K19:K22) | 1005026
B25 | SECTION C — INTEREST ON DEFERMENT  [Sec 234B & 234C, IT Act 1961]
B26 | INT.1
C26 | Sec 234B — Default in payment of advance tax
E26 | 1% per month (or part thereof) on shortfall if advance tax < 90% of assessed tax
H26 | Calculated at time of filing; if total advance tax paid < 90% of final liability
B27 | INT.2
C27 | Sec 234C — Deferment of advance tax instalment (Q1)
E27 | 1% per month × 3 months on shortfall (15% cumulative required by 15-Jun)
H27 | If Q1 cumulative paid (I19) < 15% of net advance tax (H19)
B28 | INT.3
C28 | Sec 234C — Deferment of advance tax instalment (Q2)
E28 | 1% per month × 3 months on shortfall (45% cumulative required by 15-Sep)
H28 | If Q2 cumulative paid (I20) < 45% of net advance tax (H20)
B29 | INT.4
C29 | Sec 234C — Deferment of advance tax instalment (Q3)
E29 | 1% per month × 3 months on shortfall (75% cumulative required by 15-Dec)
H29 | If Q3 cumulative paid (I21) < 75% of net advance tax (H21)
B30 | INT.5
C30 | Sec 234C — Deferment of advance tax instalment (Q4)
E30 | 1% per month × 1 month on shortfall (100% cumulative required by 15-Mar)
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
E35 | Q1: 15% by 15-Jun-2025  |  Q2: 45% by 15-Sep-2025  |  Q3: 75% by 15-Dec-2025  |  Q4: 100% by 15-Mar-2026. Each instalment is CUMULATIVE — not incremental.
B36 | N.3
C36 |   Challan 280
E36 | Make payment at incometax.gov.in → e-Pay Tax → Challan 280 (Advance Tax = Code 100). Save BSR Code, Challan Serial No. and Date — required at ITR filing.
B37 | N.4
C37 |   Update Quarterly
E37 | Re-estimate income and tax each quarter; revise the TDS estimate (AT.2) if employer increases TDS. This keeps the advance tax schedule current.
B38 | N.5
C38 |   Special Incomes
E38 | Advance tax on capital gains (STCG/LTCG), lottery, VDA: payable in remaining instalments after the event. If gain arises in Q4, entire tax may be paid by 15-Mar-2026 without 234C interest.
B39 | N.6
C39 |   Self-Assessment Tax
E39 | Any tax still due after 31-Mar-2026 becomes Self-Assessment Tax — pay via Challan 280 (Code 300) before filing ITR. Sec 234B interest applies from 1-Apr-2026 till payment.

## Sheet: TDS Credit - 26AS  (range A1:N41, state: visible)
Merged: E36:N36, E11:N11, H20:I20, C24:D24, C30:D30, H29:I29, G18:I18, E7:N7, B31:I31, B33:N33, B6:N6, C26:D26, E41:N41, C20:D20, H25:I25, H21:I21, C29:D29, E37:N37, C25:D25, B4:N4, E12:N12, C22:D22, B3:N3, E14:N14, C21:D21, E39:N39, E8:N8, C27:D27, H19:I19, E35:N35, H28:I28, E38:N38, H22:I22, C23:D23, B2:N2, E10:N10, H27:I27, E13:N13, H24:I24, E34:N34, E9:N9, B17:N17, C19:D19, E40:N40, C28:D28, E15:N15, H23:I23, C18:D18, H30:I30, H26:I26

B2 | TDS CREDIT CLAIM AS PER FORM 26AS / AIS  |  Income Tax Act, 1961  |  FY 2025-26 (AY 2026-27)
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
L19 | =J19-K19 | 0
N19 | =IF(L19=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B20 | 2
C20 | Bank — Savings Interest
E20 | XXXXXXXXXXX
F20 | Sec 194A
H20 | Interest on Savings Bank Account
J20 | 0
K20 | 0
L20 | =J20-K20 | 0
N20 | =IF(L20=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B21 | 3
C21 | Bank — Fixed Deposit (FD)
E21 | XXXXXXXXXXX
F21 | Sec 194A
H21 | Interest on Fixed Deposit / Recurring Deposit
J21 | 59159
K21 | 59159
L21 | =J21-K21 | 0
N21 | =IF(L21=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B22 | 4
C22 | Mutual Fund — Dividend
E22 | XXXXXXXXXXX
F22 | Sec 194K
H22 | Dividend paid by Mutual Fund (equity/hybrid)
J22 | 50895
K22 | 50895
L22 | =J22-K22 | 0
N22 | =IF(L22=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B23 | 5
C23 | Rent Payer (if applicable)
E23 | XXXXXXXXXXX
F23 | Sec 194I
H23 | Rent — deductor is individual/HUF (if >₹50K/month)
J23 | 0
K23 | 0
L23 | =J23-K23 | 0
N23 | =IF(L23=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B24 | 6
C24 | Professional Fee Payer
E24 | XXXXXXXXXXX
F24 | Sec 194J
H24 | Professional / Technical Services fees
J24 | 0
K24 | 0
L24 | =J24-K24 | 0
N24 | =IF(L24=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B25 | 7
C25 | VDA / Crypto Buyer
E25 | XXXXXXXXXXX
F25 | Sec 194S
H25 | VDA — 1% TDS deducted by buyer [Sec 115BB/115BBH, IT Act 1961]
J25 | 0
K25 | 0
L25 | =J25-K25 | 0
N25 | =IF(L25=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B26 | 8
C26 | Online Gaming Platform
E26 | XXXXXXXXXXX
F26 | Sec 194BA
H26 | Online Gaming — 30% TDS on winnings [Sec 115BB/115BBH]
J26 | 0
K26 | 0
L26 | =J26-K26 | 0
N26 | =IF(L26=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B27 | 9
C27 | IT CPC
E27 | XXXXXXXXXXX
H27 | Interest on IT Refund
J27 | 5423
K27 | 5423
L27 | =J27-K27 | 0
N27 | =IF(L27=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B28 | 10
C28 | ICICI Bank
E28 | XXXXXXXXXXX
H28 | Capital Gain
J28 | 675644
K28 | 675644
L28 | =J28-K28 | 0
N28 | =IF(L28=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B29 | 11
C29 | Other Deductor — Specify
E29 | XXXXXXXXXXX
H29 | Enter nature of payment from your Form 26AS
J29 | 0
K29 | 0
L29 | =J29-K29 | 0
N29 | =IF(L29=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B30 | 12
C30 | Other Deductor — Specify
E30 | XXXXXXXXXXX
H30 | Enter nature of payment from your Form 26AS
J30 | 0
K30 | 0
L30 | =J30-K30 | 0
N30 | =IF(L30=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B31 |   TOTAL TDS (Rows 19–30)
J31 | =SUM(J19:J30) | 791121
K31 | =SUM(K19:K30) | 791121
L31 | =SUM(L19:L30) | 0
N31 | ← J31 feeds into Summary T.1 above
B33 | SECTION C — 26AS / AIS VERIFICATION CHECKLIST
B34 | CK.1
C34 |   Download Form 26AS
E34 | Go to incometax.gov.in → Login → e-File → Income Tax Returns → View Form 26AS (TRACES). Download for FY 2025-26 (Tax Year). Also download AIS (Annual Information Statement) from the same portal.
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
E39 | TDS credit is allowed in the year of DEDUCTION (not the year of income receipt). If TDS was deducted in FY 2025-26, claim credit in AY 2026-27 ITR regardless of when income was earned.
B40 | CK.7
C40 |   Advance tax & self-assessment
E40 | Challan 280 payments (Advance Tax Code 100 / Self-Assessment Code 300) appear in Part C of 26AS. Verify challan BSR Code, serial number and date match your payment receipts.
B41 | CK.8
C41 |   ITR Form
E41 | Claim TDS credit in the correct ITR schedule: ITR-1/2 → Schedule TDS1 (salary) & TDS2 (other). ITR-3 → Schedule TDS1, TDS2, TDS3 (business). The amounts should match Form 26AS exactly.

## Sheet: Foreign Tax Credit  (range A1:I65, state: visible)
Merged: A65:I65, G43:H43, G52:H52, C8:F8, A37:C37, B54:F54, D58:G58, G11:H11, G42:H42, H63:I63, C7:F7, A27:I27, A3:I3, G8:H8, H58:I58, A26:I26, B52:F52, G24:I24, B43:F43, A57:I57, H59:I59, A2:I2, D59:G59, G7:H7, A5:I5, A47:I47, G10:H10, A14:I14, B42:F42, D60:G60, C6:F6, H60:I60, G53:H53, A24:D24, G6:H6, D63:G63, H61:I61, B50:F50, B44:F44, G49:H49, B53:F53, A13:I13, G45:H45, A39:I39, C10:F10, B40:F40, A48:I48, G55:H55, B49:F49, C9:F9, G51:H51, B55:F55, D61:G61, G54:H54, H62:I62, B51:F51, A1:I1, G41:H41, B45:F45, G50:H50, G44:H44, C11:F11, G40:H40, G9:H9, B41:F41, D62:G62

A1 | FOREIGN TAX CREDIT (FTC) COMPUTATION  |  Income Tax Act, 1961  |  FY 2025-26 (AY 2026-27)
A2 | Sec 90 [DTAA Relief]  |  Sec 91 [Unilateral Relief]  |  Rule 128, IT Rules, 1962  |  Form 67 — Mandatory Filing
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
I11 | MANDATORY — FTC disallowed if Form 67 not filed on time [Rule 128(9), IT Rules, 1962]
A13 | SECTION B — FOREIGN INCOME & TAX DETAILS (Enter country-wise)  [Rule 128, IT Rules, 1962 | Form 67]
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
E24 | =SUM(E16:E23) | 0
F24 | =SUM(F16:F23) | 0
A26 | SECTION C — FTC COMPUTATION  [Section 238 / 240, IT Act 1961 | Rule 128(6), IT Rules, 1962]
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
G29 | =MIN(D29,F29) | 0
H29 | =MAX(0,D29-F29) | 0
I29 | Sec 90 / 240
A30 | 2
C30 | Sec 90
D30 | 0
E30 | 0
F30 | 0
G30 | =MIN(D30,F30) | 0
H30 | =MAX(0,D30-F30) | 0
I30 | Sec 90 / 240
A31 | 3
C31 | Sec 90
D31 | 0
E31 | 0
F31 | 0
G31 | =MIN(D31,F31) | 0
H31 | =MAX(0,D31-F31) | 0
I31 | Sec 90 / 240
A32 | 4
C32 | Sec 90
D32 | 0
E32 | 0
F32 | 0
G32 | =MIN(D32,F32) | 0
H32 | =MAX(0,D32-F32) | 0
I32 | Sec 90 / 240
A33 | 5
C33 | Sec 90
D33 | 0
E33 | 0
F33 | 0
G33 | =MIN(D33,F33) | 0
H33 | =MAX(0,D33-F33) | 0
I33 | Sec 90 / 240
A34 | 6
C34 | Sec 90
D34 | 0
E34 | 0
F34 | 0
G34 | =MIN(D34,F34) | 0
H34 | =MAX(0,D34-F34) | 0
I34 | Sec 90 / 240
A35 | 7
C35 | Sec 90
D35 | 0
E35 | 0
F35 | 0
G35 | =MIN(D35,F35) | 0
H35 | =MAX(0,D35-F35) | 0
I35 | Sec 90 / 240
A36 | 8
C36 | Sec 90
D36 | 0
E36 | 0
F36 | 0
G36 | =MIN(D36,F36) | 0
H36 | =MAX(0,D36-F36) | 0
I36 | Sec 90 / 240
A37 | TOTAL FTC ALLOWABLE
D37 | =SUM(D29:D36) | 0
F37 | =SUM(F29:F36) | 0
G37 | =SUM(G29:G36) | 0
H37 | =SUM(H29:H36) | 0
I37 | Enter Sec 90 for DTAA | Sec 91 for non-DTAA
A39 | SECTION D — NET TAX POSITION AFTER FTC  [Section 238 / 240, IT Act 1961]
A40 | D.1
B40 | Total Gross Tax Liability (from Tax Computation sheet)
G40 | ='Tax Computation'!E114 | 0
I40 | Gross tax before TDS credits — from Tax Computation sheet (New Regime)
A41 | D.2
B41 | Total FTC Allowable (from Section C above)
G41 | =G37 | 0
I41 | FTC = MIN(foreign tax paid, Indian tax on foreign income) per Rule 128
A42 | D.3
B42 | FTC Cannot Exceed Indian Tax on Foreign Income
G42 | =MIN(G37,F37) | 0
I42 | Auto-checked: FTC capped at Indian tax on foreign income component only
A43 | D.4
B43 | Net Indian Tax After FTC
G43 | =MAX(0,'Tax Computation'!E114-G37) | 0
I43 | Net tax payable after claiming FTC. Cannot be negative.
A44 | D.5
B44 | Excess Foreign Tax Not Allowed as Credit
G44 | =H37 | 0
I44 | Excess foreign tax (B−A) cannot be refunded or carried forward under Indian law
A45 | D.6
B45 | Unilateral Relief (Sec 91) — Non-DTAA Countries Only
G45 | 0
I45 | Enter amount separately if claiming Sec 91 relief — 50% of doubly taxed amount (if reciprocal arrangement exists)
A47 | SECTION E — FORM 67 COMPLIANCE CHECKLIST  [Rule 128, IT Rules, 1962 — MANDATORY for FTC]
A48 |   ⚠  CRITICAL: Form 67 must be filed on or before the due date for filing ITR (usually 31 July). FTC will be DISALLOWED if Form 67 is not filed in time — even if tax was genuinely paid abroad. [Rule 128(9), IT Rules, 1962 | CBDT Circular No. 9/2021 still applicable]
A49 | E.1
B49 | Form 67 filed on e-filing portal (incometax.gov.in)?
G49 | Yes / No
I49 | File at: www.incometax.gov.in → e-File → Income Tax Forms → Form 67. File BEFORE ITR.
A50 | E.2
B50 | Date of filing Form 67
G50 | DD-MMM-YYYY
I50 | Must be ≤ ITR due date (31 Jul 2026 for non-audit; 31 Oct 2026 for audit cases)
A51 | E.3
B51 | Tax Residency Certificate (TRC) obtained from foreign country?
G51 | Yes / No
I51 | TRC mandatory for DTAA benefit claims [Sec 90 + Rule 21AB, IT Rules, 1962]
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
H59 | Rule 128(9), IT Rules, 1962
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
H63 | Rule 128(8), IT Rules, 1962
A65 | KEY NOTES: (1) FTC is available to RESIDENTS (ROR & RNOR) on foreign taxes paid on income also taxable in India. (2) DTAA countries [Sec 90]: FTC = MIN(foreign tax, Indian tax, treaty rate). Consult specific DTAA article for rates. (3) Non-DTAA countries [Sec 91]: FTC = MIN(foreign tax paid, 50% of doubly taxed income in India). (4) SOURCE-WISE limit: FTC per country, per source of income — NOT pooled across countries/income types. (5) Foreign tax includes TDS/WHT deducted by foreign payer — attach foreign TDS certificate. (6) RBI TT Buying Rate: Use rate on last day of each quarter in which income is received. (7) Advance tax & self-assessment tax: Net tax after FTC must be paid as advance tax to avoid interest u/s 234B/234C. (8) MAT Liability: FTC is first set off against normal tax, then against MAT (if applicable) [Sec 90A, IT Act 1961].

## Sheet: Foreign Assets & Income  (range B1:K97, state: visible)
Merged: J82:K82, D76:F76, B6:K6, B77:C77, B4:K4, G79:I79, B78:C78, J95:K95, B43:K43, C87:H87, C89:H89, D80:F80, B17:K17, C88:H88, B19:K19, C93:H93, B74:K74, J88:K88, G78:I78, J93:K93, J77:K77, G80:I80, B75:K75, J83:K83, D83:F83, B31:K31, J94:K94, B84:C84, G81:I81, C92:H92, B1:K1, B80:C80, B79:C79, G82:I82, B49:K49, J81:K81, B81:C81, B15:E15, D78:F78, G83:I83, C90:H90, J89:K89, B25:K25, B82:C82, D82:F82, G84:I84, B86:K86, J91:K91, I15:K15, B83:C83, B67:K67, B61:K61, D84:F84, B76:C76, D77:F77, J92:K92, C94:H94, B55:K55, J84:K84, J78:K78, C95:H95, J87:K87, B97:K97, J80:K80, B7:K7, G76:I76, C91:H91, J79:K79, B3:K3, B18:K18, D79:F79, B2:K2, G77:I77, D81:F81, J90:K90, J76:K76, B37:K37

B1 | FOREIGN ASSET & INCOME DISCLOSURE  |  IT Act 1961  |  Black Money Act, 2015  |  FY 2025-26 (AY 2026-27)
B2 | Schedule FSI — Foreign Source Income  |  Schedule FA — Foreign Assets  |  Black Money (Undisclosed Foreign Income & Assets) Act, 2015
B3 |    ⚠  MANDATORY for ROR Assessees — Schedule FA must be filled even if no income earned from foreign assets. Penalty ₹10 Lakh for non-disclosure. Prosecution up to 10 years for wilful evasion [Black Money Act, 2015]
B4 |    🔵 Yellow = Input   🟢 Teal = Auto   Obligation: ROR Assessee MUST disclose ALL foreign assets & income. RNOR/NR: Disclose India-controlled foreign business income in Schedule FSI.
B6 | SCHEDULE FSI — FOREIGN SOURCE INCOME DETAILS  [ITR Schedule FSI | Sec 90/240, IT Act 1961]
B7 |   ℹ  Report ALL income from foreign sources here — whether remitted to India or retained abroad. ROR must report worldwide income. This feeds into the FTC claim in the "Foreign Tax Credit" sheet.
B8 | S.No
C8 | Country Name & Code
D8 | Head of Income ⏎ (Salary/HP/PGBP/CG/OS)
E8 | DTAA Article ⏎ (if applicable)
F8 | Gross Income ⏎ from that Country (₹)
G8 | Taxes Paid / ⏎ Deducted Abroad (₹)
H8 | FTC Claimed ⏎ in India (₹)
I8 | Taxable in ⏎ India? (Y/N)
J8 | Applicable ⏎ Tax Rate
K8 | Remarks / Source
B9 | 1
F9 | 0
G9 | 0
H9 | 0
I9 | Yes
B10 | 2
F10 | 0
G10 | 0
H10 | 0
I10 | Yes
B11 | 3
F11 | 0
G11 | 0
H11 | 0
I11 | Yes
B12 | 4
F12 | 0
G12 | 0
H12 | 0
I12 | Yes
B13 | 5
F13 | 0
G13 | 0
H13 | 0
I13 | Yes
B14 | 6
F14 | 0
G14 | 0
H14 | 0
I14 | Yes
B15 | TOTALS
F15 | =SUM(F9:F14) | 0
G15 | =SUM(G9:G14) | 0
H15 | =SUM(H9:H14) | 0
B17 | SCHEDULE FA — FOREIGN ASSET DISCLOSURE  [ITR Schedule FA | Black Money Act, 2015 | Sec 285, IT Act 1961]
B18 |   ⚠  MANDATORY for ALL Resident Ordinarily Resident (ROR) Assessees — regardless of whether income earned. Report peak balance/investment value and total gross income from each asset during FY 2025-26 (1 Apr 2025 – 31 Mar 2026).
B19 | FA-1 — FOREIGN DEPOSITORY ACCOUNTS  [Savings, Chequing, Fixed Deposit, etc.]
B20 | Category
C20 | Country & Institution Name
D20 | Account No. / ⏎ Asset Identifier
E20 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F20 | Peak Value during ⏎ FY 2025-26 (₹)
G20 | Closing Value ⏎ 31 Mar 2026 (₹)
H20 | Gross Income ⏎ from Asset (₹)
I20 | Income ⏎ Head
J20 | Taxes Paid ⏎ Abroad (₹)
K20 | FTC Claimed ⏎ (₹)
B21 | FA-1.1
F21 | 0
G21 | 0
H21 | 0
J21 | 0
K21 | 0
B22 | FA-1.2
F22 | 0
G22 | 0
H22 | 0
J22 | 0
K22 | 0
B23 | FA-1.3
F23 | 0
G23 | 0
H23 | 0
J23 | 0
K23 | 0
B25 | FA-2 — FOREIGN CUSTODIAL ACCOUNTS  [Brokerage, Demat, Securities accounts held with foreign custodian]
B26 | Category
C26 | Country & Institution Name
D26 | Account No. / ⏎ Asset Identifier
E26 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F26 | Peak Value during ⏎ FY 2025-26 (₹)
G26 | Closing Value ⏎ 31 Mar 2026 (₹)
H26 | Gross Income ⏎ from Asset (₹)
I26 | Income ⏎ Head
J26 | Taxes Paid ⏎ Abroad (₹)
K26 | FTC Claimed ⏎ (₹)
B27 | FA-2.1
F27 | 0
G27 | 0
H27 | 0
J27 | 0
K27 | 0
B28 | FA-2.2
F28 | 0
G28 | 0
H28 | 0
J28 | 0
K28 | 0
B29 | FA-2.3
F29 | 0
G29 | 0
H29 | 0
J29 | 0
K29 | 0
B31 | FA-3 — FOREIGN EQUITY & DEBT INTEREST  [Shares, Bonds, Debentures, MF units in foreign entities]
B32 | Category
C32 | Country & Institution Name
D32 | Account No. / ⏎ Asset Identifier
E32 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F32 | Peak Value during ⏎ FY 2025-26 (₹)
G32 | Closing Value ⏎ 31 Mar 2026 (₹)
H32 | Gross Income ⏎ from Asset (₹)
I32 | Income ⏎ Head
J32 | Taxes Paid ⏎ Abroad (₹)
K32 | FTC Claimed ⏎ (₹)
B33 | FA-3.1
F33 | 0
G33 | 0
H33 | 0
J33 | 0
K33 | 0
B34 | FA-3.2
F34 | 0
G34 | 0
H34 | 0
J34 | 0
K34 | 0
B35 | FA-3.3
F35 | 0
G35 | 0
H35 | 0
J35 | 0
K35 | 0
B37 | FA-4 — FOREIGN CASH VALUE INSURANCE / ANNUITY CONTRACTS
B38 | Category
C38 | Country & Institution Name
D38 | Account No. / ⏎ Asset Identifier
E38 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F38 | Peak Value during ⏎ FY 2025-26 (₹)
G38 | Closing Value ⏎ 31 Mar 2026 (₹)
H38 | Gross Income ⏎ from Asset (₹)
I38 | Income ⏎ Head
J38 | Taxes Paid ⏎ Abroad (₹)
K38 | FTC Claimed ⏎ (₹)
B39 | FA-4.1
F39 | 0
G39 | 0
H39 | 0
J39 | 0
K39 | 0
B40 | FA-4.2
F40 | 0
G40 | 0
H40 | 0
J40 | 0
K40 | 0
B41 | FA-4.3
F41 | 0
G41 | 0
H41 | 0
J41 | 0
K41 | 0
B43 | FA-5 — FINANCIAL INTEREST IN FOREIGN ENTITY  [Proprietorship, Partnership, LLC, Trust beneficial interest]
B44 | Category
C44 | Country & Institution Name
D44 | Account No. / ⏎ Asset Identifier
E44 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F44 | Peak Value during ⏎ FY 2025-26 (₹)
G44 | Closing Value ⏎ 31 Mar 2026 (₹)
H44 | Gross Income ⏎ from Asset (₹)
I44 | Income ⏎ Head
J44 | Taxes Paid ⏎ Abroad (₹)
K44 | FTC Claimed ⏎ (₹)
B45 | FA-5.1
F45 | 0
G45 | 0
H45 | 0
J45 | 0
K45 | 0
B46 | FA-5.2
F46 | 0
G46 | 0
H46 | 0
J46 | 0
K46 | 0
B47 | FA-5.3
F47 | 0
G47 | 0
H47 | 0
J47 | 0
K47 | 0
B49 | FA-6 — IMMOVABLE PROPERTY OUTSIDE INDIA  [Land, Building, Apartment, Commercial property]
B50 | Category
C50 | Country & Institution Name
D50 | Account No. / ⏎ Asset Identifier
E50 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F50 | Peak Value during ⏎ FY 2025-26 (₹)
G50 | Closing Value ⏎ 31 Mar 2026 (₹)
H50 | Gross Income ⏎ from Asset (₹)
I50 | Income ⏎ Head
J50 | Taxes Paid ⏎ Abroad (₹)
K50 | FTC Claimed ⏎ (₹)
B51 | FA-6.1
F51 | 0
G51 | 0
H51 | 0
J51 | 0
K51 | 0
B52 | FA-6.2
F52 | 0
G52 | 0
H52 | 0
J52 | 0
K52 | 0
B53 | FA-6.3
F53 | 0
G53 | 0
H53 | 0
J53 | 0
K53 | 0
B55 | FA-7 — OTHER CAPITAL ASSETS OUTSIDE INDIA  [Gold, Jewellery, Art, Vehicles, any other asset]
B56 | Category
C56 | Country & Institution Name
D56 | Account No. / ⏎ Asset Identifier
E56 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F56 | Peak Value during ⏎ FY 2025-26 (₹)
G56 | Closing Value ⏎ 31 Mar 2026 (₹)
H56 | Gross Income ⏎ from Asset (₹)
I56 | Income ⏎ Head
J56 | Taxes Paid ⏎ Abroad (₹)
K56 | FTC Claimed ⏎ (₹)
B57 | FA-7.1
F57 | 0
G57 | 0
H57 | 0
J57 | 0
K57 | 0
B58 | FA-7.2
F58 | 0
G58 | 0
H58 | 0
J58 | 0
K58 | 0
B59 | FA-7.3
F59 | 0
G59 | 0
H59 | 0
J59 | 0
K59 | 0
B61 | FA-8 — SIGNING AUTHORITY IN FOREIGN ACCOUNTS  [Accounts where you have signing rights but not beneficial owner]
B62 | Category
C62 | Country & Institution Name
D62 | Account No. / ⏎ Asset Identifier
E62 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F62 | Peak Value during ⏎ FY 2025-26 (₹)
G62 | Closing Value ⏎ 31 Mar 2026 (₹)
H62 | Gross Income ⏎ from Asset (₹)
I62 | Income ⏎ Head
J62 | Taxes Paid ⏎ Abroad (₹)
K62 | FTC Claimed ⏎ (₹)
B63 | FA-8.1
F63 | 0
G63 | 0
H63 | 0
J63 | 0
K63 | 0
B64 | FA-8.2
F64 | 0
G64 | 0
H64 | 0
J64 | 0
K64 | 0
B65 | FA-8.3
F65 | 0
G65 | 0
H65 | 0
J65 | 0
K65 | 0
B67 | FA-9 — TRUSTS CREATED OUTSIDE INDIA  [Settlor / Trustee / Beneficiary position in foreign trust]
B68 | Category
C68 | Country & Institution Name
D68 | Account No. / ⏎ Asset Identifier
E68 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F68 | Peak Value during ⏎ FY 2025-26 (₹)
G68 | Closing Value ⏎ 31 Mar 2026 (₹)
H68 | Gross Income ⏎ from Asset (₹)
I68 | Income ⏎ Head
J68 | Taxes Paid ⏎ Abroad (₹)
K68 | FTC Claimed ⏎ (₹)
B69 | FA-9.1
F69 | 0
G69 | 0
H69 | 0
J69 | 0
K69 | 0
B70 | FA-9.2
F70 | 0
G70 | 0
H70 | 0
J70 | 0
K70 | 0
B71 | FA-9.3
F71 | 0
G71 | 0
H71 | 0
J71 | 0
K71 | 0
B74 | BLACK MONEY (UNDISCLOSED FOREIGN INCOME & ASSETS) IMPOSITION OF TAX ACT, 2015 — PENALTY & PROSECUTION SUMMARY
B75 |   ⚠  The Black Money Act is a SEPARATE legislation — penalties and prosecutions are IN ADDITION to income tax liability under IT Act 1961.
B76 | Section (BMA 2015)
D76 | Default / Non-compliance
G76 | Penalty / Tax / Consequence
J76 | Additional Notes
B77 | Sec 10, BMA
D77 | Tax on Undisclosed Foreign Income / Asset
G77 | Tax @ 30% of FMV of undisclosed foreign income/asset (in addition to regular income tax)
J77 | FMV as per BMA Rules. NO deductions, exemptions or set-off allowed.
B78 | Sec 41, BMA
D78 | Penalty for Undisclosed Foreign Income / Asset
G78 | Penalty = 3 × Tax payable = 90% of FMV of undisclosed asset
J78 | Penalty is 3 TIMES the tax (30%). Total burden = 30% tax + 90% penalty = 120% of FMV.
B79 | Sec 43, BMA
D79 | Failure to disclose Foreign Asset in ITR / Schedule FA
G79 | Penalty = ₹10,00,000 (₹10 Lakh) — flat
J79 | Per non-disclosed asset. Even if no income — existence of asset not reported = ₹10L per asset.
B80 | Sec 44, BMA
D80 | Failure to file ITR (when required due to foreign assets)
G80 | Penalty = ₹5,00,000 (₹5 Lakh) — flat
J80 | Applies when assessee fails to file return despite holding foreign assets.
B81 | Sec 49, BMA
D81 | Prosecution for wilful attempt to evade tax on foreign income
G81 | Rigorous Imprisonment: 3 to 10 years + Fine
J81 | No compounding allowed. Separate from prosecution under IT Act 1961.
B82 | Sec 50, BMA
D82 | Failure to furnish Return / Schedule FA
G82 | Rigorous Imprisonment: 6 months to 7 years + Fine
J82 | Criminal prosecution in addition to civil penalties above.
B83 | Sec 85, BMA
D83 | Agreements with foreign jurisdictions for information exchange
G83 | Information received under FATCA / CRS / FEMA used for BMA proceedings
J83 | India has CRS/FATCA agreements with 100+ countries. Foreign bank data auto-shared with India.
B84 | IT Act, Sec 270A
D84 | Underreporting of income (includes undisclosed foreign income)
G84 | 50% of tax (underreporting) or 200% of tax (misreporting)
J84 | In addition to BMA penalties. Both laws apply simultaneously.
B86 | FOREIGN INCOME & ASSET COMPLIANCE CHECKLIST — FY 2025-26
B87 | Ref
C87 | Compliance Item
I87 | Status
J87 | Notes
B88 | CL-1
C88 | Schedule FSI filled in ITR for all foreign source income?
I88 | Yes / No / NA
J88 | Mandatory for ROR. Required for all heads of income sourced from foreign country.
B89 | CL-2
C89 | Schedule FA filled for ALL foreign assets (FA-1 to FA-9)?
I89 | Yes / No / NA
J89 | Even nil-income assets must be disclosed. Peak value + closing value required.
B90 | CL-3
C90 | Form 67 filed for Foreign Tax Credit (FTC)?
I90 | Yes / No / NA
J90 | Must be filed BEFORE ITR. FTC disallowed if Form 67 not filed on time.
B91 | CL-4
C91 | TRC (Tax Residency Certificate) obtained from foreign country?
I91 | Yes / No / NA
J91 | Mandatory for DTAA benefit [Sec 90, IT Act 1961 + Rule 21AB].
B92 | CL-5
C92 | FEMA compliance for foreign assets (RBI reporting, ODI forms)?
I92 | Yes / No / NA
J92 | Foreign investments may require FEMA-LRS, ODI, or OPI reporting to RBI. Consult CA.
B93 | CL-6
C93 | FATCA/CRS self-certification submitted to Indian financial institutions?
I93 | Yes / No / NA
J93 | Indian banks/brokers share data with foreign jurisdictions. Ensure consistency.
B94 | CL-7
C94 | Foreign income included in advance tax computation?
I94 | Yes / No / NA
J94 | FTC reduces Indian tax but advance tax must be paid on net Indian tax liability.
B95 | CL-8
C95 | ITR form selection correct? (ITR-2 / ITR-3 required for foreign assets)
I95 | Yes / No / NA
J95 | ITR-1 (Sahaj) CANNOT be used if foreign assets or foreign income exist.
B97 | KEY NOTES: (1) India has signed DTAA with 90+ countries — check applicable treaty on incometax.gov.in. (2) CRS/FATCA: India receives auto-data on Indian residents' foreign accounts from 100+ countries — FULL DISCLOSURE MANDATORY. (3) RNOR assessees: Only India-controlled foreign business income to be reported in Schedule FSI; foreign assets must still be in Schedule FA. (4) NR assessees: Not required to report foreign assets in Schedule FA, but India-source income taxed abroad may qualify for FTC. (5) ITR Form: Use ITR-2 (no business income) or ITR-3 (with business income) — ITR-1 not applicable when foreign income/assets exist. (6) Revised Return: If foreign assets/income were missed, file revised return before 31 Dec 2026 to avoid BMA prosecution. (7) Double taxation: Even if full FTC available, non-disclosure of foreign assets is a separate BMA offence — do not confuse. (8) Legal advice: Foreign asset taxation is complex — consult a qualified CA / tax counsel before filing.
