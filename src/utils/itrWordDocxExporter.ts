import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { CanonicalItrReturnRecord, FirmInfo } from '../types';
import { OFFICIAL_ITR_FORMS_CATALOG } from './itrFormCatalog';
import { evaluateReturnValidationRules } from './cbdtValidationRules';
import { computeCanonicalReturnTaxSummary } from './itrPrefillPipeline';

const inr = (n: number): string => `Rs. ${Math.round(n || 0).toLocaleString('en-IN')}`;

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
};

function makeCell(
  text: string,
  opts?: { bold?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; fill?: string; color?: string; widthPct?: number }
): TableCell {
  return new TableCell({
    width: opts?.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    borders: CELL_BORDERS,
    shading: opts?.fill ? { type: ShadingType.CLEAR, fill: opts.fill } : undefined,
    margins: { top: 80, bottom: 80, left: 110, right: 110 },
    children: [
      new Paragraph({
        alignment: opts?.align || AlignmentType.LEFT,
        children: [
          new TextRun({
            text,
            bold: opts?.bold,
            color: opts?.color || '0F172A',
            size: 18, // 9pt
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function makeTableWithRepeatingHeader(
  headers: string[],
  rows: string[][],
  colWidthsPct?: number[],
  rightAlignCols: number[] = []
): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map((h, i) =>
      makeCell(h, {
        bold: true,
        fill: '0F2145',
        color: 'FFFFFF',
        widthPct: colWidthsPct?.[i],
        align: rightAlignCols.includes(i) ? AlignmentType.RIGHT : AlignmentType.LEFT,
      })
    ),
  });

  const bodyRows = rows.map(
    (r, rIdx) =>
      new TableRow({
        cantSplit: true,
        children: r.map((val, cIdx) =>
          makeCell(val, {
            fill: rIdx % 2 === 1 ? 'F8FAFC' : 'FFFFFF',
            widthPct: colWidthsPct?.[cIdx],
            align: rightAlignCols.includes(cIdx) ? AlignmentType.RIGHT : AlignmentType.LEFT,
          })
        ),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

function makeSectionHeading(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 260, after: 100 },
    border: { bottom: { color: '881337', space: 4, style: BorderStyle.SINGLE, size: 8 } },
    children: [
      new TextRun({
        text: title,
        bold: true,
        size: 22,
        color: '881337',
        font: 'Calibri',
      }),
    ],
  });
}

export function buildCanonicalItrDocxDocument(
  record: CanonicalItrReturnRecord,
  firm?: Partial<FirmInfo>
): Document {
  const spec = OFFICIAL_ITR_FORMS_CATALOG[record.formType];
  const comp = computeCanonicalReturnTaxSummary(record);
  const rules = evaluateReturnValidationRules(record, comp);

  const clientFullName =
    [record.personalInfo.firstName, record.personalInfo.middleName, record.personalInfo.surNameOrOrgName]
      .filter(Boolean)
      .join(' ') || record.clientCode;
  const pan = record.personalInfo.pan || 'PAN-PENDING';
  const firmName = firm?.name || 'CHARTERED ACCOUNTANTS PRACTICE';
  const firmTagline = firm?.tagline || 'Taxation, Audit & Regulatory Advisory';
  const firmContact = [firm?.frn ? `FRN: ${firm.frn}` : '', firm?.address || '', firm?.email || '', firm?.phone || '']
    .filter(Boolean)
    .join(' | ');
  const isDraft = record.reviewStatus !== 'Reviewed';

  const headerParagraph = new Paragraph({
    alignment: AlignmentType.RIGHT,
    children: [
      new TextRun({
        text: `${firmName}  |  ${clientFullName} (${pan})  |  ${record.formType} AY ${record.ay}  |  ${isDraft ? 'DRAFT' : 'REVIEWED'}`,
        size: 16,
        color: '475569',
        font: 'Calibri',
      }),
    ],
  });

  const footerParagraph = new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [
      new TextRun({
        text: `${clientFullName} | PAN: ${pan} | ${record.formType} AY ${record.ay} | Utility ${record.utilityVersion} Schema ${record.schemaVersion} | Page `,
        size: 16,
        color: '64748B',
        font: 'Calibri',
      }),
      new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B', font: 'Calibri' }),
      new TextRun({ text: ' of ', size: 16, color: '64748B', font: 'Calibri' }),
      new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B', font: 'Calibri' }),
    ],
  });

  const children: Array<Paragraph | Table> = [
    // Firm Letterhead
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 40 },
      children: [
        new TextRun({ text: firmName.toUpperCase(), bold: true, size: 28, color: '0F2145', font: 'Calibri' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 60 },
      children: [
        new TextRun({ text: `${firmTagline}${firmContact ? ` — ${firmContact}` : ''}`, size: 17, color: '475569', font: 'Calibri' }),
      ],
    }),
    new Paragraph({
      spacing: { before: 80, after: 120 },
      shading: { type: ShadingType.CLEAR, fill: isDraft ? 'FEF3C7' : 'ECFDF5' },
      children: [
        new TextRun({
          text: isDraft
            ? `STATUS: DRAFT (UNREVIEWED) — SUBJECT TO PARTNER VERIFICATION  |  ${spec.shortTitle}`
            : `STATUS: REVIEWED BY ${record.reviewedBy || 'PARTNER'}  |  ${spec.shortTitle}`,
          bold: true,
          size: 19,
          color: isDraft ? '92400E' : '065F46',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: `Version Control: Utility ${record.utilityVersion} | Schema ${record.schemaVersion} | Validation Rules: ${record.rulesVersion} | Prefill Structure: ${record.prefillStructureStatus}${spec.isProvisionalSchema ? ' | ITR-7 SCHEMA V0.1 PROVISIONAL' : ''}`,
          size: 17,
          color: '334155',
          font: 'Calibri',
        }),
      ],
    }),

    // PART A - GENERAL INFORMATION
    makeSectionHeading(`1. PART A — GENERAL INFORMATION (${record.formType})`),
    makeTableWithRepeatingHeader(
      ['Particulars', 'Value', 'Source / Provenance'],
      [
        ['Assessee Full Name', clientFullName, record.fieldProvenance['personalInfo.surNameOrOrgName']?.source || 'manual'],
        ['Permanent Account Number (PAN)', pan, record.fieldProvenance['personalInfo.pan']?.source || 'manual'],
        ['Date of Birth / Incorporation', record.personalInfo.dobOrDoi || '-', 'manual / prefill'],
        ['Residential Status', record.personalInfo.residentialStatus, 'Part A General'],
        ['Filing Section', record.personalInfo.filingSection, 'Part A General'],
        ['Tax Regime Elected', `${record.personalInfo.regimeOpted} Regime${record.personalInfo.form10IeaAckNo ? ` (10-IEA: ${record.personalInfo.form10IeaAckNo})` : ''}`, 'Filing Status'],
        ['Address & Pin Code', `${record.personalInfo.flatDoorBuilding} ${record.personalInfo.townCity} ${record.personalInfo.pinCode}`.trim() || '-', 'Part A General'],
        ['Contact (Mobile / Email)', `${record.personalInfo.mobile || '-'} / ${record.personalInfo.email || '-'}`, 'Part A General'],
        ['Audit Details (44AB / 10B)', record.auditDetails.liable44AB ? `${record.auditDetails.auditForm} · UDIN: ${record.auditDetails.udin || 'Pending'}` : 'Not Applicable', 'Audit Sheet'],
      ],
      [34, 46, 20]
    ),

    // SCHEDULES SUMMARY
    makeSectionHeading('2. OFFICIAL SCHEDULES — HEADS OF INCOME & CHAPTER VI-A'),
    makeTableWithRepeatingHeader(
      ['Schedule / Head', 'Computation Particulars & Statute', 'Net Amount (INR)'],
      [
        ['Schedule S (Salaries)', `Gross ${inr(comp.grossSalary)} less Sec 10 & Std Ded (Sec 16(ia))`, inr(comp.netSalary)],
        ['Schedule HP (House Property)', `${record.houseProperties.length} Property(ies) · Sec 23/24(a)/(b)`, inr(comp.hpNetIncome)],
        ['Schedule BP (Business / Prof.)', `Mode: ${record.pgbp.mode} · Turnover: ${inr(record.pgbp.turnoverGross)}`, inr(comp.pgbpNetIncome)],
        ['Schedule CG & 112A', `STCG 111A: ${inr(record.capitalGains.stcg111A)} · LTCG 112A (${record.capitalGains.schedule112ARows.length} rows): ${inr(record.capitalGains.ltcg112A_computed)}`, inr(comp.cgNetIncome)],
        ['Schedule VDA (Sec 115BBH)', `${record.vdaRows.length} Asset Transfer(s) @ 30%`, inr(record.vdaRows.reduce((s, v) => s + v.incomeTaxable115BBH, 0))],
        ['Schedule OS (Other Sources)', `Interest: ${inr(record.otherSources.fdInterest + record.otherSources.savingsInterest)} · Dividend: ${inr(record.otherSources.dividendIncome)}`, inr(comp.osNetIncome)],
        ['Schedule CYLA / BFLA / CFL', `Set-Off: ${inr(record.losses.cylaSetOff + record.losses.bflaSetOff)} · B/F Unabsorbed Dep: ${inr(record.losses.bfUnabsorbedDep)}`, inr(-(record.losses.cylaSetOff + record.losses.bflaSetOff))],
        ['Schedule VI-A Deductions', `80C: ${inr(record.deductionsVia.sec80C)} · 80D: ${inr(record.deductionsVia.sec80D)} · 80CCD(2): ${inr(record.deductionsVia.sec80CCD2)} · 80G: ${inr(record.deductionsVia.sec80G)}`, inr(comp.deductionsViaTotal)],
      ],
      [30, 50, 20],
      [2]
    ),

    // PART B TI & TTI
    makeSectionHeading('3. PART B-TI & PART B-TTI — COMPUTATION WORKING & CITATIONS'),
    makeTableWithRepeatingHeader(
      ['Statutory Line Item', 'Statutory Provision / Citation', 'Amount (INR)'],
      [
        ['Gross Total Income (GTI)', 'Sec 80B(5) Aggregate', inr(comp.grossTotalIncome)],
        ['Less: Chapter VI-A Deductions Allowed', `${record.personalInfo.regimeOpted} Regime Rules`, inr(comp.deductionsViaTotal)],
        ['Total Taxable Income (Rounded u/s 288A)', 'Sec 288A (Multiples of Rs. 10)', inr(comp.totalIncome)],
        ['Normal Tax on Slab / Entity Rate Income', record.personalInfo.regimeOpted === 'New' ? 'Sec 115BAC(1A) Finance Act 2025' : 'Normal Old Regime / Entity Rate', inr(comp.normalTax)],
        ['Special-Rate Tax (111A / 112 / 112A / VDA)', 'Sec 111A (20%), 112/112A (12.5%), 115BBH (30%)', inr(comp.specialRateTax)],
        ['Less: Rebate u/s 87A (Normal Tax Only)', 'Sec 87A (Excl. Special Rate CG)', inr(-comp.rebate87A)],
        ['Add: Surcharge + 4% Health & Education Cess', 'First Schedule & Finance Act', inr(comp.surcharge + comp.cess)],
        ['Total Tax Liability (Rounded u/s 288B)', 'Sec 288B', inr(comp.totalTaxLiability)],
        ['Less: Total Taxes Paid (TDS + TCS + IT)', 'Sec 199 / 206C / 219', inr(comp.totalTaxesPaid)],
        [
          comp.netPayableOrRefund >= 0 ? 'NET TAX PAYABLE' : 'NET REFUND RECEIVABLE',
          'Part B-TTI Final Balance',
          comp.netPayableOrRefund >= 0 ? inr(comp.netPayableOrRefund) : `(${inr(Math.abs(comp.netPayableOrRefund))})`,
        ],
      ],
      [42, 36, 22],
      [2]
    ),

    // TAXES PAID & BANK
    makeSectionHeading('4. TAX PAID SCHEDULES (TDS / TCS / ADVANCE TAX) & BANK REFUND'),
    makeTableWithRepeatingHeader(
      ['Type / TAN / BSR', 'Deductor / Collector / Serial', 'Section / Date', 'Gross / Paid (INR)', 'Claimed (INR)'],
      [
        ...record.tdsRows.map((t) => [`TDS (${t.tan})`, t.deductorName, t.section, inr(t.tdsDeducted), inr(t.tdsClaimedThisYear)]),
        ...record.tcsRows.map((t) => [`TCS (${t.tan})`, t.collectorName, t.section, inr(t.tcsCollected), inr(t.tcsClaimedThisYear)]),
        ...record.advanceAndSelfTaxRows.map((c) => [`IT Challan (${c.bsrCode})`, `Serial ${c.challanSerialNo}`, c.dateOfDeposit, inr(c.amount), inr(c.amount)]),
        ...(record.tdsRows.length + record.tcsRows.length + record.advanceAndSelfTaxRows.length === 0
          ? [['None Recorded', '-', '-', 'Rs. 0', 'Rs. 0']]
          : []),
      ],
      [22, 30, 18, 15, 15],
      [3, 4]
    ),

    // RECONCILIATION COMPANION
    makeSectionHeading('5. RECONCILIATION: PREFILL vs AIS vs FORM 26AS vs BOOKS'),
    makeTableWithRepeatingHeader(
      ['Income / Tax Head', 'Prefill', 'AIS', 'Form 26AS', 'Books', 'Variance & Resolution'],
      record.reconciliationItems.map((r) => [
        r.label,
        String(r.prefillValue),
        String(r.aisValue),
        String(r.form26AsValue),
        String(r.booksValue),
        r.resolutionReason
          ? `${inr(r.varianceAmount)} -> Resolved (${r.selectedSource}): ${r.resolutionReason}`
          : r.varianceAmount > 0
          ? `${inr(r.varianceAmount)} (Pending)`
          : 'Matched',
      ]),
      [24, 12, 12, 12, 12, 28],
      [1, 2, 3, 4]
    ),

    // VALIDATION RULES & WARNINGS COMPANION
    makeSectionHeading('6. CBDT VALIDATION FINDINGS (CATEGORY A / B / D)'),
    makeTableWithRepeatingHeader(
      ['Rule ID', 'Cat.', 'Schedule', 'Message & Statutory Consequence', 'Source'],
      rules.findings.length > 0
        ? rules.findings.map((f) => [f.ruleId, f.category, f.schedule, `${f.message} (${f.consequence})`, f.sourcePage])
        : [['PASS', 'OK', 'All Sheets', 'Zero Category A, B, or D rule violations detected offline.', `CBDT Rules AY ${record.ay}`]],
      [14, 7, 18, 45, 16]
    ),

    // UPLOADED DOCUMENTS INDEX
    makeSectionHeading('7. UPLOADED DOCUMENTS INDEX & VERIFICATION DECLARATION'),
    makeTableWithRepeatingHeader(
      ['File Name', 'Format', 'Detected', 'SHA-256 Checksum', 'Uploaded By & Time'],
      record.uploadArchives.length > 0
        ? record.uploadArchives.map((a) => [
            a.fileName,
            a.format,
            `${a.detectedForm} (${a.detectedSchemaVersion})`,
            `${a.sha256.slice(0, 16)}...`,
            `${a.uploader} · ${new Date(a.uploadedAt).toLocaleString('en-IN')}`,
          ])
        : [['Manual Return Preparation', 'N/A', record.formType, '-', new Date(record.lastSavedAt).toLocaleString('en-IN')]],
      [26, 10, 18, 22, 24]
    ),
    new Paragraph({
      spacing: { before: 180, after: 80 },
      children: [
        new TextRun({
          text: `VERIFICATION: I, ${record.verification.assesseeFullName || clientFullName}, ${record.verification.fatherOrRepName ? `son/daughter of ${record.verification.fatherOrRepName}, ` : ''}solemnly declare that to the best of my knowledge and belief, the information given in this return (${record.formType} for AY ${record.ay}) is correct and complete and is truly stated in accordance with the provisions of the Income-tax Act, 1961. Capacity: ${record.verification.capacity} | Verifier PAN: ${record.verification.verifierPan || pan} | Place: ${record.verification.place || '-'} | Date: ${record.verification.date}.`,
          size: 18,
          font: 'Calibri',
          color: '1E293B',
        }),
      ],
    }),
  ];

  return new Document({
    creator: firmName,
    title: `${record.formType} AY ${record.ay} - ${clientFullName}`,
    description: `Editable Tax Return Dossier (${spec.shortTitle})`,
    sections: [
      {
        headers: { default: new Header({ children: [headerParagraph] }) },
        footers: { default: new Footer({ children: [footerParagraph] }) },
        children,
      },
    ],
  });
}

export async function generateCanonicalItrDocxBlob(
  record: CanonicalItrReturnRecord,
  firm?: Partial<FirmInfo>
): Promise<Blob> {
  const doc = buildCanonicalItrDocxDocument(record, firm);
  return Packer.toBlob(doc);
}

export async function generateCanonicalItrDocxBuffer(
  record: CanonicalItrReturnRecord,
  firm?: Partial<FirmInfo>
): Promise<Buffer> {
  const doc = buildCanonicalItrDocxDocument(record, firm);
  return Packer.toBuffer(doc);
}

export async function downloadCanonicalItrDocx(
  record: CanonicalItrReturnRecord,
  firm?: Partial<FirmInfo>
): Promise<void> {
  const blob = await generateCanonicalItrDocxBlob(record, firm);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const pan = record.personalInfo.pan || record.clientCode || 'ASSESSEE';
  const statusTag = record.reviewStatus === 'Reviewed' ? 'FINAL' : 'DRAFT';
  a.href = url;
  a.download = `${record.formType}_${pan}_AY_${record.ay}_${statusTag}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadFirmLetterheadTemplateDotx(firm?: Partial<FirmInfo>): Promise<void> {
  const firmName = firm?.name || 'CHARTERED ACCOUNTANTS PRACTICE';
  const doc = new Document({
    creator: firmName,
    title: `${firmName} - Tax Dossier Letterhead Template`,
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `${firmName} | Tax Compliance & Advisory Dossier`, size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: `${firm?.address || ''} | Page `, size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16 }),
                  new TextRun({ text: ' of ', size: 16 }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16 }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            children: [new TextRun({ text: firmName.toUpperCase(), bold: true, size: 28, color: '0F2145' })],
          }),
          new Paragraph({
            children: [new TextRun({ text: firm?.tagline || 'Chartered Accountants', size: 18, color: '475569' })],
          }),
          new Paragraph({
            spacing: { before: 200 },
            children: [new TextRun({ text: '[Insert ITR Form Dossier / Computation Working Body Here]', size: 20 })],
          }),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${firmName.replace(/[^a-zA-Z0-9]/g, '_')}_Letterhead_Template.dotx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
