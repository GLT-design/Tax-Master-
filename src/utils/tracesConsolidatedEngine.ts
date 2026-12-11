import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  AppState,
  QuarterKey,
  TracesConsolidatedChallanRow,
  TracesConsolidatedCorrectionHistoryRow,
  TracesConsolidatedCorrectionProposal,
  TracesConsolidatedDeducteeRow,
  TracesConsolidatedFileRecord,
} from '../types';
import { parseAndValidateNsdlTxt } from './parsers';
import { okPan, todayISO, uid } from './tds';
import { classifyFormCodeForPeriod, getEffectiveSchemas, isPeriodGovernedByAct2025 } from './tdsStatutoryMaster';
import { computeSha256Hex, extractZipArchiveSecurely } from './zipCryptoReader';

function toQuarterKey(q?: string): QuarterKey {
  const u = String(q || '').toUpperCase();
  if (u === 'Q2' || u === 'Q3' || u === 'Q4') return u;
  return 'Q1';
}

function buildCorrectionProposalsFromRows(
  deductees: TracesConsolidatedDeducteeRow[],
  challans: TracesConsolidatedChallanRow[]
): TracesConsolidatedCorrectionProposal[] {
  const proposals: TracesConsolidatedCorrectionProposal[] = [];

  for (const d of deductees) {
    if (d.panStatus !== 'Valid') {
      proposals.push({
        id: `cp-${uid()}`,
        targetType: 'PAN',
        recordRef: `DD Line #${d.srNo} (${d.deducteeName})`,
        fieldLabel: 'Deductee PAN',
        originalValue: d.pan || 'PANNOTAVBL',
        proposedValue: '',
        reason:
          d.panStatus === 'Missing / PANNOTAVBL'
            ? 'Missing / PANNOTAVBL triggers 20% higher rate u/s 206AA unless valid PAN is updated via C3/C5 correction.'
            : `PAN "${d.pan}" failed format check (AAAAA9999A). Correct via TRACES PAN correction.`,
        status: 'Suggested',
      });
    }
    if (!d.sectionCode || d.sectionCode === '—') {
      proposals.push({
        id: `cp-${uid()}`,
        targetType: 'Section',
        recordRef: `DD Line #${d.srNo} (${d.pan})`,
        fieldLabel: 'Section Code',
        originalValue: d.sectionCode || 'Blank',
        proposedValue: '',
        reason: 'Missing statutory deduction section code.',
        status: 'Suggested',
      });
    }
    if (d.tdsDeposited < d.tdsDeducted) {
      proposals.push({
        id: `cp-${uid()}`,
        targetType: 'TDS Amount',
        recordRef: `DD Line #${d.srNo} (${d.pan})`,
        fieldLabel: 'TDS Deposited vs Deducted',
        originalValue: `Deducted ₹${d.tdsDeducted} / Dep ₹${d.tdsDeposited}`,
        proposedValue: '',
        reason: 'Deposited amount is lower than deducted TDS — verify challan tagging or short payment.',
        status: 'Suggested',
      });
    }
    if (proposals.length >= 250) break;
  }

  for (const ch of challans) {
    if (ch.oltasMatchStatus !== 'Matched') {
      proposals.push({
        id: `cp-${uid()}`,
        targetType: 'Challan Allocation',
        recordRef: `Challan #${ch.srNo} (${ch.bsrCode}/${ch.challanSerialNo})`,
        fieldLabel: 'Challan Allocation / OLTAS Match',
        originalValue: `Deposited ₹${ch.totalAmount} vs Consumed ₹${ch.consumedAmount}`,
        proposedValue: '',
        reason: `Challan status is "${ch.oltasMatchStatus}" — adjust deductee taggings or add remaining challan balance.`,
        status: 'Suggested',
      });
    }
  }

  return proposals;
}

export function parseConsolidatedTextContent(params: {
  text: string;
  fileName: string;
  fileFormat: string;
  fileSizeBytes: number;
  originalSha256: string;
  sourceArchiveEncrypted: boolean;
  decryptedViaZip: boolean;
  vaultFileId?: string;
  defaultClientCode: string;
  defaultFy: string;
  actor: string;
  state: AppState;
}): TracesConsolidatedFileRecord {
  const {
    text,
    fileName,
    fileFormat,
    fileSizeBytes,
    originalSha256,
    sourceArchiveEncrypted,
    decryptedViaZip,
    vaultFileId,
    defaultClientCode,
    defaultFy,
    actor,
    state,
  } = params;

  const parsedFvu = parseAndValidateNsdlTxt(text, fileName, defaultFy, 'fy');
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);

  const challans: TracesConsolidatedChallanRow[] = (parsedFvu.parsedChallans || []).map((c) => {
    const consumed = Number(c.allocatedTds ?? c.tdsAmount ?? 0);
    const total = Number(c.exactTotalAmount ?? c.totalAmount ?? 0);
    const unalloc = Math.round((total - consumed) * 100) / 100;
    const status: TracesConsolidatedChallanRow['oltasMatchStatus'] =
      consumed > total + 1
        ? 'Overbooked'
        : !c.bsrCode || !c.challanNo
        ? 'Unmatched'
        : unalloc < -1
        ? 'Short Balance'
        : 'Matched';

    return {
      id: `conch-${c.srNo}`,
      srNo: c.srNo,
      bsrCode: c.bsrCode,
      challanDate: c.depositDate,
      challanSerialNo: c.challanNo,
      cin: `${c.bsrCode || '0000000'}-${c.depositDate || 'NA'}-${c.challanNo || '0'}`,
      sectionCode: c.section || '—',
      minorHead: c.minorHead || '200',
      tdsDeposited: Number(c.tdsAmount || 0),
      surcharge: Number(c.surcharge || 0),
      cess: Number(c.cess || 0),
      interest: Number(c.interest || 0),
      fee234e: Number(c.fee234e || 0),
      totalAmount: total,
      availableBalance: Math.max(0, unalloc),
      consumedAmount: consumed,
      oltasMatchStatus: status,
    };
  });

  const deductees: TracesConsolidatedDeducteeRow[] = (parsedFvu.parsedDeductees || []).map((d) => {
    const pan = String(d.pan || '').trim().toUpperCase();
    const panStatus: TracesConsolidatedDeducteeRow['panStatus'] =
      !pan || pan === 'PANNOTAVBL' || pan === 'PANAPPLIED' || pan === 'PANINVALID'
        ? 'Missing / PANNOTAVBL'
        : okPan(pan)
        ? 'Valid'
        : 'Invalid PAN';
    return {
      id: `condd-${d.lineNo || d.srNo}`,
      srNo: d.srNo,
      challanSrNo: d.challanSrNo,
      pan: pan || 'PANNOTAVBL',
      panStatus,
      deducteeName: d.name || pan || `Row #${d.srNo}`,
      sectionCode: d.section || '—',
      paymentDate: d.paymentDate || '',
      deductionDate: d.deductionDate || '',
      amountPaid: Number(d.exactAmountPaid ?? d.amountPaid ?? 0),
      tdsDeducted: Number(d.exactTdsAmount ?? d.tdsAmount ?? 0),
      tdsDeposited: Number(d.totalTaxDeposited ?? d.tdsAmount ?? 0),
      rate: Number(d.rate || 0),
      reasonCode: d.reasonCode || '',
      certNo: d.certNo || '',
      remarkFlag: panStatus !== 'Valid' ? panStatus : undefined,
    };
  });

  // Extract correction tokens / previous correction markers present in FH/BH/CR lines
  const previousCorrections: TracesConsolidatedCorrectionHistoryRow[] = [];
  for (let i = 0; i < Math.min(lines.length, 400); i++) {
    const ln = lines[i];
    const parts = ln.split('^');
    if (parts[1] === 'BH' && (parts[25] || parts[26] || /CORR/i.test(ln))) {
      const prevToken = parts[26] || parsedFvu.parsedBatch?.previousTokenNo;
      if (prevToken) {
        previousCorrections.push({
          id: `ch-${i}`,
          correctionType: 'C-Correction Statement Referenced in BH',
          tokenNo: prevToken,
          filedDate: parsedFvu.parsedBatch?.fileCreationDate || '',
          status: 'Processed by TRACES',
          remarks: `Previous Token Ref: ${prevToken}`,
        });
      }
    }
    if (parts[1] === 'CR' || parts[1] === 'CD_CORR') {
      previousCorrections.push({
        id: `ch-${i}`,
        correctionType: parts[2] || 'Correction Record',
        tokenNo: parts[3] || '—',
        filedDate: parts[4] || '',
        status: parts[5] || 'Processed',
        remarks: parts.slice(6, 10).filter(Boolean).join(' · ') || 'Correction segment',
      });
    }
  }

  const effectiveFy = parsedFvu.fy || defaultFy;
  const governingAct = isPeriodGovernedByAct2025(effectiveFy, 'fy') ? 'ACT_2025' : 'ACT_1961';
  const formCode = classifyFormCodeForPeriod(parsedFvu.form, effectiveFy, 'fy');
  const schema = getEffectiveSchemas(state).find((s) => s.formCode === formCode);
  const officialSpecAvailable = schema ? schema.officialDepartmentSpecAvailable : governingAct === 'ACT_1961';

  const officialSpecNotice = !officialSpecAvailable
    ? `Official TRACES/Protean binary Consolidated File & RPU correction specification for Tax Year ${effectiveFy} (Form ${formCode}) is not yet published by the department. Uploaded fields are extracted & preserved cleanly without fabricating unsupported correction utility binaries.`
    : undefined;

  const missingOrInvalidPanCount = deductees.filter((d) => d.panStatus !== 'Valid').length;
  const challanMismatchCount = challans.filter((c) => c.oltasMatchStatus !== 'Matched').length;
  const totalChallanAmount = challans.reduce((s, c) => s + c.totalAmount, 0);
  const totalTdsDeducted = deductees.reduce((s, d) => s + d.tdsDeducted, 0);
  const totalTdsDeposited = deductees.reduce((s, d) => s + d.tdsDeposited, 0);
  const totalInterestAndFee = challans.reduce((s, c) => s + c.interest + c.fee234e, 0);
  const shortDep = Math.max(0, Math.round((totalTdsDeducted - totalTdsDeposited) * 100) / 100);

  const defaultsDetected: TracesConsolidatedFileRecord['defaultsDetected'] = [];
  if (missingOrInvalidPanCount > 0) {
    defaultsDetected.push({
      id: `def-${uid()}`,
      code: 'PAN-ERR',
      description: `${missingOrInvalidPanCount} deductee line(s) have Missing / Invalid PAN (206AA higher deduction risk).`,
      amount: 0,
      reference: 'Deductee Rows',
    });
  }
  if (challanMismatchCount > 0) {
    defaultsDetected.push({
      id: `def-${uid()}`,
      code: 'CHALLAN-MIS',
      description: `${challanMismatchCount} challan(s) flagged OLTAS mismatch / overbooking / unallocated.`,
      amount: 0,
      reference: 'Challan Schedule',
    });
  }
  if (shortDep > 1) {
    defaultsDetected.push({
      id: `def-${uid()}`,
      code: 'SHORT-DEP',
      description: 'Total TDS deducted exceeds total tax deposited across deductee rows.',
      amount: shortDep,
      reference: 'Statement Totals',
    });
  }

  const proposals = buildCorrectionProposalsFromRows(deductees, challans);

  const matchedDed = state.deductors.find(
    (d) =>
      (parsedFvu.tan && d.tan?.toUpperCase() === parsedFvu.tan.toUpperCase()) ||
      d.code === defaultClientCode
  );

  return {
    id: `conso-${uid()}`,
    code: matchedDed?.code || defaultClientCode || 'GENERAL',
    tan: parsedFvu.tan || matchedDed?.tan || '—',
    deductorName: parsedFvu.parsedBatch?.deductorName || matchedDed?.name || defaultClientCode || 'Deductor',
    fy: effectiveFy,
    taxYear: governingAct === 'ACT_2025' ? effectiveFy : 'N/A',
    formCode,
    governingAct,
    quarter: toQuarterKey(parsedFvu.quarter),
    statementType: parsedFvu.statementType === 'Correction' ? 'Correction' : 'Original',
    originalTokenNo: parsedFvu.parsedBatch?.previousTokenNo || undefined,
    latestTokenNo: parsedFvu.parsedBatch?.tokenNo || undefined,
    fileName,
    fileFormat,
    fileSizeBytes,
    sourceArchiveEncrypted,
    extractionStatus: !officialSpecAvailable
      ? 'Awaiting Official Spec'
      : decryptedViaZip
      ? 'Extracted (ZIP Decrypted)'
      : 'Extracted',
    officialSpecAvailable,
    officialSpecNotice,
    originalVaultFileId: vaultFileId,
    originalSha256,
    importedAt: new Date().toISOString(),
    importedBy: actor,
    summary: {
      challanCount: challans.length,
      deducteeCount: deductees.length,
      totalChallanAmount,
      totalTdsDeducted,
      totalTdsDeposited,
      totalInterestAndFee,
      missingOrInvalidPanCount,
      challanMismatchCount,
      outstandingDefaultAmount: shortDep,
    },
    challans,
    deductees,
    previousCorrections,
    correctionProposals: proposals,
    defaultsDetected,
  };
}

export async function processConsolidatedUploadFile(params: {
  bytes: Uint8Array;
  fileName: string;
  volatilePassword?: string;
  vaultFileId?: string;
  defaultClientCode: string;
  defaultFy: string;
  actor: string;
  state: AppState;
}): Promise<{
  ok: boolean;
  needsPassword?: boolean;
  wrongPassword?: boolean;
  record?: TracesConsolidatedFileRecord;
  error?: string;
}> {
  const { bytes, fileName, volatilePassword, vaultFileId, defaultClientCode, defaultFy, actor, state } = params;
  const origSha = await computeSha256Hex(bytes);
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.zip')) {
    const zipOutcome = await extractZipArchiveSecurely(bytes, volatilePassword);
    if (!zipOutcome.ok) {
      return {
        ok: false,
        needsPassword: zipOutcome.needsPassword,
        wrongPassword: zipOutcome.wrongPassword,
        error: zipOutcome.error,
      };
    }

    const textEntry =
      zipOutcome.entries.find((e) => /\.(txt|conso|fvu)$/i.test(e.fileName)) ||
      zipOutcome.entries.find((e) => e.isTextLike);

    if (!textEntry || !textEntry.textContent.trim()) {
      return {
        ok: false,
        error: 'ZIP archive decrypted cleanly, but no readable .txt / .conso / .fvu statement payload was found inside.',
      };
    }

    const record = parseConsolidatedTextContent({
      text: textEntry.textContent,
      fileName: `${fileName} (${textEntry.fileName})`,
      fileFormat: zipOutcome.encrypted ? 'Encrypted ZIP -> Conso TXT' : 'ZIP -> Conso TXT',
      fileSizeBytes: bytes.byteLength,
      originalSha256: origSha,
      sourceArchiveEncrypted: zipOutcome.encrypted,
      decryptedViaZip: zipOutcome.encrypted,
      vaultFileId,
      defaultClientCode,
      defaultFy,
      actor,
      state,
    });
    return { ok: true, record };
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (!text.trim()) {
    return { ok: false, error: 'Uploaded file appears empty or unreadable.' };
  }

  const record = parseConsolidatedTextContent({
    text,
    fileName,
    fileFormat: lower.endsWith('.fvu') ? 'FVU' : lower.endsWith('.conso') ? 'CONSO' : 'TXT',
    fileSizeBytes: bytes.byteLength,
    originalSha256: origSha,
    sourceArchiveEncrypted: false,
    decryptedViaZip: false,
    vaultFileId,
    defaultClientCode,
    defaultFy,
    actor,
    state,
  });
  return { ok: true, record };
}

export function exportConsolidatedReportExcel(conso: TracesConsolidatedFileRecord, preparedBy: string): void {
  const wb = XLSX.utils.book_new();
  const summarySheet = XLSX.utils.json_to_sheet([
    {
      Client: conso.code,
      Deductor: conso.deductorName,
      TAN: conso.tan,
      Form: conso.formCode,
      Period: `${conso.fy} ${conso.quarter}`,
      Statement: conso.statementType,
      TokenNo: conso.latestTokenNo || '—',
      OriginalFile: conso.fileName,
      OriginalSHA256: conso.originalSha256,
      Challans: conso.summary.challanCount,
      Deductees: conso.summary.deducteeCount,
      TotalChallanINR: conso.summary.totalChallanAmount,
      TotalTdsDeductedINR: conso.summary.totalTdsDeducted,
      TotalTdsDepositedINR: conso.summary.totalTdsDeposited,
      MissingInvalidPan: conso.summary.missingOrInvalidPanCount,
      ChallanMismatches: conso.summary.challanMismatchCount,
      PreparedBy: preparedBy,
      GeneratedOn: todayISO(),
    },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Statement_Summary');

  const challanSheet = XLSX.utils.json_to_sheet(
    conso.challans.map((c) => ({
      Sr: c.srNo,
      BSR: c.bsrCode,
      Date: c.challanDate,
      Serial: c.challanSerialNo,
      CIN: c.cin,
      Section: c.sectionCode,
      TotalAmount: c.totalAmount,
      Consumed: c.consumedAmount,
      AvailableBalance: c.availableBalance,
      Status: c.oltasMatchStatus,
    }))
  );
  XLSX.utils.book_append_sheet(wb, challanSheet, 'Challan_Details');

  const dedSheet = XLSX.utils.json_to_sheet(
    conso.deductees.map((d) => ({
      Sr: d.srNo,
      ChallanSr: d.challanSrNo,
      PAN: d.pan,
      PANStatus: d.panStatus,
      Name: d.deducteeName,
      Section: d.sectionCode,
      PaymentDate: d.paymentDate,
      AmountPaid: d.amountPaid,
      TdsDeducted: d.tdsDeducted,
      TdsDeposited: d.tdsDeposited,
      Rate: d.rate,
      Reason: d.reasonCode,
      CertNo: d.certNo,
    }))
  );
  XLSX.utils.book_append_sheet(wb, dedSheet, 'Deductee_Details');

  const corrSheet = XLSX.utils.json_to_sheet(
    conso.correctionProposals.map((p) => ({
      Target: p.targetType,
      RecordRef: p.recordRef,
      Field: p.fieldLabel,
      OriginalValue: p.originalValue,
      ProposedValue: p.proposedValue || 'Pending Entry',
      Reason: p.reason,
      Status: p.status,
    }))
  );
  XLSX.utils.book_append_sheet(wb, corrSheet, 'Correction_Proposals');
  XLSX.writeFile(wb, `TRACES_Conso_${conso.tan}_${conso.fy}_${conso.quarter}.xlsx`);
}

export function exportConsolidatedReportPdf(conso: TracesConsolidatedFileRecord, preparedBy: string): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 22, 297, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text('TAXMASTER PRO · TRACES CONSOLIDATED FILE ANALYSIS & CORRECTION WORKING', 10, 10);
  doc.setFontSize(8);
  doc.text(
    `Deductor: ${conso.deductorName} (${conso.tan}) | Form ${conso.formCode} | ${conso.fy} ${conso.quarter} | SHA256: ${conso.originalSha256.slice(0, 16)}.. | By: ${preparedBy}`,
    10,
    17
  );

  doc.setTextColor(15, 23, 42);
  let y = 30;
  doc.setFontSize(9);
  doc.text(
    `Challans: ${conso.summary.challanCount} (Rs.${Math.round(conso.summary.totalChallanAmount).toLocaleString('en-IN')})   |   Deductees: ${conso.summary.deducteeCount}   |   TDS Deducted: Rs.${Math.round(conso.summary.totalTdsDeducted).toLocaleString('en-IN')}   |   Invalid/Missing PANs: ${conso.summary.missingOrInvalidPanCount}   |   Challan Mismatches: ${conso.summary.challanMismatchCount}`,
    10,
    y
  );
  y += 8;

  if (conso.officialSpecNotice) {
    doc.setFontSize(7.5);
    doc.setTextColor(180, 83, 9);
    doc.text(conso.officialSpecNotice.slice(0, 145), 10, y);
    y += 7;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8);
  doc.text(`Correction Proposals (${conso.correctionProposals.length}):`, 10, y);
  y += 5;
  doc.setFontSize(7.2);
  for (const p of conso.correctionProposals.slice(0, 40)) {
    if (y > 192) {
      doc.addPage();
      y = 18;
    }
    doc.text(
      `[${p.targetType}] ${p.recordRef}: Orig="${p.originalValue}" -> Proposed="${p.proposedValue || 'Pending'}" | ${p.reason.slice(0, 65)} [${p.status}]`,
      12,
      y
    );
    y += 5;
  }
  doc.save(`TRACES_Conso_Report_${conso.tan}_${conso.fy}_${conso.quarter}.pdf`);
}
