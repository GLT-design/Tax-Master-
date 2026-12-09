/**
 * Structured Multi-Page Vector / Tabular PDF Report Exporter (jsPDF)
 * Generates crisp A4 PDFs with repeating headers, footers, page numbers ("Page X of Y"),
 * generation timestamp, challans/interest/234E breakdowns, and totals.
 * Uses pure ASCII "Rs. " for Helvetica font compatibility (no garbled ₹ glyph).
 */

import jsPDF from 'jspdf';
import { AppState, NavTab, QuarterKey } from '../types';
import { ayOf, diff, fmtD, formIdx, isOpen, isOverdue, QK, todayISO } from './tds';

export interface StructuredPdfOptions {
  state: AppState;
  reportType: NavTab;
  quarterFilter?: QuarterKey | 'all';
  showCredentials?: boolean;
}

const fmtRs = (v: number | string | undefined): string => {
  const n = Number(String(v ?? '0').replace(/,/g, '')) || 0;
  return `Rs. ${n.toLocaleString('en-IN')}`;
};

export function generateStructuredPdfReport(opts: StructuredPdfOptions): string {
  const { state, reportType, quarterFilter = 'all', showCredentials = false } = opts;
  const { firm, signer, deductors, records, ui } = state;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const usableW = pageW - margin * 2;
  let y = 16;

  const clientObj = deductors.find((d) => d.code === ui.client);
  const generatedStamp = new Date().toLocaleString('en-IN');
  const subtitle = state.appSettings?.pdfHeaderSubtitle || 'TAXMASTER PRO · Statutory Compliance Dossier';

  const titles: Record<NavTab, string> = {
    home: 'EXECUTIVE COMPLIANCE & DSC STATUS REPORT',
    notifications: 'UPCOMING DEADLINES & OVERDUE ALERT REPORT',
    firm: 'PRACTICE FIRM & AUTHORIZED SIGNATORY PROFILE',
    deductors: 'CLIENT / DEDUCTOR DIRECTORY REGISTER',
    filing: 'TDS / TCS QUARTERLY FILING REGISTER & CHALLAN SUMMARY',
    documents: 'DOCUMENTS, FORM 26AS RECONCILIATION & NOTICES',
    summary: 'CLIENT-WISE COMPLETE COMPLIANCE DOSSIER',
    overview: 'ANNUAL COMPLIANCE MATRIX & CLIENT COMPLETION',
    gst: 'GST SUITE RETURNS & GSTR-2B ITC RECONCILIATION',
    incometax: 'INCOME TAX RETURNS (ITR) & TAX COMPUTATION SUMMARY',
    audit: 'TAX AUDIT (FORM 3CD), MSME 43B(h) & UDIN REGISTER',
    practice: 'ROC / MCA FILINGS, DSC TOKENS & FEE BILLING',
    connect: 'CLIENT CONNECT & ADVISORY DISPATCH LOG',
  };

  const drawPageHeader = () => {
    doc.setFillColor(9, 19, 38); // #091326 Burgundy
    doc.rect(0, 0, pageW, 18, 'F');
    doc.setFillColor(212, 175, 55); // #d4af37 Gold
    doc.rect(0, 18, pageW, 1.2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(firm.name || 'TAXMASTER PRO PRACTICE', margin, 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(253, 230, 138);
    doc.text(subtitle, margin, 13.5);

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text(`FY ${ui.fy} (AY ${ayOf(ui.fy)}) | ${ui.ty}`, pageW - margin, 8, { align: 'right' });
    doc.text(clientObj ? `Client: ${clientObj.code} - ${clientObj.name.slice(0, 26)}` : 'Scope: All Clients', pageW - margin, 13.5, { align: 'right' });
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      drawPageHeader();
      y = 24;
    }
  };

  const drawSectionHeading = (text: string) => {
    ensureSpace(12);
    doc.setFillColor(244, 246, 250);
    doc.rect(margin, y, usableW, 6.5, 'F');
    doc.setDrawColor(15, 33, 69);
    doc.setLineWidth(0.6);
    doc.line(margin, y, margin, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 33, 69);
    doc.text(text, margin + 3, y + 4.5);
    y += 9;
  };

  const drawTable = (headers: string[], colWidths: number[], rows: string[][]) => {
    const rowH = 6.2;
    const drawTableHead = () => {
      ensureSpace(rowH + 4);
      doc.setFillColor(15, 33, 69);
      doc.rect(margin, y, usableW, rowH, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      let x = margin + 1.5;
      headers.forEach((h, idx) => {
        doc.text(h, x, y + 4.2, { maxWidth: Math.max(8, colWidths[idx] - 2.5) });
        x += colWidths[idx];
      });
      y += rowH;
    };

    drawTableHead();
    rows.forEach((row, rIdx) => {
      if (y + rowH > pageH - 18) {
        doc.addPage();
        drawPageHeader();
        y = 24;
        drawTableHead();
      }
      if (rIdx % 2 === 1) {
        doc.setFillColor(250, 250, 249);
        doc.rect(margin, y, usableW, rowH, 'F');
      }
      doc.setDrawColor(231, 229, 228);
      doc.setLineWidth(0.2);
      doc.line(margin, y + rowH, margin + usableW, y + rowH);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(41, 37, 36);
      let x = margin + 1.5;
      row.forEach((cell, cIdx) => {
        const txt = String(cell ?? '-').slice(0, 48);
        doc.text(txt, x, y + 4.2, { maxWidth: Math.max(8, colWidths[cIdx] - 2.5) });
        x += colWidths[cIdx];
      });
      y += rowH;
    });
    y += 4;
  };

  // Start Page 1
  drawPageHeader();
  y = 24;

  // Main Report Title Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 33, 69);
  doc.text(titles[reportType] || 'STATUTORY COMPLIANCE REPORT', margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(87, 83, 78);
  doc.text(`Generated: ${generatedStamp}  |  Firm Email: ${firm.email || '-'}  |  FRN: ${firm.frn || '-'}`, margin, y);
  y += 6;

  const fyRecords = records.filter(
    (r) =>
      r.fy === ui.fy &&
      (!ui.client || r.code === ui.client) &&
      (reportType !== 'filing' || quarterFilter === 'all' || r.q === quarterFilter)
  );

  // Render content cleanly by report type
  if (reportType === 'filing' || reportType === 'home' || reportType === 'summary' || reportType === 'overview') {
    const filedCnt = fyRecords.filter((r) => r.status === 'Filed').length;
    const openCnt = fyRecords.filter(isOpen).length;
    const odCnt = fyRecords.filter(isOverdue).length;
    const totDeducted = fyRecords.reduce((s, r) => s + (Number(String(r.x?.amt || '0').replace(/,/g, '')) || 0), 0);
    const totLateFee = fyRecords.reduce((s, r) => s + (Number(String(r.x?.fee || r.x?.fee234e || '0').replace(/,/g, '')) || 0), 0);
    const totInterest = fyRecords.reduce((s, r) => s + (Number(String(r.x?.interest201 || '0').replace(/,/g, '')) || 0), 0);

    drawSectionHeading('1. Executive Compliance Summary');
    drawTable(
      ['Metric', 'Count / Amount', 'Metric', 'Count / Amount'],
      [48, 45, 48, 45],
      [
        ['Total Applicable Filings', String(fyRecords.length), 'Total TDS Deducted', fmtRs(totDeducted)],
        ['Returns Filed', String(filedCnt), 'Sec 234E Late Fees Logged', fmtRs(totLateFee)],
        ['Pending / In Progress', String(openCnt), 'Sec 201(1A) Interest Logged', fmtRs(totInterest)],
        ['Overdue Returns', String(odCnt), 'Active Entities / Clients', String(deductors.length)],
      ]
    );

    drawSectionHeading(`2. Filing Register (${quarterFilter === 'all' ? 'Q1 to Q4' : quarterFilter} · FY ${ui.fy})`);
    const sorted = [...fyRecords].sort(
      (a, b) => formIdx(a.form) - formIdx(b.form) || QK.indexOf(a.q) - QK.indexOf(b.q) || a.code.localeCompare(b.code)
    );
    const rows = sorted.map((r) => {
      const d = deductors.find((x) => x.code === r.code);
      const delayDays =
        r.filed && r.due
          ? diff(r.filed, r.due)
          : isOverdue(r) && r.due
          ? diff(todayISO(), r.due)
          : 0;
      const delayText = delayDays > 0 ? `+${delayDays}d` : r.status === 'Filed' ? 'On time' : '-';
      return [
        `${r.code} ${d?.short || ''}`,
        `${r.q} ${r.form.split(' ')[0]}`,
        fmtD(r.due) || '-',
        fmtD(r.filed) || '-',
        delayText,
        r.status,
        r.ack || r.x?.challanNo || '-',
        fmtRs(r.x?.amt || 0),
      ];
    });
    drawTable(
      ['Client', 'Qtr/Form', 'Due Date', 'Filed On', 'Delay', 'Status', 'Ack / Challan', 'TDS Amt'],
      [28, 22, 21, 21, 14, 24, 32, 24],
      rows.length ? rows : [['-', '-', '-', '-', '-', 'No filing records found', '-', '-']]
    );

    // Challan breakdown if present
    const challanRows: string[][] = [];
    sorted.forEach((r) => {
      (r.challans || []).forEach((ch) => {
        challanRows.push([
          r.code,
          r.q,
          ch.section,
          ch.bsr || '-',
          ch.challanNo || '-',
          fmtD(ch.date) || '-',
          fmtRs(ch.tdsAmt || 0),
          fmtRs(Number(ch.interest || 0) + Number(ch.fee234e || 0)),
        ]);
      });
    });
    if (challanRows.length > 0) {
      drawSectionHeading('3. Challan Payment & Statutory Charge Breakdown');
      drawTable(
        ['Client', 'Qtr', 'Sec', 'BSR Code', 'Challan No', 'Date', 'TDS Deposit', 'Int/234E'],
        [20, 12, 18, 24, 28, 24, 30, 30],
        challanRows
      );
    }
  } else if (reportType === 'notifications') {
    const overdue = fyRecords.filter((r) => isOpen(r) && r.due && r.due < todayISO());
    const upcoming = fyRecords.filter((r) => isOpen(r) && r.due && r.due >= todayISO() && diff(r.due, todayISO()) <= 15);
    drawSectionHeading('Critical Overdue & Approaching Due Date Filings');
    const combined = [...overdue, ...upcoming];
    drawTable(
      ['Client', 'Qtr', 'Form', 'Due Date', 'Variance', 'Status', 'Remarks'],
      [26, 12, 26, 24, 26, 26, 46],
      combined.length
        ? combined.map((r) => {
            const dl = diff(r.due, todayISO());
            return [r.code, r.q, r.form, fmtD(r.due), dl < 0 ? `Overdue ${Math.abs(dl)}d` : `In ${dl}d`, r.status, r.remarks || '-'];
          })
        : [['-', '-', '-', '-', '-', 'No urgent filings', '-']]
    );
  } else if (reportType === 'deductors') {
    drawSectionHeading('Client / Deductor Master Directory');
    drawTable(
      ['Code', 'Entity Name', 'TAN', 'PAN', 'GSTIN', 'Auth Signatory', showCredentials ? 'TRACES/e-File' : 'Email'],
      [14, 42, 23, 23, 30, 26, 28],
      deductors.map((d) => [
        d.code,
        d.name,
        d.tan || '-',
        d.pan || '-',
        d.gstin || '-',
        d.rpName || '-',
        showCredentials ? `${d.eUser || '-'} / ${d.tUser || '-'}` : d.email || '-',
      ])
    );
  } else if (reportType === 'gst') {
    const fyGst = (state.gstReturns || []).filter((g) => g.fy === ui.fy && (!ui.client || g.code === ui.client));
    drawSectionHeading('1. GST Return Filing Register');
    drawTable(
      ['Client', 'GSTIN', 'Period', 'Return', 'Taxable Val', 'Output Tax', 'ITC Claimed', 'Status'],
      [16, 30, 20, 20, 26, 24, 24, 26],
      fyGst.length
        ? fyGst.map((g) => [g.code, g.gstin || '-', g.period, g.returnType, fmtRs(g.taxableValue), fmtRs(g.outputTax), fmtRs(g.itcClaimed), g.status])
        : [['-', '-', '-', '-', '-', '-', 'No GST returns logged', '-']]
    );
    const fy2b = (state.gstRecon || []).filter((g) => g.fy === ui.fy && (!ui.client || g.code === ui.client));
    if (fy2b.length > 0) {
      drawSectionHeading('2. GSTR-2B vs Purchase Books ITC Reconciliation');
      drawTable(
        ['Client', 'Supplier GSTIN', 'Invoice', 'Books ITC', '2B ITC', 'Variance', 'Status'],
        [16, 34, 28, 24, 24, 24, 36],
        fy2b.map((x) => [x.code, x.supplierGstin || '-', x.invoiceNo || '-', fmtRs(x.booksItc), fmtRs(x.gstr2bItc), fmtRs(x.booksItc - x.gstr2bItc), x.status])
      );
    }
  } else if (reportType === 'incometax') {
    const fyItr = (state.itrFilings || []).filter((i) => i.fy === ui.fy && (!ui.client || i.code === ui.client));
    drawSectionHeading('1. Income Tax Return (ITR) Filing Status');
    drawTable(
      ['Client', 'PAN', 'Form', 'Regime', 'Total Income', 'Tax Payable', 'Credits', 'Status'],
      [16, 24, 16, 26, 26, 24, 24, 30],
      fyItr.length
        ? fyItr.map((i) => [i.code, i.pan || '-', i.itrForm, i.regime.replace(' (115BAC)', ''), fmtRs(i.totalIncome), fmtRs(i.taxPayable), fmtRs(i.tdsAdvancePaid), i.status])
        : [['-', '-', '-', '-', '-', '-', 'No ITR filings logged', '-']]
    );
    const fyComps = (state.taxComputations || []).filter((c) => c.fy === ui.fy && (!ui.client || c.code === ui.client));
    if (fyComps.length > 0) {
      drawSectionHeading('2. Tax Computation Comparison (Old vs New Regime)');
      drawTable(
        ['Client', 'Assessee', 'Gross Income', 'Old Tax', 'New Tax', 'Recommended', 'Saving'],
        [16, 40, 28, 26, 26, 24, 26],
        fyComps.map((c) => {
          const g = c.salaryIncome + c.housePropertyIncome + c.businessIncome + c.capitalGains + c.otherSources;
          return [c.code, c.assesseeName, fmtRs(g), fmtRs(c.oldRegimeTax), fmtRs(c.newRegimeTax), c.recommendedRegime, fmtRs(Math.abs(c.oldRegimeTax - c.newRegimeTax))];
        })
      );
    }
  } else {
    // Generic fallback table for documents, audit, practice, connect, firm
    drawSectionHeading(`Compliance Records Snapshot (${reportType.toUpperCase()})`);
    const summaryRows: string[][] = [
      ['Deductors / Clients', String(deductors.length)],
      ['TDS/TCS Returns (Current FY)', String(fyRecords.length)],
      ['Documents in Vault', String((state.documents || []).length)],
      ['26AS / AIS Recon Items', String((state.reconItems || []).length)],
      ['Statutory Notices', String((state.notices || []).length)],
      ['Tax Audit Clauses (3CD)', String((state.auditClauses || []).length)],
      ['MSME 43B(h) Entries', String((state.msmeEntries || []).length)],
      ['UDIN Entries', String((state.udinRegister || []).length)],
      ['ROC Filings', String((state.rocFilings || []).length)],
      ['DSC Tokens Registered', String((state.dscTokens || []).length)],
    ];
    drawTable(['Module', 'Total Records Logged'], [120, 66], summaryRows);
  }

  // Signature block on final page
  if (state.appSettings?.pdfIncludeSignatureBlock !== false) {
    ensureSpace(26);
    y += 4;
    doc.setDrawColor(212, 175, 55);
    doc.line(margin, y, margin + usableW, y);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(9, 19, 38);
    doc.text(`For ${firm.name || 'Practice Signatory'}`, pageW - margin, y, { align: 'right' });
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(68, 64, 60);
    doc.text(`${signer.name || 'Authorized Signatory'} (${signer.designation || 'Partner'})`, pageW - margin, y, { align: 'right' });
    if (signer.regNo) {
      y += 4;
      doc.text(`${signer.regLabel || 'Reg. No.'}: ${signer.regNo}`, pageW - margin, y, { align: 'right' });
    }
  }

  // Stamp repeating Page X of Y footer across every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(214, 211, 209);
    doc.setLineWidth(0.3);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 113, 108);
    doc.text(`${firm.name || 'TAXMASTER PRO'} · Confidential Statutory Report`, margin, pageH - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 7.5, { align: 'right' });
  }

  const clientSuffix = clientObj ? `_${clientObj.code}` : '';
  const qSuffix = reportType === 'filing' && quarterFilter !== 'all' ? `_${quarterFilter}` : '';
  const filename = `TAXMASTER_${reportType.toUpperCase()}_FY${ui.fy}${clientSuffix}${qSuffix}_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}
