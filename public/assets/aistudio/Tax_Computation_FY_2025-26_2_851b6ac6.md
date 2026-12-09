# Workbook: Tax_Computation_FY_2025-26_2.xlsx

Format: each line is `CELL | value` or, for formulas, `CELL | =FORMULA | cached result`. Rows are listed top to bottom; use these formulas to rebuild the same calculations in code.

## Sheet: Dashboard  (range B1:G50, state: visible)
Merged: B16:C16, B23:D23, B22:C22, B18:C18, B12:C12, B21:C21, D4:F4, B14:C14, B17:C17, B13:C13, E6:F6, B19:C19, B25:D25, B47:F48, B15:C15, B33:C33, E25:F25, B20:C20, B4:C4

B1 | 📊  INCOME TAX DASHBOARD  —  FY 2025-26  |  AY 2026-27  |  IT Act 1961
B2 | 👤  ASSESSEE PROFILE
B4 | Personal Particulars
D4 |    Residential Status & Filing Info
B5 | Assessee Name
C5 | ='Assessee Details'!D6 | 0
D5 | Residential Status
E5 | ='Assessee Details'!D25 | ROR — Resident and Ordinarily Resident
B6 | PAN Number
C6 | ='Assessee Details'!D10 | 0
D6 | Taxability Scope
E6 | ='Assessee Details'!D26 | Global income taxable in India (all foreign income + Indian income)
B7 | Date of Birth
C7 | ='Assessee Details'!D7 | 00:00:00
D7 | Age Category
E7 | ='Assessee Details'!D9 | —  (Enter DOB above)
B8 | Age (as on 31-Mar-2027)
C8 | ='Assessee Details'!D8 | —  (Enter DOB above)
D8 | Assessee Status
E8 | ='Assessee Details'!D12 | Individual
B9 | Tax Year
C9 | ='Assessee Details'!D13 | 2025-26
D9 | Filing Type
E9 | ='Assessee Details'!D14 | Original Return
B11 | 🧮  TAX COMPUTATION SUMMARY  (FY 2025-26)
B12 |   Particulars
D12 | New Regime (₹)
E12 | Old Regime (₹)
F12 | Difference (₹)
B13 |   Gross Total Income (GTI)
D13 | ='Tax Computation'!D81 | 0
E13 | ='Tax Computation'!G81 | 0
F13 | ='Tax Computation'!G81-'Tax Computation'!D81 | 0
B14 |   Less: Chapter VI-A Deductions
D14 | ='Tax Computation'!D91 | 0
E14 | ='Tax Computation'!G91 | 0
F14 | ='Tax Computation'!G91-'Tax Computation'!D91 | 0
B15 |   Total Taxable Income (TTI)
D15 | ='Tax Computation'!D93 | 0
E15 | ='Tax Computation'!G93 | 0
F15 | ='Tax Computation'!G93-'Tax Computation'!D93 | 0
B16 |   Tax on Normal Income (before rebate)
D16 | ='Tax Computation'!D102 | 0
E16 | ='Tax Computation'!G102 | 0
F16 | ='Tax Computation'!G102-'Tax Computation'!D102 | 0
B17 |   Less: Rebate u/s 87A
D17 | ='Tax Computation'!D115 | 0
E17 | ='Tax Computation'!G115 | 0
F17 | ='Tax Computation'!G115-'Tax Computation'!D115 | 0
B18 |   Tax on Special Rate Incomes
D18 | ='Tax Computation'!D112 | 0
E18 | ='Tax Computation'!G112 | 0
F18 | ='Tax Computation'!G112-'Tax Computation'!D112 | 0
B19 |   Health & Education Cess (4%)
D19 | ='Tax Computation'!D120 | 0
E19 | ='Tax Computation'!G120 | 0
F19 | ='Tax Computation'!G120-'Tax Computation'!D120 | 0
B20 |   ★ TOTAL TAX LIABILITY (incl. Cess)
D20 | ='Tax Computation'!D121 | 0
E20 | ='Tax Computation'!G121 | 0
F20 | ='Tax Computation'!G121-'Tax Computation'!D121 | 0
B21 | Effective Tax Rate
D21 | ='Tax Computation'!D122 | 0
E21 | ='Tax Computation'!G122 | 0
B22 | Effective Tax Rate
D22 | ='Tax Computation'!D123 | 0
E22 | ='Tax Computation'!G123 | 0
F22 | ='Tax Computation'!G123-'Tax Computation'!D123 | 0
B23 | =IF('Tax Computation'!D121<'Tax Computation'!G121,"✅  RECOMMENDED: NEW REGIME saves ₹"&TEXT(ABS('Tax Computation'!G121-'Tax Computation'!D121),"#,##0")&" vs Old Regime","✅  RECOMMENDED: OLD REGIME saves ₹"&TEXT(ABS('Tax Computation'!D121-'Tax Computation'!G121),"#,##0")&" vs New Regime") | ✅  RECOMMENDED: OLD REGIME saves ₹0 vs New Regime
B25 | 📊  TAX PAYABLE / REFUND SUMMARY  (FY 2025-26)
E25 |    📋  TDS CREDIT (26AS / AIS)
B26 |   Particulars
C26 | New Regime (₹)
D26 | Old Regime (₹)
E26 |   Particulars
F26 | Amount (₹)
B27 | Total Tax Liability (incl. Cess)
C27 | ='Tax Computation'!D121 | 0
D27 | ='Tax Computation'!G121 | 0
E27 | TDS as per Form 26AS / AIS
F27 | ='TDS Credit - 26AS'!F23 | 0
B28 | Less: TDS / TCS as per Form 26AS
C28 | ='TDS Credit - 26AS'!F23 | 0
D28 | ='TDS Credit - 26AS'!F23 | 0
E28 | TDS as per Books / Form 16
F28 | ='TDS Credit - 26AS'!G23 | 0
B29 | Less: Advance Tax Paid (Q1–Q4)
C29 | ='Tax Computation'!D144 | 0
D29 | ='Tax Computation'!D144 | 0
E29 | Difference (26AS vs Books)
F29 | ='TDS Credit - 26AS'!H23 | 0
B30 | Less: Self-Assessment Tax Paid
C30 | ='Tax Computation'!D166 | 0
D30 | ='Tax Computation'!D166 | 0
E30 | Advance Tax Paid (cumulative)
F30 | ='Tax Computation'!D144 | 0
B31 | Add: Interest u/s 234A + 234B + 234C
C31 | ='Tax Computation'!D159 | 0
D31 | ='Tax Computation'!G159 | 0
E31 | Self-Assessment Tax Paid
F31 | ='Tax Computation'!D166 | 0
B32 | ★  NET TAX PAYABLE / (REFUND DUE)
C32 | ='Tax Computation'!D174 | 0
D32 | ='Tax Computation'!G174 | 0
E32 | Total Tax Credits (TDS + AT + SAT)
F32 | ='TDS Credit - 26AS'!F23+'Tax Computation'!D144+'Tax Computation'!D166 | 0
B33 | ='Tax Computation'!C175 | ✅  REFUND DUE of ₹0 — Claim refund in ITR | Credited to bank account on file
E33 | Total Tax Liability (New Regime)
F33 | ='Tax Computation'!D121 | 0
B34 | ='Tax Computation'!D127 | 0
E34 | =IF('TDS Credit - 26AS'!H23=0,"✅  All TDS entries MATCHED","⚠  Mismatch — check 26AS sheet") | ✅  All TDS entries MATCHED
B36 |   🌐  NON-RESIDENT TAX SUMMARY  —  NR Provisions Auto-active when Residential Status = NR
B37 |   Particulars
C37 | NR Amount (₹)
D37 | Section
E37 | Remarks
B38 |   Residential Status
C38 | ='Assessee Details'!D25 | ROR — Resident and Ordinarily Resident
D38 | Sec 6
E38 | Auto from Assessee Details — NR / RNOR / ROR
B39 |   Taxability Scope
C39 | ='Assessee Details'!D26 | Global income taxable in India (all foreign income + Indian income)
D39 | Sec 5(2)
E39 | NR = India-source income only
B40 |   Total India-Sourced Income (NR)
C40 | ='Tax Computation'!D200 | 0
D40 | Sec 5(2)
E40 | Auto-summed from NR income section
B41 |   Total NR Tax (Special Rates — Sec 115A/115E)
C41 | ='Tax Computation'!F242 | 0
D41 | Sec 115A/115E
E41 | 20%/10% flat on investment income/LTCG
B42 |   Surcharge on NR Tax
C42 | ='Tax Computation'!F243 | 0
D42 | Sec 2(37A)
E42 | Same surcharge schedule as residents
B43 |   Cess on NR Tax (4%)
C43 | ='Tax Computation'!F244 | 0
D43 | Sec 2(37A)
E43 | 4% H&E Cess
B44 |   ★ TOTAL NR TAX LIABILITY (incl. Cess)
C44 | ='Tax Computation'!F245 | 0
D44 | Sec 115A + 115E
E44 | Complete NR tax outgo
B47 | ⚠  NR KEY: No Sec 87A rebate | No age-based exemption | No Chapter VI-A on 115A income | Sec 195 TDS mandatory  ⏎ | DTAA may reduce withholding rates | TRC + Form 10F required for DTAA benefit
F50 | =+C5 | 0

## Sheet: Assessee Details  (range A1:H64, state: visible)
Merged: C42:E42, B17:E17, B30:E30, E44:H44
Dropdowns/validation: D12 list "Individual,HUF,AOP / BOI,Firm / LLP,Company"; D14 list "Original Return,Revised Return,Belated Return,Updated Return (ITR-U)"; D22:D24 list "Yes,No"

B2 | ASSESSEE DETAILS  |  Income Tax Act, 1961  |  FY 2025-26 (AY 2026-27)
B4 | SECTION A — PERSONAL PARTICULARS
B5 | Ref
C5 | Field
D5 | Details / Value
E5 | Notes
B6 | A.1
C6 | Assessee Full Name
E6 | Enter name exactly as on PAN Card
B7 | A.2
C7 | Date of Birth
E7 | Format: DD-MMM-YYYY  |  Age auto-calculates from this
B8 | A.3
C8 | Age as on 31-Mar-2026 (last day of FY 2025-26)
D8 | =IF(D7="","—  (Enter DOB above)",DATEDIF(D7,DATE(2027,3,31),"Y")&" years") | —  (Enter DOB above)
E8 | Auto-calculated from DOB above. Drives Old Regime age-based slab selection.
B9 | A.4
C9 | Age Category (drives Old Regime tax slabs)
D9 | =IF(D7="","—  (Enter DOB above)",IF(IFERROR(DATEDIF(D7,DATE(2027,3,31),"Y"),0)>=80,"Super Senior Citizen (80+ yrs)",IF(IFERROR(DATEDIF(D7,DATE(2027,3,31),"Y"),0)>=60,"Senior Citizen (60-79 yrs)","Individual (Below 60 yrs)"))) | —  (Enter DOB above)
E9 | Below 60 = standard slabs | Senior (60–79) = ₹3L exemption | Super Senior (80+) = ₹5L exemption
B10 | A.5
C10 | PAN Number (Permanent Account Number)
E10 | 10-character alphanumeric — mandatory for filing
B11 | A.6
C11 | Aadhaar Number (12-digit)
E11 | Mandatory for e-filing (exempt if NRI with valid RNOR/NR status)
B12 | A.7
C12 | Status of Assessee
D12 | Individual
E12 | Select: Individual / HUF / AOP / BOI / Firm / LLP / Company
B13 | A.8
C13 | Previous Year (Tax Year)
D13 | 2025-26
E13 | FY 2025-26  |  Assessment Year: 2025-26
B14 | A.9
C14 | Filing Type
D14 | Original Return
E14 | Original / Revised / Belated / Updated (ITR-U)
B16 | SECTION B — DETERMINATION OF RESIDENTIAL STATUS  [Section 6, IT Act 1961]
B17 | How to determine:  ⏎ A person is RESIDENT if: (i) ≥ 182 days in India in FY, OR (ii) ≥ 60 days in FY AND ≥ 365 days in preceding 4 FYs.  ⏎ Exception: Indian citizens going abroad for employment / crew of Indian ships use only condition (i). RNOR if NR in 9 of 10 preceding FYs OR ≤ 729 days in preceding 7 FYs.
B18 | Ref
C18 | Input Criteria
D18 | Your Answer
E18 | Remarks
B19 | B.1
C19 | No. of days stayed in India during FY 2025-26
D19 | 365
E19 | Count actual days physically present in India (1 Apr 2025 – 31 Mar 2026). Max = 366.
B20 | B.2
C20 | Total days in India during preceding 4 FYs (FY 2021-22 + 2022-23 + 2023-24 + 2024-25)
D20 | =365*4 | 1460
E20 | Sum of actual days in India in each of the 4 preceding previous years.
B21 | B.3
C21 | Total days in India during preceding 7 FYs (FY 2018-19 to 2024-25)
D21 | =365*7 | 2555
E21 | Needed to determine RNOR status (≤ 729 days = RNOR). Sum of preceding 7 FYs.
B22 | B.4
C22 | Are you an Indian Citizen / PIO leaving India for employment abroad, OR crew of an Indian ship?
D22 | No
E22 | If YES: 60-day + 365-day rule (B.2) does NOT apply. Only ≥182 days rule applies.
B23 | B.5
C23 | Were you Non-Resident in 9 out of the preceding 10 Previous Years?
D23 | No
E23 | If YES → qualifies for RNOR status (taxed only on India-sourced income).
B25 | ★
C25 | AUTO-DETERMINED: RESIDENTIAL STATUS
D25 | =IF(OR(D19>=182,AND(D19>=60,D20>=365,D22="No")),IF(OR(D23="Yes",D21<=729),"RNOR — Resident but Not Ordinarily Resident","ROR — Resident and Ordinarily Resident"),"NR — Non-Resident") | ROR — Resident and Ordinarily Resident
E25 | ROR → World-wide income taxable in India. RNOR → India income + India-controlled foreign business. NR → India-sourced income only.
C26 | Taxability Scope
D26 | =IF(D25="ROR — Resident and Ordinarily Resident","Global income taxable in India (all foreign income + Indian income)",IF(D25="RNOR — Resident but Not Ordinarily Resident","India-sourced income + Income from business/profession set up in India","Only India-sourced income taxable in India")) | Global income taxable in India (all foreign income + Indian income)
E26 | Sec 6(1) & 6(6), Income Tax Act, 1961
B29 | SECTION B-NR — ADDITIONAL DETAILS FOR NON-RESIDENT (NR) ASSESSEES  [Sec 115A–115I, 115D–115G, IT Act 1961]
B30 | Complete ONLY if Residential Status (above) = 'NR — Non-Resident'. NR is taxed ONLY on India-sourced income.  ⏎ Special rates apply u/s 115A, 115C–115I, 115E. Aadhaar not mandatory for genuine NR. Deemed resident rule (Sec 6(1A)) applies to Indian citizens with nil tax abroad.
B31 | Ref
C31 | NR Criteria / Field
D31 | Your Answer
E31 | Section / Remarks
B32 | B.NR1
C32 | Nature of NR Stay / Employment Status
D32 | NRI — Employment abroad
E32 | Select: NRI — Employment abroad | NRI — Business abroad | NRI — Seafarer/Ship crew | Deemed NR (Sec 6(1A)) | Foreign national in India | Other NR
B33 | B.NR2
C33 | Country of Residence (current tax year)
E33 | Enter full country name. Required to identify applicable DTAA.
B34 | B.NR3
C34 | Did Indian income include interest on NRE/FCNR(B) accounts?
D34 | No
E34 | NRE/FCNR(B) interest is EXEMPT from Indian tax [Sec 10(4)]. Enter Yes/No.
B35 | B.NR4
C35 | Did Indian income include investment income from foreign-currency assets? [Sec 115A]
D35 | No
E35 | Enter Yes if you have: dividends from Indian cos. paid in FC, interest on bonds/securities in FC, or royalty/technical fees from Govt / Indian concern under approved agreements.
B36 | B.NR5
C36 | Do you have long-term capital gains on foreign-currency assets? [Sec 115A/115E]
D36 | No
E36 | LTCG on shares/debentures of Indian company acquired in foreign currency or LTCG on GDRs/ADRs — taxable @ 10% without indexation benefit [Sec 115A(1)(b), 115E].
B37 | B.NR6
C37 | Are you a Non-Resident Indian (NRI) eligible for Chapter XII-A? [Sec 115C–115I]
D37 | =IF(D32="NRI — Employment abroad","Yes — Chapter XII-A applicable",IF(D32="NRI — Business abroad","Yes — Chapter XII-A applicable",IF(D32="NRI — Seafarer/Ship crew","Yes — Chapter XII-A applicable","No — Normal NR provisions apply"))) | Yes — Chapter XII-A applicable
E37 | Chapter XII-A (Sec 115C–115I) applies to NRIs (Indian citizens or PIOs) with investment income. Concessional rates, no Chapter VI-A deductions, no return required if tax fully withheld.
B38 | B.NR7
C38 | Aadhaar Mandatory? (NR exemption u/s 139AA Proviso)
D38 | =IF(OR(D25="NR — Non-Resident",D25="RNOR — Resident but Not Ordinarily Resident"),"Exempt — Aadhaar not mandatory for NR/RNOR","Mandatory — must be linked with PAN") | Mandatory — must be linked with PAN
E38 | NR/RNOR assessees are exempt from Aadhaar-PAN linking requirement. [Sec 139AA Proviso, IT Act 1961 | CBDT Circular No. 7/2022]
B39 | B.NR8
C39 | Deemed Resident — Sec 6(1A) applicable?
D39 | =IF(AND(D25="NR — Non-Resident",D32="NRI — Employment abroad"),"Check: If nil/no tax in country of residence → Deemed Resident [Sec 6(1A)]","Not applicable") | Not applicable
E39 | Sec 6(1A) introduced via Finance Act 2020: Indian citizen (not liable to tax in any other country / territory) → deemed resident. Taxed as RNOR (India-source + India-controlled business income).
B40 | B.NR9
C40 | ITR Form to be Filed
D40 | =IF(D25="NR — Non-Resident","ITR-2 (or ITR-3 if business income) — NR cannot file ITR-1",IF(D25="RNOR — Resident but Not Ordinarily Resident","ITR-2 or ITR-3 — RNOR cannot file ITR-1","ITR-1 / ITR-2 / ITR-3 depending on income type")) | ITR-1 / ITR-2 / ITR-3 depending on income type
E40 | NR / RNOR cannot use ITR-1 (Sahaj). Must use ITR-2 (no business income) or ITR-3 (business income). Schedule FSI, Schedule FA and Schedule TR mandatory.
B41 | B.NR10
C41 | Return Filing Exemption u/s 115G applicable?
D41 | =IF(AND(D37="Yes",OR(D38="Yes — Chapter XII-A applicable",ISNUMBER(SEARCH("Chapter XII-A",D38)))),"Possibly Exempt — verify: income only investment income + LTCG, tax fully withheld at source","Not applicable — return must be filed") | Not applicable — return must be filed
E41 | Sec 115G: NRI need NOT file return IF: (i) only investment income + LTCG under Chapter XII-A, AND (ii) TDS fully covers tax liability. If any other India income exists → return is mandatory.
B42 | ⚠  NR KEY REMINDERS:
C42 | (1) NR taxed ONLY on India-sourced income [Sec 5(2)]. ⏎ (2) Sec 115A special rates override normal slab rates on investment income ⏎ (3) No Chapter VI-A deductions (80C–80U) allowed against income taxable u/s 115A. ⏎ (4) Sec 87A rebate NOT available to NR assessees [Sec 87A — 'resident individual' only] ⏎ (5) Surcharge and 4% cess still applicable ⏎ (6) DTAA may provide lower withholding rates — check country-specific treaty
B44 | SECTION C — RESIDENCE ADDRESS  (for ITR filing)
B45 | Ref
C45 | Field
D45 | Enter Details
E45 | Instructions
B46 | C.1
C46 | Flat / Door / Block No.
E46 | Residential / Registered address
F46 | =+CONCATENATE(D46,D47,D48,D49,D50,D51,D52,D53) | None
B47 | C.2
C47 | Name of Premises / Building / Village
E47 | As applicable
B48 | C.3
C48 | Road / Street / Post Office
E48 | Enter full street name
B49 | C.4
C49 | Area / Locality
E49 | Neighbourhood / Colony / Layout
B50 | C.5
C50 | District
E50 | District Name
B51 | C.6
C51 | State
E51 | As per ITR dropdown — State/Union Territory
B52 | C.7
C52 | PIN Code
E52 | 6-digit postal code
B53 | C.8
C53 | Country
E53 | India (or country of residence for NR/RNOR)
B54 | C.9
C54 | Email Address
E54 | Active email — used for e-filing OTP
B55 | C.10
C55 | Mobile / Phone Number
E55 | 10-digit mobile — used for e-filing verification
B57 | SECTION D — BANK ACCOUNT FOR REFUND  [Mandatory for claiming refund]
B58 | Ref
C58 | Field
D58 | Enter Details
E58 | Instructions
B59 | D.1
C59 | Bank Name
E59 | Bank where account is held
B60 | D.2
C60 | Account Number (Savings / Current)
E60 | As per bank records — for ECS refund
B61 | D.3
C61 | IFSC Code
E61 | 11-character IFSC — mandatory for refund
B62 | D.4
C62 | Account Type
E62 | Select: Savings / Current / NRE / NRO

## Sheet: Tax Computation  (range A1:H273, state: visible)
Merged: E214:F214, G238:H238, E117:F117, E130:F130, E55:F55, E195:F195, B187:H187, E213:F213, E106:F106, E129:F129, D270:H270, E111:F111, E194:F194, E52:F52, E135:F135, E150:F150, E219:F219, E132:F132, G237:H237, G241:H241, E215:F215, E131:F131, D267:H267, E107:F107, E156:F156, E153:F153, D266:H266, E190:F190, E152:F152, E128:F128, G243:H243, E155:F155, D269:H269, D263:H263, E220:F220, E149:F149, D268:H268, E118:F118, E158:F158, B273:H273, E148:F148, G239:H239, E109:F109, E157:F157, E133:F133, E108:F108, E191:F191, E216:F216, D4:E4, D264:H264, E197:F197, E110:F110, F251:H251, E57:F57, G4:H4, E120:F120, E196:F196, E218:F218, E134:F134, E199:F199, E159:F159, E53:F53, E193:F193, E217:F217, E198:F198, D265:H265, E115:F115, E56:F56, F248:H248, E192:F192

B2 | INCOME TAX COMPUTATION STATEMENT — FY 2025-26  |  Income Tax Act, 1961
D4 | NEW REGIME  (Default — Section 115BAC)
G4 | OLD REGIME  (Optional — Opt-in required)
B5 | Ref
C5 | Particulars
D5 | Amount (₹)
E5 | Notes / Section (IT Act 1961)
G5 | Amount (₹)
H5 | Notes / Section (IT Act 1961)
B6 | S.1
C6 |   HEAD 1 — INCOME FROM SALARIES
C7 |      Gross Salary Components
B8 | 16(a)
C8 | CTC - Salary
D8 | 0
E8 | Salary as per Form 16
G8 | 0
H8 | Salary as per Form 16
B9 | 16(b)
C9 | Basic Salary + DA (≥50% of CTC per Labour Code)
D9 | =+D8*0.5 | 0
E9 | ≥50% CTC — Labour Code, Nov 2024
G9 | =+G8*0.5 | 0
H9 | Same — Labour Code applies
B10 | 16(c)
C10 | HRA Received
D10 | =D9*0.4 | 0
E10 | 40% of Basic (typical)
G10 | =G9*0.4 | 0
H10 | 40% of Basic
B11 | 16(d)
C11 | Special Allowance
D11 | 0
G11 | 0
B12 | 16(e)
C12 | Leave Travel Allowance (LTA)
D12 | 0
G12 | 0
B13 | 16(f)
C13 | Bonus / Performance Pay
D13 | 0
E13 | Fully taxable
G13 | 0
H13 | Fully taxable
B14 | 16(g)
C14 | Perquisites (Car/ESOP/Accommodation etc.)
D14 | 0
E14 | Valued as per IT Rules, 1962
G14 | 0
H14 | Valued as per IT Rules, 1962
B15 | 16(h)
C15 | Other Salary Income
D15 | 0
E15 | Commission, Leave encashment etc.
G15 | 0
H15 | Leave encashment exempt up to limits
C16 |   GROSS SALARY
D16 | =D8+D9+D10+D11+D12+D13+D14+D15 | 0
G16 | =G8+G9+G10+G11+G12+G13+G14+G15 | 0
C17 |      Less: Exemptions & Standard Deduction
B18 | Sch.II
C18 | Less: HRA Exemption u/s 10(13A)
D18 | 0
E18 | N/A — Not available in New Regime
G18 | =MIN(G10,G9*0.5,MAX(0,180000-G9*0.1)) | 0
H18 | Min(Actual HRA, 50% Basic, Rent-10%Basic)
B19 | Sch.II
C19 | Less: LTA Exemption
D19 | 0
E19 | N/A — New Regime
G19 | =MIN(G12,25000) | 0
H19 | Up to actual LTA [Sec 10(5)]
B20 | Sch.II
C20 | Less: Children's Education Allowance
D20 | 0
E20 | N/A — New Regime
G20 | 0
H20 | ₹3,000/child/month × 2 children
B21 | Sch.II
C21 | Less: Hostel Allowance
D21 | 0
E21 | N/A — New Regime
G21 | 0
H21 | ₹9,000/child/month × 2 children
B22 | Sec 19
C22 | Less: Standard Deduction
D22 | 75000
E22 | ₹75,000 — Sec 16(ia), IT Act 1961
G22 | 50000
H22 | ₹50,000 Sec 16(ia)
B23 | Sec 19
C23 | Less: Professional Tax
D23 | 0
E23 | N/A — New Regime
G23 | 2500
H23 | Max ₹2,400 p.a.
C25 |   NET INCOME FROM SALARIES (A)
D25 | =MAX(0,D16-D18-D19-D20-D21-D22-D23) | 0
G25 | =MAX(0,G16-G18-G19-G20-G21-G22-G23) | 0
B27 | S.2
C27 |   HEAD 2 — INCOME FROM HOUSE PROPERTY
C28 |      Property Details
B29 | Sec 20
C29 | Gross Annual Rent Received / Receivable
D29 | 0
G29 | 0
B30 | Sec 21
C30 | Less: Municipal Tax Paid
D30 | 0
G30 | 0
B31 | Sec 21
C31 | Net Annual Value (NAV)
D31 | =MAX(0,D29-D30) | 0
G31 | =MAX(0,G29-G30) | 0
B32 | Sec 22
C32 | Less: Standard Deduction @ 30% of NAV
D32 | =D31*0.3 | 0
G32 | =G31*0.3 | 0
B33 | Sec 22
C33 | Less: Home Loan Interest (Let-out)
D33 | 0
E33 | Actual interest paid (no limit for let-out)
G33 | 0
H33 | Actual interest — no limit for let-out
B34 | Sec 22
C34 | Less: Home Loan Interest (Self-occupied)
D34 | 0
E34 | N/A — New Regime (let-out only)
G34 | 0
H34 | Max ₹2,00,000
C36 |   NET INCOME FROM HOUSE PROPERTY (B)
D36 | =D31-D32-D33-D34 | 0
G36 | =G31-G32-G33-G34 | 0
B38 | S.3
C38 |   HEAD 3 — PROFITS & GAINS OF BUSINESS / PROFESSION
C39 |      Business / Professional Income
B40 | Sec 26
C40 | Gross Revenue / Turnover from Business
D40 | 0
G40 | 0
B41 | Sec 32
C41 | Less: Allowable Business Expenses
D41 | 0
G41 | 0
B42 | Sec 33
C42 | Less: Depreciation
D42 | 0
G42 | 0
B43 | Sec 34
C43 | Less: Other Deductions (Sec 34)
D43 | 0
G43 | 0
B44 | Sec 58
C44 | Presumptive Income [Sec 44AD/44ADA]
D44 | 0
G44 | 0
C45 | 8%/6% of turnover (if applicable)
C47 |   NET INCOME FROM BUSINESS / PROFESSION (C)
D47 | =MAX(0,D40-D41-D42-D43+D44) | 0
G47 | =MAX(0,G40-G41-G42-G43+G44) | 0
B49 | S.4
C49 |   HEAD 4 — CAPITAL GAINS
C50 | Capital Gains
C51 | Short-Term Capital Gains (STCG)
B52 | Sec 111A
C52 | STCG — Listed Equity Shares / Equity MFs (STT paid)
D52 | 0
E52 | ★ Special Rate: 20% flat (no slab)
G52 | 0
H52 | ★ Special Rate: 20% flat (no slab)
B53 | Sec 67
C53 | STCG — Other Assets (Debt MF, Gold, Property held <24m)
D53 | 0
E53 | At slab rates (new regime slabs apply)
G53 | 0
H53 | At old regime slab rates
C54 | Long-Term Capital Gains (LTCG)
B55 | Sec 112A
C55 | LTCG — Listed Equity Shares / Equity MFs (held >12m)
D55 | 0
E55 | ★ Special Rate: 12.5% on (LTCG − ₹1,25,000 exemption)
G55 | 0
H55 | ★ Same: 12.5% on (LTCG − ₹1,25,000)
B56 | Sec 74
C56 | LTCG — Immovable Property (held >24m, after 23 Jul 2024)
D56 | 0
E56 | ★ Special Rate: 12.5% (no indexation from 23-Jul-24)
G56 | 0
H56 | ★ 12.5% or 20%+indexation (pre 23-Jul-24 option)
B57 | Sec 74
C57 | LTCG — Other Assets (Bonds, Gold, Unlisted shares)
D57 | 0
E57 | ★ Special Rate: 12.5% (w/o indexation)
G57 | 0
H57 | ★ Special Rate: 12.5% (w/o indexation)
C59 | Capital Gains chargeable at SLAB RATE (STCG-Other)
D59 | =D53 | 0
E59 | Added to normal income (slab rates)
G59 | =G53 | 0
H59 | Added to normal income (old slab rates)
C60 | NET CAPITAL GAINS AT SLAB RATE
D60 | =D59 | 0
G60 | =G59 | 0
B63 | S.5
C63 |   HEAD 5 — INCOME FROM OTHER SOURCES  [Sec 14(e) | Sec 56–59, IT Act 1961]
C64 |      Income at Normal Slab Rates
B65 | Sec 100
C65 | Interest — Savings Bank Account
D65 | 0
E65 | Add actual interest earned
G65 | 0
H65 | Add actual interest earned
B66 | Sec 100
C66 | Interest — Fixed Deposits / Bonds / Debentures
D66 | 0
E66 | Fully taxable
G66 | 0
H66 | Fully taxable
B67 | Sec 100
C67 | Dividends (Indian Companies)
D67 | 0
E67 | Taxable at slab rates [Sec 56]
G67 | 0
H67 | Taxable at slab rates
B68 | Sec 102
C68 | Gifts Received (taxable)
D68 | 0
E68 | Gifts > ₹50,000 in a year are taxable
G68 | 0
H68 | Gifts > ₹50,000 are taxable
B69 | Sec 100
C69 | Family Pension (1/3rd or ₹25K deductible in old)
D69 | 0
E69 | Enter gross family pension
G69 | 0
H69 | Enter gross family pension
B70 | Sec 100
C70 | Any Other Income from Other Sources
D70 | 0
E70 | Enter all other income
G70 | 0
H70 | Enter all other income
C72 |  Income at Special Rates (Sec 115BB/115BBH) ★
C73 | Lottery / Gambling / Game Show Winnings
D73 | 0
E73 | ★ Special: 30% flat (+ 4% cess)
G73 | 0
H73 | ★ Special: 30% flat (+ 4% cess)
E74 | No rebate 87A.
H74 | No rebate 87A.
C75 | VDA / Crypto / NFT Gains
D75 | 0
E75 | ★ Special: 30% flat. 1% TDS on buyer.
G75 | 0
H75 | ★ Special: 30% flat. 1% TDS on buyer.
E76 | No loss set-off.
H76 | No loss set-off.
C77 |      Other Sources at SLAB RATE
D77 | =D65+D66+D67+D68+D69+D70 | 0
G77 | =G65+G66+G67+G68+G69+G70 | 0
C79 | NET INCOME FROM OTHER SOURCES — SLAB RATE (E)
D79 | =D77 | 0
E79 | Special rate incomes (Lottery/VDA)
G79 | =G77 | 0
H79 | Special rate incomes (Lottery/VDA)
B81 | GTI
C81 |   GROSS TOTAL INCOME (GTI) [A + B + C + D + E]
D81 | =D25+D36+D47+D60+D79 | 0
G81 | =G25+G36+G47+G60+G79 | 0
B83 | CH.VI
C83 |   CHAPTER VI-A DEDUCTIONS  [Sec 80C–80U, IT Act 1961]  — OLD REGIME ONLY
C84 |      Sec 80C — PF/ELSS/PPF/LIC/Tuition
D84 | 0
E84 | N/A — New Regime
G84 | 0
H84 | Max ₹1,50,000
C85 |      Sec 80CCD(1B) — NPS Additional
D85 | 0
E85 | N/A — New Regime
G85 | 0
H85 | Max ₹50,000
C86 |      Sec 80CCD(2) — Employer NPS (Both Regimes)
D86 | 0
E86 | 14% of salary — allowed in BOTH regimes
G86 | 0
H86 | 14% of salary — allowed in BOTH regimes
C87 |      Sec 80D — Health Insurance
D87 | 0
E87 | N/A — New Regime
G87 | 0
H87 | Self: ₹25K | Senior parent: ₹50K
C88 |      Sec 80E — Education Loan Interest
D88 | 0
E88 | N/A — New Regime
G88 | 0
H88 | Actual amount; edit if applicable
C89 |      Sec 80G — Donations
D89 | 0
E89 | N/A — New Regime
G89 | 0
H89 | As per proof; edit if applicable
C90 |      Sec 80TTA — Savings Interest Deduction
D90 | 0
E90 | N/A — New Regime
G90 | 0
H90 | Max ₹10,000 [Sec 80TTA]
C91 |   TOTAL CHAPTER VI-A DEDUCTIONS
D91 | =D84+D85+D86+D87+D88+D89+D90 | 0
G91 | =G84+G85+G86+G87+G88+G89+G90 | 0
B93 | TTI
C93 | TOTAL TAXABLE INCOME (TTI) [GTI − Chapter VI-A]
D93 | =MAX(0,D81-D91) | 0
G93 | =MAX(0,G81-G91) | 0
B94 | TAX
C94 | TAX ON NORMAL TAXABLE INCOME — SLAB-WISE  [Sec 115BAC, IT Act 1961]
C95 | Nil — Up to ₹4,00,000
D95 | 0
E95 | Nil
G95 | 0
H95 | ≤₹2.5L(Below 60) / ≤₹3L(Senior 60-79) / ≤₹5L(Super Senior 80+)
C96 | 5% — ₹4L to ₹8L
D96 | =MAX(0,MIN(D93,800000)-400000)*0.05 | 0
E96 | @ 5%
G96 | =IF('Assessee Details'!D9="Super Senior Citizen (80+ yrs)",0,IF('Assessee Details'!D9="Senior Citizen (60-79 yrs)",MAX(0,MIN(G93,500000)-300000)*0.05,MAX(0,MIN(G93,500000)-250000)*0.05)) | 0
H96 | @ 5% — Auto age-adjusted: <60:₹2.5-5L | Sr:₹3-5L
C97 | 10% — ₹8L to ₹12L
D97 | =MAX(0,MIN(D93,1200000)-800000)*0.1 | 0
E97 | @ 10%
G97 | =MAX(0,MIN(G93,1000000)-500000)*0.2 | 0
H97 | @ 20% — ₹5L to ₹10L (same for all age groups)
C98 | 15% — ₹12L to ₹16L
D98 | =MAX(0,MIN(D93,1600000)-1200000)*0.15 | 0
E98 | @ 15%
G98 | =MAX(0,G93-1000000)*0.3 | 0
H98 | @ 30% — Above ₹10L (same for all age groups)
C99 | 20% — ₹16L to ₹20L
D99 | =MAX(0,MIN(D93,2000000)-1600000)*0.2 | 0
E99 | @ 20%
G99 | 0
H99 | N/A
C100 | 25% — ₹20L to ₹24L
D100 | =MAX(0,MIN(D93,2400000)-2000000)*0.25 | 0
E100 | @ 25%
G100 | 0
H100 | N/A
C101 | 30% — Above ₹24L
D101 | =MAX(0,D93-2400000)*0.3 | 0
E101 | @ 30%
G101 | 0
H101 | N/A
C102 | TAX ON NORMAL INCOME (Before Rebate)
D102 | =SUM(D95:D101) | 0
G102 | =SUM(G95:G101) | 0
B105 | SP
C105 | TAX ON SPECIAL RATE INCOMES  ★  [Sec 111A, 112A, 112, 115BB, 115BBH — computed separately]
B106 | Sec 111A
C106 | Tax on STCG — Equity @ 20%
D106 | =D52*0.2 | 0
E106 | 20% FLAT (Auto: E45×20%) — No slab | No 87A rebate | Surcharge capped @ 15%
G106 | =G52*0.2 | 0
H106 | 20% FLAT (Auto: H45×20%) — No slab | No 87A rebate | Surcharge capped @ 15%
B107 | Sec 112A
C107 | Tax on LTCG — Equity @ 12.5% (above ₹1.25L)
D107 | =MAX(0,D55-125000)*0.125 | 0
E107 | 12.5% on (LTCG−₹1,25,000) Auto: MAX(0,E48−125000)×12.5% | No 87A rebate
G107 | =MAX(0,G55-125000)*0.125 | 0
H107 | 12.5% on (LTCG−₹1,25,000) Auto: MAX(0,H48−125000)×12.5% | No 87A rebate
B108 | Sec 74
C108 | Tax on LTCG — Property @ 12.5%
D108 | =D56*0.125 | 0
E108 | 12.5% FLAT (Auto: E49×12.5%) — No indexation from 23-Jul-2024 | No 87A rebate
G108 | =G56*0.125 | 0
H108 | 12.5% FLAT (Auto: H49×12.5%) — No indexation from 23-Jul-2024 | No 87A rebate
B109 | Sec 74
C109 | Tax on LTCG — Other Assets @ 12.5%
D109 | =D57*0.125 | 0
E109 | 12.5% — No indexation | No 87A rebate
G109 | =G57*0.125 | 0
H109 | 12.5% | No 87A rebate
B110 | Sec 115BB/115BBH
C110 | Tax on Lottery / Gambling / Games @ 30%
D110 | =D73*0.3 | 0
E110 | 30% flat — No deduction, No rebate, TDS u/s
G110 | =G73*0.3 | 0
H110 | 30% flat — No deduction, No rebate
B111 | Sec 115BB/115BBH
C111 | Tax on VDA / Crypto / NFT @ 30%
D111 | =D75*0.3 | 0
E111 | 30% flat. 1% TDS on buyer. No loss set-off allowed.
G111 | =G75*0.3 | 0
H111 | 30% flat. 1% TDS on buyer.
C112 |   TOTAL TAX ON SPECIAL RATE INCOMES
D112 | =D106+D107+D108+D109+D110+D111 | 0
G112 | =G106+G107+G108+G109+G110+G111 | 0
B114 | REB
C114 | REBATE (Sec 87A), SURCHARGE & CESS
B115 | Sec 87A
C115 | Rebate u/s 87A
D115 | =IF((D93+D52+D55+D56+D57+D73+D75)<=1200000,D102,0) | 0
E115 | ⚠ Total Income (incl. CG/Lottery/VDA) must be ≤₹12L for New Regime rebate (max ₹60,000). Special rate incomes NOT rebatable. [Sec 87A, IT Act 1961]
G115 | =IF((G93+G52+G55+G56+G57+G73+G75)<=500000,MIN(G102,12500),0) | 0
H115 | ⚠ Total Income must be ≤₹5L for Old Regime rebate (₹12,500 max). Special rate incomes excluded. [Sec 87A, IT Act 1961]
C116 |  Normal Tax after Rebate
D116 | =MAX(0,D102-D115) | 0
G116 | =MAX(0,G102-G115) | 0
C117 | Total Tax (Normal + Special) Before Surcharge
D117 | =D116+D112 | 0
E117 | Surcharge threshold: TOTAL income below (Normal + CG + Lottery/VDA) — see row 101
G117 | =G116+G112 | 0
B118 | SRCH
C118 | Surcharge — based on TOTAL income (Normal + CG + Lottery + VDA)
D118 | =ROUND((D116+D110+D111)*IF((D93+D52+D55+D56+D57+D73+D75)>20000000,0.25,IF((D93+D52+D55+D56+D57+D73+D75)>10000000,0.15,IF((D93+D52+D55+D56+D57+D73+D75)>5000000,0.1,0)))+(D106+D107+D108+D109)*MIN(IF((D93+D52+D55+D56+D57+D73+D75)>20000000,0.25,IF((D93+D52+D55+D56+D57+D73+D75)>10000000,0.15,IF((D93+D52+D55+D56+D57+D73+D75)>5000000,0.1,0))),0.15),0) | 0
E118 | 10%>₹50L | 15%>₹1Cr | 25%>₹2Cr (New Regime: MAX 25%; 37% removed). Based on TOTAL income (incl. CG/Lottery/VDA). CG surcharge CAPPED at 15%.
G118 | =ROUND((G116+G110+G111)*IF((G93+G52+G55+G56+G57+G73+G75)>50000000,0.37,IF((G93+G52+G55+G56+G57+G73+G75)>20000000,0.25,IF((G93+G52+G55+G56+G57+G73+G75)>10000000,0.15,IF((G93+G52+G55+G56+G57+G73+G75)>5000000,0.1,0))))+(G106+G107+G108+G109)*MIN(IF((G93+G52+G55+G56+G57+G73+G75)>50000000,0.37,IF((G93+G52+G55+G56+G57+G73+G75)>20000000,0.25,IF((G93+G52+G55+G56+G57+G73+G75)>10000000,0.15,IF((G93+G52+G55+G56+G57+G73+G75)>5000000,0.1,0)))),0.15),0) | 0
H118 | 10%>₹50L | 15%>₹1Cr | 25%>₹2Cr | 37%>₹5Cr (Old Regime). Based on TOTAL income. CG surcharge CAPPED at 15%. [IT Act 1961]
C119 | Tax + Surcharge
D119 | =D117+D118 | 0
G119 | =G117+G118 | 0
C120 | Health & Education Cess @ 4%
D120 | =D119*0.04 | 0
E120 | 4% on (tax + surcharge) — both regimes
G120 | =G119*0.04 | 0
H120 | 4% on (tax + surcharge)
C121 | TOTAL TAX LIABILITY (incl. Cess)
D121 | =ROUND(D119+D120,0) | 0
E121 | Include TDS already deducted via Form 24Q / Sec 393
G121 | =ROUND(G119+G120,0) | 0
H121 | Include TDS already deducted via Form 24Q / Sec 393
C122 | Effective Tax Rate
D122 | =IFERROR(D121/D81,0) | 0
G122 | =IFERROR(G121/G81,0) | 0
C123 | TAX SAVING vs Old Regime
D123 | =G121-D121 | 0
E123 | → Positive = New Regime is beneficial
C125 | RECOMMENDED REGIME
D125 | =IF(D121<G121,"✅  NEW REGIME  (Lower Tax)","⚠️  OLD REGIME  (Lower Tax)") | ⚠️  OLD REGIME  (Lower Tax)
G125 | =IF(G121<D121,"✅  OLD REGIME  (Lower Tax)","⚠️  NEW REGIME  (Lower Tax)") | ⚠️  NEW REGIME  (Lower Tax)
B127 | SO
C127 |   📋  SET-OFF OF LOSSES — INTRA-HEAD & INTER-HEAD  [Sec 70–78, IT Act 1961]  — AUTO LINKED FROM INCOME HEADS
B128 | SO.1
C128 | Head 1 — Salaries [Auto: Net from row 25]
D128 | ='Tax Computation'!D25 | 0
E128 | Salary losses cannot be set off against any head
G128 | ='Tax Computation'!G25 | 0
H128 | Salary losses cannot be set off against any head
B129 | SO.2
C129 | Head 2 — House Property [Auto: Net from row 34]
D129 | ='Tax Computation'!D36 | 0
E129 | HP loss can set off against any head EXCEPT salaries; max ₹2L loss from self-occ HP per yr
G129 | ='Tax Computation'!G36 | 0
H129 | HP loss (max ₹2L self-occ) can set off against salaries & other heads; unabsorbed HP → 8yr c/f
B130 | SO.3
C130 | Head 3 — Business / Profession [Auto: Net from row 42]
D130 | ='Tax Computation'!D47 | 0
E130 | Business loss can set off against any head except salaries (not speculative); c/f 8 yrs
G130 | ='Tax Computation'!G47 | 0
H130 | Business loss (non-speculative) set off against any head except salary; c/f 8 yrs
B131 | SO.4
C131 | Head 4a — STCG at Slab Rate [Auto: row 53 — slab rate CG only]
D131 | ='Tax Computation'!D60 | 0
E131 | STCG at slab rate loss can set off against STCG only; LTCG cannot absorb STCG loss [Sec 71, ITA]
G131 | ='Tax Computation'!G60 | 0
H131 | STCG at slab rate loss set off vs STCG only (not LTCG); c/f 8 yrs
B132 | SO.5
C132 | Head 4b — LTCG Brought Forward Loss (enter as positive number)
D132 | 0
E132 | ★ Enter LTCG c/f from prev years — LTCG loss can ONLY set off vs LTCG [Sec 72, IT Act 1961]
G132 | 0
H132 | ★ LTCG loss (c/f) only vs LTCG — not against STCG or other heads; c/f 8 yrs
B133 | SO.6
C133 | Head 5 — Other Sources at Slab Rate [Auto: row 66]
D133 | ='Tax Computation'!D79 | 0
E133 | Other source losses (race horse etc.) can set off within same head only [Sec 71, IT Act 1961]
G133 | ='Tax Computation'!G79 | 0
H133 | Other source losses (horse racing etc.) — intra-head only; c/f 4 yrs [Sec 71, IT Act 1961]
B134 | SO.7
C134 | Unabsorbed Depreciation / Other B/F Business Loss (enter as positive)
D134 | 0
E134 | ★ Enter b/f losses from prior years — Unabsorbed depreciation can c/f indefinitely [Sec 32]
G134 | 0
H134 | ★ Unabsorbed depreciation c/f indefinitely; business loss c/f 8 yrs — from assessment order/ITR
C135 |   ★  NET TOTAL INCOME AFTER SET-OFF OF LOSSES  [Informational — feeds to GTI above]
D135 | =MAX(0,D128+D129+D130+D131+D133-D132-D134) | 0
E135 | Verify this matches GTI at row 68. Losses of special rate income heads (Lottery/VDA) CANNOT be set off.
G135 | =MAX(0,G128+G129+G130+G131+G133-G132-G134) | 0
H135 | Verify this matches GTI at row 68. Unabsorbed HP loss limited to ₹2L p.a. in Old Regime.
B138 | AT
C138 |   💰  ADVANCE TAX PAID DETAILS  [Sec 207–211, IT Act 1961]  — Enter Challan 280 payments (Code 100)
C139 |   Due Date / Particulars
D139 | Amount Paid (₹)
E139 | BSR Code
G139 | Challan No.
H139 | Date of Payment (DD-MMM-YYYY)
C140 |      Advance Tax Instalment — Due: 15-Jun-2025
D140 | 0
C141 |      Advance Tax Instalment — Due: 15-Sep-2025
D141 | 0
C142 |      Advance Tax Instalment — Due: 15-Dec-2025
D142 | 0
C143 |      Advance Tax Instalment — Due: 15-Mar-2026
D143 | 0
B144 | Total
C144 |   TOTAL ADVANCE TAX PAID
D144 | =SUM(D140:D143) | 0
B146 | INT
C146 |   ⚠  INTEREST UNDER SECTION 234A, 234B & 234C  [IT Act 1961]  — Auto-calculated based on inputs
B147 | Sec 234A
C147 |   SECTION 234A — Interest for Delay in Filing Return
B148 | A.1
C148 |  Return filed after due date? (Yes/No) — 1% p.m. on tax due after TDS/AT
D148 | No
E148 | Enter "Yes" if return filed after 31-Jul-2026 (non-audit). 234A interest = 1% per month on tax payable after TDS & advance tax.
G148 | No
H148 | Same for Old Regime — Enter "Yes" if delayed filing
B149 | A.2
C149 |  No. of months of delay (full months or part thereof)
D149 | 0
E149 | Count from 31-Jul-2026 to actual filing date. Each part month = full month.
G149 | 0
H149 | Same — enter months of delay
B150 | A.3
C150 | Interest u/s 234A  [Auto: 1% × months × MAX(0, Tax Liability − TDS − AT)]
D150 | =IF(UPPER(D148)="YES",ROUND(0.01*D149*MAX(0,D121-'TDS Credit - 26AS'!F23-D144),0),0) | 0
E150 | 1% × No. of months × (Total Tax − TDS − Advance Tax). Applicable when return filed after 31-Jul-2026.
G150 | =IF(UPPER(G148)="YES",ROUND(0.01*G149*MAX(0,G121-'TDS Credit - 26AS'!F23-D144),0),0) | 0
H150 | 1% × No. of months × (Tax − TDS − AT) Old Regime
B151 | Sec 234B
C151 | SECTION 234B — Interest for Default in Payment of Advance Tax
B152 | B.1
C152 |  Months from 1-Apr-2026 to date of payment of self-assessment tax / filing
D152 | 0
E152 | Count Apr-2027 to month of SAT payment. 234B applies if total AT paid < 90% of assessed tax.
G152 | 0
H152 | Same — months from 1-Apr-2026 to SAT payment date
B153 | B.2
C153 | Interest u/s 234B  [Auto: 1% × months × shortfall if AT < 90% of tax]
D153 | =IF(D144<0.9*MAX(0,D121-'TDS Credit - 26AS'!F23),ROUND(0.01*D152*MAX(0,D121-'TDS Credit - 26AS'!F23-D144),0),0) | 0
E153 | 1% × months (Apr-27 to SAT date) × shortfall. Shortfall = Tax − TDS − AT paid. Applicable if AT < 90% of assessed tax.
G153 | =IF(D144<0.9*MAX(0,G121-'TDS Credit - 26AS'!F23),ROUND(0.01*G152*MAX(0,G121-'TDS Credit - 26AS'!F23-D144),0),0) | 0
H153 | 1% × months × shortfall (Old Regime)
B154 | Sec 234C
C154 | SECTION 234C — Interest for Deferment of Advance Tax Instalments
B155 | C.1
C155 |  Shortfall at Q1 (15-Jun-2025): [Reqd = 15% of net AT] − Q1 paid
D155 | =MAX(0,0.15*MAX(0,D121-'TDS Credit - 26AS'!F23)-D140) | 0
E155 | Shortfall = MAX(0, 15% × Net AT payable − Q1 cumulative paid)
G155 | =MAX(0,0.15*MAX(0,G121-'TDS Credit - 26AS'!F23)-D140) | 0
H155 | Same formula — Old Regime
B156 | C.2
C156 |  Shortfall at Q2 (15-Sep-2025): [Reqd = 45% of net AT] − Cum Q1+Q2 paid
D156 | =MAX(0,0.45*MAX(0,D121-'TDS Credit - 26AS'!F23)-(D140+D141)) | 0
E156 | Shortfall = MAX(0, 45% × Net AT − cumulative Q1+Q2 paid)
G156 | =MAX(0,0.45*MAX(0,G121-'TDS Credit - 26AS'!F23)-(D140+D141)) | 0
H156 | Same — Old Regime
B157 | C.3
C157 |  Shortfall at Q3 (15-Dec-2025): [Reqd = 75% of net AT] − Cum Q1+Q2+Q3
D157 | =MAX(0,0.75*MAX(0,D121-'TDS Credit - 26AS'!F23)-(D140+D141+D142)) | 0
E157 | Shortfall = MAX(0, 75% × Net AT − cumulative Q1+Q2+Q3 paid)
G157 | =MAX(0,0.75*MAX(0,G121-'TDS Credit - 26AS'!F23)-(D140+D141+D142)) | 0
H157 | Same — Old Regime
B158 | C.4
C158 | Interest u/s 234C  [Auto: 1% × 3m (Q1/Q2/Q3 shortfall) + 1% × 1m (Q4 shortfall)]
D158 | =ROUND(0.01*3*D155+0.01*3*D156+0.01*3*D157+0.01*1*MAX(0,D121-'TDS Credit - 26AS'!F23-D144),0) | 0
E158 | (1%×3×Q1 shortfall) + (1%×3×Q2 shortfall) + (1%×3×Q3 shortfall) + (1%×1×Q4 shortfall))
G158 | =ROUND(0.01*3*G155+0.01*3*G156+0.01*3*G157+0.01*1*MAX(0,G121-'TDS Credit - 26AS'!F23-D144),0) | 0
H158 | Same formula as E140 for Old Regime
B159 | ★
C159 | TOTAL INTEREST U/S 234A + 234B + 234C
D159 | =D150+D153+D158 | 0
E159 | Sum of 234A + 234B + 234C interest. This adds to total tax outgo.
G159 | =G150+G153+G158 | 0
H159 | Old Regime total interest
B161 | SAT
C161 |   🏦  SELF-ASSESSMENT TAX (SAT) PAID  [Sec 140A, IT Act 1961]  — Enter Challan 280 (Code 300) payments
B162 | Challan
C162 |   Particulars
D162 | Amount Paid (₹)
E162 | BSR Code
G162 | Challan No.
H162 | Date of Payment (DD-MMM-YYYY)
B163 | SAT-1
C163 |  Self-Assessment Tax — Challan 280 (Code 300)
D163 | 0
B164 | SAT-2
C164 |  Self-Assessment Tax — Challan 280 (Code 300)
D164 | 0
B165 | SAT-3
C165 |  Self-Assessment Tax — Challan 280 (Code 300)
D165 | 0
B166 | Total
C166 |   TOTAL SELF-ASSESSMENT TAX PAID
D166 | =SUM(D163:D165) | 0
B168 | ★★
C168 |   ★  FINAL TAX PAYABLE / REFUND DUE  —  Summary after all Credits & Interest  [FY 2025-26]
B169 | F.1
C169 | Total Tax Liability (incl. Cess)  [from row 104]
D169 | =D121 | 0
E169 | Total tax liability as computed above
G169 | =G121 | 0
H169 | Old Regime tax liability
B170 | F.2
C170 | Less: TDS as per Form 26AS / AIS  [from TDS Credit sheet]
D170 | ='TDS Credit - 26AS'!F23 | 0
E170 | Auto-linked from TDS Credit — 26AS sheet
G170 | ='TDS Credit - 26AS'!F23 | 0
H170 | Same TDS credit for both regimes
B171 | F.3
C171 | Less: Advance Tax Paid (all instalments — Q1 to Q4)
D171 | =D144 | 0
E171 | Auto-linked from Advance Tax Paid section above
G171 | =D144 | 0
H171 | Same advance tax for both regimes
B172 | F.4
C172 | Less: Self-Assessment Tax Paid
D172 | =D166 | 0
E172 | Auto-linked from SAT Paid section above
G172 | =D166 | 0
H172 | Same SAT credit for both regimes
B173 | F.5
C173 | Add: Total Interest u/s 234A + 234B + 234C
D173 | =D159 | 0
E173 | Auto-linked from interest section above
G173 | =G159 | 0
H173 | Old Regime interest
B174 | ★★★
C174 | ★  NET TAX PAYABLE / (REFUND DUE)  [F.1 − F.2 − F.3 − F.4 + F.5]
D174 | =ROUND(D169-D170-D171-D172+D173,0) | 0
E174 | Positive = Tax Payable (pay via Challan 280 Code 300). Negative = REFUND DUE from IT Dept.
G174 | =ROUND(G169-G170-G171-G172+G173,0) | 0
H174 | Old Regime — Positive = Payable | Negative = Refund
C175 | =IF(D174>0,"⚠  TAX PAYABLE of ₹"&TEXT(D174,"#,##0")&" — Pay via Challan 280 (Code 300) before filing ITR","✅  REFUND DUE of ₹"&TEXT(ABS(D174),"#,##0")&" — Claim refund in ITR | Credited to bank account on file") | ✅  REFUND DUE of ₹0 — Claim refund in ITR | Credited to bank account on file
B186 | NR — NON-RESIDENT PROVISIONS  |  INCOME DETERMINATION & SPECIAL TAX RATES  [Sec 5(2), 115A, 115C–115I, 115D–115G, 115E, IT Act 1961]
B187 |   ℹ  This section is APPLICABLE only when Residential Status (Assessee Details → B.★) = 'NR — Non-Resident'.  Auto-conditional formulas suppress NR tax when status is ROR/RNOR.  NR is taxed on India-sourced income ONLY [Sec 5(2)].  No Sec 87A rebate.  Sec 115A/115E flat rates apply.
B188 | Ref
C188 | Particulars
D188 | NR Amount (₹)
E188 | Section / Rate
G188 | Remarks
B189 |   NR.A — INDIA-SOURCED INCOME DETERMINATION  [Sec 5(2), IT Act 1961]
B190 | NR.1
C190 |      Salary income received / accrued in India [Sec 15 r/w Sec 5(2)(b)]
D190 | 0
E190 | Taxable in India regardless of payment location if SERVICES rendered in India. [Sec 9(1)(ii)]
G190 | Enter gross salary from Indian employer / services rendered in India
B191 | NR.2
C191 |      Rental income from immovable property situated in India [Sec 22 r/w Sec 9(1)(i)]
D191 | 0
E191 | Any rent from India property taxable in India — irrespective of receipt location.
G191 | Gross rent; standard deduction 30% applies [Sec 24(a)]
B192 | NR.3
C192 |      Business income — from business set up / controlled from India [Sec 9(1)(i)]
D192 | 0
E192 | Income from business connection in India or assets/source of income in India.
G192 | Sec 9(1)(i) — business income with Indian connection
B193 | NR.4
C193 |      Capital gains on assets situated in India [Sec 9(1)(i) r/w Sec 45]
D193 | 0
E193 | Transfer of any capital asset situated in India (shares, property, etc.) — taxable in India.
G193 | Enter India-situs CG; CG rates as per Sec 111A/112A/112 apply
B194 | NR.5
C194 |      Interest from Indian residents / Government of India [Sec 9(1)(v)]
D194 | 0
E194 | Interest paid by resident person or GoI is deemed India-sourced. TDS u/s 194A/195 applies.
G194 | Sec 9(1)(v) — interest from Indian source
B195 | NR.6
C195 |      Royalty / Technical fees from Indian residents or GoI [Sec 9(1)(vi)/(vii)]
D195 | 0
E195 | Royalty and FTS (fees for technical services) from Indian source. Special rate u/s 115A.
G195 | Sec 9(1)(vi)/(vii) — taxed @ 10%/20% u/s 115A
B196 | NR.7
C196 |      Dividend from Indian company [Sec 8 r/w Sec 115A]
D196 | 0
E196 | Dividends from Indian companies — taxed in hands of NR @ 20% u/s 115A (or lower DTAA rate).
G196 | Sec 115A(1)(a)(i) — 20% flat on dividends; TDS u/s 195
B197 | NR.8
C197 |      Interest on securities / bonds from Indian source [Sec 115A]
D197 | 0
E197 | Interest on securities / bonds — taxed @ 20% u/s 115A. Interest on NRE/FCNR(B) is EXEMPT.
G197 | Sec 115A(1)(a)(ii) — 20% flat; NRE/FCNR exempt u/s 10(4)
B198 | NR.9
C198 |      Income from foreign-currency assets (Chapter XII-A NRI) [Sec 115E]
D198 | 0
E198 | Investment income from foreign-currency assets (NRI, Chapter XII-A) — taxed @ 20%. LTCG on such assets @ 10%.
G198 | Sec 115E — 20% on investment income; 10% on LTCG from FC assets
B199 | NR.10
C199 |      Any other India-sourced income
D199 | 0
E199 | Enter any India-sourced income not covered above.
G199 | Sec 5(2), IT Act 1961
C200 |   TOTAL INDIA-SOURCED INCOME (NR)
D200 | =SUM(D190:D199) | 0
B202 |   NR.B — ALLOWABLE DEDUCTIONS FOR NON-RESIDENT [IT Act 1961]
B203 | NR.D1
C203 |      Less: Standard Deduction u/s 16(ia) — from Salary Income
D203 | =IF(D192>0,MIN(75000,D192),0) | 0
E203 | ₹75,000 or actual salary — whichever is lower. Available to NR with salary income.
G203 | Sec 16(ia) — allowed for NR with Indian salary income
B204 | NR.D2
C204 |      Less: Deduction from House Property u/s 24(a) — 30% of NAV
D204 | =D193*0.3 | 0
E204 | 30% of Net Annual Value (standard deduction). Available to NR with Indian HP income.
G204 | Sec 24(a) — 30% standard deduction on Indian HP
B205 | NR.D3
C205 |      Less: Home Loan Interest u/s 24(b) — let-out / SOP (India property)
D205 | 0
E205 | Actual interest paid on loan for India property. Let-out: no limit. SOP: max ₹2,00,000.
G205 | Sec 24(b) — interest on borrowed capital for Indian property
B206 | NR.D4
C206 |      Less: Business expenses u/s 30–37 — India business income
D206 | 0
E206 | Allowable business expenses against India-source PGBP income. Same rules as resident.
G206 | Sec 30–37 — normal business deductions apply to NR India business
B207 | NR.D5
C207 |      Less: Depreciation u/s 32 — India business assets
D207 | 0
E207 | Depreciation on assets used in India business. Normal schedule applies.
G207 | Sec 32 — depreciation on Indian business assets
B208 | NR.D6
C208 |      Less: Sec 80CCD(2) — Employer NPS contribution (if applicable)
D208 | 0
E208 | 14% of salary — available in BOTH regimes. Applicable only if NR has Indian salary.
G208 | Sec 80CCD(2) — allowed even for NR if Indian employer NPS
B209 | NR.D7
C209 |      Less: Deduction u/s 80G — Donations to eligible institutions in India
D209 | 0
E209 | NR can claim 80G for donations to Indian institutions. Subject to normal limits.
G209 | Sec 80G — available to NR; 50%/100% as per institution category
C210 |   TOTAL ALLOWABLE DEDUCTIONS (NR)
D210 | =SUM(D203:D209) | 0
B212 |   NR.C — NON-ALLOWABLE DEDUCTIONS / EXEMPTIONS FOR NON-RESIDENT [IT Act 1961]
B213 | NR.NA1
C213 |      ✗ Sec 87A Rebate — NOT available to NR
D213 | NOT APPLICABLE
E213 | Sec 87A is available ONLY to 'resident individual'. NR cannot claim rebate even if income ≤ ₹12L.
G213 | Sec 87A — 'resident individual' only; NR excluded
B214 | NR.NA2
C214 |      ✗ Chapter VI-A Deductions (80C, 80D, 80E, 80TTA etc.) on 115A income — NOT available
D214 | NOT APPLICABLE
E214 | No Chapter VI-A deductions allowed against income taxable at special rates u/s 115A. [Sec 115A(2)]. However, 80G and 80CCD(2) may be claimed against other heads.
G214 | Sec 115A(2) — no deductions from investment income / LTCG
B215 | NR.NA3
C215 |      ✗ HRA Exemption u/s 10(13A) — NOT available to NR
D215 | NOT APPLICABLE
E215 | HRA exemption requires employee to pay rent for residential accommodation. NR working abroad typically does not have Indian residential accommodation.
G215 | Sec 10(13A) — HRA exemption inapplicable for NR (no Indian residence)
B216 | NR.NA4
C216 |      ✗ LTA Exemption u/s 10(5) — NOT available to NR
D216 | NOT APPLICABLE
E216 | LTA exemption is for travel within India. NR residing abroad cannot claim LTA.
G216 | Sec 10(5) — LTA not available to NR
B217 | NR.NA5
C217 |      ✗ RNOR exclusion of foreign income — NOT available to NR (NR taxed on India income only)
D217 | NOT APPLICABLE
E217 | NR is already taxed ONLY on India-sourced income. No special exclusion needed — foreign income is simply not taxable in India for NR.
G217 | Sec 5(2) — NR scope limited to India income; no exclusion formula needed
B218 | NR.NA6
C218 |      ✗ Sec 54/54F/54EC Capital Gains exemptions — partially available
D218 | Subject to conditions
E218 | Sec 54 (sale of residential property reinvestment) and Sec 54EC (REC/NHAI bonds) are available to NR IF the property sold is in India AND reinvestment is in India. Verify DTAA provisions.
G218 | Sec 54, 54F, 54EC — apply to NR for India-situs property; DTAA may modify
B219 | NR.NA7
C219 |      ✗ Indexation benefit on LTCG — NOT available u/s 115A on FC assets
D219 | NOT APPLICABLE
E219 | NR opting for Sec 115A / 115E special rate forgoes indexation benefit. No inflation-adjusted cost allowed. Applicable for shares / debentures acquired in FC.
G219 | Sec 115A(1)(b) / 115E — no indexation on FC-denominated assets
B220 | NR.NA8
C220 |      ✗ Deductions u/s 28–44 (PGBP) against Sec 115A income — NOT available
D220 | NOT APPLICABLE
E220 | Business deductions cannot be claimed against income taxed at flat rate u/s 115A. However, expenses against India-business income (non-115A) are allowable.
G220 | Sec 115A(2) — no deductions against 115A special-rate income
B232 |   NR.D — NR SPECIAL RATE TAX CALCULATION  [Sec 115A, 115C–115I, 115E, IT Act 1961]
B233 | Ref
C233 | Type of NR Income
D233 | Income Amount (₹)
E233 | Tax Rate
F233 | Tax (₹)
G233 | Section
B234 | NR.T1
C234 |      Investment income (dividends from Indian co.) in foreign currency [Sec 115A(1)(a)(i)]
D234 | 0
E234 | 20%
F234 | =D234*0.2 | 0
G234 | Sec 115A(1)(a)(i) ⏎ No Chapter VI-A ⏎ No 87A rebate
B235 | NR.T2
C235 |      Interest on securities / bonds from India source [Sec 115A(1)(a)(ii)]
D235 | 0
E235 | 20%
F235 | =D235*0.2 | 0
G235 | Sec 115A(1)(a)(ii) ⏎ TDS u/s 195
B236 | NR.T3
C236 |      Royalty / Technical fees from GoI or Indian concern [Sec 115A(1)(b)]
D236 | 0
E236 | 10%
F236 | =D236*0.1 | 0
G236 | Sec 115A(1)(b) — 10% (under DTAA may be lower; check treaty)
B237 | NR.T4
C237 |      LTCG on foreign-currency assets / securities [Sec 115A(1)(b) / 115E]
D237 | 0
E237 | 10%
F237 | =D237*0.1 | 0
G237 | Sec 115E / 115A — 10% on LTCG from FC-denominated assets ⏎ (no indexation, no ₹1.25L exemption)
B238 | NR.T5
C238 |      Investment income of NRI under Chapter XII-A [Sec 115E]
D238 | 0
E238 | 20%
F238 | =D238*0.2 | 0
G238 | Sec 115E — 20% on NRI investment income (FC-denominated assets) ⏎ Chapter XII-A election
B239 | NR.T6
C239 |      LTCG on equity / units (same as resident) [Sec 112A — common rate]
D239 | 0
E239 | 12.5%
F239 | =MAX(0,D239-125000)*0.125 | 0
G239 | Sec 112A — 12.5% above ₹1.25L exemption ⏎ Applies equally to NR (no separate NR rate)
B240 | NR.T7
C240 |      STCG on equity / units STT paid [Sec 111A — common rate]
D240 | 0
E240 | 20%
F240 | =D240*0.2 | 0
G240 | Sec 111A — 20% flat ⏎ Same rate for NR; no 87A rebate for NR
B241 | NR.T8
C241 |      Income at normal slab rate (salary, India HP, other India income)
D241 | =D200 | 0
E241 | Slab
F241 | See normal tax computation above
G241 | Normal slab-rate tax already computed above; this is informational only
C242 |   TOTAL NR TAX ON SPECIAL RATE INCOMES (before cess)
F242 | =SUM(F234:F241) | 0
B243 | NR.SC
C243 |      Surcharge on NR Tax  [10%>₹50L | 15%>₹1Cr | 25%>₹2Cr | 37%>₹5Cr — same schedule as residents]
E243 | 10%/15%/25%/37%
F243 | =ROUND(F242*IF(D200>50000000,0.37,IF(D200>20000000,0.25,IF(D200>10000000,0.15,IF(D200>5000000,0.1,0)))),0) | 0
G243 | Surcharge: same thresholds as resident. CG surcharge capped @ 15% [Sec 2(37A)]
B244 | NR.CE
C244 |      Health & Education Cess @ 4%  [on tax + surcharge]
E244 | 4%
F244 | =(F242+F243)*0.04 | 0
G244 | 4% H&E Cess — same as residents. Sec 2(37A).
C245 |   ★  TOTAL NR TAX LIABILITY (incl. Cess)  [Sec 115A + 115E + Normal Slabs + Surcharge + Cess]
F245 | =ROUND(F242+F243+F244,0) | 0
B247 |   NR.E — TDS APPLICABLE ON NR INCOME  [Sec 195, IT Act 1961 — Higher of treaty rate or 20% + cess]
B248 | Sec 195
C248 |      TDS on dividends paid to NR — higher of treaty rate or 20%
D248 | 20% or DTAA rate
F248 | Payer must deduct TDS u/s 195. NR must obtain TRC to claim DTAA benefit. Form 10F if TRC incomplete.
B249 | Sec 195
C249 |      TDS on interest paid to NR
D249 | 20% + surcharge + cess OR DTAA rate
F249 | Interest income u/s 9(1)(v). DTAA may provide reduced rate (e.g., 10–15% in most DTAAs).
B250 | Sec 195
C250 |      TDS on royalty / FTS paid to NR
D250 | 10% OR DTAA rate
F250 | Sec 115A rate 10% applies. Many DTAAs cap at 10–15%. NR must furnish TRC + Form 10F.
B251 | Sec 195
C251 |      TDS on capital gains to NR
D251 | CG rate (12.5%/20%) + surcharge + cess
F251 | Buyer must deduct TDS on full sale consideration. NR must apply for lower deduction certificate (Sec 197).
B252 | Sec 194
C252 |      TDS on any sum to NR (Sec 195 — catch-all)
D252 | Rates u/s 115A / 115E / slab
F252 | Any sum chargeable to tax in India paid to NR — payer responsible for TDS u/s 195.
B254 |   NR.F — DTAA TREATY BENEFIT CHECKER  [Sec 90, IT Act 1961 — Lower of Treaty Rate or Domestic Rate]
B255 | Country
C255 | Income Type
D255 | Domestic Rate (%)
E255 | DTAA Rate (%)
F255 | Applicable Rate (₹)
G255 | Treaty Article
B256 | DTAA.1
F256 | =IF(AND(D256>0,E256>0),MIN(D256,E256),IF(D256>0,D256,0)) | 0
G256 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B257 | DTAA.2
F257 | =IF(AND(D257>0,E257>0),MIN(D257,E257),IF(D257>0,D257,0)) | 0
G257 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B258 | DTAA.3
F258 | =IF(AND(D258>0,E258>0),MIN(D258,E258),IF(D258>0,D258,0)) | 0
G258 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B259 | DTAA.4
F259 | =IF(AND(D259>0,E259>0),MIN(D259,E259),IF(D259>0,D259,0)) | 0
G259 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B260 | DTAA.5
F260 | =IF(AND(D260>0,E260>0),MIN(D260,E260),IF(D260>0,D260,0)) | 0
G260 | Enter applicable treaty article (e.g., Art. 11 — Interest)
B262 |   NR.G — KEY NOTES ON NON-RESIDENT TAX PROVISIONS  [IT Act 1961]
B263 | (1)
C263 | Sec 87A Rebate:
D263 | Rebate u/s 87A is available ONLY to 'resident individual'. Non-Residents (NR) are categorically EXCLUDED even if total income ≤ ₹12L. [Sec 87A, IT Act 1961]
B264 | (2)
C264 | Chapter VI-A Deductions:
D264 | No deduction under Chapter VI-A (80C–80U) is allowed against income taxable at special rates u/s 115A. Only 80G (donations) and 80CCD(2) (employer NPS) may be claimed against other income heads. [Sec 115A(2)]
B265 | (3)
C265 | Sec 115A — Special Rate Income:
D265 | Investment income (dividends, interest, royalty, FTS) and LTCG from foreign-currency assets → taxed at 20%/10% flat. No deductions, no indexation, no basic exemption limit offset. NR has option to compute tax under normal provisions if more beneficial. [Sec 115A(3)]
B266 | (4)
C266 | Chapter XII-A (Sec 115C–115I):
D266 | Applies to NRIs (Indian citizen / PIO) with income from foreign-currency assets. Investment income @ 20%, LTCG on FC assets @ 10%, no indexation. Return filing exemption if tax fully withheld. NRI may opt OUT and compute tax under normal slab provisions if more favourable. [Sec 115I]
B267 | (5)
C267 | DTAA Override:
D267 | India has DTAAs with 90+ countries. Where DTAA rate < domestic rate, the DTAA rate applies. NR must furnish: (a) Tax Residency Certificate (TRC) from foreign country, (b) Form 10F if TRC incomplete. Without TRC, DTAA benefit denied — tax at domestic rate. [Sec 90 + Rule 21AB]
B268 | (6)
C268 | Sec 195 TDS Obligations:
D268 | Any person making payment to a Non-Resident MUST deduct TDS u/s 195 (at applicable rate) before remittance. Failure = assessee (payer) treated as 'in default' + interest u/s 201. NR receiving India-source income must verify TDS has been deducted correctly.
B269 | (7)
C269 | Sec 115G — Return Exemption:
D269 | NRI need NOT file return if: (a) income consists ONLY of investment income/LTCG under Chapter XII-A, AND (b) TDS has been deducted at applicable rates. If ANY other India income exists → mandatory to file return. [Sec 115G, IT Act 1961]
B270 | (8)
C270 | Basic Exemption Limit:
D270 | NR assessees are NOT entitled to age-based enhanced basic exemption limits (₹3L for senior, ₹5L for super senior) available under Old Regime. NR basic exemption = ₹2,50,000 only under Old Regime. Under New Regime: nil-rate slab up to ₹4L applies uniformly.
B273 | NOTES: (1) Sec 87A rebate not available on CG at special rates, Lottery, VDA — even if normal income ≤ ₹12L. (2) Basic+DA ≥ 50% CTC (New Labour Code) — higher EPF base increases Sec 80C deduction in old regime. (3) Debt MF, MLDs, Unlisted Bonds: STCG at slab rates from 1-Apr-2023 regardless of holding period. (4) VDA: 1% TDS deducted by buyer u/s 194S. No loss set-off/carry-forward allowed [Sec 115BBH]. (5) Property LTCG (pre 23-Jul-24): taxpayer may choose lower of 12.5% (no indexation) or 20% (with indexation) [Sec 112]. (6) AGE-BASED SLABS: Old Regime slabs auto-adjust from Assessee Details sheet — Senior (60-79 yrs): NIL up to ₹3L; Super Senior (80+ yrs): NIL up to ₹5L. (7) SURCHARGE: New Regime max surcharge = 25% (37% slab removed). CG surcharge capped at 15%. (8) SPECIAL INCOME: Tax on STCG [Sec 111A], LTCG Equity [Sec 112A], LTCG Property [Sec 112] auto-calculated from CG inputs in Head 4.

## Sheet: Workings  (range B2:E23, state: visible)

B2 | =+'TDS Credit - 26AS'!B2 | 0
B3 | =+'TDS Credit - 26AS'!B3 | None
B5 | Income Related Workings
B7 | Sl No
C7 | Particulars
D7 | Amount
E7 | Amount
B8 | 1
C8 | Income from Salary
B11 | 2
C11 | Income from House Property
B14 | 3
C14 | Profit and Gains from Business and Profession
B17 | 4
C17 | Capital Gains
B20 | 5
C20 | Income from other sources
B23 | Note: Make the required workings and link to Tax Computation Sheet

## Sheet: BS  (range B1:E41, state: visible)
Merged: B41:E41

B2 | =+Workings!B2 | 0
B3 | =+Workings!B3 | None
B5 | Balance Sheet as at 31-03-2026
B6 | Particulars
C6 | Note ⏎ No.
D6 | 31st March 2026
E6 | 31st March 2025
B7 | EQUITY AND LIABILITIES
B8 | (1)  Shareholders' Funds
B9 | (a)  Share Capital
B11 | (2)  Non-Current Liabilities
B12 | (a)  Long-Term Borrowings
B13 | (b)  Other Long-Term Liabilities
B15 | (3)  Current Liabilities
B16 | (a)  Short-Term Borrowings
B17 | (b)  Trade Payables
B18 | (c)  Other Current Liabilities
D20 | =SUM(D8:D18) | 0
E20 | =SUM(E8:E18) | 0
B21 | ASSETS
B22 | (1)  Non-Current Assets
B23 | (a)  Fixed Assets
B24 | (i)  Tangible Assets
B25 | (ii) Intangible Assets
B27 | (b)  Non-Current Investments
B28 | (d)  Long-Term Loans and Advances
B29 | (e)  Other Non-Current Assets
B31 | (2)  Current Assets
B32 | (a)  Current Investments
B33 | (b)  Inventories
B34 | (c)  Trade Receivables
B35 | (d)  Cash and Cash Equivalents
B36 | (e)  Short-Term Loans and Advances
B37 | (f)  Other Current Assets
D38 | =SUM(D23:D37) | 0
E38 | =SUM(E23:E37) | 0

## Sheet: PL  (range B1:E31, state: visible)

B2 | =+BS!B2 | 0
B3 | =+BS!B3 | None
B5 | Statement of Profit and Loss for the year ended 31st March, 2026
B6 | Particulars
C6 | Note ⏎ No.
D6 | 31st March 2026
E6 | 31st March 2025
B7 | I.  INCOME
B8 | (a)  Revenue from Operations
B9 | (b)  Other Income
D10 | =SUM(D8:D9) | 0
E10 | =SUM(E8:E9) | 0
B11 | II.  EXPENSES
B12 | (a)  Cost of Materials Consumed
B13 | (b)  Purchases of Stock-in-Trade
B14 | (c)  Changes in Inventories of FG, WIP and Stock-in-Trade
B15 | (d)  Employee Benefits Expense
B16 | (e)  Finance Costs
B17 | (f)  Depreciation and Amortisation Expense
B18 | (g)  Other Expenses
D19 | =SUM(D12:D18) | 0
E19 | =SUM(E12:E18) | 0
B21 | III.  Profit Before Exceptional Items and Tax (I - II)
D21 | =D10-D19 | 0
E21 | =E10-E19 | 0
B22 | IV.   Exceptional Items
D22 | 0
E22 | 0
B23 | V.    Profit Before Tax (III - IV)
D23 | =D21-D22 | 0
E23 | =E21-E22 | 0
B25 | VI.  Tax Expense
B26 | (a)  Current Tax
B27 | (c)  Tax Adjustments for Earlier Years
B28 | Total Tax Expense (VI)
D28 | =SUM(D26:D27) | 0
E28 | =SUM(E26:E27) | 0
B30 | VII.  Profit/(Loss) for the period (V - VI)
D30 | =D23-D28 | 0
E30 | =E23-E28 | 0

## Sheet: Notes  (range A1:A1, state: visible)


## Sheet: TB  (range A1:A1, state: visible)


## Sheet: Advance Tax  (range A1:K39, state: hidden)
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
E8 | ='Tax Computation'!D121 | 0
F8 | ='Tax Computation'!G121 | 0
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
E11 | =IF(E8-E9-E10<0,0,E8-E9-E10) | 0
F11 | =IF(F8-F9-F10<0,0,F8-F9-F10) | 0
H11 | Advance tax is payable only if this amount ≥ ₹10,000 (Sec 208)
B12 | AT.5
C12 |      Advance Tax Applicable? (≥ ₹10,000)
E12 | =IF(E11>=10000,"YES — Advance Tax Payable","NO — Below ₹10,000 threshold") | NO — Below ₹10,000 threshold
F12 | =IF(F11>=10000,"YES — Advance Tax Payable","NO — Below ₹10,000 threshold") | NO — Below ₹10,000 threshold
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
H19 | =ROUND(E11*F19,0) | 0
I19 | 0
K19 | =MAX(0,H19-I19) | 0
B20 | Q2
C20 | July – September 2025
E20 | 15-Sep-2025
F20 | 0.45
H20 | =ROUND(E11*F20,0) | 0
I20 | 0
K20 | =MAX(0,H20-I20) | 0
B21 | Q3
C21 | October – December 2025
E21 | 15-Dec-2025
F21 | 0.75
H21 | =ROUND(E11*F21,0) | 0
I21 | 0
K21 | =MAX(0,H21-I21) | 0
B22 | Q4
C22 | January – March 2026
E22 | 15-Mar-2026
F22 | 1
H22 | =ROUND(E11*F22,0) | 0
I22 | 0
K22 | =MAX(0,H22-I22) | 0
B23 |   TOTAL ADVANCE TAX
H23 | =E11 | 0
I23 | =SUM(I19:I22) | 0
K23 | =SUM(K19:K22) | 0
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

## Sheet: TDS Credit - 26AS  (range A1:I23, state: visible)

B2 | =+Dashboard!C5 | 0
B3 | =+'Assessee Details'!F46 | None
B5 | TDS CREDIT CLAIM AS PER FORM 26AS / AIS  |  Income Tax Act, 1961  |  FY 2025-26 (AY 2026-27)
B6 | Sec 199 r/w Rule 37BA  |  TDS credit allowed in year of deduction  |  Match with Form 26AS (TRACES) & AIS downloaded from incometax.gov.in
B8 | TDS DETAIL  (Enter line by line from Form 26AS / AIS — Part A & A1)
B9 | S.No
C9 | Deductor Name ⏎ (as in Form 26AS)
D9 | Section ⏎ Code
E9 | Nature of Income
F9 | TDS Amount ⏎ as per 26AS (₹)
G9 | TDS Amount ⏎ as per Books (₹)
H9 | Difference ⏎ (₹)
I9 | Remarks / Status
B10 | 1
C10 | Employer / Company Name
D10 | Sec 192
E10 | Salary Income — TDS by employer via Form 24Q
F10 | 0
G10 | 0
H10 | =F10-G10 | 0
I10 | =IF(H10=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B11 | 2
C11 | Bank — Savings Interest
D11 | Sec 194A
E11 | Interest on Savings Bank Account
F11 | 0
G11 | 0
H11 | =F11-G11 | 0
I11 | =IF(H11=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B12 | 3
C12 | Bank — Fixed Deposit (FD)
D12 | Sec 194A
E12 | Interest on Fixed Deposit / Recurring Deposit
F12 | 0
G12 | 0
H12 | =F12-G12 | 0
I12 | =IF(H12=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B13 | 4
C13 | Mutual Fund — Dividend
D13 | Sec 194K
E13 | Dividend paid by Mutual Fund (equity/hybrid)
F13 | 0
G13 | 0
H13 | =F13-G13 | 0
I13 | =IF(H13=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B14 | 5
C14 | Rent Payer (if applicable)
D14 | Sec 194I
E14 | Rent — deductor is individual/HUF (if >₹50K/month)
F14 | 0
G14 | 0
H14 | =F14-G14 | 0
I14 | =IF(H14=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B15 | 6
C15 | Professional Fee Payer
D15 | Sec 194J
E15 | Professional / Technical Services fees
F15 | 0
G15 | 0
H15 | =F15-G15 | 0
I15 | =IF(H15=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B16 | 7
C16 | VDA / Crypto Buyer
D16 | Sec 194S
E16 | VDA — 1% TDS deducted by buyer [Sec 115BB/115BBH, IT Act 1961]
F16 | 0
G16 | 0
H16 | =F16-G16 | 0
I16 | =IF(H16=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B17 | 8
C17 | Online Gaming Platform
D17 | Sec 194BA
E17 | Online Gaming — 30% TDS on winnings [Sec 115BB/115BBH]
F17 | 0
G17 | 0
H17 | =F17-G17 | 0
I17 | =IF(H17=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B18 | 9
C18 | Other Deductor — Specify
E18 | Enter nature of payment from your Form 26AS
F18 | 0
G18 | 0
H18 | =F18-G18 | 0
I18 | =IF(H18=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B19 | 10
C19 | Other Deductor — Specify
E19 | Enter nature of payment from your Form 26AS
F19 | 0
G19 | 0
H19 | =F19-G19 | 0
I19 | =IF(H19=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B20 | 11
C20 | Other Deductor — Specify
E20 | Enter nature of payment from your Form 26AS
F20 | 0
G20 | 0
H20 | =F20-G20 | 0
I20 | =IF(H20=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
B21 | 12
C21 | Other Deductor — Specify
E21 | Enter nature of payment from your Form 26AS
F21 | 0
G21 | 0
H21 | =F21-G21 | 0
I21 | =IF(H21=0,"✅  Matched","⚠  Mismatch — verify with deductor") | ✅  Matched
E23 |   TOTAL TDS
F23 | =SUM(F10:F21) | 0
G23 | =SUM(G10:G21) | 0
H23 | =SUM(H10:H21) | 0

## Sheet: LTCG_Equity_112A  (range B2:M38, state: visible)
Merged: E33:G33, E36:G36, E37:G37, E34:G34, E35:G35, E38:G38

B2 | =+'TDS Credit - 26AS'!B2 | 0
B3 | =+'TDS Credit - 26AS'!B3 | None
B5 | LONG-TERM CAPITAL GAINS – LISTED EQUITY SHARES & EQUITY-ORIENTED MF  |  Section 112A  |  FY 2025–26
B6 | Key Points: (1) Holding > 12 months = LTCG  |  (2) STT paid at acquisition & sale  |  (3) Exempt up to ₹1,25,000  |  (4) Tax @ 10% on gain above ₹1,25,000 (NO indexation) 
B7 | (5) Grandfathering: For assets acquired before 31-Jan-2018, CoA = higher of Actual CoA or FMV as on 31-Jan-2018 (subject to full consideration cap)
B9 | S.No
C9 | Name of Scrip / Fund
D9 | Date of Acquisition
E9 | Date of Sale
F9 | Qty
G9 | CoA per Unit (₹)
H9 | FMV 31-Jan-2018
I9 | Effective CoA ⏎ (Grandfathering)
J9 | Sale Consideration ⏎ (per unit)
K9 | Sale ⏎ Value (₹)
L9 | Total Cost ⏎ (₹)
M9 | Net LTCG / (LTCL) ⏎ (₹)
B10 | 1
I10 | =IF(OR(H10="",H10=0),G10,IF(G10>=J10,G10,IF(H10>=J10,J10,MAX(G10,H10)))) | 0
K10 | =IF(F10="","",F10*J10) | None
L10 | =IF(F10="","",F10*I10) | None
M10 | =IF(K10="","",K10-L10) | None
B11 | 2
I11 | =IF(OR(H11="",H11=0),G11,IF(G11>=J11,G11,IF(H11>=J11,J11,MAX(G11,H11)))) | 0
K11 | =IF(F11="","",F11*J11) | None
L11 | =IF(F11="","",F11*I11) | None
M11 | =IF(K11="","",K11-L11) | None
B12 | 3
I12 | =IF(OR(H12="",H12=0),G12,IF(G12>=J12,G12,IF(H12>=J12,J12,MAX(G12,H12)))) | 0
K12 | =IF(F12="","",F12*J12) | None
L12 | =IF(F12="","",F12*I12) | None
M12 | =IF(K12="","",K12-L12) | None
B13 | 4
I13 | =IF(OR(H13="",H13=0),G13,IF(G13>=J13,G13,IF(H13>=J13,J13,MAX(G13,H13)))) | 0
K13 | =IF(F13="","",F13*J13) | None
L13 | =IF(F13="","",F13*I13) | None
M13 | =IF(K13="","",K13-L13) | None
B14 | 5
I14 | =IF(OR(H14="",H14=0),G14,IF(G14>=J14,G14,IF(H14>=J14,J14,MAX(G14,H14)))) | 0
K14 | =IF(F14="","",F14*J14) | None
L14 | =IF(F14="","",F14*I14) | None
M14 | =IF(K14="","",K14-L14) | None
B15 | 6
I15 | =IF(OR(H15="",H15=0),G15,IF(G15>=J15,G15,IF(H15>=J15,J15,MAX(G15,H15)))) | 0
K15 | =IF(F15="","",F15*J15) | None
L15 | =IF(F15="","",F15*I15) | None
M15 | =IF(K15="","",K15-L15) | None
B16 | 7
I16 | =IF(OR(H16="",H16=0),G16,IF(G16>=J16,G16,IF(H16>=J16,J16,MAX(G16,H16)))) | 0
K16 | =IF(F16="","",F16*J16) | None
L16 | =IF(F16="","",F16*I16) | None
M16 | =IF(K16="","",K16-L16) | None
B17 | 8
I17 | =IF(OR(H17="",H17=0),G17,IF(G17>=J17,G17,IF(H17>=J17,J17,MAX(G17,H17)))) | 0
K17 | =IF(F17="","",F17*J17) | None
L17 | =IF(F17="","",F17*I17) | None
M17 | =IF(K17="","",K17-L17) | None
B18 | 9
I18 | =IF(OR(H18="",H18=0),G18,IF(G18>=J18,G18,IF(H18>=J18,J18,MAX(G18,H18)))) | 0
K18 | =IF(F18="","",F18*J18) | None
L18 | =IF(F18="","",F18*I18) | None
M18 | =IF(K18="","",K18-L18) | None
B19 | 10
I19 | =IF(OR(H19="",H19=0),G19,IF(G19>=J19,G19,IF(H19>=J19,J19,MAX(G19,H19)))) | 0
K19 | =IF(F19="","",F19*J19) | None
L19 | =IF(F19="","",F19*I19) | None
M19 | =IF(K19="","",K19-L19) | None
B20 | 11
I20 | =IF(OR(H20="",H20=0),G20,IF(G20>=J20,G20,IF(H20>=J20,J20,MAX(G20,H20)))) | 0
K20 | =IF(F20="","",F20*J20) | None
L20 | =IF(F20="","",F20*I20) | None
M20 | =IF(K20="","",K20-L20) | None
B21 | 12
I21 | =IF(OR(H21="",H21=0),G21,IF(G21>=J21,G21,IF(H21>=J21,J21,MAX(G21,H21)))) | 0
K21 | =IF(F21="","",F21*J21) | None
L21 | =IF(F21="","",F21*I21) | None
M21 | =IF(K21="","",K21-L21) | None
B22 | 13
I22 | =IF(OR(H22="",H22=0),G22,IF(G22>=J22,G22,IF(H22>=J22,J22,MAX(G22,H22)))) | 0
K22 | =IF(F22="","",F22*J22) | None
L22 | =IF(F22="","",F22*I22) | None
M22 | =IF(K22="","",K22-L22) | None
B23 | 14
I23 | =IF(OR(H23="",H23=0),G23,IF(G23>=J23,G23,IF(H23>=J23,J23,MAX(G23,H23)))) | 0
K23 | =IF(F23="","",F23*J23) | None
L23 | =IF(F23="","",F23*I23) | None
M23 | =IF(K23="","",K23-L23) | None
B24 | 15
I24 | =IF(OR(H24="",H24=0),G24,IF(G24>=J24,G24,IF(H24>=J24,J24,MAX(G24,H24)))) | 0
K24 | =IF(F24="","",F24*J24) | None
L24 | =IF(F24="","",F24*I24) | None
M24 | =IF(K24="","",K24-L24) | None
B25 | 16
I25 | =IF(OR(H25="",H25=0),G25,IF(G25>=J25,G25,IF(H25>=J25,J25,MAX(G25,H25)))) | 0
K25 | =IF(F25="","",F25*J25) | None
L25 | =IF(F25="","",F25*I25) | None
M25 | =IF(K25="","",K25-L25) | None
B26 | 17
I26 | =IF(OR(H26="",H26=0),G26,IF(G26>=J26,G26,IF(H26>=J26,J26,MAX(G26,H26)))) | 0
K26 | =IF(F26="","",F26*J26) | None
L26 | =IF(F26="","",F26*I26) | None
M26 | =IF(K26="","",K26-L26) | None
B27 | 18
I27 | =IF(OR(H27="",H27=0),G27,IF(G27>=J27,G27,IF(H27>=J27,J27,MAX(G27,H27)))) | 0
K27 | =IF(F27="","",F27*J27) | None
L27 | =IF(F27="","",F27*I27) | None
M27 | =IF(K27="","",K27-L27) | None
B28 | 19
I28 | =IF(OR(H28="",H28=0),G28,IF(G28>=J28,G28,IF(H28>=J28,J28,MAX(G28,H28)))) | 0
K28 | =IF(F28="","",F28*J28) | None
L28 | =IF(F28="","",F28*I28) | None
M28 | =IF(K28="","",K28-L28) | None
B29 | 20
I29 | =IF(OR(H29="",H29=0),G29,IF(G29>=J29,G29,IF(H29>=J29,J29,MAX(G29,H29)))) | 0
K29 | =IF(F29="","",F29*J29) | None
L29 | =IF(F29="","",F29*I29) | None
M29 | =IF(K29="","",K29-L29) | None
B32 | SUMMARY – SECTION 112A
B33 | Total LTCG (Gross)
E33 | =SUMIF(M10:M29,">0") | 0
B34 | Total LTCL (Gross)
E34 | =SUMIF(M10:M29,"<0") | 0
B35 | Net LTCG / (LTCL)
E35 | =SUM(M10:M29) | 0
B36 | Less: Exemption u/s 112A (₹1,25,000)
E36 | =IF(SUM(M10:M29)>0,MIN(SUM(M10:M29),125000),0) | 0
B37 | LTCG Taxable u/s 112A
E37 | =MAX(0,SUM(M10:M29)-E36) | 0
B38 | Tax @ 10% (Resident / NRI)
E38 | =E37*0.1 | 0

## Sheet: STCG_Equity_111A  (range B2:J36, state: visible)
Merged: D36:E36, D33:E33, D34:E34, D35:E35

B2 | =+LTCG_Equity_112A!B2 | 0
B3 | =+LTCG_Equity_112A!B3 | None
B5 | SHORT-TERM CAPITAL GAINS – LISTED EQUITY & EQUITY MF  |  Section 111A  |  FY 2025–26
B6 | Key Points: (1) Holding ≤ 12 months = STCG | (2) STT paid at acquisition and sale I (3) Tax @ 20% (amended Finance Act 2024, 
B7 |  effective 23-Jul-2024) I (4) No exemption limit; set-off against LTCG not permissible across sections
B9 | S.No
C9 | Name of Scrip / Fund
D9 | Date of ⏎ Acquisition
E9 | Date of ⏎ Sale
F9 | Qty
G9 | CoA per ⏎ Unit (₹)
H9 | Sale Price ⏎ per Unit (₹)
I9 | Total Sale ⏎ Consideration (₹)
J9 | Net STCG / ⏎ (STCL) (₹)
B10 | 1
I10 | =IF(F10="","",F10*H10) | None
J10 | =IF(F10="","",F10*(H10-G10)) | None
B11 | 2
I11 | =IF(F11="","",F11*H11) | None
J11 | =IF(F11="","",F11*(H11-G11)) | None
B12 | 3
I12 | =IF(F12="","",F12*H12) | None
J12 | =IF(F12="","",F12*(H12-G12)) | None
B13 | 4
I13 | =IF(F13="","",F13*H13) | None
J13 | =IF(F13="","",F13*(H13-G13)) | None
B14 | 5
I14 | =IF(F14="","",F14*H14) | None
J14 | =IF(F14="","",F14*(H14-G14)) | None
B15 | 6
I15 | =IF(F15="","",F15*H15) | None
J15 | =IF(F15="","",F15*(H15-G15)) | None
B16 | 7
I16 | =IF(F16="","",F16*H16) | None
J16 | =IF(F16="","",F16*(H16-G16)) | None
B17 | 8
I17 | =IF(F17="","",F17*H17) | None
J17 | =IF(F17="","",F17*(H17-G17)) | None
B18 | 9
I18 | =IF(F18="","",F18*H18) | None
J18 | =IF(F18="","",F18*(H18-G18)) | None
B19 | 10
I19 | =IF(F19="","",F19*H19) | None
J19 | =IF(F19="","",F19*(H19-G19)) | None
B20 | 11
I20 | =IF(F20="","",F20*H20) | None
J20 | =IF(F20="","",F20*(H20-G20)) | None
B21 | 12
I21 | =IF(F21="","",F21*H21) | None
J21 | =IF(F21="","",F21*(H21-G21)) | None
B22 | 13
I22 | =IF(F22="","",F22*H22) | None
J22 | =IF(F22="","",F22*(H22-G22)) | None
B23 | 14
I23 | =IF(F23="","",F23*H23) | None
J23 | =IF(F23="","",F23*(H23-G23)) | None
B24 | 15
I24 | =IF(F24="","",F24*H24) | None
J24 | =IF(F24="","",F24*(H24-G24)) | None
B25 | 16
I25 | =IF(F25="","",F25*H25) | None
J25 | =IF(F25="","",F25*(H25-G25)) | None
B26 | 17
I26 | =IF(F26="","",F26*H26) | None
J26 | =IF(F26="","",F26*(H26-G26)) | None
B27 | 18
I27 | =IF(F27="","",F27*H27) | None
J27 | =IF(F27="","",F27*(H27-G27)) | None
B28 | 19
I28 | =IF(F28="","",F28*H28) | None
J28 | =IF(F28="","",F28*(H28-G28)) | None
B29 | 20
I29 | =IF(F29="","",F29*H29) | None
J29 | =IF(F29="","",F29*(H29-G29)) | None
B32 | SUMMARY – SECTION 111A
B33 | Total STCG (Gross)
D33 | =SUMIF(J10:J29,">0") | 0
B34 | Total STCL (Gross)
D34 | =SUMIF(J10:J29,"<0") | 0
B35 | Net STCG / (STCL)
D35 | =SUM(J10:J29) | 0
B36 | Tax @ 20% u/s 111A
D36 | =MAX(0,SUM(J10:J29))*0.2 | 0

## Sheet: LTCG_STCG_Property  (range B2:N25, state: visible)

B2 | =+STCG_Equity_111A!B2 | 0
B3 | =+STCG_Equity_111A!B3 | None
B4 | CAPITAL GAINS – IMMOVABLE PROPERTY (Land & Building)  |  Sec 112 (LTCG) / Slab (STCG)  |  FY 2025–26
B5 | Finance Act 2024 Amendments (w.e.f. 23-Jul-2024):  (1) Holding > 24 months = LTCG | (2) Indexation removed; Tax @ 12.5% w/o indexation
B6 | (3) OPTION for property acquired BEFORE 23-Jul-2024: Lower of (a) 12.5% w/o indexation OR (b) 20% with indexation  |  (4) CII for FY 2025-26 = 376
B8 | S.No
C8 | Property Description
D8 | Nature ⏎ (Land/Bldg/Both)
E8 | Date of ⏎ Acquisition
F8 | Date of ⏎ Sale
G8 | Stamp Duty ⏎ Value (₹)
H8 | Actual Sale ⏎ Consideration (₹)
I8 | Full Value of ⏎ Consideration (₹) ⏎ [Higher of Col G/H]
J8 | Cost of ⏎ Acquisition (₹)
K8 | Cost of ⏎ Improvement (₹)
L8 | Indexed CoA ⏎ (CII Benefit) ⏎ [Sec 48]
M8 | LTCG w/o Indexation ⏎ @ 12.5% ⏎ [Finance Act 2024]
N8 | LTCG with Indexation ⏎ @ 20% ⏎ [Pre 23-Jul-24 Option]
B9 | CII REFERENCE → Base Year FY 2001-02 = 100  |  FY 2024-25 CII = 363  |  FY 2025-26 CII = 376 I Enter Acquisition Year CII in col below
J10 | CII (Acq Year):
K10 | CII (Improv Year):
L10 | CII 2025-26 (Sale):
M10 | 376
B11 | 1
G11 | 0
H11 | 0
I11 | 0
J11 | 0
K11 | 0
L11 | =IF(J11="","",IFERROR((J11*$M$10/100)+(IF(K11="",0,K11*$M$10/100)),0)) | 0
M11 | =IF(I11="","",I11-(J11+IF(K11="",0,K11))) | 0
N11 | =IF(I11="","",I11-L11) | 0
B12 | 2
I12 | =IF(G12="","",MAX(G12,H12)) | None
L12 | =IF(J12="","",IFERROR((J12*$M$10/100)+(IF(K12="",0,K12*$M$10/100)),0)) | None
M12 | =IF(I12="","",I12-(J12+IF(K12="",0,K12))) | None
N12 | =IF(I12="","",I12-L12) | None
B13 | 3
I13 | =IF(G13="","",MAX(G13,H13)) | None
L13 | =IF(J13="","",IFERROR((J13*$M$10/100)+(IF(K13="",0,K13*$M$10/100)),0)) | None
M13 | =IF(I13="","",I13-(J13+IF(K13="",0,K13))) | None
N13 | =IF(I13="","",I13-L13) | None
B14 | 4
I14 | =IF(G14="","",MAX(G14,H14)) | None
L14 | =IF(J14="","",IFERROR((J14*$M$10/100)+(IF(K14="",0,K14*$M$10/100)),0)) | None
M14 | =IF(I14="","",I14-(J14+IF(K14="",0,K14))) | None
N14 | =IF(I14="","",I14-L14) | None
B15 | 5
I15 | =IF(G15="","",MAX(G15,H15)) | None
L15 | =IF(J15="","",IFERROR((J15*$M$10/100)+(IF(K15="",0,K15*$M$10/100)),0)) | None
M15 | =IF(I15="","",I15-(J15+IF(K15="",0,K15))) | None
N15 | =IF(I15="","",I15-L15) | None
B17 | SUMMARY – IMMOVABLE PROPERTY
B18 | Gross LTCG w/o Indexation (@ 12.5%)
G18 | =SUMIF(M11:M15,">0") | 0
B19 | Gross LTCG with Indexation (@ 20%)
G19 | =SUMIF(N11:N15,">0") | 0
B20 | Net LTCG w/o Indexation
G20 | =SUM(M11:M15) | 0
B21 | Net LTCG with Indexation
G21 | =SUM(N11:N15) | 0
B22 | Applicable LTCG (Lower of Option A/B for pre-23Jul24 assets)
G22 | =MIN(G20,G21) | 0
B23 | Tax Liability @ 12.5% (Option A – w/o Indexation)
G23 | =MAX(0,G20)*0.125 | 0
B24 | Tax Liability @ 20% (Option B – with Indexation)
G24 | =MAX(0,G21)*0.2 | 0
B25 | RECOMMENDED Tax (Lower Option)
G25 | =MIN(G23,G24) | 0

## Sheet: Debt_Bonds_Other  (range B2:L41, state: visible)
Merged: E41:G41, E36:G36, E37:G37, B7:L7, E39:G39, E40:G40, E34:G34, E35:G35, E38:G38

B2 | =+LTCG_STCG_Property!B2 | 0
B3 | =+LTCG_STCG_Property!B3 | None
B5 | CAPITAL GAINS – DEBT MF / BONDS / PHYSICAL GOLD / OTHER ASSETS  |  FY 2025–26
B6 | Notes: (1) Debt MF (acquired after 01-Apr-2023): Gains taxed at slab rates regardless of holding | (2) Listed Bonds: LTCG (>12 months) @ 10% w/o indexation
B7 | (3) Physical Gold/Jewellery/Silver: LTCG (>24 months) @ 12.5% w/o indexation (Finance Act 2024)  |  (4) Gold ETF: treated as Equity MF for periods; LTCG > 12 months @ 12.5%
B8 | Asset Types: Debt MF | Listed Bond | NCD | Unlisted Share | Physical Gold | Gold ETF | REITs/InvITs | Foreign Equity | Business Asset (Sec50)
B10 | S.No
C10 | Asset Description
D10 | Asset Type ⏎ (Select)
E10 | Date of ⏎ Acquisition
F10 | Date of ⏎ Sale
G10 | Units / ⏎ Quantity
H10 | Cost of ⏎ Acquisition (₹)
I10 | Sale ⏎ Consideration (₹)
J10 | Transfer ⏎ Expenses (₹)
K10 | Net Capital ⏎ Gain / (Loss) (₹)
L10 | Nature ⏎ (LTCG/STCG)
B11 | 1
K11 | =IF(I11="","",I11-H11-IF(J11="",0,J11)) | None
L11 | =IF(OR(E11="",F11=""),"",IF(AND(D11="Debt MF",E11>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D11="Listed Bond",D11="NCD"),IF((F11-E11)>365,"LTCG","STCG"),IF((F11-E11)>730,"LTCG","STCG")))) | None
B12 | 2
K12 | =IF(I12="","",I12-H12-IF(J12="",0,J12)) | None
L12 | =IF(OR(E12="",F12=""),"",IF(AND(D12="Debt MF",E12>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D12="Listed Bond",D12="NCD"),IF((F12-E12)>365,"LTCG","STCG"),IF((F12-E12)>730,"LTCG","STCG")))) | None
B13 | 3
K13 | =IF(I13="","",I13-H13-IF(J13="",0,J13)) | None
L13 | =IF(OR(E13="",F13=""),"",IF(AND(D13="Debt MF",E13>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D13="Listed Bond",D13="NCD"),IF((F13-E13)>365,"LTCG","STCG"),IF((F13-E13)>730,"LTCG","STCG")))) | None
B14 | 4
K14 | =IF(I14="","",I14-H14-IF(J14="",0,J14)) | None
L14 | =IF(OR(E14="",F14=""),"",IF(AND(D14="Debt MF",E14>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D14="Listed Bond",D14="NCD"),IF((F14-E14)>365,"LTCG","STCG"),IF((F14-E14)>730,"LTCG","STCG")))) | None
B15 | 5
K15 | =IF(I15="","",I15-H15-IF(J15="",0,J15)) | None
L15 | =IF(OR(E15="",F15=""),"",IF(AND(D15="Debt MF",E15>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D15="Listed Bond",D15="NCD"),IF((F15-E15)>365,"LTCG","STCG"),IF((F15-E15)>730,"LTCG","STCG")))) | None
B16 | 6
K16 | =IF(I16="","",I16-H16-IF(J16="",0,J16)) | None
L16 | =IF(OR(E16="",F16=""),"",IF(AND(D16="Debt MF",E16>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D16="Listed Bond",D16="NCD"),IF((F16-E16)>365,"LTCG","STCG"),IF((F16-E16)>730,"LTCG","STCG")))) | None
B17 | 7
K17 | =IF(I17="","",I17-H17-IF(J17="",0,J17)) | None
L17 | =IF(OR(E17="",F17=""),"",IF(AND(D17="Debt MF",E17>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D17="Listed Bond",D17="NCD"),IF((F17-E17)>365,"LTCG","STCG"),IF((F17-E17)>730,"LTCG","STCG")))) | None
B18 | 8
K18 | =IF(I18="","",I18-H18-IF(J18="",0,J18)) | None
L18 | =IF(OR(E18="",F18=""),"",IF(AND(D18="Debt MF",E18>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D18="Listed Bond",D18="NCD"),IF((F18-E18)>365,"LTCG","STCG"),IF((F18-E18)>730,"LTCG","STCG")))) | None
B19 | 9
K19 | =IF(I19="","",I19-H19-IF(J19="",0,J19)) | None
L19 | =IF(OR(E19="",F19=""),"",IF(AND(D19="Debt MF",E19>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D19="Listed Bond",D19="NCD"),IF((F19-E19)>365,"LTCG","STCG"),IF((F19-E19)>730,"LTCG","STCG")))) | None
B20 | 10
K20 | =IF(I20="","",I20-H20-IF(J20="",0,J20)) | None
L20 | =IF(OR(E20="",F20=""),"",IF(AND(D20="Debt MF",E20>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D20="Listed Bond",D20="NCD"),IF((F20-E20)>365,"LTCG","STCG"),IF((F20-E20)>730,"LTCG","STCG")))) | None
B21 | 11
K21 | =IF(I21="","",I21-H21-IF(J21="",0,J21)) | None
L21 | =IF(OR(E21="",F21=""),"",IF(AND(D21="Debt MF",E21>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D21="Listed Bond",D21="NCD"),IF((F21-E21)>365,"LTCG","STCG"),IF((F21-E21)>730,"LTCG","STCG")))) | None
B22 | 12
K22 | =IF(I22="","",I22-H22-IF(J22="",0,J22)) | None
L22 | =IF(OR(E22="",F22=""),"",IF(AND(D22="Debt MF",E22>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D22="Listed Bond",D22="NCD"),IF((F22-E22)>365,"LTCG","STCG"),IF((F22-E22)>730,"LTCG","STCG")))) | None
B23 | 13
K23 | =IF(I23="","",I23-H23-IF(J23="",0,J23)) | None
L23 | =IF(OR(E23="",F23=""),"",IF(AND(D23="Debt MF",E23>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D23="Listed Bond",D23="NCD"),IF((F23-E23)>365,"LTCG","STCG"),IF((F23-E23)>730,"LTCG","STCG")))) | None
B24 | 14
K24 | =IF(I24="","",I24-H24-IF(J24="",0,J24)) | None
L24 | =IF(OR(E24="",F24=""),"",IF(AND(D24="Debt MF",E24>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D24="Listed Bond",D24="NCD"),IF((F24-E24)>365,"LTCG","STCG"),IF((F24-E24)>730,"LTCG","STCG")))) | None
B25 | 15
K25 | =IF(I25="","",I25-H25-IF(J25="",0,J25)) | None
L25 | =IF(OR(E25="",F25=""),"",IF(AND(D25="Debt MF",E25>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D25="Listed Bond",D25="NCD"),IF((F25-E25)>365,"LTCG","STCG"),IF((F25-E25)>730,"LTCG","STCG")))) | None
B26 | 16
K26 | =IF(I26="","",I26-H26-IF(J26="",0,J26)) | None
L26 | =IF(OR(E26="",F26=""),"",IF(AND(D26="Debt MF",E26>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D26="Listed Bond",D26="NCD"),IF((F26-E26)>365,"LTCG","STCG"),IF((F26-E26)>730,"LTCG","STCG")))) | None
B27 | 17
K27 | =IF(I27="","",I27-H27-IF(J27="",0,J27)) | None
L27 | =IF(OR(E27="",F27=""),"",IF(AND(D27="Debt MF",E27>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D27="Listed Bond",D27="NCD"),IF((F27-E27)>365,"LTCG","STCG"),IF((F27-E27)>730,"LTCG","STCG")))) | None
B28 | 18
K28 | =IF(I28="","",I28-H28-IF(J28="",0,J28)) | None
L28 | =IF(OR(E28="",F28=""),"",IF(AND(D28="Debt MF",E28>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D28="Listed Bond",D28="NCD"),IF((F28-E28)>365,"LTCG","STCG"),IF((F28-E28)>730,"LTCG","STCG")))) | None
B29 | 19
K29 | =IF(I29="","",I29-H29-IF(J29="",0,J29)) | None
L29 | =IF(OR(E29="",F29=""),"",IF(AND(D29="Debt MF",E29>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D29="Listed Bond",D29="NCD"),IF((F29-E29)>365,"LTCG","STCG"),IF((F29-E29)>730,"LTCG","STCG")))) | None
B30 | 20
K30 | =IF(I30="","",I30-H30-IF(J30="",0,J30)) | None
L30 | =IF(OR(E30="",F30=""),"",IF(AND(D30="Debt MF",E30>DATE(2023,4,1)),"STCG (Slab)",IF(OR(D30="Listed Bond",D30="NCD"),IF((F30-E30)>365,"LTCG","STCG"),IF((F30-E30)>730,"LTCG","STCG")))) | None
B33 | SUMMARY – OTHER ASSETS
B34 | LTCG – Physical Gold / Silver / Jewellery (@ 12.5%)
E34 | =SUMIFS(K11:K30,L11:L30,"LTCG",D11:D30,"Physical Gold") | 0
B35 | LTCG – Listed Bonds / NCD (@ 10%)
E35 | =SUMIFS(K11:K30,L11:L30,"LTCG",D11:D30,"Listed Bond") | 0
B36 | LTCG – Gold ETF (@ 12.5%)
E36 | =SUMIFS(K11:K30,L11:L30,"LTCG",D11:D30,"Gold ETF") | 0
B37 | LTCG – Other (@ 12.5%)
E37 | =SUMIFS(K11:K30,L11:L30,"LTCG")-E34-E35-E36 | 0
B38 | STCG – Debt MF (Slab Rate)
E38 | =SUMIFS(K11:K30,L11:L30,"STCG (Slab)") | 0
B39 | STCG – Other (Slab Rate)
E39 | =SUMIFS(K11:K30,L11:L30,"STCG") | 0
B40 | Total LTCG
E40 | =E34+E35+E36+E37 | 0
B41 | Total STCG (Slab Taxable)
E41 | =E38+E39 | 0

## Sheet: Foreign Tax Credit  (range B2:L102, state: visible)
Merged: F78:J78, F11:J11, D90:E90, F10:J10, D81:E81, D84:E84, D80:E80, F84:J84, F91:H91, B16:J17, F83:J83, F90:H90, F59:J59, B41:J42, F55:J55, F12:J12, F80:J80, F79:J79, F92:H92, F8:J8, D91:E91, I87:J87, D87:E87, D78:E78, F81:J81, F88:H88, F13:J13, F87:H87, F58:J58, F56:J56, D83:E83, F9:J9, D92:E92, D82:E82, D88:E88, F82:J82, F89:H89, F60:J60, D89:E89, F57:J57, B77:J77, D79:E79

B2 | =+Debt_Bonds_Other!B2 | 0
B3 | =+Debt_Bonds_Other!B3 | None
B4 | FOREIGN TAX CREDIT (FTC) COMPUTATION  |  Income Tax Act, 1961  |  FY 2025-26 (AY 2026-27)
B5 | Sec 90 [DTAA Relief]  |  Sec 91 [Unilateral Relief]  |  Rule 128, IT Rules, 1962  |  Form 67 — Mandatory Filing
B7 | SECTION A — ELIGIBILITY CHECK  [Section 238 & 240, IT Act 1961]
B8 | Ref
C8 | Particulars
D8 | Status
E8 | Eligibility
F8 | Remarks
B9 | A.1
C9 | Residential Status (from Assessee Details)
D9 | See Assessee Details Sheet
F9 | Resident (ROR/RNOR) eligible for FTC. NR eligible only on India-source income doubly taxed abroad.
B10 | A.2
C10 | Eligible for FTC?
D10 | ROR / RNOR / NR
F10 | ROR: All foreign income eligible. RNOR: FTC on India-controlled foreign business income. NR: FTC on India-source income.
B11 | A.3
C11 | Did you pay tax in a foreign country on income also taxed in India?
D11 | Yes / No
F11 | If YES → complete Sections B & C. If NO → FTC claim does not arise.
B12 | A.4
C12 | Is there a DTAA between India and the foreign country?
D12 | Yes / No
F12 | Check India's DTAA list at https://incometax.gov.in. Sec 90 applies if YES; Sec 91 if NO.
B13 | A.5
C13 | Was Form 67 filed before due date of ITR?
D13 | Yes / No
F13 | MANDATORY — FTC disallowed if Form 67 not filed on time [Rule 128(9), IT Rules, 1962]
B15 | SECTION B — FOREIGN INCOME & TAX DETAILS (Enter country-wise)  [Rule 128, IT Rules, 1962 | Form 67]
B16 | ⚠  Enter all foreign income separately per country. Use RBI TT Buying Rate for INR conversion. Disputed foreign taxes must NOT be claimed unless paid under protest and dispute proceedings pending.
B18 | S.No
C18 | Country Name
D18 | DTAA Exists? ⏎ (Sec 90/240)
E18 | Nature of Income ⏎ (Salary/Div/Int/CG etc.)
F18 | Gross Foreign ⏎ Income (₹)
G18 | Foreign Tax Paid ⏎ (₹ Equivalent)
H18 | RBI TT Rate ⏎ Used (₹/FC)
I18 | Treaty Article / ⏎ Applicable Rate (%)
J18 | Source Document ⏎ / TRC Details
B19 | 1
F19 | 0
G19 | 0
H19 | 0
B20 | 2
F20 | 0
G20 | 0
H20 | 0
B21 | 3
F21 | 0
G21 | 0
H21 | 0
B22 | 4
F22 | 0
G22 | 0
H22 | 0
B23 | 5
F23 | 0
G23 | 0
H23 | 0
B24 | 6
F24 | 0
G24 | 0
H24 | 0
B25 | 7
F25 | 0
G25 | 0
H25 | 0
B26 | 8
F26 | 0
G26 | 0
H26 | 0
C27 | TOTAL FOREIGN INCOME & TAX
F27 | =SUM(F19:F26) | 0
G27 | =SUM(G19:G26) | 0
J32 | Continued..
B40 | SECTION C — FTC COMPUTATION  [Section 238 / 240, IT Act 1961 | Rule 128(6), IT Rules, 1962]
B41 | ℹ  FTC = LOWER OF (a) Foreign Tax Paid on that income, OR (b) Indian Tax payable on that income. For DTAA countries, also capped at lower of treaty rate & Indian rate. FTC cannot exceed Indian tax on total income.
B43 | S.No
C43 | Country & Nature of Income
D43 | DTAA / ⏎ Sec Applicable
E43 | Foreign Tax ⏎ Paid (₹) [B]
F43 | Indian Tax Rate ⏎ on Foreign Income
G43 | Indian Tax on ⏎ Foreign Income (₹) [A]
H43 | FTC Allowable ⏎ MIN(A,B) (₹)
I43 | Excess Foreign ⏎ Tax (B−A) (₹)
J43 | Relief Under ⏎ Section
B44 | 1
D44 | Sec 90
E44 | 0
F44 | 0
G44 | 0
H44 | =MIN(E44,G44) | 0
I44 | =MAX(0,E44-G44) | 0
J44 | Sec 90 / 240
B45 | 2
D45 | Sec 90
E45 | 0
F45 | 0
G45 | 0
H45 | =MIN(E45,G45) | 0
I45 | =MAX(0,E45-G45) | 0
J45 | Sec 90 / 240
B46 | 3
D46 | Sec 90
E46 | 0
F46 | 0
G46 | 0
H46 | =MIN(E46,G46) | 0
I46 | =MAX(0,E46-G46) | 0
J46 | Sec 90 / 240
B47 | 4
D47 | Sec 90
E47 | 0
F47 | 0
G47 | 0
H47 | =MIN(E47,G47) | 0
I47 | =MAX(0,E47-G47) | 0
J47 | Sec 90 / 240
B48 | 5
D48 | Sec 90
E48 | 0
F48 | 0
G48 | 0
H48 | =MIN(E48,G48) | 0
I48 | =MAX(0,E48-G48) | 0
J48 | Sec 90 / 240
B49 | 6
D49 | Sec 90
E49 | 0
F49 | 0
G49 | 0
H49 | =MIN(E49,G49) | 0
I49 | =MAX(0,E49-G49) | 0
J49 | Sec 90 / 240
B50 | 7
D50 | Sec 90
E50 | 0
F50 | 0
G50 | 0
H50 | =MIN(E50,G50) | 0
I50 | =MAX(0,E50-G50) | 0
J50 | Sec 90 / 240
B51 | 8
D51 | Sec 90
E51 | 0
F51 | 0
G51 | 0
H51 | =MIN(E51,G51) | 0
I51 | =MAX(0,E51-G51) | 0
J51 | Sec 90 / 240
C52 | TOTAL FTC ALLOWABLE
E52 | =SUM(E44:E51) | 0
G52 | =SUM(G44:G51) | 0
H52 | =SUM(H44:H51) | 0
I52 | =SUM(I44:I51) | 0
L52 | Enter Sec 90 for DTAA | Sec 91 for non-DTAA
B54 | SECTION D — NET TAX POSITION AFTER FTC  [Section 238 / 240, IT Act 1961]
B55 | D.1
C55 | Total Gross Tax Liability (from Tax Computation sheet)
E55 | ='Tax Computation'!D131 | 0
F55 | Gross tax before TDS credits — from Tax Computation sheet (New Regime)
B56 | D.2
C56 | Total FTC Allowable (from Section C above)
E56 | =H52 | 0
F56 | FTC = MIN(foreign tax paid, Indian tax on foreign income) per Rule 128
B57 | D.3
C57 | FTC Cannot Exceed Indian Tax on Foreign Income
E57 | =MIN(H52,G52) | 0
F57 | Auto-checked: FTC capped at Indian tax on foreign income component only
B58 | D.4
C58 | Net Indian Tax After FTC
E58 | =MAX(0,'Tax Computation'!D131-H52) | 0
F58 | Net tax payable after claiming FTC. Cannot be negative.
B59 | D.5
C59 | Excess Foreign Tax Not Allowed as Credit
E59 | =I52 | 0
F59 | Excess foreign tax (B−A) cannot be refunded or carried forward under Indian law
B60 | D.6
C60 | Unilateral Relief (Sec 91) — Non-DTAA Countries Only
E60 | 0
F60 | Enter amount separately if claiming Sec 91 relief — 50% of doubly taxed amount (if reciprocal arrangement exists)
J67 | Continued..
B75 | SECTION E — FORM 67 COMPLIANCE CHECKLIST  [Rule 128, IT Rules, 1962 — MANDATORY for FTC]
B77 | ⚠  CRITICAL: Form 67 must be filed on or before the due date for filing ITR (usually 31 July). ⏎  FTC will be DISALLOWED if Form 67 is not filed in time — even if tax was genuinely paid abroad. [Rule 128(9), IT Rules, 1962 | CBDT Circular No. 9/2021 still applicable]
B78 | E.1
C78 | Form 67 filed on e-filing portal (incometax.gov.in)?
D78 | Yes / No
F78 | File at: www.incometax.gov.in → e-File → Income Tax Forms → Form 67. File BEFORE ITR.
B79 | E.2
C79 | Date of filing Form 67
D79 | DD-MMM-YYYY
F79 | Must be ≤ ITR due date (31 Jul 2026 for non-audit; 31 Oct 2026 for audit cases)
B80 | E.3
C80 | Tax Residency Certificate (TRC) obtained from foreign country?
D80 | Yes / No
F80 | TRC mandatory for DTAA benefit claims [Sec 90 + Rule 21AB, IT Rules, 1962]
B81 | E.4
C81 | Self-declaration in Form 10F filed (if TRC incomplete)?
D81 | Yes / No
F81 | Form 10F required if TRC does not contain all mandatory information per Rule 21AB
B82 | E.5
C82 | Documentary evidence of foreign tax payment retained?
D82 | Yes / No
F82 | Keep: Foreign tax return, tax payment receipts, bank statements, TDS certificates from foreign country
B83 | E.6
C83 | Foreign bank account reported in Schedule FA of ITR?
D83 | Yes / No
F83 | Mandatory for ROR. See Foreign Assets sheet. Non-disclosure = ₹10L penalty under Black Money Act.
B84 | E.7
C84 | Currency conversion evidence at RBI TT rates retained?
D84 | Yes / No
F84 | Maintain RBI TT buying rate for each quarter — used for INR conversion of foreign income & tax
B86 | SECTION F — PENALTY & CONSEQUENCES FOR FTC NON-COMPLIANCE  [IT Act 1961]
B87 | Ref
C87 | Default / Violation
D87 | Consequence
F87 | Remarks
I87 | Provision
B88 | F.1
C88 | Non-filing / Late Filing of Form 67
D88 | FTC DISALLOWED in full
F88 | FTC claim rejected even if tax genuinely paid abroad. File Form 67 BEFORE ITR.
I88 | Rule 128(9), IT Rules, 1962
B89 | F.2
C89 | Underreporting of Income (due to excess FTC claimed)
D89 | Penalty = 50% of tax on under-reported income
F89 | If FTC overstated, ITO will add back income + levy penalty
I89 | Sec 270A, IT Act 1961
B90 | F.3
C90 | Misreporting / Fraudulent FTC Claim
D90 | Penalty = 200% of tax evaded
F90 | Applies if foreign tax documents are fabricated or foreign income concealed
I90 | Sec 270A, IT Act 1961
B91 | F.4
C91 | No TRC / Form 10F for DTAA Claim
D91 | DTAA benefit denied
F91 | DTAA rate cannot be applied. Tax at Indian domestic rate instead.
I91 | Sec 90 + Rule 21AB
B92 | F.5
C92 | Foreign tax disputed & not yet paid — claimed as FTC
D92 | FTC disallowed
F92 | Only PAID taxes qualify. Disputed taxes excluded unless paid under protest.
I92 | Rule 128(8), IT Rules, 1962
B94 | KEY NOTES:  ⏎ 
B95 | (1) FTC is available to RESIDENTS (ROR & RNOR) on foreign taxes paid on income also taxable in India. 
B96 | (2) DTAA countries [Sec 90]: FTC = MIN(foreign tax, Indian tax, treaty rate). Consult specific DTAA article for rates.
B97 | (3) Non-DTAA countries [Sec 91]: FTC = MIN(foreign tax paid, 50% of doubly taxed income in India).
B98 | (4) SOURCE-WISE limit: FTC per country, per source of income — NOT pooled across countries/income types.
B99 | (5) Foreign tax includes TDS/WHT deducted by foreign payer — attach foreign TDS certificate.
B100 | (6) RBI TT Buying Rate: Use rate on last day of each quarter in which income is received.
B101 | (7) Advance tax & self-assessment tax: Net tax after FTC must be paid as advance tax to avoid interest u/s 234B/234C.
B102 | (8) MAT Liability: FTC is first set off against normal tax, then against MAT (if applicable) [Sec 90A, IT Act 1961].

## Sheet: Foreign Assets & Income  (range B2:K127, state: visible)
Merged: C101:D101, H96:K96, B127:K127, C104:D104, C98:D98, G117:K117, H101:K101, C97:D97, H104:K104, B24:K24, E99:G99, E104:G104, H97:K97, C100:D100, C103:D103, C99:D99, E101:G101, E100:G100, H103:K103, H102:K102, E97:G97, E102:G102, E96:G96, H98:K98, E98:G98, H100:K100, C102:D102, B7:H8, H99:K99, E103:G103

B2 | =+'Foreign Tax Credit'!B2 | 0
B3 | =+'Foreign Tax Credit'!B3 | None
B4 | FOREIGN ASSET & INCOME DISCLOSURE  |  IT Act 1961  |  Black Money Act, 2015  |  FY 2025-26 (AY 2026-27)
B5 | Schedule FSI — Foreign Source Income  |  Schedule FA — Foreign Assets  |  Black Money (Undisclosed Foreign Income & Assets) Act, 2015
B7 | ⚠  MANDATORY for ROR Assessees — Schedule FA must be filled even if no income earned from foreign assets. Penalty ₹10 Lakh for non-disclosure. Prosecution up to 10 years for wilful evasion [Black Money Act, 2015]
B10 | SCHEDULE FSI — FOREIGN SOURCE INCOME DETAILS  [ITR Schedule FSI | Sec 90/240, IT Act 1961]
B11 |   ℹ  Report ALL income from foreign sources here — whether remitted to India or retained abroad. ROR must report worldwide income. 
B12 | This feeds into the FTC claim in the "Foreign Tax Credit" sheet.
B13 | S.No
C13 | Country Name & Code
D13 | Head of Income ⏎ (Salary/HP/PGBP/CG/OS)
E13 | DTAA Article ⏎ (if applicable)
F13 | Gross Income ⏎ from that Country (₹)
G13 | Taxes Paid / ⏎ Deducted Abroad (₹)
H13 | FTC Claimed ⏎ in India (₹)
I13 | Taxable in ⏎ India? (Y/N)
J13 | Applicable ⏎ Tax Rate
K13 | Remarks / Source
B14 | 1
F14 | 0
G14 | 0
H14 | 0
I14 | Yes
B15 | 2
F15 | 0
G15 | 0
H15 | 0
I15 | Yes
B16 | 3
F16 | 0
G16 | 0
H16 | 0
I16 | Yes
B17 | 4
F17 | 0
G17 | 0
H17 | 0
I17 | Yes
B18 | 5
F18 | 0
G18 | 0
H18 | 0
I18 | Yes
B19 | 6
F19 | 0
G19 | 0
H19 | 0
I19 | Yes
C20 | TOTALS
F20 | =SUM(F14:F19) | 0
G20 | =SUM(G14:G19) | 0
H20 | =SUM(H14:H19) | 0
B22 | SCHEDULE FA — FOREIGN ASSET DISCLOSURE  [ITR Schedule FA | Black Money Act, 2015 | Sec 285, IT Act 1961]
B24 | ⚠  MANDATORY for ALL Resident Ordinarily Resident (ROR) Assessees — regardless of whether income earned. Report peak balance/investment value and total gross income from each asset during FY 2025-26 (1 Apr 2025 – 31 Mar 2026).
B26 | FA-1 — FOREIGN DEPOSITORY ACCOUNTS  [Savings, Chequing, Fixed Deposit, etc.]
B27 | Category
C27 | Country & Institution Name
D27 | Account No. / ⏎ Asset Identifier
E27 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F27 | Peak Value during ⏎ FY 2025-26 (₹)
G27 | Closing Value ⏎ 31 Mar 2026 (₹)
H27 | Gross Income ⏎ from Asset (₹)
I27 | Income ⏎ Head
J27 | Taxes Paid ⏎ Abroad (₹)
K27 | FTC Claimed ⏎ (₹)
B28 | FA-1.1
F28 | 0
G28 | 0
H28 | 0
J28 | 0
K28 | 0
B29 | FA-1.2
F29 | 0
G29 | 0
H29 | 0
J29 | 0
K29 | 0
B30 | FA-1.3
B39 | FA-2 — FOREIGN CUSTODIAL ACCOUNTS  [Brokerage, Demat, Securities accounts held with foreign custodian]
B40 | Category
C40 | Country & Institution Name
D40 | Account No. / ⏎ Asset Identifier
E40 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F40 | Peak Value during ⏎ FY 2025-26 (₹)
G40 | Closing Value ⏎ 31 Mar 2026 (₹)
H40 | Gross Income ⏎ from Asset (₹)
I40 | Income ⏎ Head
J40 | Taxes Paid ⏎ Abroad (₹)
K40 | FTC Claimed ⏎ (₹)
B41 | FA-2.1
F41 | 0
G41 | 0
H41 | 0
J41 | 0
K41 | 0
B42 | FA-2.2
F42 | 0
G42 | 0
H42 | 0
J42 | 0
K42 | 0
B43 | FA-2.3
B45 | FA-3 — FOREIGN EQUITY & DEBT INTEREST  [Shares, Bonds, Debentures, MF units in foreign entities]
B46 | Category
C46 | Country & Institution Name
D46 | Account No. / ⏎ Asset Identifier
E46 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F46 | Peak Value during ⏎ FY 2025-26 (₹)
G46 | Closing Value ⏎ 31 Mar 2026 (₹)
H46 | Gross Income ⏎ from Asset (₹)
I46 | Income ⏎ Head
J46 | Taxes Paid ⏎ Abroad (₹)
K46 | FTC Claimed ⏎ (₹)
B47 | FA-3.1
F47 | 0
G47 | 0
H47 | 0
J47 | 0
K47 | 0
B48 | FA-3.2
F48 | 0
G48 | 0
H48 | 0
J48 | 0
K48 | 0
B49 | FA-3.3
B51 | FA-4 — FOREIGN CASH VALUE INSURANCE / ANNUITY CONTRACTS
B52 | Category
C52 | Country & Institution Name
D52 | Account No. / ⏎ Asset Identifier
E52 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F52 | Peak Value during ⏎ FY 2025-26 (₹)
G52 | Closing Value ⏎ 31 Mar 2026 (₹)
H52 | Gross Income ⏎ from Asset (₹)
I52 | Income ⏎ Head
J52 | Taxes Paid ⏎ Abroad (₹)
K52 | FTC Claimed ⏎ (₹)
B53 | FA-4.1
F53 | 0
G53 | 0
H53 | 0
J53 | 0
K53 | 0
B54 | FA-4.2
F54 | 0
G54 | 0
H54 | 0
J54 | 0
K54 | 0
B55 | FA-4.3
B57 | FA-5 — FINANCIAL INTEREST IN FOREIGN ENTITY  [Proprietorship, Partnership, LLC, Trust beneficial interest]
B58 | Category
C58 | Country & Institution Name
D58 | Account No. / ⏎ Asset Identifier
E58 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F58 | Peak Value during ⏎ FY 2025-26 (₹)
G58 | Closing Value ⏎ 31 Mar 2026 (₹)
H58 | Gross Income ⏎ from Asset (₹)
I58 | Income ⏎ Head
J58 | Taxes Paid ⏎ Abroad (₹)
K58 | FTC Claimed ⏎ (₹)
B59 | FA-5.1
F59 | 0
G59 | 0
H59 | 0
J59 | 0
K59 | 0
B60 | FA-5.2
F60 | 0
G60 | 0
H60 | 0
J60 | 0
K60 | 0
B61 | FA-5.3
F61 | 0
G61 | 0
H61 | 0
J61 | 0
K61 | 0
B63 | FA-6 — IMMOVABLE PROPERTY OUTSIDE INDIA  [Land, Building, Apartment, Commercial property]
B64 | Category
C64 | Country & Institution Name
D64 | Account No. / ⏎ Asset Identifier
E64 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F64 | Peak Value during ⏎ FY 2025-26 (₹)
G64 | Closing Value ⏎ 31 Mar 2026 (₹)
H64 | Gross Income ⏎ from Asset (₹)
I64 | Income ⏎ Head
J64 | Taxes Paid ⏎ Abroad (₹)
K64 | FTC Claimed ⏎ (₹)
B65 | FA-6.1
F65 | 0
G65 | 0
H65 | 0
J65 | 0
K65 | 0
B66 | FA-6.2
F66 | 0
G66 | 0
H66 | 0
J66 | 0
K66 | 0
B67 | FA-6.3
F67 | 0
G67 | 0
H67 | 0
J67 | 0
K67 | 0
B76 | FA-7 — OTHER CAPITAL ASSETS OUTSIDE INDIA  [Gold, Jewellery, Art, Vehicles, any other asset]
B77 | Category
C77 | Country & Institution Name
D77 | Account No. / ⏎ Asset Identifier
E77 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F77 | Peak Value during ⏎ FY 2025-26 (₹)
G77 | Closing Value ⏎ 31 Mar 2026 (₹)
H77 | Gross Income ⏎ from Asset (₹)
I77 | Income ⏎ Head
J77 | Taxes Paid ⏎ Abroad (₹)
K77 | FTC Claimed ⏎ (₹)
B78 | FA-7.1
F78 | 0
G78 | 0
H78 | 0
J78 | 0
K78 | 0
B79 | FA-7.2
F79 | 0
G79 | 0
H79 | 0
J79 | 0
K79 | 0
B80 | FA-7.3
F80 | 0
G80 | 0
H80 | 0
J80 | 0
K80 | 0
B82 | FA-8 — SIGNING AUTHORITY IN FOREIGN ACCOUNTS  [Accounts where you have signing rights but not beneficial owner]
B83 | Category
C83 | Country & Institution Name
D83 | Account No. / ⏎ Asset Identifier
E83 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F83 | Peak Value during ⏎ FY 2025-26 (₹)
G83 | Closing Value ⏎ 31 Mar 2026 (₹)
H83 | Gross Income ⏎ from Asset (₹)
I83 | Income ⏎ Head
J83 | Taxes Paid ⏎ Abroad (₹)
K83 | FTC Claimed ⏎ (₹)
B84 | FA-8.1
F84 | 0
G84 | 0
H84 | 0
J84 | 0
K84 | 0
B85 | FA-8.2
F85 | 0
G85 | 0
H85 | 0
J85 | 0
K85 | 0
B86 | FA-8.3
F86 | 0
G86 | 0
H86 | 0
J86 | 0
K86 | 0
B88 | FA-9 — TRUSTS CREATED OUTSIDE INDIA  [Settlor / Trustee / Beneficiary position in foreign trust]
B89 | Category
C89 | Country & Institution Name
D89 | Account No. / ⏎ Asset Identifier
E89 | Date of Acquisition ⏎ / Opening (DD-MMM-YY)
F89 | Peak Value during ⏎ FY 2025-26 (₹)
G89 | Closing Value ⏎ 31 Mar 2026 (₹)
H89 | Gross Income ⏎ from Asset (₹)
I89 | Income ⏎ Head
J89 | Taxes Paid ⏎ Abroad (₹)
K89 | FTC Claimed ⏎ (₹)
B90 | FA-9.1
F90 | 0
G90 | 0
H90 | 0
J90 | 0
K90 | 0
B91 | FA-9.2
F91 | 0
G91 | 0
H91 | 0
J91 | 0
K91 | 0
B92 | FA-9.3
F92 | 0
G92 | 0
H92 | 0
J92 | 0
K92 | 0
B94 | BLACK MONEY (UNDISCLOSED FOREIGN INCOME & ASSETS) IMPOSITION OF TAX ACT, 2015 — PENALTY & PROSECUTION SUMMARY
B95 | ⚠  The Black Money Act is a SEPARATE legislation — penalties and prosecutions are IN ADDITION to income tax liability under IT Act 1961.
B96 | Section (BMA 2015)
C96 | Default / Non-compliance
E96 | Penalty / Tax / Consequence
H96 | Additional Notes
B97 | Sec 10, BMA
C97 | Tax on Undisclosed Foreign Income / Asset
E97 | Tax @ 30% of FMV of undisclosed foreign income/asset (in addition to regular income tax)
H97 | FMV as per BMA Rules. NO deductions, exemptions or set-off allowed.
B98 | Sec 41, BMA
C98 | Penalty for Undisclosed Foreign Income / Asset
E98 | Penalty = 3 × Tax payable = 90% of FMV of undisclosed asset
H98 | Penalty is 3 TIMES the tax (30%). Total burden = 30% tax + 90% penalty = 120% of FMV.
B99 | Sec 43, BMA
C99 | Failure to disclose Foreign Asset in ITR / Schedule FA
E99 | Penalty = ₹10,00,000 (₹10 Lakh) — flat
H99 | Per non-disclosed asset. Even if no income — existence of asset not reported = ₹10L per asset.
B100 | Sec 44, BMA
C100 | Failure to file ITR (when required due to foreign assets)
E100 | Penalty = ₹5,00,000 (₹5 Lakh) — flat
H100 | Applies when assessee fails to file return despite holding foreign assets.
B101 | Sec 49, BMA
C101 | Prosecution for wilful attempt to evade tax on foreign income
E101 | Rigorous Imprisonment: 3 to 10 years + Fine
H101 | No compounding allowed. Separate from prosecution under IT Act 1961.
B102 | Sec 50, BMA
C102 | Failure to furnish Return / Schedule FA
E102 | Rigorous Imprisonment: 6 months to 7 years + Fine
H102 | Criminal prosecution in addition to civil penalties above.
B103 | Sec 85, BMA
C103 | Agreements with foreign jurisdictions for information exchange
E103 | Information received under FATCA / CRS / FEMA used for BMA proceedings
H103 | India has CRS/FATCA agreements with 100+ countries. Foreign bank data auto-shared with India.
B104 | IT Act, Sec 270A
C104 | Underreporting of income (includes undisclosed foreign income)
E104 | 50% of tax (underreporting) or 200% of tax (misreporting)
H104 | In addition to BMA penalties. Both laws apply simultaneously.
B116 | FOREIGN INCOME & ASSET COMPLIANCE CHECKLIST — FY 2025-26
B117 | Ref
C117 | Compliance Item
F117 | Status
G117 | Notes
B118 | CL-1
C118 | Schedule FSI filled in ITR for all foreign source income?
F118 | Yes / No / NA
G118 | Mandatory for ROR. Required for all heads of income sourced from foreign country.
B119 | CL-2
C119 | Schedule FA filled for ALL foreign assets (FA-1 to FA-9)?
F119 | Yes / No / NA
G119 | Even nil-income assets must be disclosed. Peak value + closing value required.
B120 | CL-3
C120 | Form 67 filed for Foreign Tax Credit (FTC)?
F120 | Yes / No / NA
G120 | Must be filed BEFORE ITR. FTC disallowed if Form 67 not filed on time.
B121 | CL-4
C121 | TRC (Tax Residency Certificate) obtained from foreign country?
F121 | Yes / No / NA
G121 | Mandatory for DTAA benefit [Sec 90, IT Act 1961 + Rule 21AB].
B122 | CL-5
C122 | FEMA compliance for foreign assets (RBI reporting, ODI forms)?
F122 | Yes / No / NA
G122 | Foreign investments may require FEMA-LRS, ODI, or OPI reporting to RBI. Consult CA.
B123 | CL-6
C123 | FATCA/CRS self-certification submitted to Indian financial institutions?
F123 | Yes / No / NA
G123 | Indian banks/brokers share data with foreign jurisdictions. Ensure consistency.
B124 | CL-7
C124 | Foreign income included in advance tax computation?
F124 | Yes / No / NA
G124 | FTC reduces Indian tax but advance tax must be paid on net Indian tax liability.
B125 | CL-8
C125 | ITR form selection correct? (ITR-2 / ITR-3 required for foreign assets)
F125 | Yes / No / NA
G125 | ITR-1 (Sahaj) CANNOT be used if foreign assets or foreign income exist.
B127 | KEY NOTES: (1) India has signed DTAA with 90+ countries — check applicable treaty on incometax.gov.in. (2) CRS/FATCA: India receives auto-data on Indian residents' foreign accounts from 100+ countries — FULL DISCLOSURE MANDATORY. (3) RNOR assessees: Only India-controlled foreign business income to be reported in Schedule FSI; foreign assets must still be in Schedule FA. (4) NR assessees: Not required to report foreign assets in Schedule FA, but India-source income taxed abroad may qualify for FTC. (5) ITR Form: Use ITR-2 (no business income) or ITR-3 (with business income) — ITR-1 not applicable when foreign income/assets exist. (6) Revised Return: If foreign assets/income were missed, file revised return before 31 Dec 2026 to avoid BMA prosecution. (7) Double taxation: Even if full FTC available, non-disclosure of foreign assets is a separate BMA offence — do not confuse. (8) Legal advice: Foreign asset taxation is complex — consult a qualified CA / tax counsel before filing.

## Sheet: Schedule AL  (range B2:I71, state: visible)

B2 | =+'Foreign Assets & Income'!B2 | 0
B3 | =+'Foreign Assets & Income'!B3 | None
B5 | SCHEDULE AL – ASSETS  |  As on 31st March 2026  |  FY 2025-26 / AY 2026-27
B7 | PART A – IMMOVABLE PROPERTY  [Schedule AL-A as per Rule 12 / ITR Schedule]
B8 | Sl No
C8 | Type
D8 | Description / Address
E8 | Ownership %
F8 | Cost of Acquisition (₹)
G8 | Loan Against (₹)
H8 | Net Value (₹)
I8 | Remarks
B9 | 1
C9 | Residential House Property
D9 | Own residential flat / house
H9 | =IF(F9="","",F9-IF(G9="",0,G9)) | None
B10 | 2
C10 | Commercial Property
D10 | Shop / office / godown
H10 | =IF(F10="","",F10-IF(G10="",0,G10)) | None
B11 | 3
C11 | Land (Agricultural)
D11 | Agricultural land (specify survey no.)
H11 | =IF(F11="","",F11-IF(G11="",0,G11)) | None
B12 | 4
C12 | Land (Non-Agricultural)
D12 | Plot / NA land
H12 | =IF(F12="","",F12-IF(G12="",0,G12)) | None
B13 | 5
C13 | Under-construction Property
D13 | Booking amount paid
H13 | =IF(F13="","",F13-IF(G13="",0,G13)) | None
B14 | 6
C14 | Inherited Property
D14 | Property received under Will / gift
H14 | =IF(F14="","",F14-IF(G14="",0,G14)) | None
B15 | 7
C15 | Joint Property
D15 | Property held jointly – disclose proportionate share
H15 | =IF(F15="","",F15-IF(G15="",0,G15)) | None
C17 | SUB-TOTAL A – IMMOVABLE PROPERTY
F17 | =SUMIF(F9:F15,">0") | 0
G17 | =SUMIF(G9:G15,">0") | 0
H17 | =SUMIF(H9:H15,">0") | 0
B19 | PART B – MOVABLE PROPERTY  [Schedule AL-B]
B20 | Sl No
C20 | Category
D20 | Description / ISIN / Folio
E20 | Cost / Book Value (₹)
F20 | Loan Against (₹)
G20 | Net Book Value (₹)
H20 | Remarks
B21 | 1
C21 | Cash in Hand
D21 | Cash on hand as on 31.03.2026 (>₹50,000 to be reported)
G21 | =IF(E21="","",E21-IF(F21="",0,F21)) | None
B22 | 2
C22 | Bank Deposits (FD/RD/SB)
D22 | Bank balances – include all banks & accounts
G22 | =IF(E22="","",E22-IF(F22="",0,F22)) | None
B23 | 3
C23 | Shares – Listed (Equity)
D23 | BSE/NSE listed shares at cost
G23 | =IF(E23="","",E23-IF(F23="",0,F23)) | None
B24 | 4
C24 | Shares – Unlisted
D24 | Private company shares at cost
G24 | =IF(E24="","",E24-IF(F24="",0,F24)) | None
B25 | 5
C25 | Mutual Funds
D25 | All MF units at NAV on date of purchase
G25 | =IF(E25="","",E25-IF(F25="",0,F25)) | None
B26 | 6
C26 | Bonds / Debentures
D26 | Govt bonds, corporate debentures at face/cost
G26 | =IF(E26="","",E26-IF(F26="",0,F26)) | None
B27 | 7
C27 | PPF / EPF / GPF
D27 | Provident Fund balances at book value
G27 | =IF(E27="","",E27-IF(F27="",0,F27)) | None
B28 | 8
C28 | NSC / KVP / Post Office
D28 | Small savings instruments at cost
G28 | =IF(E28="","",E28-IF(F28="",0,F28)) | None
B29 | 9
C29 | Life Insurance Policies
D29 | Sum assured / surrender value
G29 | =IF(E29="","",E29-IF(F29="",0,F29)) | None
B30 | 10
C30 | ESOPs / Sweat Equity
D30 | ESOPs at cost / FMV at grant
G30 | =IF(E30="","",E30-IF(F30="",0,F30)) | None
B31 | 11
C31 | Motor Vehicles
D31 | Cars / bikes at cost (incl. registration)
G31 | =IF(E31="","",E31-IF(F31="",0,F31)) | None
B32 | 12
C32 | Jewellery & Bullion
D32 | Gold / silver / precious stones at cost
G32 | =IF(E32="","",E32-IF(F32="",0,F32)) | None
B33 | 13
C33 | Artwork / Paintings / Antiques
D33 | As per valuation / cost
G33 | =IF(E33="","",E33-IF(F33="",0,F33)) | None
B34 | 14
C34 | Loans & Advances Given
D34 | Money lent to others
G34 | =IF(E34="","",E34-IF(F34="",0,F34)) | None
B35 | 15
C35 | Crypto Assets / VDA
D35 | Virtual Digital Assets – Section 2(47A)
G35 | =IF(E35="","",E35-IF(F35="",0,F35)) | None
B36 | 16
C36 | Foreign Assets
D36 | Assets outside India – also disclose in FA Schedule
G36 | =IF(E36="","",E36-IF(F36="",0,F36)) | None
B37 | 17
C37 | Any Other Movable Asset
D37 | Specify in description
G37 | =IF(E37="","",E37-IF(F37="",0,F37)) | None
C39 | SUB-TOTAL B – MOVABLE PROPERTY
E39 | =SUMIF(E21:E37,">0") | 0
F39 | =SUMIF(F21:F37,">0") | 0
G39 | =SUMIF(G21:G37,">0") | 0
B47 | GRAND TOTAL – ALL ASSETS  (A + B)  ← Report in Schedule AL of ITR
F47 | Total Cost (₹)
G47 | Total Loans (₹)
H47 | Net Assets (₹)
B49 | TOTAL ASSETS (A+B)
F49 | =F17+E39 | 0
G49 | =G17+F39 | 0
H49 | =H17+G39 | 0
B51 | SCHEDULE AL – LIABILITIES  |  As on 31st March 2026  |  FY 2025-26 / AY 2026-27
B52 | Enter outstanding balance of each liability as on 31 March 2026.
B54 | PART C – LIABILITIES  [Schedule AL-C as per Rule 12 / ITR Schedule]
B55 | Sl No
C55 | Liability Type
D55 | Lender / Creditor Name
E55 | Outstanding as on 31.03.26 (₹)
F55 | Remarks
B56 | 1
C56 | Home Loan (Housing Loan)
D56 | Sec 24(b) interest; lender = bank/NBFC
B57 | 2
C57 | Loan Against Property (LAP)
D57 | Mortgage loan on property
B58 | 3
C58 | Vehicle Loan
D58 | Car / two-wheeler loan
B59 | 4
C59 | Personal Loan
D59 | Unsecured personal loan
B60 | 5
C60 | Business Loan / OD / CC
D60 | Overdraft / Cash Credit / Term Loan
B61 | 6
C61 | Education Loan
D61 | Sec 80E deductible interest
B62 | 7
C62 | Gold Loan
D62 | Loan against jewellery
B63 | 8
C63 | Loan Against Shares/MF
D63 | Pledge of securities
B64 | 9
C64 | Loan Against Insurance
D64 | LIC policy loan
B65 | 10
C65 | Credit Card Outstanding
D65 | Balance due on credit card
B66 | 11
C66 | Loan from Friends / Relatives
D66 | Private borrowings
B67 | 12
C67 | Advance Received (Business)
D67 | Advance from customers / deposits
B68 | 13
C68 | Capital Gains Tax Payable
D68 | Deferred / payable tax (estimated)
B69 | 14
C69 | Other Liabilities
D69 | Specify in description
C71 | TOTAL LIABILITIES
E71 | =SUMIF(E56:E69,">0") | 0

## Sheet: Net Worth Summary  (range A2:F26, state: visible)
Merged: B18:C18, E18:F18

B2 | =+'Schedule AL'!B2 | 0
B4 | NET WORTH STATEMENT & ITR SCHEDULE AL MAPPING  |  FY 2025-26 / AY 2026-27
B6 | SECTION 1 – ASSETS SUMMARY
B7 | Sl no
C7 | Category
D7 | Cost / Book Value (₹)
E7 | Net Value (₹)
F7 | ITR Schedule Reference
B8 | 1
C8 | Immovable Property (Part A)
D8 | =+'Schedule AL'!F17 | 0
E8 | =+'Schedule AL'!H17 | 0
F8 | Schedule AL-A, Row 1
B9 | 2
C9 | Movable Property (Part B)
D9 | =+'Schedule AL'!E39 | 0
E9 | =+'Schedule AL'!G39 | 0
F9 | Schedule AL-B, Rows 2-18
C10 | TOTAL ASSETS (A+B)
D10 | =SUM(D8:D9) | 0
E10 | =SUM(E8:E9) | 0
B12 | SECTION 2 – LIABILITIES SUMMARY
B13 | Sl No
C13 | Category
E13 | Outstanding Amount (₹)
F13 | ITR Schedule Reference
B14 | 1
C14 | Total Liabilities (Part C)
E14 | =+'Schedule AL'!E71 | 0
F14 | Schedule AL-C
B17 | SECTION 3 – NET WORTH (TOTAL ASSETS MINUS TOTAL LIABILITIES)
B18 | NET WORTH  =  Total Assets (Net)  –  Total Outstanding Liabilities
D18 | =+E10-E14 | 0
B20 | SECTION 4 – VALIDATION & COMPLIANCE CHECKS
B21 | Sl No
C21 | Check Point
D21 | Status
E21 | Value
F21 | Action Required
B22 | 1
C22 | Total Assets > ₹50 Lakh?
D22 | =IF('Schedule AL'!H49>5000000,"YES – AL Filing Mandatory","NO – Verify GTI") | NO – Verify GTI
E22 | ='Schedule AL'!H49 | 0
F22 | File Schedule AL in ITR-2/3/4
B23 | 2
C23 | Net Worth Positive?
D23 | =IF('Schedule AL'!H49-'Schedule AL'!E71>0,"YES – Healthy","NO – Review Liabilities") | NO – Review Liabilities
E23 | ='Schedule AL'!H49-'Schedule AL'!E71 | 0
F23 | Ensure all liabilities are disclosed
B24 | 3
C24 | Cash in Hand disclosed?
D24 | ="Manual Check Required" | Manual Check Required
F24 | Compare with books
B25 | 4
C25 | Foreign Assets disclosed?
D25 | ="Manual Check Required" | Manual Check Required
F25 | Check FA Schedule in ITR
B26 | 5
C26 | VDA / Crypto disclosed?
D26 | ="Manual Check Required" | Manual Check Required
F26 | Section 2(47A) & 115BBH
