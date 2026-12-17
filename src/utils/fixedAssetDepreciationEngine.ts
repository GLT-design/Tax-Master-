import { FixedAssetItem } from '../types';
import { StatutoryActId } from './statutoryTaxEngine';

export interface ScheduleIIAssetPreset {
  id: string;
  label: string;
  blockCategory: FixedAssetItem['blockCategory'];
  usefulLifeYears: number;
  residualValuePct: number;
  slmRatePct: number;
  wdvBooksRatePct: number;
  taxBlockRatePct: number;
  scheduleIIRef: string;
}

export const SCHEDULE_II_ASSET_CATALOG: ScheduleIIAssetPreset[] = [
  {
    id: 'bldg_rcc',
    label: 'Buildings (RCC Frame Structure · 60 Yrs)',
    blockCategory: 'Building (10%)',
    usefulLifeYears: 60,
    residualValuePct: 5,
    slmRatePct: 1.58,
    wdvBooksRatePct: 4.87,
    taxBlockRatePct: 10,
    scheduleIIRef: 'Sch II Part C · I(b)',
  },
  {
    id: 'bldg_factory',
    label: 'Buildings (Factory / Non-RCC · 30 Yrs)',
    blockCategory: 'Building (10%)',
    usefulLifeYears: 30,
    residualValuePct: 5,
    slmRatePct: 3.17,
    wdvBooksRatePct: 9.5,
    taxBlockRatePct: 10,
    scheduleIIRef: 'Sch II Part C · I(a)/(c)',
  },
  {
    id: 'pm_general',
    label: 'Plant & Machinery (General · 15 Yrs)',
    blockCategory: 'Plant & Machinery (15%)',
    usefulLifeYears: 15,
    residualValuePct: 5,
    slmRatePct: 6.33,
    wdvBooksRatePct: 18.1,
    taxBlockRatePct: 15,
    scheduleIIRef: 'Sch II Part C · II(a)',
  },
  {
    id: 'pm_continuous',
    label: 'Plant & Machinery (Continuous Process · 25 Yrs)',
    blockCategory: 'Plant & Machinery (15%)',
    usefulLifeYears: 25,
    residualValuePct: 5,
    slmRatePct: 3.8,
    wdvBooksRatePct: 11.29,
    taxBlockRatePct: 15,
    scheduleIIRef: 'Sch II Part C · II(b)',
  },
  {
    id: 'furniture_gen',
    label: 'Furniture & Fittings (General · 10 Yrs)',
    blockCategory: 'Furniture & Fittings (10%)',
    usefulLifeYears: 10,
    residualValuePct: 5,
    slmRatePct: 9.5,
    wdvBooksRatePct: 25.89,
    taxBlockRatePct: 10,
    scheduleIIRef: 'Sch II Part C · III(i)',
  },
  {
    id: 'vehicle_car',
    label: 'Vehicles — Motor Cars & Buses (8 Yrs)',
    blockCategory: 'Vehicles (15%)',
    usefulLifeYears: 8,
    residualValuePct: 5,
    slmRatePct: 11.88,
    wdvBooksRatePct: 31.23,
    taxBlockRatePct: 15,
    scheduleIIRef: 'Sch II Part C · IV(2)',
  },
  {
    id: 'vehicle_comm',
    label: 'Vehicles — Commercial Lorries / Buses Used for Hire (6 Yrs)',
    blockCategory: 'Vehicles (15%)',
    usefulLifeYears: 6,
    residualValuePct: 5,
    slmRatePct: 15.83,
    wdvBooksRatePct: 39.3,
    taxBlockRatePct: 15,
    scheduleIIRef: 'Sch II Part C · IV(1)',
  },
  {
    id: 'comp_enduser',
    label: 'Computers, Laptops & End-User Devices (3 Yrs)',
    blockCategory: 'Computers & Software (40%)',
    usefulLifeYears: 3,
    residualValuePct: 5,
    slmRatePct: 31.67,
    wdvBooksRatePct: 63.16,
    taxBlockRatePct: 40,
    scheduleIIRef: 'Sch II Part C · V(b)',
  },
  {
    id: 'comp_server',
    label: 'Servers & Networks (6 Yrs)',
    blockCategory: 'Computers & Software (40%)',
    usefulLifeYears: 6,
    residualValuePct: 5,
    slmRatePct: 15.83,
    wdvBooksRatePct: 39.3,
    taxBlockRatePct: 40,
    scheduleIIRef: 'Sch II Part C · V(a)',
  },
  {
    id: 'intangibles_ip',
    label: 'Intangible Assets — Software / Patents / Know-how (5 Yrs)',
    blockCategory: 'Intangibles (25%)',
    usefulLifeYears: 5,
    residualValuePct: 0,
    slmRatePct: 20.0,
    wdvBooksRatePct: 45.07,
    taxBlockRatePct: 25,
    scheduleIIRef: 'AS-26 / Ind AS 38',
  },
];

export const IT_ACT_BLOCK_ORDER: Array<{
  blockCategory: FixedAssetItem['blockCategory'];
  statutoryRatePct: number;
  rule5Part: string;
}> = [
  { blockCategory: 'Building (10%)', statutoryRatePct: 10, rule5Part: 'Part A · I (Buildings)' },
  { blockCategory: 'Furniture & Fittings (10%)', statutoryRatePct: 10, rule5Part: 'Part A · II (Furniture & Fittings)' },
  { blockCategory: 'Plant & Machinery (15%)', statutoryRatePct: 15, rule5Part: 'Part A · III(1) (Plant & Machinery)' },
  { blockCategory: 'Vehicles (15%)', statutoryRatePct: 15, rule5Part: 'Part A · III(2) (Motor Cars / Vehicles)' },
  { blockCategory: 'Intangibles (25%)', statutoryRatePct: 25, rule5Part: 'Part B (Know-how, Patents, Licences)' },
  { blockCategory: 'Computers & Software (40%)', statutoryRatePct: 40, rule5Part: 'Part A · III(5) (Computers & Software)' },
];

export function getDefaultScheduleIIPreset(
  blockCategory: FixedAssetItem['blockCategory'],
  scheduleIIClass?: string
): ScheduleIIAssetPreset {
  if (scheduleIIClass) {
    const exact = SCHEDULE_II_ASSET_CATALOG.find(
      (p) => p.id === scheduleIIClass || p.label === scheduleIIClass
    );
    if (exact) return exact;
  }
  const byBlock = SCHEDULE_II_ASSET_CATALOG.find((p) => p.blockCategory === blockCategory);
  return byBlock || SCHEDULE_II_ASSET_CATALOG[2];
}

export function getTaxRateForBlock(blockCategory: FixedAssetItem['blockCategory']): number {
  const hit = IT_ACT_BLOCK_ORDER.find((b) => b.blockCategory === blockCategory);
  return hit ? hit.statutoryRatePct : 15;
}

function parseIsoUtcMs(isoDate: string): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const [y, m, d] = isoDate.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

export function getFyBounds(fy: string): {
  startYear: number;
  endYear: number;
  fyStartMs: number;
  fyEndMs: number;
  daysInFy: number;
  cutoff180DaysIso: string;
} {
  const parsedStart = parseInt((fy || '2025-26').slice(0, 4), 10);
  const startYear = Number.isFinite(parsedStart) && parsedStart > 1990 ? parsedStart : 2025;
  const endYear = startYear + 1;
  const fyStartMs = Date.UTC(startYear, 3, 1); // Apr 1
  const fyEndMs = Date.UTC(endYear, 2, 31); // Mar 31
  const daysInFy = Math.round((fyEndMs - fyStartMs) / 86400000) + 1; // 365 or 366
  // Last date qualifying for >= 180 days (inclusive through Mar 31):
  // endMs - 179 days = Oct 3 (365-day FY) or Oct 4 (leap FY)
  const cutoffMs = fyEndMs - 179 * 86400000;
  const cutoffDate = new Date(cutoffMs);
  const cutoff180DaysIso = cutoffDate.toISOString().slice(0, 10);
  return { startYear, endYear, fyStartMs, fyEndMs, daysInFy, cutoff180DaysIso };
}

export function computeDayCountInFy(
  putToUseDate: string,
  fy: string,
  disposalDate?: string
): {
  daysInFy: number;
  daysUsed: number;
  isAcquiredInFy: boolean;
  isUnder180Days: boolean;
  proRataFactor: number;
  cutoff180DaysIso: string;
} {
  const { fyStartMs, fyEndMs, daysInFy, cutoff180DaysIso } = getFyBounds(fy);
  const putMs = parseIsoUtcMs(putToUseDate);
  const dispMs = disposalDate ? parseIsoUtcMs(disposalDate) : null;

  const isAcquiredInFy = putMs !== null && putMs >= fyStartMs && putMs <= fyEndMs;
  const effectiveStartMs = putMs === null ? fyStartMs : Math.max(fyStartMs, putMs);
  const effectiveEndMs = dispMs === null ? fyEndMs : Math.min(fyEndMs, dispMs);

  if (putMs !== null && putMs > fyEndMs) {
    return {
      daysInFy,
      daysUsed: 0,
      isAcquiredInFy: false,
      isUnder180Days: false,
      proRataFactor: 0,
      cutoff180DaysIso,
    };
  }

  const daysUsed = effectiveEndMs >= effectiveStartMs
    ? Math.min(daysInFy, Math.round((effectiveEndMs - effectiveStartMs) / 86400000) + 1)
    : 0;
  const isUnder180Days = isAcquiredInFy && daysUsed > 0 && daysUsed < 180;
  const proRataFactor = daysInFy > 0 ? daysUsed / daysInFy : 1;

  return {
    daysInFy,
    daysUsed,
    isAcquiredInFy,
    isUnder180Days,
    proRataFactor,
    cutoff180DaysIso,
  };
}

export interface CompaniesActSlmRow {
  asset: FixedAssetItem;
  preset: ScheduleIIAssetPreset;
  method: 'SLM (Companies Act Sch II)' | 'WDV (Books)';
  usefulLifeYears: number;
  residualValuePct: number;
  residualValueFloor: number;
  daysUsedInFy: number;
  daysInFy: number;
  proRataFactor: number;
  openingGrossBlock: number;
  additionsGross: number;
  disposalsGross: number;
  closingGrossBlock: number;
  openingAccDep: number;
  depreciationForYear: number;
  accDepOnDisposals: number;
  closingAccDep: number;
  openingNetBlock: number;
  closingNetBlock: number;
  profitOrLossOnDisposal: number;
}

export function computeCompaniesActSlmAsset(
  asset: FixedAssetItem,
  fy: string
): CompaniesActSlmRow {
  const preset = getDefaultScheduleIIPreset(asset.blockCategory, asset.scheduleIIClass);
  const method = asset.bookMethod || 'SLM (Companies Act Sch II)';
  const usefulLifeYears = Math.max(1, Number(asset.usefulLifeYears) || preset.usefulLifeYears);
  const residualValuePct =
    asset.residualValuePct !== undefined
      ? Math.max(0, Math.min(95, Number(asset.residualValuePct)))
      : preset.residualValuePct;

  const additionsGross = Math.max(0, (Number(asset.additions180Plus) || 0) + (Number(asset.additionsUnder180) || 0));
  const rawOpeningAccDep = Math.max(0, Number(asset.accumulatedDepBooks) || 0);
  const openingNet = Math.max(0, Number(asset.openingWdvBooks) || 0);
  const hasExplicitOriginalCost = Number(asset.originalCost) > 0;
  const dayMetrics = computeDayCountInFy(asset.putToUseDate, fy, asset.disposalDate);

  // Determine Opening Gross Block vs Additions without double-counting new FY additions
  let openingGrossBlock = 0;
  if (openingNet > 0 || rawOpeningAccDep > 0) {
    openingGrossBlock = hasExplicitOriginalCost
      ? Math.max(openingNet + rawOpeningAccDep, Number(asset.originalCost))
      : openingNet + rawOpeningAccDep;
  } else if (hasExplicitOriginalCost && !dayMetrics.isAcquiredInFy) {
    openingGrossBlock = Number(asset.originalCost);
  }

  const openingAccDep = openingNet > 0 && rawOpeningAccDep === 0 && hasExplicitOriginalCost
    ? Math.max(0, openingGrossBlock - openingNet)
    : rawOpeningAccDep;
  const openingNetBlock = Math.max(0, openingGrossBlock - openingAccDep);

  const totalGrossBeforeDisposal = openingGrossBlock + additionsGross;
  const disposalsGross = Math.min(totalGrossBeforeDisposal, Math.max(0, Number(asset.deletions) || 0));
  const closingGrossBlock = Math.max(0, totalGrossBeforeDisposal - disposalsGross);

  const disposalRatio = totalGrossBeforeDisposal > 0 ? disposalsGross / totalGrossBeforeDisposal : 0;
  const accDepOnDisposals = Math.round(openingAccDep * disposalRatio);
  const accDepRemainingFromOpening = Math.max(0, openingAccDep - accDepOnDisposals);
  const openingGrossRemaining = Math.max(0, openingGrossBlock - Math.min(openingGrossBlock, disposalsGross));
  const additionsRemaining = Math.max(0, closingGrossBlock - openingGrossRemaining);

  const residualOnOpening = openingGrossRemaining * (residualValuePct / 100);
  const residualOnAdditions = additionsRemaining * (residualValuePct / 100);
  const residualValueFloor = Math.round(closingGrossBlock * (residualValuePct / 100));

  let depOpening = 0;
  let depAdditions = 0;

  if (method === 'WDV (Books)') {
    const ratePct = Number(asset.bookDepRatePct) > 0 ? Number(asset.bookDepRatePct) : preset.wdvBooksRatePct;
    const netOpeningRem = Math.max(0, openingGrossRemaining - accDepRemainingFromOpening);
    const maxDepOpening = Math.max(0, netOpeningRem - residualOnOpening);
    depOpening = Math.min(maxDepOpening, (netOpeningRem * ratePct) / 100);

    const maxDepAdd = Math.max(0, additionsRemaining - residualOnAdditions);
    let addFactor = dayMetrics.isAcquiredInFy ? dayMetrics.proRataFactor : 1;
    if (!dayMetrics.isAcquiredInFy && Number(asset.additionsUnder180) > 0 && Number(asset.additions180Plus) === 0) {
      addFactor = 0.5;
    }
    depAdditions = Math.min(maxDepAdd, ((additionsRemaining * ratePct) / 100) * addFactor);
  } else {
    // Companies Act 2013 Schedule II Straight-Line Method (SLM)
    const depreciableOpening = Math.max(0, openingGrossRemaining - residualOnOpening);
    const remainingDepreciableOpening = Math.max(0, depreciableOpening - accDepRemainingFromOpening);
    const annualSlmOpening =
      Number(asset.usefulLifeYears) > 0 || !Number(asset.bookDepRatePct)
        ? depreciableOpening / usefulLifeYears
        : (openingGrossRemaining * Number(asset.bookDepRatePct)) / 100;
    const openingFactor = asset.disposalDate && disposalsGross > 0 ? dayMetrics.proRataFactor : 1;
    depOpening = Math.min(remainingDepreciableOpening, annualSlmOpening * openingFactor);

    const depreciableAdditions = Math.max(0, additionsRemaining - residualOnAdditions);
    const annualSlmAdditions =
      Number(asset.usefulLifeYears) > 0 || !Number(asset.bookDepRatePct)
        ? depreciableAdditions / usefulLifeYears
        : (additionsRemaining * Number(asset.bookDepRatePct)) / 100;

    // Pro-rata day basis for additions inside active FY; handle explicit <180d bucket if date wasn't inside FY
    let addFactor = 1;
    if (dayMetrics.isAcquiredInFy) {
      addFactor = dayMetrics.proRataFactor;
    } else if (Number(asset.additionsUnder180) > 0 && Number(asset.additions180Plus) === 0) {
      addFactor = 0.5;
    } else if (Number(asset.additionsUnder180) > 0 && Number(asset.additions180Plus) > 0) {
      const totalAdd = Number(asset.additionsUnder180) + Number(asset.additions180Plus);
      addFactor = (Number(asset.additions180Plus) * 1 + Number(asset.additionsUnder180) * 0.5) / totalAdd;
    }
    depAdditions = Math.min(depreciableAdditions, annualSlmAdditions * addFactor);
  }

  const depreciationForYear = Math.round(Math.max(0, depOpening + depAdditions));
  const maxClosingAccDep = Math.max(0, closingGrossBlock - residualValueFloor);
  const closingAccDep = Math.min(maxClosingAccDep, accDepRemainingFromOpening + depreciationForYear);
  const adjustedDepForYear = Math.max(0, closingAccDep - accDepRemainingFromOpening);
  const closingNetBlock = Math.max(0, closingGrossBlock - closingAccDep);

  const netDisposedBookValue = Math.max(0, disposalsGross - accDepOnDisposals);
  const saleProceeds = disposalsGross > 0 ? Number(asset.saleConsideration ?? disposalsGross) : 0;
  const profitOrLossOnDisposal = disposalsGross > 0 ? Math.round(saleProceeds - netDisposedBookValue) : 0;

  return {
    asset,
    preset,
    method,
    usefulLifeYears,
    residualValuePct,
    residualValueFloor,
    daysUsedInFy: dayMetrics.daysUsed,
    daysInFy: dayMetrics.daysInFy,
    proRataFactor: dayMetrics.proRataFactor,
    openingGrossBlock,
    additionsGross,
    disposalsGross,
    closingGrossBlock,
    openingAccDep,
    depreciationForYear: adjustedDepForYear,
    accDepOnDisposals,
    closingAccDep,
    openingNetBlock,
    closingNetBlock,
    profitOrLossOnDisposal,
  };
}

export interface IncomeTaxBlockRow {
  blockCategory: FixedAssetItem['blockCategory'];
  rule5Part: string;
  statutoryRatePct: number;
  assetCount: number;
  openingWdvTax: number;
  additions180Plus: number;
  additionsUnder180: number;
  deletionsMoneyPayable: number;
  netBlockBeforeDep: number;
  eligibleFullRateBase: number;
  eligibleHalfRateBase: number;
  normalDepFullRate: number;
  normalDepHalfRate: number;
  additionalDepEligibleAdditions180Plus: number;
  additionalDepEligibleAdditionsUnder180: number;
  additionalDepSec32iia: number;
  totalTaxDepreciation: number;
  closingWdvTax: number;
  stcgSec50: number;
}

export interface IncomeTaxAssetAllocationRow {
  asset: FixedAssetItem;
  ratePct: number;
  openingWdvTax: number;
  additions180Plus: number;
  additionsUnder180: number;
  deletions: number;
  normalDepFull: number;
  normalDepHalf: number;
  additionalDep: number;
  totalTaxDep: number;
  closingWdvTax: number;
}

export interface IncomeTaxWdvScheduleResult {
  governingAct: StatutoryActId;
  statutoryRef: string;
  allowAdditionalDep: boolean;
  blockRows: IncomeTaxBlockRow[];
  assetRows: IncomeTaxAssetAllocationRow[];
  totals: {
    openingWdvTax: number;
    additions180Plus: number;
    additionsUnder180: number;
    deletionsMoneyPayable: number;
    normalDepFullRate: number;
    normalDepHalfRate: number;
    additionalDepSec32iia: number;
    totalTaxDepreciation: number;
    closingWdvTax: number;
    totalStcgSec50: number;
  };
}

export function computeIncomeTaxWdvSchedule(
  assets: FixedAssetItem[],
  fy: string,
  governingAct: StatutoryActId,
  options?: { allowAdditionalDep?: boolean }
): IncomeTaxWdvScheduleResult {
  const allowAdditionalDep = options?.allowAdditionalDep ?? false;
  const statutoryRef =
    governingAct === 'ACT_2025'
      ? 'Income-tax Act, 2025 · Clause 33 (Block WDV)'
      : 'Income-tax Act, 1961 · Sec 32 r.w. Rule 5 Appendix I';

  const blockRows: IncomeTaxBlockRow[] = IT_ACT_BLOCK_ORDER.map((blk) => {
    const members = assets.filter((a) => a.blockCategory === blk.blockCategory);
    const ratePct =
      members.length > 0 && members[0].taxDepRatePct > 0
        ? members[0].taxDepRatePct
        : blk.statutoryRatePct;

    const openingWdvTax = members.reduce((s, a) => s + Math.max(0, Number(a.openingWdvTax) || 0), 0);
    const additions180Plus = members.reduce((s, a) => s + Math.max(0, Number(a.additions180Plus) || 0), 0);
    const additionsUnder180 = members.reduce((s, a) => s + Math.max(0, Number(a.additionsUnder180) || 0), 0);
    const deletionsMoneyPayable = members.reduce((s, a) => s + Math.max(0, Number(a.deletions) || 0), 0);

    const grossBlockBeforeDeletions = openingWdvTax + additions180Plus + additionsUnder180;
    const rawAfterDeletions = grossBlockBeforeDeletions - deletionsMoneyPayable;
    const stcgSec50 = rawAfterDeletions < 0 ? Math.abs(rawAfterDeletions) : 0;
    const netBlockBeforeDep = Math.max(0, rawAfterDeletions);

    const eligibleHalfRateBase =
      netBlockBeforeDep > 0 ? Math.min(additionsUnder180, netBlockBeforeDep) : 0;
    const eligibleFullRateBase = Math.max(0, netBlockBeforeDep - eligibleHalfRateBase);

    const normalDepFullRate = Math.round((eligibleFullRateBase * ratePct) / 100);
    const normalDepHalfRate = Math.round((eligibleHalfRateBase * ratePct * 0.5) / 100);

    // Additional Depreciation u/s 32(1)(iia) applies to eligible new Plant & Machinery (20% full / 10% <180d)
    let addDep180Plus = 0;
    let addDepUnder180 = 0;
    let additionalDepSec32iia = 0;

    if (allowAdditionalDep && blk.blockCategory === 'Plant & Machinery (15%)' && netBlockBeforeDep > 0) {
      members.forEach((m) => {
        if (m.additionalDepEligible) {
          addDep180Plus += Math.max(0, Number(m.additions180Plus) || 0);
          addDepUnder180 += Math.max(0, Number(m.additionsUnder180) || 0);
        }
      });
      const cap180Plus = Math.min(addDep180Plus, eligibleFullRateBase);
      const capUnder180 = Math.min(addDepUnder180, eligibleHalfRateBase);
      const addRate = 20;
      const rawAddDep = Math.round((cap180Plus * addRate) / 100 + (capUnder180 * addRate * 0.5) / 100);
      const maxRemainingAfterNormal = Math.max(0, netBlockBeforeDep - normalDepFullRate - normalDepHalfRate);
      additionalDepSec32iia = Math.min(maxRemainingAfterNormal, rawAddDep);
    }

    const totalTaxDepreciation = normalDepFullRate + normalDepHalfRate + additionalDepSec32iia;
    const closingWdvTax = Math.max(0, netBlockBeforeDep - totalTaxDepreciation);

    return {
      blockCategory: blk.blockCategory,
      rule5Part: blk.rule5Part,
      statutoryRatePct: ratePct,
      assetCount: members.length,
      openingWdvTax,
      additions180Plus,
      additionsUnder180,
      deletionsMoneyPayable,
      netBlockBeforeDep,
      eligibleFullRateBase,
      eligibleHalfRateBase,
      normalDepFullRate,
      normalDepHalfRate,
      additionalDepEligibleAdditions180Plus: addDep180Plus,
      additionalDepEligibleAdditionsUnder180: addDepUnder180,
      additionalDepSec32iia,
      totalTaxDepreciation,
      closingWdvTax,
      stcgSec50,
    };
  });

  const assetRows: IncomeTaxAssetAllocationRow[] = assets.map((a) => {
    const ratePct = Number(a.taxDepRatePct) > 0 ? Number(a.taxDepRatePct) : getTaxRateForBlock(a.blockCategory);
    const op = Math.max(0, Number(a.openingWdvTax) || 0);
    const addFull = Math.max(0, Number(a.additions180Plus) || 0);
    const addHalf = Math.max(0, Number(a.additionsUnder180) || 0);
    const del = Math.max(0, Number(a.deletions) || 0);
    const net = Math.max(0, op + addFull + addHalf - del);
    const halfBase = Math.min(addHalf, net);
    const fullBase = Math.max(0, net - halfBase);
    const normalDepFull = Math.round((fullBase * ratePct) / 100);
    const normalDepHalf = Math.round((halfBase * ratePct * 0.5) / 100);

    let additionalDep = 0;
    if (allowAdditionalDep && a.blockCategory === 'Plant & Machinery (15%)' && a.additionalDepEligible && net > 0) {
      const addRate = Number(a.additionalDepRatePct) > 0 ? Number(a.additionalDepRatePct) : 20;
      const capFull = Math.min(addFull, fullBase);
      const capHalf = Math.min(addHalf, halfBase);
      additionalDep = Math.min(
        Math.max(0, net - normalDepFull - normalDepHalf),
        Math.round((capFull * addRate) / 100 + (capHalf * addRate * 0.5) / 100)
      );
    }

    const totalTaxDep = normalDepFull + normalDepHalf + additionalDep;
    const closingWdvTax = Math.max(0, net - totalTaxDep);
    return {
      asset: a,
      ratePct,
      openingWdvTax: op,
      additions180Plus: addFull,
      additionsUnder180: addHalf,
      deletions: del,
      normalDepFull,
      normalDepHalf,
      additionalDep,
      totalTaxDep,
      closingWdvTax,
    };
  });

  const totals = blockRows.reduce(
    (acc, r) => ({
      openingWdvTax: acc.openingWdvTax + r.openingWdvTax,
      additions180Plus: acc.additions180Plus + r.additions180Plus,
      additionsUnder180: acc.additionsUnder180 + r.additionsUnder180,
      deletionsMoneyPayable: acc.deletionsMoneyPayable + r.deletionsMoneyPayable,
      normalDepFullRate: acc.normalDepFullRate + r.normalDepFullRate,
      normalDepHalfRate: acc.normalDepHalfRate + r.normalDepHalfRate,
      additionalDepSec32iia: acc.additionalDepSec32iia + r.additionalDepSec32iia,
      totalTaxDepreciation: acc.totalTaxDepreciation + r.totalTaxDepreciation,
      closingWdvTax: acc.closingWdvTax + r.closingWdvTax,
      totalStcgSec50: acc.totalStcgSec50 + r.stcgSec50,
    }),
    {
      openingWdvTax: 0,
      additions180Plus: 0,
      additionsUnder180: 0,
      deletionsMoneyPayable: 0,
      normalDepFullRate: 0,
      normalDepHalfRate: 0,
      additionalDepSec32iia: 0,
      totalTaxDepreciation: 0,
      closingWdvTax: 0,
      totalStcgSec50: 0,
    }
  );

  return {
    governingAct,
    statutoryRef,
    allowAdditionalDep,
    blockRows,
    assetRows,
    totals,
  };
}

export interface FixedAssetScheduleSummary {
  fy: string;
  governingAct: StatutoryActId;
  effectiveTaxRatePct: number;
  slmRows: CompaniesActSlmRow[];
  taxSchedule: IncomeTaxWdvScheduleResult;
  totals: {
    assetCount: number;
    openingGrossBooks: number;
    additionsTotal: number;
    disposalsGrossBooks: number;
    closingGrossBooks: number;
    openingAccDepBooks: number;
    totalBookDepSlm: number;
    closingAccDepBooks: number;
    openingNetBlockBooks: number;
    closingNetBlockBooks: number;
    totalProfitLossOnDisposal: number;
    openingWdvTax: number;
    totalTaxDepWdv: number;
    closingWdvTax: number;
    totalStcgSec50: number;
    depreciationTimingDiff: number; // Tax Dep - Book Dep (positive = DTL, negative = DTA)
    cumulativeWdvTimingDiff: number; // Book Net Block - Tax Closing WDV
    deferredTaxDirection: 'DTL (Deferred Tax Liability)' | 'DTA (Deferred Tax Asset)' | 'Neutral (Zero Timing Diff)';
    annualDeferredTaxImpact: number;
    closingDeferredTaxBalance: number;
  };
}

export function computeFixedAssetScheduleSummary(params: {
  assets: FixedAssetItem[];
  fy: string;
  governingAct: StatutoryActId;
  effectiveTaxRatePct?: number;
  allowAdditionalDep?: boolean;
}): FixedAssetScheduleSummary {
  const effectiveTaxRatePct = params.effectiveTaxRatePct ?? 25.168;
  const slmRows = params.assets.map((a) => computeCompaniesActSlmAsset(a, params.fy));
  const taxSchedule = computeIncomeTaxWdvSchedule(params.assets, params.fy, params.governingAct, {
    allowAdditionalDep: params.allowAdditionalDep,
  });

  const openingGrossBooks = slmRows.reduce((s, r) => s + r.openingGrossBlock, 0);
  const additionsTotal = slmRows.reduce((s, r) => s + r.additionsGross, 0);
  const disposalsGrossBooks = slmRows.reduce((s, r) => s + r.disposalsGross, 0);
  const closingGrossBooks = slmRows.reduce((s, r) => s + r.closingGrossBlock, 0);
  const openingAccDepBooks = slmRows.reduce((s, r) => s + r.openingAccDep, 0);
  const totalBookDepSlm = slmRows.reduce((s, r) => s + r.depreciationForYear, 0);
  const closingAccDepBooks = slmRows.reduce((s, r) => s + r.closingAccDep, 0);
  const openingNetBlockBooks = slmRows.reduce((s, r) => s + r.openingNetBlock, 0);
  const closingNetBlockBooks = slmRows.reduce((s, r) => s + r.closingNetBlock, 0);
  const totalProfitLossOnDisposal = slmRows.reduce((s, r) => s + r.profitOrLossOnDisposal, 0);

  const totalTaxDepWdv = taxSchedule.totals.totalTaxDepreciation;
  const depreciationTimingDiff = totalTaxDepWdv - totalBookDepSlm;
  const cumulativeWdvTimingDiff = closingNetBlockBooks - taxSchedule.totals.closingWdvTax;

  const deferredTaxDirection =
    depreciationTimingDiff > 0
      ? 'DTL (Deferred Tax Liability)'
      : depreciationTimingDiff < 0
      ? 'DTA (Deferred Tax Asset)'
      : 'Neutral (Zero Timing Diff)';

  const annualDeferredTaxImpact = Math.round((Math.abs(depreciationTimingDiff) * effectiveTaxRatePct) / 100);
  const closingDeferredTaxBalance = Math.round((Math.abs(cumulativeWdvTimingDiff) * effectiveTaxRatePct) / 100);

  return {
    fy: params.fy,
    governingAct: params.governingAct,
    effectiveTaxRatePct,
    slmRows,
    taxSchedule,
    totals: {
      assetCount: params.assets.length,
      openingGrossBooks,
      additionsTotal,
      disposalsGrossBooks,
      closingGrossBooks,
      openingAccDepBooks,
      totalBookDepSlm,
      closingAccDepBooks,
      openingNetBlockBooks,
      closingNetBlockBooks,
      totalProfitLossOnDisposal,
      openingWdvTax: taxSchedule.totals.openingWdvTax,
      totalTaxDepWdv,
      closingWdvTax: taxSchedule.totals.closingWdvTax,
      totalStcgSec50: taxSchedule.totals.totalStcgSec50,
      depreciationTimingDiff,
      cumulativeWdvTimingDiff,
      deferredTaxDirection,
      annualDeferredTaxImpact,
      closingDeferredTaxBalance,
    },
  };
}
