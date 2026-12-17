/**
 * Multi-Format Export Suite for TaxMaster Pro Master Working & Compliance Engine
 * Supports: PDF (jsPDF Landscape A4 Page 1 + Page 2), JPEG (Pure Canvas 2D),
 * Excel (.xlsx multi-sheet), JSON, and CSV.
 */

import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import {
  EVIDENCE_CHECKLIST_ITEMS,
  MasterTaxWorkbookResult,
  TraceableLineRow,
} from './masterTaxWorkbookEngine';
import { exportMasterTaxWorkbookExcelJS } from './taxWorkbookReferenceCatalog';

const safeAscii = (s: string | undefined | null): string =>
  String(s ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/•/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const fmtInrAscii = (amt: number | null | undefined): string => {
  if (amt === null || amt === undefined) return '';
  const abs = Math.abs(Math.round(amt));
  const formatted = abs.toLocaleString('en-IN');
  return amt < 0 ? `(${formatted})` : formatted;
};

const fmtInrSymbol = (amt: number | null | undefined): string => {
  if (amt === null || amt === undefined) return '';
  const abs = Math.abs(Math.round(amt));
  const formatted = abs.toLocaleString('en-IN');
  return amt < 0 ? `(Rs. ${formatted})` : `Rs. ${formatted}`;
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ========================= 1. PDF EXPORT (PAGE 1 + PAGE 2) ========================= */

export function exportMasterWorkbookAsPdf(wb: MasterTaxWorkbookResult): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const margin = 8;

  const drawBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    rows: TraceableLineRow[],
    showAmountHeader = true
  ) => {
    doc.setDrawColor(115, 145, 180);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

    // Title Bar
    doc.setFillColor(11, 50, 102);
    doc.rect(x, y, w, 6.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(safeAscii(title), x + w / 2, y + 4.3, { align: 'center' });

    let curY = y + 6.2;
    if (showAmountHeader) {
      doc.setFillColor(232, 241, 251);
      doc.rect(x, curY, w, 4.8, 'F');
      doc.setDrawColor(165, 188, 214);
      doc.line(x, curY + 4.8, x + w, curY + 4.8);
      doc.line(x + w - 25, curY, x + w - 25, y + h);
      doc.setTextColor(11, 50, 102);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.text('Particulars', x + w / 2 - 12, curY + 3.4, { align: 'center' });
      doc.text('Amount (Rs.)', x + w - 12.5, curY + 3.4, { align: 'center' });
      curY += 4.8;
    } else {
      doc.line(x + w - 25, curY, x + w - 25, y + h);
    }

    const rowH = Math.min(4.7, (y + h - curY) / Math.max(1, rows.length));
    rows.forEach((r, idx) => {
      const isTotal = r.rowType === 'total';
      const isSub = r.rowType === 'subtotal';
      if (isTotal) {
        doc.setFillColor(219, 234, 254);
        doc.rect(x + 0.2, curY, w - 0.4, rowH, 'F');
      } else if (isSub) {
        doc.setFillColor(238, 245, 252);
        doc.rect(x + 0.2, curY, w - 0.4, rowH, 'F');
      } else if (idx % 2 === 1) {
        doc.setFillColor(248, 251, 255);
        doc.rect(x + 0.2, curY, w - 0.4, rowH, 'F');
      }
      doc.setDrawColor(203, 213, 225);
      doc.line(x, curY + rowH, x + w, curY + rowH);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', isTotal || isSub ? 'bold' : 'normal');
      doc.setFontSize(6.5);
      const labelTxt = r.textValue
        ? `${safeAscii(r.label)}: ${safeAscii(r.textValue)}`
        : safeAscii(r.label);
      doc.text(labelTxt.slice(0, 56), x + 1.5, curY + rowH * 0.68);
      if (r.amount !== null) {
        doc.text(fmtInrAscii(r.amount), x + w - 1.8, curY + rowH * 0.68, { align: 'right' });
      }
      curY += rowH;
    });
  };

  // Top Header Banner (Page 1)
  doc.setFillColor(11, 50, 102);
  doc.rect(margin, margin, pageW - margin * 2, 10, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    'INDIAN INCOME-TAX COMPUTATION - MASTER WORKING | PAGE 1: FIVE HEADS OF INCOME',
    pageW / 2,
    margin + 6.6,
    { align: 'center' }
  );

  // Meta Bar
  const metaY = margin + 11.5;
  const metaH = 14;
  doc.setFillColor(240, 246, 253);
  doc.setDrawColor(135, 165, 200);
  doc.rect(margin, metaY, pageW - margin * 2, metaH, 'FD');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text(`Assessee: ${safeAscii(wb.input.assesseeName)}`, margin + 2, metaY + 4.3);
  doc.text(`PAN: ${safeAscii(wb.input.pan)} | Status: ${safeAscii(wb.input.entityType)}`, margin + 2, metaY + 8.6);
  doc.text(`Recommended ITR: ${wb.recommendedItr}`, margin + 2, metaY + 12.6);

  doc.text(`Year: ${safeAscii(wb.actResolution.yearLabel)}`, margin + 88, metaY + 4.3);
  doc.text(`Residential Status: ${wb.input.residentialStatus}`, margin + 88, metaY + 8.6);
  doc.text(`Accounting Period: ${safeAscii(wb.input.accountingPeriod)}`, margin + 88, metaY + 12.6);

  doc.text(`Applicable Law: ${safeAscii(wb.actResolution.actTitle)}`, margin + 165, metaY + 4.3);
  doc.text(`Rules: ${safeAscii(wb.actResolution.rulesTitle).slice(0, 46)}`, margin + 165, metaY + 8.6);
  doc.text(`Active Regime: ${safeAscii(wb.page2.activeTaxSummary.regimeLabel)}`, margin + 165, metaY + 12.6);

  doc.text(`Prepared By: ${safeAscii(wb.input.preparedBy)}`, margin + 240, metaY + 4.3);
  doc.text(`Reviewed By: ${safeAscii(wb.input.reviewedBy)}`, margin + 240, metaY + 8.6);

  // Row 1 Boxes (3 columns)
  const colGap = 3.5;
  const colW = (pageW - margin * 2 - colGap * 2) / 3;
  const r1Y = metaY + metaH + 2.5;
  const r1H = 66;
  drawBox(margin, r1Y, colW, r1H, '1. SALARY', wb.page1.salaryRows);
  drawBox(margin + colW + colGap, r1Y, colW, r1H, '2. HOUSE PROPERTY', wb.page1.housePropertyRows);
  drawBox(margin + (colW + colGap) * 2, r1Y, colW, r1H, '3. BUSINESS OR PROFESSION', wb.page1.businessRows);

  // Row 2 Boxes (3 columns)
  const r2Y = r1Y + r1H + 2.5;
  const r2H = 66;
  drawBox(margin, r2Y, colW, r2H, '4. CAPITAL GAINS', wb.page1.capitalGainsRows);
  drawBox(margin + colW + colGap, r2Y, colW, r2H, '5. OTHER SOURCES', wb.page1.otherSourcesRows);
  drawBox(
    margin + (colW + colGap) * 2,
    r2Y,
    colW,
    r2H,
    'COMPUTATION OF TOTAL INCOME',
    wb.page1.totalIncomeRows
  );

  // Checklist + Notes Row
  const btmY = r2Y + r2H + 2.5;
  const btmH = 26;
  const leftBtmW = (pageW - margin * 2) * 0.56;
  const rightBtmW = pageW - margin * 2 - leftBtmW - 3.5;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(115, 145, 180);
  doc.roundedRect(margin, btmY, leftBtmW, btmH, 1.5, 1.5, 'FD');
  doc.setFillColor(11, 50, 102);
  doc.rect(margin, btmY, leftBtmW, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(7.5);
  doc.text('KEY CHECKLIST - EVIDENCE & SUPPORTING DOCUMENTS', margin + leftBtmW / 2, btmY + 3.9, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  EVIDENCE_CHECKLIST_ITEMS.slice(0, 12).forEach((item, i) => {
    const col = Math.floor(i / 4);
    const row = i % 4;
    const cx = margin + 2.5 + col * (leftBtmW / 3);
    const cy = btmY + 9.5 + row * 4.2;
    const mark = wb.input.evidenceChecked[item.key] ? '[X]' : '[ ]';
    doc.text(`${mark} ${safeAscii(item.label).slice(0, 27)}`, cx, cy);
  });

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(115, 145, 180);
  doc.roundedRect(margin + leftBtmW + 3.5, btmY, rightBtmW, btmH, 1.5, 1.5, 'FD');
  doc.setFillColor(11, 50, 102);
  doc.rect(margin + leftBtmW + 3.5, btmY, rightBtmW, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('IMPORTANT NOTES', margin + leftBtmW + 3.5 + rightBtmW / 2, btmY + 3.9, { align: 'center' });
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  const notes = [
    `1. Working strictly under ${safeAscii(wb.actResolution.actTitle)} (zero cross-Act mixing).`,
    `2. Entity Framework (${safeAscii(wb.input.entityType)}): ${safeAscii(wb.entityRule.minimumTaxFramework1961).slice(0, 68)}.`,
    '3. Refer Page 2 for statutory deductions, slab/surcharge/cess, and validations.',
    `4. Rate Card: ${safeAscii(wb.rateCard.label).slice(0, 70)}.`,
  ];
  notes.forEach((n, idx) => {
    doc.text(n, margin + leftBtmW + 6, btmY + 9.5 + idx * 4.1);
  });

  // Page 1 Footer Disclaimer
  doc.setFillColor(11, 50, 102);
  doc.rect(margin, pageH - 11.5, pageW - margin * 2, 6.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.text(
    'Working template only. Populate only provisions and schedules applicable to the selected taxpayer, tax year and statute. Verify current notified law before filing.',
    pageW / 2,
    pageH - 7.3,
    { align: 'center' }
  );

  /* ==================== PAGE 2: DEDUCTIONS, TAX LIABILITY & VALIDATIONS ==================== */
  doc.addPage('a4', 'landscape');
  doc.setFillColor(11, 50, 102);
  doc.rect(margin, margin, pageW - margin * 2, 10, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    `INDIAN INCOME-TAX COMPUTATION - PAGE 2: DEDUCTIONS (${wb.actResolution.governingAct === 'ACT_2025' ? 'CH. VIII / 2025 ACT' : 'CH. VI-A / 1961 ACT'}), TAX & VALIDATIONS`,
    pageW / 2,
    margin + 6.6,
    { align: 'center' }
  );

  // Left half: Separate Act Deductions Table
  const leftW = 158;
  const dedY = margin + 12.5;
  doc.setFillColor(11, 50, 102);
  doc.rect(margin, dedY, leftW, 6, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.text(
    `DEDUCTIONS WORKING (${safeAscii(wb.actResolution.actTitle).toUpperCase()})`,
    margin + 3,
    dedY + 4.2
  );

  let dy = dedY + 6;
  doc.setFillColor(232, 241, 251);
  doc.rect(margin, dy, leftW, 5.2, 'F');
  doc.setTextColor(11, 50, 102);
  doc.setFontSize(6.6);
  doc.text('Section / Clause', margin + 2, dy + 3.6);
  doc.text('Deduction Particulars', margin + 45, dy + 3.6);
  doc.text('Claimed', margin + 109, dy + 3.6, { align: 'right' });
  doc.text('Old Reg.', margin + 132, dy + 3.6, { align: 'right' });
  doc.text('Active', margin + leftW - 2, dy + 3.6, { align: 'right' });
  dy += 5.2;

  wb.page2.deductionRows.forEach((d, idx) => {
    const rh = 6.2;
    if (idx % 2 === 1) {
      doc.setFillColor(248, 251, 255);
      doc.rect(margin, dy, leftW, rh, 'F');
    }
    doc.setDrawColor(215, 224, 234);
    doc.line(margin, dy + rh, margin + leftW, dy + rh);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.text(safeAscii(d.sectionOrClause).slice(0, 26), margin + 2, dy + 4.2);
    doc.setFont('helvetica', 'normal');
    doc.text(safeAscii(d.title).slice(0, 38), margin + 45, dy + 4.2);
    doc.text(fmtInrAscii(d.claimed), margin + 109, dy + 4.2, { align: 'right' });
    doc.text(fmtInrAscii(d.admissibleOld), margin + 132, dy + 4.2, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(fmtInrAscii(d.admissibleSelected), margin + leftW - 2, dy + 4.2, { align: 'right' });
    dy += rh;
  });

  // Right Half: Tax Liability Summary + Credits + Validations
  const rightX = margin + leftW + 4;
  const rightW = pageW - margin - rightX;
  doc.setFillColor(11, 50, 102);
  doc.rect(rightX, dedY, rightW, 6, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('TAX LIABILITY, CREDITS & NET PAYABLE / REFUND SUMMARY', rightX + 3, dedY + 4.2);

  const taxLines: Array<[string, string, boolean?]> = [
    ['Active Tax Regime', safeAscii(wb.page2.activeTaxSummary.regimeLabel), false],
    ['Gross Total Income (after Set-off)', fmtInrSymbol(wb.page1.gtiAfterSetOff), false],
    ['Less: Eligible Chapter Deductions', fmtInrSymbol(-wb.page1.eligibleChapterDeductionsSelected), false],
    ['Total Taxable Income (Sec 288A Rounded)', fmtInrSymbol(wb.page2.activeTaxSummary.taxableIncome), true],
    ['Tax on Normal Slab / Entity Rate', fmtInrSymbol(wb.page2.activeTaxSummary.normalTax), false],
    ['Tax on Special-Rate Incomes (111A/112A/VDA)', fmtInrSymbol(wb.page2.activeTaxSummary.specialRateTax), false],
    ['Less: Rebate u/s 87A / Cl. 156 (incl. Marginal Relief)', fmtInrSymbol(-wb.page2.activeTaxSummary.rebateApplied), false],
    ['Add: Surcharge + MAT/AMT Additional', fmtInrSymbol(wb.page2.activeTaxSummary.surcharge + wb.page2.activeTaxSummary.matOrAmtAdditional), false],
    ...(wb.page2.activeTaxSummary.marginalReliefSurcharge > 0
      ? [['  (Includes Surcharge Marginal Relief)', fmtInrSymbol(-wb.page2.activeTaxSummary.marginalReliefSurcharge), false] as [string, string, boolean?]]
      : []),
    [`Add: Health & Education Cess @ ${wb.rateCard.cessRatePct}%`, fmtInrSymbol(wb.page2.activeTaxSummary.healthEduCess), false],
    ['Gross Tax Liability', fmtInrSymbol(wb.page2.activeTaxSummary.grossTaxLiability), true],
    ...(wb.page2.activeTaxSummary.reliefSec89_90_91 > 0
      ? [['Less: Relief u/s 89 / 90 / 91', fmtInrSymbol(-wb.page2.activeTaxSummary.reliefSec89_90_91), false] as [string, string, boolean?]]
      : []),
    ['Add: Interest u/s 234A / 234B / 234C', fmtInrSymbol(wb.page2.activeTaxSummary.totalInterest), false],
    ['Less: TDS / TCS / Advance / SAT / FTC Credits', fmtInrSymbol(-wb.page2.activeTaxSummary.totalTaxPaidCredits), false],
    [
      wb.page2.activeTaxSummary.netTaxPayableOrRefund >= 0 ? 'NET TAX PAYABLE' : 'NET REFUND RECEIVABLE',
      fmtInrSymbol(Math.abs(wb.page2.activeTaxSummary.netTaxPayableOrRefund)),
      true,
    ],
  ];

  let ty = dedY + 6;
  taxLines.forEach(([lbl, val, bold], idx) => {
    const rh = 6.2;
    if (bold) {
      doc.setFillColor(219, 234, 254);
      doc.rect(rightX, ty, rightW, rh, 'F');
    } else if (idx % 2 === 1) {
      doc.setFillColor(248, 251, 255);
      doc.rect(rightX, ty, rightW, rh, 'F');
    }
    doc.setDrawColor(203, 213, 225);
    doc.line(rightX, ty + rh, rightX + rightW, ty + rh);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(7.2);
    doc.text(lbl, rightX + 2.5, ty + 4.3);
    doc.text(val, rightX + rightW - 2.5, ty + 4.3, { align: 'right' });
    ty += rh;
  });

  // Validations Block on Page 2
  ty += 4;
  doc.setFillColor(11, 50, 102);
  doc.rect(rightX, ty, rightW, 6, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('MANDATORY VALIDATION CONTROLS', rightX + 3, ty + 4.2);
  ty += 6;

  wb.validations.forEach((v) => {
    doc.setDrawColor(215, 224, 234);
    doc.line(rightX, ty + 6.5, rightX + rightW, ty + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(v.status === 'Pass' ? 5 : 180, v.status === 'Pass' ? 120 : 83, v.status === 'Pass' ? 65 : 9);
    doc.text(`[${v.status.toUpperCase()}] ${safeAscii(v.controlName)}`, rightX + 2, ty + 3);
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.text(safeAscii(v.detail).slice(0, 74), rightX + 2, ty + 5.7);
    ty += 6.5;
  });

  doc.save(`TaxMaster_Computation_${wb.input.clientCode}_${wb.input.fy}.pdf`);
}

/* ========================= 2. HIGH-DPI CANVAS2D JPEG EXPORT ========================= */

export function exportMasterWorkbookAsJpeg(wb: MasterTaxWorkbookResult): void {
  const W = 1920;
  const H = 1360;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Sheet background
  ctx.fillStyle = '#f8fbff';
  ctx.fillRect(0, 0, W, H);

  // Outer Frame
  ctx.strokeStyle = '#6b91bc';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  // Navy Header Banner
  ctx.fillStyle = '#0b3266';
  ctx.fillRect(24, 24, W - 48, 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 31px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'INDIAN INCOME-TAX COMPUTATION – MASTER WORKING | PAGE 1: FIVE HEADS OF INCOME',
    W / 2,
    68
  );

  // Metadata Strip
  ctx.fillStyle = '#edf4fc';
  ctx.fillRect(24, 98, W - 48, 92);
  ctx.strokeStyle = '#89a8c9';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 98, W - 48, 92);

  const dividers = [440, 880, 1510];
  dividers.forEach((dx) => {
    ctx.beginPath();
    ctx.moveTo(dx, 98);
    ctx.lineTo(dx, 190);
    ctx.stroke();
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 17px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Assessee Name :  ${wb.input.assesseeName}`, 40, 126);
  ctx.fillText(`PAN           :  ${wb.input.pan}`, 40, 152);
  ctx.fillText(`Status        :  ${wb.input.entityType} (${wb.recommendedItr})`, 40, 178);

  ctx.fillText(`Year               :  ${wb.actResolution.yearLabel}`, 456, 126);
  ctx.fillText(`Residential Status :  ${wb.input.residentialStatus}`, 456, 152);
  ctx.fillText(`Accounting Period  :  ${wb.input.accountingPeriod}`, 456, 178);

  ctx.fillText(`Applicable Act :  ${wb.actResolution.actTitle}`, 898, 126);
  ctx.font = '16px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Rules  :  ${wb.actResolution.rulesTitle}`, 898, 152);
  ctx.fillText(`Regime :  ${wb.page2.activeTaxSummary.regimeLabel}  |  Net Tax Payable/Refund: ${fmtInrSymbol(wb.page2.activeTaxSummary.netTaxPayableOrRefund)}`, 898, 178);

  ctx.font = 'bold 17px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Prepared By :  ${wb.input.preparedBy}`, 1528, 126);
  ctx.fillText(`Reviewed By :  ${wb.input.reviewedBy}`, 1528, 152);
  ctx.font = '15px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Rate Card: ${wb.rateCard.act === 'ACT_2025' ? 'IT Rules 2026' : 'FA 2025 / 1961'}`, 1528, 178);

  const drawPanel = (
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    rows: TraceableLineRow[]
  ) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#6b91bc';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    // Header bar
    ctx.fillStyle = '#0b3266';
    ctx.fillRect(x, y, w, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + w / 2, y + 29);

    // Column Header
    const colHeaderY = y + 42;
    ctx.fillStyle = '#dfeaf7';
    ctx.fillRect(x + 1, colHeaderY, w - 2, 32);
    ctx.strokeStyle = '#9bb5d3';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, colHeaderY + 32);
    ctx.lineTo(x + w, colHeaderY + 32);
    ctx.moveTo(x + w - 165, colHeaderY);
    ctx.lineTo(x + w - 165, y + h);
    ctx.stroke();

    ctx.fillStyle = '#0b3266';
    ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Particulars', x + (w - 165) / 2, colHeaderY + 22);
    ctx.fillText('Amount (₹)', x + w - 82, colHeaderY + 22);

    let ry = colHeaderY + 32;
    const rh = Math.min(34, (y + h - ry) / Math.max(1, rows.length));
    rows.forEach((r, idx) => {
      const isTotal = r.rowType === 'total';
      const isSub = r.rowType === 'subtotal';
      ctx.fillStyle = isTotal
        ? '#dbeafe'
        : isSub
        ? '#e9f2fb'
        : idx % 2 === 1
        ? '#f5f9ff'
        : '#ffffff';
      ctx.fillRect(x + 1.5, ry, w - 3, rh);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, ry + rh);
      ctx.lineTo(x + w, ry + rh);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = isTotal || isSub ? 'bold 15px "Segoe UI", Arial, sans-serif' : '15px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      const txt = r.textValue ? `${r.label}: ${r.textValue}` : r.label;
      ctx.fillText(txt.slice(0, 52), x + 12, ry + rh * 0.65);
      if (r.amount !== null) {
        ctx.textAlign = 'right';
        ctx.fillText(fmtInrAscii(r.amount), x + w - 14, ry + rh * 0.65);
      }
      ry += rh;
    });

    // Re-draw vertical column separator on top cleanly
    ctx.strokeStyle = '#9bb5d3';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + w - 165, colHeaderY);
    ctx.lineTo(x + w - 165, y + h);
    ctx.stroke();
  };

  const gap = 18;
  const colW = (W - 48 - gap * 2) / 3;
  drawPanel(24, 206, colW, 435, '1. SALARY', wb.page1.salaryRows);
  drawPanel(24 + colW + gap, 206, colW, 435, '2. HOUSE PROPERTY', wb.page1.housePropertyRows);
  drawPanel(24 + (colW + gap) * 2, 206, colW, 435, '3. BUSINESS OR PROFESSION', wb.page1.businessRows);

  drawPanel(24, 658, colW, 452, '4. CAPITAL GAINS', wb.page1.capitalGainsRows);
  drawPanel(24 + colW + gap, 658, colW, 452, '5. OTHER SOURCES', wb.page1.otherSourcesRows);
  drawPanel(
    24 + (colW + gap) * 2,
    658,
    colW,
    452,
    'COMPUTATION OF TOTAL INCOME',
    wb.page1.totalIncomeRows
  );

  // Bottom Evidence Checklist & Notes
  const botY = 1126;
  const botH = 160;
  const leftBW = 1020;
  const rightBW = W - 48 - leftBW - 18;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(24, botY, leftBW, botH);
  ctx.strokeStyle = '#6b91bc';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, botY, leftBW, botH);
  ctx.fillStyle = '#0b3266';
  ctx.fillRect(24, botY, leftBW, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KEY CHECKLIST – EVIDENCE & SUPPORTING DOCUMENTS', 24 + leftBW / 2, botY + 25);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '15px "Segoe UI", Arial, sans-serif';
  EVIDENCE_CHECKLIST_ITEMS.slice(0, 14).forEach((item, i) => {
    const col = Math.floor(i / 5);
    const row = i % 5;
    const cx = 42 + col * 335;
    const cy = botY + 60 + row * 22;
    const checked = Boolean(wb.input.evidenceChecked[item.key]);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(cx, cy - 13, 14, 14);
    if (checked) {
      ctx.fillStyle = '#0b3266';
      ctx.fillRect(cx + 2, cy - 11, 10, 10);
      ctx.fillStyle = '#0f172a';
    }
    ctx.fillText(item.label.slice(0, 32), cx + 22, cy - 1);
  });

  const notesX = 24 + leftBW + 18;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(notesX, botY, rightBW, botH);
  ctx.strokeStyle = '#6b91bc';
  ctx.lineWidth = 2;
  ctx.strokeRect(notesX, botY, rightBW, botH);
  ctx.fillStyle = '#0b3266';
  ctx.fillRect(notesX, botY, rightBW, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('IMPORTANT NOTES & TAX SUMMARY', notesX + rightBW / 2, botY + 25);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '15px "Segoe UI", Arial, sans-serif';
  [
    `1. Strictly computed under ${wb.actResolution.actTitle} (${wb.actResolution.yearLabel}).`,
    `2. Rounded Total Income (288A/Cl.512): Rs. ${wb.page1.totalIncomeRounded288A.toLocaleString('en-IN')}.`,
    `3. Gross Tax Liability: ${fmtInrSymbol(wb.page2.activeTaxSummary.grossTaxLiability)} | Credits: ${fmtInrSymbol(wb.page2.activeTaxSummary.totalTaxPaidCredits)}.`,
    `4. ${wb.page2.activeTaxSummary.netTaxPayableOrRefund >= 0 ? 'Net Tax Payable' : 'Net Refund'}: ${fmtInrSymbol(Math.abs(wb.page2.activeTaxSummary.netTaxPayableOrRefund))}.`,
  ].forEach((line, idx) => {
    ctx.fillText(line, notesX + 16, botY + 62 + idx * 24);
  });

  // Footer
  ctx.fillStyle = '#0b3266';
  ctx.fillRect(24, H - 60, W - 48, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic bold 17px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'Working template only. Populate only provisions and schedules applicable to the selected taxpayer, tax year and statute. Verify current notified law before filing.',
    W / 2,
    H - 36
  );

  canvas.toBlob((blob) => {
    if (blob) {
      triggerBlobDownload(blob, `TaxMaster_Working_${wb.input.clientCode}_${wb.input.fy}.jpg`);
    }
  }, 'image/jpeg', 0.94);
}

/* ========================= 3. EXCEL (.XLSX) EXPORT ========================= */

export function exportMasterWorkbookAsExcel(wb: MasterTaxWorkbookResult): void {
  void exportMasterTaxWorkbookExcelJS(wb).catch(() => {
    // Fallback to flat XLSX if browser environment fails ExcelJS buffer
    exportMasterWorkbookAsExcelLegacy(wb);
  });
}

export function exportMasterWorkbookAsExcelLegacy(wb: MasterTaxWorkbookResult): void {
  const book = XLSX.utils.book_new();

  const page1Sheet: Array<Array<string | number>> = [
    ['INDIAN INCOME-TAX COMPUTATION - MASTER WORKING | PAGE 1: FIVE HEADS OF INCOME'],
    ['Assessee', wb.input.assesseeName, 'PAN', wb.input.pan, 'Entity Status', wb.input.entityType],
    ['Year Label', wb.actResolution.yearLabel, 'Applicable Statute', wb.actResolution.actTitle, 'Recommended ITR', wb.recommendedItr],
    [],
    ['Head / Section', 'Line Item / Particulars', 'Statutory Citation', 'Amount (INR)', 'Calculation Formula Trace'],
  ];

  const appendRows = (head: string, rows: TraceableLineRow[]) => {
    rows.forEach((r) => {
      page1Sheet.push([
        head,
        r.label,
        r.sectionRef,
        r.amount !== null ? r.amount : r.textValue || '',
        r.formulaTrace,
      ]);
    });
  };
  appendRows('1. Salary', wb.page1.salaryRows);
  appendRows('2. House Property', wb.page1.housePropertyRows);
  appendRows('3. Business / Profession', wb.page1.businessRows);
  appendRows('4. Capital Gains', wb.page1.capitalGainsRows);
  appendRows('5. Other Sources', wb.page1.otherSourcesRows);
  appendRows('Total Income Summary', wb.page1.totalIncomeRows);

  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(page1Sheet), 'Page1_5Heads_TotalIncome');

  const page2Sheet: Array<Array<string | number>> = [
    ['DEDUCTIONS & TAX CALCULATION WORKSHEET (STRICT ACT ISOLATION)'],
    ['Applicable Statute', wb.actResolution.actTitle, 'Active Regime', wb.page2.activeTaxSummary.regimeLabel],
    [],
    ['Section / Clause', 'Deduction Head', 'Claimed (INR)', 'Old Regime Allowed', 'New Regime Allowed', 'Active Admissible', 'Status / Rule'],
    ...wb.page2.deductionRows.map((d) => [
      d.sectionOrClause,
      d.title,
      d.claimed,
      d.admissibleOld,
      d.admissibleNew,
      d.admissibleSelected,
      `${d.eligibilityStatus} (${d.reason})`,
    ]),
    [],
    ['TAX LIABILITY SUMMARY', 'Amount (INR)'],
    ['Taxable Income (Sec 288A Rounded)', wb.page2.activeTaxSummary.taxableIncome],
    ['Normal Slab / Entity Tax', wb.page2.activeTaxSummary.normalTax],
    ['Special-Rate Tax (111A/112/112A/VDA)', wb.page2.activeTaxSummary.specialRateTax],
    ['Less: Sec 87A / Cl. 156 Rebate', -wb.page2.activeTaxSummary.rebateApplied],
    ['Add: Surcharge + MAT/AMT Additional', wb.page2.activeTaxSummary.surcharge + wb.page2.activeTaxSummary.matOrAmtAdditional],
    ['Less: Surcharge Marginal Relief Applied', -wb.page2.activeTaxSummary.marginalReliefSurcharge],
    [`Add: Health & Education Cess (${wb.rateCard.cessRatePct}%)`, wb.page2.activeTaxSummary.healthEduCess],
    ['Gross Tax Liability', wb.page2.activeTaxSummary.grossTaxLiability],
    ['Less: Relief u/s 89 / 90 / 91', -wb.page2.activeTaxSummary.reliefSec89_90_91],
    ['Add: Interest 234A/234B/234C', wb.page2.activeTaxSummary.totalInterest],
    ['Less: TDS/TCS/Advance/SAT/FTC Credits', -wb.page2.activeTaxSummary.totalTaxPaidCredits],
    ['Net Tax Payable / (Refundable)', wb.page2.activeTaxSummary.netTaxPayableOrRefund],
  ];
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(page2Sheet), 'Page2_Deductions_Tax');

  const valSheet: Array<Array<string | number>> = [
    ['Control Name', 'Status', 'Verification Detail'],
    ...wb.validations.map((v) => [v.controlName, v.status, v.detail]),
    [],
    ['STATUTORY RATE ENGINE CARD'],
    ['Card ID', wb.rateCard.id],
    ['Label', wb.rateCard.label],
    ['Effective From', wb.rateCard.effectiveFrom],
    ['Legal Citation', wb.rateCard.legalCitation],
    ['Cess Rate %', wb.rateCard.cessRatePct],
    ['New Std Ded Salary', wb.rateCard.newStandardDeductionSalary],
    ['Old Std Ded Salary', wb.rateCard.oldStandardDeductionSalary],
  ];
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(valSheet), 'Rate_Engine_Validations');

  const wpSheet: Array<Array<string | number>> = [
    ['EXHAUSTIVE WORKING PAPER - SLAB PROOF & DETAILED SUB-SCHEDULES'],
    ['SLAB-BY-SLAB NORMAL TAX BREAKDOWN', 'Income in Slab (INR)', 'Rate %', 'Tax Amount (INR)'],
    ...wb.workingPaper.taxProof.slabBreakdownActive.map((sb) => [
      sb.rangeLabel,
      sb.incomeInSlab,
      sb.ratePct,
      sb.taxAmount,
    ]),
    [],
    ['SURCHARGE MARGINAL RELIEF PROOF'],
    ['Surcharge Rate %', wb.workingPaper.taxProof.surchargeRatePct],
    ['Surcharge Before Marginal Relief (INR)', wb.workingPaper.taxProof.surchargeBeforeMarginalRelief],
    ['Surcharge Marginal Relief (INR)', wb.workingPaper.taxProof.marginalReliefSurcharge],
    ['Net Surcharge After Marginal Relief (INR)', wb.workingPaper.taxProof.surchargeAfterMarginalRelief],
    ['Proof Note', wb.workingPaper.taxProof.marginalReliefNote],
    [],
    ['PROPERTY-WISE HOUSE PROPERTY SCHEDULE', 'Category', 'Expected Rent', 'GAV', 'Mun. Tax', 'NAV', '30% Std Ded', 'Interest + 1/5 Pre', 'Net Income/Loss'],
    ...wb.workingPaper.housePropertySchedule.properties.map((hp) => [
      `${hp.propertyName} (${hp.ownershipPct}%)`,
      hp.propertyCategory,
      hp.expectedRent,
      hp.grossAnnualValue,
      hp.municipalTaxesPaid,
      hp.netAnnualValue,
      hp.standardDeduction30Pct,
      hp.interestEligibleAfterRegimeCap,
      hp.netIncomeOrLoss,
    ]),
    [],
    ['BUSINESS TRADING & BOOK-TO-TAX BRIDGE'],
    ['Gross Turnover', wb.workingPaper.businessSchedule.turnoverGross],
    ['Cost of Goods Sold (COGS)', wb.workingPaper.businessSchedule.costOfGoodsSold],
    ['Gross Profit', wb.workingPaper.businessSchedule.grossProfit],
    ['Books PBT', wb.workingPaper.businessSchedule.booksProfitPbt],
    ['Total Disallowances (37/40a/40A3/43B/43Bh)', wb.workingPaper.businessSchedule.disallowances.totalDisallowances],
    ['Tax Dep (Sec 32 / Cl. 33)', wb.workingPaper.businessSchedule.taxDepSec32],
    ['Taxable Business Income', wb.workingPaper.businessSchedule.taxableBusinessIncome],
    [],
    ['ASSET-WISE CAPITAL GAINS SCHEDULE', 'Gain Type', 'Tax Bucket', 'Sale Value', 'Effective Cost + Exp', 'Gross Gain', 'Sec 54 Exemption', 'Net Gain'],
    ...wb.workingPaper.capitalGainsSchedule.assets.map((cg) => [
      `${cg.assetDescription} (${cg.holdingPeriodMonths}m)`,
      cg.gainType,
      cg.taxBucket,
      cg.fullValueConsideration,
      cg.costOfAcquisitionEffective + cg.transferExpenses + cg.improvementCost,
      cg.grossGainOrLoss,
      cg.exemptionAllowed,
      cg.netTaxableGain,
    ]),
  ];
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(wpSheet), 'WorkingPaper_Slabs_Proof');

  XLSX.writeFile(book, `TaxMaster_Workbook_${wb.input.clientCode}_${wb.input.fy}.xlsx`);
}

/* ========================= 4. CSV & JSON EXPORTS ========================= */

export function exportMasterWorkbookAsCsv(wb: MasterTaxWorkbookResult): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [
    ['Section', 'Line Item', 'Law Reference', 'Amount (INR)', 'Formula Trace'].map(esc).join(','),
  ];
  const pushSet = (sec: string, rows: TraceableLineRow[]) => {
    rows.forEach((r) => {
      lines.push(
        [sec, r.label, r.sectionRef, r.amount !== null ? r.amount : r.textValue || '', r.formulaTrace]
          .map(esc)
          .join(',')
      );
    });
  };
  pushSet('1. Salary', wb.page1.salaryRows);
  pushSet('2. House Property', wb.page1.housePropertyRows);
  pushSet('3. Business or Profession', wb.page1.businessRows);
  pushSet('4. Capital Gains', wb.page1.capitalGainsRows);
  pushSet('5. Other Sources', wb.page1.otherSourcesRows);
  pushSet('Total Income Computation', wb.page1.totalIncomeRows);
  lines.push(['Tax Liability', 'Gross Tax Liability', wb.page2.activeTaxSummary.regimeLabel, wb.page2.activeTaxSummary.grossTaxLiability, 'Normal + Special - Rebate + Surcharge + Cess'].map(esc).join(','));
  lines.push(['Tax Liability', 'Net Payable / (Refund)', 'Sec 140A/234', wb.page2.activeTaxSummary.netTaxPayableOrRefund, 'Tax + Interest - All Credits'].map(esc).join(','));

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `TaxMaster_Computation_${wb.input.clientCode}_${wb.input.fy}.csv`);
}

export function exportMasterWorkbookAsJson(wb: MasterTaxWorkbookResult): void {
  const payload = {
    schema: 'TaxMasterPro.MasterComputationWorkbook.v1',
    generatedAt: new Date().toISOString(),
    assessee: {
      clientCode: wb.input.clientCode,
      name: wb.input.assesseeName,
      pan: wb.input.pan,
      entityType: wb.input.entityType,
      residentialStatus: wb.input.residentialStatus,
      recommendedItr: wb.recommendedItr,
      yearLabel: wb.actResolution.yearLabel,
      governingAct: wb.actResolution.actTitle,
      applicableRules: wb.actResolution.rulesTitle,
    },
    page1: wb.page1,
    page2: wb.page2,
    rateCard: wb.rateCard,
    validations: wb.validations,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `TaxMaster_Workbook_${wb.input.clientCode}_${wb.input.fy}.json`);
}
