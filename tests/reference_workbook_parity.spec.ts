import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  blankState,
  mkRec,
} from '../src/utils/tds';
import {
  FIRM_AUDIT_WORKSHEET_INDEX,
  buildFirmTaxAuditExcelJSBuffer,
  createDefaultDisclosureRows,
  createDefaultFirmChecklistRows,
  createEmptyAdditionalDepRows,
  createEmptyFirmAssetBlocks,
  createEmptyFirmPartners,
  createEmptyMsmeSheetRows,
} from '../src/utils/firmTaxAuditReferenceCatalog';
import { STANDARD_3CD_CLAUSES } from '../src/utils/practiceSuites';
import { computePartnershipFirmAuditCalculators } from '../src/utils/statutoryCalculators';
import {
  computeMasterTaxWorkbook,
  createDefaultMasterWorkbookInput,
} from '../src/utils/masterTaxWorkbookEngine';
import {
  REFERENCE_WORKBOOK_SHEETS,
  buildMasterTaxWorkbookExcelJSBuffer,
  hydrateMasterWorkbookFromDocIntel,
} from '../src/utils/taxWorkbookReferenceCatalog';
import { createEmptyCanonicalItrReturn } from '../src/utils/itrPrefillPipeline';
import { evaluateReturnValidationRules } from '../src/utils/cbdtValidationRules';
import {
  processMultiFileDocumentBatch,
  syncCleanBatchRecordsToState,
} from '../src/utils/documentIntelligenceEngine';

let passCount = 0;
let failCount = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passCount++;
  } catch (err: any) {
    console.error(`FAIL  ${name}`);
    console.error('     ', err?.stack || err?.message || err);
    failCount++;
  }
}

async function run() {
  console.log('\n=== Reference Workbook Parity, Tax Audit 15-Sheet & Doc Intel Full Sync Suite ===\n');

  await test('1. Blank templates & defaults contain ZERO hardcoded client/sample values', () => {
    const masterInput = createDefaultMasterWorkbookInput();
    assert.equal(masterInput.assesseeName, '');
    assert.equal(masterInput.pan, '');
    assert.equal(masterInput.salary.basicDaBonus, 0);
    assert.equal(masterInput.salaryDetail?.basicSalary ?? 0, 0);
    assert.equal(masterInput.hpProperties?.length ?? 0, 0);
    assert.equal(masterInput.business.grossReceiptsTurnover, 0);
    assert.equal(masterInput.cgAssets?.length ?? 0, 0);
    assert.equal(masterInput.otherSources.savingsInterest, 0);
    assert.equal(masterInput.tds26asEntries?.length ?? 0, 0);
    assert.equal(masterInput.ftcEntries?.length ?? 0, 0);
    assert.equal(masterInput.foreignAssetEntries?.length ?? 0, 0);

    const blankPartners = createEmptyFirmPartners();
    assert.equal(blankPartners.length, 5);
    assert.ok(blankPartners.every((p) => p.eligibleCapitalBase === 0 && p.actualInterestPaid === 0 && p.actualRemunerationPaid === 0));
    const blankBlocks = createEmptyFirmAssetBlocks();
    assert.equal(blankBlocks.length, 9);
    assert.ok(blankBlocks.every((b) => b.openingWdv === 0 && b.additionsGt180Days === 0 && b.additionsLt180Days === 0 && b.deletions === 0));
    const blankAddl = createEmptyAdditionalDepRows();
    assert.equal(blankAddl.length, 3);
    assert.ok(blankAddl.every((a) => a.actualCostAdded === 0));
    const blankMsme = createEmptyMsmeSheetRows();
    assert.equal(blankMsme.length, 10);
    assert.ok(blankMsme.every((m) => m.amount === 0));
    assert.ok(createDefaultFirmChecklistRows().length >= 50);
  });

  await test('2. Partnership Firm Tax Audit: 15 worksheets, Form 3CD Cl 1-44, Sec 40(b)/32/43B(h) math & ExcelJS buffer', async () => {
    assert.equal(FIRM_AUDIT_WORKSHEET_INDEX.length, 15);
    assert.equal(STANDARD_3CD_CLAUSES.length, 44);

    const calc = computePartnershipFirmAuditCalculators({
      authorizedByDeed: true,
      netProfitPerPnl: 1200000,
      addBackRemunerationDebited: 400000,
      addBackInterestAbove12OrUnauth: 20000,
      addBackTaxProvisionOrDisallowed: 30000,
      lessIncomeTaxableOtherHeads: 50000,
      lessBroughtForwardDep: 0,
      totalInterestPaidToPartners: 140000,
      eligibleCapitalBaseFor12Pct: 1000000,
      actualRemunerationDebited: 950000,
      turnover: 25000000,
      digitalReceiptsPct: 97,
      cashPaymentsPct: 2,
      optedOut44AdWithin5Yrs: false,
      assetBlocks: [
        {
          id: 'blk1',
          blockName: 'Plant & Machinery',
          ratePct: 15,
          eligibleForAddlDep32iia: false,
          openingWdv: 1000000,
          additionsGt180Days: 200000,
          additionsLt180Days: 100000,
          deletions: 0,
        },
      ],
      msmeVendors: [
        {
          id: 'm1',
          vendorName: 'Micro Supplier',
          msmeCategory: 'Micro',
          writtenAgreement: true,
          invoiceDate: '2026-01-15',
          dueDate: '2026-02-14',
          paymentDate: '2026-04-10',
          amount: 150000,
        },
      ],
    });

    // Book Profit = 12L + 4L + 0.2L + 0.3L - 0.5L = 16,00,000
    // Max 40(b) on 16L = 90% of first 6L (5,40,000) + 60% of 10L (6,00,000) = 11,40,000
    assert.equal(calc.bookProfit, 1600000);
    assert.equal(calc.maxAllowableRemuneration, 1140000);
    assert.equal(calc.allowableRemuneration, 950000);
    assert.equal(calc.disallowedRemuneration, 0);

    // Depreciation: 15% on 12,00,000 (1,80,000) + 7.5% on 1,00,000 (7,500) = 1,87,500
    assert.equal(calc.totalSec32Depreciation, 187500);
    // MSME 43B(h): invoice 15-Jan + 45d writtenAgreement = 2026-03-01 (< 31-Mar), paid 10-Apr (> 31-Mar) => Disallowed 1,50,000
    assert.equal(calc.total43bhDisallowance, 150000);

    const buf = await buildFirmTaxAuditExcelJSBuffer({
      firmName: 'Test Partners LLP',
      clientCode: 'CL999',
      pan: 'AABFT1234F',
      fy: '2025-26',
      ay: '2026-27',
      auditorName: 'CA Verification',
      auditDate: '2026-09-25',
      checklistRows: createDefaultFirmChecklistRows(),
      partners: [{ id: 'p1', partnerName: 'Partner A', workingPartner: 'Yes', eligibleCapitalBase: 1000000, actualInterestPaid: 120000, actualRemunerationPaid: 950000 }],
      bookProfitInputs: {
        netProfitPerPnl: 1200000,
        addBackRemunerationDebited: 400000,
        addBackInterestAbove12OrUnauth: 20000,
        addBackTaxProvisionOrDisallowed: 30000,
        lessIncomeTaxableOtherHeads: 50000,
        lessBroughtForwardDep: 0,
        authorizedByDeed: true,
      },
      assetBlocks: [{ id: 'blk1', blockName: 'Plant & Machinery', ratePct: 15, eligibleForAddlDep32iia: false, openingWdv: 1000000, additionsGt180Days: 200000, additionsLt180Days: 100000, deletions: 0 }],
      addlDepRows: [],
      msmeRows: [{ id: 'm1', vendorName: 'Micro Supplier', msmeCategory: 'Micro', writtenAgreement: true, invoiceDate: '2026-01-15', dueDate: '2026-03-01', paymentDate: '2026-04-10', amount: 150000, agreedCreditDays: 45 }],
      disclosures: createDefaultDisclosureRows(),
      taxSummary: { taxableFirmIncome: 650000, firmBasicTax30: 195000, firmSurcharge12: 0, firmCess4: 7800, firmTotalTax: 202800 },
      applicability: { turnover: 25000000, digitalReceiptsPct: 97, cashPaymentsPct: 2, optedOut44AdWithin5Yrs: false, qualifies10CrProviso: true, auditLimit44AB: 100000000, sec44abRequired: false, presumptiveProfit44AD: 1530000 },
    });

    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buf);
    assert.equal(loaded.worksheets.length, 17); // Index + 15 reference sheets + Formula Register
    assert.ok(loaded.getWorksheet('Index'));
    assert.ok(loaded.getWorksheet('11. Remuneration Calc'));
    assert.ok(loaded.getWorksheet('12. Depreciation Calc'));
    assert.ok(loaded.getWorksheet('13. MSME Sec43B(h)'));
    assert.ok(loaded.getWorksheet('Formula Register'));
  });

  await test('3. Master Tax Computation: 9 reference sheets, NR 15% CG surcharge cap, FTC MIN(), & ExcelJS 10-sheet live formula buffer', async () => {
    assert.equal(REFERENCE_WORKBOOK_SHEETS.length, 9);

    const input = createDefaultMasterWorkbookInput({
      fy: '2026-27',
    });
    input.assesseeName = 'Test Individual Assessee';
    input.pan = 'ABCPT1234D';
    input.entityType = 'Individual';
    input.residentialStatus = 'NR';
    input.salary.basicDaBonus = 6000000;
    input.cgAssets = [
      {
        id: 'cg1',
        assetDescription: 'Listed Shares',
        assetCategory: 'Listed Equity / Eq. MF',
        acquisitionDate: '2022-01-10',
        transferDate: '2026-06-15',
        holdingPeriodMonths: 53,
        fullValueConsideration: 25000000,
        transferExpenses: 0,
        costOfAcquisition: 5000000,
        improvementCost: 0,
        fmvJan2018Grandfathered: 0,
        useIndexation: false,
        indexedCostOverride: 0,
        exemptionSection: 'None',
        exemptionAmount: 0,
      },
    ];
    input.ftcEntries = [
      {
        id: 'ftc1',
        countryName: 'US',
        incomeHead: 'Other Sources',
        foreignIncomeInr: 400000,
        foreignTaxForeignCurrency: 0,
        rbiTtBuyRate: 1,
        foreignTaxInr: 100000,
        indianTaxOnSuchIncome: 80000,
      },
    ];
    input.tds26asEntries = [
      {
        id: 'tds1',
        deductorName: 'Acme Corp',
        tan: 'MUMA12345B',
        section2025: 'Sec 392',
        amountPaidCredited: 6000000,
        tdsPer26AS: 1200000,
        tdsPerBooks: 1200000,
      },
    ];

    const wbRes = computeMasterTaxWorkbook(input);
    // FTC MIN(indianTax=80000, foreignTaxPaid=100000) -> 80,000
    assert.equal(wbRes.page2.activeTaxSummary.ftcAndMatCredits, 80000);
    assert.equal(wbRes.page2.activeTaxSummary.tdsTcsCredits, 1200000);
    // Total Income > 2 Cr (Salary 59.25L + LTCG 2Cr = 2.5925 Cr): G210 Guard caps surcharge at 15% (not 25%)!
    const grossTax = wbRes.page2.activeTaxSummary.normalTax + wbRes.page2.activeTaxSummary.specialRateTax;
    assert.ok(wbRes.page2.activeTaxSummary.surcharge <= Math.round(grossTax * 0.15) + 5);
    assert.ok(wbRes.page2.activeTaxSummary.grossTaxLiability > 0);

    const buf = await buildMasterTaxWorkbookExcelJSBuffer(wbRes);
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
    assert.equal(loaded.worksheets.length, 10); // 9 reference sheets + Formula Register
    assert.ok(loaded.getWorksheet('Dashboard'));
    assert.ok(loaded.getWorksheet('Assessee Details'));
    assert.ok(loaded.getWorksheet('Tax Computation'));
    assert.ok(loaded.getWorksheet('Advance Tax'));
    assert.ok(loaded.getWorksheet('TDS Credit - 26AS'));
    assert.ok(loaded.getWorksheet('Foreign Tax Credit'));
    assert.ok(loaded.getWorksheet('Foreign Assets & Income'));
    assert.ok(loaded.getWorksheet('Special Income Tax Rates'));
    assert.ok(loaded.getWorksheet('Quick Reference & Methods'));
    assert.ok(loaded.getWorksheet('Formula Register'));

    const ftcSheet = loaded.getWorksheet('Foreign Tax Credit')!;
    const ftcFormula = (ftcSheet.getCell('H5').value as any)?.formula;
    assert.equal(ftcFormula, 'MIN(F5,G5)');
    const compSheet = loaded.getWorksheet('Tax Computation')!;
    const roundFormula = (compSheet.getCell('C24').value as any)?.formula;
    assert.equal(roundFormula, 'ROUND(MAX(0,C22-C23),-1)');
  });

  await test('4. AY 2026-27 CBDT Validation Rules: ITR-1 allows up to 2 HPs, flags 3 HPs, Sec 234-I & Buyback 46A', () => {
    const ret = createEmptyCanonicalItrReturn({
      clientCode: 'CL001',
      formType: 'ITR-1',
      ay: '2026-27',
      fy: '2025-26',
    });
    ret.personalInfo.pan = 'ABCDE1234F';
    ret.personalInfo.surNameOrOrgName = 'VERMA';
    ret.verification.assesseeFullName = 'RAHUL VERMA';
    ret.verification.verifierPan = 'ABCDE1234F';
    ret.verification.place = 'Delhi';
    ret.bankAccounts = [
      { id: 'b1', ifsc: 'HDFC0000123', bankName: 'HDFC', accountNumber: '1234567890', accountType: 'Savings', useForRefund: true, source: 'manual' },
    ];
    ret.houseProperties = [
      { id: 'hp1', address: 'Prop 1', pinCode: '110001', ownershipType: 'Self-Occupied', grossRentReceived: 0, unrealizedRent: 0, municipalTaxPaid: 0, interestBorrowed24b: 120000, arrearsReceived25A: 0 },
      { id: 'hp2', address: 'Prop 2', pinCode: '110002', ownershipType: 'Let-Out', grossRentReceived: 240000, unrealizedRent: 0, municipalTaxPaid: 10000, interestBorrowed24b: 50000, arrearsReceived25A: 0 },
    ];

    const compStub = {
      grossSalary: 900000, netSalary: 825000, hpNetIncome: 100000, pgbpNetIncome: 0, cgNetIncome: 0, osNetIncome: 25000,
      grossTotalIncome: 950000, deductionsViaTotal: 0, totalIncome: 950000, normalTax: 0, specialRateTax: 0, rebate87A: 0,
      surcharge: 0, cess: 0, totalTaxLiability: 0, totalTaxesPaid: 0, netPayableOrRefund: 0, citationSummary: 'AY 2026-27',
    };

    const twoHpCheck = evaluateReturnValidationRules(ret, compStub);
    assert.equal(twoHpCheck.blockingErrors.some((e) => e.ruleId === 'RULE-GEN-005'), false);

    // Adding 3rd HP triggers RULE-GEN-005
    ret.houseProperties.push({ id: 'hp3', address: 'Prop 3', pinCode: '110003', ownershipType: 'Self-Occupied', grossRentReceived: 0, unrealizedRent: 0, municipalTaxPaid: 0, interestBorrowed24b: 0, arrearsReceived25A: 0 });
    const threeHpCheck = evaluateReturnValidationRules(ret, compStub);
    assert.equal(threeHpCheck.blockingErrors.some((e) => e.ruleId === 'RULE-GEN-005'), true);

    // Revised return Sec 234-I warning
    ret.personalInfo.filingSection = '139(5)';
    const revWarn = evaluateReturnValidationRules(ret, compStub);
    assert.equal(revWarn.defectWarnings.some((w) => w.ruleId === 'RULE-REV-234I'), true);
    ret.personalInfo.revisedReturn234IFee = 0;
    const revCleared = evaluateReturnValidationRules(ret, compStub);
    assert.equal(revCleared.defectWarnings.some((w) => w.ruleId === 'RULE-REV-234I'), false);

    // ITR-2 Buyback 2(22)(f) / 46A cross-check
    const ret2 = createEmptyCanonicalItrReturn({ clientCode: 'CL001', formType: 'ITR-2', ay: '2026-27', fy: '2025-26' });
    ret2.otherSources.buybackDeemedDividend = 250000;
    const bbWarn = evaluateReturnValidationRules(ret2, compStub);
    assert.equal(bbWarn.disallowanceWarnings.some((w) => w.ruleId === 'RULE-BUYBACK-46A'), true);
    ret2.capitalGains.buybackLoss46A = 180000;
    const bbCleared = evaluateReturnValidationRules(ret2, compStub);
    assert.equal(bbCleared.disallowanceWarnings.some((w) => w.ruleId === 'RULE-BUYBACK-46A'), false);
  });

  await test('5. Multi-File Doc Intel -> Client Creation (PIN State) -> ITR-1 to ITR-2 Escalation -> Provenance -> Central Vault Governance', async () => {
    const state0 = blankState();
    state0.ui.fy = '2025-26';

    const form16Txt = [
      'FORM 16',
      'Certificate under section 203 of the Income-tax Act, 1961 for Tax Deducted at Source on Salary',
      'Name and address of the Employer: ACME TECH SERVICES PVT LTD',
      'TAN of the Deductor: DELA12345B',
      'Name and address of the Employee: ANANYA SHARMA',
      'Address: 42 Connaught Place New Delhi 110001',
      'PAN of the Employee: BGTPS4321K',
      'Assessment Year: 2026-27',
      'Gross Salary u/s 17(1): 1450000',
      'Income chargeable under the head Salaries: 1375000',
      'Total tax deducted u/s 192: 145000',
    ].join('\n');

    const toBuf = (txt: string): ArrayBuffer => Uint8Array.from(Buffer.from(txt, 'utf8')).buffer;

    const batch1 = await processMultiFileDocumentBatch(
      [{ fileName: 'Form16_Ananya_AY2627.txt', sizeBytes: form16Txt.length, mimeType: 'text/plain', buffer: toBuf(form16Txt) }],
      {
        clients: state0.clients,
        existingRecords: [],
        selectedClientCode: '',
        uploaderName: 'Auditor',
        defaultFy: '2025-26',
      }
    );

    const state1Pre = { ...state0, documentIntelligenceRecords: batch1.newRecords };
    const sync1 = syncCleanBatchRecordsToState({
      state: state1Pre,
      docIds: batch1.newRecords.map((r) => r.docId),
      actorName: 'Auditor',
      autoCreateClientFromPan: true,
    });

    assert.equal(sync1.createdClients.length, 1);
    const createdClient = sync1.createdClients[0];
    assert.equal(createdClient.pan, 'BGTPS4321K');
    assert.equal(createdClient.state, 'Delhi');
    assert.equal(sync1.nextState.itrFilings?.[0]?.itrForm, 'ITR-1');
    assert.equal(sync1.nextState.centralDocuments?.length, 1);
    assert.equal(sync1.nextState.centralDocuments?.[0].clientCode, createdClient.code);

    const canon1 = sync1.nextState.canonicalItrReturns?.[`${createdClient.code}|2026-27|ITR-1`];
    assert.ok(canon1);
    assert.ok(canon1.fieldProvenance['personalInfo.pan']);
    assert.ok(canon1.fieldProvenance['salary.salary17_1']);

    // Now upload a Capital Gains Mutual Fund Statement for same PAN -> should escalate ITR-1 -> ITR-2 and carry forward salary/TDS!
    const cgTxt = [
      'MUTUAL FUND CAPITAL GAINS STATEMENT',
      'Taxpayer Name: ANANYA SHARMA',
      'PAN: BGTPS4321K',
      'FY 2025-26 (AY 2026-27)',
      'Short Term Capital Gain (Equity): 85000',
      'Long Term Capital Gain (Equity 112A): 240000',
    ].join('\n');

    const batch2 = await processMultiFileDocumentBatch(
      [{ fileName: 'CapitalGains_MF_FY2526.txt', sizeBytes: cgTxt.length, mimeType: 'text/plain', buffer: toBuf(cgTxt) }],
      {
        clients: sync1.nextState.clients,
        existingRecords: sync1.nextState.documentIntelligenceRecords || [],
        selectedClientCode: '',
        uploaderName: 'Auditor',
        defaultFy: '2025-26',
      }
    );

    const state2Pre = {
      ...sync1.nextState,
      documentIntelligenceRecords: [...batch2.newRecords, ...(sync1.nextState.documentIntelligenceRecords || [])],
    };
    const sync2 = syncCleanBatchRecordsToState({
      state: state2Pre,
      docIds: batch2.newRecords.map((r) => r.docId),
      actorName: 'Auditor',
      autoCreateClientFromPan: true,
    });

    assert.equal(sync2.createdClients.length, 0);
    assert.equal(sync2.nextState.itrFilings?.length, 1);
    assert.equal(sync2.nextState.itrFilings?.[0]?.itrForm, 'ITR-2');
    assert.equal(sync2.nextState.centralDocuments?.length, 2);

    const canon2 = sync2.nextState.canonicalItrReturns?.[`${createdClient.code}|2026-27|ITR-2`];
    assert.ok(canon2);
    assert.ok(canon2.salary.salary17_1 > 0, 'Salary carried forward on ITR-1 -> ITR-2 upgrade');
    assert.ok(canon2.capitalGains.ltcg112A_computed >= 240000 || canon2.capitalGains.stcg111A >= 85000 || canon2.capitalGains.stcgOthers !== 0);
    assert.ok(canon2.fieldProvenance['personalInfo.pan']);

    // Hydrate Master Tax Computation Workbook from State
    const hydrated = hydrateMasterWorkbookFromDocIntel(sync2.nextState, createdClient.code, '2025-26');
    assert.ok(hydrated.hydratedRecordsCount >= 2);
    assert.ok(hydrated.input.salary.basicDaBonus > 0);
    assert.ok((hydrated.input.tds26asEntries?.length || 0) >= 1);
  });

  if (failCount > 0) {
    console.error(`\nFailed ${failCount} test(s). Passed ${passCount}.\n`);
    process.exit(1);
  }
  console.log(`\nAll ${passCount} parity verification tests passed.\n`);
}

void run();
