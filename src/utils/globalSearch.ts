import { AppState, AppUser, RecentlyAccessedRecord, SuiteId } from '../types';
import { SUITE_REGISTRY, isUserAuthorizedForSuite } from '../config/suiteRegistry';
import { resolveEffectiveAllowedClientCodes } from './accessGovernanceEngine';

export type SearchCategory =
  | 'All'
  | 'Clients'
  | 'TDS'
  | 'GST'
  | 'Income Tax'
  | 'Accounting'
  | 'Banking'
  | 'Audit'
  | 'Payroll'
  | 'Documents'
  | 'Suites';

export const SEARCH_CATEGORIES: SearchCategory[] = [
  'All',
  'Clients',
  'TDS',
  'GST',
  'Income Tax',
  'Accounting',
  'Banking',
  'Audit',
  'Payroll',
  'Documents',
  'Suites',
];

export interface GlobalSearchResultItem {
  id: string;
  dedupeKey: string;
  category: Exclude<SearchCategory, 'All'>;
  title: string;
  clientCode: string;
  recordType: string;
  maskedIdentifier: string;
  fy: string;
  suiteId: SuiteId;
  suiteName: string;
  subTab?: string;
  description: string;
  suiteLocked: boolean;
  lockReason?: string;
  targetFilingId?: string;
  score: number;
}

export function maskPan(pan?: string): string {
  const s = (pan || '').trim().toUpperCase();
  if (!s) return '';
  if (s.length <= 5) return `${s[0] || '*'}***`;
  return `${s.slice(0, 2)}****${s.slice(-4)}`;
}

export function maskTan(tan?: string): string {
  const s = (tan || '').trim().toUpperCase();
  if (!s) return '';
  if (s.length <= 5) return `${s[0] || '*'}***`;
  return `${s.slice(0, 2)}****${s.slice(-4)}`;
}

export function maskGstin(gstin?: string): string {
  const s = (gstin || '').trim().toUpperCase();
  if (!s) return '';
  if (s.length < 8) return `${s.slice(0, 2)}****`;
  return `${s.slice(0, 2)}*******${s.slice(-6)}`;
}

function buildMaskedIdLine(
  parts: Array<[string, string | undefined]>,
  maskFnMap: Record<string, (v?: string) => string>
): string {
  return parts
    .filter(([, val]) => Boolean(val && val.trim()))
    .map(([label, val]) => `${label}: ${maskFnMap[label] ? maskFnMap[label](val) : val}`)
    .join(' · ');
}

export function executeAuthorizedGlobalSearch(params: {
  state: AppState;
  currentUser: AppUser | null;
  query: string;
  category?: SearchCategory;
  limit?: number;
}): {
  items: GlobalSearchResultItem[];
  countsByCategory: Record<SearchCategory, number>;
  totalMatched: number;
} {
  const { state, currentUser, query, category = 'All', limit = 75 } = params;
  const emptyCounts: Record<SearchCategory, number> = {
    All: 0,
    Clients: 0,
    TDS: 0,
    GST: 0,
    'Income Tax': 0,
    Accounting: 0,
    Banking: 0,
    Audit: 0,
    Payroll: 0,
    Documents: 0,
    Suites: 0,
  };

  if (!currentUser || !currentUser.active) {
    return { items: [], countsByCategory: emptyCounts, totalMatched: 0 };
  }

  const q = query.trim().toLowerCase();
  if (!q) {
    return { items: [], countsByCategory: emptyCounts, totalMatched: 0 };
  }
  const tokens = Array.from(new Set(q.split(/\s+/).filter(Boolean)));

  const resolvedClientScope = resolveEffectiveAllowedClientCodes(currentUser, state);

  const isClientAllowed = (code?: string) => {
    if (resolvedClientScope === 'ALL') return true;
    if (!code) return false;
    return resolvedClientScope.has(String(code).trim().toUpperCase());
  };

  const suiteAuthCache = new Map<SuiteId, { authorized: boolean; reason?: string }>();
  const getAuth = (sid: SuiteId) => {
    const cached = suiteAuthCache.get(sid);
    if (cached) return cached;
    const res = isUserAuthorizedForSuite(currentUser, sid);
    suiteAuthCache.set(sid, res);
    return res;
  };

  const canUtilities = getAuth('utilities').authorized;
  const canTds = getAuth('tds').authorized;
  const canGst = getAuth('gst').authorized;
  const canIt = getAuth('incometax').authorized;
  const canAcct = getAuth('accounting').authorized;
  const canBank = getAuth('banking').authorized;
  const canAudit = getAuth('audit').authorized;
  const canPayroll = getAuth('payroll').authorized;
  const canProformas = getAuth('proformas').authorized;
  const canMis = getAuth('mis').authorized;
  const canGlobalTax = getAuth('global_tax').authorized;
  const canCompanyTax = getAuth('company_tax').authorized;

  const clientNameByCode = new Map<string, string>();
  (state.clients || []).forEach((c) => {
    if (c.code) clientNameByCode.set(c.code.toUpperCase(), c.name || c.tradeName || c.code);
  });
  (state.deductors || []).forEach((d) => {
    if (d.code && !clientNameByCode.has(d.code.toUpperCase())) {
      clientNameByCode.set(d.code.toUpperCase(), d.name || d.short || d.code);
    }
  });

  const maskers = { PAN: maskPan, TAN: maskTan, GSTIN: maskGstin };
  const dedupeMap = new Map<string, GlobalSearchResultItem>();

  const scoreMatch = (primaryTexts: string[], secondaryTexts: string[]): number => {
    const primaryJoined = primaryTexts.filter(Boolean).join(' ').toLowerCase();
    const secondaryJoined = secondaryTexts.filter(Boolean).join(' ').toLowerCase();
    const fullHaystack = `${primaryJoined} ${secondaryJoined}`;

    // Multi-word AND check across full haystack so queries like "acme 26q" match accurately
    if (!tokens.every((t) => fullHaystack.includes(t))) {
      return 0;
    }

    let best = 0;
    for (const raw of primaryTexts) {
      const s = (raw || '').toLowerCase();
      if (!s) continue;
      if (s === q) best = Math.max(best, 100);
      else if (s.startsWith(q)) best = Math.max(best, 85);
      else if (s.includes(q)) best = Math.max(best, 70);
    }
    if (best === 0) {
      if (tokens.every((t) => primaryJoined.includes(t))) best = 62;
      else if (secondaryJoined.includes(q)) best = 52;
      else best = 42;
    }
    return best;
  };

  const pushCandidate = (
    item: Omit<GlobalSearchResultItem, 'score'>,
    primaryTexts: string[],
    secondaryTexts: string[]
  ) => {
    if (dedupeMap.has(item.dedupeKey)) return;
    const score = scoreMatch(
      [...primaryTexts, item.recordType, item.suiteName, item.fy],
      [...secondaryTexts, item.maskedIdentifier, item.description]
    );
    if (score <= 0) return;
    dedupeMap.set(item.dedupeKey, { ...item, score });
  };

  // 1. Authorized Suites
  SUITE_REGISTRY.forEach((s, idx) => {
    const auth = getAuth(s.id);
    if (!auth.authorized) return;
    const shortcutTag = idx < 9 ? `Ctrl+Alt+${idx + 1}` : '';
    pushCandidate(
      {
        id: `suite-${s.id}`,
        dedupeKey: `suite|${s.id}`,
        category: 'Suites',
        title: s.name,
        clientCode: shortcutTag || 'SUITE',
        recordType: 'Application Suite',
        maskedIdentifier: s.route,
        fy: state.ui.fy,
        suiteId: s.id,
        suiteName: s.shortName,
        subTab: s.defaultSubTab,
        description: s.subtitle,
        suiteLocked: !auth.authorized,
        lockReason: auth.reason,
      },
      [s.name, s.shortName, s.id, shortcutTag],
      [s.subtitle, s.description]
    );
  });

  // 2. Clients & Companies
  const anyBusinessSuite: SuiteId | null = canUtilities
    ? 'utilities'
    : canTds
    ? 'tds'
    : canGst
    ? 'gst'
    : canIt
    ? 'incometax'
    : canAcct
    ? 'accounting'
    : canBank
    ? 'banking'
    : null;

  if (anyBusinessSuite) {
    (state.clients || []).forEach((c) => {
      if (!isClientAllowed(c.code)) return;
      const targetSuite: SuiteId =
        canUtilities
          ? 'utilities'
          : c.suitesActive?.tds && canTds
          ? 'tds'
          : c.suitesActive?.gst && canGst
          ? 'gst'
          : c.suitesActive?.incometax && canIt
          ? 'incometax'
          : anyBusinessSuite;

      const maskedId = buildMaskedIdLine(
        [
          ['PAN', canIt || canTds || canUtilities ? c.pan : undefined],
          ['TAN', canTds || canUtilities ? c.tan : undefined],
          ['GSTIN', canGst || canUtilities ? c.gstin : undefined],
        ],
        maskers
      );

      pushCandidate(
        {
          id: `client-${c.code}`,
          dedupeKey: `client|${c.code.toUpperCase()}`,
          category: 'Clients',
          title: c.name || c.tradeName || c.code,
          clientCode: c.code,
          recordType: 'Client / Assessee Master',
          maskedIdentifier: maskedId || c.clientId,
          fy: state.ui.fy,
          suiteId: targetSuite,
          suiteName:
            SUITE_REGISTRY.find((x) => x.id === targetSuite)?.shortName || 'Company & Vault',
          subTab: targetSuite === 'utilities' ? 'clients' : undefined,
          description: `${c.constitution || c.category}${c.state ? ` · ${c.state}` : ''}`,
          suiteLocked: false,
        },
        [c.name, c.tradeName, c.code, c.clientId],
        [
          canIt || canTds || canUtilities ? c.pan : '',
          canTds || canUtilities ? c.tan : '',
          canGst || canUtilities ? c.gstin : '',
          c.constitution,
          c.state,
        ]
      );
    });
  }

  // 3. TDS Suite: Deductors, Filings, Deductees & FVU Batches
  if (canTds) {
    (state.deductors || []).forEach((d) => {
      if (!isClientAllowed(d.code)) return;
      const key = `client|${d.code.toUpperCase()}`;
      if (!dedupeMap.has(key)) {
        pushCandidate(
          {
            id: `ded-${d.code}`,
            dedupeKey: `deductor|${d.code.toUpperCase()}`,
            category: 'TDS',
            title: d.name || d.short || d.code,
            clientCode: d.code,
            recordType: 'TDS Deductor',
            maskedIdentifier: buildMaskedIdLine(
              [
                ['TAN', d.tan],
                ['PAN', d.pan],
              ],
              maskers
            ),
            fy: state.ui.fy,
            suiteId: 'tds',
            suiteName: 'TDS / TCS',
            subTab: 'deductors',
            description: d.entityType || 'Deductor Master Profile',
            suiteLocked: false,
          },
          [d.name, d.short, d.code],
          [d.tan, d.pan, d.entityType || '']
        );
      }
    });

    (state.records || []).forEach((r) => {
      if (!isClientAllowed(r.code)) return;
      const name = clientNameByCode.get(r.code.toUpperCase()) || r.code;
      const amtStr = r.x?.dep || r.x?.amt ? ` · Tax ₹${Number(r.x?.dep || r.x?.amt || 0).toLocaleString('en-IN')}` : '';
      pushCandidate(
        {
          id: `tdsrec-${r.id}`,
          dedupeKey: `tds|${r.id}`,
          category: 'TDS',
          title: name,
          clientCode: r.code,
          recordType: `TDS ${r.form} (${r.q})`,
          maskedIdentifier: r.ack ? `Ack: ***${r.ack.slice(-4)}` : `Status: ${r.status}`,
          fy: r.fy,
          suiteId: 'tds',
          suiteName: 'TDS / TCS',
          subTab: 'filing',
          targetFilingId: r.id,
          description: `${r.form} · ${r.q} · ${r.status}${amtStr}`,
          suiteLocked: false,
        },
        [name, r.code, r.form, r.q, r.fy],
        [r.status, r.ack || '', r.x?.secCode || '', r.x?.challanNo || '']
      );

      // Index individual Deductees inside TDS filings
      (r.deductees || []).forEach((dd, idx) => {
        pushCandidate(
          {
            id: `deductee-${r.id}-${dd.id || idx}`,
            dedupeKey: `deductee|${r.id}|${dd.id || idx}`,
            category: 'TDS',
            title: dd.name || `Deductee (${maskPan(dd.pan)})`,
            clientCode: r.code,
            recordType: `Deductee · ${r.form} ${r.q}`,
            maskedIdentifier: `PAN: ${maskPan(dd.pan)} · Sec ${dd.section}`,
            fy: r.fy,
            suiteId: 'tds',
            suiteName: 'TDS / TCS',
            subTab: 'filing',
            targetFilingId: r.id,
            description: `Deductor: ${name} · Paid ₹${Number(dd.amountPaid || 0).toLocaleString('en-IN')} · TDS ₹${Number(dd.tdsDeducted || 0).toLocaleString('en-IN')}`,
            suiteLocked: false,
          },
          [dd.name, dd.pan, dd.section, r.form, r.q, r.code],
          [name, dd.certNo || '', dd.paymentDate || '']
        );
      });
    });

    (state.fvuRecords || []).forEach((fv) => {
      if (fv.code && !isClientAllowed(fv.code)) return;
      pushCandidate(
        {
          id: `fvu-${fv.id}`,
          dedupeKey: `fvu|${fv.id}`,
          category: 'TDS',
          title: fv.fileName,
          clientCode: fv.code || 'TDS',
          recordType: `FVU / RPU Batch (${fv.form} ${fv.quarter})`,
          maskedIdentifier: `TAN: ${maskTan(fv.tan)}`,
          fy: fv.fy,
          suiteId: 'tds',
          suiteName: 'TDS / TCS',
          subTab: 'fvu',
          description: `${fv.processingStatus || 'Validated'} · Challans: ${fv.challanCount} · Deductees: ${fv.deducteeCount}`,
          suiteLocked: false,
        },
        [fv.fileName, fv.form, fv.quarter, fv.code || ''],
        [fv.tan, fv.fy, fv.processingStatus || '']
      );
    });
  }

  // 4. GST Suite: Registrations, Returns, Challans, Notices
  if (canGst) {
    (state.gstRegistrations || []).forEach((reg) => {
      if (!isClientAllowed(reg.code)) return;
      const name = clientNameByCode.get(reg.code.toUpperCase()) || reg.tradeName || reg.code;
      pushCandidate(
        {
          id: `gstreg-${reg.id}`,
          dedupeKey: `gstreg|${reg.gstin.toUpperCase()}`,
          category: 'GST',
          title: name,
          clientCode: reg.code,
          recordType: `GST Registration (${reg.registrationType})`,
          maskedIdentifier: `GSTIN: ${maskGstin(reg.gstin)}`,
          fy: state.ui.fy,
          suiteId: 'gst',
          suiteName: 'GST Suite',
          subTab: 'registrations',
          description: `${reg.stateName} · ${reg.status}`,
          suiteLocked: false,
        },
        [name, reg.tradeName, reg.code, reg.gstin],
        [reg.stateName, reg.registrationType, reg.status]
      );
    });

    (state.gstReturns || []).forEach((g) => {
      if (!isClientAllowed(g.code)) return;
      const name = clientNameByCode.get(g.code.toUpperCase()) || g.code;
      pushCandidate(
        {
          id: `gstret-${g.id}`,
          dedupeKey: `gstret|${g.id}`,
          category: 'GST',
          title: name,
          clientCode: g.code,
          recordType: `${g.returnType} (${g.period})`,
          maskedIdentifier: `GSTIN: ${maskGstin(g.gstin)}`,
          fy: g.fy,
          suiteId: 'gst',
          suiteName: 'GST Suite',
          subTab: 'returns_hub',
          description: `${g.returnType} · ${g.period} · ${g.status}`,
          suiteLocked: false,
        },
        [name, g.code, g.returnType, g.period, g.fy],
        [g.gstin, g.status, g.arn || '']
      );
    });

    (state.gstNotices || []).forEach((gn) => {
      if (!isClientAllowed(gn.code)) return;
      const name = clientNameByCode.get(gn.code.toUpperCase()) || gn.code;
      pushCandidate(
        {
          id: `gstnotice-${gn.id}`,
          dedupeKey: `gstnotice|${gn.id}`,
          category: 'GST',
          title: `${gn.formRef} · ${name}`,
          clientCode: gn.code,
          recordType: 'GST Statutory Notice',
          maskedIdentifier: `Ref: ${gn.refNo}`,
          fy: gn.fy,
          suiteId: 'gst',
          suiteName: 'GST Suite',
          subTab: 'notices',
          description: `${gn.remarks || gn.formRef} · Demand ₹${Number((gn.demandTax || 0) + (gn.demandInterest || 0) + (gn.demandPenalty || 0)).toLocaleString('en-IN')} · ${gn.status}`,
          suiteLocked: false,
        },
        [gn.formRef, gn.refNo, name, gn.code],
        [gn.remarks, gn.status]
      );
    });
  }

  // 5. Income Tax Suite: Filings, Computations, Imports, Challans 280, Notices
  if (canIt) {
    (state.itrFilings || []).forEach((itr) => {
      if (!isClientAllowed(itr.code)) return;
      const name = clientNameByCode.get(itr.code.toUpperCase()) || itr.code;
      pushCandidate(
        {
          id: `itr-${itr.id}`,
          dedupeKey: `itr|${itr.id}`,
          category: 'Income Tax',
          title: name,
          clientCode: itr.code,
          recordType: `${itr.itrForm} Filing`,
          maskedIdentifier: `PAN: ${maskPan(itr.pan)}`,
          fy: itr.fy,
          suiteId: 'incometax',
          suiteName: 'Income Tax',
          subTab: 'tracker',
          description: `${itr.itrForm} · ${itr.regime} · ${itr.status}`,
          suiteLocked: false,
        },
        [name, itr.code, itr.itrForm, itr.fy],
        [itr.pan, itr.status, itr.regime, itr.ackNo || '']
      );
    });

    (state.taxComputations || []).forEach((cmp) => {
      if (!isClientAllowed(cmp.code)) return;
      const name = clientNameByCode.get(cmp.code.toUpperCase()) || cmp.code;
      pushCandidate(
        {
          id: `cmp-${cmp.id}`,
          dedupeKey: `cmp|${cmp.id}`,
          category: 'Income Tax',
          title: name,
          clientCode: cmp.code,
          recordType: 'Tax Computation',
          maskedIdentifier: `${cmp.category}`,
          fy: cmp.fy,
          suiteId: 'incometax',
          suiteName: 'Income Tax',
          subTab: 'tracker',
          description: `Recommended: ${cmp.recommendedRegime} Regime`,
          suiteLocked: false,
        },
        [name, cmp.code, cmp.fy, cmp.category],
        [cmp.recommendedRegime, cmp.pan]
      );
    });

    (state.itImports || []).forEach((imp) => {
      if (!isClientAllowed(imp.code)) return;
      const name = clientNameByCode.get(imp.code.toUpperCase()) || imp.code;
      pushCandidate(
        {
          id: `itimp-${imp.id}`,
          dedupeKey: `itimp|${imp.id}`,
          category: 'Income Tax',
          title: `${imp.docType}: ${imp.fileName}`,
          clientCode: imp.code,
          recordType: `${imp.docType} Import`,
          maskedIdentifier: `PAN: ${maskPan(imp.pan)} · AY ${imp.ay}`,
          fy: imp.fy || state.ui.fy,
          suiteId: 'incometax',
          suiteName: 'Income Tax',
          subTab: 'imports',
          description: `${name} · ${imp.summary}`,
          suiteLocked: false,
        },
        [imp.fileName, imp.docType, name, imp.code],
        [imp.pan, imp.ay, imp.summary]
      );
    });

    (state.itNotices || []).forEach((itn) => {
      if (!isClientAllowed(itn.code)) return;
      const name = clientNameByCode.get(itn.code.toUpperCase()) || itn.code;
      pushCandidate(
        {
          id: `itnot-${itn.id}`,
          dedupeKey: `itnot|${itn.id}`,
          category: 'Income Tax',
          title: `${itn.sectionRef} · ${name}`,
          clientCode: itn.code,
          recordType: 'Income Tax Notice',
          maskedIdentifier: `DIN: ${itn.din || '—'} · PAN ${maskPan(itn.pan)}`,
          fy: itn.fy,
          suiteId: 'incometax',
          suiteName: 'Income Tax',
          subTab: 'notices_280',
          description: `Demand ₹${Number(itn.demandAmount || 0).toLocaleString('en-IN')} · ${itn.status}`,
          suiteLocked: false,
        },
        [itn.sectionRef, itn.din, name, itn.code],
        [itn.pan, itn.status, itn.replySummary]
      );
    });
  }

  // 6. Accounting Suite: Ledgers, Vouchers, Financial Statements, Fixed Assets
  if (canAcct) {
    (state.ledgerAccounts || []).forEach((la) => {
      if (!isClientAllowed(la.code)) return;
      const clientNm = clientNameByCode.get(la.code.toUpperCase()) || la.code;
      pushCandidate(
        {
          id: `ledger-${la.id}`,
          dedupeKey: `ledger|${la.id}`,
          category: 'Accounting',
          title: `${la.name} (${clientNm})`,
          clientCode: la.code,
          recordType: 'Ledger Account',
          maskedIdentifier:
            buildMaskedIdLine(
              [
                ['PAN', la.pan],
                ['GSTIN', la.gstin],
              ],
              maskers
            ) || la.nature,
          fy: state.ui.fy,
          suiteId: 'accounting',
          suiteName: 'Accounting',
          subTab: 'masters',
          description: `${la.nature} Ledger · Opening ₹${Number(la.openingBalance || 0).toLocaleString('en-IN')} ${la.openingType}`,
          suiteLocked: false,
        },
        [la.name, la.code, clientNm],
        [la.pan || '', la.gstin || '', la.nature]
      );
    });

    (state.accountingVouchers || []).forEach((v) => {
      if (!isClientAllowed(v.code)) return;
      const clientNm = clientNameByCode.get(v.code.toUpperCase()) || v.code;
      const ledgerSummary = (v.lines || []).map((l) => l.ledgerName).slice(0, 3).join(', ');
      pushCandidate(
        {
          id: `vch-${v.id}`,
          dedupeKey: `vch|${v.id}`,
          category: 'Accounting',
          title: `${v.voucherType} #${v.voucherNo} · ${clientNm}`,
          clientCode: v.code,
          recordType: `Accounting Voucher (${v.voucherType})`,
          maskedIdentifier: `${v.voucherDate} · ₹${Number(v.totalDebit || 0).toLocaleString('en-IN')}`,
          fy: v.fy,
          suiteId: 'accounting',
          suiteName: 'Accounting',
          subTab: 'vouchers',
          description: `${v.narration || ledgerSummary} · ${v.status}`,
          suiteLocked: false,
        },
        [v.voucherNo, v.voucherType, v.narration, v.referenceNo || '', clientNm, v.code],
        [ledgerSummary, v.voucherDate, v.status]
      );
    });

    // Financial Statements Entry (direct navigation to Trial Balance / P&L / Balance Sheet)
    const acctClients = Array.from(new Set((state.ledgerAccounts || []).map((l) => l.code)));
    acctClients.forEach((code) => {
      if (!isClientAllowed(code)) return;
      const clientNm = clientNameByCode.get(code.toUpperCase()) || code;
      pushCandidate(
        {
          id: `finstmt-${code}`,
          dedupeKey: `finstmt|${code}`,
          category: 'Accounting',
          title: `Financial Statements (TB / P&L / Balance Sheet) · ${clientNm}`,
          clientCode: code,
          recordType: 'Financial Statements',
          maskedIdentifier: 'Schedule III · Cash Flow · Schedules',
          fy: state.ui.fy,
          suiteId: 'accounting',
          suiteName: 'Accounting',
          subTab: 'financials',
          description: `Trial Balance, Profit & Loss, Balance Sheet & Cash Flow for ${clientNm}`,
          suiteLocked: false,
        },
        ['Financial Statements', 'Trial Balance', 'Profit and Loss', 'Balance Sheet', 'Cash Flow', clientNm, code],
        ['Schedule III', 'Notes to Accounts']
      );
    });
  }

  // 7. Banking & BRS Suite: Bank Accounts & Bank Statement Lines
  if (canBank) {
    (state.bankAccounts || []).forEach((ba) => {
      if (!isClientAllowed(ba.code)) return;
      const clientNm = clientNameByCode.get(ba.code.toUpperCase()) || ba.code;
      const acctLast4 = ba.accountNumber ? `***${ba.accountNumber.slice(-4)}` : '—';
      pushCandidate(
        {
          id: `bank-${ba.id}`,
          dedupeKey: `bank|${ba.id}`,
          category: 'Banking',
          title: `${ba.bankName} · ${clientNm}`,
          clientCode: ba.code,
          recordType: 'Bank Account (BRS)',
          maskedIdentifier: `Acct ${acctLast4} · IFSC ${ba.ifscCode}`,
          fy: state.ui.fy,
          suiteId: 'banking',
          suiteName: 'Banking & BRS',
          subTab: 'accounts',
          description: `${ba.accountHolderName} · ${ba.accountType}`,
          suiteLocked: false,
        },
        [ba.bankName, ba.accountHolderName, ba.code, clientNm],
        [ba.ifscCode, ba.branchName]
      );
    });

    (state.bankStatementLines || []).forEach((bl) => {
      if (!isClientAllowed(bl.code)) return;
      const clientNm = clientNameByCode.get(bl.code.toUpperCase()) || bl.code;
      const amt = bl.credit > 0 ? `+₹${bl.credit.toLocaleString('en-IN')}` : `-₹${bl.debit.toLocaleString('en-IN')}`;
      pushCandidate(
        {
          id: `bankline-${bl.id}`,
          dedupeKey: `bankline|${bl.id}`,
          category: 'Banking',
          title: `${bl.narration || 'Bank Statement Entry'} (${clientNm})`,
          clientCode: bl.code,
          recordType: 'Bank Statement Line',
          maskedIdentifier: `Ref: ${bl.referenceNo || '—'} · ${bl.txnDate}`,
          fy: bl.fy,
          suiteId: 'banking',
          suiteName: 'Banking & BRS',
          subTab: 'brs',
          description: `${amt} · ${bl.reconStatus} · ${bl.reviewStatus}`,
          suiteLocked: false,
        },
        [bl.narration, bl.referenceNo, bl.txnDate, clientNm, bl.code],
        [bl.reconStatus, bl.suggestedLedger || '']
      );
    });
  }

  // 8. Audit & Assurance Suite: Working Papers, 3CD Clauses & MSME 43B(h)
  if (canAudit) {
    (state.auditWorkpapers || []).forEach((wp) => {
      if (!isClientAllowed(wp.code)) return;
      const clientNm = clientNameByCode.get(wp.code.toUpperCase()) || wp.code;
      pushCandidate(
        {
          id: `auditwp-${wp.id}`,
          dedupeKey: `auditwp|${wp.id}`,
          category: 'Audit',
          title: `${wp.area} (${wp.saReference}) · ${clientNm}`,
          clientCode: wp.code,
          recordType: 'Audit Working Paper',
          maskedIdentifier: `Risk: ${wp.riskLevel} · Status: ${wp.status}`,
          fy: wp.fy,
          suiteId: 'audit',
          suiteName: 'Audit & Assurance',
          subTab: 'workpapers',
          description: wp.conclusion || `SA Verification · Prepared by ${wp.preparedBy}`,
          suiteLocked: false,
        },
        [wp.area, wp.saReference, clientNm, wp.code],
        [wp.conclusion, wp.status, wp.preparedBy]
      );
    });

    (state.auditClauses || []).forEach((cl) => {
      if (!isClientAllowed(cl.code)) return;
      const clientNm = clientNameByCode.get(cl.code.toUpperCase()) || cl.code;
      pushCandidate(
        {
          id: `auditcl-${cl.id}`,
          dedupeKey: `auditcl|${cl.id}`,
          category: 'Audit',
          title: `Form 3CD Clause ${cl.clauseNo}: ${cl.title}`,
          clientCode: cl.code,
          recordType: 'Form 3CD Audit Clause',
          maskedIdentifier: `${cl.status} · ${clientNm}`,
          fy: cl.fy,
          suiteId: 'audit',
          suiteName: 'Audit & Assurance',
          subTab: '3cd',
          description: cl.auditorNote || cl.title,
          suiteLocked: false,
        },
        [cl.clauseNo, cl.title, clientNm, cl.code],
        [cl.status, cl.auditorNote]
      );
    });
  }

  // 9. Payroll & HR Suite
  if (canPayroll) {
    (state.payrollEmployees || []).forEach((emp) => {
      if (!isClientAllowed(emp.code)) return;
      const clientNm = clientNameByCode.get(emp.code.toUpperCase()) || emp.code;
      pushCandidate(
        {
          id: `emp-${emp.id}`,
          dedupeKey: `emp|${emp.id}`,
          category: 'Payroll',
          title: `${emp.fullName} (${emp.empCode})`,
          clientCode: emp.code,
          recordType: 'Payroll Employee',
          maskedIdentifier: `PAN: ${maskPan(emp.pan)} · ${emp.taxRegime} Regime`,
          fy: state.ui.fy,
          suiteId: 'payroll',
          suiteName: 'Payroll & HR',
          subTab: 'employees',
          description: `${emp.designation} · ${emp.department} · Employer: ${clientNm}`,
          suiteLocked: false,
        },
        [emp.fullName, emp.empCode, emp.designation, emp.department, emp.code],
        [emp.pan, clientNm]
      );
    });
  }

  // 10. Documents, Compliance Tasks, Checklists, Proformas & MIS Reports
  if (canUtilities || canTds || canGst || canIt || canAcct || canAudit) {
    (state.documents || []).forEach((doc) => {
      if (!isClientAllowed(doc.code)) return;
      const docSuite: SuiteId = /gst/i.test(doc.category)
        ? 'gst'
        : /itr|26as/i.test(doc.category)
        ? 'incometax'
        : /audit/i.test(doc.category)
        ? 'audit'
        : canUtilities
        ? 'utilities'
        : 'tds';
      if (!getAuth(docSuite).authorized && !canUtilities) return;
      const name = clientNameByCode.get(doc.code.toUpperCase()) || doc.code;
      pushCandidate(
        {
          id: `doc-${doc.id}`,
          dedupeKey: `doc|${doc.id}`,
          category: 'Documents',
          title: `${doc.title} (${name})`,
          clientCode: doc.code,
          recordType: doc.category,
          maskedIdentifier: doc.fileName || doc.form || 'Vault Document',
          fy: doc.fy,
          suiteId: canUtilities ? 'utilities' : docSuite,
          suiteName: canUtilities ? 'Company & Vault' : docSuite.toUpperCase(),
          subTab: canUtilities ? 'vault' : 'documents',
          description: `${doc.category}${doc.q ? ` · ${doc.q}` : ''} · ${doc.status || 'Stored'}`,
          suiteLocked: false,
        },
        [doc.title, doc.fileName || '', doc.code, name],
        [doc.category, doc.fy, doc.remarks || '']
      );
    });
  }

  if (canUtilities) {
    (state.complianceTasks || []).forEach((t) => {
      if (t.code && !isClientAllowed(t.code)) return;
      pushCandidate(
        {
          id: `task-${t.id}`,
          dedupeKey: `task|${t.id}`,
          category: 'Documents',
          title: t.title,
          clientCode: t.code || 'PRACTICE',
          recordType: `Compliance Task (${t.suite})`,
          maskedIdentifier: `Due: ${t.dueDate} · ${t.status}`,
          fy: t.fy,
          suiteId: 'utilities',
          suiteName: 'Company & Vault',
          subTab: 'shared',
          description: `Assigned: ${t.assignedTo} · Priority: ${t.priority}`,
          suiteLocked: false,
        },
        [t.title, t.suite, t.code || ''],
        [t.assignedTo, t.status, t.priority]
      );
    });

    (state.complianceChecklists || []).forEach((chk) => {
      pushCandidate(
        {
          id: `chk-${chk.id}`,
          dedupeKey: `chk|${chk.id}`,
          category: 'Documents',
          title: chk.title,
          clientCode: 'CHECKLIST',
          recordType: `Checklist (${chk.returnCategory})`,
          maskedIdentifier: `${chk.completed ? 'Completed' : 'Pending'} · ${chk.priority}`,
          fy: state.ui.fy,
          suiteId: 'utilities',
          suiteName: 'Company & Vault',
          subTab: 'checklists',
          description: chk.description || `${chk.returnCategory}${chk.returnSubType ? ` · ${chk.returnSubType}` : ''} Checklist`,
          suiteLocked: false,
        },
        [chk.title, chk.returnCategory, chk.returnSubType || '', chk.priority],
        [chk.description || '', chk.completed ? 'Completed' : 'Pending']
      );
    });
  }

  if (canProformas) {
    (state.proformaRecords || []).forEach((pr) => {
      if (!isClientAllowed(pr.code)) return;
      pushCandidate(
        {
          id: `pro-${pr.id}`,
          dedupeKey: `pro|${pr.id}`,
          category: 'Documents',
          title: `${pr.templateName} (${pr.clientName})`,
          clientCode: pr.code,
          recordType: `Proforma ${pr.applicableAct}-Act`,
          maskedIdentifier: `${pr.templateId} · ${pr.status}`,
          fy: pr.fy,
          suiteId: 'proformas',
          suiteName: 'Proformas',
          subTab: 'working',
          description: `${pr.applicableRules} · Prepared by ${pr.preparedBy}`,
          suiteLocked: false,
        },
        [pr.templateName, pr.templateId, pr.clientName, pr.code],
        [pr.applicableRules, pr.status]
      );
    });
  }

  if (canMis) {
    pushCandidate(
      {
        id: 'mis-financial-ratios-report',
        dedupeKey: 'mis|financial-ratios',
        category: 'Suites',
        title: 'MIS Financial Ratios, Deferred Tax & Tax Analytics Report',
        clientCode: state.ui.client || 'MIS',
        recordType: 'MIS Analytics Report',
        maskedIdentifier: `FY ${state.ui.fy}`,
        fy: state.ui.fy,
        suiteId: 'mis',
        suiteName: 'MIS Analytics',
        subTab: 'dashboard',
        description: 'Profitability ratios, Book vs IT Depreciation deferred tax & compliance status',
        suiteLocked: false,
      },
      ['MIS Financial Ratios', 'Deferred Tax Report', 'Compliance Progress Report', 'MIS Analytics'],
      ['Effective Tax Rate', 'Ratios']
    );
  }

  if (canGlobalTax) {
    (state.globalForeignIncomes || []).forEach((fi) => {
      if (!isClientAllowed(fi.code)) return;
      pushCandidate(
        {
          id: `gt-fi-${fi.id}`,
          dedupeKey: `gtfi|${fi.id}`,
          category: 'Income Tax',
          title: `${fi.incomeCategory} · ${fi.countryName} (${fi.accountOrEntityName})`,
          clientCode: fi.code || 'GLOBAL',
          recordType: 'Foreign Income / Schedule FA',
          maskedIdentifier: `${fi.currency} ${fi.grossForeignAmount}`,
          fy: fi.fy,
          suiteId: 'global_tax',
          suiteName: 'Global Tax & DTAA',
          subTab: 'foreign_income',
          description: `INR ${Math.round(fi.grossInrAmount).toLocaleString('en-IN')} · FTC Withheld INR ${Math.round(fi.foreignTaxWithheldInr).toLocaleString('en-IN')}`,
          suiteLocked: false,
        },
        [fi.countryName, fi.incomeCategory, fi.accountOrEntityName, fi.code],
        [fi.currency, fi.treatyArticle || '']
      );
    });
    (state.tpTransactions || []).forEach((tp) => {
      if (!isClientAllowed(tp.code)) return;
      pushCandidate(
        {
          id: `gt-tp-${tp.id}`,
          dedupeKey: `gttp|${tp.id}`,
          category: 'Income Tax',
          title: `Form 3CEB · ${tp.aeName} (${tp.aeCountry})`,
          clientCode: tp.code || 'TP',
          recordType: `Transfer Pricing (${tp.methodSelected})`,
          maskedIdentifier: `Median ${tp.armLengthMedianPct}%`,
          fy: tp.fy,
          suiteId: 'global_tax',
          suiteName: 'Global Tax & DTAA',
          subTab: 'transfer_pricing',
          description: `${tp.transactionNature} · ${tp.inRange ? 'Within ALP Range' : `Adj INR ${tp.tpAdjustmentInr}`}`,
          suiteLocked: false,
        },
        [tp.aeName, tp.aeCountry, tp.transactionNature, tp.methodSelected, tp.code],
        [tp.form3cebStatus]
      );
    });
  }

  if (canCompanyTax) {
    (state.companyTaxRecords || []).forEach((ct) => {
      if (!isClientAllowed(ct.code)) return;
      pushCandidate(
        {
          id: `ct-rec-${ct.id}`,
          dedupeKey: `ctrec|${ct.id}`,
          category: 'Income Tax',
          title: `${ct.companyName} (${ct.companyType})`,
          clientCode: ct.code || 'CORP',
          recordType: 'Corporate Tax & MAT 115JB',
          maskedIdentifier: maskPan(ct.pan),
          fy: ct.fy,
          suiteId: 'company_tax',
          suiteName: 'Company Tax & MCA',
          subTab: 'tax_mat',
          description: `Normal Tax INR ${Math.round(ct.normalTaxTotal).toLocaleString('en-IN')} · MAT INR ${Math.round(ct.matTaxTotal).toLocaleString('en-IN')}`,
          suiteLocked: false,
        },
        [ct.companyName, ct.cin, ct.pan, ct.code, ct.companyType],
        ['MAT 115JB', '115BAA', 'ITR-6']
      );
    });
  }

  const allMatches = Array.from(dedupeMap.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.title.localeCompare(b.title);
  });

  const countsByCategory: Record<SearchCategory, number> = {
    All: allMatches.length,
    Clients: 0,
    TDS: 0,
    GST: 0,
    'Income Tax': 0,
    Accounting: 0,
    Banking: 0,
    Audit: 0,
    Payroll: 0,
    Documents: 0,
    Suites: 0,
  };

  allMatches.forEach((item) => {
    countsByCategory[item.category] = (countsByCategory[item.category] || 0) + 1;
  });

  const filtered =
    category === 'All' ? allMatches : allMatches.filter((item) => item.category === category);

  return {
    items: filtered.slice(0, limit),
    countsByCategory,
    totalMatched: allMatches.length,
  };
}

export function filterPermittedRecentRecords(
  recents: RecentlyAccessedRecord[],
  currentUser: AppUser | null,
  state?: Partial<AppState> | null
): RecentlyAccessedRecord[] {
  if (!currentUser || !currentUser.active) return [];
  const resolvedClientScope = resolveEffectiveAllowedClientCodes(currentUser, state);

  return recents.filter((r) => {
    if (!isUserAuthorizedForSuite(currentUser, r.suiteId).authorized) return false;
    if (resolvedClientScope !== 'ALL') {
      if (!r.clientCode) return false;
      if (!resolvedClientScope.has(r.clientCode.toUpperCase())) {
        return false;
      }
    }
    return true;
  });
}
