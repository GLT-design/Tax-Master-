import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import { TdsInvoiceRecord } from '../types';

function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSingleWorkingPaperPdf(inv: TdsInvoiceRecord, firmName = 'TAXMASTER PRO'): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const wp = inv.workingPaper;
  const st = inv.statutoryResult;
  const ext = inv.effectiveExtraction;

  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 26, 210, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(`TDS Invoice Statutory Working Paper (${wp.workingPaperRef})`, 12, 12);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${firmName} | ${inv.clientCode} - ${inv.clientName} | ${st.governingActLabel}`, 12, 19);

  let y = 34;
  const checkPage = (needed = 14) => {
    if (y + needed > 282) {
      doc.addPage();
      y = 16;
    }
  };

  const addSectionHeader = (title: string) => {
    checkPage(16);
    doc.setFillColor(241, 245, 249);
    doc.rect(12, y - 4, 186, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 33, 69);
    doc.text(title, 14, y + 0.5);
    y += 7;
  };

  const addKeyValues = (record: Record<string, string | number>) => {
    doc.setFontSize(8.2);
    for (const [k, v] of Object.entries(record)) {
      checkPage(6);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(`${k}:`, 14, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      const valLines = doc.splitTextToSize(String(v ?? '—'), 112);
      doc.text(valLines, 82, y);
      y += Math.max(5.5, valLines.length * 4.5);
    }
    y += 2;
  };

  addSectionHeader('Part A: Client, Source Document & Trigger Date Identity');
  addKeyValues(wp.partA_ClientAndInvoiceIdentity);

  addSectionHeader('Part B: Payee Profile, PAN & Statutory Certificates');
  addKeyValues(wp.partB_PayeeProfileAndComplianceStatus);

  addSectionHeader('Part C: Extracted Invoice Value Breakup (INR)');
  addKeyValues(wp.partC_ExtractedInvoiceBreakup);

  addSectionHeader('Part D: Classification Reasoning & Rejected Alternatives');
  addKeyValues({
    'Selected Nature': wp.partD_TransactionClassificationReasoning.selectedNature,
    'Act & Section': wp.partD_TransactionClassificationReasoning.selectedActAndSection,
    'Classification Summary': wp.partD_TransactionClassificationReasoning.aiReasoning,
  });

  addSectionHeader('Part E: Threshold & Annual Aggregate Check');
  addKeyValues(wp.partE_ThresholdAndPriorAggregateCheck);

  addSectionHeader('Part F: 12-Step Statutory TDS Calculation Breakdown');
  for (const step of wp.partF_TdsCalculationBreakdown) {
    checkPage(8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${step.stepNo}. ${step.label}`, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(String(step.formulaOrRule).slice(0, 60), 75, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 33, 69);
    doc.text(String(step.valueDisplay).slice(0, 42), 148, y);
    y += 5.5;
  }
  y += 2;

  addSectionHeader('Part G & H: Compliance Schedule, Review Status & Sign-off');
  addKeyValues({
    ...wp.partG_ComplianceScheduleAndRegisterImpact,
    'Workflow Status': `${inv.status} (Confidence: ${ext.confidenceScore}%)`,
    'Reviewed / Approved By': inv.approvedBy || inv.reviewedBy || 'Pending CA Sign-off',
    'Review Notes': inv.reviewNotes || '—',
  });

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const disc = doc.splitTextToSize(wp.partH_ReviewerSignOffAuditNotes.disclaimer, 184);
  checkPage(12);
  doc.text(disc, 14, y + 3);

  doc.save(`${wp.workingPaperRef}_${(ext.invoiceNumber || inv.docId).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
}

export function exportTdsInvoiceRegisterExcel(
  invoices: TdsInvoiceRecord[],
  scopeLabel = 'All_Clients'
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Full Invoice & Statutory Register
  const registerRows = invoices.map((inv) => {
    const ext = inv.effectiveExtraction;
    const st = inv.statutoryResult;
    return {
      Doc_ID: inv.docId,
      Original_File: inv.originalFileName,
      Client_Code: inv.clientCode,
      Client_Name: inv.clientName,
      FY: st.fy,
      Tax_Year: st.taxYear,
      Quarter: st.returnQuarter,
      Governing_Act: st.governingActLabel,
      Event_Date: st.eventDateUsed,
      Event_Date_Basis: st.eventDateBasis,
      Invoice_No: ext.invoiceNumber,
      Invoice_Date: ext.invoiceDate,
      Credit_Date: ext.accountingCreditDate,
      Payment_Date: ext.paymentDate,
      Payee_Name: ext.payeeName,
      Payee_PAN: ext.payeePan || 'NOT AVAILABLE',
      Payee_Category: ext.payeeCategory,
      Residential_Status: ext.payeeResidentialStatus,
      Nature_of_Payment: st.natureOfPaymentLabel,
      Section_Applied: st.sectionCode,
      Return_Form: st.returnForm,
      Applicability_Outcome: st.applicabilityOutcome,
      Gross_Invoice_INR: st.grossInvoiceTotal,
      GST_Excluded_INR: st.gstExcludedAmount,
      Reimbursement_Excluded_INR: st.reimbursementExcludedAmount,
      Taxable_Base_INR: st.netTaxableBaseForTds,
      Prior_FY_Aggregate_INR: st.priorAggregateInFy,
      Cumulative_FY_INR: st.cumulativeAmountInFy,
      Threshold_Crossed: st.thresholdCrossed ? 'YES' : 'NO',
      Effective_Rate_Pct: st.totalEffectiveRatePct,
      TDS_Base_INR: st.tdsBaseAmount,
      Surcharge_INR: st.surchargeAmount,
      Cess_INR: st.cessAmount,
      Total_TDS_Deductible_INR: st.totalTdsDeductible,
      Net_Payable_INR: st.netPayableAfterTds,
      Deposit_Due_Date: st.depositDueDate,
      Return_Due_Date: st.returnDueDate,
      Workflow_Status: inv.status,
      AI_Confidence_Pct: ext.confidenceScore,
      Verified_By: inv.approvedBy || inv.reviewedBy || '',
      Exported_To_Filing: inv.exportedToFilingId || '',
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(registerRows), 'Invoice_TDS_Register');

  // Sheet 2: Deductee-wise Aggregated Summary
  const dedMap = new Map<string, any>();
  for (const inv of invoices) {
    const ext = inv.effectiveExtraction;
    const st = inv.statutoryResult;
    const key = `${inv.clientCode}|${ext.payeePan || ext.payeeName || inv.docId}|${st.sectionCode}`;
    const cur = dedMap.get(key) || {
      Client_Code: inv.clientCode,
      Payee_Name: ext.payeeName || 'Unknown',
      Payee_PAN: ext.payeePan || 'NOT AVAILABLE',
      Category: ext.payeeCategory,
      Section: st.sectionCode,
      Return_Form: st.returnForm,
      Invoice_Count: 0,
      Total_Gross_INR: 0,
      Total_GST_Excluded_INR: 0,
      Total_Taxable_Base_INR: 0,
      Total_TDS_Deducted_INR: 0,
      Total_Net_Payable_INR: 0,
    };
    cur.Invoice_Count += 1;
    cur.Total_Gross_INR += st.grossInvoiceTotal;
    cur.Total_GST_Excluded_INR += st.gstExcludedAmount;
    cur.Total_Taxable_Base_INR += st.netTaxableBaseForTds;
    cur.Total_TDS_Deducted_INR += st.totalTdsDeductible;
    cur.Total_Net_Payable_INR += st.netPayableAfterTds;
    dedMap.set(key, cur);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Array.from(dedMap.values())), 'Deductee_Summary');

  // Sheet 3: Section-wise & Act-wise Summary
  const secMap = new Map<string, any>();
  for (const inv of invoices) {
    const st = inv.statutoryResult;
    const key = `${st.governingActLabel}|${st.sectionCode}`;
    const cur = secMap.get(key) || {
      Governing_Act: st.governingActLabel,
      Section: st.sectionCode,
      Return_Form: st.returnForm,
      Invoices: 0,
      Taxable_Base_INR: 0,
      Total_TDS_INR: 0,
    };
    cur.Invoices += 1;
    cur.Taxable_Base_INR += st.netTaxableBaseForTds;
    cur.Total_TDS_INR += st.totalTdsDeductible;
    secMap.set(key, cur);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Array.from(secMap.values())), 'Section_Summary');

  // Sheet 4: Not-Applicable / Threshold-Not-Crossed / Review Queue
  const nonAppRows = invoices
    .filter((i) => i.applicabilityOutcome !== 'TDS Applicable')
    .map((inv) => ({
      Doc_ID: inv.docId,
      File: inv.originalFileName,
      Payee: inv.effectiveExtraction.payeeName,
      Outcome: inv.applicabilityOutcome,
      Section: inv.statutoryResult.sectionCode,
      Reason: inv.statutoryResult.notApplicableOrReviewReason || inv.statutoryResult.thresholdCheckReason,
      Status: inv.status,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(nonAppRows), 'NonApplicable_And_Review');

  // Sheet 5: Audit Trail
  const auditRows = invoices.flatMap((inv) =>
    (inv.auditEvents || []).map((ev) => ({
      Doc_ID: inv.docId,
      File: inv.originalFileName,
      Timestamp: ev.timestamp,
      Actor: ev.actorName,
      Role: ev.actorRole,
      Action: ev.action,
      Summary: ev.summary,
    }))
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(auditRows), 'Audit_Trail');

  XLSX.writeFile(wb, `TDS_Invoice_Workbook_${scopeLabel.replace(/[^A-Za-z0-9_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportTdsInvoiceCsv(invoices: TdsInvoiceRecord[], fileName = 'tds_invoice_register.csv'): void {
  const headers = [
    'Doc_ID',
    'Original_File',
    'Client_Code',
    'FY',
    'Quarter',
    'Governing_Act',
    'Event_Date',
    'Invoice_No',
    'Payee_Name',
    'Payee_PAN',
    'Section',
    'Outcome',
    'Taxable_Base_INR',
    'GST_Excluded_INR',
    'Effective_Rate_Pct',
    'Total_TDS_INR',
    'Net_Payable_INR',
    'Deposit_Due_Date',
    'Status',
  ];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.join(','),
    ...invoices.map((i) =>
      [
        i.docId,
        i.originalFileName,
        i.clientCode,
        i.statutoryResult.fy,
        i.statutoryResult.returnQuarter,
        i.statutoryResult.governingActLabel,
        i.statutoryResult.eventDateUsed,
        i.effectiveExtraction.invoiceNumber,
        i.effectiveExtraction.payeeName,
        i.effectiveExtraction.payeePan || 'NOT AVAILABLE',
        i.statutoryResult.sectionCode,
        i.applicabilityOutcome,
        i.statutoryResult.netTaxableBaseForTds,
        i.statutoryResult.gstExcludedAmount,
        i.statutoryResult.totalEffectiveRatePct,
        i.statutoryResult.totalTdsDeductible,
        i.statutoryResult.netPayableAfterTds,
        i.statutoryResult.depositDueDate,
        i.status,
      ]
        .map(esc)
        .join(',')
    ),
  ];
  triggerBlobDownload(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }), fileName);
}

export function exportTdsInvoiceJson(invoices: TdsInvoiceRecord[], fileName = 'tds_invoice_analysis.json'): void {
  const payload = JSON.stringify(invoices, null, 2);
  triggerBlobDownload(new Blob([payload], { type: 'application/json' }), fileName);
}

export function exportSummaryRegisterPdf(invoices: TdsInvoiceRecord[], firmName = 'TAXMASTER PRO'): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`${firmName} — Deductee & Invoice-wise TDS Statutory Register`, 10, 12);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Generated: ${new Date().toLocaleString()} | Records: ${invoices.length}`, 215, 12);

  let y = 28;
  const cols = ['Doc ID', 'Vendor / Payee', 'PAN', 'Inv #', 'Event Date', 'Act / Sec', 'Base (Rs)', 'Rate', 'TDS (Rs)', 'Status'];
  const xPos = [10, 34, 86, 114, 140, 166, 204, 232, 248, 270];

  doc.setFillColor(241, 245, 249);
  doc.rect(10, y - 4, 277, 7, 'F');
  doc.setTextColor(15, 33, 69);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  cols.forEach((c, idx) => doc.text(c, xPos[idx], y));
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  for (const inv of invoices) {
    if (y > 192) {
      doc.addPage();
      y = 18;
    }
    const vals = [
      inv.docId.slice(0, 12),
      (inv.effectiveExtraction.payeeName || inv.originalFileName).slice(0, 24),
      inv.effectiveExtraction.payeePan || 'NO-PAN',
      (inv.effectiveExtraction.invoiceNumber || '—').slice(0, 12),
      inv.statutoryResult.eventDateUsed || '—',
      `${inv.statutoryResult.applicableAct === 'ACT_2025' ? '2025' : '1961'}:${inv.statutoryResult.sectionCode}`.slice(0, 20),
      Math.round(inv.statutoryResult.netTaxableBaseForTds).toLocaleString('en-IN'),
      `${inv.statutoryResult.totalEffectiveRatePct}%`,
      Math.round(inv.statutoryResult.totalTdsDeductible).toLocaleString('en-IN'),
      inv.status.slice(0, 14),
    ];
    vals.forEach((v, idx) => doc.text(v, xPos[idx], y));
    y += 5.5;
  }

  doc.save(`TDS_Invoice_Register_${new Date().toISOString().slice(0, 10)}.pdf`);
}
