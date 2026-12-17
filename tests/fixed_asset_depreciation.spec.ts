import assert from 'node:assert/strict';
import { FixedAssetItem } from '../src/types';
import {
  computeCompaniesActSlmAsset,
  computeDayCountInFy,
  computeFixedAssetScheduleSummary,
  computeIncomeTaxWdvSchedule,
} from '../src/utils/fixedAssetDepreciationEngine';

function runTests() {
  // 1. Indian FY 180-day cutoff test (FY 2025-26: non-leap, 365 days; Oct 3 = 180 days, Oct 4 = 179 days)
  const oct3 = computeDayCountInFy('2025-10-03', '2025-26');
  assert.equal(oct3.daysInFy, 365);
  assert.equal(oct3.daysUsed, 180);
  assert.equal(oct3.isUnder180Days, false, 'Oct 3 in FY 2025-26 must qualify for >=180 days full rate');

  const oct4 = computeDayCountInFy('2025-10-04', '2025-26');
  assert.equal(oct4.daysUsed, 179);
  assert.equal(oct4.isUnder180Days, true, 'Oct 4 in FY 2025-26 must be <180 days (50% half-rate)');

  // 2. Companies Act 2013 Schedule II SLM exact formula (5% residual value, useful life, pro-rata day basis, residual floor cap)
  const cncFullYear: FixedAssetItem = {
    id: 'fa-1',
    code: 'C001',
    fy: '2025-26',
    assetName: 'CNC Milling Machine',
    blockCategory: 'Plant & Machinery (15%)',
    scheduleIIClass: 'pm_general',
    bookMethod: 'SLM (Companies Act Sch II)',
    usefulLifeYears: 15,
    residualValuePct: 5,
    putToUseDate: '2022-04-01',
    originalCost: 1000000,
    openingWdvBooks: 810000,
    accumulatedDepBooks: 190000,
    openingWdvTax: 614125,
    additions180Plus: 0,
    additionsUnder180: 0,
    deletions: 0,
    bookDepRatePct: 6.33,
    taxDepRatePct: 15,
    governingAct: 'ACT_1961',
  };
  const slm1 = computeCompaniesActSlmAsset(cncFullYear, '2025-26');
  // Depreciable = 1,000,000 - 5% (50,000) = 950,000; 950,000 / 15 = 63,333
  assert.equal(slm1.depreciationForYear, 63333);
  assert.equal(slm1.closingGrossBlock, 1000000);
  assert.equal(slm1.closingNetBlock, 810000 - 63333);
  assert.equal(slm1.residualValueFloor, 50000);

  // Residual value floor cap check: asset near end of life cannot depreciate below 5% residual value
  const nearEndAsset: FixedAssetItem = {
    ...cncFullYear,
    id: 'fa-2',
    originalCost: 100000,
    openingWdvBooks: 5500,
    accumulatedDepBooks: 94500, // Only 500 left above 5,000 residual floor
  };
  const slmNearEnd = computeCompaniesActSlmAsset(nearEndAsset, '2025-26');
  assert.equal(slmNearEnd.depreciationForYear, 500, 'SLM depreciation must cap at Cost minus 5% Residual Value');
  assert.equal(slmNearEnd.closingNetBlock, 5000);

  // Pro-rata addition in FY 2025-26 (put to use Oct 4, 2025 -> 179/365 days)
  const newLaptop: FixedAssetItem = {
    id: 'fa-3',
    code: 'C001',
    fy: '2025-26',
    assetName: 'Engineering Workstations',
    blockCategory: 'Computers & Software (40%)',
    scheduleIIClass: 'comp_enduser',
    bookMethod: 'SLM (Companies Act Sch II)',
    usefulLifeYears: 3,
    residualValuePct: 5,
    putToUseDate: '2025-10-04',
    originalCost: 300000,
    openingWdvBooks: 0,
    accumulatedDepBooks: 0,
    openingWdvTax: 0,
    additions180Plus: 0,
    additionsUnder180: 300000,
    deletions: 0,
    bookDepRatePct: 31.67,
    taxDepRatePct: 40,
    governingAct: 'ACT_1961',
  };
  const slmLaptop = computeCompaniesActSlmAsset(newLaptop, '2025-26');
  const expectedLaptopSlm = Math.round(((300000 * 0.95) / 3) * (179 / 365));
  assert.equal(slmLaptop.depreciationForYear, expectedLaptopSlm);

  // 3. Income Tax Act Block WDV rules: >=180d full rate, <180d half rate, Additional Dep u/s 32(1)(iia) & 115BAA block
  const newPlant: FixedAssetItem = {
    id: 'fa-4',
    code: 'C001',
    fy: '2025-26',
    assetName: 'New Packaging Line',
    blockCategory: 'Plant & Machinery (15%)',
    scheduleIIClass: 'pm_general',
    bookMethod: 'SLM (Companies Act Sch II)',
    usefulLifeYears: 15,
    residualValuePct: 5,
    putToUseDate: '2025-07-01',
    originalCost: 500000,
    openingWdvBooks: 0,
    accumulatedDepBooks: 0,
    openingWdvTax: 0,
    additions180Plus: 500000,
    additionsUnder180: 0,
    deletions: 0,
    bookDepRatePct: 6.33,
    taxDepRatePct: 15,
    additionalDepEligible: true,
    additionalDepRatePct: 20,
    governingAct: 'ACT_1961',
  };

  // Normal Corporate Regime (32(1)(iia) allowed):
  const itNormal = computeIncomeTaxWdvSchedule([cncFullYear, newLaptop, newPlant], '2025-26', 'ACT_1961', {
    allowAdditionalDep: true,
  });
  const pmBlockNormal = itNormal.blockRows.find((b) => b.blockCategory === 'Plant & Machinery (15%)')!;
  // Opening 614,125 + Add >=180d 500,000 = 1,114,125 @ 15% = 167,119 + Addl 20% on 500,000 = 100,000 => Total = 267,119
  assert.equal(pmBlockNormal.normalDepFullRate, Math.round(1114125 * 0.15));
  assert.equal(pmBlockNormal.additionalDepSec32iia, 100000);
  assert.equal(pmBlockNormal.totalTaxDepreciation, Math.round(1114125 * 0.15) + 100000);

  const compBlock = itNormal.blockRows.find((b) => b.blockCategory === 'Computers & Software (40%)')!;
  // 300,000 <180d @ 40% * 50% = 60,000
  assert.equal(compBlock.normalDepHalfRate, 60000);
  assert.equal(compBlock.closingWdvTax, 240000);

  // Concessional Regime (115BAA/115BAB -> Additional Dep disallowed) + IT Act 2025 Clause 33 check:
  const it2025Summary = computeFixedAssetScheduleSummary({
    assets: [cncFullYear, newLaptop, newPlant],
    fy: '2026-27',
    governingAct: 'ACT_2025',
    effectiveTaxRatePct: 25.168,
    allowAdditionalDep: false,
  });
  const pmBlock2025 = it2025Summary.taxSchedule.blockRows.find((b) => b.blockCategory === 'Plant & Machinery (15%)')!;
  assert.equal(pmBlock2025.additionalDepSec32iia, 0, 'Additional dep must be 0 when disallowed (115BAA/115BAB)');
  assert.ok(it2025Summary.taxSchedule.statutoryRef.includes('Clause 33'));

  // 4. Section 50 STCG check when deletions exceed Block WDV + Additions
  const soldBlock: FixedAssetItem = {
    id: 'fa-5',
    code: 'C001',
    fy: '2025-26',
    assetName: 'Disposed Delivery Van',
    blockCategory: 'Vehicles (15%)',
    putToUseDate: '2021-06-01',
    originalCost: 400000,
    openingWdvBooks: 240000,
    openingWdvTax: 200000,
    additions180Plus: 0,
    additionsUnder180: 0,
    deletions: 275000, // exceeds 200k block
    bookDepRatePct: 11.88,
    taxDepRatePct: 15,
    governingAct: 'ACT_1961',
  };
  const sec50Sched = computeIncomeTaxWdvSchedule([soldBlock], '2025-26', 'ACT_1961');
  const vehRow = sec50Sched.blockRows.find((b) => b.blockCategory === 'Vehicles (15%)')!;
  assert.equal(vehRow.closingWdvTax, 0);
  assert.equal(vehRow.totalTaxDepreciation, 0);
  assert.equal(vehRow.stcgSec50, 75000, 'Excess sale consideration over block WDV triggers Sec 50 STCG');

  // 5. AS-22 Deferred Tax timing difference reconciliation
  const expectedTimingDiff = it2025Summary.totals.totalTaxDepWdv - it2025Summary.totals.totalBookDepSlm;
  assert.equal(it2025Summary.totals.depreciationTimingDiff, expectedTimingDiff);
  assert.equal(
    it2025Summary.totals.annualDeferredTaxImpact,
    Math.round((Math.abs(expectedTimingDiff) * 25.168) / 100)
  );

  console.log('ALL FIXED ASSET & DEPRECIATION SCHEDULE TESTS PASSED (5/5)');
}

runTests();
