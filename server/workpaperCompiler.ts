import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type {
  AiAuditException,
  AiWorkingPaper,
  CalculationTrace,
  CompiledWorkpaperExport,
} from '../src/types/aiWorkforce';
import type { AiWorkforceStore } from './aiWorkforceStore';

function escapeXml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function paragraphXml(text: string, opts?: { bold?: boolean; sizeHalfPt?: number; colorHex?: string }): string {
  const rPr: string[] = [];
  if (opts?.bold) rPr.push('<w:b/>');
  if (opts?.sizeHalfPt) rPr.push(`<w:sz w:val="${opts.sizeHalfPt}"/>`);
  if (opts?.colorHex) rPr.push(`<w:color w:val="${opts.colorHex}"/>`);
  const rPrXml = rPr.length ? `<w:rPr>${rPr.join('')}</w:rPr>` : '';
  return `<w:p><w:r>${rPrXml}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

export async function compileWorkingPaperPack(params: {
  store: AiWorkforceStore;
  workingPaperId: string;
  format: 'xlsx' | 'docx' | 'json';
  actorName?: string;
}): Promise<CompiledWorkpaperExport> {
  const { store, workingPaperId, format } = params;
  const wp: AiWorkingPaper | undefined = store
    .listWorkingPapers()
    .find((w) => w.id === workingPaperId);

  if (!wp) {
    throw new Error(`Working paper "${workingPaperId}" not found.`);
  }

  const allTraces: CalculationTrace[] = store.listCalculationTraces({
    assignmentId: wp.assignmentId,
  });
  const wpTraceSet = new Set(wp.calculationTraceIds || []);
  const linkedTraces = allTraces.filter((t) => wpTraceSet.size === 0 || wpTraceSet.has(t.id));

  const allExceptions: AiAuditException[] = store.listExceptions({
    assignmentId: wp.assignmentId,
  });
  const wpExSet = new Set(wp.exceptionIds || []);
  const linkedExceptions = allExceptions.filter((e) => wpExSet.size === 0 || wpExSet.has(e.id));

  const isWatermarkDraft = wp.approvalStage !== 'FINAL_AUTHORISATION';
  const watermarkText = isWatermarkDraft
    ? 'DRAFT — PENDING PARTNER FINAL AUTHORISATION (STAGE 4)'
    : `AUTHORISED WORKPAPER — FINAL SIGN-OFF (${wp.authorizedBy || 'Partner'})`;

  const safeBaseName = `Workpaper_${wp.clientCode}_${wp.fy}_${wp.department}_${wp.id.slice(-6)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );

  if (format === 'json') {
    const jsonPayload = JSON.stringify(
      {
        exportNotice: watermarkText,
        isWatermarkDraft,
        exportedAt: new Date().toISOString(),
        exportedBy: params.actorName || 'CA360 Operator',
        workingPaper: wp,
        calculationTraces: linkedTraces,
        exceptions: linkedExceptions,
      },
      null,
      2
    );
    const buf = Buffer.from(jsonPayload, 'utf-8');
    return {
      workingPaperId: wp.id,
      clientCode: wp.clientCode,
      fy: wp.fy,
      format: 'json',
      approvalStage: wp.approvalStage,
      isWatermarkDraft,
      watermarkText,
      fileName: `${safeBaseName}.json`,
      mimeType: 'application/json',
      base64Content: buf.toString('base64'),
      byteLength: buf.byteLength,
    };
  }

  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      ['TAXMASTER PRO / CA360 ENTERPRISE — AI AUDIT & COMPLIANCE WORKING PAPER'],
      ['RELEASE STAMP', watermarkText],
      ['Working Paper ID', wp.id],
      ['Assignment ID', wp.assignmentId],
      ['Client Code', wp.clientCode],
      ['Financial / Tax Year', wp.fy],
      ['Department', wp.department],
      ['Governing Statute', wp.governingAct],
      ['Current Approval Stage', wp.approvalStage],
      ['Prepared By', wp.preparedBy],
      ['Quality Checked By (Stage 2)', wp.qualityCheckedBy || 'Pending'],
      ['Professional Review (Stage 3)', wp.reviewedBy || 'Pending'],
      ['Partner Sign-Off (Stage 4)', wp.authorizedBy || 'Pending'],
      ['Findings Summary', wp.findingsSummary],
      ['Conclusion', wp.conclusion],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary_SignOff');

    const procRows = [
      ['#', 'Audit / Compliance Procedure Performed'],
      ...wp.proceduresPerformed.map((p, i) => [i + 1, p]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(procRows), 'Procedures');

    const tableRows: Array<Array<string | number>> = [];
    wp.sections.forEach((sec) => {
      tableRows.push([sec.heading, sec.narrative]);
      if (sec.tableHeaders) tableRows.push(sec.tableHeaders);
      if (sec.tableRows) sec.tableRows.forEach((r) => tableRows.push(r));
      tableRows.push([]);
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet(tableRows.length ? tableRows : [['No tabular breakdowns attached']]),
      'Schedules'
    );

    const traceRows = [
      ['Trace ID', 'Metric Key', 'Metric Label', 'Statutory Provision', 'Formula', 'Final Value', 'QC Validated'],
      ...linkedTraces.map((t) => [
        t.id,
        t.metricKey,
        t.metricLabel,
        t.statutoryProvision,
        t.formulaDescription,
        String(t.finalValue),
        t.validatedByQualityControl ? 'YES' : 'NO',
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(traceRows), 'Calc_Traces');

    const exRows = [
      ['Exception ID', 'Risk', 'Title', 'Exposure INR', 'Statutory Ref', 'Status', 'Recommended Action'],
      ...linkedExceptions.map((e) => [
        e.id,
        e.riskLevel,
        e.title,
        e.exposureAmount,
        e.statutoryProvision,
        e.resolutionStatus,
        e.recommendedAction,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(exRows), 'Exceptions');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    return {
      workingPaperId: wp.id,
      clientCode: wp.clientCode,
      fy: wp.fy,
      format: 'xlsx',
      approvalStage: wp.approvalStage,
      isWatermarkDraft,
      watermarkText,
      fileName: `${safeBaseName}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64Content: buf.toString('base64'),
      byteLength: buf.byteLength,
    };
  }

  // Real OOXML .docx built with JSZip
  const paragraphs: string[] = [
    paragraphXml(watermarkText, {
      bold: true,
      sizeHalfPt: 22,
      colorHex: isWatermarkDraft ? 'B91C1C' : '047857',
    }),
    paragraphXml(wp.title, { bold: true, sizeHalfPt: 28, colorHex: '0F2145' }),
    paragraphXml(
      `Client: ${wp.clientCode} | FY: ${wp.fy} | Statute: ${wp.governingAct} | Stage: ${wp.approvalStage} | ID: ${wp.id}`,
      { sizeHalfPt: 18, colorHex: '475569' }
    ),
    paragraphXml(' '),
    paragraphXml('1. Findings & Executive Conclusion', { bold: true, sizeHalfPt: 24, colorHex: '0F2145' }),
    paragraphXml(wp.findingsSummary, { sizeHalfPt: 20 }),
    paragraphXml(`Conclusion: ${wp.conclusion}`, { bold: true, sizeHalfPt: 20 }),
    paragraphXml(' '),
    paragraphXml('2. Procedures Performed', { bold: true, sizeHalfPt: 24, colorHex: '0F2145' }),
    ...wp.proceduresPerformed.map((p, idx) => paragraphXml(`${idx + 1}. ${p}`, { sizeHalfPt: 20 })),
  ];

  if (wp.sections.length > 0) {
    paragraphs.push(paragraphXml(' '));
    paragraphs.push(paragraphXml('3. Schedules & Analytical Tables', { bold: true, sizeHalfPt: 24, colorHex: '0F2145' }));
    wp.sections.forEach((sec) => {
      paragraphs.push(paragraphXml(sec.heading, { bold: true, sizeHalfPt: 22 }));
      if (sec.narrative) paragraphs.push(paragraphXml(sec.narrative, { sizeHalfPt: 19 }));
      if (sec.tableHeaders) paragraphs.push(paragraphXml(sec.tableHeaders.join('  |  '), { bold: true, sizeHalfPt: 18 }));
      if (sec.tableRows) {
        sec.tableRows.slice(0, 60).forEach((row) => {
          paragraphs.push(paragraphXml(row.map((c) => String(c)).join('  |  '), { sizeHalfPt: 18 }));
        });
      }
    });
  }

  paragraphs.push(paragraphXml(' '));
  paragraphs.push(paragraphXml(`4. Deterministic Calculation Traces (${linkedTraces.length})`, { bold: true, sizeHalfPt: 24, colorHex: '0F2145' }));
  linkedTraces.forEach((t) => {
    paragraphs.push(
      paragraphXml(
        `• ${t.metricLabel} = ${t.finalValue} [${t.statutoryProvision}] (${t.formulaDescription})`,
        { sizeHalfPt: 19 }
      )
    );
  });

  if (linkedExceptions.length > 0) {
    paragraphs.push(paragraphXml(' '));
    paragraphs.push(paragraphXml(`5. Flagged Audit Exceptions (${linkedExceptions.length})`, { bold: true, sizeHalfPt: 24, colorHex: '881337' }));
    linkedExceptions.forEach((e) => {
      paragraphs.push(
        paragraphXml(
          `[${e.riskLevel}] ${e.title} — Exposure ₹${e.exposureAmount.toLocaleString('en-IN')} | ${e.description}`,
          { sizeHalfPt: 19 }
        )
      );
    });
  }

  paragraphs.push(paragraphXml(' '));
  paragraphs.push(
    paragraphXml(
      `Sign-Off Governance: Prepared="${wp.preparedBy}" | QC="${wp.qualityCheckedBy || 'Pending'}" | Reviewed="${wp.reviewedBy || 'Pending'}" | Authorized="${wp.authorizedBy || 'Pending'}"`,
      { sizeHalfPt: 18, colorHex: '334155' }
    )
  );

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr/>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);
  const docxBuf = await zip.generateAsync({ type: 'nodebuffer' });

  return {
    workingPaperId: wp.id,
    clientCode: wp.clientCode,
    fy: wp.fy,
    format: 'docx',
    approvalStage: wp.approvalStage,
    isWatermarkDraft,
    watermarkText,
    fileName: `${safeBaseName}.docx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    base64Content: docxBuf.toString('base64'),
    byteLength: docxBuf.byteLength,
  };
}
