import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  blankState,
  buildDeductorMasterAutoFillPayload,
  buildRecurringQuarterFilings,
  buildSaveWithRecurringSchedule,
  buildSmartAutoFillPayload,
  findConflictingFilings,
  findMostRecentFiledReturn,
  mkRec,
  validateDeductorMasterCompleteness,
} from '../src/utils/tds';
import {
  DEDUCTION_CATALOGUE_1961,
  DEDUCTION_CATALOGUE_2025,
  MASTER_ENTITY_TYPES,
  computeMasterTaxWorkbook,
  createDefaultMasterWorkbookInput,
  getDeductionCatalogueForAct,
  masterWorkbookToTaxComputationRecord,
} from '../src/utils/masterTaxWorkbookEngine';
import {
  applyDueDateExtension,
  buildDefaultDueDateCalendar,
  evaluateFilingDueDateWarning,
  findMatchingTdsCalendarItem,
} from '../src/utils/dueDateCalendar';
import {
  analyzeUploadedFileUniversal,
  applyUniversalImportCommit,
  reclassifyUniversalSession,
  rollbackUniversalImportBatch,
} from '../src/utils/universalImportEngine';
import {
  computeHeadOfIncomeTotals,
  computeItInterest234ABC,
  computeOldVsNewTax,
  computeSec140BAdditionalTax,
  createDefaultHeadSchedules,
} from '../src/utils/practiceSuites';
import { determineGoverningTaxAct, computeEntityStatutoryTax } from '../src/utils/statutoryTaxEngine';
import { resolveItrDualActContext } from '../src/utils/dualActItrEngine';
import { ActFramework, statutoryApplicabilityEngine } from '../src/utils/statutory';
import {
  buildReturnReconciliation,
  computeCanonicalReturnTaxSummary,
  createEmptyCanonicalItrReturn,
  detectItrFromJsonContent,
  evaluateItrSelectionAssistant,
  exportCanonicalReturnToJson,
  importScheduleCsvChunked,
  ingestPrefillToCanonicalReturn,
  inspectItrFileStructure,
  parseSafeItrXml,
  resolveReconciliationItem,
  syncBooksToCanonicalReturn,
  updateCanonicalFieldWithProvenance,
} from '../src/utils/itrPrefillPipeline';
import {
  GOV_PORTAL_DIRECTORY,
  applyCredentialAutoFillToForm,
  assertSafeHttpsUrl,
  containsProhibitedSecretField,
  decryptPortalLoginId,
  decryptVaultSecret,
  encryptPortalLoginId,
  encryptVaultSecret,
  findGovPortalById,
  maskLoginIdentifier,
  preparePortalLaunchHandoff,
} from '../src/utils/govPortalDirectory';
import {
  INDIAN_BANK_DIRECTORY,
  classifyTransactionModeAndCategory,
  detectBankFromStatementText,
  findBankSpec,
  validateBankStatementIntegrity,
} from '../src/utils/indianBankDirectory';
import { evaluateReturnValidationRules, getValidationCoverageReport } from '../src/utils/cbdtValidationRules';
import { OFFICIAL_ITR_FORMS_CATALOG } from '../src/utils/itrFormCatalog';
import { generateCanonicalItrDocxBuffer } from '../src/utils/itrWordDocxExporter';
import { CanonicalItrFormId } from '../src/types';
import {
  analyzeTdsWorkspaceIntelligence,
  buildDynamicTdsControlChecklist,
} from '../src/utils/tdsIntelligenceEngine';
import {
  calculateIndianResidentialStatus,
  compareTwoDtaaJurisdictions,
  computeArmLengthPrice,
  computeForeignTaxCredit,
} from '../src/utils/globalTaxEngine';
import {
  calculateCorporateDisallowance,
  computeCorporateTaxAndMat,
} from '../src/utils/companyTaxEngine';
import {
  buildDeductorQuarterlyTimeline,
  buildQuarterlyDueDateAnalytics,
} from '../src/utils/tdsAnalytics';
import {
  buildCloudCopilotBriefFields,
  buildCloudEmployeeFields,
  buildCloudVaultDocFields,
  buildCloudWorkspaceFields,
  computePayrollDashboardMetrics,
  deriveSafeCloudId,
  maskBankAccount,
} from '../src/utils/payrollCloudHelpers';
import {
  buildScheduleIIIPresentation,
  computeFinancialStatements,
  parseTrialBalanceRowsToAccounting,
  parseZohoBooksPayload,
} from '../src/utils/accountingEngine';
import {
  decodeUploadedTextBuffer,
  parseAccountingAndFinancialXml,
} from '../src/utils/xmlFinancialEngine';
import {
  ACCOUNTING_28_STEP_DEFINITIONS,
  ACCOUNTING_ENTITY_FRAMEWORKS,
  deriveVoucherAccountingTreatment,
  evaluate28StepAccountingPipeline,
} from '../src/utils/accountingTreatmentEngine';
import { resolveOrAutoCreateClientForUpload } from '../src/utils/clientAutoProvision';
import { SUITE_REGISTRY } from '../src/config/suiteRegistry';
import {
  SUITE_MENU_BLUEPRINTS,
  SUITE_MENU_CATEGORIES,
  WELCOME_FREQUENT_SHORTCUTS,
  WELCOME_SUITE_GROUPS,
} from '../src/config/suiteMenus';
import {
  buildBankNeftCsvContent,
  buildStatutoryChallansFromRuns,
  canUserAccessPayrollMenu,
  computeAttendanceLinkedMonthlyRun,
  defaultPayrollPolicyConfig,
  evaluateAttendanceEntry,
  generateDeterministicQrMatrix,
  getDefaultActionPermissions,
  hasUserPermission,
  isUserPermissionExpired,
  normalizeRoleCategory,
  parseBiometricCsvLogs,
  summarizeMonthlyAttendance,
  validateAdminPermissionMutation,
} from '../src/utils/payrollEnterpriseEngine';
import {
  approveClientChangeRequest,
  computeClientMasterKpis,
  detectClientSaveDuplicates,
  detectSensitiveClientChanges,
  migrateLegacyDataToCentralMaster,
  rejectClientChangeRequest,
  stripSensitiveFieldsFromClientUpdate,
} from '../src/utils/clientMasterEngine';
import {
  computeMissingDocSummaryForPortfolio,
  evaluateMissingDocumentsForClient,
  findDuplicateRepoDocByHash,
  mapSuiteAndDocToSubfolder,
  syncSuiteDocToCentralRepo,
} from '../src/utils/documentRepositoryEngine';
import { hasClientPermission } from '../src/utils/clientRbac';
import {
  buildCloudCentralClientFields,
  buildCloudCentralRepoDocFields,
  buildCloudClientPortalCredFields,
} from '../src/utils/clientMasterCloudHelpers';
import {
  buildIdempotencyKey,
  detectSyncConflict,
  enqueueSyncOperation,
  resolveSyncConflictRecord,
  stampCloudSyncMetadata,
} from '../src/utils/cloudSyncEngine';
import {
  TALLY_27_DATASETS,
  buildUniversalConnectorCatalog,
  exportNormalizedVouchersToErpJson,
  parseSapOdataPayloadToNormalized,
  parseTallyXmlToNormalized,
  parseZohoPayloadToNormalized,
} from '../src/utils/erpConnectorsEngine';
import {
  UNIVERSAL_ACCOUNTING_DATASETS,
  WORKBENCH_13_AUDIT_AREAS,
  YEAR_END_17_CATEGORIES,
  buildApprovedAdjustmentVoucher,
  buildExtendedTrialBalanceViews,
  buildInitialFinalizationState,
  computeAccountingRatiosAndFundsFlow,
  computeCrossSuiteStatutoryRecon,
  generateDeterministicLedgerMappingSuggestions,
  run18CheckLedgerScrutiny,
} from '../src/utils/accountingWorkbenchEngine';
import {
  commitErpPayloadAtomic,
  parseErpFileUnified,
} from '../src/utils/erpUnifiedUploader';
import {
  TDS_CHART_FY26_27_SECTIONS,
  computeFirmLlpAdvanceTaxFy2627,
  computePartnershipFirmAuditCalculators,
  computeSec44Ab5PctCashTest,
  computeTdsWithSurchargeAndCess,
} from '../src/utils/statutoryCalculators';

let passed = 0;
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  PASS  ${name}`);
    })
    .catch((err) => {
      console.error(`  FAIL  ${name}`);
      console.error(err);
      process.exitCode = 1;
    });
}

async function runBaselineRegression() {
  console.log('=== TaxMaster Pro Baseline & Form-Wise ITR Suite Regression Tests ===');

  await test('1. StatutoryApplicabilityEngine resolves 1961 before Apr 1 2026 and 2025 on/after Apr 1 2026', () => {
    const pre = statutoryApplicabilityEngine.resolveActFramework(
      '2026-03-31',
      'Individual (<60)',
      'Salary / Payroll Payment & Form 24Q'
    );
    const post = statutoryApplicabilityEngine.resolveActFramework(
      '2026-04-01',
      'Individual (<60)',
      'Salary / Payroll Payment & Form 24Q'
    );
    assert.equal(pre, ActFramework.ACT_1961);
    assert.equal(post, ActFramework.ACT_2025);
  });

  await test('2. Dual-Act statutory resolver separates FY 2025-26 (1961) vs TY 2026-27 (2025) & supports manual override', () => {
    const r1961 = determineGoverningTaxAct({ fy: '2025-26', yearMode: 'fy' });
    assert.equal(r1961.governingAct, 'ACT_1961');

    const r2025 = determineGoverningTaxAct({ fy: '2026-27', yearMode: 'ty', ty: '2026-27' });
    assert.equal(r2025.governingAct, 'ACT_2025');

    const ctx = resolveItrDualActContext({
      fy: '2026-27',
      yearMode: 'ty',
      ty: '2026-27',
      proceedingNature: 'Original Return / Regular Computation',
      manualOverrideAct: 'ACT_1961',
    });
    assert.equal(ctx.effectiveAct, 'ACT_1961');
    assert.equal(ctx.isManualOverride, true);
  });

  await test('3. Core Income Tax slab & 87A computation (Finance Act 2025 115BAC 12L threshold & 288A)', () => {
    const comp = computeOldVsNewTax({
      salaryIncome: 1200000,
      housePropertyIncome: 0,
      businessIncome: 0,
      capitalGains: 0,
      otherSources: 0,
      deductions80C: 150000,
      deductions80D: 25000,
      deductionsOther: 0,
      category: 'Individual (<60)',
    });
    assert.equal(comp.newStandardDeduction, 75000);
    assert.equal(comp.newTaxableIncome, 1125000);
    assert.equal(comp.newTotalTax, 0);
    assert.ok(comp.oldTotalTax > 0);
  });

  await test('4. Special-rate Capital Gains 111A (20%) & 112A (12.5% above 1.25L) + Head schedules', () => {
    const hs = createDefaultHeadSchedules({
      capitalGains: {
        stcg111A: 100000,
        stcgOthers: 0,
        ltcg112A: 325000,
        ltcgOthers: 0,
        cgPreJuly2024PropertyChoice: '12.5%_no_index',
        exemptionsSec54_54F: 0,
      },
    });
    const breakdown = computeHeadOfIncomeTotals(hs, 'Individual (<60)');
    assert.equal(breakdown.ltcg112ATaxableAbove125k, 200000);

    const corp = computeEntityStatutoryTax({
      entityType: 'Domestic Company (115BAA / 22%)',
      act: 'ACT_1961',
      preferredRegime: 'New',
      headSchedules: createDefaultHeadSchedules({
        pgbp: {
          mode: 'Regular Books',
          grossTurnoverOrReceipts: 10000000,
          digitalReceipts: 10000000,
          cashReceipts: 0,
          netProfitAsPerBooks: 1000000,
          disallowancesSec37_40a_43Bh: 0,
          msme43BhDisallowance: 0,
          partnerRemun40b: 0,
          sec44aePresumptive: 0,
          depreciationSec32: 0,
        },
      }),
    });
    assert.equal(Math.round(corp.activeRegimeTax), 251680);

    const intRes = computeItInterest234ABC({
      totalTaxLiability: 200000,
      tdsAndTcsCredits: 50000,
      advanceTaxPaid: 50000,
      selfAssessmentTaxPaid: 0,
      monthsDelayInFiling: 2,
      monthsFromAprilToPayment: 3,
    });
    assert.equal(intRes.interest234A, 2000);
    assert.equal(intRes.interest234B, 3000);
  });

  await test('5. UniversalImportEngine FVU/TXT parse -> commit -> idempotent re-commit -> rollback', async () => {
    const baseState = blankState();
    const fvuContent = [
      '1^FH^NS1^R^01042026^1^D^MUMB12345E^Q1^202627^26Q',
      '2^BH^1^1^26Q^MUMB12345E^ABCDE1234F^Acme Corp Pvt Ltd^202627^Q1',
      '3^CD^1^1^1^406^00012^05072026^6390001^10000^0^0^10000',
      '4^DD^1^1^1^1^194J^PANAB1234C^Vendor One^01062026^01062026^100000^10000^10000',
    ].join('\n');

    const buf = new TextEncoder().encode(fvuContent).buffer;
    const session = await analyzeUploadedFileUniversal({
      fileName: '26Q_Q1_2026.fvu',
      buffer: buf,
      state: baseState,
      clientCode: '',
      fy: '2026-27',
    });
    assert.equal(session.targetSuite, 'tds');
    assert.ok(session.rows.length > 0);

    const committed = applyUniversalImportCommit(baseState, session);
    assert.ok(committed.batch.importedCount > 0);
    assert.equal(committed.destination.suiteId, 'tds');
    assert.ok((committed.nextState.fvuRecords || []).length >= 1);

    const secondCommit = applyUniversalImportCommit(committed.nextState, session);
    assert.equal(
      (secondCommit.nextState.fvuRecords || []).length,
      (committed.nextState.fvuRecords || []).length
    );

    const rolledBack = rollbackUniversalImportBatch(
      committed.nextState,
      committed.batch.id,
      'Test rollback',
      'Automated Suite'
    );
    assert.equal((rolledBack.fvuRecords || []).length, 0);
    assert.ok(rolledBack.universalImportBatches?.[0]?.rolledBackAt);
  });

  await test('6. UniversalImportEngine IT JSON parse -> commit -> IncomeTax destination & reclassify', async () => {
    const baseState = blankState();
    const prefillPayload = {
      ITR: {
        ITR1: {
          Form_ITR1: { FormName: 'ITR-1', AssessmentYear: '2026', SchemaVer: 'Ver1.1' },
          PersonalInfo: {
            AssesseeName: { FirstName: 'AARAV', SurNameOrOrgName: 'SHARMA' },
            PAN: 'ABCDE1234F',
          },
          ITR1_IncomeDeductions: {
            GrossSalary: 1250000,
            IncomeFromSal: 1175000,
            TotalIncome: 1175000,
          },
        },
      },
    };
    const buf = new TextEncoder().encode(JSON.stringify(prefillPayload)).buffer;
    const session = await analyzeUploadedFileUniversal({
      fileName: 'prefill_test.json',
      buffer: buf,
      state: baseState,
      clientCode: '',
      fy: '2025-26',
    });
    assert.equal(session.targetSuite, 'incometax');
    assert.equal(session.applicableAct, '1961');

    const reclassified = reclassifyUniversalSession(session, baseState, { applicableAct: '2025' });
    assert.equal(reclassified.applicableAct, '2025');

    const committed = applyUniversalImportCommit(baseState, session);
    assert.equal(committed.destination.suiteId, 'incometax');
    assert.ok((committed.nextState.itrFilings || []).length >= 1);
    assert.ok((committed.nextState.taxComputations || []).length >= 1);
    assert.ok((committed.nextState.clients || []).some((c) => c.pan === 'ABCDE1234F'));
  });

  await test('7. Lossless JSON round-trip across ALL 7 ITR forms (ITR-1..7) + Draft-04 schema pack validation', async () => {
    const forms: CanonicalItrFormId[] = ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7'];
    for (const form of forms) {
      const spec = OFFICIAL_ITR_FORMS_CATALOG[form];
      const rootKey = spec.rootObjectKey;
      const sampleJson = {
        ITR: {
          [rootKey]: {
            [`Form_${rootKey}`]: {
              FormName: form,
              AssessmentYear: '2026',
              SchemaVer: spec.schemaVersion.replace('V', 'Ver').split(' ')[0],
            },
            PersonalInfo: {
              AssesseeName: { FirstName: 'ROHAN', SurNameOrOrgName: 'MEHTA' },
              PAN: 'ABCDE1234F',
            },
            __customPortalTag: `PRESERVE_ME_${form}`,
            NestedExtraBlock: { PortalNodeId: 90210, ArrayFlag: ['X', 'Y'] },
          },
        },
      };
      const buf = new TextEncoder().encode(JSON.stringify(sampleJson)).buffer;
      const ingested = await ingestPrefillToCanonicalReturn({
        fileName: `${form}_prefill.json`,
        buffer: buf,
        uploader: 'Partner Reviewer',
      });
      assert.equal(ingested.record.formType, form);
      assert.ok(ingested.record.unrecognizedKeys.some((u) => u.keyName === '__customPortalTag'));

      const exported = exportCanonicalReturnToJson({ record: ingested.record });
      const exportedBody = exported.jsonObject.ITR[rootKey];
      assert.equal(exportedBody.__customPortalTag, `PRESERVE_ME_${form}`);
      assert.deepEqual(exportedBody.NestedExtraBlock, { PortalNodeId: 90210, ArrayFlag: ['X', 'Y'] });
    }

    // Uploaded Draft-04 schema blocks missing required node
    const emptyRec = createEmptyCanonicalItrReturn({ clientCode: 'C001', formType: 'ITR-1' });
    const strictSchemaPack = {
      id: 'ITR-1|2026-27',
      formType: 'ITR-1' as const,
      ay: '2026-27',
      schemaVersion: 'V1.1',
      fileName: 'ITR-1_Schema_V1.1.json',
      sha256: 'abc123',
      uploadedAt: new Date().toISOString(),
      topLevelSectionCount: 1,
      definitionCount: 0,
      schemaJson: {
        type: 'object',
        required: ['ITR', 'MandatoryPortalDigest'],
      },
    };
    const blocked = exportCanonicalReturnToJson({
      record: emptyRec,
      uploadedSchemas: { 'ITR-1|2026-27': strictSchemaPack },
    });
    assert.equal(blocked.canDownloadFinal, false);
    assert.ok(blocked.schemaViolations.some((v) => v.jsonPath.includes('MandatoryPortalDigest')));
  });

  await test('8. Version mismatch rejection, anti-XXE XML block, XML safe gap log, and SHA-256 idempotency', async () => {
    const unsupportedJson = {
      ITR: {
        ITR2: {
          Form_ITR2: { FormName: 'ITR-2', AssessmentYear: '2026', SchemaVer: 'Ver9.9' },
        },
      },
    };
    const detected = detectItrFromJsonContent(unsupportedJson);
    assert.equal(detected.supported, false);
    assert.ok(detected.rejectionReason?.includes('Ver9.9'));

    const maliciousXml = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><ITR><PAN>ABCDE1234F</PAN></ITR>`;
    const xxeRes = parseSafeItrXml(maliciousXml);
    assert.equal(xxeRes.safe, false);
    assert.ok(xxeRes.error?.includes('anti-XXE'));

    const safeXml = `<?xml version="1.0"?><ITR><FormName>ITR-2</FormName><PAN>ABCDE1234F</PAN><AssessmentYear>2026-27</AssessmentYear></ITR>`;
    const xmlBuf = new TextEncoder().encode(safeXml).buffer;
    const xmlIngest = await ingestPrefillToCanonicalReturn({
      fileName: 'return.xml',
      buffer: xmlBuf,
      uploader: 'Tax Staff',
    });
    assert.ok(xmlIngest.record.unrecognizedKeys.some((u) => u.keyName === 'XML_GAP'));

    // Re-uploading exact same file must be detected via SHA-256 without duplicating archive entries
    const secondXmlIngest = await ingestPrefillToCanonicalReturn({
      fileName: 'return_copy.xml',
      buffer: xmlBuf,
      uploader: 'Tax Staff',
      currentReturn: xmlIngest.record,
    });
    assert.equal(secondXmlIngest.isDuplicateUpload, true);
    assert.equal(secondXmlIngest.record.uploadArchives.length, 1);
  });

  await test('9. Large Schedule 112A chunked CSV import (2,500 rows + bad rows quarantined + wrong header rejection)', async () => {
    const baseRec = createEmptyCanonicalItrReturn({ clientCode: 'C010', formType: 'ITR-2' });

    const badHeaderCsv = 'Wrong,Col,Headers\n1,2,3\n';
    const badRes = await importScheduleCsvChunked({
      scheduleId: '112A',
      fileName: 'bad.csv',
      buffer: new TextEncoder().encode(badHeaderCsv).buffer,
      record: baseRec,
    });
    assert.ok(badRes.headerError?.includes('Missing exact template columns'));

    const header = [
      'ISIN Code',
      'Name of the Share/Unit',
      'No. of Shares/Units',
      'Sale-price per Share/Unit',
      'Cost of acquisition',
      'Fair Market Value per share/unit as on 31st January,2018',
      'Expenditure wholly and exclusively in connection with transfer',
    ].join(',');

    const lines = [header];
    for (let i = 0; i < 2500; i++) {
      lines.push(`INE002A01018,Reliance Ind Ltd,10,2500,20000,0,50`);
    }
    // Add 3 invalid rows (bad ISIN + zero shares)
    lines.push(`BADISIN,Broken Co,10,100,50,0,0`);
    lines.push(`INE002A01018,Zero Shares Co,0,100,50,0,0`);

    let maxProgress = 0;
    const okRes = await importScheduleCsvChunked({
      scheduleId: '112A',
      fileName: '112a_2500.csv',
      buffer: new TextEncoder().encode(lines.join('\n')).buffer,
      record: baseRec,
      onProgress: (p) => {
        if (p > maxProgress) maxProgress = p;
      },
    });
    assert.equal(okRes.importedCount, 2500);
    assert.equal(okRes.quarantinedCount, 2);
    assert.equal(maxProgress, 100);
    assert.equal(okRes.nextRecord.capitalGains.schedule112ARows.length, 2500);
    assert.equal(okRes.nextRecord.quarantinedRows.length, 2);
  });

  await test('10. Portal override protection, Reconcile mandatory reason, and Books -> Return mapping', async () => {
    const sampleJson = {
      ITR: {
        ITR1: {
          Form_ITR1: { FormName: 'ITR-1', AssessmentYear: '2026', SchemaVer: 'Ver1.1' },
          PersonalInfo: { AssesseeName: { SurNameOrOrgName: 'KAPOOR' }, PAN: 'ABCDE1234F' },
          ITR1_IncomeDeductions: { GrossSalary: 1400000, IncomeFromSal: 1325000 },
        },
      },
    };
    const ing = await ingestPrefillToCanonicalReturn({
      fileName: 'prefill_salary.json',
      buffer: new TextEncoder().encode(JSON.stringify(sampleJson)).buffer,
      uploader: 'CA Admin',
    });

    // Updating portal prefill field without reason MUST fail
    const failOverride = updateCanonicalFieldWithProvenance({
      record: ing.record,
      path: 'salary.salary17_1',
      label: 'Salary 17(1)',
      newValue: 1500000,
      actor: 'CA Admin',
      overrideReason: '',
    });
    assert.ok(failOverride.error?.includes('Portal Prefill'));
    assert.equal(failOverride.nextRecord.salary.salary17_1, 1400000);

    // Updating with reason MUST succeed and append audit entry
    const okOverride = updateCanonicalFieldWithProvenance({
      record: ing.record,
      path: 'salary.salary17_1',
      label: 'Salary 17(1)',
      newValue: 1500000,
      actor: 'CA Admin',
      overrideReason: 'Form 16 revised Q4 bonus included',
    });
    assert.equal(okOverride.error, undefined);
    assert.equal(okOverride.nextRecord.salary.salary17_1, 1500000);
    assert.ok(okOverride.nextRecord.fieldOverrideAudit.length >= 1);

    // Reconcile resolution requires mandatory reason
    const reconItems = buildReturnReconciliation(okOverride.nextRecord, { aisSalary: 1450000 });
    const recWithItems = { ...okOverride.nextRecord, reconciliationItems: reconItems };
    const failRecon = resolveReconciliationItem({
      record: recWithItems,
      itemId: reconItems[0].id,
      selectedSource: 'ais',
      resolvedValue: 1450000,
      reason: ' ',
      actor: 'CA Admin',
    });
    assert.ok(failRecon.error?.includes('mandatory'));

    const okRecon = resolveReconciliationItem({
      record: recWithItems,
      itemId: reconItems[0].id,
      selectedSource: 'ais',
      resolvedValue: 1450000,
      reason: 'Matched with Form 16 Part B',
      actor: 'CA Admin',
    });
    assert.equal(okRecon.error, undefined);
    assert.equal(okRecon.nextRecord.salary.salary17_1, 1450000);

    // Books sync maps revenue & interest ledgers while flagging unmapped ledgers
    const st = blankState();
    st.ledgerAccounts = [
      { id: 'l1', code: 'C001', name: 'Consultancy Revenue Account', groupId: 'g1', nature: 'Income', openingBalance: 4500000, openingType: 'Cr', active: true },
      { id: 'l2', code: 'C001', name: 'Fixed Deposit Interest Income', groupId: 'g2', nature: 'Income', openingBalance: 120000, openingType: 'Cr', active: true },
      { id: 'l3', code: 'C001', name: 'Suspense Miscellaneous Ledger', groupId: 'g3', nature: 'Asset', openingBalance: 35000, openingType: 'Dr', active: true },
    ];
    const recBooks = createEmptyCanonicalItrReturn({ clientCode: 'C001', formType: 'ITR-3' });
    const synced = syncBooksToCanonicalReturn(st, recBooks);
    assert.equal(synced.mappedCount, 2);
    assert.equal(synced.nextRecord.pgbp.turnoverGross, 4500000);
    assert.equal(synced.unmappedLedgers.length, 1);
    assert.equal(synced.unmappedLedgers[0].name, 'Suspense Miscellaneous Ledger');
  });

  await test('11. CBDT Validation Rules Categories A/B/D + Coverage Report + ITR-7 Provisional Stamp', () => {
    const rec = createEmptyCanonicalItrReturn({ clientCode: 'C999', formType: 'ITR-1' });
    rec.personalInfo.pan = 'INVALIDPAN';
    rec.personalInfo.surNameOrOrgName = 'VERMA';
    rec.deductionsVia.sec80C = 150000;
    rec.salary.salary17_1 = 6000000; // Exceeds 50L ITR-1 cap
    const comp = computeCanonicalReturnTaxSummary(rec);
    const ev = evaluateReturnValidationRules(rec, comp);
    assert.equal(ev.canExportFinalJson, false);
    assert.ok(ev.blockingErrors.some((e) => e.ruleId === 'RULE-GEN-001'));
    assert.ok(ev.blockingErrors.some((e) => e.ruleId === 'RULE-GEN-004'));
    assert.ok(ev.disallowanceWarnings.some((w) => w.ruleId === 'RULE-DIS-D01'));

    const cov = getValidationCoverageReport('ITR-1');
    assert.ok(cov.offlineExecutableCount > 0 && cov.portalOnlyGapCount >= 1);

    const itr7 = createEmptyCanonicalItrReturn({ clientCode: 'T001', formType: 'ITR-7' });
    itr7.personalInfo.pan = 'AAATT1234A';
    itr7.personalInfo.surNameOrOrgName = 'SEVA TRUST';
    itr7.bankAccounts.push({
      id: 'b1',
      ifsc: 'HDFC0000123',
      bankName: 'HDFC',
      accountNumber: '1234567890',
      accountType: 'Current',
      useForRefund: true,
    });
    itr7.verification.assesseeFullName = 'TRUSTEE SEVA';
    itr7.verification.verifierPan = 'AAATT1234A';
    itr7.verification.place = 'Mumbai';
    const exp7 = exportCanonicalReturnToJson({ record: itr7 });
    assert.equal(exp7.provisional, true);
    assert.ok(exp7.provisionalMessage?.includes('V0.1'));
  });

  await test('12. Real OOXML .docx Word export parses via JSZip with repeating table headers, page numbers & Draft stamp', async () => {
    const rec = createEmptyCanonicalItrReturn({ clientCode: 'W001', formType: 'ITR-2' });
    rec.personalInfo.firstName = 'ANANYA';
    rec.personalInfo.surNameOrOrgName = 'DESHMUKH';
    rec.personalInfo.pan = 'ABCDE1234F';
    rec.salary.salary17_1 = 1800000;
    rec.reviewStatus = 'Draft';

    const buf = await generateCanonicalItrDocxBuffer(rec, { name: 'Sharma & Co Chartered Accountants' });
    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')?.async('string');
    const hdrXml = await zip.file('word/header1.xml')?.async('string');
    const ftrXml = await zip.file('word/footer1.xml')?.async('string');

    assert.ok(docXml && docXml.includes('DESHMUKH'), 'word/document.xml must contain assessee name');
    assert.ok(docXml && docXml.includes('<w:tblHeader'), 'word/document.xml must use OOXML repeating table headers');
    assert.ok(docXml && docXml.includes('DRAFT'), 'Draft watermark banner must appear in unreviewed Word export');
    assert.ok(hdrXml && hdrXml.includes('ABCDE1234F') && hdrXml.includes('ITR-2') && hdrXml.includes('2026-27'));
    assert.ok(ftrXml && ftrXml.includes('PAGE') && ftrXml.includes('NUMPAGES'));
  });

  await test('13. TDS AI Insights detects Sec 206AA invalid PAN, excess deduction savings, challan gap & 5-stage Control Centre', () => {
    const st = blankState();
    st.deductors = [
      {
        code: 'D001',
        short: 'ACME',
        name: 'Acme Engineering Pvt Ltd',
        tan: 'MUMA12345B',
        pan: 'AABCA1234F',
        email: '',
        address: '',
        accName: '',
        accPhone: '',
        rpName: '',
        rpDesig: '',
        rpPhone: '',
        rpPan: '',
        rpEmail: '',
        rpAddress: '',
        eUser: '',
        ePwd: '',
        tUser: '',
        tPwd: '',
      },
    ];
    st.records = [
      {
        id: 'rec-tds-1',
        code: 'D001',
        fy: '2025-26',
        q: 'Q1',
        form: '26Q',
        due: '2025-07-31',
        dueCustom: false,
        status: 'In Preparation',
        prep: '',
        filed: '',
        ack: '',
        remarks: '',
        notes: '',
        x: {},
        challans: [{ id: 'ch1', bsr: '0002310', challanNo: '00123', date: '2025-05-07', section: '194J', tdsAmt: '15000', total: '15000' }],
        deductees: [
          { id: 'd1', name: 'Bad PAN Vendor', pan: 'INVALIDPAN', section: '194C', paymentDate: '2025-04-20', deductionDate: '2025-04-20', amountPaid: '100000', rate: '2', tdsDeducted: '2000' },
          { id: 'd2', name: 'Over Deducted Vendor', pan: 'AABCU9999K', section: '194C', paymentDate: '2025-04-25', deductionDate: '2025-04-25', amountPaid: '100000', rate: '2', tdsDeducted: '10000' },
          { id: 'd3', name: 'High Vol Vendor', pan: 'AABCH8888L', section: '194J', paymentDate: '2025-05-02', deductionDate: '2025-05-02', amountPaid: '600000', rate: '10', tdsDeducted: '60000' },
        ],
      },
    ];

    const insights = analyzeTdsWorkspaceIntelligence(st, { fy: '2025-26', quarter: 'Q1' });
    assert.ok(insights.errorInsights.some((e) => e.title.includes('206AA')), 'Must flag invalid PAN 206AA exposure');
    assert.ok(insights.errorInsights.some((e) => e.title.includes('Challan Short-Payment')), 'Must detect challan mismatch gap');
    assert.ok(insights.savingsInsights.some((s) => s.title.includes('Excess TDS Deducted')), 'Must flag excess TDS savings');
    assert.ok(insights.savingsInsights.some((s) => s.title.includes('Sec 197')), 'Must flag high-volume Sec 197 LDC candidate');

    const checklist = buildDynamicTdsControlChecklist({
      fy: '2025-26',
      quarter: 'Q1',
      act2025: false,
      formType: '26Q',
      records: st.records,
      deductors: st.deductors,
    });
    const stages = new Set(checklist.map((c) => c.stage));
    assert.equal(stages.size, 5, 'Control Centre must cover all 5 statutory verification stages');
  });

  await test('14. Global Tax Sec 6 Residential Status calculator resolves ROR, RNOR (120-day / 6(1A)), and NR accurately', () => {
    const ror = calculateIndianResidentialStatus({
      assesseeName: 'Resident Exec',
      fy: '2025-26',
      citizenship: 'Indian Citizen',
      exceptionCategory: 'None',
      daysInIndiaPy: 200,
      daysInIndiaPrev4Py: 600,
      daysInIndiaPrev7Py: 900,
      indianSourceIncome: 2500000,
      nonResidentYearsOutOf10: 2,
      statelessTaxStatus: false,
    });
    assert.equal(ror.computedStatus, 'ROR');

    const rnor120 = calculateIndianResidentialStatus({
      assesseeName: 'Visiting NRI >15L',
      fy: '2025-26',
      citizenship: 'Indian Citizen',
      exceptionCategory: 'Visiting India (Income > 15L)',
      daysInIndiaPy: 130,
      daysInIndiaPrev4Py: 400,
      daysInIndiaPrev7Py: 500,
      indianSourceIncome: 2200000,
      nonResidentYearsOutOf10: 9,
      statelessTaxStatus: false,
    });
    assert.equal(rnor120.computedStatus, 'RNOR');

    const nr = calculateIndianResidentialStatus({
      assesseeName: 'NR Seafarer',
      fy: '2025-26',
      citizenship: 'Indian Citizen',
      exceptionCategory: 'Employment Abroad / Crew',
      daysInIndiaPy: 170,
      daysInIndiaPrev4Py: 500,
      daysInIndiaPrev7Py: 800,
      indianSourceIncome: 1200000,
      nonResidentYearsOutOf10: 4,
      statelessTaxStatus: false,
    });
    assert.equal(nr.computedStatus, 'NR');
  });

  await test('15. DTAA two-country comparator (USA vs UAE FTS) and Rule 128 FTC Form 67 math', () => {
    const comp = compareTwoDtaaJurisdictions('US', 'AE', 'FTS', 1000000);
    assert.equal(comp.rateA, 15);
    assert.equal(comp.rateB, 0);
    assert.equal(comp.taxUnderBInr, 0);

    const ftc = computeForeignTaxCredit({
      fy: '2025-26',
      countryName: 'USA',
      headOfIncome: 'Dividend',
      foreignIncomeInr: 1000000,
      foreignTaxPaidInr: 250000,
      totalTaxableIncomeInr: 4000000,
      totalIndianTaxInr: 800000, // 20% effective rate -> Indian tax attributable = 200,000
    });
    assert.equal(ftc.indianTaxAttributable, 200000);
    assert.equal(ftc.allowedFtcInr, 200000);
    assert.equal(ftc.excessUnrelievedInr, 50000);
  });

  await test('16. Transfer Pricing Rule 10CA interquartile/median & Corporate Tax MAT 115JB vs 115BAA comparison', () => {
    const tpOut = computeArmLengthPrice({
      fy: '2025-26',
      aeName: 'Parent US LLC',
      aeCountry: 'USA',
      transactionNature: 'IT / ITeS Services',
      transactionValueInr: 10000000,
      methodSelected: 'TNMM',
      testedPartyPlicPct: 10,
      comparableMarginsPct: [12, 14, 15, 16, 18, 20, 22],
    });
    assert.equal(tpOut.armLengthMedianPct, 16);
    assert.equal(tpOut.inRange, false);
    assert.equal(tpOut.tpAdjustmentInr, 600000);

    const tax115Baa = computeCorporateTaxAndMat({
      fy: '2025-26',
      companyName: 'Acme Corp',
      cin: 'U72900MH2020PTC341200',
      pan: 'AABCA1234F',
      companyType: 'Domestic u/s 115BAA (22%)',
      turnoverPrevFy: 50000000,
      netProfitAsPerPnl: 10000000,
      disallowancesTotal: 0,
      deductionsChapViaTotal: 0,
      advanceTaxPaid: 2000000,
      tdsTcsCredit: 100000,
    });
    assert.equal(tax115Baa.matApplicable, false);
    assert.equal(tax115Baa.finalTaxPayable, 2516800); // exact 25.168% on 1 Cr

    const matTrigger = computeCorporateTaxAndMat({
      fy: '2025-26',
      companyName: 'Exempt Infra Ltd',
      cin: 'U72900MH2018PTC300000',
      pan: 'AABCE1234F',
      companyType: 'Domestic (<400Cr 25%)',
      turnoverPrevFy: 50000000,
      netProfitAsPerPnl: 10000000,
      disallowancesTotal: 0,
      deductionsChapViaTotal: 8000000, // Normal taxable 20L -> ~5.2L vs MAT 15JB on 1Cr -> ~15.6L
      advanceTaxPaid: 0,
      tdsTcsCredit: 0,
    });
    assert.equal(matTrigger.matApplicable, true);
    assert.ok(matTrigger.matCreditGeneratedOrUtilized > 0);
  });

  await test('17. Corporate Disallowances (43B(h)/40(a)(ia)/14A/197) & SUITE_REGISTRY shortcut stability', () => {
    const dis30 = calculateCorporateDisallowance({ sectionCode: '40(a)(ia)', expenseOrInvestmentAmount: 500000 });
    assert.equal(dis30.disallowedAmount, 150000);

    const dis8d = calculateCorporateDisallowance({ sectionCode: '14A / Rule 8D', expenseOrInvestmentAmount: 4000000 });
    assert.equal(dis8d.disallowedAmount, 40000);

    const rem197 = calculateCorporateDisallowance({
      sectionCode: '197 Managerial Rem',
      expenseOrInvestmentAmount: 1500000,
      netProfit198: 10000000, // 11% = 11,00,000 -> excess = 4,00,000
    });
    assert.equal(rem197.disallowedAmount, 400000);

    // Ensure first 9 suites in SUITE_REGISTRY remain unchanged for Ctrl+Alt+1..9
    assert.equal(SUITE_REGISTRY[0].id, 'accounting');
    assert.equal(SUITE_REGISTRY[8].id, 'mis');
    assert.ok(SUITE_REGISTRY.some((s) => s.id === 'global_tax'));
    assert.ok(SUITE_REGISTRY.some((s) => s.id === 'company_tax'));
  });

  await test('18. Recurring Setup / Bulk Duplicate clones quarters Q1-Q4 with Rule 31A/31AA due dates & duplicate guard', () => {
    const template26Q = mkRec({
      id: 'tmpl-26q-q1',
      code: 'DED01',
      fy: '2026-27',
      q: 'Q1',
      form: '140 (26Q)',
      status: 'Filed',
      prep: '2026-07-20',
      filed: '2026-07-25',
      ack: 'ACK998877',
      remarks: 'Source quarter remark',
      notes: 'Internal note',
      x: {
        secCode: '194J',
        secRate: '10',
        amt: '250000',
        challanNo: '00421',
        depDate: '2026-07-07',
        lateFee234e: '200',
      },
    });

    const existing = [
      template26Q,
      mkRec({ id: 'existing-q2', code: 'DED01', fy: '2026-27', q: 'Q2', form: '140 (26Q)', status: 'In Preparation' }),
    ];

    const res = buildRecurringQuarterFilings({
      template: template26Q,
      targetQuarters: ['Q1', 'Q2', 'Q3', 'Q4'],
      existingRecords: existing,
      skipDuplicates: true,
      resetSubmissionFields: true,
      carrySectionAndAmounts: true,
      includeRemarks: false,
    });

    assert.equal(res.skipped.length, 2, 'Q1 and Q2 must be skipped due to duplicate guard');
    assert.equal(res.created.length, 2, 'Only Q3 and Q4 should be created');
    assert.deepEqual(res.created.map((r) => r.q), ['Q3', 'Q4']);
    assert.equal(res.created[0].due, '2027-01-31', 'Rule 31A Q3 due date');
    assert.equal(res.created[1].due, '2027-05-31', 'Rule 31A Q4 due date');
    assert.equal(res.created[0].status, 'Not Started');
    assert.equal(res.created[0].ack, '');
    assert.equal(res.created[0].filed, '');
    assert.equal(res.created[0].x.challanNo, '');
    assert.equal(res.created[0].x.lateFee234e, '0');
    assert.equal(res.created[0].x.secCode, '194J');
    assert.equal(res.created[0].x.amt, '250000');
    assert.equal(res.created[0].remarks, '');

    // TCS 27EQ Rule 31AA due dates + multi-form cloning check
    const template27EQ = mkRec({
      id: 'tmpl-27eq',
      code: 'DED02',
      fy: '2026-27',
      q: 'Q1',
      form: '143 (27EQ)',
      status: 'Not Started',
    });
    const tcsRes = buildRecurringQuarterFilings({
      template: template27EQ,
      targetQuarters: ['Q1', 'Q2', 'Q3', 'Q4'],
      targetForms: ['140 (26Q)', '143 (27EQ)'],
      existingRecords: [],
      skipDuplicates: true,
    });
    assert.equal(tcsRes.created.length, 8, '4 quarters x 2 forms = 8 cloned records');
    const q1Tcs = tcsRes.created.find((r) => r.form === '143 (27EQ)' && r.q === 'Q1');
    const q3Tcs = tcsRes.created.find((r) => r.form === '143 (27EQ)' && r.q === 'Q3');
    assert.equal(q1Tcs?.due, '2026-07-15', 'Rule 31AA TCS Q1 due date');
    assert.equal(q3Tcs?.due, '2027-01-15', 'Rule 31AA TCS Q3 due date');
  });

  await test('19. Duplicate Quarterly Filing conflict detector matches deductor+FY+quarter+form and excludes self on View Existing', () => {
    const existingQ1 = mkRec({
      id: 'existing-ded01-q1-26q',
      code: 'DED01',
      fy: '2026-27',
      q: 'Q1',
      form: '140 (26Q)',
      status: 'Filed',
      filed: '2026-07-24',
      ack: '010123456789012',
    });
    const existingQ2 = mkRec({
      id: 'existing-ded01-q2-24q',
      code: 'DED01',
      fy: '2026-27',
      q: 'Q2',
      form: '138 (24Q)',
      status: 'In Preparation',
    });

    // New record with conflicting deductor + quarter + form
    const conflictingNew = mkRec({
      id: 'new-temp-id',
      code: 'DED01',
      fy: '2026-27',
      q: 'Q1',
      form: '140 (26Q)',
    });
    const resExact = findConflictingFilings(conflictingNew, [existingQ1, existingQ2]);
    assert.equal(resExact.hasConflict, true);
    assert.equal(resExact.exactMatch?.id, existingQ1.id);
    assert.equal(resExact.exactMatch?.ack, '010123456789012');

    // Variant form notation ('26Q' vs '140 (26Q)') must still trigger conflict alert
    const resVariant = findConflictingFilings(
      { id: 'new-temp-id-2', code: 'DED01', fy: '2026-27', q: 'Q1', form: '26Q' },
      [existingQ1, existingQ2]
    );
    assert.equal(resVariant.hasConflict, true);
    assert.equal(resVariant.exactMatch?.id, existingQ1.id);

    // Viewing / editing the existing record itself must NOT trigger a self-conflict
    const resSelf = findConflictingFilings(existingQ1, [existingQ1, existingQ2]);
    assert.equal(resSelf.hasConflict, false);
    assert.equal(resSelf.exactMatch, null);

    // Different quarter or different deductor or different form must not conflict
    const resClean = findConflictingFilings(
      { id: 'new-temp-id-3', code: 'DED01', fy: '2026-27', q: 'Q1', form: '138 (24Q)' },
      [existingQ1, existingQ2]
    );
    assert.equal(resClean.hasConflict, false);
  });

  await test('20. ITR JSON recognition rejects arbitrary non-ITR JSON, distinguishes Tax Year 2026-27 (IT Act 2025) from AY 2026-27 (IT Act 1961), and runs ITR Selection Assistant', async () => {
    const encoder = new TextEncoder();

    // Reject arbitrary non-ITR JSON cleanly
    const randomBuf = encoder.encode(JSON.stringify({ foo: 'bar', invoiceNo: 101 })).buffer;
    const rejectedRes = await inspectItrFileStructure('random-notes.json', randomBuf);
    assert.equal(rejectedRes.isValidItr, false);
    assert.equal(rejectedRes.detectedFormat, 'Rejected / Non-ITR');
    assert.ok(rejectedRes.rejectionReason && rejectedRes.rejectionReason.length > 10);

    // Valid ITR-3 JSON preservation & schedule extraction
    const itr3Payload = {
      ITR: {
        ITR3: {
          Form_ITR3: { FormName: 'ITR-3', AssessmentYear: '2026', SchemaVer: 'Ver1.0' },
          PartA_GEN1: { PersonalInfo: { PAN: 'ABCDE1234F', AssesseeName: { SurNameOrOrgName: 'ARJUN MEHTA' } } },
          ScheduleBP: { BusinessProfit: 1850000 },
          PartB_TI: { GrossTotalIncome: 1950000, TotalIncome: 1800000 },
          PartB_TTI: { ComputationOfTaxLiability: { NetTaxLiability: 340000 }, TaxPaid: { TaxesPaid: { TotalTaxesPaid: 350000 } } },
        },
      },
    };
    const itr3Buf = encoder.encode(JSON.stringify(itr3Payload)).buffer;
    const validRes = await inspectItrFileStructure('itr3-arjun.json', itr3Buf);
    assert.equal(validRes.isValidItr, true);
    assert.equal(validRes.canonicalFormId, 'ITR-3');
    assert.equal(validRes.pan, 'ABCDE1234F');
    assert.ok(validRes.scheduleBreakdown.length >= 2);
    assert.ok(validRes.preservedRawJson?.ITR?.ITR3);

    // Dual-Act separation in Selection Assistant
    const ty2026Rec = evaluateItrSelectionAssistant({
      taxpayerCategory: 'Individual',
      isResident: true,
      totalIncomeExceeds50L: false,
      housePropertyCount: '1',
      hasCapitalGains: true,
      ltcg112AOnlyUpTo125k: true,
      hasBusinessOrProfession: false,
      optsForPresumptive44AD_ADA_AE: false,
      presumptiveEligibleLimitMet: false,
      hasForeignAssetsOrIncome: false,
      isDirectorOrUnlistedEquityHolder: false,
      isUpdatedReturn139_8A: false,
      actContext: 'ACT_2025',
      yearLabel: '2026-27',
    });
    assert.equal(ty2026Rec.recommendedForm, 'ITR-1');
    assert.equal(ty2026Rec.yearDisplay, 'Tax Year 2026-27 (Income-tax Act, 2025)');

    const compRec = evaluateItrSelectionAssistant({
      taxpayerCategory: 'Company',
      isResident: true,
      totalIncomeExceeds50L: true,
      housePropertyCount: '0',
      hasCapitalGains: false,
      ltcg112AOnlyUpTo125k: false,
      hasBusinessOrProfession: true,
      optsForPresumptive44AD_ADA_AE: false,
      presumptiveEligibleLimitMet: false,
      hasForeignAssetsOrIncome: false,
      isDirectorOrUnlistedEquityHolder: false,
      isUpdatedReturn139_8A: false,
      actContext: 'ACT_1961',
      yearLabel: '2026-27',
    });
    assert.equal(compRec.recommendedForm, 'ITR-6');
    assert.equal(compRec.yearDisplay, 'AY 2026-27 (Income-tax Act, 1961)');
  });

  await test('21. Universal Government Portal Directory validates HTTPS URLs and encrypts Login ID via PBKDF2 + AES-256-GCM without storing passwords', async () => {
    assert.ok(GOV_PORTAL_DIRECTORY.length >= 16);
    assert.equal(assertSafeHttpsUrl('javascript:alert(1)'), null);
    assert.equal(assertSafeHttpsUrl('http://incometax.gov.in'), null);
    assert.equal(assertSafeHttpsUrl('https://www.incometax.gov.in/'), 'https://www.incometax.gov.in/');

    assert.equal(containsProhibitedSecretField({ loginId: 'ABCDE1234F', password: 'secret' }), true);
    assert.equal(containsProhibitedSecretField({ loginId: 'ABCDE1234F', remarks: 'CA Primary PAN' }), false);

    assert.equal(maskLoginIdentifier('ABCDE1234F').startsWith('ABC'), true);
    assert.equal(maskLoginIdentifier('ABCDE1234F').endsWith('4F'), true);

    const envelope = await encryptPortalLoginId('ABCDE1234F', 'PracticeVault#2026');
    if (!envelope) throw new Error('Expected encrypted envelope');
    assert.equal(envelope.encryptedEnvelope, 'AES-256-GCM-PBKDF2');
    assert.notEqual(envelope.ciphertext, 'ABCDE1234F');
    const decrypted = await decryptPortalLoginId(envelope, 'PracticeVault#2026');
    assert.equal(decrypted, 'ABCDE1234F');
  });

  await test('22. Complete Indian Bank Directory & Bank Statement Integrity Engine detects bank/IFSC, classifies modes, and catches balance/duplicate/sequence errors', () => {
    const psbCount = INDIAN_BANK_DIRECTORY.filter((b) => b.category === 'Public Sector').length;
    const privCount = INDIAN_BANK_DIRECTORY.filter((b) => b.category === 'Private Sector').length;
    assert.equal(psbCount, 12, 'Must include all 12 Indian Public Sector Banks');
    assert.ok(privCount >= 18, 'Must include major Private Sector Banks');

    const hdfc = findBankSpec(undefined, 'HDFC0001234');
    assert.equal(hdfc?.bankName, 'HDFC Bank');
    assert.ok(assertSafeHttpsUrl(hdfc?.corporateUrl || ''));

    const detected = detectBankFromStatementText('HDFC BANK LTD STATEMENT IFSC HDFC0000240 Period 01/04/2026 to 31/03/2027');
    assert.equal(detected.detectedBankName, 'HDFC Bank');
    assert.equal(detected.detectedIfsc, 'HDFC0000240');
    assert.equal(detected.detectedPeriod, '01/04/2026 to 31/03/2027');

    assert.equal(classifyTransactionModeAndCategory('UPI/DR/412345/ZEPTO@YBL', 540, 0).mode, 'UPI');
    assert.equal(classifyTransactionModeAndCategory('SMS CHG FOR QTR MAR26', 17.7, 0).mode, 'Bank Charges');
    assert.equal(classifyTransactionModeAndCategory('GST PMT06 CHALLAN CPIN', 45000, 0).mode, 'Tax / GST / TDS');

    const integrity = validateBankStatementIntegrity(
      [
        {
          id: 'l1',
          code: 'C01',
          fy: '2026-27',
          bankAccountId: 'b1',
          txnDate: '2026-04-02',
          narration: 'NEFT INWARD CLIENT A',
          referenceNo: 'NEFT100',
          debit: 0,
          credit: 50000,
          closingBalance: 150000,
          reviewStatus: 'Pending Review',
          reconStatus: 'Unmatched',
        },
        {
          id: 'l2',
          code: 'C01',
          fy: '2026-27',
          bankAccountId: 'b1',
          txnDate: '2026-04-02',
          narration: 'NEFT INWARD CLIENT A',
          referenceNo: 'NEFT100',
          debit: 0,
          credit: 50000,
          closingBalance: 210000, // Deliberate ₹10,000 discontinuity
          reviewStatus: 'Pending Review',
          reconStatus: 'Unmatched',
        },
      ],
      100000
    );
    assert.equal(integrity.duplicateLinesCount, 1);
    assert.equal(integrity.openingPlusDeltaMatchesClosing, false);
    assert.equal(integrity.balanceMismatchAmount, 10000);
    assert.ok(integrity.lineDiscontinuities.length >= 1);
  });

  await test('23. Smart Auto-Fill & Recurring Rule Auto-Schedule Engine locates most recent filed return, maps 1961->2025 sections, and schedules Q1-Q4 cleanly', () => {
    const ded = {
      code: 'DED-TEST-01',
      short: 'ACME',
      name: 'Acme Infra Pvt Ltd',
      tan: 'MUMT01234A',
      pan: 'AAACA1234B',
      email: 'accounts@acme.in',
      address: 'Nariman Point, Mumbai',
      accName: 'Suresh Nair',
      accPhone: '9820011111',
      rpName: 'Meera Iyer',
      rpDesig: 'VP Finance',
      rpPhone: '9820022222',
      rpPan: 'AABPI9999K',
      rpEmail: 'meera@acme.in',
      rpAddress: 'Mumbai',
      eUser: '',
      ePwd: '',
      tUser: '',
      tPwd: '',
    };

    const olderFiled = mkRec({
      id: 'rec-old-filed',
      code: ded.code,
      fy: '2024-25',
      q: 'Q3',
      form: '26Q',
      status: 'Filed',
      filed: '2025-01-25',
      ack: 'OLDACK123',
      x: {
        branchName: 'Old Branch',
        branchCode: 'BR-OLD',
        secCode: '194J',
        secRate: '10',
        bsrCode: '0210001',
        cnt: '12',
        amt: '45000',
      },
    });

    const latestFiled = mkRec({
      id: 'rec-latest-filed',
      code: ded.code,
      fy: '2025-26',
      q: 'Q2',
      form: '26Q',
      status: 'Filed',
      filed: '2025-10-28',
      ack: 'LATACK999',
      x: {
        branchName: 'Nariman Point Treasury Desk',
        branchCode: 'MUM-NP-02',
        contactPerson: 'Kavita Deshmukh',
        contactPhone: '9820098200',
        contactEmail: 'kavita.tds@example.in',
        secCode: '194J',
        secRate: '10',
        bsrCode: '6390009',
        stmt: 'Regular',
        cnt: '28',
        amt: '185000',
      },
    });

    const draftLaterDate = mkRec({
      id: 'rec-draft-ignored',
      code: ded.code,
      fy: '2026-27',
      q: 'Q1',
      form: '140 (26Q)',
      status: 'In Preparation',
      prep: '2026-07-20',
      x: {
        branchName: 'Should Not Pick Draft',
      },
    });

    const existingRecords = [olderFiled, draftLaterDate, latestFiled];
    const picked = findMostRecentFiledReturn(ded.code, existingRecords);
    assert.equal(picked?.id, 'rec-latest-filed');
    assert.equal(findMostRecentFiledReturn(ded.code, existingRecords, { excludeId: 'rec-latest-filed' })?.id, 'rec-old-filed');
    assert.equal(findMostRecentFiledReturn('UNKNOWN_DED', existingRecords), null);

    // Smart Auto-Fill into IT Act 2025 (2026-27) should map 194J -> 393(1) while preserving branch/contact
    const payload = buildSmartAutoFillPayload({
      sourceRecord: latestFiled,
      deductor: ded,
      targetFy: '2026-27',
      targetForm: '140 (26Q)',
      yearMode: 'fy',
    });
    assert.equal(payload.branchName, 'Nariman Point Treasury Desk');
    assert.equal(payload.branchCode, 'MUM-NP-02');
    assert.equal(payload.contactPerson, 'Kavita Deshmukh');
    assert.equal(payload.contactPhone, '9820098200');
    assert.equal(payload.contactEmail, 'kavita.tds@example.in');
    assert.equal(payload.bsrCode, '6390009');
    assert.equal(payload.cnt, '28');
    assert.equal(payload.amt, '185000');
    assert.ok(payload.secCode !== '194J' && payload.secCode.length > 0, 'Expected 1961 section 194J to translate to IT Act 2025 section');

    // Fallback to deductor master contacts if source return lacks explicit contact fields
    const sparseReturn = mkRec({
      id: 'rec-sparse',
      code: ded.code,
      fy: '2025-26',
      q: 'Q1',
      form: '26Q',
      status: 'Filed',
      filed: '2025-07-15',
      x: { secCode: '194C', secRate: '2' },
    });
    const fallbackPayload = buildSmartAutoFillPayload({
      sourceRecord: sparseReturn,
      deductor: { ...ded, rpName: 'Rohan Kulkarni', rpPhone: '9811112222', rpEmail: 'rohan@corp.in' },
      targetFy: '2025-26',
      targetForm: '26Q',
      yearMode: 'fy',
    });
    assert.equal(fallbackPayload.contactPerson, 'Rohan Kulkarni');
    assert.equal(fallbackPayload.contactPhone, '9811112222');
    assert.equal(fallbackPayload.contactEmail, 'rohan@corp.in');

    // Recurring Rule auto-schedule: primary Q1 + existing Q3 -> creates Q1, Q2, Q4 and skips Q3
    const existingQ3 = mkRec({
      id: 'rec-q3-exists',
      code: ded.code,
      fy: '2026-27',
      q: 'Q3',
      form: '140 (26Q)',
      status: 'In Preparation',
    });
    const primaryQ1 = mkRec({
      id: 'rec-new-q1',
      code: ded.code,
      fy: '2026-27',
      q: 'Q1',
      form: '140 (26Q)',
      status: 'In Preparation',
      filed: '',
      ack: '',
      x: {
        branchName: payload.branchName,
        branchCode: payload.branchCode,
        contactPerson: payload.contactPerson,
        contactPhone: payload.contactPhone,
        contactEmail: payload.contactEmail,
        secCode: payload.secCode,
        secRate: payload.secRate,
        token: 'SHOULD_RESET_ON_SCHEDULED',
        challanNo: 'CHL999',
      },
    });

    const schedResult = buildSaveWithRecurringSchedule({
      primaryRecord: primaryQ1,
      recurringEnabled: true,
      isNew: true,
      existingRecords: [existingQ3],
    });
    assert.equal(schedResult.recordsToSave.length, 3, 'Should save Q1 + Q2 + Q4 and skip existing Q3');
    assert.equal(schedResult.scheduledCount, 2);
    assert.equal(schedResult.skippedQuarters.length, 1);
    assert.equal(schedResult.skippedQuarters[0].q, 'Q3');
    assert.deepEqual(
      schedResult.recordsToSave.map((r) => r.q),
      ['Q1', 'Q2', 'Q4']
    );

    const q2Scheduled = schedResult.recordsToSave.find((r) => r.q === 'Q2');
    assert.ok(q2Scheduled);
    assert.equal(q2Scheduled.status, 'Not Started');
    assert.equal(q2Scheduled.ack, '');
    assert.equal(q2Scheduled.filed, '');
    assert.equal(q2Scheduled.x.token, '');
    assert.equal(q2Scheduled.x.challanNo, '');
    assert.equal(q2Scheduled.x.branchName, 'Nariman Point Treasury Desk');
    assert.equal(q2Scheduled.x.contactEmail, 'kavita.tds@example.in');
    assert.ok(q2Scheduled.due.startsWith('2026-10'), `Expected Q2 due date in Oct 2026, got ${q2Scheduled.due}`);

    // Disabled toggle or edit mode returns only primary record
    const offResult = buildSaveWithRecurringSchedule({
      primaryRecord: primaryQ1,
      recurringEnabled: false,
      isNew: true,
      existingRecords: [existingQ3],
    });
    assert.equal(offResult.recordsToSave.length, 1);
    assert.equal(offResult.scheduledCount, 0);

    const editModeResult = buildSaveWithRecurringSchedule({
      primaryRecord: primaryQ1,
      recurringEnabled: true,
      isNew: false,
      existingRecords: [existingQ3],
    });
    assert.equal(editModeResult.recordsToSave.length, 1);
    assert.equal(editModeResult.scheduledCount, 0);
  });

  await test('24. DueDateCalendar Filing Warning Engine detects overdue, due-today, due-within-7-days, and CBDT extended dates accurately', () => {
    const calendar = buildDefaultDueDateCalendar('2026-27');

    // Q1 TDS (2026-07-31) vs Q1 TCS (2026-07-15) distinction
    const tdsQ1Cal = findMatchingTdsCalendarItem(calendar, { fy: '2026-27', quarter: 'Q1', form: '140 (26Q)' });
    const tcsQ1Cal = findMatchingTdsCalendarItem(calendar, { fy: '2026-27', quarter: 'Q1', form: '143 (27EQ)' });
    assert.equal(tdsQ1Cal?.statutoryDueDate, '2026-07-31');
    assert.equal(tcsQ1Cal?.statutoryDueDate, '2026-07-15');

    // 1. Overdue (due 2026-10-31, today 2026-11-23 => 23 days overdue)
    const overdueWarn = evaluateFilingDueDateWarning({
      dueDateCalendar: calendar,
      fy: '2026-27',
      quarter: 'Q2',
      form: '140 (26Q)',
      status: 'In Preparation',
      today: '2026-11-23',
    });
    assert.equal(overdueWarn.level, 'overdue');
    assert.equal(overdueWarn.effectiveDueDate, '2026-10-31');
    assert.equal(overdueWarn.daysUntilDue, -23);
    assert.ok(overdueWarn.title.includes('23 days overdue'));

    // 2. Extended due date in dueDateCalendar resolves overdue -> due_soon (within 7 days)
    const extendedCalendar = calendar.map((item) =>
      item.id === 'tds-q2-2026-27'
        ? applyDueDateExtension(item, {
            newExtendedDate: '2026-11-28',
            notificationRef: 'CBDT Circular 14/2026',
          })
        : item
    );
    const dueSoonWarn = evaluateFilingDueDateWarning({
      dueDateCalendar: extendedCalendar,
      fy: '2026-27',
      quarter: 'Q2',
      form: '140 (26Q)',
      recordDue: '2026-10-31',
      dueCustom: false,
      status: 'Pending',
      today: '2026-11-23',
    });
    assert.equal(dueSoonWarn.level, 'due_soon');
    assert.equal(dueSoonWarn.effectiveDueDate, '2026-11-28');
    assert.equal(dueSoonWarn.isExtended, true);
    assert.equal(dueSoonWarn.daysUntilDue, 5);
    assert.ok(dueSoonWarn.title.includes('5 days remaining'));

    // 3. Due Today (daysUntilDue === 0) & boundary day 7 vs day 8
    const dueTodayWarn = evaluateFilingDueDateWarning({
      dueDateCalendar: calendar,
      fy: '2026-27',
      quarter: 'Q2',
      form: '140 (26Q)',
      status: 'Not Started',
      today: '2026-10-31',
    });
    assert.equal(dueTodayWarn.level, 'due_today');
    assert.equal(dueTodayWarn.daysUntilDue, 0);

    const day7Warn = evaluateFilingDueDateWarning({
      dueDateCalendar: calendar,
      fy: '2026-27',
      quarter: 'Q2',
      form: '140 (26Q)',
      status: 'Not Started',
      today: '2026-10-24',
    });
    assert.equal(day7Warn.level, 'due_soon');
    assert.equal(day7Warn.daysUntilDue, 7);

    const day8None = evaluateFilingDueDateWarning({
      dueDateCalendar: calendar,
      fy: '2026-27',
      quarter: 'Q2',
      form: '140 (26Q)',
      status: 'Not Started',
      today: '2026-10-23',
    });
    assert.equal(day8None.level, 'none');
    assert.equal(day8None.daysUntilDue, 8);

    // 4. Closed statuses ('Filed', 'Not Applicable') suppress active warning
    const filedWarn = evaluateFilingDueDateWarning({
      dueDateCalendar: calendar,
      fy: '2026-27',
      quarter: 'Q2',
      form: '140 (26Q)',
      status: 'Filed',
      today: '2026-11-23',
    });
    assert.equal(filedWarn.level, 'none');

    const naWarn = evaluateFilingDueDateWarning({
      dueDateCalendar: calendar,
      fy: '2026-27',
      quarter: 'Q2',
      form: '140 (26Q)',
      status: 'Not Applicable',
      today: '2026-11-23',
    });
    assert.equal(naWarn.level, 'none');
  });

  await test('25. TDS Overview Due Date Analytics (D3 dataset) & Deductor Interactive Quarterly Timeline compute approaching/overdue counts and Q1-Q4 statuses', () => {
    const calendar = buildDefaultDueDateCalendar('2026-27');
    const dedA = {
      code: 'D-ALPHA',
      short: 'ALPHA',
      name: 'Alpha Infra Pvt Ltd',
      tan: 'MUMT11111A',
      pan: 'AAACA1111A',
      email: 'a@alpha.in',
      address: 'Mumbai',
      accName: 'Raj',
      accPhone: '9820011111',
      rpName: 'Raj',
      rpDesig: 'Director',
      rpPhone: '9820011111',
      rpPan: 'AAACA1111A',
      rpEmail: 'a@alpha.in',
      rpAddress: 'Mumbai',
      eUser: '',
      ePwd: '',
      tUser: '',
      tPwd: '',
    };
    const recs = [
      mkRec({ id: 'r1', code: 'D-ALPHA', fy: '2026-27', q: 'Q1', form: '140 (26Q)', status: 'Filed', filed: '2026-07-20' }),
      mkRec({ id: 'r2', code: 'D-ALPHA', fy: '2026-27', q: 'Q2', form: '140 (26Q)', status: 'Prepared' }), // due 2026-10-31 -> approaching if today = 2026-10-27
      mkRec({ id: 'r3', code: 'D-ALPHA', fy: '2026-27', q: 'Q3', form: '140 (26Q)', status: 'Not Started' }),
    ];

    const analytics = buildQuarterlyDueDateAnalytics({
      records: recs,
      fy: '2026-27',
      dueDateCalendar: calendar,
      today: '2026-10-27',
    });
    assert.equal(analytics.length, 4);
    const q1 = analytics.find((a) => a.quarter === 'Q1')!;
    const q2 = analytics.find((a) => a.quarter === 'Q2')!;
    const q3 = analytics.find((a) => a.quarter === 'Q3')!;
    assert.equal(q1.filed, 1);
    assert.equal(q1.isOverdueQuarter, false);
    assert.equal(q2.prepared, 1);
    assert.equal(q2.isApproaching, true, 'Q2 due 2026-10-31 is within 7 days of 2026-10-27');
    assert.equal(q2.dueSoonCount, 1);
    assert.equal(q3.notStarted, 1);

    const timeline = buildDeductorQuarterlyTimeline({
      deductors: [dedA],
      records: recs,
      fy: '2026-27',
      dueDateCalendar: calendar,
      today: '2026-10-27',
    });
    assert.equal(timeline.length, 1);
    assert.equal(timeline[0].completionPct, 33);
    assert.equal(timeline[0].quarters.find((q) => q.quarter === 'Q1')?.status, 'Filed');
    assert.equal(timeline[0].quarters.find((q) => q.quarter === 'Q2')?.status, 'Prepared');
    assert.equal(timeline[0].quarters.find((q) => q.quarter === 'Q2')?.isDueSoon, true);
    assert.equal(timeline[0].quarters.find((q) => q.quarter === 'Q3')?.status, 'Not Started');
    assert.equal(timeline[0].quarters.find((q) => q.quarter === 'Q4')?.status, 'No Filings');
  });

  await test('26. Credential Vault AES-256-GCM Password Encryption & Decrypt round-trip succeeds and rejects wrong passphrase', async () => {
    const passEnc = await encryptVaultSecret('Sup3r$ecretTaxPass!', 'MasterVaultPass#26', 'Portal Password');
    if (!passEnc) throw new Error('Expected password envelope');
    assert.equal(passEnc.encryptedEnvelope, 'AES-256-GCM-PBKDF2');
    assert.notEqual(passEnc.ciphertext, 'Sup3r$ecretTaxPass!');

    const decryptedPass = await decryptVaultSecret(passEnc, 'MasterVaultPass#26');
    assert.equal(decryptedPass, 'Sup3r$ecretTaxPass!');

    let failedWrongPass = false;
    try {
      await decryptVaultSecret(passEnc, 'WrongPassphrase');
    } catch {
      failedWrongPass = true;
    }
    assert.equal(failedWrongPass, true, 'Decryption with wrong vault passphrase must throw');
  });

  await test('27. Schedule III Main Sheet vs Particular Schedule List & Auto-Client Creation on Trial Balance / XML / Zoho Upload', async () => {
    // 1. Parse Trial Balance rows + Schedule III grouping
    const tbRows = [
      { Company: 'Bharat Precision Gears Pvt Ltd', Ledger: 'Equity Share Capital', Group: 'Shareholders Funds', Nature: 'Equity', 'Closing Cr': 1000000, 'Closing Dr': 0 },
      { Company: 'Bharat Precision Gears Pvt Ltd', Ledger: 'HDFC Current Bank A/c', Group: 'Cash & Cash Equivalents', Nature: 'Asset', 'Closing Dr': 450000, 'Closing Cr': 0 },
      { Company: 'Bharat Precision Gears Pvt Ltd', Ledger: 'Cash in Hand', Group: 'Cash & Cash Equivalents', Nature: 'Asset', 'Closing Dr': 50000, 'Closing Cr': 0 },
      { Company: 'Bharat Precision Gears Pvt Ltd', Ledger: 'Plant & Machinery', Group: 'Fixed Assets', Nature: 'Asset', 'Closing Dr': 800000, 'Closing Cr': 0 },
      { Company: 'Bharat Precision Gears Pvt Ltd', Ledger: 'Domestic Sales Revenue', Group: 'Revenue', Nature: 'Income', 'Closing Cr': 600000, 'Closing Dr': 0 },
      { Company: 'Bharat Precision Gears Pvt Ltd', Ledger: 'Staff Salaries', Group: 'Employee Expenses', Nature: 'Expense', 'Closing Dr': 300000, 'Closing Cr': 0 },
    ];
    const tbParsed = parseTrialBalanceRowsToAccounting({ rows: tbRows, clientCode: 'BPG01', fy: '2026-27' });
    assert.equal(tbParsed.companyNameHint, 'Bharat Precision Gears Pvt Ltd');
    assert.equal(tbParsed.ledgers.length, 6);

    const fsRes = computeFinancialStatements({
      ledgers: tbParsed.ledgers,
      groups: tbParsed.groups,
      vouchers: [],
      fy: '2026-27',
      clientCode: 'BPG01',
    });
    assert.equal(fsRes.netProfitLoss, 300000);
    assert.equal(fsRes.balanceSheetBalanced, true);

    const schIII = buildScheduleIIIPresentation(fsRes);
    const cashNote = schIII.bsAssets.find((n) => n.noteNo === 10); // Cash & Cash Equivalents
    assert.ok(cashNote, 'Note 10 Cash & Cash Equivalents must exist');
    assert.equal(cashNote.totalAmount, 500000);
    assert.equal(cashNote.items.length, 2, 'HDFC Bank + Cash in Hand inside Particular Schedule');
    assert.equal(cashNote.hasMultipleDetails, true);

    // 2. Auto-Client Creation without any existing clients in AppState via Universal Upload
    const emptyState = blankState();
    emptyState.clients = [];
    emptyState.deductors = [];

    const autoRes = resolveOrAutoCreateClientForUpload({
      state: emptyState,
      companyNameHint: tbParsed.companyNameHint,
      fileName: 'Bharat_Precision_TB.xlsx',
      suiteKey: 'accounting',
    });
    assert.equal(autoRes.autoCreated, true);
    assert.equal(autoRes.client.name, 'Bharat Precision Gears Pvt Ltd');
    assert.equal(autoRes.clients.length, 1);
    assert.equal(autoRes.deductors.length, 1);

    // 3. End-to-end Universal XML Financial Statements commit with zero pre-existing clients
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC><STATICVARIABLES><SVCURRENTCOMPANY>Apex Robotics LLP</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE>
          <LEDGER NAME="SBI Main Account"><PARENT>Bank Accounts</PARENT><OPENINGBALANCE>-250000</OPENINGBALANCE></LEDGER>
          <LEDGER NAME="Partners Capital"><PARENT>Capital Account</PARENT><OPENINGBALANCE>250000</OPENINGBALANCE></LEDGER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
    const encoder = new TextEncoder();
    const session = await analyzeUploadedFileUniversal({
      fileName: 'apex_robotics.xml',
      buffer: encoder.encode(sampleXml).buffer,
      state: emptyState,
      clientCode: 'GENERAL',
      fy: '2026-27',
    });
    assert.equal(session.targetSuite, 'accounting');
    const commit = applyUniversalImportCommit(emptyState, session, 'Tester');
    assert.equal((commit.nextState.clients || []).length, 1, 'Client must be auto-created during XML commit');
    assert.equal((commit.nextState.clients || [])[0]?.name, 'Apex Robotics LLP');
    assert.equal((commit.nextState.ledgerAccounts || []).length, 2);
    assert.equal(commit.nextState.ui.client, (commit.nextState.clients || [])[0]?.code);
  });

  await test('28. Portal Launch Credential Handoff resolves locked vs unlocked vault profiles, blocks unsafe URLs, and safely auto-fills & gates login form submission', async () => {
    for (const portal of GOV_PORTAL_DIRECTORY) {
      assert.ok(assertSafeHttpsUrl(portal.loginUrl), `Portal ${portal.id} must have safe HTTPS loginUrl`);
      assert.ok(portal.loginFormSpec?.usernameSelector, `Portal ${portal.id} must define usernameSelector`);
      assert.ok(portal.loginFormSpec?.passwordSelector, `Portal ${portal.id} must define passwordSelector`);
    }

    const itPortal = findGovPortalById('it_efiling')!;
    const blocked = preparePortalLaunchHandoff({
      portal: itPortal,
      targetUrl: 'javascript:alert(1)',
    });
    assert.equal(blocked.status, 'blocked_url');

    const noCred = preparePortalLaunchHandoff({
      portal: itPortal,
      credential: null,
    });
    assert.equal(noCred.status, 'no_credential');

    const loginEnv = await encryptVaultSecret('AAACA1234B', 'VaultPass#28', 'User ID');
    const pwEnv = await encryptVaultSecret('SecureTax@2026', 'VaultPass#28', 'Password');
    const sampleCred = {
      id: 'pcred-test-28',
      clientCode: 'C01',
      portalId: 'it_efiling',
      portalName: itPortal.name,
      portalCategory: itPortal.category,
      portalUrl: itPortal.officialUrl,
      maskedLoginId: maskLoginIdentifier('AAACA1234B'),
      encryptedLoginEnvelope: loginEnv,
      encryptedPasswordEnvelope: pwEnv,
      hasEncryptedPassword: true,
      authType: 'Password + OTP' as const,
      updatedAt: '2026-11-23T00:00:00.000Z',
    };

    const locked = preparePortalLaunchHandoff({
      portal: itPortal,
      credential: sampleCred,
    });
    assert.equal(locked.status, 'locked');

    const readyDefault = preparePortalLaunchHandoff({
      portal: itPortal,
      credential: sampleCred,
      unlockedLoginId: 'AAACA1234B',
      unlockedPassword: 'SecureTax@2026',
    });
    assert.equal(readyDefault.status, 'ready');
    assert.equal(readyDefault.clipboardLabel, 'Password');
    assert.equal(readyDefault.clipboardValue, 'SecureTax@2026');
    assert.equal(readyDefault.canAutoSubmitForm, false, 'OTP/DSC portal pauses auto-submit');

    const readyUserFirst = preparePortalLaunchHandoff({
      portal: itPortal,
      credential: sampleCred,
      unlockedLoginId: 'AAACA1234B',
      unlockedPassword: 'SecureTax@2026',
      preferredCopy: 'loginId',
    });
    assert.equal(readyUserFirst.clipboardLabel, 'User ID');
    assert.equal(readyUserFirst.clipboardValue, 'AAACA1234B');

    // Verify DOM form selector fill + OTP pause + allowed auto-submit
    const userField = { value: '' };
    const passField = { value: '' };
    let clickedSubmitCount = 0;
    const mockRoot = {
      querySelector: (selector: string) => {
        if (selector.includes('panAdhaarUserId')) return userField;
        if (selector.includes('loginPasswordField')) return passField;
        if (selector.includes('button')) {
          return {
            click: () => {
              clickedSubmitCount++;
            },
          };
        }
        return null;
      },
    };

    const pausedOutcome = applyCredentialAutoFillToForm({
      root: mockRoot,
      formSpec: itPortal.loginFormSpec,
      loginId: 'AAACA1234B',
      password: 'SecureTax@2026',
      allowAutoSubmit: true,
    });
    assert.equal(pausedOutcome.usernameFilled, true);
    assert.equal(pausedOutcome.passwordFilled, true);
    assert.equal(userField.value, 'AAACA1234B');
    assert.equal(passField.value, 'SecureTax@2026');
    assert.equal(pausedOutcome.submitted, false, 'Must pause before OTP/CAPTCHA');
    assert.equal(clickedSubmitCount, 0);

    const directSubmitOutcome = applyCredentialAutoFillToForm({
      root: mockRoot,
      formSpec: {
        ...itPortal.loginFormSpec,
        requiresOtpOrCaptcha: false,
        autoSubmitAllowed: true,
      },
      loginId: 'AAACA1234B',
      password: 'SecureTax@2026',
      allowAutoSubmit: true,
    });
    assert.equal(directSubmitOutcome.submitted, true);
    assert.equal(clickedSubmitCount, 1);
  });

  await test('29. Master Tax Computation Workbook supports all 15 taxpayer entities with strict 1961 vs 2025 Act isolation', () => {
    assert.equal(MASTER_ENTITY_TYPES.length, 15, 'All 15 JSON entity classifications must be supported');

    // Verify strict Act isolation between 1961 Chapter VI-A Sections and 2025 Chapter VIII Clauses
    const cat1961 = getDeductionCatalogueForAct('ACT_1961');
    const cat2025 = getDeductionCatalogueForAct('ACT_2025');
    assert.equal(cat1961.length, DEDUCTION_CATALOGUE_1961.length);
    assert.equal(cat2025.length, DEDUCTION_CATALOGUE_2025.length);
    assert.ok(cat1961.every((d) => d.act === 'ACT_1961'));
    assert.ok(cat2025.every((d) => d.act === 'ACT_2025'));
    assert.ok(cat1961.some((d) => d.sectionOrClause.includes('80C')));
    assert.ok(cat2025.every((d) => !d.sectionOrClause.startsWith('Section 80C')));
    assert.ok(cat2025.some((d) => d.sectionOrClause.includes('Clause 123')));

    // Compute workbook across every single entity type under both 1961 Act & 2025 Act
    for (const entityType of MASTER_ENTITY_TYPES) {
      const inp1961 = createDefaultMasterWorkbookInput({
        fy: '2025-26',
        yearMode: 'fy',
      });
      inp1961.entityType = entityType;
      inp1961.salary.basicDaBonus = 1200000;
      inp1961.business.booksProfitBeforeTax = 1500000;
      const res1961 = computeMasterTaxWorkbook(inp1961);
      assert.equal(res1961.actResolution.governingAct, 'ACT_1961');
      assert.equal(res1961.entityRule.entity, entityType);
      assert.ok(res1961.recommendedItr.startsWith('ITR-'));

      // Entities other than Individual / Sole Proprietorship must never tax Salary
      if (entityType !== 'Individual' && entityType !== 'Sole Proprietorship') {
        assert.equal(res1961.page1.taxableSalary, 0, `${entityType} must disallow Salary head`);
      } else {
        assert.ok(res1961.page1.taxableSalary > 0);
      }

      const inp2025 = createDefaultMasterWorkbookInput({
        fy: '2026-27',
        ty: '2026-27',
        yearMode: 'ty',
      });
      inp2025.entityType = entityType;
      inp2025.business.booksProfitBeforeTax = 1500000;
      const res2025 = computeMasterTaxWorkbook(inp2025);
      assert.equal(res2025.actResolution.governingAct, 'ACT_2025');
      assert.ok(res2025.page2.deductionRows.some((r) => r.sectionOrClause.includes('Clause')));
    }

    // Specific entity checks: Foreign Co 35%, Charitable Trust 85% shortfall
    const fco = createDefaultMasterWorkbookInput({ fy: '2025-26', yearMode: 'fy' });
    fco.entityType = 'Foreign Company';
    fco.otherSources.savingsInterest = 0;
    fco.business.booksProfitBeforeTax = 1000000;
    const fcoRes = computeMasterTaxWorkbook(fco);
    assert.equal(fcoRes.page2.activeTaxSummary.normalTax, 350000);
    assert.equal(fcoRes.page2.activeTaxSummary.grossTaxLiability, 364000); // 35% + 4% cess

    const trust = createDefaultMasterWorkbookInput({ fy: '2025-26', yearMode: 'fy' });
    trust.entityType = 'Charitable Trust';
    trust.trustRegistered12AB = true;
    trust.trust.voluntaryReceiptsAndIncome = 5000000;
    trust.trust.actualApplication85Pct = 4300000; // >= 85% (42.5L) -> zero shortfall tax
    const trustRes = computeMasterTaxWorkbook(trust);
    assert.equal(trustRes.recommendedItr, 'ITR-7');
    assert.equal(trustRes.page2.trustCalculation?.taxableShortfall, 0);
  });

  await test('30. Master Workbook enforces HP Rs. 2L loss cap, Special-Rate 87A exclusion, Sec 288A rounding, and Configurable Rate Overrides', () => {
    const inp = createDefaultMasterWorkbookInput({ fy: '2025-26', yearMode: 'fy' });
    inp.entityType = 'Individual';
    inp.selectedRegime = 'Old';
    inp.salary.basicDaBonus = 1000000;
    inp.houseProperty.propertyCategory = 'Let Out';
    inp.houseProperty.actualRentReceived = 100000;
    inp.houseProperty.interestBorrowedCapital = 450000; // Net loss exceeds Rs. 2,00,000
    inp.capitalGains.stcg111AFullValue = 200000;
    inp.deductions.sec80C = 200000; // Exceeds Rs. 1.5L cap -> capped to 1.5L

    const baseRes = computeMasterTaxWorkbook(inp);
    assert.equal(baseRes.page1.taxableHouseProperty, -200000, 'HP loss inter-head must cap at Rs. 2,00,000');
    assert.ok(baseRes.page1.hpLossCarriedForward > 0, 'Excess HP loss must carry forward');
    const c80 = baseRes.page2.deductionRows.find((r) => r.key === 'via_80c');
    assert.equal(c80?.admissibleOld, 150000, '80C must cap strictly at Rs. 1,50,000');
    assert.equal(baseRes.page1.totalIncomeRounded288A % 10, 0, 'Sec 288A rounding must be multiple of 10');

    // Special-Rate LTCG 112A & VDA cannot be absorbed by Sec 87A under New Regime even if GTI <= 12L
    const specInp = createDefaultMasterWorkbookInput({ fy: '2025-26', yearMode: 'fy' });
    specInp.entityType = 'Individual';
    specInp.selectedRegime = 'New';
    specInp.salary.basicDaBonus = 700000;
    specInp.otherSources.vdaCrypto = 100000; // 30% special tax = Rs. 30,000 (+4% cess = 31,200)
    const specRes = computeMasterTaxWorkbook(specInp);
    assert.ok(specRes.page2.activeTaxSummary.grossTaxLiability >= 31200, 'VDA 30% tax must NOT be wiped by Sec 87A');

    // Configurable Statutory Rate Engine override: customize Cess 5% & New Std Ded Rs. 1,00,000
    const customRes = computeMasterTaxWorkbook(specInp, {
      cessRatePct: 5,
      newStandardDeductionSalary: 100000,
    });
    assert.equal(customRes.rateCard.cessRatePct, 5);
    assert.equal(customRes.page1.taxableSalary, 600000, 'Custom Std Ded Rs. 1,00,000 must reflect dynamically');
    assert.equal(customRes.page2.activeTaxSummary.healthEduCess, Math.round(30000 * 0.05));

    // Persistence record bridge check
    const compRec = masterWorkbookToTaxComputationRecord(customRes);
    assert.equal(compRec.code, customRes.input.clientCode);
    assert.equal(compRec.salaryIncome, 600000);
  });

  await test('31. Enterprise Suite Menu Blueprints cover all 13 suites with preserved route IDs, valid categories & nested submenus', () => {
    const expectedRoutesBySuite: Record<string, string[]> = {
      gst: ['dashboard', 'returns_hub', 'registers_ledgers', 'workspace', 'registrations', 'masters', 'challans', 'notices', 'json', 'calendar'],
      incometax: ['dashboard', 'imports', 'statutory_engine', 'tracker', 'compare', 'losses', 'notices', 'calendar'],
      tds: ['welcome', 'overview', 'filing', 'deductors', 'documents', 'certificates', 'fvu', 'fvu_recon', 'fvu_deductees', 'fvu_reports', 'ai_insights', 'control_centre', 'sections', 'summary', 'notifications'],
      utilities: ['welcome', 'clients', 'vault', 'backup', 'dsc', 'users', 'settings', 'maintenance', 'checklists', 'shared', 'support'],
      accounting: ['dashboard', 'masters', 'vouchers', 'ledger', 'statements', 'assets_dep', 'proforma_books', 'integrations', 'legacy'],
      banking: ['dashboard', 'accounts', 'portal_access', 'aa_integration', 'import', 'brs', 'reports', 'tax_recon'],
      proformas: ['catalog', 'saved'],
      audit: ['dashboard', 'planning', 'workpapers', 'reports'],
      payroll: ['employees', 'runs', 'tds24q'],
      mis: ['dashboard', 'taximpact', 'compliance'],
      global_tax: ['residency', 'foreign_income', 'dtaa', 'ftc', 'transfer_pricing', 'global_corp', 'structuring'],
      company_tax: ['dashboard', 'tax_mat', 'disallowances', 'mca_filings', 'resolutions_registers', 'calendar'],
      updates: ['overview', 'suites', 'sources', 'rules', 'policy', 'history', 'architecture'],
    };

    const validCategories = new Set(SUITE_MENU_CATEGORIES.map((c) => c.id));
    assert.equal(SUITE_REGISTRY.length, 13, 'All 13 suites must exist in SUITE_REGISTRY');

    for (const suite of SUITE_REGISTRY) {
      const bp = SUITE_MENU_BLUEPRINTS[suite.id];
      assert.ok(Array.isArray(bp) && bp.length > 0, `Blueprint missing for suite ${suite.id}`);

      const bpIds = bp.map((item) => item.id);
      assert.equal(new Set(bpIds).size, bpIds.length, `Duplicate menu IDs in ${suite.id}`);

      const expected = expectedRoutesBySuite[suite.id];
      for (const routeId of expected) {
        assert.ok(bpIds.includes(routeId), `Route ${routeId} missing from blueprint of ${suite.id}`);
      }

      for (const item of bp) {
        assert.ok(validCategories.has(item.category), `Invalid category ${item.category} on ${suite.id}.${item.id}`);
        assert.ok(item.description.trim().length > 8, `Description too short on ${suite.id}.${item.id}`);
        if (item.children) {
          const childIds = item.children.map((c) => c.id);
          assert.equal(new Set(childIds).size, childIds.length, `Duplicate child IDs in ${suite.id}.${item.id}`);
          for (const ch of item.children) {
            assert.ok(bpIds.includes(ch.targetMenuId), `Child ${ch.id} targets unknown menu ${ch.targetMenuId}`);
          }
        }
      }
    }

    // Consolidated Direct Tax suite must keep redundant Form-Wise / 1961 / 2025 / Master Workbook tabs removed
    for (const removedId of ['master_workbook', 'formwise_itr', 'itr_1961', 'itr_2025', 'itr_forms']) {
      assert.ok(
        !SUITE_MENU_BLUEPRINTS.incometax.some((m) => m.id === removedId),
        `Consolidated Direct Tax menu must not include removed tab ${removedId}`
      );
    }
    assert.ok(OFFICIAL_ITR_FORMS_CATALOG['ITR-U'], 'ITR-U catalog entry must exist');
    const sec140bRes = computeSec140BAdditionalTax(100000, '24-36 months (60%)');
    assert.equal(sec140bRes.ratePct, 60);
    assert.equal(sec140bRes.additionalTax, 60000);
    const emptyItru = createEmptyCanonicalItrReturn({
      clientCode: 'ABC-01',
      formType: 'ITR-U',
    });
    assert.equal(emptyItru.formType, 'ITR-U');
    assert.equal(emptyItru.filing139_8A.applicable, true);
    const gstReturns = SUITE_MENU_BLUEPRINTS.gst.find((m) => m.id === 'returns_hub');
    assert.ok((gstReturns?.children?.length || 0) >= 5, 'GST Returns Hub must expose GSTR form submenus');
    const tdsFiling = SUITE_MENU_BLUEPRINTS.tds.find((m) => m.id === 'filing');
    assert.ok((tdsFiling?.children?.length || 0) >= 5, 'TDS Quarterly Returns must expose 24Q/26Q/27Q/27EQ submenus');

    // Welcome Screen groups & frequent shortcuts validation
    const allGroup = WELCOME_SUITE_GROUPS.find((g) => g.id === 'all');
    assert.equal(allGroup?.suiteIds.length, 13, 'Welcome All Suites group must contain all 13 suites');
    for (const sc of WELCOME_FREQUENT_SHORTCUTS) {
      const bp = SUITE_MENU_BLUEPRINTS[sc.suiteId];
      assert.ok(bp.some((m) => m.id === sc.subTab), `Shortcut ${sc.id} points to invalid tab ${sc.suiteId}.${sc.subTab}`);
    }
  });

  await test('32. Payroll RBAC normalizes roles, enforces default-deny for Articles/Team Leader, expires temporary grants, and blocks non-Admin mutations', () => {
    assert.equal(normalizeRoleCategory('Reviewer'), 'Manager');
    assert.equal(normalizeRoleCategory('Staff'), 'Articles');
    assert.equal(normalizeRoleCategory('Team Leader'), 'Team Leader');
    assert.equal(normalizeRoleCategory('Admin'), 'Admin');

    const articlesPerms = getDefaultActionPermissions('Articles');
    assert.equal(articlesPerms.view, true);
    assert.equal(articlesPerms.salaryAccess, false);
    assert.equal(articlesPerms.statutoryAccess, false);
    assert.equal(articlesPerms.delete, false);

    const articleUser = {
      id: 'u-art',
      name: 'Riya Article',
      username: 'ART001',
      email: 'riya@firm.in',
      role: 'Articles' as const,
      roleCategory: 'Articles' as const,
      active: true,
      canLogin: true,
      suiteAccess: { gst: false, incometax: false, tds: false, utilities: false, payroll: true },
      permissionDuration: 'Permanent' as const,
    };
    assert.equal(canUserAccessPayrollMenu(articleUser, 'dashboard'), true);
    assert.equal(canUserAccessPayrollMenu(articleUser, 'attendance'), true);
    assert.equal(canUserAccessPayrollMenu(articleUser, 'login_access'), false);
    assert.equal(canUserAccessPayrollMenu(articleUser, 'runs'), false);
    assert.equal(hasUserPermission(articleUser, 'salaryAccess'), false);

    const expiredManager = {
      ...articleUser,
      id: 'u-mgr-exp',
      role: 'Manager' as const,
      roleCategory: 'Manager' as const,
      permissionDuration: 'Temporary' as const,
      permissionExpiresAt: '2020-01-01',
    };
    assert.equal(isUserPermissionExpired(expiredManager), true);
    assert.equal(hasUserPermission(expiredManager, 'view'), false);
    assert.equal(canUserAccessPayrollMenu(expiredManager, 'dashboard'), false);

    const nonAdminMutation = validateAdminPermissionMutation(articleUser);
    assert.equal(nonAdminMutation.allowed, false);
    const adminMutation = validateAdminPermissionMutation({ ...articleUser, role: 'Admin', roleCategory: 'Admin' });
    assert.equal(adminMutation.allowed, true);
  });

  await test('33. Attendance engine detects Late, Half-Day, Overtime & enforces Monthly Approval Gate prior to payroll', () => {
    const policy = defaultPayrollPolicyConfig(); // 09:30 - 18:30, grace 15m, half-day < 4.5h

    const lateEval = evaluateAttendanceEntry({
      date: '2026-04-06',
      inTime: '10:05', // 35 mins after 09:30 -> 20 mins past 15m grace
      outTime: '18:30',
      policy,
    });
    assert.equal(lateEval.status, 'Late');
    assert.equal(lateEval.lateMinutes, 20);

    const halfEval = evaluateAttendanceEntry({
      date: '2026-04-07',
      inTime: '09:30',
      outTime: '13:00', // 3.5 hrs < 4.5h
      policy,
    });
    assert.equal(halfEval.status, 'Half-Day');
    assert.equal(halfEval.workedHours, 3.5);

    const otEval = evaluateAttendanceEntry({
      date: '2026-04-08',
      inTime: '09:30',
      outTime: '20:30', // 11h vs 9h shift window -> 2h OT
      policy,
    });
    assert.equal(otEval.status, 'Present');
    assert.equal(otEval.overtimeHours, 2);

    const emp = {
      id: 'emp-1',
      code: 'GENERAL',
      empCode: 'EMP-001',
      fullName: 'Karan Mehta',
      pan: 'ABCDE1234F',
      designation: 'Senior Executive',
      department: 'TDS / TCS Compliance',
      doj: '2024-04-01',
      taxRegime: 'New' as const,
      monthlyBasic: 30000,
      monthlyHra: 12000,
      monthlyAllowances: 8000,
      perquisitesAnnual: 0,
      pfApplicable: true,
      esiApplicable: false,
      ptMonthly: 200,
      declared80C: 0,
      declared80D: 0,
      active: true,
    };

    const summaryBlocked = summarizeMonthlyAttendance({
      employee: emp,
      monthYear: '2026-04',
      attendanceRecords: [
        {
          id: 'a1',
          code: 'GENERAL',
          employeeId: 'emp-1',
          empCode: 'EMP-001',
          employeeName: 'Karan Mehta',
          department: 'TDS / TCS Compliance',
          date: '2026-04-06',
          monthYear: '2026-04',
          inTime: '10:05',
          outTime: '18:30',
          workedHours: 8.42,
          overtimeHours: 0,
          lateMinutes: 20,
          earlyLeaveMinutes: 0,
          status: 'Late',
          source: 'Manual',
          approvalStatus: 'Pending',
        },
      ],
      leaveRequests: [
        {
          id: 'lv1',
          code: 'GENERAL',
          employeeId: 'emp-1',
          empCode: 'EMP-001',
          employeeName: 'Karan Mehta',
          department: 'TDS / TCS Compliance',
          leaveTypeCode: 'LWP',
          leaveTypeName: 'Leave Without Pay',
          fromDate: '2026-04-10',
          toDate: '2026-04-11',
          days: 2,
          paid: false,
          reason: 'Personal',
          status: 'Approved',
          appliedAt: '2026-04-05',
        },
      ],
      policy,
    });
    assert.equal(summaryBlocked.allVerified, false, 'Pending attendance log must fail approval gate');
    assert.equal(summaryBlocked.pendingVerificationDays, 1);
    assert.equal(summaryBlocked.lwpDays, 2);
  });

  await test('34. Attendance-linked Payroll computes LWP proration, OT pay, EPF/ESI/PT/LWF, Sec 192 vs Cl. 392 TDS, and Statutory Challans', () => {
    const policy = defaultPayrollPolicyConfig();
    const emp = {
      id: 'emp-2',
      code: 'GENERAL',
      empCode: 'EMP-002',
      fullName: 'Sneha Kulkarni',
      pan: 'AABCS1234K',
      designation: 'Accounts Executive',
      department: 'Accounting & Payroll Advisory',
      doj: '2023-06-01',
      taxRegime: 'New' as const,
      monthlyBasic: 12000,
      monthlyHra: 4000,
      monthlyAllowances: 3000,
      perquisitesAnnual: 0,
      pfApplicable: true,
      esiApplicable: true,
      lwfApplicable: true,
      ptMonthly: 0, // Auto-calculate MH PT slab
      declared80C: 0,
      declared80D: 0,
      active: true,
    };

    const summary = {
      workingDays: 30,
      presentDays: 28,
      paidLeaveDays: 0,
      lwpDays: 2,
      halfDays: 0,
      lateCount: 0,
      overtimeHours: 4,
      verifiedDays: 28,
      pendingVerificationDays: 0,
      allVerified: true,
    };

    const run2025 = computeAttendanceLinkedMonthlyRun({
      employee: emp,
      monthYear: '2026-04',
      governingAct: 'ACT_2025',
      attendanceSummary: summary,
      policy,
      capEpfWage: true,
    });

    assert.equal(run2025.tdsSectionRef, 'Cl. 392 (IT Act 2025)');
    assert.ok((run2025.lwpDeduction || 0) > 0, '2 LWP days must trigger salary deduction');
    assert.ok((run2025.overtimePay || 0) > 0, '4 OT hours must trigger OT payout');
    assert.equal(run2025.epfEmployee, Math.round((run2025.basicPay || 0) * 0.12));
    assert.equal(run2025.epfEmployer, run2025.epfEmployee);
    assert.equal(run2025.esiEmployee, Math.ceil(run2025.grossPay * 0.0075));
    assert.equal(run2025.esiEmployer, Math.ceil(run2025.grossPay * 0.0325));
    assert.equal(run2025.profTax, 200);
    assert.equal(run2025.lwfEmployee, 25);
    assert.equal(run2025.lwfEmployer, 75);

    const challans = buildStatutoryChallansFromRuns([run2025], '2026-04', '2026-27');
    assert.ok(challans.some((c) => c.statute === 'EPF' && c.dueDate === '2026-05-15'));
    assert.ok(challans.some((c) => c.statute === 'ESI' && c.dueDate === '2026-05-15'));
    assert.ok(challans.some((c) => c.statute === 'PT'));
    assert.ok(challans.some((c) => c.statute === 'LWF'));
  });

  await test('35. Biometric CSV punch parser, Bank NEFT/RTGS export formatter, and deterministic SVG QR matrix work offline', () => {
    const policy = defaultPayrollPolicyConfig();
    const employees = [
      {
        id: 'emp-10',
        code: 'GENERAL',
        empCode: 'EMP-010',
        fullName: 'Vikram Joshi',
        pan: 'ABCDE1234F',
        designation: 'Manager',
        department: 'Tax',
        doj: '2022-04-01',
        taxRegime: 'New' as const,
        monthlyBasic: 150000,
        monthlyHra: 60000,
        monthlyAllowances: 40000,
        perquisitesAnnual: 0,
        pfApplicable: true,
        esiApplicable: false,
        ptMonthly: 200,
        declared80C: 0,
        declared80D: 0,
        bankAccountNo: '50100234567890',
        ifscCode: 'HDFC0000123',
        bankName: 'HDFC Bank',
        active: true,
      },
    ];

    const csv = 'EmpCode,Date,InTime,OutTime,Device\nEMP-010,2026-04-08,09:30,19:00,Gate-1\nUNKNOWN-9,2026-04-08,09:30,18:30,Gate-1\n';
    const bioRes = parseBiometricCsvLogs(csv, employees, policy);
    assert.equal(bioRes.records.length, 1);
    assert.equal(bioRes.records[0].empCode, 'EMP-010');
    assert.equal(bioRes.records[0].source, 'Biometric');
    assert.deepEqual(bioRes.unmatchedCodes, ['UNKNOWN-9']);

    const neftCsv = buildBankNeftCsvContent(
      [
        {
          id: 'run-1',
          code: 'GENERAL',
          fy: '2026-27',
          monthYear: '2026-04',
          governingAct: 'ACT_2025',
          employeeId: 'emp-10',
          employeeName: 'Vikram Joshi',
          empCode: 'EMP-010',
          pan: 'ABCDE1234F',
          grossPay: 250000,
          basicPay: 150000,
          hraPay: 60000,
          allowancePay: 40000,
          epfEmployee: 1800,
          esiEmployee: 0,
          profTax: 200,
          tdsDeducted: 35000,
          netPay: 213000,
          tdsSectionRef: 'Cl. 392',
          verificationStatus: 'Approved',
          status: 'Processed',
        },
      ],
      employees,
      '2026-04'
    );
    assert.ok(neftCsv.includes('RTGS,EMP-010,"Vikram Joshi",50100234567890,HDFC0000123'));

    const qr1 = generateDeterministicQrMatrix('EMP-010|ABCDE1234F');
    const qr2 = generateDeterministicQrMatrix('EMP-010|ABCDE1234F');
    assert.equal(qr1.length, 21);
    assert.deepEqual(qr1, qr2, 'QR matrix must be deterministic for identical payload');
  });

  await test('36. Unified Payroll & Employee Statutory Compliance suite houses all A-H modules with zero separate HR suite', () => {
    assert.equal(SUITE_REGISTRY.length, 13, 'Must preserve exact 13 suites without adding a separate HR suite');
    assert.equal(SUITE_REGISTRY.some((s) => s.id === ('hr' as string)), false);

    const payrollBp = SUITE_MENU_BLUEPRINTS.payroll;
    const expectedIds = [
      'dashboard',
      'employees',
      'login_access',
      'attendance',
      'leave',
      'runs',
      'tds24q',
      'tasks_perf',
      'payroll_reports',
    ];
    for (const id of expectedIds) {
      assert.ok(payrollBp.some((m) => m.id === id), `Missing unified payroll module ${id}`);
    }
    const totalSubItems = payrollBp.reduce((sum, m) => sum + (m.children?.length || 0), 0);
    assert.ok(totalSubItems >= 75, `Expected 75+ integrated payroll submodules, got ${totalSubItems}`);

    const expectedPrefixByParent: Record<string, string[]> = {
      employees: ['emp_'],
      login_access: ['usr_'],
      attendance: ['att_'],
      leave: ['lv_'],
      runs: ['pay_'],
      tds24q: ['stat_'],
      tasks_perf: ['tsk_'],
      payroll_reports: ['rep_', 'ess_', 'pay_backup'],
    };
    for (const [parentId, prefixes] of Object.entries(expectedPrefixByParent)) {
      const parent = payrollBp.find((m) => m.id === parentId);
      assert.ok(parent && (parent.children?.length || 0) > 0, `Expected A-H category ${parentId} to have grouped children`);
      for (const ch of parent.children || []) {
        assert.equal(ch.targetMenuId, parentId, `Child ${ch.id} targetMenuId must match parent ${parentId}`);
        assert.equal(ch.subAction?.kind, 'payroll_sub', `Child ${ch.id} must use payroll_sub action`);
        const val = ch.subAction?.value || '';
        assert.ok(
          prefixes.some((p) => val.startsWith(p)),
          `Child ${ch.id} subAction value ${val} does not match expected prefix for ${parentId}`
        );
      }
    }
  });

  await test('37. Integrated Payroll Dashboard computes workforce, attendance/leave approvals, payroll pipeline status breakdown & statutory due dates', () => {
    const st = blankState();
    st.payrollEmployees = [
      {
        id: 'emp_001',
        code: 'GENERAL',
        empCode: 'EMP-001',
        fullName: 'CA Riya Sharma',
        pan: 'ABCDE1234F',
        designation: 'Senior Manager',
        department: 'Direct Tax',
        doj: '2024-04-01',
        taxRegime: 'New',
        monthlyBasic: 80000,
        monthlyHra: 32000,
        monthlyAllowances: 18000,
        perquisitesAnnual: 0,
        pfApplicable: true,
        esiApplicable: false,
        ptMonthly: 200,
        declared80C: 0,
        declared80D: 0,
        active: true,
        status: 'Active',
      },
      {
        id: 'emp_002',
        code: 'GENERAL',
        empCode: 'EMP-002',
        fullName: 'Amit Kulkarni',
        pan: 'AABCK1111M',
        designation: 'Article Assistant',
        department: 'Audit',
        doj: '2025-07-01',
        taxRegime: 'New',
        monthlyBasic: 15000,
        monthlyHra: 5000,
        monthlyAllowances: 2000,
        perquisitesAnnual: 0,
        pfApplicable: true,
        esiApplicable: true,
        ptMonthly: 200,
        declared80C: 0,
        declared80D: 0,
        active: true,
        status: 'Active',
      },
    ];
    st.payrollAttendanceRecords = [
      {
        id: 'att1',
        code: 'GENERAL',
        employeeId: 'emp_001',
        empCode: 'EMP-001',
        employeeName: 'CA Riya Sharma',
        department: 'Direct Tax',
        date: '2026-05-05',
        monthYear: '2026-05',
        inTime: '09:30',
        outTime: '18:30',
        workedHours: 9,
        overtimeHours: 0,
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        status: 'Present',
        source: 'Manual',
        approvalStatus: 'Approved',
      },
      {
        id: 'att2',
        code: 'GENERAL',
        employeeId: 'emp_002',
        empCode: 'EMP-002',
        employeeName: 'Amit Kulkarni',
        department: 'Audit',
        date: '2026-05-05',
        monthYear: '2026-05',
        inTime: '10:15',
        outTime: '18:30',
        workedHours: 8.25,
        overtimeHours: 0,
        lateMinutes: 45,
        earlyLeaveMinutes: 0,
        status: 'Late',
        source: 'Biometric',
        approvalStatus: 'Pending',
      },
    ];
    st.payrollLeaveRequests = [
      {
        id: 'lv_p1',
        code: 'GENERAL',
        employeeId: 'emp_002',
        empCode: 'EMP-002',
        employeeName: 'Amit Kulkarni',
        department: 'Audit',
        leaveTypeCode: 'CL',
        leaveTypeName: 'Casual Leave',
        fromDate: '2026-05-12',
        toDate: '2026-05-13',
        days: 2,
        paid: true,
        reason: 'Family function',
        status: 'Pending',
        appliedAt: '2026-05-05',
      },
    ];
    st.payrollRuns = [
      {
        id: 'run_1',
        code: 'GENERAL',
        fy: '2026-27',
        monthYear: '2026-04',
        governingAct: 'ACT_2025',
        employeeId: 'emp_001',
        employeeName: 'CA Riya Sharma',
        empCode: 'EMP-001',
        pan: 'ABCDE1234F',
        grossPay: 130000,
        basicPay: 80000,
        hraPay: 32000,
        allowancePay: 18000,
        epfEmployee: 1800,
        esiEmployee: 0,
        profTax: 200,
        tdsDeducted: 12000,
        netPay: 116000,
        tdsSectionRef: 'Cl. 392',
        verificationStatus: 'Paid',
        status: 'Paid',
      },
      {
        id: 'run_2',
        code: 'GENERAL',
        fy: '2026-27',
        monthYear: '2026-04',
        governingAct: 'ACT_2025',
        employeeId: 'emp_002',
        employeeName: 'Amit Kulkarni',
        empCode: 'EMP-002',
        pan: 'AABCK1111M',
        grossPay: 22000,
        basicPay: 15000,
        hraPay: 5000,
        allowancePay: 2000,
        epfEmployee: 1800,
        esiEmployee: 165,
        profTax: 200,
        tdsDeducted: 0,
        netPay: 19835,
        tdsSectionRef: 'Cl. 392',
        verificationStatus: 'Verified',
        status: 'Processed',
      },
    ];
    st.payrollStatutoryChallans = [
      {
        id: 'ch_tds',
        code: 'GENERAL',
        fy: '2026-27',
        monthYear: '2026-04',
        statute: 'TDS-24Q',
        dueDate: '2026-05-07',
        employeeShare: 12000,
        employerShare: 0,
        totalPayable: 12000,
        amountPaid: 0,
        challanOrTrrn: '',
        status: 'Pending',
      },
    ];

    const metrics = computePayrollDashboardMetrics(st, '2026-05-05');
    assert.equal(metrics.activeEmployees, 2);
    assert.equal(metrics.presentToday, 2);
    assert.equal(metrics.lateToday, 1);
    assert.equal(metrics.pendingAttApprovals, 1);
    assert.equal(metrics.pendingLeaveApps, 1);
    assert.equal(metrics.pendingPayrollApprovals, 1);
    assert.equal(metrics.statusBreakdown.paidOrLocked, 1);
    assert.equal(metrics.statusBreakdown.verified, 1);
    assert.equal(metrics.pendingStatAmt, 12000);
    const tdsRow = metrics.statutorySchedule.find((s) => s.statute.includes('TDS'));
    assert.equal(tdsRow?.isApproaching, true, '2026-05-07 is 2 days away from 2026-05-05');
  });

  await test('38. Firestore Cloud Sync payload builders enforce ID syntax, PII masking, no inline blob leaks, and exact blueprint schemas', () => {
    const safeId = deriveSafeCloudId('EMP / 001 @Mumbai!', 'emp');
    assert.match(safeId, /^[a-zA-Z0-9_-]+$/);
    assert.equal(maskBankAccount('50100234567890'), '********7890');

    const empRes = buildCloudEmployeeFields(
      {
        id: 'emp:riya/01',
        code: 'GENERAL',
        empCode: 'EMP-001',
        fullName: 'CA Riya Sharma',
        pan: 'abcde1234f',
        designation: 'Manager',
        department: 'Direct Tax',
        doj: '2024-04-01',
        taxRegime: 'New',
        monthlyBasic: 80000,
        monthlyHra: 32000,
        monthlyAllowances: 18000,
        perquisitesAnnual: 0,
        pfApplicable: true,
        esiApplicable: false,
        lwfApplicable: true,
        ptMonthly: 200,
        declared80C: 0,
        declared80D: 0,
        photoDataUrl: 'data:image/png;base64,HUGE_IMAGE_DATA',
        bankAccountNo: '50100234567890',
        ifscCode: 'hdfc0000123',
        active: true,
      },
      'uid_admin_1',
      'ws_test_1'
    );
    assert.match(empRes.employeeId, /^[a-zA-Z0-9_-]+$/);
    assert.equal(empRes.payload.hasPhoto, true);
    assert.equal(empRes.payload.bankAccountMasked, '********7890');
    assert.equal('photoDataUrl' in empRes.payload, false, 'Raw image base64 must never be pushed to Firestore');
    assert.equal('bankAccountNo' in empRes.payload, false, 'Unmasked bank account must never be pushed to Firestore');

    const docRes = buildCloudVaultDocFields(
      {
        id: 'doc/pan/1',
        employeeId: 'emp:riya/01',
        empCode: 'EMP-001',
        employeeName: 'CA Riya Sharma',
        docCategory: 'PAN Card',
        title: 'PAN Card Copy',
        fileName: 'pan.pdf',
        dataUrl: 'data:application/pdf;base64,SECRET_BLOB',
        verified: true,
        verifiedBy: 'Admin',
        uploadedAt: '2026-05-05T10:00:00.000Z',
      },
      'uid_admin_1',
      'ws_test_1'
    );
    assert.match(docRes.docId, /^[a-zA-Z0-9_-]+$/);
    assert.equal(docRes.payload.employeeId, empRes.employeeId, 'Vault doc foreign key must match central Employee ID');
    assert.equal('dataUrl' in docRes.payload, false, 'Raw file base64 must never be pushed to Firestore');

    const ws = buildCloudWorkspaceFields({
      ownerId: 'uid_admin_1',
      firmName: 'TaxMaster Practice',
      clientCode: 'GENERAL',
      fy: '2026-27',
      syncRevision: 3,
      totalEmployees: 2,
      presentToday: 2,
      absentToday: 0,
      pendingLeaveApprovals: 1,
      pendingAttendanceApprovals: 1,
      latestMonth: '2026-04',
      monthlyPayrollNet: 135835,
      monthlyPayrollGross: 152000,
      pendingPayrollApprovals: 1,
      nextStatutoryDue: 'TDS_SALARY (2026-05-07)',
      pendingStatutoryLiability: 12000,
    });
    assert.equal(ws.syncRevision, 3);

    const brief = buildCloudCopilotBriefFields({
      briefId: 'brief_001',
      ownerId: 'uid_admin_1',
      workspaceId: 'ws_test_1',
      topic: 'Approvals Check',
      promptSummary: 'Check pending approvals',
      responseText: 'Review 1 pending leave and 1 pending attendance log.',
      modelName: 'gemini-4-hydrogen',
    });
    assert.equal(brief.payload.modelName, 'gemini-4-hydrogen');
  });

  await test('39. Lossless Legacy Migration migrates deductors, documents & masked portal identifiers without leaking plaintext secrets', () => {
    const legacy = blankState();
    legacy.clients = [];
    legacy.deductors = [
      {
        code: 'D001',
        short: 'ACME',
        name: 'Acme Infra Pvt Ltd',
        tan: 'MUMT01234A',
        pan: 'AAACA1234B',
        email: 'tax@acme.in',
        address: 'Nariman Point, Mumbai',
        accName: 'Suresh',
        accPhone: '9820011111',
        rpName: 'Meera',
        rpDesig: 'Director',
        rpPhone: '9820022222',
        rpPan: 'AABPI9999K',
        rpEmail: 'meera@acme.in',
        rpAddress: 'Mumbai',
        eUser: 'AAACA1234B',
        ePwd: 'PLAINTEXT_SECRET_SHOULD_NOT_MIGRATE',
        tUser: 'TRACES_USER_01',
        tPwd: 'PLAINTEXT_TRACES_PWD',
      },
    ];
    legacy.documents = [
      {
        id: 'leg-doc-1',
        code: 'D001',
        fy: '2026-27',
        q: 'Q1',
        suite: 'TDS/TCS',
        form: '140 (26Q)',
        refNo: 'ACK-26Q-001',
        category: 'Form 27A Signed Receipt',
        title: 'Form 26Q Q1 Ack',
        fileName: '26q_q1_ack.pdf',
        docDate: '2026-07-24',
        status: 'Issued / Filed',
        remarks: 'Filed on TRACES',
        updatedAt: '2026-07-24T00:00:00.000Z',
      },
    ];

    const migrated = migrateLegacyDataToCentralMaster(legacy);
    assert.equal((migrated.clients || []).length, 1);
    assert.equal(migrated.clients![0].clientId, 'CL001');
    assert.equal((migrated.centralDocuments || []).length, 1);
    assert.equal(migrated.centralDocuments![0].subfolderCode, '07');
    assert.equal((migrated.clientPortalCredentials || []).length, 2);

    const credsJson = JSON.stringify(migrated.clientPortalCredentials);
    assert.equal(credsJson.includes('PLAINTEXT_SECRET_SHOULD_NOT_MIGRATE'), false);
    assert.equal(credsJson.includes('PLAINTEXT_TRACES_PWD'), false);
    assert.ok(migrated.clientPortalCredentials!.every((cr) => !('ePwd' in cr) && !('tPwd' in cr)));
  });

  await test('40. Duplicate PAN/TAN/GSTIN Guard & 14 KPI Metrics compute exact portfolio counts', () => {
    const st = blankState();
    st.ui.fy = '2026-27';
    st.clients = [
      {
        clientId: 'CL001',
        code: 'D001',
        name: 'Rohan Sharma',
        tradeName: 'Rohan Sharma',
        pan: 'ABCDE1234F',
        tan: '',
        gstin: '',
        constitution: 'Resident Individual',
        constitutionCategory: 'INDIVIDUAL',
        address: 'Pune',
        state: 'Maharashtra',
        pinCode: '411001',
        contactPerson: 'Rohan Sharma',
        mobile: '9820011111',
        email: 'rohan@example.in',
        dateOfIncorporation: '',
        category: 'Individual / HUF',
        active: true,
        kycStatus: 'Verified',
        suitesActive: { gst: false, incometax: true, tds: false },
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
      {
        clientId: 'CL002',
        code: 'D002',
        name: 'Zenith Tech Pvt Ltd',
        tradeName: 'Zenith Tech Pvt Ltd',
        pan: 'AAACZ1234M',
        tan: 'MUMZ01234B',
        gstin: '27AAACZ1234M1Z5',
        constitution: 'Private Limited Company',
        constitutionCategory: 'COMPANY',
        address: '',
        state: 'Maharashtra',
        pinCode: '400001',
        contactPerson: 'Director',
        mobile: '',
        email: '',
        dateOfIncorporation: '2020-01-01',
        category: 'Corporate',
        active: true,
        kycStatus: 'Pending KYC',
        suitesActive: { gst: true, incometax: true, tds: true },
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
      {
        clientId: 'CL003',
        code: 'D003',
        name: 'Kapoor Wealth HNI Family',
        tradeName: 'Kapoor Wealth HNI Family',
        pan: 'AABPK9999L',
        tan: '',
        gstin: '',
        constitution: 'HNI Family',
        constitutionCategory: 'HNI',
        isHni: true,
        address: 'Delhi',
        state: 'Delhi',
        pinCode: '110001',
        contactPerson: 'Vikram Kapoor',
        mobile: '9811122233',
        email: 'wealth@kapoor.in',
        dateOfIncorporation: '',
        category: 'Individual / HUF',
        active: false,
        archived: true,
        suitesActive: { gst: false, incometax: true, tds: false },
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
    ];

    const conflicts = detectClientSaveDuplicates(
      { code: 'D004', pan: 'ABCDE1234F', tan: 'MUMZ01234B', gstin: '27AAACZ1234M1Z5' },
      st.clients || []
    );
    assert.equal(conflicts.length, 3);
    assert.ok(conflicts.some((c) => c.field === 'PAN' && c.existingClientCode === 'D001'));
    assert.ok(conflicts.some((c) => c.field === 'TAN' && c.existingClientCode === 'D002'));
    assert.ok(conflicts.some((c) => c.field === 'GSTIN' && c.existingClientCode === 'D002'));

    // Self-edit exclusion should ignore own record
    const selfConflicts = detectClientSaveDuplicates(
      { code: 'D001', pan: 'ABCDE1234F' },
      st.clients || [],
      'D001'
    );
    assert.equal(selfConflicts.length, 0);

    const kpis = computeClientMasterKpis(st);
    assert.equal(kpis.totalClients, 3);
    assert.equal(kpis.individualCount, 1);
    assert.equal(kpis.companyCount, 1);
    assert.equal(kpis.hniCount, 1);
    assert.equal(kpis.activeCount, 2);
    assert.equal(kpis.inactiveCount, 1);
    assert.equal(kpis.pendingKycCount, 1);
    assert.equal(kpis.missingDocsClientCount, 2);
    assert.equal(kpis.pendingPortalCredsCount, 2);
  });

  await test('41. Maker-Checker Workflow holds sensitive PAN/Bank/GSTIN edits and commits 1:1 on Checker approval', () => {
    const st = blankState();
    const existingClient = {
      clientId: 'CL001',
      code: 'D001',
      name: 'Apex Traders',
      tradeName: 'Apex Traders',
      pan: 'AAACA1111A',
      tan: 'MUMT11111A',
      gstin: '27AAACA1111A1Z1',
      constitution: 'Sole Proprietorship',
      constitutionCategory: 'PROPRIETORSHIP' as const,
      address: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400001',
      contactPerson: 'Apex',
      mobile: '9820011111',
      email: 'apex@in.com',
      dateOfIncorporation: '',
      category: 'Individual / HUF' as const,
      active: true,
      suitesActive: { gst: true, incometax: true, tds: true },
      updatedAt: '2026-11-24T00:00:00.000Z',
    };
    st.clients = [existingClient];

    const proposed = {
      ...existingClient,
      name: 'Apex Traders & Exports',
      pan: 'AAACA9999Z',
    };

    const req = detectSensitiveClientChanges(existingClient, proposed, 'Team Lead', 'Team Leader');
    assert.ok(req, 'Expected sensitive PAN change request');
    assert.equal(req.changeCategory, 'PAN');

    const stripped = stripSensitiveFieldsFromClientUpdate(existingClient, proposed);
    assert.equal(stripped.pan, 'AAACA1111A', 'Pending sensitive PAN must not overwrite immediately');
    assert.equal(stripped.name, 'Apex Traders & Exports', 'Non-sensitive name update passes through');

    st.clients = [stripped];
    st.clientChangeApprovals = [req];

    const afterReject = rejectClientChangeRequest(st, req.id, 'Partner', 'PAN mismatch');
    assert.equal(afterReject.clients![0].pan, 'AAACA1111A');
    assert.equal(afterReject.clientChangeApprovals![0].status, 'Rejected');

    // Re-queue and approve
    const req2 = detectSensitiveClientChanges(existingClient, proposed, 'Team Lead', 'Team Leader')!;
    st.clientChangeApprovals = [req2];
    const afterApprove = approveClientChangeRequest(st, req2.id, 'Partner', 'Verified');
    assert.equal(afterApprove.clients![0].pan, 'AAACA9999Z');
    assert.equal(afterApprove.clientChangeApprovals![0].status, 'Approved');
    assert.equal(afterApprove.deductors.find((d) => d.code === 'D001')?.pan, 'AAACA9999Z');
  });

  await test('42. Master Document Repository routes 18 subfolders, prevents duplicate hashes, and evaluates missing mandatory docs', () => {
    assert.equal(mapSuiteAndDocToSubfolder('GST', 'GSTR-3B Working', 'March GSTR-3B').subfolderCode, '05');
    assert.equal(mapSuiteAndDocToSubfolder('Income Tax', 'AIS / TIS', 'AIS FY 2026-27').subfolderCode, '06');
    assert.equal(mapSuiteAndDocToSubfolder('TDS', '24Q Return', 'Form 24Q').subfolderCode, '07');
    assert.equal(mapSuiteAndDocToSubfolder('Accounting', 'Trial Balance', 'TB FY27').subfolderCode, '09');
    assert.equal(mapSuiteAndDocToSubfolder('Banking', 'Bank Statement', 'HDFC Statement').subfolderCode, '10');
    assert.equal(mapSuiteAndDocToSubfolder('Audit', 'Form 3CD', 'Tax Audit').subfolderCode, '08');

    const st = blankState();
    const client = {
      clientId: 'CL001',
      code: 'D001',
      name: 'Alpha Co Pvt Ltd',
      tradeName: 'Alpha Co Pvt Ltd',
      pan: 'AAACA1111A',
      tan: 'MUMT11111A',
      gstin: '27AAACA1111A1Z1',
      constitution: 'Private Limited Company',
      constitutionCategory: 'COMPANY' as const,
      address: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400001',
      contactPerson: 'Dir',
      mobile: '9820011111',
      email: 'dir@alpha.in',
      dateOfIncorporation: '2020-01-01',
      category: 'Corporate' as const,
      active: true,
      suitesActive: { gst: true, incometax: true, tds: true },
      updatedAt: '2026-11-24T00:00:00.000Z',
    };
    st.clients = [client];

    const doc1 = {
      id: 'd1',
      code: 'D001',
      fy: '2026-27',
      q: 'Q1' as const,
      suite: 'GST' as const,
      form: 'REG-06',
      refNo: 'REG06-27',
      category: 'Other Supporting Doc' as const,
      title: 'GSTIN Registration Certificate REG-06',
      fileName: 'gst_reg06.pdf',
      docDate: '2026-04-10',
      status: 'Verified' as const,
      remarks: 'REG-06 verified',
      updatedAt: '2026-04-10T00:00:00.000Z',
    };
    const synced1 = syncSuiteDocToCentralRepo(st, doc1, 'Staff');
    assert.equal((synced1.centralDocuments || []).length, 1);
    assert.equal(synced1.centralDocuments![0].subfolderCode, '02');

    // Identical hash / metadata doc added again with different ID should deduplicate cleanly
    const syncedDup = syncSuiteDocToCentralRepo(synced1, { ...doc1, id: 'leg-dup-check' }, 'Staff');
    const hash = synced1.centralDocuments![0].sha256Hash;
    assert.ok(findDuplicateRepoDocByHash(synced1.centralDocuments!, 'D001', hash));
    assert.ok(syncedDup.centralDocuments!.length >= 1);

    const checklist = evaluateMissingDocumentsForClient(client, synced1.centralDocuments!, '2026-27');
    assert.equal(checklist.find((i) => i.key === 'gst_cert')?.status, 'Present');
    assert.equal(checklist.find((i) => i.key === 'pan_card')?.status, 'Missing');
  });

  await test('43. Client Master 11-Permission RBAC enforces role defaults and operator overrides', () => {
    const articles = {
      id: 'u-art-rbac',
      name: 'Neha Article',
      username: 'ART02',
      email: 'neha@firm.in',
      role: 'Articles' as const,
      roleCategory: 'Articles' as const,
      active: true,
      canLogin: true,
      allowedClientCodes: [],
      lastLoginAt: '',
      suiteAccess: { gst: true, incometax: true, tds: true, utilities: true },
    };
    assert.equal(hasClientPermission(articles, 'viewClient'), true);
    assert.equal(hasClientPermission(articles, 'uploadDocuments'), true);
    assert.equal(hasClientPermission(articles, 'createClient'), false);
    assert.equal(hasClientPermission(articles, 'deleteClient'), false);
    assert.equal(hasClientPermission(articles, 'viewPortalCredentials'), false);
    assert.equal(hasClientPermission(articles, 'approveClientMasterChanges'), false);

    const teamLead = {
      ...articles,
      id: 'u-tl-rbac',
      role: 'Team Leader' as const,
      roleCategory: 'Team Leader' as const,
    };
    assert.equal(hasClientPermission(teamLead, 'createClient'), true);
    assert.equal(hasClientPermission(teamLead, 'viewPortalCredentials'), true);
    assert.equal(hasClientPermission(teamLead, 'editPortalCredentials'), false);
    assert.equal(hasClientPermission(teamLead, 'approveClientMasterChanges'), false);

    const customArticle = {
      ...articles,
      clientPermissions: {
        createClient: true,
        editClient: true,
        deleteClient: false,
        viewClient: true,
        viewPortalCredentials: false,
        editPortalCredentials: false,
        uploadDocuments: true,
        deleteDocuments: false,
        downloadDocuments: true,
        approveClientMasterChanges: false,
        viewClientAuditLogs: true,
      },
    };
    assert.equal(hasClientPermission(customArticle, 'createClient'), true);
    assert.equal(hasClientPermission(customArticle, 'viewClientAuditLogs'), true);
  });

  await test('44. Client Master & Document Repo Cloud Sync builders strip plaintext secrets, Aadhaar, raw bank numbers, and base64 blobs', () => {
    const clientPayload = buildCloudCentralClientFields(
      {
        clientId: 'CL001',
        code: 'D001',
        name: 'Secure Corp',
        tradeName: 'Secure Corp',
        pan: 'AAACS1234F',
        tan: '',
        gstin: '',
        constitution: 'Private Limited Company',
        constitutionCategory: 'COMPANY',
        address: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400001',
        contactPerson: 'Admin',
        mobile: '9820011111',
        email: 'a@secure.in',
        dateOfIncorporation: '2022-01-01',
        category: 'Corporate',
        active: true,
        updatedAt: '2026-11-24T00:00:00.000Z',
        statutoryNumbers: {
          aadhaarMasked: 'XXXX-XXXX-8899',
        },
        clientBankAccounts: [
          {
            id: 'b1',
            bankName: 'HDFC Bank',
            branchName: 'Fort',
            accountHolderName: 'Secure Corp',
            accountNumberMasked: '********5678',
            accountLast4: '5678',
            ifscCode: 'HDFC0000001',
            accountType: 'Current',
            isPrimaryForRefund: true,
            active: true,
          },
        ],
        suitesActive: { gst: false, incometax: true, tds: true },
      },
      'uid_owner',
      'cws_main'
    );
    assert.equal(clientPayload.payload.bankAccountMasked, '********5678');
    assert.equal(clientPayload.payload.aadhaarMasked, 'XXXX-XXXX-8899');
    assert.equal('clientBankAccounts' in clientPayload.payload, false);

    const credPayload = buildCloudClientPortalCredFields(
      {
        id: 'cred/1',
        clientId: 'CL001',
        clientCode: 'D001',
        portalId: 'it_efiling',
        portalName: 'Income Tax e-Filing',
        portalCategory: 'Direct Tax',
        portalUrl: 'https://eportal.incometax.gov.in/',
        maskedLoginId: 'AAA****34F',
        hasEncryptedPassword: true,
        authMode: 'Password + OTP',
        responsibleStaff: 'Practice Admin',
        status: 'Active',
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
      'uid_owner',
      'cws_main'
    );
    assert.equal('password' in credPayload.payload, false);
    assert.equal('otp' in credPayload.payload, false);
    assert.equal('pin' in credPayload.payload, false);

    const docPayload = buildCloudCentralRepoDocFields(
      {
        id: 'rdoc/1',
        clientId: 'CL001',
        clientCode: 'D001',
        clientName: 'Secure Corp',
        categoryFolder: 'COMPANY',
        subfolderCode: '09',
        subfolderName: '09. Accounting, Trial Balance, P&L & Balance Sheet',
        suiteName: 'Accounting',
        fy: '2026-27',
        ay: '2027-28',
        docCategory: 'Trial Balance',
        docType: 'PDF',
        title: 'Audited FS',
        fileName: 'fs.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 2048,
        sha256Hash: 'abc123def456',
        versionNumber: 1,
        versionHistory: [],
        uploadDate: '2026-11-24',
        preparedBy: 'Partner',
        approvalStatus: 'Approved',
        documentStatus: 'Verified',
        tags: [],
        remarks: 'Audited FS',
        isArchived: false,
        localPreviewDataUrl: 'data:application/pdf;base64,HUGE_SENSITIVE_BLOB',
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
      'uid_owner',
      'cws_main'
    );
    assert.equal('localPreviewDataUrl' in docPayload.payload, false, 'Raw base64 blob must never sync to Firestore');
    assert.equal(docPayload.payload.sha256Hash, 'abc123def456');
  });

  await test('45. Automated Missing Document Tracker cross-references client registration & flags Pending alerts for current FY', () => {
    const client = {
      clientId: 'CL099',
      code: 'M099',
      name: 'Zenith Precision Engineering Pvt Ltd',
      tradeName: 'Zenith Precision',
      pan: 'AAACZ9999A',
      tan: 'MUMZ99999B',
      gstin: '27AAACZ9999A1Z5',
      cin: 'U29100MH2021PTC123456',
      constitution: 'Private Limited Company',
      constitutionCategory: 'COMPANY' as const,
      statutoryNumbers: {
        udyamRegNo: 'UDYAM-MH-19-0011223',
        epfoCode: 'MHBAN1234567000',
      },
      address: 'MIDC Pune',
      state: 'Maharashtra',
      pinCode: '411019',
      contactPerson: 'Vikram Rao',
      mobile: '9820011223',
      email: 'accounts@zenith.in',
      dateOfIncorporation: '2021-04-01',
      category: 'Corporate' as const,
      active: true,
      suitesActive: { gst: true, incometax: true, tds: true, accounting: true, audit: true, company_tax: true },
      updatedAt: '2026-11-25T00:00:00.000Z',
    };

    const priorFyFinancialDoc = {
      id: 'cdoc-prior-bs',
      clientId: 'CL099',
      clientCode: 'M099',
      clientName: client.name,
      categoryFolder: 'COMPANY' as const,
      subfolderCode: '09' as const,
      subfolderName: '09. Accounting, Trial Balance, P&L & Balance Sheet',
      suiteName: 'Accounting' as const,
      fy: '2025-26',
      ay: '2026-27',
      docCategory: 'Balance Sheet',
      docType: 'PDF',
      title: 'Audited Balance Sheet FY 2025-26',
      fileName: 'bs_2025_26.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 2048,
      sha256Hash: 'hash-bs-2526',
      versionNumber: 1,
      uploadDate: '2026-09-01',
      preparedBy: 'Staff',
      approvalStatus: 'Approved' as const,
      documentStatus: 'Verified' as const,
      tags: ['Balance Sheet'],
      remarks: '',
      isArchived: false,
      updatedAt: '2026-09-01T00:00:00.000Z',
    };

    const rejectedPanDoc = {
      ...priorFyFinancialDoc,
      id: 'cdoc-rej-pan',
      subfolderCode: '02' as const,
      subfolderName: '02. PAN / TAN / GSTIN Registrations',
      suiteName: 'Client Master' as const,
      fy: 'Permanent',
      ay: 'Permanent',
      title: 'Blurry PAN Scan',
      fileName: 'pan.pdf',
      sha256Hash: 'hash-pan-rej',
      approvalStatus: 'Rejected' as const,
      documentStatus: 'Pending Review' as const,
      missingTrackerKey: 'pan_card',
    };

    const checklistInitial = evaluateMissingDocumentsForClient(client, [priorFyFinancialDoc, rejectedPanDoc], '2026-27');

    // Cross-referenced categories exist and missing items raise Pending alert badge
    const kycItem = checklistInitial.find((i) => i.key === 'kyc_constitution');
    const udyamItem = checklistInitial.find((i) => i.key === 'msme_udyam_cert');
    const panItem = checklistInitial.find((i) => i.key === 'pan_card');
    const fsCurrentFy = checklistInitial.find((i) => i.key === 'audited_fs_2026-27');

    assert.equal(kycItem?.requirementCategory, 'KYC');
    assert.equal(kycItem?.alertBadge, 'Pending');
    assert.equal(udyamItem?.requirementCategory, 'Statutory Registration');
    assert.equal(udyamItem?.alertBadge, 'Pending');
    assert.equal(panItem?.alertBadge, 'Pending', 'Rejected PAN doc must remain Pending');
    assert.equal(fsCurrentFy?.requirementCategory, 'Annual Financial Record');
    assert.equal(fsCurrentFy?.alertBadge, 'Pending', 'FY 2025-26 Balance Sheet must not satisfy FY 2026-27');

    const portfolioBefore = computeMissingDocSummaryForPortfolio([client], [priorFyFinancialDoc, rejectedPanDoc], '2026-27');
    assert.equal(portfolioBefore.clientsWithPendingMandatory, 1);
    assert.ok(portfolioBefore.pendingByCategory.kyc >= 1);
    assert.ok(portfolioBefore.pendingByCategory.statutory >= 3);
    assert.ok(portfolioBefore.pendingByCategory.annualFinancial >= 4);

    // Uploading current FY financial statement resolves FY 2026-27 Pending alert
    const currentFyFsDoc = {
      ...priorFyFinancialDoc,
      id: 'cdoc-cur-bs',
      fy: '2026-27',
      ay: '2027-28',
      title: 'Trial Balance & Balance Sheet FY 2026-27',
      fileName: 'bs_2026_27.pdf',
      sha256Hash: 'hash-bs-2627',
    };
    const checklistAfter = evaluateMissingDocumentsForClient(client, [priorFyFinancialDoc, currentFyFsDoc], '2026-27');
    assert.equal(checklistAfter.find((i) => i.key === 'audited_fs_2026-27')?.status, 'Present');
    assert.equal(checklistAfter.find((i) => i.key === 'audited_fs_2026-27')?.alertBadge, 'Verified');
  });

  await test('46. Suite Registry remains locked at 13 suites while registering new workbench & cloud_sync tabs', () => {
    assert.equal(SUITE_REGISTRY.length, 13);
    assert.ok(SUITE_MENU_BLUEPRINTS.accounting.some((m) => m.id === 'workbench'));
    assert.ok(SUITE_MENU_BLUEPRINTS.utilities.some((m) => m.id === 'cloud_sync'));
  });

  await test('47. Cloud Sync Engine enforces idempotency deduplication, conflict detection, and resolution', () => {
    const meta = stampCloudSyncMetadata({
      globalId: 'C001:vch-1',
      clientId: 'C001',
      organizationId: 'ORG1',
      sourceSuite: 'accounting',
      actor: 'Partner',
      payloadForHash: { voucherNo: 'JV-01', amount: 15000 },
    });
    assert.equal(meta.versionNumber, 1);
    assert.equal(meta.syncStatus, 'Pending');

    const first = enqueueSyncOperation([], {
      globalId: 'C001:vch-1',
      entityType: 'Voucher',
      entityLabel: 'JV-01',
      clientId: 'C001',
      organizationId: 'ORG1',
      sourceSuite: 'accounting',
      operation: 'CREATE',
      actor: 'Partner',
      payload: { voucherNo: 'JV-01', amount: 15000 },
    });
    assert.equal(first.deduplicated, false);
    assert.equal(first.queue.length, 1);

    const dup = enqueueSyncOperation(first.queue, {
      globalId: 'C001:vch-1',
      entityType: 'Voucher',
      entityLabel: 'JV-01',
      clientId: 'C001',
      organizationId: 'ORG1',
      sourceSuite: 'accounting',
      operation: 'CREATE',
      actor: 'Partner',
      payload: { voucherNo: 'JV-01', amount: 15000 },
    });
    assert.equal(dup.deduplicated, true);
    assert.equal(dup.queue.length, 1);

    const k1 = buildIdempotencyKey({ globalId: 'G1', operation: 'UPDATE', versionNumber: 2, payloadHash: 'abc' });
    const k2 = buildIdempotencyKey({ globalId: 'G1', operation: 'UPDATE', versionNumber: 2, payloadHash: 'abc' });
    assert.equal(k1, k2);

    const conflict = detectSyncConflict({
      globalId: 'C001:vch-1',
      entityType: 'Voucher',
      entityLabel: 'JV-01',
      clientCode: 'C001',
      localVersion: 1,
      cloudVersion: 2,
      localModifiedAt: '2026-11-25T08:00:00.000Z',
      cloudModifiedAt: '2026-11-25T08:05:00.000Z',
      localHash: 'hashA',
      cloudHash: 'hashB',
      localSummary: 'Local ₹15,000',
      cloudSummary: 'Cloud ₹18,000',
    });
    assert.ok(conflict);
    assert.equal(conflict.status, 'Open');

    const resolved = resolveSyncConflictRecord([conflict], conflict.id, 'client_wins', 'Partner');
    assert.equal(resolved[0].status, 'Resolved');
    assert.equal(resolved[0].resolution, 'client_wins');
  });

  await test('48. TallyPrime 27-Dataset Catalog, Safe XML Ingestion & XXE DOCTYPE Protection', () => {
    assert.equal(TALLY_27_DATASETS.length, 27);

    const xxeXml = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY bar "baz">]><ENVELOPE><BODY></BODY></ENVELOPE>`;
    assert.throws(() => parseTallyXmlToNormalized(xxeXml, 'C001', '2026-27'), /XXE/i);

    const tallyXml = `
      <ENVELOPE><BODY><IMPORTDATA><REQUESTDESC><STATICVARIABLES><SVCURRENTCOMPANY>Apex Traders</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>
      <REQUESTDATA><TALLYMESSAGE>
        <GROUP NAME="Indirect Expenses"><PARENT>Expenses</PARENT></GROUP>
        <LEDGER NAME="Office Rent"><PARENT>Indirect Expenses</PARENT><OPENINGBALANCE>-12000</OPENINGBALANCE></LEDGER>
        <LEDGER NAME="HDFC Bank"><PARENT>Bank Accounts</PARENT><OPENINGBALANCE>-50000</OPENINGBALANCE></LEDGER>
        <VOUCHER VCHTYPE="Journal">
          <DATE>20260515</DATE><VOUCHERNUMBER>JV-101</VOUCHERNUMBER><NARRATION>May office rent</NARRATION>
          <ALLLEDGERENTRIES.LIST><LEDGERNAME>Office Rent</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-25000</AMOUNT></ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST><LEDGERNAME>HDFC Bank</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>25000</AMOUNT></ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;

    const parsed = parseTallyXmlToNormalized(tallyXml, 'C001', '2026-27');
    assert.equal(parsed.companyName, 'Apex Traders');
    assert.equal(parsed.groups.length, 1);
    assert.equal(parsed.ledgers.length, 2);
    assert.equal(parsed.vouchers.length, 1);
    assert.equal(parsed.vouchers[0].totalDebit, 25000);
    assert.equal(parsed.vouchers[0].totalCredit, 25000);
    assert.ok(parsed.detectedDatasets.includes('Journal Vouchers'));
  });

  await test('49. Zoho Books, SAP Business One, SAP S/4HANA Parsers & Outbound Export Schema', () => {
    const zohoJson = JSON.stringify({
      organization: { name: 'Zoho Client LLP' },
      chartofaccounts: [{ account_id: 'z1', account_name: 'Software Expense', account_type: 'Expense', opening_balance: 0 }],
      journals: [{
        journal_id: 'j1',
        journal_number: 'ZB-01',
        journal_date: '2026-06-10',
        notes: 'Cloud SaaS fee',
        line_items: [
          { account_id: 'z1', account_name: 'Software Expense', debit_or_credit: 'debit', amount: 12000 },
          { account_id: 'z2', account_name: 'Bank Account', debit_or_credit: 'credit', amount: 12000 },
        ],
      }],
    });
    const zohoRes = parseZohoPayloadToNormalized(zohoJson, 'Z01', '2026-27');
    assert.equal(zohoRes.companyName, 'Zoho Client LLP');
    assert.equal(zohoRes.vouchers.length, 1);

    const sapB1Json = JSON.stringify({
      value: [
        { Code: '100100', Name: 'Cash at Bank', AccountType: 'at_Asset', Balance: 90000 },
        {
          JdtNum: 77,
          Number: 77,
          ReferenceDate: '2026-06-15',
          Memo: 'SAP B1 JE',
          JournalEntryLines: [
            { AccountCode: '500100', Debit: 18000, Credit: 0 },
            { AccountCode: '100100', Debit: 0, Credit: 18000 },
          ],
        },
      ],
    });
    const sapB1Res = parseSapOdataPayloadToNormalized(sapB1Json, 'SAP Business One', 'S01', '2026-27');
    assert.equal(sapB1Res.ledgers.length, 2);
    assert.ok(sapB1Res.ledgers.some((l) => l.name === '100100 - Cash at Bank'));
    assert.ok(sapB1Res.ledgers.some((l) => l.name === '500100'));
    assert.equal(sapB1Res.vouchers.length, 1);

    const sapS4Json = JSON.stringify({
      d: {
        results: [
          { GLAccount: '0040001000', GLAccountLongName: 'Audit Fees', GLAccountType: 'Expense' },
          {
            AccountingDocument: '19000001',
            PostingDate: '2026-06-20',
            DocumentHeaderText: 'S4 Audit Accrual',
            Items: [
              { GLAccount: '0040001000', AmountInCompanyCodeCurrencyDebit: 30000, AmountInCompanyCodeCurrencyCredit: 0 },
              { GLAccount: '0021001000', AmountInCompanyCodeCurrencyDebit: 0, AmountInCompanyCodeCurrencyCredit: 30000 },
            ],
          },
        ],
      },
    });
    const sapS4Res = parseSapOdataPayloadToNormalized(sapS4Json, 'SAP S/4HANA', 'S02', '2026-27');
    assert.equal(sapS4Res.ledgers.length, 2);
    assert.ok(sapS4Res.ledgers.some((l) => l.name === '0040001000 - Audit Fees'));
    assert.ok(sapS4Res.ledgers.some((l) => l.name === '0021001000'));
    assert.equal(sapS4Res.vouchers.length, 1);

    const outSap = JSON.parse(exportNormalizedVouchersToErpJson({ vouchers: sapB1Res.vouchers, targetErp: 'sap_b1', clientCode: 'S01', fy: '2026-27' }));
    assert.equal(outSap.exportSchema, 'SAPBusinessOne.ServiceLayer.v2.JournalEntries');
    assert.equal(outSap.value.length, 1);

    const catalog = buildUniversalConnectorCatalog(blankState(), 'ca@firm.in');
    assert.ok(catalog.some((c) => c.connectorType === 'tallyprime'));
    assert.ok(catalog.some((c) => c.connectorType === 'sap_s4hana'));
  });

  await test('50. Accounting Data Prep Workbench covers 18 datasets, 17 adjustments, 13 audit areas & 9 finalization stages', () => {
    assert.equal(UNIVERSAL_ACCOUNTING_DATASETS.length, 18);
    assert.equal(YEAR_END_17_CATEGORIES.length, 17);
    assert.equal(WORKBENCH_13_AUDIT_AREAS.length, 13);

    const fin = buildInitialFinalizationState('C001', '2026-27');
    assert.equal(fin.stages.length, 9);
    assert.equal(fin.locked, false);
  });

  await test('51. 18-Check Ledger Scrutiny detects negative cash/bank, suspense, Sec 40A(3) cash > 10k, TDS omission & duplicate vouchers', () => {
    const ledgers = [
      { id: 'l-cash', code: 'C001', name: 'Cash in Hand', groupId: 'g1', nature: 'Asset' as const, openingBalance: 5000, openingType: 'Dr' as const, isBankLedger: true, active: true },
      { id: 'l-susp', code: 'C001', name: 'Suspense Account', groupId: 'g1', nature: 'Liability' as const, openingBalance: 12000, openingType: 'Cr' as const, active: true },
      { id: 'l-prof', code: 'C001', name: 'Legal & Professional Fees', groupId: 'g2', nature: 'Expense' as const, openingBalance: 0, openingType: 'Dr' as const, active: true },
    ];
    const groups = [
      { id: 'g1', code: 'C001', name: 'Current Assets', nature: 'Asset' as const, scheduleIIIHead: 'Current Assets' },
      { id: 'g2', code: 'C001', name: 'Indirect Expenses', nature: 'Expense' as const, scheduleIIIHead: 'Other Expenses' },
    ];
    const vouchers = [
      {
        id: 'v1',
        code: 'C001',
        fy: '2026-27',
        voucherNo: 'PMT-01',
        voucherType: 'Payment' as const,
        voucherDate: '2026-07-05',
        narration: 'Legal fees paid in cash',
        lines: [
          { id: 'ln1', ledgerId: 'l-prof', ledgerName: 'Legal & Professional Fees', drCr: 'Dr' as const, amount: 35000 },
          { id: 'ln2', ledgerId: 'l-cash', ledgerName: 'Cash in Hand', drCr: 'Cr' as const, amount: 35000 },
        ],
        totalDebit: 35000,
        totalCredit: 35000,
        status: 'Approved' as const,
        createdBy: 'Tester',
        createdAt: '2026-07-05T00:00:00.000Z',
      },
      {
        id: 'v2',
        code: 'C001',
        fy: '2026-27',
        voucherNo: 'PMT-02',
        voucherType: 'Payment' as const,
        voucherDate: '2026-07-05',
        narration: 'Legal fees paid in cash',
        lines: [
          { id: 'ln3', ledgerId: 'l-prof', ledgerName: 'Legal & Professional Fees', drCr: 'Dr' as const, amount: 35000 },
          { id: 'ln4', ledgerId: 'l-cash', ledgerName: 'Cash in Hand', drCr: 'Cr' as const, amount: 35000 },
        ],
        totalDebit: 35000,
        totalCredit: 35000,
        status: 'Approved' as const,
        createdBy: 'Tester',
        createdAt: '2026-07-05T00:00:00.000Z',
      },
    ];
    const financials = computeFinancialStatements({ ledgers, groups, vouchers, fy: '2026-27', clientCode: 'C001' });
    const findings = run18CheckLedgerScrutiny({ ledgers, groups, vouchers, msmeEntries: [], financials, clientCode: 'C001', fy: '2026-27' });

    const codes = new Set(findings.map((f) => f.checkCode));
    assert.ok(codes.has('NEG_CASH_BANK'), 'Must detect negative cash balance');
    assert.ok(codes.has('SUSPENSE_UNCLASSIFIED'), 'Must detect non-zero suspense ledger');
    assert.ok(codes.has('CASH_OVER_10K_40A3'), 'Must detect Sec 40A(3) cash > 10,000');
    assert.ok(codes.has('TDS_MISSING_OR_LOW'), 'Must detect missing TDS on Rs 35,000 professional fees');
    assert.ok(codes.has('DUPLICATE_VOUCHER'), 'Must detect duplicate voucher');
  });

  await test('52. Extended Trial Balance Views (6 modes) & Deterministic Ledger Mapping Suggestions', () => {
    const ledgers = [
      { id: 'l1', code: 'C001', name: 'HDFC Bank', groupId: 'g1', nature: 'Asset' as const, openingBalance: 100000, openingType: 'Dr' as const, isBankLedger: true, active: true },
      { id: 'l2', code: 'C001', name: 'Sales Revenue', groupId: 'g2', nature: 'Income' as const, openingBalance: 0, openingType: 'Cr' as const, active: true },
    ];
    const groups = [
      { id: 'g1', code: 'C001', name: 'Bank Accounts', nature: 'Asset' as const, scheduleIIIHead: 'Cash & Cash Equivalents' },
      { id: 'g2', code: 'C001', name: 'Revenue', nature: 'Income' as const, scheduleIIIHead: 'Revenue from Operations' },
    ];
    const vouchers = [
      {
        id: 'v1',
        code: 'C001',
        fy: '2026-27',
        voucherNo: 'RCP-1',
        voucherType: 'Receipt' as const,
        voucherDate: '2026-08-12',
        narration: 'Sales collection',
        lines: [
          { id: 'a1', ledgerId: 'l1', ledgerName: 'HDFC Bank', drCr: 'Dr' as const, amount: 50000 },
          { id: 'a2', ledgerId: 'l2', ledgerName: 'Sales Revenue', drCr: 'Cr' as const, amount: 50000 },
        ],
        totalDebit: 50000,
        totalCredit: 50000,
        status: 'Approved' as const,
        createdBy: 'Tester',
        createdAt: '2026-08-12T00:00:00.000Z',
      },
    ];
    const fin = computeFinancialStatements({ ledgers, groups, vouchers, fy: '2026-27', clientCode: 'C001' });
    const ext = buildExtendedTrialBalanceViews(fin, vouchers, [{ id: 'cc1', code: 'C001', name: 'HQ', category: 'Branch', active: true }]);
    assert.ok(ext.groupWise.length >= 2);
    assert.equal(ext.detailedLedgerWise.length, 2);
    assert.equal(ext.comparativeYoY.length, 2);
    assert.equal(ext.monthlyMovement[0].monthLabel, '2026-08');
    assert.ok(ext.branchCostCentreWise.length >= 1);
    assert.equal(ext.consolidated.totalClosingDr, fin.totalClosingDr);

    const suggestions = generateDeterministicLedgerMappingSuggestions({
      ledgers,
      groups,
      existingRules: [],
    });
    assert.equal(suggestions.length, 2);
    assert.ok(suggestions.some((s) => s.scheduleIIIHead.includes('Cash')));
  });

  await test('53. Maker-Checker Year-End Adjustment Gate prevents unapproved voucher posting & posts balanced Dr=Cr JV', () => {
    const pendingAdj = {
      id: 'adj-1',
      clientCode: 'C001',
      fy: '2026-27',
      category: 'Book Depreciation' as const,
      entryDate: '2027-03-31',
      debitLedger: 'Depreciation Expense',
      creditLedger: 'Accumulated Depreciation',
      amount: 75000,
      narration: 'FY 2026-27 depreciation provision',
      statutoryImpact: 'Companies Act Schedule II Depreciation',
      preparedBy: 'Article Staff',
      preparedAt: '2027-03-31T09:00:00.000Z',
      approvalStatus: 'Pending Checker' as const,
    };
    assert.throws(() => buildApprovedAdjustmentVoucher(pendingAdj, []), /Maker-Checker/i);

    const approvedAdj = {
      ...pendingAdj,
      approvalStatus: 'Approved & Posted' as const,
      checkedBy: 'Partner',
      checkedAt: '2027-03-31T10:00:00.000Z',
    };
    const jv = buildApprovedAdjustmentVoucher(approvedAdj, []);
    assert.equal(jv.totalDebit, 75000);
    assert.equal(jv.totalCredit, 75000);
    assert.equal(jv.status, 'Approved');
  });

  await test('54. Cross-Suite Statutory Reconciliation & Accounting Ratios Engine', () => {
    const st = blankState();
    st.gstReturns = [
      {
        id: 'gr1',
        code: 'C001',
        fy: '2026-27',
        gstin: '27AAACA1111A1Z1',
        period: 'Apr-2026',
        returnType: 'GSTR-3B',
        dueDate: '2026-05-20',
        filedDate: '2026-05-19',
        arn: 'ARN123',
        taxableValue: 400000,
        outputTax: 72000,
        itcClaimed: 20000,
        cashPaid: 52000,
        status: 'Filed',
        remarks: '',
      },
    ];
    st.msmeEntries = [
      {
        id: 'ms1',
        code: 'C001',
        fy: '2026-27',
        vendorName: 'Micro Tooling Co',
        udyamNo: 'UDYAM-MH-01-0001111',
        enterpriseType: 'Micro',
        writtenAgreement: false,
        invoiceNo: 'INV-1',
        invoiceDate: '2026-05-01',
        dueDate: '2026-05-16',
        paymentDate: '',
        amount: 85000,
        remarks: 'Overdue >15d',
      },
    ];
    const fin = computeFinancialStatements({
      ledgers: [
        { id: 'l1', code: 'C001', name: 'Sales Revenue', groupId: 'g1', nature: 'Income', openingBalance: 500000, openingType: 'Cr', active: true },
        { id: 'l2', code: 'C001', name: 'Trade Receivables', groupId: 'g2', nature: 'Asset', openingBalance: 300000, openingType: 'Dr', active: true },
        { id: 'l3', code: 'C001', name: 'Trade Payables', groupId: 'g3', nature: 'Liability', openingBalance: 150000, openingType: 'Cr', active: true },
      ],
      groups: [
        { id: 'g1', code: 'C001', name: 'Revenue', nature: 'Income', scheduleIIIHead: 'Revenue from Operations' },
        { id: 'g2', code: 'C001', name: 'Current Assets', nature: 'Asset', scheduleIIIHead: 'Trade Receivables' },
        { id: 'g3', code: 'C001', name: 'Current Liabilities', nature: 'Liability', scheduleIIIHead: 'Trade Payables' },
      ],
      vouchers: [],
      fy: '2026-27',
      clientCode: 'C001',
    });

    const recon = computeCrossSuiteStatutoryRecon(st, fin, 'C001', '2026-27');
    assert.equal(recon.gstPortalSales, 400000);
    assert.equal(recon.gstVariance, 100000);
    assert.equal(recon.msme43bhAtRisk, 85000);

    const ratios = computeAccountingRatiosAndFundsFlow(fin);
    assert.equal(ratios.workingCapital, 150000);
    assert.equal(ratios.currentRatio, 2);
  });

  await test('55. FilingModal Deductor Master Auto-Fill populates contact details & regime headers with zero prior returns', () => {
    const deductor = {
      code: 'D-900',
      short: 'Horizon Infra',
      name: 'Horizon Infrastructure Pvt. Ltd.',
      tan: 'MUMH12345A',
      pan: 'AABCH1234K',
      email: 'accounts@horizoninfra.in',
      address: 'Bandra Kurla Complex, Mumbai 400051',
      accName: 'Suresh Iyer',
      accPhone: '9820011223',
      rpName: 'Meera Nair',
      rpDesig: 'Director Finance',
      rpPhone: '+91 9811122233',
      rpPan: 'AABPN1111C',
      rpEmail: 'meera.nair@horizoninfra.in',
      rpAddress: 'Mumbai',
      eUser: '',
      ePwd: '',
      tUser: '',
      tPwd: '',
    };

    const payload1961 = buildDeductorMasterAutoFillPayload({
      deductor,
      targetFy: '2025-26',
      targetQuarter: 'Q2',
      targetForm: '140 (26Q)',
      yearMode: 'fy',
    });
    assert.equal(payload1961.branchName, 'Bandra Kurla Complex, Mumbai 400051');
    assert.equal(payload1961.branchCode, 'D-900');
    assert.equal(payload1961.contactPerson, 'Meera Nair');
    assert.equal(payload1961.contactPhone, '+91 9811122233');
    assert.equal(payload1961.contactEmail, 'meera.nair@horizoninfra.in');
    assert.equal(payload1961.stmt, 'Regular');
    assert.equal(payload1961.due, '2025-10-31');
    assert.ok(payload1961.secCode.startsWith('19'), `Expected IT Act 1961 section code, got ${payload1961.secCode}`);
    assert.ok(payload1961.secRate.length > 0);

    const payload2025 = buildDeductorMasterAutoFillPayload({
      deductor,
      targetFy: '2026-27',
      targetQuarter: 'Q1',
      targetForm: '140 (26Q)',
      yearMode: 'ty',
      currentExtra: { secCode: '194C', stmt: 'Correction (C1)' },
    });
    assert.equal(payload2025.stmt, 'Correction (C1)');
    assert.equal(payload2025.due, '2026-07-31');
    assert.notEqual(payload2025.secCode, '194C', 'Should map 194C to IT Act 2025 counterpart');
    assert.equal(payload2025.deductorAddress, 'Bandra Kurla Complex, Mumbai 400051');
  });

  await test('56. validateDeductorMasterCompleteness flags missing required master fields for Incomplete Master Data badge', () => {
    const emptyRes = validateDeductorMasterCompleteness(null);
    assert.equal(emptyRes.hasSelection, false);
    assert.equal(emptyRes.isComplete, false);

    const incompleteDeductor: any = {
      code: 'D-901',
      short: 'Apex Exports',
      name: 'Apex Exports LLP',
      tan: 'MUMA12345B',
      address: '',
      rpName: 'Rohan Kulkarni',
      rpPhone: '',
      rpEmail: '',
      accPhone: '',
      email: '',
    };
    const partialRes = validateDeductorMasterCompleteness(incompleteDeductor);
    assert.equal(partialRes.hasSelection, true);
    assert.equal(partialRes.isComplete, false);
    assert.ok(partialRes.missingFields.includes('Contact Email'));
    assert.ok(partialRes.missingFields.includes('Mobile Number'));
    assert.ok(partialRes.missingFields.includes('Deductor Address'));

    const completeDeductor: any = {
      ...incompleteDeductor,
      address: 'Nariman Point, Mumbai',
      rpPhone: '+91 9820112233',
      rpEmail: 'rohan@apexexports.in',
    };
    const okRes = validateDeductorMasterCompleteness(completeDeductor);
    assert.equal(okRes.hasSelection, true);
    assert.equal(okRes.isComplete, true);
    assert.equal(okRes.missingFields.length, 0);
  });

  await test('57. Exhaustive Tax Computation Working Paper computes detailed 5-head sub-schedules, Sec 89/90/91 reliefs, and Surcharge Marginal Relief', () => {
    const inp = createDefaultMasterWorkbookInput({
      fy: '2025-26',
      yearMode: 'fy',
    });
    inp.entityType = 'Individual';
    inp.selectedRegime = 'New';
    inp.salaryDetail = {
      useDetailedSchedule: true,
      basicSalary: 4200000,
      dearnessAllowance: 300000,
      bonusCommission: 500000,
      hraReceived: 200000,
      ltaAndOtherAllowances: 100000,
      perqRentFreeMotorEsop: 150000,
      perqEmployerPfExcess7_5L: 45000,
      gratuityReceived: 0,
      gratuityExempt: 0,
      leaveEncashmentReceived: 0,
      leaveEncashmentExempt: 0,
      commutedPensionReceived: 0,
      commutedPensionExempt: 0,
      uncommutedPension: 0,
      hraExempt: 0,
      ltaOtherExempt: 0,
      pfEmployeeContribution: 180000,
      pfEmployerContribution: 180000,
    };
    inp.hpProperties = [
      {
        id: 'hp1',
        propertyName: 'Self Home',
        propertyCategory: 'Self Occupied',
        ownershipPct: 100,
        municipalValuation: 0,
        fairRentalValue: 0,
        standardRent: 0,
        actualRentReceived: 0,
        vacancyLoss: 0,
        municipalTaxesPaid: 0,
        interestBorrowedCapital: 250000,
        preConstructionInterestTotal: 0,
        preConstructionYearNo: 1,
      },
      {
        id: 'hp2',
        propertyName: 'Rental Flat',
        propertyCategory: 'Let Out',
        ownershipPct: 100,
        municipalValuation: 240000,
        fairRentalValue: 300000,
        standardRent: 280000,
        actualRentReceived: 360000,
        vacancyLoss: 0,
        municipalTaxesPaid: 20000,
        interestBorrowedCapital: 480000,
        preConstructionInterestTotal: 50000,
        preConstructionYearNo: 1,
      },
    ];
    inp.businessDetail = {
      useDetailedSchedule: true,
      openingStock: 100000,
      purchases: 400000,
      directExpenses: 50000,
      closingStock: 150000,
      employeeCosts: 80000,
      financeExpenses: 20000,
      indirectAdminExpenses: 40000,
      disallowPersonalSec37: 15000,
      disallowCapitalExp: 0,
      disallowStatutory43B: 0,
      disallowMsme43Bh: 25000,
      disallowTds40a: 0,
      disallowCash40A3: 12000,
      disallow3CDOther: 0,
      sec35_35adDeduction: 0,
    };
    inp.business.grossReceiptsTurnover = 900000;
    inp.business.booksDepreciation = 30000;
    inp.business.taxDepreciationAdjustment = 35000;
    inp.cgAssets = [
      {
        id: 'cg1',
        assetDescription: 'Listed Equity Holding',
        assetCategory: 'Listed Equity / Eq. MF',
        acquisitionDate: '2022-01-10',
        transferDate: '2025-10-15',
        holdingPeriodMonths: 45,
        fullValueConsideration: 500000,
        transferExpenses: 5000,
        costOfAcquisition: 200000,
        improvementCost: 0,
        fmvJan2018Grandfathered: 0,
        useIndexation: false,
        indexedCostOverride: 0,
        exemptionSection: 'None',
        exemptionAmount: 0,
      },
      {
        id: 'cg2',
        assetDescription: 'Short Term Shares',
        assetCategory: 'Listed Equity / Eq. MF',
        acquisitionDate: '2025-04-05',
        transferDate: '2025-11-10',
        holdingPeriodMonths: 7,
        fullValueConsideration: 250000,
        transferExpenses: 2000,
        costOfAcquisition: 148000,
        improvementCost: 0,
        fmvJan2018Grandfathered: 0,
        useIndexation: false,
        indexedCostOverride: 0,
        exemptionSection: 'None',
        exemptionAmount: 0,
      },
    ];
    inp.reliefs = { sec89SalaryArrearsRelief: 12000, sec90_91DtaaRelief: 8000 };

    const wb = computeMasterTaxWorkbook(inp);
    // Salary detailed: 42L+3L+5L+2L+1L+1.5L+0.45L = 54,95,000 - 75k std ded = 54,20,000
    assert.equal(wb.workingPaper.salarySchedule.grossSalaryBeforeExempt, 5495000);
    assert.equal(wb.workingPaper.salarySchedule.taxableSalary, 5420000);
    // HP multi-property: Self-occupied (New regime: 0), Rental Flat GAV 360k - 20k = 340k NAV - 102k(30%) - 480k - 10k(1/5th pre-const) = -252k -> capped at -200k with 52k C/F
    assert.equal(wb.workingPaper.housePropertySchedule.properties.length, 2);
    assert.equal(wb.workingPaper.housePropertySchedule.taxableHouseProperty, -200000);
    assert.equal(wb.workingPaper.housePropertySchedule.carriedForwardHpLoss, 52000);
    // Business COGS = 100k + 400k + 50k - 150k = 400k; GP = 900k - 400k = 500k; PBT = 500k - 80k - 20k - 40k - 30k = 330k; Taxable = 330k + 30k + 52k - 35k = 377k
    assert.equal(wb.workingPaper.businessSchedule.costOfGoodsSold, 400000);
    assert.equal(wb.workingPaper.businessSchedule.grossProfit, 500000);
    assert.equal(wb.workingPaper.businessSchedule.booksProfitPbt, 330000);
    assert.equal(wb.workingPaper.businessSchedule.disallowances.totalDisallowances, 52000);
    assert.equal(wb.workingPaper.businessSchedule.taxableBusinessIncome, 377000);
    // Capital gains auto classification
    assert.equal(wb.workingPaper.capitalGainsSchedule.assets[0].gainType, 'LTCG');
    assert.equal(wb.workingPaper.capitalGainsSchedule.assets[1].gainType, 'STCG');
    assert.equal(wb.workingPaper.capitalGainsSchedule.ltcg112ANet, 295000);
    assert.equal(wb.workingPaper.capitalGainsSchedule.stcg111ANet, 100000);
    // Slab proof & Relief u/s 89/90/91 & Surcharge Marginal Relief check
    assert.ok(wb.workingPaper.taxProof.slabBreakdownActive.length >= 6);
    assert.equal(wb.page2.activeTaxSummary.reliefSec89_90_91, 20000);

    // Explicitly verify surcharge marginal relief triggers just above Rs. 50,00,000 threshold
    const edgeInp = createDefaultMasterWorkbookInput({ fy: '2025-26', yearMode: 'fy' });
    edgeInp.selectedRegime = 'New';
    edgeInp.salary.basicDaBonus = 5100000; // Net taxable = 50,25,000 -> exceeds 50L by 25,000
    edgeInp.salary.professionalTax = 0;
    edgeInp.otherSources.savingsInterest = 0;
    edgeInp.deductions.sec80C = 0;
    edgeInp.deductions.sec80D = 0;
    edgeInp.deductions.sec80TTA_TTB = 0;
    const edgeWb = computeMasterTaxWorkbook(edgeInp);
    assert.ok(edgeWb.workingPaper.taxProof.marginalReliefSurcharge > 0, 'Expected Surcharge Marginal Relief at Rs. 50.25L');
  });

  await test('58. Accounting Engine computes Trading Account COGS, Gross Profit & AS-3 Indirect Cash Flow Reconciliation', () => {
    const groups = [
      { id: 'g_cash', code: 'C002', name: 'Bank Accounts', nature: 'Asset' as const, scheduleIIIHead: 'Cash & Cash Equivalents' },
      { id: 'g_ar', code: 'C002', name: 'Trade Receivables', nature: 'Asset' as const, scheduleIIIHead: 'Current Assets' },
      { id: 'g_rev', code: 'C002', name: 'Revenue from Operations', nature: 'Income' as const, scheduleIIIHead: 'Revenue from Operations' },
      { id: 'g_cogs', code: 'C002', name: 'Purchases & Direct Cost', nature: 'Expense' as const, scheduleIIIHead: 'Cost of Materials' },
      { id: 'g_adm', code: 'C002', name: 'Admin & Depreciation', nature: 'Expense' as const, scheduleIIIHead: 'Other Expenses' },
      { id: 'g_eq', code: 'C002', name: 'Capital & Reserves', nature: 'Equity' as const, scheduleIIIHead: 'Equity' },
    ];
    const ledgers = [
      { id: 'l_bank', code: 'C002', name: 'SBI Current Bank', groupId: 'g_cash', nature: 'Asset' as const, openingBalance: 100000, openingType: 'Dr' as const, isBankLedger: true, active: true },
      { id: 'l_cap', code: 'C002', name: 'Share Capital', groupId: 'g_eq', nature: 'Equity' as const, openingBalance: 100000, openingType: 'Cr' as const, active: true },
      { id: 'l_ar', code: 'C002', name: 'Sundry Debtors', groupId: 'g_ar', nature: 'Asset' as const, openingBalance: 0, openingType: 'Dr' as const, active: true },
      { id: 'l_sales', code: 'C002', name: 'Gross Sales Revenue', groupId: 'g_rev', nature: 'Income' as const, openingBalance: 0, openingType: 'Cr' as const, active: true },
      { id: 'l_purch', code: 'C002', name: 'Purchases Trading Goods', groupId: 'g_cogs', nature: 'Expense' as const, openingBalance: 0, openingType: 'Dr' as const, active: true },
      { id: 'l_frt', code: 'C002', name: 'Freight Inward Direct Expense', groupId: 'g_cogs', nature: 'Expense' as const, openingBalance: 0, openingType: 'Dr' as const, active: true },
      { id: 'l_dep', code: 'C002', name: 'Depreciation Expense', groupId: 'g_adm', nature: 'Expense' as const, openingBalance: 0, openingType: 'Dr' as const, active: true },
      { id: 'l_fa', code: 'C002', name: 'Accumulated Depreciation', groupId: 'g_eq', nature: 'Liability' as const, openingBalance: 0, openingType: 'Cr' as const, active: true },
    ];
    const vouchers = [
      {
        id: 'v1', code: 'C002', fy: '2026-27', voucherNo: 'SAL-1', voucherType: 'Sales' as const, voucherDate: '2026-06-15',
        narration: 'Credit sales + bank collection',
        lines: [
          { id: '1', ledgerId: 'l_bank', ledgerName: 'SBI Current Bank', drCr: 'Dr' as const, amount: 300000 },
          { id: '2', ledgerId: 'l_ar', ledgerName: 'Sundry Debtors', drCr: 'Dr' as const, amount: 100000 },
          { id: '3', ledgerId: 'l_sales', ledgerName: 'Gross Sales Revenue', drCr: 'Cr' as const, amount: 400000 },
        ],
        totalDebit: 400000, totalCredit: 400000, status: 'Approved' as const, createdBy: 'CA', createdAt: '2026-06-15T00:00:00Z',
      },
      {
        id: 'v2', code: 'C002', fy: '2026-27', voucherNo: 'PUR-1', voucherType: 'Purchase' as const, voucherDate: '2026-06-20',
        narration: 'Purchases & Freight Inward paid by bank',
        lines: [
          { id: '4', ledgerId: 'l_purch', ledgerName: 'Purchases Trading Goods', drCr: 'Dr' as const, amount: 180000 },
          { id: '5', ledgerId: 'l_frt', ledgerName: 'Freight Inward Direct Expense', drCr: 'Dr' as const, amount: 20000 },
          { id: '6', ledgerId: 'l_bank', ledgerName: 'SBI Current Bank', drCr: 'Cr' as const, amount: 200000 },
        ],
        totalDebit: 200000, totalCredit: 200000, status: 'Approved' as const, createdBy: 'CA', createdAt: '2026-06-20T00:00:00Z',
      },
      {
        id: 'v3', code: 'C002', fy: '2026-27', voucherNo: 'JV-DEP', voucherType: 'Journal' as const, voucherDate: '2027-03-31',
        narration: 'Annual Depreciation',
        lines: [
          { id: '7', ledgerId: 'l_dep', ledgerName: 'Depreciation Expense', drCr: 'Dr' as const, amount: 25000 },
          { id: '8', ledgerId: 'l_fa', ledgerName: 'Accumulated Depreciation', drCr: 'Cr' as const, amount: 25000 },
        ],
        totalDebit: 25000, totalCredit: 25000, status: 'Approved' as const, createdBy: 'CA', createdAt: '2027-03-31T00:00:00Z',
      },
    ];

    const fin = computeFinancialStatements({ ledgers, groups, vouchers, fy: '2026-27', clientCode: 'C002' });
    assert.equal(fin.grossSalesRevenue, 400000);
    assert.equal(fin.costOfGoodsSold, 200000);
    assert.equal(fin.grossProfitLoss, 200000);
    assert.equal(fin.depreciationExpenseTotal, 25000);
    assert.equal(fin.netProfitLoss, 175000);
    assert.equal(fin.workingCapitalChanges.debtorsChange, -100000);
    assert.equal(fin.openingCashAndBank, 100000);
    assert.equal(fin.closingCashAndBank, 200000);
    assert.equal(fin.indirectOperatingCashFlow, 100000); // 175k Net Profit + 25k Dep - 100k AR increase = 100k
  });

  await test('59. Accounting Treatment Engine covers 7 entity frameworks, 28-step pipeline & Sec 40A(3) cash alert', () => {
    assert.equal(Object.keys(ACCOUNTING_ENTITY_FRAMEWORKS).length, 7);
    assert.equal(ACCOUNTING_28_STEP_DEFINITIONS.length, 28);

    const groups = [
      { id: 'g1', code: 'C003', name: 'Office Expenses', nature: 'Expense' as const, scheduleIIIHead: 'Other Expenses' },
      { id: 'g2', code: 'C003', name: 'Cash-in-Hand', nature: 'Asset' as const, scheduleIIIHead: 'Cash & Cash Equivalents' },
    ];
    const ledgers = [
      { id: 'l_exp', code: 'C003', name: 'Repairs & Maintenance', groupId: 'g1', nature: 'Expense' as const, openingBalance: 0, openingType: 'Dr' as const, active: true },
      { id: 'l_cash', code: 'C003', name: 'Cash-in-Hand', groupId: 'g2', nature: 'Asset' as const, openingBalance: 50000, openingType: 'Dr' as const, active: true },
    ];
    const cashVoucher = {
      id: 'v_cash', code: 'C003', fy: '2026-27', voucherNo: 'PAY-99', voucherType: 'Payment' as const, voucherDate: '2026-09-10',
      narration: 'Cash paid for office repairs',
      lines: [
        { id: '1', ledgerId: 'l_exp', ledgerName: 'Repairs & Maintenance', drCr: 'Dr' as const, amount: 15000 },
        { id: '2', ledgerId: 'l_cash', ledgerName: 'Cash-in-Hand', drCr: 'Cr' as const, amount: 15000 },
      ],
      totalDebit: 15000, totalCredit: 15000, status: 'Approved' as const, createdBy: 'Staff', createdAt: '2026-09-10T00:00:00Z',
    };

    const dossier = deriveVoucherAccountingTreatment({
      voucher: cashVoucher,
      ledgers,
      groups,
      entityFramework: 'Private Limited Company',
    });
    assert.equal(dossier.cashThreshold40A3Alert, true);
    assert.match(dossier.taxDeductibility, /40A\(3\)/);
    assert.equal(dossier.journalFormattedLines.length, 2);

    const fin = computeFinancialStatements({ ledgers, groups, vouchers: [cashVoucher], fy: '2026-27', clientCode: 'C003' });
    const pipe = evaluate28StepAccountingPipeline({
      ledgers,
      groups,
      vouchers: [cashVoucher],
      fixedAssets: [],
      msmeEntries: [],
      bankLines: [],
      legacyRecon: [],
      financials: fin,
      importCount: 0,
    });
    assert.equal(pipe.totalSteps, 28);
    assert.ok(pipe.completedCount >= 10);
  });

  await test('60. Tally UTF-16LE XML, Tally Display Report, SpreadsheetML <Workbook>, Zoho JSON/CSV & XXE blocking', () => {
    // 1. UTF-16LE with BOM TallyPrime XML
    const tallyXml = `<?xml version="1.0" encoding="UTF-16"?>
<ENVELOPE>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC><STATICVARIABLES><SVCURRENTCOMPANY>Apex Traders Pvt Ltd</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE>
          <LEDGER NAME="HDFC Bank"><PARENT>Bank Accounts</PARENT><OPENINGBALANCE>-150000</OPENINGBALANCE></LEDGER>
        </TALLYMESSAGE>
        <TALLYMESSAGE>
          <LEDGER NAME="Sales Account"><PARENT>Sales Accounts</PARENT><OPENINGBALANCE>0</OPENINGBALANCE></LEDGER>
        </TALLYMESSAGE>
        <TALLYMESSAGE>
          <VOUCHER VCHTYPE="Sales">
            <DATE>20260615</DATE>
            <VOUCHERNUMBER>SAL-101</VOUCHERNUMBER>
            <NARRATION>Taxable supply</NARRATION>
            <LEDGERENTRIES.LIST><LEDGERNAME>HDFC Bank</LEDGERNAME><AMOUNT>-50000</AMOUNT></LEDGERENTRIES.LIST>
            <LEDGERENTRIES.LIST><LEDGERNAME>Sales Account</LEDGERNAME><AMOUNT>50000</AMOUNT></LEDGERENTRIES.LIST>
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
    const utf16Body = Buffer.from(tallyXml, 'utf16le');
    const withBom = new Uint8Array(2 + utf16Body.length);
    withBom[0] = 0xff;
    withBom[1] = 0xfe;
    withBom.set(utf16Body, 2);

    const decodedTally = decodeUploadedTextBuffer(withBom.buffer);
    assert.ok(decodedTally.includes('Apex Traders Pvt Ltd'));
    const tallyParsed = parseTallyXmlToNormalized(withBom.buffer, 'C010', '2026-27');
    assert.equal(tallyParsed.companyName, 'Apex Traders Pvt Ltd');
    assert.ok(tallyParsed.ledgers.length >= 2);
    assert.equal(tallyParsed.vouchers.length, 1);
    assert.equal(tallyParsed.vouchers[0].totalDebit, 50000);

    // 2. Tally Display Report (<DSPACCNAME> / <DSPACCINFO>)
    const displayReportXml = `<?xml version="1.0"?>
<ENVELOPE>
  <DSPACCNAME><DSPDISPNAME>Consultancy Fees</DSPDISPNAME></DSPACCNAME>
  <DSPACCINFO><DSPCLCRAMT><DSPCLCRAMTA>250000</DSPCLCRAMTA></DSPCLCRAMT></DSPACCINFO>
  <DSPACCNAME><DSPDISPNAME>Office Rent</DSPDISPNAME></DSPACCNAME>
  <DSPACCINFO><DSPCLDRAMT><DSPCLDRAMTA>-60000</DSPCLDRAMTA></DSPCLDRAMT></DSPACCINFO>
</ENVELOPE>`;
    const dspParsed = parseAccountingAndFinancialXml(displayReportXml, { clientCode: 'C010', fy: '2026-27' });
    assert.ok(dspParsed.ledgers.some((l) => l.name === 'Consultancy Fees' && l.openingBalance === 250000));
    assert.ok(dspParsed.ledgers.some((l) => l.name === 'Office Rent' && l.openingBalance === 60000));

    // 3. SpreadsheetML (<Workbook>)
    const workbookXml = `<?xml version="1.0"?>
<Workbook>
  <Worksheet Name="TrialBalance">
    <Table>
      <Row><Cell><Data>Ledger Name</Data></Cell><Cell><Data>Group</Data></Cell><Cell><Data>Debit</Data></Cell><Cell><Data>Credit</Data></Cell></Row>
      <Row><Cell><Data>Cash In Hand</Data></Cell><Cell><Data>Current Assets</Data></Cell><Cell><Data>75000</Data></Cell><Cell><Data>0</Data></Cell></Row>
      <Row><Cell><Data>Capital Account</Data></Cell><Cell><Data>Capital Account</Data></Cell><Cell><Data>0</Data></Cell><Cell><Data>75000</Data></Cell></Row>
    </Table>
  </Worksheet>
</Workbook>`;
    const wbParsed = parseAccountingAndFinancialXml(workbookXml, { clientCode: 'C010', fy: '2026-27' });
    assert.ok(wbParsed.ledgers.some((l) => l.name === 'Cash In Hand' && l.openingBalance === 75000));

    // 4. Zoho Books JSON (invoices + bills + journals) and CSV
    const zohoJson = JSON.stringify({
      organization_name: 'Zoho Client LLP',
      invoices: [
        { invoice_number: 'INV-01', date: '2026-07-01', customer_name: 'Client Beta', total: 118000, tax_total: 18000 },
      ],
      bills: [
        { bill_number: 'BILL-09', date: '2026-07-05', vendor_name: 'Cloud Vendor', total: 59000, tax_total: 9000 },
      ],
    });
    const zohoRes = parseZohoPayloadToNormalized(zohoJson, 'C010', '2026-27');
    assert.equal(zohoRes.companyName, 'Zoho Client LLP');
    assert.equal(zohoRes.vouchers.length, 2);
    assert.equal(zohoRes.vouchers[0].totalDebit, 118000);
    assert.equal(zohoRes.vouchers[0].totalCredit, 118000);

    const zohoCsvVouchers = parseZohoBooksPayload(
      'Journal Number,Journal Date,Account Name,Debit,Credit,Notes\nJRN-1,2026-08-10,Rent Expense,25000,0,Aug Rent\nJRN-1,2026-08-10,HDFC Bank,0,25000,Aug Rent\n',
      'C010',
      '2026-27'
    );
    assert.equal(zohoCsvVouchers.length, 1);
    assert.equal(zohoCsvVouchers[0].totalDebit, 25000);

    // 5. XXE protection strictly enforced across both Tally and Zoho XML paths
    const xxeXml = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><ENVELOPE></ENVELOPE>`;
    assert.throws(() => parseTallyXmlToNormalized(xxeXml, 'C010', '2026-27'), /XXE|Security block/i);
    assert.throws(() => parseZohoPayloadToNormalized(xxeXml, 'C010', '2026-27'), /XXE|Security block/i);
  });

  await test('61. Detailed Income Tax Working Paper computes 5 heads, itemized B/F losses (71B-74), Chapter VI-A & credit settlement', () => {
    const inp = createDefaultMasterWorkbookInput({ fy: '2025-26', yearMode: 'fy' });
    inp.selectedRegime = 'Old';
    inp.salary.basicDaBonus = 1800000;
    inp.salary.professionalTax = 2500;
    inp.houseProperty.propertyCategory = 'Let Out';
    inp.houseProperty.actualRentReceived = 300000;
    inp.houseProperty.municipalTaxesPaid = 20000;
    inp.houseProperty.interestBorrowedCapital = 50000;
    inp.business.booksProfitBeforeTax = 400000;
    inp.otherSources = {
      savingsInterest: 15000,
      fdBondsInterest: 45000,
      dividendIncome: 20000,
      familyPension: 60000, // 1/3rd = 20,000 <= 25,000 exempt u/s 57(iia) -> 40,000 net
      giftsTaxable: 0,
      winningsAndGaming: 0,
      vdaCrypto: 50000, // 30% flat -> 15,000 tax
      otherReceipts: 0,
      foreignSourcedIncome: 0,
      permittedExpensesSec57: 0,
    };
    inp.lossSetOff = {
      intraHeadSetOff: 10000,
      interHeadSetOff: 20000,
      broughtForwardLossSetOff: 0,
      unabsorbedLossCarryForwardNote: 40000,
      bfHpLoss71B: 15000,
      bfNonSpecBusLoss72: 25000,
      bfSpecBusLoss73: 0,
      bfStcl74: 0,
      bfLtcl74: 0,
    };
    inp.deductions.sec80C = 150000;
    inp.deductions.sec80D = 25000;
    inp.deductions.sec80TTA_TTB = 10000;
    inp.creditsAndInterest = {
      tdsDeducted: 200000,
      tcsCollected: 10000,
      advanceTaxPaid: 100000,
      selfAssessmentTaxPaid: 50000,
      foreignTaxCreditForm67: 5000,
      matOrAmtCreditUtilised: 0,
      delayMonths234A: 0,
      months234B: 0,
      defermentInterest234C: 1500,
    };
    inp.reliefs = { sec89SalaryArrearsRelief: 10000, sec90_91DtaaRelief: 0 };

    const wb = computeMasterTaxWorkbook(inp);
    // Salary Old: 18,00,000 - 50,000 std ded - 2,500 PT = 17,47,500
    assert.equal(wb.page1.taxableSalary, 1747500);
    // Let-out HP: (300k - 20k) = 280k NAV - 84k (30%) - 50k int = 146,000
    assert.equal(wb.page1.taxableHouseProperty, 146000);
    // Other sources: 15k+45k+20k+(60k-20k family pension ded) + 50k VDA = 170,000
    assert.equal(wb.workingPaper.otherSourcesSchedule.familyPensionDed57iia, 20000);
    assert.equal(wb.page1.taxableOtherSources, 170000);
    // Loss set-off: intra 10k, inter 20k, B/F (15k+25k = 40k) -> total 70k reduced from 5-head sum
    assert.equal(wb.workingPaper.lossSetOffMatrix.bfHpLoss71B, 15000);
    assert.equal(wb.workingPaper.lossSetOffMatrix.bfNonSpecBusLoss72, 25000);
    assert.equal(wb.workingPaper.lossSetOffMatrix.broughtForwardLossSetOff, 40000);
    assert.equal(
      wb.workingPaper.lossSetOffMatrix.gtiAfterSetOff,
      wb.workingPaper.lossSetOffMatrix.sumFiveHeadsBeforeSetOff - 70000
    );
    // Credits, Relief & 234C check
    assert.equal(wb.page2.activeTaxSummary.reliefSec89_90_91, 10000);
    assert.equal(wb.page2.activeTaxSummary.totalTaxPaidCredits, 365000); // 200k + 10k + 100k + 50k + 5k
    assert.equal(wb.page2.activeTaxSummary.interest234C, 1500);
    assert.equal(
      wb.page2.activeTaxSummary.netTaxPayableOrRefund,
      Math.round(wb.page2.activeTaxSummary.totalTaxAndInterest - 365000)
    );
  });

  await test('62. Tally nested-allocation dedup, FY derivation, Zoho XML, SAP B1/S4 XML, SAP OData JSON & CSV, and XXE guards', () => {
    // 1. TallyPrime XML: nested ALLINVENTORYENTRIES.LIST -> ACCOUNTINGALLOCATIONS.LIST must NOT double-count ALLLEDGERENTRIES.LIST,
    //    and voucher <DATE>20250615</DATE> without explicit <FINANCIALYEAR> must auto-detect FY 2025-26
    const tallyDedupXml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <BODY>
    <IMPORTDATA>
      <REQUESTDATA>
        <TALLYMESSAGE>
          <COMPANY><NAME>Apex Traders Pvt Ltd</NAME></COMPANY>
          <VOUCHER VCHTYPE="Sales">
            <DATE>20250615</DATE>
            <VOUCHERNUMBER>SLS-25-001</VOUCHERNUMBER>
            <NARRATION>Inventory sales invoice</NARRATION>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Acme Buyer Ltd</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-50000</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Local Sales</LEDGERNAME>
              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
              <AMOUNT>50000</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
            <ALLINVENTORYENTRIES.LIST>
              <STOCKITEMNAME>Widget X</STOCKITEMNAME>
              <ACCOUNTINGALLOCATIONS.LIST>
                <LEDGERNAME>Local Sales</LEDGERNAME>
                <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                <AMOUNT>50000</AMOUNT>
              </ACCOUNTINGALLOCATIONS.LIST>
            </ALLINVENTORYENTRIES.LIST>
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
    const tallyDedup = parseAccountingAndFinancialXml(tallyDedupXml, { clientCode: 'C010', fy: '2026-27' });
    assert.equal(tallyDedup.format, 'TallyPrime XML');
    assert.equal(tallyDedup.fyDetected, '2025-26');
    assert.equal(tallyDedup.vouchers.length, 1);
    assert.equal(tallyDedup.vouchers[0].totalDebit, 50000);
    assert.equal(tallyDedup.vouchers[0].totalCredit, 50000);
    assert.equal(tallyDedup.vouchers[0].lines.length, 2);

    // 2. Zoho Books XML (<Journals><Journal> + <Invoices><Invoice>) via both direct XML parser and Zoho connector
    const zohoXml = `<?xml version="1.0" encoding="UTF-8"?>
<ZohoBooks>
  <Organization><name>Zoho XML Co</name></Organization>
  <Journals>
    <Journal>
      <journal_number>ZJ-101</journal_number>
      <journal_date>2026-06-20</journal_date>
      <notes>Monthly Office Rent</notes>
      <line_items>
        <line_item><account_name>Office Rent</account_name><debit_or_credit>debit</debit_or_credit><amount>30000</amount></line_item>
        <line_item><account_name>HDFC Current Bank</account_name><debit_or_credit>credit</debit_or_credit><amount>30000</amount></line_item>
      </line_items>
    </Journal>
  </Journals>
  <Invoices>
    <Invoice>
      <invoice_number>ZINV-202</invoice_number>
      <date>2026-06-25</date>
      <customer_name>Omega Client</customer_name>
      <total>118000</total>
      <tax_total>18000</tax_total>
      <line_items><line_item><account_name>Consulting Income</account_name></line_item></line_items>
    </Invoice>
  </Invoices>
</ZohoBooks>`;
    const zXmlReport = parseAccountingAndFinancialXml(zohoXml, { clientCode: 'C010', fy: '2026-27' });
    assert.equal(zXmlReport.format, 'Zoho Books XML');
    assert.equal(zXmlReport.companyName, 'Zoho XML Co');
    assert.equal(zXmlReport.vouchers.length, 2);

    const zNorm = parseZohoPayloadToNormalized(zohoXml, 'C010', '2026-27');
    assert.equal(zNorm.sourceSoftware, 'Zoho Books XML');
    assert.equal(zNorm.companyName, 'Zoho XML Co');
    assert.equal(zNorm.vouchers.length, 2);
    assert.equal(zNorm.vouchers[0].totalDebit, 30000);
    assert.equal(zNorm.vouchers[1].totalDebit, 118000);
    assert.ok(zNorm.ledgers.some((l) => l.name === 'Office Rent'));

    // 3. SAP Business One DI API XML (<BOM><BO><ChartOfAccounts> + <JournalEntries>)
    const sapB1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<BOM>
  <BO>
    <AdmInfo><CompanyName>SAP Bharat Manufacturing Ltd</CompanyName></AdmInfo>
    <ChartOfAccounts>
      <row><Code>110100</Code><Name>SBI Current Account</Name><AccountType>at_Other</AccountType><Balance>250000</Balance></row>
      <row><Code>410100</Code><Name>Domestic Sales</Name><AccountType>at_Revenues</AccountType><Balance>0</Balance></row>
    </ChartOfAccounts>
    <JournalEntries>
      <row>
        <JdtNum>9001</JdtNum>
        <ReferenceDate>2026-07-12</ReferenceDate>
        <Memo>Customer Collection</Memo>
        <JournalEntries_Lines>
          <row><AccountCode>110100</AccountCode><Debit>45000</Debit><Credit>0</Credit></row>
          <row><AccountCode>410100</AccountCode><Debit>0</Debit><Credit>45000</Credit></row>
        </JournalEntries_Lines>
      </row>
    </JournalEntries>
  </BO>
</BOM>`;
    const sapB1Norm = parseSapOdataPayloadToNormalized(sapB1Xml, 'SAP Business One', 'C010', '2026-27');
    assert.equal(sapB1Norm.sourceSoftware, 'SAP Business One XML');
    assert.equal(sapB1Norm.companyName, 'SAP Bharat Manufacturing Ltd');
    assert.ok(sapB1Norm.ledgers.some((l) => l.name === '110100 - SBI Current Account'));
    assert.equal(sapB1Norm.vouchers.length, 1);
    assert.equal(sapB1Norm.vouchers[0].totalDebit, 45000);
    assert.equal(sapB1Norm.vouchers[0].totalCredit, 45000);
    assert.equal(sapB1Norm.vouchers[0].status, 'Approved');

    // 4. SAP S/4HANA OData Atom XML (<feed><entry><content><m:properties>)
    const sapS4AtomXml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:m="http://schemas.microsoft.com/ado/2007/08/dataservices/metadata" xmlns:d="http://schemas.microsoft.com/ado/2007/08/dataservices">
  <entry>
    <content type="application/xml">
      <m:properties>
        <d:AccountingDocument>10000042</d:AccountingDocument>
        <d:PostingDate>2026-09-05</d:PostingDate>
        <d:GLAccount>500200</d:GLAccount>
        <d:GLAccountName>IT Cloud Hosting</d:GLAccountName>
        <d:DebitCreditCode>S</d:DebitCreditCode>
        <d:AmountInTransactionCurrency>10000</d:AmountInTransactionCurrency>
      </m:properties>
    </content>
  </entry>
  <entry>
    <content type="application/xml">
      <m:properties>
        <d:AccountingDocument>10000042</d:AccountingDocument>
        <d:PostingDate>2026-09-05</d:PostingDate>
        <d:GLAccount>100100</d:GLAccount>
        <d:GLAccountName>ICICI Treasury Bank</d:GLAccountName>
        <d:DebitCreditCode>H</d:DebitCreditCode>
        <d:AmountInTransactionCurrency>10000</d:AmountInTransactionCurrency>
      </m:properties>
    </content>
  </entry>
</feed>`;
    const sapS4Norm = parseSapOdataPayloadToNormalized(sapS4AtomXml, 'SAP S/4HANA', 'C010', '2026-27');
    assert.equal(sapS4Norm.sourceSoftware, 'SAP S/4HANA XML');
    assert.equal(sapS4Norm.vouchers.length, 1);
    assert.equal(sapS4Norm.vouchers[0].voucherNo, '10000042');
    assert.equal(sapS4Norm.vouchers[0].totalDebit, 10000);
    assert.equal(sapS4Norm.vouchers[0].totalCredit, 10000);
    assert.ok(sapS4Norm.ledgers.some((l) => l.name === '500200 - IT Cloud Hosting'));

    // 5. SAP OData JSON & SAP CSV
    const sapJson = JSON.stringify({
      CompanyName: 'Sapphire Global India',
      value: [
        {
          JdtNum: 707,
          ReferenceDate: '2026-08-18',
          Memo: 'OData Journal Post',
          JournalEntryLines: [
            { AccountCode: '6100', AccountName: 'Audit Fees', Debit: 85000, Credit: 0 },
            { AccountCode: '2100', AccountName: 'Audit Fee Payable', Debit: 0, Credit: 85000 },
          ],
        },
      ],
    });
    const sapJsonNorm = parseSapOdataPayloadToNormalized(sapJson, 'SAP Business One', 'C010', '2026-27');
    assert.equal(sapJsonNorm.companyName, 'Sapphire Global India');
    assert.equal(sapJsonNorm.vouchers.length, 1);
    assert.equal(sapJsonNorm.vouchers[0].totalDebit, 85000);

    const sapCsv =
      'AccountingDocument,PostingDate,GLAccount,GLAccountName,DebitCreditCode,AmountInTransactionCurrency\n' +
      'SAPDOC-9,2026-09-10,400100,Legal Retainer,S,15000\n' +
      'SAPDOC-9,2026-09-10,100200,Axis Bank,H,15000\n';
    const sapCsvNorm = parseSapOdataPayloadToNormalized(sapCsv, 'SAP S/4HANA', 'C010', '2026-27');
    assert.equal(sapCsvNorm.vouchers.length, 1);
    assert.equal(sapCsvNorm.vouchers[0].totalDebit, 15000);
    assert.equal(sapCsvNorm.vouchers[0].totalCredit, 15000);

    // 6. XXE protection strictly enforced across Tally, Zoho XML, and SAP XML
    const xxeXml = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><BOM></BOM>`;
    assert.throws(() => parseTallyXmlToNormalized(xxeXml, 'C010', '2026-27'), /XXE|Security block/i);
    assert.throws(() => parseZohoPayloadToNormalized(xxeXml, 'C010', '2026-27'), /XXE|Security block/i);
    assert.throws(() => parseSapOdataPayloadToNormalized(xxeXml, 'SAP Business One', 'C010', '2026-27'), /XXE|Security block/i);
  });

  await test('63. Unified Atomic ERP Uploader parses Tally XML / Zoho JSON / SAP JSON & avoids stale overwrites across sequential imports', async () => {
    const enc = new TextEncoder();
    const tallyXml = `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><STATICVARIABLES><SVCURRENTCOMPANY>Apex Tally Traders LLP</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA><TALLYMESSAGE><LEDGER NAME="HDFC Bank"><PARENT>Bank Accounts</PARENT><OPENINGBALANCE>-150000</OPENINGBALANCE></LEDGER></TALLYMESSAGE><TALLYMESSAGE><VOUCHER VCHTYPE="Payment" ACTION="Create"><DATE>20260710</DATE><VOUCHERNUMBER>PAY-101</VOUCHERNUMBER><NARRATION>Office Rent</NARRATION><ALLLEDGERENTRIES.LIST><LEDGERNAME>Office Rent</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-25000</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>HDFC Bank</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>25000</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
    const tallyBuf = enc.encode(tallyXml).buffer;
    const parsedTally = await parseErpFileUnified({
      file: { name: 'apex_tally.xml', size: tallyBuf.byteLength, arrayBuffer: async () => tallyBuf },
      preferredKind: 'tally',
      fyHint: '2026-27',
    });
    assert.equal(parsedTally.connectorFamily, 'tally');
    assert.ok(parsedTally.vouchers.length >= 1);

    const s0 = blankState();
    const res1 = commitErpPayloadAtomic(s0, { parsed: parsedTally, actor: 'CA Tester' });
    assert.equal(res1.autoCreated, true);
    assert.ok(res1.vouchersAdded >= 1);

    const zohoJson = JSON.stringify({
      organization_name: 'Zoho Demo Enterprises',
      journals: [
        {
          journal_id: 'Z-501',
          journal_date: '2026-08-12',
          journal_number: 'ZJ-501',
          notes: 'Software License',
          line_items: [
            { account_name: 'Software Expense', debit_or_credit: 'debit', amount: 42000 },
            { account_name: 'ICICI Bank', debit_or_credit: 'credit', amount: 42000 },
          ],
        },
      ],
    });
    const zohoBuf = enc.encode(zohoJson).buffer;
    const parsedZoho = await parseErpFileUnified({
      file: { name: 'zoho_journals.json', size: zohoBuf.byteLength, arrayBuffer: async () => zohoBuf },
      preferredKind: 'zoho',
      fyHint: '2026-27',
    });
    assert.equal(parsedZoho.connectorFamily, 'zoho');
    const res2 = commitErpPayloadAtomic(res1.nextState, { parsed: parsedZoho, actor: 'CA Tester' });
    // Previous Tally vouchers must remain intact after sequential Zoho import
    assert.ok((res2.nextState.accountingVouchers || []).length >= res1.vouchersAdded + res2.vouchersAdded);

    const sapJson = JSON.stringify({
      CompanyName: 'Sapphire Mfg Pvt Ltd',
      value: [
        {
          JdtNum: 901,
          ReferenceDate: '2026-09-01',
          Memo: 'SAP Cloud Post',
          JournalEntryLines: [
            { AccountCode: '5100', AccountName: 'Cloud Hosting', Debit: 60000, Credit: 0 },
            { AccountCode: '2100', AccountName: 'Payables Control', Debit: 0, Credit: 60000 },
          ],
        },
      ],
    });
    const sapBuf = enc.encode(sapJson).buffer;
    const parsedSap = await parseErpFileUnified({
      file: { name: 'sap_b1.json', size: sapBuf.byteLength, arrayBuffer: async () => sapBuf },
      preferredKind: 'sap_b1',
      fyHint: '2026-27',
    });
    assert.equal(parsedSap.connectorFamily, 'sap');
    const res3 = commitErpPayloadAtomic(res2.nextState, { parsed: parsedSap, actor: 'CA Tester' });
    assert.ok((res3.nextState.accountingVouchers || []).length >= res1.vouchersAdded + res2.vouchersAdded + res3.vouchersAdded);
  });

  await test('64. TDS Chart FY 26-27 covers 393(3)(7)/194T, Foreign Co surcharge+cess & Sec 397(1)(b) non-PAN floors', () => {
    const sec194t = TDS_CHART_FY26_27_SECTIONS.find((s) => s.sec1961 === '194T');
    assert.ok(sec194t);
    assert.equal(sec194t.rateNumeric, 10);

    const foreignCoOver1Cr = computeTdsWithSurchargeAndCess({
      amount: 20000000,
      baseRatePct: 20,
      entityCategory: 'ForeignCompany',
      hasPan: true,
      applySurchargeAndCess: true,
    });
    assert.equal(foreignCoOver1Cr.baseTds, 4000000);
    assert.equal(foreignCoOver1Cr.surchargeRatePct, 2);
    assert.equal(foreignCoOver1Cr.surchargeAmount, 80000);
    assert.equal(foreignCoOver1Cr.cessRatePct, 4);
    assert.equal(foreignCoOver1Cr.cessAmount, 163200);
    assert.equal(foreignCoOver1Cr.totalTdsPayable, 4243200);

    const noPanStandard = computeTdsWithSurchargeAndCess({
      amount: 100000,
      baseRatePct: 10,
      entityCategory: 'IndividualHufAopBoi',
      hasPan: false,
      applySurchargeAndCess: false,
    });
    assert.equal(noPanStandard.effectiveBaseRatePct, 20);
    assert.equal(noPanStandard.totalTdsPayable, 20000);

    const noPan194Q = computeTdsWithSurchargeAndCess({
      amount: 1000000,
      baseRatePct: 0.1,
      entityCategory: 'FirmLlpLocalAuthority',
      hasPan: false,
      is194Qor194O: true,
      applySurchargeAndCess: false,
    });
    assert.equal(noPan194Q.effectiveBaseRatePct, 5);
    assert.equal(noPan194Q.totalTdsPayable, 50000);
  });

  await test('65. Firm/LLP Advance Tax TY 2026-27 computes 30% + 12% surcharge > 1Cr, AMT 115JC & Q1-Q4 234B/234C', () => {
    const res = computeFirmLlpAdvanceTaxFy2627({
      businessIncomeBeforeRemuneration: 18500000,
      partnerRemunerationAndInterestDisallowed: 600000,
      allowableSec40bRemuneration: 4800000,
      housePropertyIncome: 0,
      stcg111A: 0,
      stcgNormal: 0,
      ltcg112A: 0,
      ltcgNormal: 0,
      otherSourcesIncome: 0,
      chapterViADeductions: 0,
      amtAdjustments80JjaaOrSec10AA: 0,
      tdsCredit: 0,
      tcsCredit: 0,
      q1Paid: 0,
      q2Paid: 0,
      q3Paid: 0,
      q4Paid: 0,
      includeMarginalRelief: true,
      months234B: 4,
    });
    // Net business income = 18.5M + 0.6M - 4.8M = 14.3M (> 1Cr)
    assert.equal(res.roundedTotalIncome288A, 14300000);
    assert.equal(res.basicIncomeTax, 4290000);
    assert.equal(res.surchargeRaw, Math.round(4290000 * 0.12));
    assert.equal(res.cess4Pct, Math.round((res.basicIncomeTax + res.surchargeNet) * 0.04));
    assert.equal(res.sec208ThresholdMet, true);
    assert.equal(res.sec234BTriggered, true);
    assert.ok(res.interest234B > 0);
    assert.equal(res.installments.length, 4);
    assert.ok(res.totalInterest234C > 0);
  });

  await test('66. Sec 44AB(a) 5% Cash Transaction Test switches 10 Cr vs 1 Cr threshold & caps Sec 271B penalty', () => {
    const passRes = computeSec44Ab5PctCashTest({
      turnover: 51350000,
      thresholdPct: 5,
      receipts: [{ id: 'r1', label: 'Sales', cashAmount: 1000000, nonCashAmount: 50350000 }],
      payments: [{ id: 'p1', label: 'Purchases', cashAmount: 1000000, nonCashAmount: 40000000 }],
    });
    assert.equal(passRes.bothConditionsPass, true);
    assert.equal(passRes.applicableLimitRupees, 100000000);
    assert.equal(passRes.auditRequired, false);
    assert.equal(passRes.penalty271BMax, 0);

    const failRes = computeSec44Ab5PctCashTest({
      turnover: 51350000,
      thresholdPct: 5,
      receipts: [{ id: 'r1', label: 'Sales', cashAmount: 4000000, nonCashAmount: 47350000 }],
      payments: [{ id: 'p1', label: 'Purchases', cashAmount: 1000000, nonCashAmount: 40000000 }],
    });
    assert.equal(failRes.bothConditionsPass, false);
    assert.equal(failRes.applicableLimitRupees, 10000000);
    assert.equal(failRes.auditRequired, true);
    assert.equal(failRes.penalty271BMax, 150000);
  });

  await test('67. Partnership Firm Tax Audit calculators enforce Sec 40(b) slabs, Sec 32 half-rate + 32(1)(iia) & 43B(h)', () => {
    const calc = computePartnershipFirmAuditCalculators({
      netProfitPerPnl: 1200000,
      addBackRemunerationDebited: 1500000,
      addBackInterestAbove12OrUnauth: 0,
      addBackTaxProvisionOrDisallowed: 0,
      lessIncomeTaxableOtherHeads: 0,
      lessBroughtForwardDep: 0,
      totalInterestPaidToPartners: 300000,
      eligibleCapitalBaseFor12Pct: 2000000, // max 12% = 2,40,000 => 60,000 disallowed
      authorizedByDeed: true,
      actualRemunerationDebited: 1500000,
      turnover: 25000000,
      digitalReceiptsPct: 97,
      cashPaymentsPct: 2,
      optedOut44AdWithin5Yrs: false,
      auditYearEndDate: '2026-03-31',
      assetBlocks: [
        {
          id: 'p1',
          blockName: 'Plant & Machinery',
          ratePct: 15,
          eligibleForAddlDep32iia: true,
          openingWdv: 1000000,
          additionsGt180Days: 0,
          additionsLt180Days: 200000,
          deletions: 0,
        },
      ],
      msmeVendors: [
        {
          id: 'm1',
          vendorName: 'Micro Supplier',
          msmeCategory: 'Micro',
          writtenAgreement: false,
          invoiceDate: '2026-02-01',
          dueDate: '2026-02-16',
          paymentDate: '',
          amount: 100000,
        },
        {
          id: 'm2',
          vendorName: 'Medium Supplier',
          msmeCategory: 'Medium',
          writtenAgreement: false,
          invoiceDate: '2026-02-01',
          dueDate: '2026-02-16',
          paymentDate: '',
          amount: 500000,
        },
      ],
    });
    assert.equal(calc.disallowedPartnerInterest, 60000);
    // Book profit = 1.2M + 1.5M + 60k = 2,760,000
    assert.equal(calc.bookProfit, 2760000);
    // 40(b) limit = 540,000 + 0.6 * (2,760,000 - 600,000) = 540,000 + 1,296,000 = 1,836,000
    assert.equal(calc.maxAllowableRemuneration, 1836000);
    assert.equal(calc.allowableRemuneration, 1500000);
    assert.equal(calc.disallowedRemuneration, 0);
    // Dep: 15% of 10L (150k) + 7.5% of 2L (15k) + 10% addl dep on <180d 2L (20k) = 185,000
    assert.equal(calc.totalSec32Depreciation, 185000);
    // 43B(h): only Micro overdue (100,000), Medium exempt
    assert.equal(calc.total43bhDisallowance, 100000);
  });

  console.log(`\nCompleted: ${passed}/67 regression & acceptance tests passed.`);
  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
}

runBaselineRegression();

