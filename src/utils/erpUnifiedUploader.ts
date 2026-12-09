import * as XLSX from 'xlsx';
import {
  AccountGroup,
  AccountingImportBatch,
  AccountingVoucher,
  AppState,
  ComplianceDocument,
  FixedAssetItem,
  ImportExportHistoryItem,
  LedgerAccount,
  TallyDatasetKind,
} from '../types';
import { parseTrialBalanceRowsToAccounting, parseZohoBooksPayload } from './accountingEngine';
import {
  parseSapOdataPayloadToNormalized,
  parseTallyXmlToNormalized,
  parseZohoPayloadToNormalized,
  synthesizeGroupsForLedgers,
  synthesizeMissingLedgersFromVouchers,
} from './erpConnectorsEngine';
import { resolveOrAutoCreateClientForUpload } from './clientAutoProvision';
import { decodeUploadedTextBuffer, parseAccountingAndFinancialXml } from './xmlFinancialEngine';
import { uid, todayISO } from './tds';

export type ErpUploadPreferredKind = 'auto' | 'xml' | 'tally' | 'zoho' | 'sap_b1' | 'sap_s4hana' | 'tb';

export interface UnifiedErpParsedPayload {
  sourceSoftware: AccountingImportBatch['sourceSoftware'];
  connectorFamily: 'tally' | 'zoho' | 'sap' | 'tb';
  companyName: string;
  fyDetected?: string;
  detectedDatasets: TallyDatasetKind[];
  groups: AccountGroup[];
  ledgers: LedgerAccount[];
  vouchers: AccountingVoucher[];
  fixedAssets: FixedAssetItem[];
  fileName: string;
  fileSizeKb: number;
  detailSummary: string;
  warnings: string[];
}

function mapSourceSoftware(label: string, fileName: string): AccountingImportBatch['sourceSoftware'] {
  const s = label.toLowerCase();
  if (label === 'SAP S/4HANA XML' || (s.includes('s/4') && s.includes('xml'))) return 'SAP S/4HANA XML';
  if (label === 'SAP Business One XML' || (s.includes('business one') && s.includes('xml'))) return 'SAP Business One XML';
  if (s.includes('s/4')) return 'SAP S/4HANA';
  if (s.includes('sap')) return 'SAP Business One';
  if (label === 'Zoho Books XML' || (s.includes('zoho') && /\.xml$/i.test(fileName))) return 'Zoho Books XML';
  if (s.includes('zoho')) {
    if (/\.json$/i.test(fileName)) return 'Zoho Books JSON';
    if (/\.xlsx?$/i.test(fileName)) return 'Zoho Books Excel';
    return 'Zoho Books CSV';
  }
  if (label === 'Financial Statements XML') return 'Financial Statements XML';
  if (s.includes('tally')) return 'TallyPrime XML';
  if (s.includes('trial')) return 'Trial Balance Spreadsheet';
  if (/\.xml$/i.test(fileName)) return 'Generic Accounting XML';
  return 'Excel Ledger';
}

function extractZohoCompanyHint(text: string): string | undefined {
  if (!text) return undefined;
  const jsonMatch =
    text.match(/"organization_name"\s*:\s*"([^"]+)"/i) ||
    text.match(/"company_name"\s*:\s*"([^"]+)"/i);
  if (jsonMatch?.[1]) return jsonMatch[1].trim();
  const xmlMatch =
    text.match(/<organization_name>([^<]+)<\/organization_name>/i) ||
    text.match(/<company_name>([^<]+)<\/company_name>/i);
  if (xmlMatch?.[1]) return xmlMatch[1].trim();
  return undefined;
}

/**
 * Pure parser for Tally XML, Zoho Books (XML/JSON/CSV/XLSX), SAP B1 / S/4HANA (XML/OData JSON/CSV/XLSX),
 * Financial Statements XML, and Trial Balance Spreadsheets.
 * Guarantees UTF-16LE / UTF-16BE / UTF-8 BOM decoding and preserves XXE DTD/ENTITY blocks.
 */
export async function parseErpFileUnified(params: {
  file: File | { name: string; size?: number; arrayBuffer: () => Promise<ArrayBuffer> };
  preferredKind?: ErpUploadPreferredKind;
  clientCodeHint?: string;
  fyHint: string;
}): Promise<UnifiedErpParsedPayload> {
  const buf = await params.file.arrayBuffer();
  if (buf.byteLength === 0) {
    throw new Error(`"${params.file.name}" is empty (0 bytes).`);
  }

  const fileSizeKb = Math.max(1, Math.round(buf.byteLength / 1024));
  const bytes = new Uint8Array(buf);
  const isBinaryOffice =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf);
  const decodedText = !isBinaryOffice ? decodeUploadedTextBuffer(buf) : '';
  const trimmed = decodedText.trim();
  const clientHint = params.clientCodeHint || 'AUTO';
  const pref = params.preferredKind || 'auto';

  // 1. XML documents (TallyPrime, Zoho XML, SAP B1/S4 XML, Atom OData XML, Financial Statements XML)
  if (trimmed.startsWith('<')) {
    if (pref === 'sap_b1' || pref === 'sap_s4hana') {
      const prod = pref === 'sap_s4hana' ? 'SAP S/4HANA' : 'SAP Business One';
      const sapNorm = parseSapOdataPayloadToNormalized(decodedText, prod, clientHint, params.fyHint);
      if (sapNorm.ledgers.length > 0 || sapNorm.vouchers.length > 0) {
        return {
          sourceSoftware: mapSourceSoftware(sapNorm.sourceSoftware, params.file.name),
          connectorFamily: 'sap',
          companyName: sapNorm.companyName || '',
          fyDetected: sapNorm.fyDetected || sapNorm.vouchers[0]?.fy || params.fyHint,
          detectedDatasets: sapNorm.detectedDatasets,
          groups: sapNorm.groups,
          ledgers: sapNorm.ledgers,
          vouchers: sapNorm.vouchers,
          fixedAssets: [],
          fileName: params.file.name,
          fileSizeKb,
          detailSummary: `${sapNorm.ledgers.length} ledger(s), ${sapNorm.vouchers.length} voucher(s)`,
          warnings: sapNorm.warnings,
        };
      }
    }

    if (pref === 'zoho') {
      const zohoNorm = parseZohoPayloadToNormalized(decodedText, clientHint, params.fyHint);
      if (zohoNorm.ledgers.length > 0 || zohoNorm.vouchers.length > 0) {
        return {
          sourceSoftware: mapSourceSoftware(zohoNorm.sourceSoftware, params.file.name),
          connectorFamily: 'zoho',
          companyName: zohoNorm.companyName || extractZohoCompanyHint(decodedText) || '',
          fyDetected: zohoNorm.fyDetected || zohoNorm.vouchers[0]?.fy || params.fyHint,
          detectedDatasets: zohoNorm.detectedDatasets,
          groups: zohoNorm.groups,
          ledgers: zohoNorm.ledgers,
          vouchers: zohoNorm.vouchers,
          fixedAssets: [],
          fileName: params.file.name,
          fileSizeKb,
          detailSummary: `${zohoNorm.ledgers.length} ledger(s), ${zohoNorm.vouchers.length} voucher(s)`,
          warnings: zohoNorm.warnings,
        };
      }
    }

    // Standard safe XML engine handles TallyPrime, Generic Financial XML, Zoho XML, and SAP XML auto-detection
    const xmlReport = parseAccountingAndFinancialXml(decodedText, {
      clientCode: clientHint,
      fy: params.fyHint,
      batchTag: `Unified ERP (${params.file.name})`,
    });
    const tallyNorm =
      xmlReport.format === 'TallyPrime XML'
        ? parseTallyXmlToNormalized(decodedText, clientHint, params.fyHint)
        : null;

    const groups = tallyNorm?.groups.length ? tallyNorm.groups : xmlReport.groups;
    const ledgers = tallyNorm?.ledgers.length ? tallyNorm.ledgers : xmlReport.ledgers;
    const vouchers = tallyNorm?.vouchers.length ? tallyNorm.vouchers : xmlReport.vouchers;
    const fyDetected = vouchers[0]?.fy || xmlReport.fyDetected || tallyNorm?.fyDetected || params.fyHint;
    const family: UnifiedErpParsedPayload['connectorFamily'] = xmlReport.format.includes('SAP')
      ? 'sap'
      : xmlReport.format.includes('Zoho')
      ? 'zoho'
      : 'tally';

    return {
      sourceSoftware: mapSourceSoftware(xmlReport.format, params.file.name),
      connectorFamily: family,
      companyName: xmlReport.companyName || tallyNorm?.companyName || '',
      fyDetected,
      detectedDatasets: tallyNorm?.detectedDatasets || ['Chart of Accounts', 'Ledgers', 'Journal Vouchers'],
      groups,
      ledgers,
      vouchers,
      fixedAssets: xmlReport.fixedAssets || [],
      fileName: params.file.name,
      fileSizeKb,
      detailSummary: `${ledgers.length} ledger(s), ${vouchers.length} voucher(s)${
        xmlReport.fixedAssets.length > 0 ? `, ${xmlReport.fixedAssets.length} asset(s)` : ''
      }`,
      warnings: xmlReport.validation.warnings || [],
    };
  }

  // 2. JSON payloads (SAP OData v2/v4 JSON, Zoho Books API JSON, or generic journal JSON)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsedJson: any = null;
    try {
      parsedJson = JSON.parse(trimmed);
    } catch {
      parsedJson = null;
    }
    const firstRow = Array.isArray(parsedJson)
      ? parsedJson[0]
      : Array.isArray(parsedJson?.value)
      ? parsedJson.value[0]
      : Array.isArray(parsedJson?.d?.results)
      ? parsedJson.d.results[0]
      : Array.isArray(parsedJson?.JournalEntries)
      ? parsedJson.JournalEntries[0]
      : parsedJson;

    const looksLikeSap =
      pref === 'sap_b1' ||
      pref === 'sap_s4hana' ||
      Boolean(
        parsedJson?.value ||
          parsedJson?.d?.results ||
          parsedJson?.JournalEntries ||
          parsedJson?.ChartOfAccounts ||
          firstRow?.JournalEntryLines ||
          firstRow?.AccountingDocument ||
          firstRow?.GLAccount ||
          firstRow?.JdtNum
      );

    if (looksLikeSap && pref !== 'zoho') {
      const isS4 =
        pref === 'sap_s4hana' ||
        Boolean(firstRow?.AccountingDocument || firstRow?.GLAccount || firstRow?.Items);
      const prod = isS4 ? 'SAP S/4HANA' : 'SAP Business One';
      const sapNorm = parseSapOdataPayloadToNormalized(decodedText, prod, clientHint, params.fyHint);
      return {
        sourceSoftware: mapSourceSoftware(sapNorm.sourceSoftware, params.file.name),
        connectorFamily: 'sap',
        companyName: sapNorm.companyName || '',
        fyDetected: sapNorm.fyDetected || sapNorm.vouchers[0]?.fy || params.fyHint,
        detectedDatasets: sapNorm.detectedDatasets,
        groups: sapNorm.groups,
        ledgers: sapNorm.ledgers,
        vouchers: sapNorm.vouchers,
        fixedAssets: [],
        fileName: params.file.name,
        fileSizeKb,
        detailSummary: `${sapNorm.ledgers.length} ledger(s), ${sapNorm.vouchers.length} voucher(s)`,
        warnings: sapNorm.warnings,
      };
    }

    const zohoNorm = parseZohoPayloadToNormalized(decodedText, clientHint, params.fyHint);
    const fallbackVouchers =
      zohoNorm.vouchers.length === 0 ? parseZohoBooksPayload(decodedText, clientHint, params.fyHint) : [];
    const vouchers = zohoNorm.vouchers.length > 0 ? zohoNorm.vouchers : fallbackVouchers;
    return {
      sourceSoftware: mapSourceSoftware(zohoNorm.sourceSoftware || 'Zoho Books JSON', params.file.name),
      connectorFamily: 'zoho',
      companyName: zohoNorm.companyName || extractZohoCompanyHint(decodedText) || '',
      fyDetected: zohoNorm.fyDetected || vouchers[0]?.fy || params.fyHint,
      detectedDatasets: zohoNorm.detectedDatasets,
      groups: zohoNorm.groups,
      ledgers: zohoNorm.ledgers,
      vouchers,
      fixedAssets: [],
      fileName: params.file.name,
      fileSizeKb,
      detailSummary: `${zohoNorm.ledgers.length} ledger(s), ${vouchers.length} voucher(s)`,
      warnings: zohoNorm.warnings,
    };
  }

  // 3. Spreadsheet / CSV / TSV files (Excel binary or decoded UTF-16/UTF-8 delimited)
  const wb =
    !isBinaryOffice && decodedText
      ? XLSX.read(decodedText, { type: 'string' })
      : XLSX.read(new Uint8Array(buf), { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) {
    throw new Error(`No worksheet found inside "${params.file.name}".`);
  }
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[];
  const headersJoined = rows[0] ? Object.keys(rows[0]).join(' ').toLowerCase() : '';

  const looksLikeSapCsv =
    pref === 'sap_b1' ||
    pref === 'sap_s4hana' ||
    /\b(jdt\s*num|accounting\s*document|gl\s*account|debit\s*credit\s*code|account\s*code)\b/i.test(headersJoined);

  if (looksLikeSapCsv) {
    const prod = pref === 'sap_s4hana' ? 'SAP S/4HANA' : 'SAP Business One';
    const sapNorm = parseSapOdataPayloadToNormalized(isBinaryOffice ? buf : decodedText, prod, clientHint, params.fyHint);
    if (sapNorm.ledgers.length > 0 || sapNorm.vouchers.length > 0) {
      return {
        sourceSoftware: mapSourceSoftware(sapNorm.sourceSoftware, params.file.name),
        connectorFamily: 'sap',
        companyName: sapNorm.companyName || '',
        fyDetected: sapNorm.fyDetected || params.fyHint,
        detectedDatasets: sapNorm.detectedDatasets,
        groups: sapNorm.groups,
        ledgers: sapNorm.ledgers,
        vouchers: sapNorm.vouchers,
        fixedAssets: [],
        fileName: params.file.name,
        fileSizeKb,
        detailSummary: `${sapNorm.ledgers.length} ledger(s), ${sapNorm.vouchers.length} voucher(s)`,
        warnings: sapNorm.warnings,
      };
    }
  }

  const looksLikeZohoCsv =
    pref === 'zoho' ||
    /journal\s*number|invoice\s*number|bill\s*number|reference\s*number|customer\s*name|vendor\s*name|paid\s*through/i.test(
      headersJoined
    );

  if (looksLikeZohoCsv) {
    const zohoNorm = parseZohoPayloadToNormalized(isBinaryOffice ? buf : decodedText, clientHint, params.fyHint);
    const zohoVouchers =
      zohoNorm.vouchers.length > 0
        ? zohoNorm.vouchers
        : parseZohoBooksPayload(isBinaryOffice ? buf : decodedText, clientHint, params.fyHint);
    if (zohoNorm.ledgers.length > 0 || zohoVouchers.length > 0) {
      return {
        sourceSoftware: mapSourceSoftware(zohoNorm.sourceSoftware || 'Zoho Books', params.file.name),
        connectorFamily: 'zoho',
        companyName: zohoNorm.companyName || extractZohoCompanyHint(decodedText) || '',
        fyDetected: zohoNorm.fyDetected || params.fyHint,
        detectedDatasets: zohoNorm.detectedDatasets,
        groups: zohoNorm.groups,
        ledgers: zohoNorm.ledgers,
        vouchers: zohoVouchers,
        fixedAssets: [],
        fileName: params.file.name,
        fileSizeKb,
        detailSummary: `${zohoNorm.ledgers.length} ledger(s), ${zohoVouchers.length} voucher(s)`,
        warnings: zohoNorm.warnings,
      };
    }
  }

  // Trial Balance Excel / CSV fallback
  const tbParsed = parseTrialBalanceRowsToAccounting({
    rows,
    clientCode: clientHint,
    fy: params.fyHint,
  });
  if (tbParsed.ledgers.length > 0) {
    return {
      sourceSoftware: 'Trial Balance Spreadsheet',
      connectorFamily: 'tb',
      companyName: tbParsed.companyNameHint || '',
      fyDetected: params.fyHint,
      detectedDatasets: ['Trial Balance', 'Chart of Accounts', 'Ledgers'],
      groups: tbParsed.groups,
      ledgers: tbParsed.ledgers,
      vouchers: [],
      fixedAssets: [],
      fileName: params.file.name,
      fileSizeKb,
      detailSummary: `${tbParsed.ledgers.length} Trial Balance ledger head(s)`,
      warnings: [],
    };
  }

  // Final Zoho sheet attempt if Trial Balance headers did not match
  const zohoFallback = parseZohoPayloadToNormalized(isBinaryOffice ? buf : decodedText, clientHint, params.fyHint);
  if (zohoFallback.ledgers.length > 0 || zohoFallback.vouchers.length > 0) {
    return {
      sourceSoftware: mapSourceSoftware(zohoFallback.sourceSoftware, params.file.name),
      connectorFamily: 'zoho',
      companyName: zohoFallback.companyName || '',
      fyDetected: zohoFallback.fyDetected || params.fyHint,
      detectedDatasets: zohoFallback.detectedDatasets,
      groups: zohoFallback.groups,
      ledgers: zohoFallback.ledgers,
      vouchers: zohoFallback.vouchers,
      fixedAssets: [],
      fileName: params.file.name,
      fileSizeKb,
      detailSummary: `${zohoFallback.ledgers.length} ledger(s), ${zohoFallback.vouchers.length} voucher(s)`,
      warnings: zohoFallback.warnings,
    };
  }

  throw new Error(
    `No recognized Tally XML, Zoho Books (XML/JSON/CSV/XLSX), SAP (XML/OData JSON/CSV), or Trial Balance records detected in "${params.file.name}".`
  );
}

/**
 * Atomic AppState committer modeled on TdsSuiteWorkspace's handleUploadFvuBatchAtomic.
 * Runs all client auto-creation, ledger/group synthesis, voucher deduplication, document vault logging,
 * and UI client/FY sync inside a SINGLE functional state update `prev => next` to prevent stale closures.
 */
export function commitErpPayloadAtomic(
  prev: AppState,
  params: {
    parsed: UnifiedErpParsedPayload;
    preferredClientCode?: string;
    actor: string;
  }
): {
  nextState: AppState;
  resolvedCode: string;
  clientName: string;
  autoCreated: boolean;
  resolvedFy: string;
  ledgersAdded: number;
  vouchersAdded: number;
  duplicatesSkipped: number;
} {
  const { parsed, preferredClientCode, actor } = params;
  const activeFy = prev.ui?.fy || '2026-27';
  const resolvedFy = parsed.vouchers[0]?.fy || parsed.fyDetected || activeFy;

  const autoProvision = resolveOrAutoCreateClientForUpload({
    state: prev,
    preferredClientCode: preferredClientCode || prev.ui?.client || undefined,
    companyNameHint: parsed.companyName || undefined,
    fileName: parsed.fileName,
    suiteKey: 'accounting',
    actor,
  });

  const resolvedCode = autoProvision.resolvedCode;

  // Synthesize missing ledgers from imported vouchers first so all referenced groups can be guaranteed
  const synthesizedLedgers = synthesizeMissingLedgersFromVouchers(
    parsed.ledgers,
    parsed.vouchers,
    resolvedCode,
    parsed.connectorFamily
  );

  // Bind groups cleanly and synthesize fallback groups so zero orphan groupIds remain
  const existingClientGroups = (prev.accountGroups || []).filter((g) => g.code === resolvedCode);
  const existingGroupNames = new Set(existingClientGroups.map((g) => g.name.toLowerCase()));
  const existingGroupIds = new Set(existingClientGroups.map((g) => g.id));

  const incomingBoundGroups = parsed.groups
    .map((g) => ({ ...g, code: resolvedCode }))
    .filter((g) => !existingGroupIds.has(g.id) && !existingGroupNames.has(g.name.toLowerCase()));

  const boundGroups = synthesizeGroupsForLedgers(
    synthesizedLedgers.map((l) => ({ ...l, code: resolvedCode })),
    resolvedCode,
    parsed.connectorFamily,
    [...existingClientGroups, ...incomingBoundGroups]
  ).filter((g) => !existingGroupIds.has(g.id));

  const validGroupIds = new Set([
    ...existingClientGroups.map((g) => g.id),
    ...boundGroups.map((g) => g.id),
  ]);

  const existingAllLedgers = prev.ledgerAccounts || [];
  const existingClientMap = new Map(
    existingAllLedgers
      .filter((l) => l.code === resolvedCode)
      .map((l) => [l.name.toLowerCase(), l])
  );

  const incomingByName = new Map(
    synthesizedLedgers.map((l) => [l.name.toLowerCase(), { ...l, code: resolvedCode }])
  );
  const updatedLedgers = existingAllLedgers.map((l) => {
    if (l.code !== resolvedCode) return l;
    const inc = incomingByName.get(l.name.toLowerCase());
    if (!inc) return l;
    if (parsed.connectorFamily === 'tb') {
      return {
        ...l,
        openingBalance: inc.openingBalance,
        openingType: inc.openingType,
        nature: inc.nature,
        groupId: validGroupIds.has(inc.groupId) ? inc.groupId : l.groupId,
        isBankLedger: l.isBankLedger || inc.isBankLedger,
      };
    }
    const shouldEnrichOpening = (l.openingBalance || 0) === 0 && (inc.openingBalance || 0) > 0;
    const hasOrphanGroup = !validGroupIds.has(l.groupId) && validGroupIds.has(inc.groupId);
    if (!shouldEnrichOpening && !hasOrphanGroup) return l;
    return {
      ...l,
      openingBalance: shouldEnrichOpening ? inc.openingBalance : l.openingBalance,
      openingType: shouldEnrichOpening ? inc.openingType : l.openingType,
      nature: inc.nature || l.nature,
      groupId: hasOrphanGroup ? inc.groupId : l.groupId,
      isBankLedger: l.isBankLedger || inc.isBankLedger,
    };
  });

  const freshLedgers = synthesizedLedgers
    .map((l) => ({ ...l, code: resolvedCode }))
    .filter((l) => !existingClientMap.has(l.name.toLowerCase()));

  const existingVKeys = new Set(
    (prev.accountingVouchers || [])
      .filter((v) => v.code === resolvedCode && v.fy === resolvedFy)
      .map((v) => `${v.voucherDate}|${v.voucherNo}|${v.totalDebit.toFixed(2)}`)
  );
  const uniqueVouchers = parsed.vouchers
    .map((v) => ({ ...v, code: resolvedCode, fy: v.fy || resolvedFy }))
    .filter((v) => !existingVKeys.has(`${v.voucherDate}|${v.voucherNo}|${v.totalDebit.toFixed(2)}`));
  const duplicatesSkipped = Math.max(0, parsed.vouchers.length - uniqueVouchers.length);

  const boundAssets = parsed.fixedAssets.map((fa) => ({
    ...fa,
    code: resolvedCode,
    fy: fa.fy || resolvedFy,
  }));

  const batch: AccountingImportBatch = {
    id: `imp-${uid()}`,
    timestamp: new Date().toISOString(),
    code: resolvedCode,
    sourceSoftware: parsed.sourceSoftware,
    fileName: parsed.fileName,
    ledgersImported: freshLedgers.length,
    vouchersImported: uniqueVouchers.length,
    duplicatesSkipped,
    summary: `${parsed.sourceSoftware} (${autoProvision.client.name}): ${freshLedgers.length} new ledgers, ${uniqueVouchers.length} vouchers${
      parsed.detectedDatasets?.length ? ` · ${parsed.detectedDatasets.slice(0, 4).join(', ')}` : ''
    }`,
  };

  const docRecord: ComplianceDocument = {
    id: `doc-erp-${uid()}`,
    code: resolvedCode,
    suite: 'Accounting',
    fy: resolvedFy,
    q: 'Annual',
    form: parsed.sourceSoftware,
    category: 'Other Supporting Doc',
    title: `${parsed.sourceSoftware} — ${parsed.fileName}`,
    refNo: batch.id,
    docDate: todayISO(),
    fileName: parsed.fileName,
    fileSize: `${parsed.fileSizeKb} KB`,
    status: 'Verified',
    remarks: `${freshLedgers.length} ledgers & ${uniqueVouchers.length} vouchers imported`,
    updatedAt: todayISO(),
    linkedImportId: batch.id,
  };

  const yearStart = parseInt(resolvedFy.slice(0, 4), 10);
  const yearMode = Number.isFinite(yearStart) && yearStart >= 2026 ? 'ty' : prev.ui.yearMode || 'fy';
  const histFormat: 'JSON' | 'TXT' | 'FVU' | 'XLSX' | 'PDF' | 'XML' = /\.xml$/i.test(parsed.fileName)
    ? 'XML'
    : /\.json$/i.test(parsed.fileName)
    ? 'JSON'
    : 'XLSX';

  const historyEntry: ImportExportHistoryItem = {
    id: `imph-${uid()}`,
    timestamp: new Date().toISOString(),
    direction: 'Import',
    suite: 'Accounting',
    format: histFormat,
    fileName: parsed.fileName,
    recordCount: freshLedgers.length + uniqueVouchers.length,
    status: parsed.warnings.length > 0 ? 'With Warnings' : 'Success',
    notes: batch.summary,
  };

  const nextState: AppState = {
    ...prev,
    clients: autoProvision.clients,
    deductors: autoProvision.deductors,
    ui: {
      ...prev.ui,
      client: resolvedCode,
      fy: resolvedFy,
      ty: resolvedFy,
      yearMode,
    },
    accountGroups: [...(prev.accountGroups || []), ...boundGroups],
    ledgerAccounts: [...updatedLedgers, ...freshLedgers],
    accountingVouchers: [...uniqueVouchers, ...(prev.accountingVouchers || [])],
    fixedAssets: [...boundAssets, ...(prev.fixedAssets || [])],
    accountingImports: [batch, ...(prev.accountingImports || [])].slice(0, 200),
    documents: [docRecord, ...(prev.documents || [])],
    importHistory: [historyEntry, ...(prev.importHistory || [])].slice(0, 150),
  };

  return {
    nextState,
    resolvedCode,
    clientName: autoProvision.client.name,
    autoCreated: autoProvision.autoCreated,
    resolvedFy,
    ledgersAdded: freshLedgers.length,
    vouchersAdded: uniqueVouchers.length,
    duplicatesSkipped,
  };
}
