# Workbook: Sec44AB_5pct_Cash_Test.xlsx

Format: each line is `CELL | value` or, for formulas, `CELL | =FORMULA | cached result`. Rows are listed top to bottom; use these formulas to rebuild the same calculations in code.

## Sheet: Sec 44AB – 5% Test  (range B2:E67, state: visible)
Merged: C50:E50, B15:E15, B24:E24, D40:E40, B29:D29, C51:E51, C46:E46, B39:C39, C65:E65, B4:E4, B62:E62, B42:C42, B7:E7, C48:E48, B3:E3, B30:D30, D41:E41, C67:E67, C66:E66, B26:D26, C49:E49, B2:E2, B40:C40, B25:D25, B33:E36, D39:E39, B53:E53, D42:E42, C45:E45, B38:E38, B44:E44, B27:D27, C64:E64, B41:C41, B28:E28, C63:E63, C47:E47

B2 | Section 44AB – 5% Cash Transaction Test (Tax Audit Threshold)
B3 | Computation Working File | Income Tax Act, 1961 | Proviso to Sec 44AB(a)
B4 | Blue = Input  |  Black = Formula  |  Enter all amounts in ₹  |  Both conditions must be ≤ 5% to avail ₹10 Cr limit
B6 | Particulars
C6 | Cash (₹)
D6 | Non-Cash / Digital (₹)
E6 | Total (₹)
B7 | SECTION A  —  RECEIPTS (Business Inflows)
B8 | Sales / Turnover
C8 | 0
D8 | 0
E8 | =C8+D8 | 0
B9 | Service Income / Professional Receipts
C9 | 0
D9 | 0
E9 | =C9+D9 | 0
B10 | Advance received from customers
C10 | 0
D10 | 0
E10 | =C10+D10 | 0
B11 | Other business receipts
C11 | 0
D11 | 0
E11 | =C11+D11 | 0
C12 | 0
D12 | 0
E12 | =C12+D12 | 0
C13 | 0
D13 | 0
E13 | =C13+D13 | 0
B14 | TOTAL RECEIPTS  (A)
C14 | =SUM(C8:C13) | 0
D14 | =SUM(D8:D13) | 0
E14 | =SUM(E8:E13) | 0
B15 | SECTION B  —  PAYMENTS (Business Outflows)
B16 | Purchases of goods / raw material
C16 | 0
D16 | 0
E16 | =C16+D16 | 0
B17 | Salary & wages paid
C17 | 0
D17 | 0
E17 | =C17+D17 | 0
B18 | Rent, rates & taxes paid
C18 | 0
D18 | 0
E18 | =C18+D18 | 0
B19 | Other operating expenses
C19 | 0
D19 | 0
E19 | =C19+D19 | 0
B20 | Capital expenditure payments
C20 | 0
D20 | 0
E20 | =C20+D20 | 0
C21 | 0
D21 | 0
E21 | =C21+D21 | 0
C22 | 0
D22 | 0
E22 | =C22+D22 | 0
B23 | TOTAL PAYMENTS  (B)
C23 | =SUM(C16:C22) | 0
D23 | =SUM(D16:D22) | 0
E23 | =SUM(E16:E22) | 0
B24 | SECTION C  —  CASH PERCENTAGE COMPUTATION
B25 | Threshold % (Sec 44AB proviso) — editable
E25 | 0.05
B26 | Cash Receipts %  =  Cash Receipts (C14) ÷ Total Receipts (E14)
E26 | =IF(E14=0,0,C14/E14) | 0
B27 | Cash Payments %  =  Cash Payments (C23) ÷ Total Payments (E23)
E27 | =IF(E23=0,0,C23/E23) | 0
B28 | SECTION D  —  TURNOVER DECLARATION & RESULT
B29 | Total Turnover / Gross Receipts of the Business (₹)
E29 | 0
B30 | Applicable Audit Threshold  (auto — based on cash test)
E30 | =IF(AND(E26<=E25,E27<=E25),100000000,10000000) | 100000000
B33 | =IF(AND(E26<=E25,E27<=E25),IF(E29>100000000,"TAX AUDIT REQUIRED — Turnover > ₹10 Crore","NO AUDIT REQUIRED — Both conditions met (≤5%) & Turnover ≤ ₹10 Crore"),IF(E29>10000000,"TAX AUDIT REQUIRED — Cash % exceeds 5% threshold",IF(E29>10000000,"TAX AUDIT REQUIRED","NO AUDIT REQUIRED — Turnover ≤ ₹1 Crore"))) | NO AUDIT REQUIRED — Both conditions met (≤5%) & Turnover ≤ ₹10 Crore
B38 | SECTION E  —  CONDITION CHECK (DETAIL)
B39 | Condition 1 — Cash Receipts ≤ 5%
D39 | =IF(E26<=E25,"✓  PASS — "&TEXT(C26,"0.00%")&" ≤ "&TEXT(E25,"0%"),"✗  FAIL — "&TEXT(C26,"0.00%")&" > "&TEXT(E25,"0%")) | ✓  PASS — 0.00% ≤ 5%
B40 | Condition 2 — Cash Payments ≤ 5%
D40 | =IF(E27<=E25,"✓  PASS — "&TEXT(C27,"0.00%")&" ≤ "&TEXT(E25,"0%"),"✗  FAIL — "&TEXT(C27,"0.00%")&" > "&TEXT(E25,"0%")) | ✓  PASS — 0.00% ≤ 5%
B41 | Both Conditions Satisfied?
D41 | =IF(AND(E26<=E25,E27<=E25),"YES — ₹10 Crore threshold applies","NO — ₹1 Crore threshold applies (default)") | YES — ₹10 Crore threshold applies
B42 | Turnover vs Applicable Threshold
D42 | =IF(E29>E30,"EXCEEDS threshold — Tax Audit REQUIRED","WITHIN threshold — Tax Audit NOT required") | WITHIN threshold — Tax Audit NOT required
B44 | NOTES & STATUTORY REFERENCES
B45 | Statutory Reference
C45 | Proviso to Section 44AB(a) inserted by Finance Act 2021 w.e.f. AY 2021-22
B46 | Cash = 
C46 | Physical currency notes & coins only.  Cheque, DD, NEFT, RTGS, IMPS, UPI, Card = Non-Cash
B47 | Receipts include
C47 | All business inflows — sales, service income, business advances received
B48 | Payments include
C48 | All business outflows — purchases, expenses, capex.  Loan repayments generally excluded
B49 | Both conditions
C49 | BOTH cash receipts ≤ 5% AND cash payments ≤ 5% must be satisfied simultaneously
B50 | Due date
C50 | Form 3CA/3CB + Form 3CD due by 30th September of the Assessment Year
B51 | Penalty
C51 | Section 271B — 0.5% of turnover, subject to maximum ₹1,50,000 for non-compliance
B53 | Section 44AB — Audit Applicability Decision Matrix
B55 | Turnover / Gross Receipts
C55 | Cash Receipts %
D55 | Cash Payments %
E55 | Tax Audit u/s 44AB?
B56 | ≤ ₹1 Crore
C56 | Any %
D56 | Any %
E56 | NO AUDIT
B57 | > ₹1 Cr but ≤ ₹10 Cr
C57 | ≤ 5%
D57 | ≤ 5%
E57 | NO AUDIT
B58 | > ₹1 Cr but ≤ ₹10 Cr
C58 | > 5%
D58 | Any %
E58 | AUDIT REQUIRED
B59 | > ₹1 Cr but ≤ ₹10 Cr
C59 | Any %
D59 | > 5%
E59 | AUDIT REQUIRED
B60 | > ₹10 Crore
C60 | Any %
D60 | Any %
E60 | AUDIT REQUIRED
B62 | Key Notes
B63 | Law
C63 | Proviso to Sec 44AB(a) — Finance Act 2021, AY 2021-22 onwards
B64 | BOTH conditions
C64 | Cash Receipts ≤ 5% AND Cash Payments ≤ 5% — both must be satisfied
B65 | Cash definition
C65 | Physical currency only. Cheque/DD/NEFT/RTGS/UPI/Card = Non-Cash
B66 | Penalty
C66 | Sec 271B — 0.5% of TO, max ₹1,50,000. Defence: reasonable cause u/s 273B
B67 | Due date
C67 | 30th September of the Assessment Year (Form 3CA/3CB + 3CD)
