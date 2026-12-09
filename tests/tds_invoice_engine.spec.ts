import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  TdsInvoiceAiExtraction,
  TdsInvoiceRecord,
  TdsInvoiceSemanticNatureKey,
} from '../src/types';
import {
  evaluateTdsInvoiceStatutory,
  buildTdsInvoiceWorkingPaper,
  buildVerifiedDeducteeRowFromInvoice,
} from '../src/utils/tdsInvoiceStatutoryEngine';
import {
  detectDuplicateTdsInvoice,
  extractSingleFilePayload,
  buildDeterministicFallbackExtraction,
} from '../src/utils/tdsInvoiceParser';
import { filterAppStateForUser } from '../src/utils/accessGovernanceEngine';
import { blankState } from '../src/utils/tds';

function makeExtraction(overrides: Partial<TdsInvoiceAiExtraction>): TdsInvoiceAiExtraction {
  const base: TdsInvoiceAiExtraction = {
    payeeName: 'M/s Apex Advisory Services',
    payeePan: 'ABCDE1234F',
    payeePanFormatValid: true,
    payeeGstin: '29ABCDE1234F1Z5',
    payeeCategory: 'Partnership',
    payeeResidentialStatus: 'Resident',
    payeeCountry: 'India',
    trcAvailable: false,
    form10FAvailable: false,
    lowerDeductionCertNo: '',
    lowerDeductionCertRate: 0,
    lowerDeductionCertSection: '',
    lowerDeductionCertValidFrom: '',
    lowerDeductionCertValidTo: '',
    deductorName: 'Test Client Pvt Ltd',
    deductorPan: 'AAACB1234C',
    deductorTan: 'BLRT01234E',
    deductorCategory: 'Company',
    deductorAuditTurnoverAboveLimit: true,
    deductorTurnoverAbove10Cr: true,
    documentType: 'Tax Invoice',
    invoiceNumber: 'INV-001',
    invoiceDate: '2026-04-10',
    accountingCreditDate: '2026-04-10',
    paymentDate: '',
    currency: 'INR',
    exchangeRate: 1,
    narration: 'Statutory audit and tax advisory retainer',
    lineItems: [],
    grossTaxableValue: 100000,
    cgstAmount: 9000,
    sgstAmount: 9000,
    igstAmount: 0,
    utgstAmount: 0,
    totalGstAmount: 18000,
    cessAmount: 0,
    discountAmount: 0,
    freightPackingAmount: 0,
    reimbursementAmount: 0,
    pureAgentReimbursement: false,
    advanceAdjusted: 0,
    previousPaymentsSameInvoice: 0,
    grossInvoiceTotal: 118000,
    netPayableBalance: 118000,
    semanticNatureKey: 'professional_services',
    semanticSummary: 'Professional legal/CA advisory invoice',
    candidateCategories: [],
    rejectedAlternatives: [],
    missingInformation: [],
    conflictingIndicators: [],
    ambiguityFlag: false,
    ambiguityReason: '',
    confidenceScore: 94,
    extractionMethod: 'Local Structured + Regex',
  };
  return { ...base, ...overrides };
}

async function runTests() {
  console.log('Running TDS Invoice Statutory Engine & Parser 22-Scenario Verification...');

  // 1. Professional Fee (IT Act 2025 Sec 393(1) Sl. 6(iii)(b) @ 10%, GST excluded)
  const prof = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'professional_services', accountingCreditDate: '2026-04-15' }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(prof.applicableAct, 'ACT_2025');
  assert.equal(prof.sectionCode, '393(1) · Sl. 6(iii)(b)');
  assert.equal(prof.netTaxableBaseForTds, 100000);
  assert.equal(prof.gstExcludedAmount, 18000);
  assert.equal(prof.totalEffectiveRatePct, 10);
  assert.equal(prof.totalTdsDeductible, 10000);

  // 2. Technical Consultancy / FTS (IT Act 2025 Sec 393(1) Sl. 6(iii)(a) @ 2%)
  const tech = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'technical_fts', grossTaxableValue: 200000, totalGstAmount: 36000, grossInvoiceTotal: 236000 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(tech.sectionCode, '393(1) · Sl. 6(iii)(a)');
  assert.equal(tech.totalTdsDeductible, 4000);

  // 3 & 4. Contractor & Labour Contract (Ind/HUF 1% vs Company 2%)
  const indContractor = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      semanticNatureKey: 'contractor_work',
      payeeCategory: 'Individual',
      payeePan: 'ABCPP1234Q',
      grossTaxableValue: 50000,
      totalGstAmount: 9000,
      grossInvoiceTotal: 59000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(indContractor.sectionCode, '393(1) · Sl. 6(i)');
  assert.equal(indContractor.effectiveRatePct, 1);
  assert.equal(indContractor.totalTdsDeductible, 500);

  const coLabour = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      semanticNatureKey: 'labour_manpower',
      payeeCategory: 'Company',
      payeePan: 'AAACC1234D',
      grossTaxableValue: 80000,
      totalGstAmount: 14400,
      grossInvoiceTotal: 94400,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(coLabour.effectiveRatePct, 2);
  assert.equal(coLabour.totalTdsDeductible, 1600);

  // 5 & 6. Rent of Land/Building (10%) vs Plant/Machinery (2%) vs Equipment Hire With Crew (1%/2% Contractor)
  const rentBldg = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'rent_land_building', grossTaxableValue: 75000, totalGstAmount: 13500, grossInvoiceTotal: 88500 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(rentBldg.sectionCode, '393(1) · Sl. 2(ii)(b)');
  assert.equal(rentBldg.totalTdsDeductible, 7500);

  const rentMach = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'rent_plant_machinery', grossTaxableValue: 75000, totalGstAmount: 13500, grossInvoiceTotal: 88500 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(rentMach.sectionCode, '393(1) · Sl. 2(ii)(a)');
  assert.equal(rentMach.totalTdsDeductible, 1500);

  const equipCrew = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'equipment_hire_with_crew', payeeCategory: 'Company', payeePan: 'AAACC1234D', grossTaxableValue: 75000, totalGstAmount: 13500, grossInvoiceTotal: 88500 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(equipCrew.sectionCode, '393(1) · Sl. 6(i)');
  assert.equal(equipCrew.totalTdsDeductible, 1500);

  // 7 & 8. Commission & Brokerage (2% > ₹20,000)
  const comm = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'commission', grossTaxableValue: 50000, totalGstAmount: 9000, grossInvoiceTotal: 59000 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(comm.sectionCode, '393(1) · Sl. 1(ii)');
  assert.equal(comm.totalTdsDeductible, 1000);

  const brokBelow = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'brokerage', grossTaxableValue: 15000, totalGstAmount: 2700, grossInvoiceTotal: 17700 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(brokBelow.applicabilityOutcome, 'Threshold Not Crossed');
  assert.equal(brokBelow.totalTdsDeductible, 0);

  // 9. Transportation / GTA
  const gta = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'transportation_gta', payeeCategory: 'Company', payeePan: 'AAACG9999B', grossTaxableValue: 40000, totalGstAmount: 2000, grossInvoiceTotal: 42000 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(gta.sectionCode, '393(1) · Sl. 6(i)');
  assert.equal(gta.totalTdsDeductible, 800);

  // 10. Custom Software Development (2%) vs Commercial Software Licence (Goods > ₹50L threshold)
  const swDev = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'software_custom_development', grossTaxableValue: 120000, totalGstAmount: 21600, grossInvoiceTotal: 141600 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(swDev.totalTdsDeductible, 2400);

  const swCommercial = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'software_license_commercial', grossTaxableValue: 120000, totalGstAmount: 21600, grossInvoiceTotal: 141600 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(swCommercial.applicabilityOutcome, 'Threshold Not Crossed');

  // 11. Maintenance Contract / AMC (CBDT Cir 715 -> Contractor 1%/2%)
  const amc = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({ semanticNatureKey: 'maintenance_amc', payeeCategory: 'LLP', grossTaxableValue: 60000, totalGstAmount: 10800, grossInvoiceTotal: 70800 }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(amc.sectionCode, '393(1) · Sl. 6(i)');
  assert.equal(amc.totalTdsDeductible, 1200);

  // 12. Pure Reimbursement vs Composite Expense
  const pureReimb = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      semanticNatureKey: 'pure_reimbursement',
      pureAgentReimbursement: true,
      reimbursementAmount: 25000,
      grossTaxableValue: 25000,
      totalGstAmount: 0,
      grossInvoiceTotal: 25000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(pureReimb.applicabilityOutcome, 'Exempt / Statutory Exception');
  assert.equal(pureReimb.totalTdsDeductible, 0);

  const compositeReimb = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      semanticNatureKey: 'professional_services',
      pureAgentReimbursement: false,
      reimbursementAmount: 10000,
      grossTaxableValue: 100000,
      totalGstAmount: 18000,
      grossInvoiceTotal: 118000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(compositeReimb.reimbursementExcludedAmount, 0);
  assert.equal(compositeReimb.totalTdsDeductible, 10000);

  // 13 & 14. Multiple Invoices Same Deductee Aggregation + Multiple Different Deductees
  const priorExt = makeExtraction({
    invoiceNumber: 'INV-A1',
    accountingCreditDate: '2026-04-05',
    payeePan: 'ABCDE9876K',
    grossTaxableValue: 35000,
    totalGstAmount: 6300,
    grossInvoiceTotal: 41300,
    semanticNatureKey: 'professional_services',
  });
  const priorRes = evaluateTdsInvoiceStatutory({
    extraction: priorExt,
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(priorRes.applicabilityOutcome, 'Threshold Not Crossed');
  assert.equal(priorRes.totalTdsDeductible, 0);

  const priorRecord: TdsInvoiceRecord = {
    id: 'inv-prior-1',
    docId: 'TDSINV-P1',
    originalFileName: 'inv1.pdf',
    fileFormat: 'PDF',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    sha256Hash: 'hash-1',
    clientCode: 'C001',
    clientName: 'Test Client Pvt Ltd',
    fy: priorRes.fy,
    taxYear: priorRes.taxYear,
    quarter: priorRes.returnQuarter,
    status: 'AI Extracted',
    applicabilityOutcome: priorRes.applicabilityOutcome,
    aiExtraction: priorExt,
    effectiveExtraction: priorExt,
    statutoryResult: priorRes,
    workingPaper: buildTdsInvoiceWorkingPaper({
      docId: 'TDSINV-P1',
      originalFileName: 'inv1.pdf',
      clientCode: 'C001',
      clientName: 'Test Client Pvt Ltd',
      effectiveExtraction: priorExt,
      statutoryResult: priorRes,
      status: 'AI Extracted',
    }),
    uploadedBy: 'Tester',
    uploadedAt: '2026-04-05T10:00:00Z',
    versions: [],
    auditEvents: [],
  };

  // Second invoice same PAN ₹25,000 -> Cumulative ₹60,000 > ₹50,000 -> TDS applies on cumulative ₹60,000 = ₹6,000
  const secondSamePan = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      invoiceNumber: 'INV-A2',
      accountingCreditDate: '2026-04-18',
      payeePan: 'ABCDE9876K',
      grossTaxableValue: 25000,
      totalGstAmount: 4500,
      grossInvoiceTotal: 29500,
      semanticNatureKey: 'professional_services',
    }),
    clientCode: 'C001',
    existingInvoices: [priorRecord],
  });
  assert.equal(secondSamePan.priorAggregateInFy, 35000);
  assert.equal(secondSamePan.cumulativeAmountInFy, 60000);
  assert.equal(secondSamePan.thresholdCrossed, true);
  assert.equal(secondSamePan.totalTdsDeductible, 6000);

  // Different deductee PAN should NOT inherit prior PAN aggregate
  const differentPan = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      invoiceNumber: 'INV-B1',
      accountingCreditDate: '2026-04-18',
      payeePan: 'ZZZZZ1111Z',
      grossTaxableValue: 25000,
      totalGstAmount: 4500,
      grossInvoiceTotal: 29500,
      semanticNatureKey: 'professional_services',
    }),
    clientCode: 'C001',
    existingInvoices: [priorRecord],
  });
  assert.equal(differentPan.priorAggregateInFy, 0);
  assert.equal(differentPan.applicabilityOutcome, 'Threshold Not Crossed');

  // 15. Missing PAN -> 20% u/s 397(1)(b) (2025) & 5% for goods purchase
  const noPan = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      payeePan: '',
      payeePanFormatValid: false,
      accountingCreditDate: '2026-04-12',
      grossTaxableValue: 100000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(noPan.effectiveRatePct, 20);
  assert.equal(noPan.totalTdsDeductible, 20000);
  assert.ok(noPan.higherRateAppliedReason?.includes('397(1)(b)'));

  const goodsNoPan = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      payeePan: '',
      payeePanFormatValid: false,
      semanticNatureKey: 'sale_of_goods',
      grossTaxableValue: 6000000,
      totalGstAmount: 0,
      grossInvoiceTotal: 6000000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(goodsNoPan.effectiveRatePct, 5);
  assert.equal(goodsNoPan.totalTdsDeductible, 50000); // 5% on ₹10,00,000 excess over ₹50L

  // 16. Lower Deduction Certificate (Sec 197 / 395)
  const ldc = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      lowerDeductionCertNo: 'LDC-2026-881',
      lowerDeductionCertRate: 0.5,
      lowerDeductionCertSection: '393(1)',
      lowerDeductionCertValidFrom: '2026-04-01',
      lowerDeductionCertValidTo: '2027-03-31',
      grossTaxableValue: 100000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(ldc.lowerNilCertApplied, true);
  assert.equal(ldc.applicabilityOutcome, 'Lower / Nil Deduction Certificate Applicable');
  assert.equal(ldc.totalTdsDeductible, 500);

  // 17. Non-Resident + Surcharge/Cess vs DTAA (TRC + Form 10F)
  const nriNoDtaa = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      payeeResidentialStatus: 'Non-Resident',
      payeeCategory: 'Non-Resident',
      trcAvailable: false,
      form10FAvailable: false,
      grossTaxableValue: 100000,
      totalGstAmount: 0,
      grossInvoiceTotal: 100000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(nriNoDtaa.returnForm, '27Q');
  assert.equal(nriNoDtaa.cessPct, 4);
  assert.equal(nriNoDtaa.totalTdsDeductible, 20800);

  const nriDtaa = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      payeeResidentialStatus: 'Non-Resident',
      payeeCategory: 'Non-Resident',
      trcAvailable: true,
      form10FAvailable: true,
      grossTaxableValue: 100000,
      totalGstAmount: 0,
      grossInvoiceTotal: 100000,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(nriDtaa.dtaaApplied, true);
  assert.equal(nriDtaa.totalTdsDeductible, 10000);

  // 18. Credit Note Adjustment
  const creditNote = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      documentType: 'Credit Note',
      grossTaxableValue: 20000,
      totalGstAmount: 3600,
      grossInvoiceTotal: 23600,
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(creditNote.totalTdsDeductible, 0);
  assert.equal(creditNote.creditNoteAdjustment, 20000);

  // 19. Scanned / Ambiguous Invoice -> Must NOT invent section!
  const ambiguous = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      semanticNatureKey: 'ambiguous_insufficient',
      ambiguityFlag: true,
      ambiguityReason: 'TDS Classification Requires Professional Review — Additional Information Required.',
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(ambiguous.applicabilityOutcome, 'Professional Review Required');
  assert.equal(ambiguous.sectionCode, 'REVIEW REQUIRED');

  // 20. March 2026 vs April 2026 Transition (Earlier of Credit or Payment Date)
  const marchCreditAprilPay = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      invoiceDate: '2026-03-28',
      accountingCreditDate: '2026-03-31',
      paymentDate: '2026-04-06',
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(marchCreditAprilPay.applicableAct, 'ACT_1961');
  assert.equal(marchCreditAprilPay.sectionCode, '194J(b)');
  assert.equal(marchCreditAprilPay.depositDueDate, '2026-04-30');

  const aprilCreditAprilPay = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      invoiceDate: '2026-03-29',
      accountingCreditDate: '2026-04-02',
      paymentDate: '2026-04-10',
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(aprilCreditAprilPay.applicableAct, 'ACT_2025');
  assert.equal(aprilCreditAprilPay.sectionCode, '393(1) · Sl. 6(iii)(b)');
  assert.equal(aprilCreditAprilPay.depositDueDate, '2026-05-07');

  // 21. ZIP multi-file unpacking preserves original filenames + duplicate detector
  const zip = new JSZip();
  zip.file('Vendor_A_Fee_Note.json', JSON.stringify({ payeeName: 'Vendor A', invoiceNumber: 'VA-01', grossTaxableValue: 80000, semanticNatureKey: 'professional_services' }));
  zip.file('Vendor_B_AMC.json', JSON.stringify({ payeeName: 'Vendor B', invoiceNumber: 'VB-02', grossTaxableValue: 45000, semanticNatureKey: 'maintenance_amc' }));
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const loadedZip = await JSZip.loadAsync(zipBytes);
  const unpackedNames: string[] = [];
  for (const name of Object.keys(loadedZip.files)) {
    const payload = await extractSingleFilePayload({
      fileName: name,
      bytes: await loadedZip.files[name].async('uint8array'),
      archivedFromZip: 'batch.zip',
    });
    unpackedNames.push(payload.originalFileName);
    const parsed = buildDeterministicFallbackExtraction({
      fileName: payload.originalFileName,
      textContent: payload.textContent,
      isScannedOrImage: false,
    });
    assert.ok(parsed.grossTaxableValue > 0);
  }
  assert.deepEqual(unpackedNames.sort(), ['Vendor_A_Fee_Note.json', 'Vendor_B_AMC.json']);

  const dupRes = detectDuplicateTdsInvoice(
    {
      sha256Hash: priorRecord.sha256Hash,
      clientCode: 'C001',
      invoiceNumber: 'INV-A1',
      payeePan: 'ABCDE9876K',
      grossInvoiceTotal: 41300,
    },
    [priorRecord]
  );
  assert.equal(dupRes.duplicateOfId, priorRecord.id);

  // 22. Security / RBAC client isolation + Return export mapper
  const st = blankState();
  st.tdsInvoices = [
    priorRecord,
    { ...priorRecord, id: 'inv-other-client', clientCode: 'C999', docId: 'TDSINV-OTHER' },
  ];
  const staffUser: any = {
    id: 'u-staff',
    name: 'Junior Staff',
    role: 'Staff',
    active: true,
    canLogin: true,
    accountStatus: 'Active',
    suiteAccess: { tds: true },
    clientAllocation: { mode: 'selected', clientCodes: ['C001'] },
  };
  const scoped = filterAppStateForUser(st, staffUser);
  assert.equal(scoped.tdsInvoices?.length, 1);
  assert.equal(scoped.tdsInvoices?.[0].clientCode, 'C001');

  const noTdsUser: any = {
    id: 'u-gst-only',
    name: 'GST Staff',
    role: 'Staff',
    active: true,
    canLogin: true,
    accountStatus: 'Active',
    suiteAccess: { gst: true, tds: false },
    clientAllocation: { mode: 'selected', clientCodes: ['C001'] },
  };
  const scopedNoTds = filterAppStateForUser(st, noTdsUser);
  assert.equal(scopedNoTds.tdsInvoices?.length, 0);

  const dedRow = buildVerifiedDeducteeRowFromInvoice(priorRecord);
  assert.equal(dedRow.pan, 'ABCDE9876K');
  assert.equal(dedRow.section, priorRecord.statutoryResult.sectionCode);

  // 23. Mixed line-item TDS section & TRACES payment code resolution
  const mixedRes = evaluateTdsInvoiceStatutory({
    extraction: makeExtraction({
      payeeCategory: 'Company',
      payeePan: 'AAACX1234K',
      accountingCreditDate: '2026-05-10',
      semanticNatureKey: 'professional_services',
      grossTaxableValue: 130000,
      totalGstAmount: 23400,
      grossInvoiceTotal: 153400,
      lineItems: [
        {
          lineNo: 1,
          description: 'Tax & Regulatory Retainer',
          hsnOrSac: '998231',
          taxableValue: 80000,
          gstAmount: 14400,
          totalAmount: 94400,
          suggestedNatureKey: 'professional_services',
        },
        {
          lineNo: 2,
          description: 'Annual Server Maintenance Contract',
          hsnOrSac: '998713',
          taxableValue: 40000,
          gstAmount: 7200,
          totalAmount: 47200,
          suggestedNatureKey: 'maintenance_amc',
        },
        {
          lineNo: 3,
          description: 'Actual Flight Ticket Voucher',
          hsnOrSac: '996425',
          taxableValue: 10000,
          gstAmount: 1800,
          totalAmount: 11800,
          suggestedNatureKey: 'pure_reimbursement',
          isReimbursement: true,
          reimbursementBackedByThirdPartyBills: true,
        },
      ],
    }),
    clientCode: 'C001',
    existingInvoices: [],
  });
  assert.equal(mixedRes.lineItemBreakdown.length, 3);
  assert.equal(mixedRes.lineItemBreakdown[0].paymentCode, '94J(b)');
  assert.equal(mixedRes.lineItemBreakdown[0].ratePct, 10);
  assert.equal(mixedRes.lineItemBreakdown[0].tdsAmount, 8000);
  assert.equal(mixedRes.lineItemBreakdown[1].paymentCode, '94C');
  assert.equal(mixedRes.lineItemBreakdown[1].ratePct, 2);
  assert.equal(mixedRes.lineItemBreakdown[1].tdsAmount, 800);
  assert.equal(mixedRes.lineItemBreakdown[2].paymentCode, 'EXEMPT');
  assert.equal(mixedRes.lineItemBreakdown[2].tdsAmount, 0);

  // 24. PDF extraction byte-buffer integrity & non-zero sizeBytes (guards against pdfjs-dist worker buffer detachment)
  const samplePdfStr = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj
4 0 obj << /Length 44 >> stream
BT /F1 12 Tf 72 720 Td (Tax Invoice 442) Tj ET
endstream endobj
trailer << /Root 1 0 R >>
%%EOF`;
  const pdfRawBytes = new TextEncoder().encode(samplePdfStr);
  const expectedPdfLen = pdfRawBytes.byteLength;
  const extractedPdf = await extractSingleFilePayload({
    fileName: 'Tax Invoice No 442.pdf',
    mimeType: 'application/pdf',
    bytes: pdfRawBytes,
  });
  assert.equal(extractedPdf.sizeBytes, expectedPdfLen);
  assert.equal(extractedPdf.bytes.byteLength, expectedPdfLen);
  assert.equal(pdfRawBytes.byteLength, expectedPdfLen);
  assert.ok(Boolean(extractedPdf.base64ForAi && extractedPdf.base64ForAi.length > 20), 'PDF base64ForAi should be preserved');
  assert.ok(extractedPdf.sha256Hash.length >= 16);

  console.log('ALL 24 TDS INVOICE ANALYSIS SCENARIOS PASSED.');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
