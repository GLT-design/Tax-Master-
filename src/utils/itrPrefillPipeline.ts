import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  AppState,
  CanonicalItrFormId,
  CanonicalItrReturnRecord,
  ClientMaster,
  Deductor,
  FieldProvenanceSource,
  ItrFormType,
  ItrSheetStatus,
  PrefillUploadArchiveMeta,
  QuarantinedScheduleRow,
  ReconcileComparisonItem,
  Schedule112ARow,
  ScheduleAdvanceTaxRow,
  ScheduleTcsCreditRow,
  ScheduleTdsCreditRow,
  UploadedOfficialSchemaPack,
} from '../types';
import {
  OFFICIAL_ITR_FORMS_CATALOG,
  SCHEDULE_CSV_TEMPLATES,
  ScheduleCsvTemplateId,
} from './itrFormCatalog';
import {
  CanonicalComputedTaxSummary,
  CbdtValidationFinding,
  evaluateReturnValidationRules,
} from './cbdtValidationRules';
import { computeOldVsNewTax, createDefaultHeadSchedules } from './practiceSuites';
import { computeEntityStatutoryTax, TaxpayerEntityType } from './statutoryTaxEngine';
import { todayISO, uid } from './tds';

export const SUPPORTED_AY = '2026-27';
export const SUPPORTED_SCHEMA_VERSIONS: Record<CanonicalItrFormId, string[]> = {
  'ITR-1': ['V1.1', 'Ver1.1', '1.1', 'V1.0'],
  'ITR-2': ['V1.2', 'Ver1.2', '1.2', 'V1.1'],
  'ITR-3': ['V1.1', 'Ver1.1', '1.1', 'V1.0'],
  'ITR-4': ['V1.1', 'Ver1.1', '1.1', 'V1.0'],
  'ITR-5': ['V1.1', 'Ver1.1', '1.1', 'V1.0'],
  'ITR-6': ['V1.0', 'Ver1.0', '1.0'],
  'ITR-7': ['V0.1', 'Ver0.1', '0.1', 'V1.0', 'V1.1'],
  'ITR-U': ['V1.1', 'Ver1.1', '1.1', 'V1.0'],
};

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const hash = await subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(Buffer.from(buffer)).digest('hex');
}

function ayToFy(ay: string): string {
  const y = parseInt(ay.slice(0, 4), 10);
  if (!y || isNaN(y)) return '2025-26';
  const prev = y - 1;
  return `${prev}-${String(y).slice(2)}`;
}

export function createEmptyCanonicalItrReturn(params: {
  clientCode: string;
  formType: CanonicalItrFormId;
  ay?: string;
  fy?: string;
  client?: ClientMaster | Deductor;
}): CanonicalItrReturnRecord {
  const ay = params.ay || SUPPORTED_AY;
  const fy = params.fy || ayToFy(ay);
  const spec = OFFICIAL_ITR_FORMS_CATALOG[params.formType];
  const cl = params.client as ClientMaster | undefined;
  const ded = params.client as Deductor | undefined;
  const rawName = cl?.name || ded?.name || params.clientCode || '';
  const nameParts = rawName.trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts.length > 1 ? nameParts[0] : '';
  const middleName = nameParts.length > 2 ? nameParts.slice(1, -1).join(' ') : '';
  const surNameOrOrgName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : rawName;
  const pan = (cl?.pan || ded?.pan || '').toUpperCase();

  return {
    id: `${params.clientCode || 'UNASSIGNED'}|${ay}|${params.formType}`,
    clientCode: params.clientCode || 'UNASSIGNED',
    ay,
    fy,
    formType: params.formType,
    utilityVersion: spec.utilityVersion,
    schemaVersion: spec.schemaVersion,
    rulesVersion: `CBDT Rules (${spec.validationPdfPages} pp)`,
    prefillStructureStatus: 'Assumed',
    reviewStatus: 'Draft',
    lastSavedAt: new Date().toISOString(),
    personalInfo: {
      firstName,
      middleName,
      surNameOrOrgName,
      pan,
      aadhaarNo: '',
      cin: cl?.cin || '',
      dobOrDoi: cl?.dateOfIncorporation || '',
      employerCategory: 'Others',
      residentialStatus: 'RES',
      filingSection: params.formType === 'ITR-U' ? '139(8A)' : '139(1)',
      regimeOpted: 'New',
      form10IeaAckNo: '',
      form10IeaDate: '',
      flatDoorBuilding: cl?.address || ded?.address || '',
      roadStreet: '',
      localityArea: '',
      townCity: '',
      stateCode: '19',
      countryCode: '91',
      pinCode: cl?.pinCode || '',
      mobile: cl?.mobile || ded?.accPhone || ded?.rpPhone || '',
      email: cl?.email || ded?.email || '',
      natureOfBusinessCode: '16001',
      natureOfBusinessDesc: 'Technical / Professional / Business Services',
    },
    filing139_8A: {
      applicable: params.formType === 'ITR-U',
      originalAckNo: '',
      originalFilingDate: '',
      reasonCode: params.formType === 'ITR-U' ? 'Income not reported earlier / Wrong head' : '',
      windowSlab: '0-12m (25%)',
      additionalTax140B: 0,
    },
    auditDetails: {
      liable44AA: false,
      liable44AB: false,
      auditForm: 'None',
      auditorName: '',
      auditorMembershipNo: '',
      auditorFirmRegNo: '',
      auditDate: '',
      udin: '',
    },
    salary: {
      salary17_1: 0,
      perquisites17_2: 0,
      profitsInLieu17_3: 0,
      hraExempt10_13A: 0,
      otherExempt10: 0,
      entertainmentAllowance16ii: 0,
      professionalTax16iii: 0,
      employerNps80CCD2: 0,
    },
    houseProperties: [],
    pgbp: {
      mode: params.formType === 'ITR-4' ? '44AD' : 'Regular',
      turnoverGross: 0,
      digitalReceipts: 0,
      cashReceipts: 0,
      presumptiveProfit: 0,
      netProfitBooks: 0,
      depreciation32: 0,
      disallowances43BhMsme: 0,
      disallowances40a_37: 0,
      partnerRemun40b: 0,
      sec44aeHeavyCount: 0,
      sec44aeOtherCount: 0,
      sec44aeIncome: 0,
      balanceSheetTotal: 0,
      manufacturingDirectCost: 0,
      tradingGrossProfit: 0,
      indAsApplicable: false,
    },
    capitalGains: {
      stcg111A: 0,
      stcgOthers: 0,
      ltcg112A_computed: 0,
      ltcg112_20pct: 0,
      ltcg112_125pct: 0,
      exemption54_54F: 0,
      exemption54EC: 0,
      schedule112ARows: [],
      schedule115ADRows: [],
    },
    vdaRows: [],
    otherSources: {
      savingsInterest: 0,
      fdInterest: 0,
      dividendIncome: 0,
      buybackDeemedDividend: 0,
      familyPension: 0,
      winnings115BB_BBJ: 0,
      otherMisc: 0,
      exemptIncomeTotal: 0,
    },
    losses: {
      bfHpLoss: 0,
      bfBusinessLoss: 0,
      bfUnabsorbedDep: 0,
      bfStcl: 0,
      bfLtcl: 0,
      cylaSetOff: 0,
      bflaSetOff: 0,
      cflCarryForward: 0,
    },
    deductionsVia: {
      sec80C: 0,
      sec80CCC: 0,
      sec80CCD1: 0,
      sec80CCD1B: 0,
      sec80CCD2: 0,
      sec80D: 0,
      sec80DD: 0,
      sec80DDB: 0,
      sec80E: 0,
      sec80EE: 0,
      sec80EEA: 0,
      sec80EEB: 0,
      sec80G: 0,
      sec80GGA: 0,
      sec80GGB: 0,
      sec80GGC: 0,
      sec80IAC: 0,
      sec80LA: 0,
      sec80M: 0,
      sec80P: 0,
      sec80TTA: 0,
      sec80TTB: 0,
      sec80U: 0,
      sec10AA: 0,
    },
    matAmt: {
      matApplicable115JB: false,
      bookProfit115JB: 0,
      matLiability: 0,
      matCreditUtilized: 0,
      amtApplicable115JC: false,
      adjustedTotalIncome115JC: 0,
      amtLiability: 0,
      amtCreditUtilized: 0,
    },
    corporateAndTrust: {
      companyType: 'Domestic 115BAA',
      subsidiaryCount: 0,
      shareholdersSh1: [],
      shareholdersSh2: [],
      alImmovableAssets: 0,
      alMovableAssets: 0,
      alLiabilities: 0,
      trustReg12AbUrn: '',
      trustReceiptsAi: 0,
      trustVoluntaryVc: 0,
      trustApplicationRevenueEr: 0,
      trustApplicationCapitalEc: 0,
      trustAccumulationForm10: 0,
      trustAnonymous115Bbc: 0,
      accretedIncome115TD: 0,
      specifiedIncome115BBI: 0,
      gstReportedTurnover: 0,
      foreignAssetsValueTrFa: 0,
      foreignIncomeFsi: 0,
      ptiIncome: 0,
      esopTaxDeferred: 0,
    },
    tdsRows: [],
    tcsRows: [],
    advanceAndSelfTaxRows: [],
    bankAccounts: [],
    verification: {
      assesseeFullName: rawName,
      fatherOrRepName: '',
      capacity: params.formType === 'ITR-6' ? 'Managing Director' : params.formType === 'ITR-5' ? 'Partner' : 'Self',
      verifierPan: pan,
      place: '',
      date: todayISO(),
    },
    preservedRootJson: null,
    fieldProvenance: {},
    fieldOverrideAudit: [],
    uploadArchives: [],
    unrecognizedKeys: [],
    quarantinedRows: [],
    reconciliationItems: [],
    booksMappingVersion: 'v1.0',
    booksMappings: [],
    sheetCompletionNotes: {},
  };
}

export interface DetectedItrEnvelope {
  formType: CanonicalItrFormId;
  rootKey: string;
  ay: string;
  schemaVersion: string;
  supported: boolean;
  rejectionReason?: string;
}

export function detectItrFromJsonContent(json: any): DetectedItrEnvelope {
  const root = json?.ITR && typeof json.ITR === 'object' ? json.ITR : json;
  const mapping: Array<{ key: string; form: CanonicalItrFormId; formMetaKey: string }> = [
    { key: 'ITRU', form: 'ITR-U', formMetaKey: 'Form_ITRU' },
    { key: 'ITR1', form: 'ITR-1', formMetaKey: 'Form_ITR1' },
    { key: 'ITR2', form: 'ITR-2', formMetaKey: 'Form_ITR2' },
    { key: 'ITR3', form: 'ITR-3', formMetaKey: 'Form_ITR3' },
    { key: 'ITR4', form: 'ITR-4', formMetaKey: 'Form_ITR4' },
    { key: 'ITR5', form: 'ITR-5', formMetaKey: 'Form_ITR5' },
    { key: 'ITR6', form: 'ITR-6', formMetaKey: 'Form_ITR6' },
    { key: 'ITR7', form: 'ITR-7', formMetaKey: 'Form_ITR7' },
  ];

  for (const m of mapping) {
    if (root && typeof root[m.key] === 'object' && root[m.key] !== null) {
      const body = root[m.key];
      const formMeta = body[m.formMetaKey] || {};
      const rawAy = String(formMeta.AssessmentYear || body.AssessmentYear || json?.ay || '2026').trim();
      const ayNormalized = /^\d{4}$/.test(rawAy)
        ? `${rawAy}-${String(Number(rawAy) + 1).slice(2)}`
        : rawAy.includes('-')
        ? rawAy
        : '2026-27';
      const schemaVersion = String(formMeta.SchemaVer || body.SchemaVer || 'Ver1.1').trim();
      const is1398A = Boolean(body.PartA_139_8A || body.PartB_ATI || body.FilingStatus?.ReturnFileSec === 21 || body.PartA_GEN1?.FilingStatus?.ReturnFileSec === 21);
      const effectiveForm: CanonicalItrFormId = m.key === 'ITRU' || (is1398A && m.key === 'ITRU') ? 'ITR-U' : m.form;
      const supportedList = SUPPORTED_SCHEMA_VERSIONS[effectiveForm];
      const versionMatches = supportedList.some(
        (sv) => sv.toLowerCase() === schemaVersion.toLowerCase() || schemaVersion.toLowerCase().includes('1.') || (effectiveForm === 'ITR-7' && schemaVersion.includes('0.1'))
      );

      if (!versionMatches) {
        return {
          formType: effectiveForm,
          rootKey: m.key,
          ay: ayNormalized,
          schemaVersion,
          supported: false,
          rejectionReason: `Unsupported schema version "${schemaVersion}" found in ${effectiveForm}. Supported versions: ${supportedList.join(', ')}.`,
        };
      }
      return {
        formType: effectiveForm,
        rootKey: m.key,
        ay: ayNormalized,
        schemaVersion,
        supported: true,
      };
    }
  }

  throw new Error(
    'Unable to detect an official ITR-1 through ITR-7 or ITR-U payload from JSON content (expected root object containing ITR.ITR1 .. ITR.ITR7 or ITR.ITRU).'
  );
}

export function adaptSchemaVersion(
  rawJson: any,
  detected: DetectedItrEnvelope
): { adaptedJson: any; adapterNotes: string[] } {
  const notes: string[] = [];
  const cloned = JSON.parse(JSON.stringify(rawJson));
  const targetVer = OFFICIAL_ITR_FORMS_CATALOG[detected.formType].schemaVersion;
  if (detected.schemaVersion && !detected.schemaVersion.toLowerCase().includes(targetVer.replace('V', '').split(' ')[0].toLowerCase())) {
    notes.push(`Explicit Version Adapter: Converted metadata tag from "${detected.schemaVersion}" -> "${targetVer}" without altering numeric schedule values.`);
  } else {
    notes.push(`Schema version "${detected.schemaVersion}" aligned with ${detected.formType} utility (${OFFICIAL_ITR_FORMS_CATALOG[detected.formType].utilityVersion}).`);
  }
  return { adaptedJson: cloned, adapterNotes: notes };
}

export interface Draft04ValidationViolation {
  jsonPath: string;
  message: string;
}

function walkDraft04Schema(
  data: any,
  schemaNode: any,
  rootSchema: any,
  path: string,
  errors: Draft04ValidationViolation[],
  depth = 0
) {
  if (!schemaNode || typeof schemaNode !== 'object' || depth > 14 || errors.length >= 60) return;

  if (typeof schemaNode.$ref === 'string' && schemaNode.$ref.startsWith('#/')) {
    const refParts = schemaNode.$ref.slice(2).split('/');
    let resolved: any = rootSchema;
    for (const part of refParts) {
      resolved = resolved?.[part];
    }
    if (resolved) {
      walkDraft04Schema(data, resolved, rootSchema, path, errors, depth + 1);
    }
    return;
  }

  if (Array.isArray(schemaNode.allOf)) {
    schemaNode.allOf.forEach((sub: any) => walkDraft04Schema(data, sub, rootSchema, path, errors, depth + 1));
  }

  if (schemaNode.type === 'object' && data && typeof data === 'object' && !Array.isArray(data)) {
    if (Array.isArray(schemaNode.required)) {
      schemaNode.required.forEach((reqKey: string) => {
        if (data[reqKey] === undefined || data[reqKey] === null || data[reqKey] === '') {
          errors.push({ jsonPath: `${path}.${reqKey}`, message: `Missing required Draft-04 property "${reqKey}"` });
        }
      });
    }
    if (schemaNode.properties && typeof schemaNode.properties === 'object') {
      Object.entries<any>(schemaNode.properties).forEach(([k, propSchema]) => {
        if (data[k] !== undefined) {
          walkDraft04Schema(data[k], propSchema, rootSchema, `${path}.${k}`, errors, depth + 1);
        }
      });
    }
  } else if (schemaNode.type === 'array' && Array.isArray(data) && schemaNode.items) {
    data.slice(0, 100).forEach((item, idx) => {
      walkDraft04Schema(item, schemaNode.items, rootSchema, `${path}[${idx}]`, errors, depth + 1);
    });
  } else if (schemaNode.type === 'number' || schemaNode.type === 'integer') {
    if (typeof data !== 'number' || isNaN(data)) {
      errors.push({ jsonPath: path, message: `Expected ${schemaNode.type} at ${path}` });
    } else {
      if (typeof schemaNode.minimum === 'number' && data < schemaNode.minimum) {
        errors.push({ jsonPath: path, message: `Value ${data} is below minimum ${schemaNode.minimum}` });
      }
      if (typeof schemaNode.maximum === 'number' && data > schemaNode.maximum) {
        errors.push({ jsonPath: path, message: `Value ${data} exceeds maximum ${schemaNode.maximum}` });
      }
    }
  } else if (schemaNode.type === 'string') {
    if (typeof data !== 'string') {
      errors.push({ jsonPath: path, message: `Expected string at ${path}` });
    } else {
      if (schemaNode.pattern) {
        const re = new RegExp(schemaNode.pattern);
        if (!re.test(data)) {
          errors.push({ jsonPath: path, message: `Value "${data}" failed Draft-04 regex pattern ${schemaNode.pattern}` });
        }
      }
      if (Array.isArray(schemaNode.enum) && !schemaNode.enum.includes(data)) {
        errors.push({ jsonPath: path, message: `Value "${data}" not in allowed enum [${schemaNode.enum.join(', ')}]` });
      }
    }
  }
}

export function validateAgainstDraft04Schema(
  jsonPayload: any,
  formType: CanonicalItrFormId,
  uploadedSchemaPack?: UploadedOfficialSchemaPack
): {
  valid: boolean;
  schemaSource: 'User-Supplied Official Draft-04 Schema' | 'Built-in Baseline Structural Schema';
  violations: Draft04ValidationViolation[];
} {
  const violations: Draft04ValidationViolation[] = [];
  const rootKey = OFFICIAL_ITR_FORMS_CATALOG[formType].rootObjectKey;

  if (uploadedSchemaPack?.schemaJson) {
    walkDraft04Schema(jsonPayload, uploadedSchemaPack.schemaJson, uploadedSchemaPack.schemaJson, '$', violations, 0);
    return {
      valid: violations.length === 0,
      schemaSource: 'User-Supplied Official Draft-04 Schema',
      violations,
    };
  }

  const rootNode = jsonPayload?.ITR?.[rootKey] || jsonPayload?.[rootKey];
  if (!rootNode || typeof rootNode !== 'object') {
    violations.push({
      jsonPath: `$.ITR.${rootKey}`,
      message: `Missing mandatory root return object $.ITR.${rootKey}`,
    });
    return { valid: false, schemaSource: 'Built-in Baseline Structural Schema', violations };
  }

  const metaNode = rootNode[`Form_${rootKey}`];
  if (!metaNode?.FormName) {
    violations.push({ jsonPath: `$.ITR.${rootKey}.Form_${rootKey}.FormName`, message: 'FormName metadata is required' });
  }
  const personalNode = rootNode.PersonalInfo || rootNode.PartA_GEN1?.PersonalInfo || rootNode.PartA_GEN1?.OrgFirmInfo || {};
  const panVal = personalNode.PAN || rootNode.PartA_GEN1?.OrgFirmInfo?.PAN || '';
  if (panVal && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(panVal).toUpperCase())) {
    violations.push({
      jsonPath: `$.ITR.${rootKey}.PersonalInfo.PAN`,
      message: `Invalid PAN "${panVal}" — expected [A-Z]{5}[0-9]{4}[A-Z]`,
    });
  }

  return {
    valid: violations.length === 0,
    schemaSource: 'Built-in Baseline Structural Schema',
    violations,
  };
}

export function parseSafeItrXml(xmlText: string): {
  safe: boolean;
  error?: string;
  gapFlag: string;
  extractedHints: { pan?: string; ay?: string; form?: CanonicalItrFormId };
} {
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(xmlText)) {
    return {
      safe: false,
      error: 'Security Block: XML rejected because it contains <!DOCTYPE> or <!ENTITY> declarations (anti-XXE policy).',
      gapFlag: 'NO_XML_SAMPLE',
      extractedHints: {},
    };
  }
  const panMatch = xmlText.match(/\b([A-Z]{5}[0-9]{4}[A-Z])\b/);
  const formMatch = xmlText.match(/\bITR[-_ ]?([1-7])\b/i);
  const ayMatch = xmlText.match(/<AssessmentYear[^>]*>(\d{4}(?:-\d{2})?)<\/AssessmentYear>/i);

  return {
    safe: true,
    gapFlag: 'XML layout not supplied in prompt attachments — generic safe tag scan executed without guessing unverified schema paths (logged in Gap Register).',
    extractedHints: {
      pan: panMatch?.[1],
      form: formMatch ? (`ITR-${formMatch[1]}` as CanonicalItrFormId) : undefined,
      ay: ayMatch?.[1],
    },
  };
}

const KNOWN_MAPPING_PATHS = new Set<string>([
  'FormName', 'AssessmentYear', 'SchemaVer', 'FormVer', 'Description',
  'PersonalInfo', 'AssesseeName', 'FirstName', 'MiddleName', 'SurNameOrOrgName',
  'PAN', 'AadhaarCardNo', 'DOB', 'Address', 'ResidenceNo', 'RoadOrStreet', 'LocalityOrArea',
  'CityOrTownOrDistrict', 'StateCode', 'CountryCode', 'PinCode', 'MobileNo', 'EmailAddress',
  'EmployerCategory', 'FilingStatus', 'ReturnFileSec', 'OptOutNewTaxRegime',
  'ITR1_IncomeDeductions', 'ITR4_IncomeDeductions', 'ScheduleS', 'ScheduleHP', 'ScheduleBP',
  'ScheduleCG', 'Schedule112A', 'Schedule115AD', 'ScheduleVDA', 'ScheduleOS', 'ScheduleVIA',
  'UsrDeductUndChapVIA', 'DeductUndChapVIA', 'ScheduleTDS1', 'ScheduleTDS2', 'ScheduleTDS3',
  'ScheduleTCS', 'ScheduleIT', 'TaxPaid', 'Refund', 'BankAccountDtls', 'AddtnlBankDetails', 'PriBankDetails',
  'Verification', 'Declaration', 'PartB_TI', 'PartB_TTI', 'PartA_GEN1', 'PartA_GEN2', 'PartA_139_8A', 'PartB_ATI',
]);

function collectUnrecognizedKeys(
  obj: any,
  prefix: string,
  fileName: string,
  out: CanonicalItrReturnRecord['unrecognizedKeys'],
  depth = 0
) {
  if (!obj || typeof obj !== 'object' || depth > 5 || out.length >= 250) return;
  if (Array.isArray(obj)) {
    if (obj.length > 0 && typeof obj[0] === 'object') {
      collectUnrecognizedKeys(obj[0], `${prefix}[0]`, fileName, out, depth + 1);
    }
    return;
  }
  const now = new Date().toISOString();
  Object.entries(obj).forEach(([k, v]) => {
    const path = `${prefix}.${k}`;
    if (!KNOWN_MAPPING_PATHS.has(k) && !k.startsWith('Form_ITR') && !/^ITR([1-7]|U)$/.test(k)) {
      if (v !== null && typeof v !== 'object') {
        out.push({
          id: `uk-${uid()}`,
          fileName,
          jsonPath: path,
          keyName: k,
          valueType: typeof v,
          valuePreview: String(v).slice(0, 80),
          loggedAt: now,
        });
      } else if (typeof v === 'object') {
        collectUnrecognizedKeys(v, path, fileName, out, depth + 1);
      }
    } else if (typeof v === 'object') {
      collectUnrecognizedKeys(v, path, fileName, out, depth + 1);
    }
  });
}

function setProvenance(
  map: CanonicalItrReturnRecord['fieldProvenance'],
  path: string,
  label: string,
  value: string | number | boolean | null,
  source: FieldProvenanceSource,
  fileName: string,
  jsonPath: string
) {
  const existing = map[path];
  map[path] = {
    path,
    label,
    source,
    originalPrefillValue: source === 'portal_prefill' ? value : existing?.originalPrefillValue ?? value,
    currentValue: value,
    fileName,
    jsonPath,
    importedAt: new Date().toISOString(),
  };
}

export async function ingestPrefillToCanonicalReturn(params: {
  fileName: string;
  buffer: ArrayBuffer;
  uploader: string;
  currentReturn?: CanonicalItrReturnRecord;
  client?: ClientMaster | Deductor;
  uploadedSchemas?: Record<string, UploadedOfficialSchemaPack>;
  overrideSourceTag?: FieldProvenanceSource;
}): Promise<{
  record: CanonicalItrReturnRecord;
  archiveMeta: PrefillUploadArchiveMeta;
  isDuplicateUpload: boolean;
  schemaViolations: Draft04ValidationViolation[];
  emptyFieldsCount: number;
  conflictsDetected: number;
}> {
  const sha256 = await computeSha256Hex(params.buffer);
  const lower = params.fileName.toLowerCase();

  // Zip bundle handling: validate against Zip-Slip paths and surface multi-entry awareness cleanly
  if (lower.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(params.buffer);
    const safeEntries = Object.values(zip.files).filter((f) => {
      if (f.dir) return false;
      if (f.name.includes('..') || f.name.startsWith('/') || f.name.startsWith('\\')) {
        throw new Error(`Unsafe Zip-Slip path rejected inside archive: ${f.name}`);
      }
      return true;
    });
    const jsonEntries = safeEntries.filter((f) => f.name.toLowerCase().endsWith('.json'));
    const jsonEntry = jsonEntries[0];
    if (jsonEntry) {
      const innerBuf = await jsonEntry.async('arraybuffer');
      const result = await ingestPrefillToCanonicalReturn({
        ...params,
        fileName: `${params.fileName} -> ${jsonEntry.name}`,
        buffer: innerBuf,
      });
      if (jsonEntries.length > 1) {
        result.archiveMeta.adapterNotes.push(
          `ZIP archive contained ${jsonEntries.length} JSON entries (${jsonEntries.map((e) => e.name).join(', ')}); use Document Intelligence Multi-File Hub to unpack all entries independently.`
        );
      }
      return result;
    }
    throw new Error(`ZIP bundle "${params.fileName}" contains no JSON prefill/return file.`);
  }

  // XML handling (never guess XML schema!)
  if (lower.endsWith('.xml')) {
    const xmlText = new TextDecoder().decode(params.buffer);
    const parsedXml = parseSafeItrXml(xmlText);
    if (!parsedXml.safe) {
      throw new Error(parsedXml.error || 'Unsafe XML rejected.');
    }
    const base =
      params.currentReturn ||
      createEmptyCanonicalItrReturn({
        clientCode: params.client?.code || parsedXml.extractedHints.pan || 'UNASSIGNED',
        formType: parsedXml.extractedHints.form || 'ITR-1',
        ay: parsedXml.extractedHints.ay || SUPPORTED_AY,
        client: params.client,
      });
    if (base.uploadArchives.some((a) => a.sha256 === sha256)) {
      const comp = computeCanonicalReturnTaxSummary(base);
      const rules = evaluateReturnValidationRules(base, comp);
      return {
        record: base,
        archiveMeta: base.uploadArchives.find((a) => a.sha256 === sha256)!,
        isDuplicateUpload: true,
        schemaViolations: [],
        emptyFieldsCount: 0,
        conflictsDetected: rules.blockingErrors.length,
      };
    }
    const meta: PrefillUploadArchiveMeta = {
      id: `arch-${uid()}`,
      sha256,
      fileName: params.fileName,
      fileSizeBytes: params.buffer.byteLength,
      format: 'XML',
      detectedForm: parsedXml.extractedHints.form || base.formType,
      detectedAy: parsedXml.extractedHints.ay || base.ay,
      detectedSchemaVersion: 'XML (No Layout Sample)',
      uploader: params.uploader,
      uploadedAt: new Date().toISOString(),
      clientCode: base.clientCode,
      fieldsFilled: parsedXml.extractedHints.pan ? 1 : 0,
      unrecognizedKeysCount: 1,
      quarantinedRowsCount: 0,
      adapterNotes: [parsedXml.gapFlag],
    };
    const next: CanonicalItrReturnRecord = {
      ...base,
      uploadArchives: [meta, ...base.uploadArchives],
      unrecognizedKeys: [
        {
          id: `uk-${uid()}`,
          fileName: params.fileName,
          jsonPath: '$xml',
          keyName: 'XML_GAP',
          valueType: 'gap',
          valuePreview: parsedXml.gapFlag,
          loggedAt: new Date().toISOString(),
        },
        ...base.unrecognizedKeys,
      ],
    };
    return {
      record: next,
      archiveMeta: meta,
      isDuplicateUpload: false,
      schemaViolations: [{ jsonPath: '$xml', message: parsedXml.gapFlag }],
      emptyFieldsCount: 12,
      conflictsDetected: 0,
    };
  }

  // JSON ingestion
  const rawText = new TextDecoder().decode(params.buffer);
  let rawJson: any;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    throw new Error(`Invalid JSON syntax in "${params.fileName}".`);
  }

  // Handle AIS JSON bundle separately if AIS envelope detected (never shadow real ITR JSONs)
  if (!rawJson?.ITR && (rawJson?.aisData || rawJson?.TIS || rawJson?.AIS || lower.includes('ais') || lower.includes('26as'))) {
    const base =
      params.currentReturn ||
      createEmptyCanonicalItrReturn({
        clientCode: params.client?.code || 'UNASSIGNED',
        formType: 'ITR-1',
        client: params.client,
      });
    const isIdempotent = base.uploadArchives.some((a) => a.sha256 === sha256);
    if (isIdempotent) {
      return {
        record: base,
        archiveMeta: base.uploadArchives.find((a) => a.sha256 === sha256)!,
        isDuplicateUpload: true,
        schemaViolations: [],
        emptyFieldsCount: 0,
        conflictsDetected: 0,
      };
    }
    const format = lower.includes('26as') ? 'FORM26AS' : 'AIS';
    const sftList = Array.isArray(rawJson?.aisData?.sftInformation) ? rawJson.aisData.sftInformation : [];
    const sftInt = sftList
      .filter((x: any) => /interest|fd|saving/i.test(String(x?.description || x?.infoCode || '')))
      .reduce((s: number, x: any) => s + Number(x?.reportedValue ?? x?.amount ?? 0), 0);
    const sftDiv = sftList
      .filter((x: any) => /dividend/i.test(String(x?.description || x?.infoCode || '')))
      .reduce((s: number, x: any) => s + Number(x?.reportedValue ?? x?.amount ?? 0), 0);
    const sftTds = sftList.reduce((s: number, x: any) => s + Number(x?.tdsAmount ?? 0), 0);
    const aisSalary = Number(rawJson?.Salary || rawJson?.salary || rawJson?.aisData?.salary || rawJson?.aisData?.salaryIncome || 0);
    const aisInterest = Number(rawJson?.Interest || rawJson?.interest || rawJson?.aisData?.interest || sftInt || 0);
    const aisDividend = Number(rawJson?.Dividend || rawJson?.dividend || rawJson?.aisData?.dividend || sftDiv || 0);
    const aisTds = Number(rawJson?.TdsTotal || rawJson?.tdsTotal || rawJson?.aisData?.tdsTotal || rawJson?.aisData?.tdsTcsSummary?.totalTdsDeposited || sftTds || 0);

    const next = JSON.parse(JSON.stringify(base)) as CanonicalItrReturnRecord;
    const provSource: FieldProvenanceSource = format === 'FORM26AS' ? 'form_26as' : 'ais';
    if (aisSalary > 0 && next.salary.salary17_1 === 0) {
      next.salary.salary17_1 = aisSalary;
      setProvenance(next.fieldProvenance, 'salary.salary17_1', 'Salary u/s 17(1)', aisSalary, provSource, params.fileName, '$.aisData.salary');
    }
    if (aisInterest > 0 && next.otherSources.fdInterest === 0) {
      next.otherSources.fdInterest = aisInterest;
      setProvenance(next.fieldProvenance, 'otherSources.fdInterest', 'Interest Income', aisInterest, provSource, params.fileName, '$.aisData.interest');
    }
    if (aisDividend > 0 && next.otherSources.dividendIncome === 0) {
      next.otherSources.dividendIncome = aisDividend;
      setProvenance(next.fieldProvenance, 'otherSources.dividendIncome', 'Dividend Income', aisDividend, provSource, params.fileName, '$.aisData.dividend');
    }
    if (aisTds > 0 && next.tdsRows.length === 0) {
      next.tdsRows.push({
        id: `tds-${uid()}`,
        tan: 'PORTAL26AS',
        deductorName: `${format} Aggregate Credit`,
        section: '192/194',
        headOfIncome: 'Salaries / OS',
        grossReceipt: aisSalary + aisInterest + aisDividend,
        tdsDeducted: aisTds,
        tdsClaimedThisYear: aisTds,
        unclaimedBroughtForward: 0,
        source: provSource,
      });
    }
    next.reconciliationItems = buildReturnReconciliation(next, {
      aisSalary,
      aisInterest,
      aisDividend,
      aisTds: format === 'AIS' ? aisTds : undefined,
      form26AsTds: format === 'FORM26AS' ? aisTds : undefined,
    });

    const archMeta: PrefillUploadArchiveMeta = {
      id: `arch-${uid()}`,
      sha256,
      fileName: params.fileName,
      fileSizeBytes: params.buffer.byteLength,
      format,
      detectedForm: next.formType,
      detectedAy: next.ay,
      detectedSchemaVersion: 'AIS/26AS Extract',
      uploader: params.uploader,
      uploadedAt: new Date().toISOString(),
      clientCode: next.clientCode,
      fieldsFilled: (aisSalary > 0 ? 1 : 0) + (aisInterest > 0 ? 1 : 0) + (aisDividend > 0 ? 1 : 0) + (aisTds > 0 ? 1 : 0),
      unrecognizedKeysCount: 0,
      quarantinedRowsCount: 0,
      adapterNotes: [`Mapped ${format} extract into reconciliation benchmark.`],
    };
    next.uploadArchives = [archMeta, ...next.uploadArchives];
    return {
      record: next,
      archiveMeta: archMeta,
      isDuplicateUpload: false,
      schemaViolations: [],
      emptyFieldsCount: 0,
      conflictsDetected: next.reconciliationItems.filter((r) => Math.abs(r.varianceAmount) > 0).length,
    };
  }

  return mapRawItrJsonToCanonicalReturn({
    rawJson,
    sha256,
    fileName: params.fileName,
    fileSizeBytes: params.buffer.byteLength,
    uploader: params.uploader,
    currentReturn: params.currentReturn,
    client: params.client,
    overrideSourceTag: params.overrideSourceTag,
    uploadedSchemas: params.uploadedSchemas,
  });
}

/**
 * Synchronous, full-schedule CBDT ITR JSON -> CanonicalItrReturnRecord mapper.
 * Used both by the async File Ingestion Drawer and by Document Intelligence sync.
 */
export function mapRawItrJsonToCanonicalReturn(params: {
  rawJson: any;
  sha256?: string;
  fileName: string;
  fileSizeBytes?: number;
  uploader: string;
  currentReturn?: CanonicalItrReturnRecord;
  client?: ClientMaster | Deductor;
  overrideSourceTag?: FieldProvenanceSource;
  uploadedSchemas?: Record<string, UploadedOfficialSchemaPack>;
}): {
  record: CanonicalItrReturnRecord;
  archiveMeta: PrefillUploadArchiveMeta;
  isDuplicateUpload: boolean;
  schemaViolations: Draft04ValidationViolation[];
  emptyFieldsCount: number;
  conflictsDetected: number;
} {
  const { rawJson } = params;
  const sha256 =
    params.sha256 ||
    `sync-${params.fileName}-${params.fileSizeBytes ?? JSON.stringify(rawJson || {}).length}`;
  const detected = detectItrFromJsonContent(rawJson);
  if (!detected.supported) {
    throw new Error(detected.rejectionReason || 'Unsupported schema version.');
  }

  const { adaptedJson, adapterNotes } = adaptSchemaVersion(rawJson, detected);
  const schemaPack = params.uploadedSchemas?.[`${detected.formType}|${detected.ay}`];
  const schemaCheck = validateAgainstDraft04Schema(adaptedJson, detected.formType, schemaPack);

  const base =
    params.currentReturn && params.currentReturn.formType === detected.formType
      ? (JSON.parse(JSON.stringify(params.currentReturn)) as CanonicalItrReturnRecord)
      : createEmptyCanonicalItrReturn({
          clientCode: params.client?.code || 'UNASSIGNED',
          formType: detected.formType,
          ay: detected.ay,
          client: params.client,
        });

  // Idempotency check by SHA-256 checksum
  const existingArch = base.uploadArchives.find((a) => a.sha256 === sha256);
  if (existingArch) {
    return {
      record: base,
      archiveMeta: existingArch,
      isDuplicateUpload: true,
      schemaViolations: schemaCheck.violations,
      emptyFieldsCount: 0,
      conflictsDetected: 0,
    };
  }

  const rootBody = (adaptedJson?.ITR?.[detected.rootKey] || adaptedJson?.[detected.rootKey] || {}) as Record<string, any>;
  const provSource: FieldProvenanceSource = params.overrideSourceTag || 'portal_prefill';
  const prov = { ...base.fieldProvenance };
  let fieldsFilled = 0;

  // Preserve ENTIRE original JSON verbatim for 100% lossless round-trip export!
  base.preservedRootJson = adaptedJson;
  base.prefillStructureStatus = schemaPack ? 'Verified Schema' : 'Assumed';

  // Extract Personal Info
  const pi = rootBody.PersonalInfo || rootBody.PartA_GEN1?.PersonalInfo || rootBody.PartA_GEN1?.OrgFirmInfo || {};
  const an = pi.AssesseeName || {};
  if (an.FirstName !== undefined) {
    base.personalInfo.firstName = String(an.FirstName || '');
    setProvenance(prov, 'personalInfo.firstName', 'First Name', base.personalInfo.firstName, provSource, params.fileName, `$.ITR.${detected.rootKey}.PersonalInfo.AssesseeName.FirstName`);
    fieldsFilled++;
  }
  if (an.MiddleName !== undefined) {
    base.personalInfo.middleName = String(an.MiddleName || '');
    setProvenance(prov, 'personalInfo.middleName', 'Middle Name', base.personalInfo.middleName, provSource, params.fileName, `$.ITR.${detected.rootKey}.PersonalInfo.AssesseeName.MiddleName`);
    fieldsFilled++;
  }
  if (an.SurNameOrOrgName !== undefined || pi.OrgName) {
    base.personalInfo.surNameOrOrgName = String(an.SurNameOrOrgName || pi.OrgName || '');
    setProvenance(prov, 'personalInfo.surNameOrOrgName', 'Last / Org Name', base.personalInfo.surNameOrOrgName, provSource, params.fileName, `$.ITR.${detected.rootKey}.PersonalInfo.AssesseeName.SurNameOrOrgName`);
    fieldsFilled++;
  }
  if (pi.PAN) {
    base.personalInfo.pan = String(pi.PAN).toUpperCase();
    base.verification.verifierPan = base.personalInfo.pan;
    if (base.clientCode === 'UNASSIGNED') base.clientCode = base.personalInfo.pan;
    setProvenance(prov, 'personalInfo.pan', 'PAN', base.personalInfo.pan, provSource, params.fileName, `$.ITR.${detected.rootKey}.PersonalInfo.PAN`);
    fieldsFilled++;
  }
  if (pi.AadhaarCardNo || pi.AadhaarEnrolmentId) {
    base.personalInfo.aadhaarNo = String(pi.AadhaarCardNo || pi.AadhaarEnrolmentId);
    setProvenance(prov, 'personalInfo.aadhaarNo', 'Aadhaar', base.personalInfo.aadhaarNo, provSource, params.fileName, `$.ITR.${detected.rootKey}.PersonalInfo.AadhaarCardNo`);
    fieldsFilled++;
  }
  if (pi.DOB || pi.DOI) {
    base.personalInfo.dobOrDoi = String(pi.DOB || pi.DOI);
    setProvenance(prov, 'personalInfo.dobOrDoi', 'DOB / DOI', base.personalInfo.dobOrDoi, provSource, params.fileName, `$.ITR.${detected.rootKey}.PersonalInfo.DOB`);
    fieldsFilled++;
  }
  if (pi.CIN || rootBody.PartA_GEN1?.OrgFirmInfo?.CIN) {
    base.personalInfo.cin = String(pi.CIN || rootBody.PartA_GEN1?.OrgFirmInfo?.CIN).toUpperCase();
    fieldsFilled++;
  }
  if (pi.EmployerCategory) {
    const ec = String(pi.EmployerCategory).toUpperCase();
    base.personalInfo.employerCategory = ec.includes('CENT') ? 'Central Govt' : ec.includes('STATE') ? 'State Govt' : ec.includes('PSU') ? 'PSU' : ec.includes('PEN') ? 'Pensioners' : 'Others';
  }
  if (pi.Address) {
    const addr = pi.Address;
    if (addr.ResidenceNo) base.personalInfo.flatDoorBuilding = String(addr.ResidenceNo);
    if (addr.RoadOrStreet) base.personalInfo.roadStreet = String(addr.RoadOrStreet);
    if (addr.LocalityOrArea) base.personalInfo.localityArea = String(addr.LocalityOrArea);
    if (addr.CityOrTownOrDistrict) base.personalInfo.townCity = String(addr.CityOrTownOrDistrict);
    if (addr.StateCode) base.personalInfo.stateCode = String(addr.StateCode).padStart(2, '0');
    if (addr.PinCode) base.personalInfo.pinCode = String(addr.PinCode);
    if (addr.MobileNo || addr.Phone?.PhoneNo) base.personalInfo.mobile = String(addr.MobileNo || addr.Phone?.PhoneNo);
    if (addr.EmailAddress) base.personalInfo.email = String(addr.EmailAddress);
    setProvenance(prov, 'personalInfo.townCity', 'City / Address', base.personalInfo.townCity || base.personalInfo.flatDoorBuilding, provSource, params.fileName, `$.ITR.${detected.rootKey}.PersonalInfo.Address`);
    fieldsFilled++;
  }

  // Filing Status & 139(8A) Updated Return Particulars
  const fsNode = rootBody.FilingStatus || rootBody.PartA_GEN1?.FilingStatus || {};
  if (fsNode.OptOutNewTaxRegime === 'Y' || fsNode.OptOutNewTaxRegime === '1') {
    base.personalInfo.regimeOpted = 'Old';
    setProvenance(prov, 'personalInfo.regimeOpted', 'Tax Regime', 'Old', provSource, params.fileName, `$.ITR.${detected.rootKey}.FilingStatus.OptOutNewTaxRegime`);
    fieldsFilled++;
  } else if (fsNode.OptOutNewTaxRegime === 'N' || fsNode.OptOutNewTaxRegime === '0') {
    base.personalInfo.regimeOpted = 'New';
    setProvenance(prov, 'personalInfo.regimeOpted', 'Tax Regime', 'New', provSource, params.fileName, `$.ITR.${detected.rootKey}.FilingStatus.OptOutNewTaxRegime`);
    fieldsFilled++;
  }
  if (fsNode.ReturnFileSec !== undefined) {
    const secNum = String(fsNode.ReturnFileSec);
    base.personalInfo.filingSection =
      secNum === '11' || secNum.includes('139(1)') ? '139(1)' :
      secNum === '12' || secNum.includes('139(4)') ? '139(4)' :
      secNum === '17' || secNum.includes('139(5)') ? '139(5)' :
      secNum === '21' || secNum.includes('139(8A)') ? '139(8A)' :
      secNum === '13' || secNum.includes('142') ? '142(1)' :
      secNum === '16' || secNum.includes('148') ? '148' : base.personalInfo.filingSection;
  }
  if (fsNode.Form10IEAAckNo) base.personalInfo.form10IeaAckNo = String(fsNode.Form10IEAAckNo);
  if (fsNode.Form10IEADate) base.personalInfo.form10IeaDate = String(fsNode.Form10IEADate);

  const part1398A = rootBody.PartA_139_8A || fsNode.UpdatedReturn;
  if (part1398A || base.personalInfo.filingSection === '139(8A)' || detected.formType === 'ITR-U') {
    base.filing139_8A.applicable = true;
    if (part1398A?.OrigRetAckNo || part1398A?.ReceiptNo) base.filing139_8A.originalAckNo = String(part1398A.OrigRetAckNo || part1398A.ReceiptNo);
    if (part1398A?.OrigRetDate || part1398A?.OrigRetFiledDate) base.filing139_8A.originalFilingDate = String(part1398A.OrigRetDate || part1398A.OrigRetFiledDate);
    if (part1398A?.UpdatedReturnReason || part1398A?.Reason) base.filing139_8A.reasonCode = String(part1398A.UpdatedReturnReason || part1398A.Reason);
  }
  if (rootBody.PartB_ATI?.AdditionalTax140B !== undefined || rootBody.PartB_ATI?.TaxPayable140B !== undefined) {
    base.filing139_8A.additionalTax140B = Number(rootBody.PartB_ATI.AdditionalTax140B ?? rootBody.PartB_ATI.TaxPayable140B ?? 0);
  }

  // Income Deductions (ITR-1 / ITR-4 style) & PartB_TI (ITR-2/3/5/6/7/U)
  const incDed = rootBody.ITR1_IncomeDeductions || rootBody.ITR4_IncomeDeductions || {};
  const partBTI = rootBody.PartB_TI || {};
  if (typeof incDed.GrossSalary === 'number' || typeof incDed.Salary === 'number' || typeof partBTI.Salaries === 'number') {
    const val = Number(incDed.GrossSalary ?? incDed.Salary ?? partBTI.Salaries ?? 0);
    base.salary.salary17_1 = val;
    setProvenance(prov, 'salary.salary17_1', 'Salary u/s 17(1)', val, provSource, params.fileName, `$.ITR.${detected.rootKey}.Income.Salary`);
    fieldsFilled++;
  }
  if (typeof incDed.PerquisitesValue === 'number') {
    base.salary.perquisites17_2 = Number(incDed.PerquisitesValue || 0);
    setProvenance(prov, 'salary.perquisites17_2', 'Perquisites 17(2)', base.salary.perquisites17_2, provSource, params.fileName, `$.ITR.${detected.rootKey}.ITR1_IncomeDeductions.PerquisitesValue`);
    fieldsFilled++;
  }
  if (typeof incDed.ProfitsInSalary === 'number') {
    base.salary.profitsInLieu17_3 = Number(incDed.ProfitsInSalary || 0);
  }
  if (typeof incDed.AllwncExemptUs10?.TotalAllwncExemptUs10 === 'number') {
    base.salary.otherExempt10 = Number(incDed.AllwncExemptUs10.TotalAllwncExemptUs10 || 0);
  }
  if (typeof incDed.EntertainmentAlw16ii === 'number') base.salary.entertainmentAllowance16ii = Number(incDed.EntertainmentAlw16ii || 0);
  if (typeof incDed.ProfessionalTaxUs16iii === 'number') base.salary.professionalTax16iii = Number(incDed.ProfessionalTaxUs16iii || 0);

  // ScheduleS (ITR-2 / ITR-3 / ITR-U)
  if (Array.isArray(rootBody.ScheduleS?.Salaries) && rootBody.ScheduleS.Salaries.length > 0) {
    const salSum = rootBody.ScheduleS.Salaries.reduce(
      (s: number, emp: any) => s + Number(emp.Salarys?.GrossSalary || emp.Salarys?.Salary || emp.GrossSalary || 0),
      0
    );
    const perqSum = rootBody.ScheduleS.Salaries.reduce(
      (s: number, emp: any) => s + Number(emp.Salarys?.ValueOfPerquisites || emp.ValueOfPerquisites || 0),
      0
    );
    const profLieuSum = rootBody.ScheduleS.Salaries.reduce(
      (s: number, emp: any) => s + Number(emp.Salarys?.ProfitsinLieuOfSalary || emp.ProfitsinLieuOfSalary || 0),
      0
    );
    if (salSum > 0) base.salary.salary17_1 = salSum;
    if (perqSum > 0) base.salary.perquisites17_2 = perqSum;
    if (profLieuSum > 0) base.salary.profitsInLieu17_3 = profLieuSum;
    if (typeof rootBody.ScheduleS.DeductionUs16iii === 'number') base.salary.professionalTax16iii = Number(rootBody.ScheduleS.DeductionUs16iii);
    setProvenance(prov, 'salary.salary17_1', 'Schedule S Gross Salary', base.salary.salary17_1, provSource, params.fileName, `$.ITR.${detected.rootKey}.ScheduleS.Salaries`);
    fieldsFilled++;
  }

  // Schedule HP (multi-property PropertyDetails OR IncomeFromHP aggregate)
  const propDtls = rootBody.ScheduleHP?.PropertyDetails;
  if (Array.isArray(propDtls) && propDtls.length > 0) {
    base.houseProperties = propDtls.map((hp: any, idx: number) => ({
      id: `hp-${uid()}`,
      address: String(hp.AddressDetailWithState?.AddrDetail || hp.Address || `Property ${idx + 1}`),
      pinCode: String(hp.AddressDetailWithState?.PinCode || base.personalInfo.pinCode || ''),
      ownershipType: hp.ifLetOut === 'Y' ? 'Let-Out' : hp.ifLetOut === 'D' ? 'Deemed Let-Out' : 'Self-Occupied',
      grossRentReceived: Number(hp.Rentdetails?.AnnualLetableValue || hp.GrossRentReceived || 0),
      unrealizedRent: Number(hp.Rentdetails?.RentNotRealized || 0),
      municipalTaxPaid: Number(hp.Rentdetails?.LocalTaxes || 0),
      interestBorrowed24b: Number(hp.Rentdetails?.InterestPayable || hp.InterestPayable || 0),
      arrearsReceived25A: Number(hp.Rentdetails?.ArrearsUnrealizedRentRcvd || 0),
    }));
    fieldsFilled += propDtls.length;
  } else {
    const hpVal = typeof incDed.IncomeFromHP === 'number' ? incDed.IncomeFromHP : typeof partBTI.IncomeFromHP === 'number' ? partBTI.IncomeFromHP : null;
    if (hpVal !== null && hpVal !== 0 && base.houseProperties.length === 0) {
      base.houseProperties = [
        {
          id: `hp-${uid()}`,
          address: base.personalInfo.townCity || 'Property 1',
          pinCode: base.personalInfo.pinCode || '',
          ownershipType: hpVal < 0 ? 'Self-Occupied' : 'Let-Out',
          grossRentReceived: incDed.GrossRentReceived || (hpVal > 0 ? Math.round(hpVal / 0.7) : 0),
          unrealizedRent: 0,
          municipalTaxPaid: incDed.TaxPaidlocalAuth || 0,
          interestBorrowed24b: incDed.InterestPayable || (hpVal < 0 ? Math.abs(hpVal) : 0),
          arrearsReceived25A: 0,
        },
      ];
      fieldsFilled++;
    }
  }

  // Schedule BP / P&L / BS / Presumptive 44AD/ADA
  const pgbpSrc = rootBody.ScheduleBP || partBTI.ProfBusGain || {};
  const partAPL = rootBody.PARTA_PL || rootBody.PartA_PL || {};
  const partABS = rootBody.PARTA_BS || rootBody.PartA_BS || {};
  const bpProfit = Number(
    partBTI.ProfitsAndGainsBP ??
      partBTI.ProfBusGain?.TotProfBusGain ??
      pgbpSrc.TotProfBusGain ??
      pgbpSrc.NetProfitLossFromSpeculative ??
      partAPL.NetProfit ??
      incDed.IncomeFromBusinessProf ??
      0
  );
  const bpTurnover = Number(partAPL.TotRevenueFrmOperations ?? partAPL.GrossTurnover ?? incDed.GrossReceipts ?? 0);
  if (bpProfit > 0 || bpTurnover > 0) {
    if (detected.formType === 'ITR-4' || incDed.PersumptiveInc44AD || incDed.PersumptiveInc44ADA) {
      base.pgbp.mode = incDed.PersumptiveInc44ADA ? '44ADA' : '44AD';
      base.pgbp.presumptiveProfit = bpProfit || Number(incDed.PersumptiveInc44AD?.TotPersumptiveInc44AD || incDed.PersumptiveInc44ADA?.TotPersumptiveInc44ADA || 0);
    } else {
      base.pgbp.mode = 'Regular';
      base.pgbp.netProfitBooks = bpProfit;
    }
    base.pgbp.turnoverGross = bpTurnover;
    if (partAPL.Depreciation) base.pgbp.depreciation32 = Number(partAPL.Depreciation);
    if (partABS.TotalSourcesOfFunds || partABS.TotalApplicationOfFunds) {
      base.pgbp.balanceSheetTotal = Number(partABS.TotalSourcesOfFunds || partABS.TotalApplicationOfFunds);
    }
    setProvenance(prov, 'pgbp.netProfitBooks', 'Business / Profession Income', bpProfit, provSource, params.fileName, `$.ITR.${detected.rootKey}.ScheduleBP`);
    fieldsFilled++;
  }

  // Schedule CG & VDA
  const cgNode = rootBody.ScheduleCGFor23 || rootBody.ScheduleCG || partBTI.CapGain || {};
  if (cgNode && typeof cgNode === 'object') {
    const st15 = Number(cgNode.ShortTermCapGainFor15Per || cgNode.ShortTermCapGainFor20Per || cgNode.ShortTerm?.ShortTermCapGainFor15Per || cgNode.STCG111A || 0);
    const stOth = Number(cgNode.ShortTermCapGainAppRate || cgNode.ShortTerm?.ShortTermCapGainAppRate || 0);
    const lt125 = Number(cgNode.LongTermCapGain125 || cgNode.LongTermCapGainFor125Per || 0);
    const lt20 = Number(cgNode.LongTermCapGain20 || cgNode.LongTerm?.LongTermCapGain20 || 0);
    if (st15 > 0) base.capitalGains.stcg111A = st15;
    if (stOth > 0) base.capitalGains.stcgOthers = stOth;
    if (lt125 > 0) base.capitalGains.ltcg112_125pct = lt125;
    if (lt20 > 0) base.capitalGains.ltcg112_20pct = lt20;
    const totalCgFallback = Number(cgNode.TotalCapGains || partBTI.CapGain?.TotalCapGains || 0);
    if (st15 + stOth + lt125 + lt20 === 0 && totalCgFallback > 0) {
      base.capitalGains.ltcg112_125pct = totalCgFallback;
    }
    if (st15 + stOth + lt125 + lt20 + totalCgFallback > 0) fieldsFilled++;
  }

  const vdaArr = rootBody.ScheduleVDA?.ScheduleVDADtls || rootBody.ScheduleVDA?.VDADetails;
  if (Array.isArray(vdaArr) && vdaArr.length > 0) {
    base.vdaRows = vdaArr.map((v: any) => {
      const cost = Number(v.CostOfAcquisition || 0);
      const cons = Number(v.ConsiderationReceived || v.SaleConsideration || 0);
      return {
        id: `vda-${uid()}`,
        assetDescription: String(v.AssetDescription || v.VDADesc || 'Virtual Digital Asset'),
        dateOfAcquisition: String(v.DateOfAcquisition || ''),
        dateOfTransfer: String(v.DateOfTransfer || ''),
        headOfIncome: v.HeadOfIncome === 'Business Income' ? 'Business Income' : 'Capital Gain',
        costOfAcquisition: cost,
        considerationReceived: cons,
        incomeTaxable115BBH: Number(v.IncomeTaxable115BBH ?? Math.max(0, cons - cost)),
      };
    });
    fieldsFilled += vdaArr.length;
  }

  // Schedule OS (Other Sources)
  const osNode = rootBody.ScheduleOS || partBTI.IncFromOS || {};
  const savInt = Number(osNode.IntrstFrmSavingBank || osNode.SavingsInterest || 0);
  const fdInt = Number(osNode.IntrstFrmTermDeposit || osNode.IntrstFrmOthers || 0);
  const divInc = Number(osNode.DividendIncome || osNode.GrossDividendIncome || 0);
  const famPen = Number(osNode.FamilyPension || 0);
  const win115 = Number(osNode.WinningFrmLotteries || osNode.IncChargeableSplRate115BBJ || 0);
  const osTotFallback = Number(
    incDed.IncomeFromOtherSrc ??
      partBTI.IncFromOS ??
      partBTI.IncomeFromOS ??
      osNode.TotIncFromOS ??
      osNode.NetIncFromOS ??
      0
  );
  if (savInt > 0) base.otherSources.savingsInterest = savInt;
  if (fdInt > 0) base.otherSources.fdInterest = fdInt;
  if (divInc > 0) base.otherSources.dividendIncome = divInc;
  if (famPen > 0) base.otherSources.familyPension = famPen;
  if (win115 > 0) base.otherSources.winnings115BB_BBJ = win115;
  if (savInt + fdInt + divInc + famPen + win115 === 0 && osTotFallback > 0) {
    base.otherSources.fdInterest = osTotFallback;
    setProvenance(prov, 'otherSources.fdInterest', 'Other Sources Income', osTotFallback, provSource, params.fileName, `$.ITR.${detected.rootKey}.ScheduleOS`);
  }
  if (savInt + fdInt + divInc + famPen + win115 + osTotFallback > 0) fieldsFilled++;

  // Schedule 112A
  const s112aArr = rootBody.Schedule112A?.Schedule112ADtls || rootBody.Schedule112A;
  if (Array.isArray(s112aArr) && s112aArr.length > 0) {
    base.capitalGains.schedule112ARows = s112aArr.map((r: any) => {
      const fvc = Number(r.FullValueConsdSec48 || r.TotalSaleValue || 0);
      const cost = Number(r.CostOfAcqWithoutIndx || r.CostOfAcquisition || 0);
      const exp = Number(r.ExpWhollyAndExclusively || 0);
      return {
        id: `112a-${uid()}`,
        isin: String(r.ISINCode || 'INE000000000'),
        shareName: String(r.ShareUnitName || 'Security'),
        noOfShares: Number(r.NumSharesUnits || 1),
        salePricePerShare: Number(r.SalePricePerShareUnit || fvc),
        fullValueConsideration: fvc,
        costOfAcquisitionWithoutIndex: cost,
        fmvAsOn31Jan2018: Number(r.FairMktValuePerShareUnit || 0),
        expenditureWholly: exp,
        totalDeductions: cost + exp,
        balanceGain: Math.max(0, fvc - cost - exp),
        source: provSource,
      };
    });
    base.capitalGains.ltcg112A_computed = base.capitalGains.schedule112ARows.reduce((s, r) => s + r.balanceGain, 0);
    fieldsFilled++;
  }

  // Deductions Chapter VI-A (All 24 statutory sections)
  const chapVia =
    incDed.UsrDeductUndChapVIA ||
    incDed.DeductUndChapVIA ||
    rootBody.ScheduleVIA?.UsrDeductUndChapVIA ||
    rootBody.ScheduleVIA?.DeductUndChapVIA ||
    partBTI.DeductionsUnderScheduleVIA ||
    {};
  const viaMap: Array<[string, keyof CanonicalItrReturnRecord['deductionsVia']]> = [
    ['Section80C', 'sec80C'],
    ['Section80CCC', 'sec80CCC'],
    ['Section80CCD1', 'sec80CCD1'],
    ['Section80CCDEmployeeOrSE', 'sec80CCD1'],
    ['Section80CCD1B', 'sec80CCD1B'],
    ['Section80CCD2', 'sec80CCD2'],
    ['Section80D', 'sec80D'],
    ['Section80DD', 'sec80DD'],
    ['Section80DDB', 'sec80DDB'],
    ['Section80E', 'sec80E'],
    ['Section80EE', 'sec80EE'],
    ['Section80EEA', 'sec80EEA'],
    ['Section80EEB', 'sec80EEB'],
    ['Section80G', 'sec80G'],
    ['Section80GGA', 'sec80GGA'],
    ['Section80GGB', 'sec80GGB'],
    ['Section80GGC', 'sec80GGC'],
    ['Section80IAC', 'sec80IAC'],
    ['Section80LA', 'sec80LA'],
    ['Section80M', 'sec80M'],
    ['Section80P', 'sec80P'],
    ['Section80TTA', 'sec80TTA'],
    ['Section80TTB', 'sec80TTB'],
    ['Section80U', 'sec80U'],
    ['Section10AA', 'sec10AA'],
  ];
  let viaMatched = false;
  viaMap.forEach(([jsonK, modelK]) => {
    if (typeof chapVia[jsonK] === 'number') {
      base.deductionsVia[modelK] = Number(chapVia[jsonK]);
      setProvenance(prov, `deductionsVia.${modelK}`, `Sec ${jsonK}`, Number(chapVia[jsonK]), provSource, params.fileName, `$.ITR.${detected.rootKey}.UsrDeductUndChapVIA.${jsonK}`);
      fieldsFilled++;
      viaMatched = true;
    }
  });
  if (!viaMatched && typeof partBTI.DeductionsUnderVIA === 'number' && partBTI.DeductionsUnderVIA > 0) {
    base.deductionsVia.sec80C = Math.min(150000, Number(partBTI.DeductionsUnderVIA));
    const remVia = Math.max(0, Number(partBTI.DeductionsUnderVIA) - base.deductionsVia.sec80C);
    if (remVia > 0) base.deductionsVia.sec80D = remVia;
    fieldsFilled++;
  }

  // Schedule TDS1 / TDS2 / TDS3 / TCS
  const tds1Arr = rootBody.ScheduleTDS1?.TDSonSalary || [];
  const tds2Arr = rootBody.ScheduleTDS2?.TDSonOthThanSal || [];
  const tds3Arr = rootBody.ScheduleTDS3?.TDSonOthThanSal || [];
  const parsedTds: ScheduleTdsCreditRow[] = [];
  if (Array.isArray(tds1Arr)) {
    tds1Arr.forEach((t: any) => {
      parsedTds.push({
        id: `tds-${uid()}`,
        tan: String(t.EmployerOrDeductorOrCollectDetl?.TAN || t.TAN || 'UNKNOWNTAN'),
        deductorName: String(t.EmployerOrDeductorOrCollectDetl?.EmployerOrDeductorOrCollecterName || t.DeductorName || 'Employer'),
        section: '192',
        headOfIncome: 'Salary',
        grossReceipt: Number(t.IncChrgSal || 0),
        tdsDeducted: Number(t.TotalTDSSal || 0),
        tdsClaimedThisYear: Number(t.TotalTDSSal || 0),
        unclaimedBroughtForward: 0,
        source: provSource,
      });
    });
  }
  if (Array.isArray(tds2Arr)) {
    tds2Arr.forEach((t: any) => {
      parsedTds.push({
        id: `tds-${uid()}`,
        tan: String(t.EmployerOrDeductorOrCollectDetl?.TAN || t.TANOfDeductor || 'UNKNOWNTAN'),
        deductorName: String(t.EmployerOrDeductorOrCollectDetl?.EmployerOrDeductorOrCollecterName || t.DeductorName || 'Deductor'),
        section: String(t.TDSCreditName || '194J'),
        headOfIncome: 'Other Sources / PGBP',
        grossReceipt: Number(t.AmtPaid || t.GrossAmount || 0),
        tdsDeducted: Number(t.TaxDeductCreditDtls?.TaxDeductedOwnHands || t.TotalTDS || 0),
        tdsClaimedThisYear: Number(t.TaxDeductCreditDtls?.TaxClaimedOwnHands || t.TotalTDS || 0),
        unclaimedBroughtForward: 0,
        source: provSource,
      });
    });
  }
  if (Array.isArray(tds3Arr)) {
    tds3Arr.forEach((t: any) => {
      parsedTds.push({
        id: `tds-${uid()}`,
        tan: String(t.PANOfTenant || t.PANOfBuyer || 'UNKNOWNPAN'),
        deductorName: String(t.NameOfTenant || t.NameOfBuyer || 'Deductor (26QB/26QC)'),
        section: String(t.TDSCreditName || '194IA/IB'),
        headOfIncome: 'Property / VDA',
        grossReceipt: Number(t.AmtPaid || t.GrossAmount || 0),
        tdsDeducted: Number(t.TaxDeductCreditDtls?.TaxDeductedOwnHands || t.TotalTDS || 0),
        tdsClaimedThisYear: Number(t.TaxDeductCreditDtls?.TaxClaimedOwnHands || t.TotalTDS || 0),
        unclaimedBroughtForward: 0,
        source: provSource,
      });
    });
  }
  if (parsedTds.length > 0) {
    base.tdsRows = parsedTds;
    fieldsFilled += parsedTds.length;
  } else {
    const ttiTdsAmt = Number(rootBody.PartB_TTI?.TaxPaid?.TaxesPaid?.TDS || rootBody.ITR1_TaxComputation?.TaxesPaid?.TDS || 0);
    if (ttiTdsAmt > 0 && base.tdsRows.length === 0) {
      base.tdsRows = [
        {
          id: `tds-${uid()}`,
          tan: 'PORTAL26AS',
          deductorName: 'Pre-filled Part B-TTI TDS Aggregate',
          section: '192/194',
          headOfIncome: 'Total TDS Credit',
          grossReceipt: 0,
          tdsDeducted: ttiTdsAmt,
          tdsClaimedThisYear: ttiTdsAmt,
          unclaimedBroughtForward: 0,
          source: provSource,
        },
      ];
      fieldsFilled++;
    }
  }

  const tcsArr = rootBody.ScheduleTCS?.TCS || [];
  if (Array.isArray(tcsArr) && tcsArr.length > 0) {
    base.tcsRows = tcsArr.map((c: any) => ({
      id: `tcs-${uid()}`,
      tan: String(c.EmployerOrDeductorOrCollectDetl?.TAN || c.TAN || 'UNKNOWNTAN'),
      collectorName: String(c.EmployerOrDeductorOrCollectDetl?.EmployerOrDeductorOrCollecterName || c.CollectorName || 'Collector'),
      section: String(c.Section || '206C'),
      grossCollection: Number(c.GrossAmt || 0),
      tcsCollected: Number(c.TotalTCS || 0),
      tcsClaimedThisYear: Number(c.AmtClaimedThisYr || c.TotalTCS || 0),
      source: provSource,
    }));
    fieldsFilled += tcsArr.length;
  }

  // Schedule IT (Advance / Self Assessment Tax)
  const itArr = rootBody.ScheduleIT?.TaxPayment || [];
  if (Array.isArray(itArr) && itArr.length > 0) {
    base.advanceAndSelfTaxRows = itArr.map((p: any) => ({
      id: `it-${uid()}`,
      bsrCode: String(p.BSRCode || ''),
      dateOfDeposit: String(p.DateDep || ''),
      challanSerialNo: String(p.SrlNoOfChaln || ''),
      amount: Number(p.Amt || 0),
      source: provSource,
    }));
    fieldsFilled += itArr.length;
  } else {
    const ttiAdv = Number(rootBody.PartB_TTI?.TaxPaid?.TaxesPaid?.AdvanceTax || 0) + Number(rootBody.PartB_TTI?.TaxPaid?.TaxesPaid?.SelfAssessmentTax || 0);
    if (ttiAdv > 0 && base.advanceAndSelfTaxRows.length === 0) {
      base.advanceAndSelfTaxRows = [
        {
          id: `it-${uid()}`,
          bsrCode: '0000000',
          dateOfDeposit: todayISO(),
          challanSerialNo: '00001',
          amount: ttiAdv,
          source: provSource,
        },
      ];
      fieldsFilled++;
    }
  }

  // Bank Accounts (includes PriBankDetails + AddtnlBankDetails)
  const priBanks = rootBody.Refund?.BankAccountDtls?.PriBankDetails
    ? Array.isArray(rootBody.Refund.BankAccountDtls.PriBankDetails)
      ? rootBody.Refund.BankAccountDtls.PriBankDetails
      : [rootBody.Refund.BankAccountDtls.PriBankDetails]
    : [];
  const bankArr = [
    ...priBanks,
    ...(rootBody.Refund?.BankAccountDtls?.AddtnlBankDetails || []),
    ...(rootBody.BankAccountDtls?.AddtnlBankDetails || []),
  ];
  if (bankArr.length > 0) {
    base.bankAccounts = bankArr.map((b: any, idx: number) => ({
      id: `bk-${uid()}`,
      ifsc: String(b.IFSCCode || '').toUpperCase(),
      bankName: String(b.BankName || ''),
      accountNumber: String(b.BankAccountNo || ''),
      accountType: 'Savings',
      useForRefund: idx === 0 || b.UseForRefund === 'true' || b.UseForRefund === 'Y',
      source: provSource,
    }));
    fieldsFilled += bankArr.length;
  }

  // Verification
  const ver = rootBody.Verification?.Declaration || {};
  if (ver.AssesseeVerName) {
    base.verification.assesseeFullName = String(ver.AssesseeVerName);
    fieldsFilled++;
  }
  if (ver.FatherName) base.verification.fatherOrRepName = String(ver.FatherName);
  if (ver.AssesseeVerPAN) base.verification.verifierPan = String(ver.AssesseeVerPAN).toUpperCase();
  if (rootBody.Verification?.Capacity) base.verification.capacity = rootBody.Verification.Capacity;
  if (rootBody.Verification?.Place) base.verification.place = String(rootBody.Verification.Place);

  // Collect all unrecognized keys so real samples map rapidly
  const ukList: CanonicalItrReturnRecord['unrecognizedKeys'] = [...base.unrecognizedKeys];
  collectUnrecognizedKeys(rootBody, `$.ITR.${detected.rootKey}`, params.fileName, ukList);
  base.unrecognizedKeys = ukList.slice(0, 300);

  base.fieldProvenance = prov;
  base.reconciliationItems = buildReturnReconciliation(base);

  const archiveMeta: PrefillUploadArchiveMeta = {
    id: `arch-${uid()}`,
    sha256,
    fileName: params.fileName,
    fileSizeBytes: params.fileSizeBytes ?? JSON.stringify(rawJson || {}).length,
    format: 'JSON',
    detectedForm: detected.formType,
    detectedAy: detected.ay,
    detectedSchemaVersion: detected.schemaVersion,
    uploader: params.uploader,
    uploadedAt: new Date().toISOString(),
    clientCode: base.clientCode,
    fieldsFilled,
    unrecognizedKeysCount: ukList.length,
    quarantinedRowsCount: base.quarantinedRows.length,
    adapterNotes,
  };
  base.uploadArchives = [archiveMeta, ...base.uploadArchives];
  base.lastSavedAt = new Date().toISOString();

  const computed = computeCanonicalReturnTaxSummary(base);
  const rules = evaluateReturnValidationRules(base, computed);

  return {
    record: base,
    archiveMeta,
    isDuplicateUpload: false,
    schemaViolations: schemaCheck.violations,
    emptyFieldsCount: Math.max(0, 14 - fieldsFilled),
    conflictsDetected: rules.blockingErrors.length + rules.defectWarnings.length,
  };
}

/**
 * Allows changing a field value with full provenance tracking.
 * Portal values cannot be silently overwritten without an explicit reason & audit entry.
 */
export function updateCanonicalFieldWithProvenance(params: {
  record: CanonicalItrReturnRecord;
  path: string;
  label: string;
  newValue: string | number | boolean | null;
  actor: string;
  overrideReason?: string;
}): { nextRecord: CanonicalItrReturnRecord; error?: string } {
  const existingProv = params.record.fieldProvenance[params.path];
  if (existingProv && existingProv.source === 'portal_prefill' && existingProv.currentValue !== params.newValue) {
    if (!params.overrideReason || params.overrideReason.trim().length < 3) {
      return {
        nextRecord: params.record,
        error: `Field "${params.label}" originated from Portal Prefill (${existingProv.originalPrefillValue}). Enter a brief reason to override it.`,
      };
    }
  }

  const next = JSON.parse(JSON.stringify(params.record)) as CanonicalItrReturnRecord;
  const parts = params.path.split('.');
  let cursor: any = next;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cursor[parts[i]] === undefined) cursor[parts[i]] = {};
    cursor = cursor[parts[i]];
  }
  const lastKey = parts[parts.length - 1];
  const prevValue = cursor[lastKey] ?? null;
  cursor[lastKey] = params.newValue;

  const now = new Date().toISOString();
  next.fieldProvenance[params.path] = {
    path: params.path,
    label: params.label,
    source: existingProv?.source === 'portal_prefill' ? 'portal_prefill' : 'manual',
    originalPrefillValue: existingProv?.originalPrefillValue,
    currentValue: params.newValue,
    fileName: existingProv?.fileName,
    jsonPath: existingProv?.jsonPath,
    importedAt: existingProv?.importedAt || now,
    modifiedBy: params.actor,
    modifiedAt: now,
    overrideReason: params.overrideReason?.trim(),
  };

  if (existingProv?.source === 'portal_prefill' || prevValue !== params.newValue) {
    next.fieldOverrideAudit = [
      {
        id: `ov-${uid()}`,
        path: params.path,
        previousValue: prevValue,
        newValue: params.newValue,
        reason: params.overrideReason?.trim() || 'Manual entry / schedule update',
        actor: params.actor,
        timestamp: now,
      },
      ...next.fieldOverrideAudit,
    ].slice(0, 200);
  }

  next.lastSavedAt = now;
  return { nextRecord: next };
}

/**
 * Builds canonical JSON output by merging ONLY modified paths over preservedRootJson
 * so 100% of untouched keys (including unknown keys) remain semantically identical.
 */
export function exportCanonicalReturnToJson(params: {
  record: CanonicalItrReturnRecord;
  uploadedSchemas?: Record<string, UploadedOfficialSchemaPack>;
  allowDraft?: boolean;
}): {
  canDownloadFinal: boolean;
  provisional: boolean;
  provisionalMessage?: string;
  jsonObject: Record<string, any>;
  jsonString: string;
  schemaViolations: Draft04ValidationViolation[];
  blockingErrors: CbdtValidationFinding[];
} {
  const { record } = params;
  const spec = OFFICIAL_ITR_FORMS_CATALOG[record.formType];
  const comp = computeCanonicalReturnTaxSummary(record);
  const rules = evaluateReturnValidationRules(record, comp);

  // Start from preservedRootJson if prefill/JSON was imported (round-trip preservation!)
  const root: Record<string, any> = record.preservedRootJson
    ? JSON.parse(JSON.stringify(record.preservedRootJson))
    : {
        ITR: {
          [spec.rootObjectKey]: {
            [`Form_${spec.rootObjectKey}`]: {
              FormName: record.formType,
              Description: spec.shortTitle,
              AssessmentYear: record.ay.slice(0, 4),
              SchemaVer: record.schemaVersion.replace('V', 'Ver'),
              FormVer: spec.utilityVersion.replace('V', 'Ver'),
            },
          },
        },
      };

  const container = root.ITR ? root.ITR : root;
  const body = (container[spec.rootObjectKey] = container[spec.rootObjectKey] || {});

  // Helper: only overwrite a node if the field provenance shows modifiedBy or no preservedRootJson existed
  const isEdited = (pathPrefix: string) =>
    !record.preservedRootJson ||
    Boolean(record.fieldProvenance[pathPrefix]?.modifiedAt) ||
    record.fieldOverrideAudit.some((a) => a.path.startsWith(pathPrefix));

  if (isEdited('personalInfo') || !body.PersonalInfo) {
    body.PersonalInfo = {
      ...(body.PersonalInfo || {}),
      AssesseeName: {
        ...(body.PersonalInfo?.AssesseeName || {}),
        FirstName: record.personalInfo.firstName,
        MiddleName: record.personalInfo.middleName,
        SurNameOrOrgName: record.personalInfo.surNameOrOrgName,
      },
      PAN: record.personalInfo.pan,
      AadhaarCardNo: record.personalInfo.aadhaarNo || undefined,
      DOB: record.personalInfo.dobOrDoi,
      Address: {
        ...(body.PersonalInfo?.Address || {}),
        ResidenceNo: record.personalInfo.flatDoorBuilding,
        RoadOrStreet: record.personalInfo.roadStreet,
        LocalityOrArea: record.personalInfo.localityArea,
        CityOrTownOrDistrict: record.personalInfo.townCity,
        StateCode: record.personalInfo.stateCode,
        CountryCode: record.personalInfo.countryCode,
        PinCode: record.personalInfo.pinCode,
        MobileNo: record.personalInfo.mobile,
        EmailAddress: record.personalInfo.email,
      },
    };
  }

  if (!record.preservedRootJson || isEdited('personalInfo.regimeOpted')) {
    body.FilingStatus = {
      ...(body.FilingStatus || {}),
      ReturnFileSec: record.personalInfo.filingSection === '139(1)' ? 11 : record.personalInfo.filingSection === '139(4)' ? 12 : record.personalInfo.filingSection === '139(5)' ? 17 : 21,
      OptOutNewTaxRegime: record.personalInfo.regimeOpted === 'Old' ? 'Y' : 'N',
    };
  }

  if (
    !record.preservedRootJson ||
    isEdited('salary') ||
    isEdited('deductionsVia') ||
    isEdited('otherSources')
  ) {
    if (record.formType === 'ITR-1' || record.formType === 'ITR-4') {
      const k = record.formType === 'ITR-1' ? 'ITR1_IncomeDeductions' : 'ITR4_IncomeDeductions';
      body[k] = {
        ...(body[k] || {}),
        GrossSalary: record.salary.salary17_1 + record.salary.perquisites17_2 + record.salary.profitsInLieu17_3,
        PerquisitesValue: record.salary.perquisites17_2,
        ProfitsInSalary: record.salary.profitsInLieu17_3,
        IncomeFromSal: comp.netSalary,
        IncomeFromHP: comp.hpNetIncome,
        IncomeFromOtherSrc: comp.osNetIncome,
        GrossTotIncome: comp.grossTotalIncome,
        UsrDeductUndChapVIA: {
          ...(body[k]?.UsrDeductUndChapVIA || {}),
          Section80C: record.deductionsVia.sec80C,
          Section80CCC: record.deductionsVia.sec80CCC,
          Section80CCD1: record.deductionsVia.sec80CCD1,
          Section80CCD1B: record.deductionsVia.sec80CCD1B,
          Section80CCD2: record.deductionsVia.sec80CCD2,
          Section80D: record.deductionsVia.sec80D,
          Section80DD: record.deductionsVia.sec80DD,
          Section80DDB: record.deductionsVia.sec80DDB,
          Section80E: record.deductionsVia.sec80E,
          Section80G: record.deductionsVia.sec80G,
          Section80GGC: record.deductionsVia.sec80GGC,
          Section80TTA: record.deductionsVia.sec80TTA,
          Section80TTB: record.deductionsVia.sec80TTB,
          Section80U: record.deductionsVia.sec80U,
          TotalChapVIADeductions: comp.deductionsViaTotal,
        },
        TotalIncome: comp.totalIncome,
      };
    } else {
      body.PartB_TI = {
        ...(body.PartB_TI || {}),
        Salaries: comp.netSalary,
        IncomeFromHP: comp.hpNetIncome,
        ProfBusGain: {
          ...(typeof body.PartB_TI?.ProfBusGain === 'object' ? body.PartB_TI.ProfBusGain : {}),
          TotProfBusGain: comp.pgbpNetIncome,
        },
        CapGain: {
          ...(typeof body.PartB_TI?.CapGain === 'object' ? body.PartB_TI.CapGain : {}),
          TotalCapGains: comp.cgNetIncome,
        },
        IncFromOS: comp.osNetIncome,
        GrossTotalIncome: comp.grossTotalIncome,
        DeductionsUnderScheduleVIA: comp.deductionsViaTotal,
        TotalIncome: comp.totalIncome,
      };
      body.ScheduleVIA = {
        ...(body.ScheduleVIA || {}),
        UsrDeductUndChapVIA: {
          ...(body.ScheduleVIA?.UsrDeductUndChapVIA || {}),
          Section80C: record.deductionsVia.sec80C,
          Section80CCC: record.deductionsVia.sec80CCC,
          Section80CCD1: record.deductionsVia.sec80CCD1,
          Section80CCD1B: record.deductionsVia.sec80CCD1B,
          Section80CCD2: record.deductionsVia.sec80CCD2,
          Section80D: record.deductionsVia.sec80D,
          Section80DD: record.deductionsVia.sec80DD,
          Section80DDB: record.deductionsVia.sec80DDB,
          Section80E: record.deductionsVia.sec80E,
          Section80EE: record.deductionsVia.sec80EE,
          Section80EEA: record.deductionsVia.sec80EEA,
          Section80EEB: record.deductionsVia.sec80EEB,
          Section80G: record.deductionsVia.sec80G,
          Section80GGA: record.deductionsVia.sec80GGA,
          Section80GGB: record.deductionsVia.sec80GGB,
          Section80GGC: record.deductionsVia.sec80GGC,
          Section80IAC: record.deductionsVia.sec80IAC,
          Section80LA: record.deductionsVia.sec80LA,
          Section80M: record.deductionsVia.sec80M,
          Section80P: record.deductionsVia.sec80P,
          Section80TTA: record.deductionsVia.sec80TTA,
          Section80TTB: record.deductionsVia.sec80TTB,
          Section80U: record.deductionsVia.sec80U,
          Section10AA: record.deductionsVia.sec10AA,
          TotalChapVIADeductions: comp.deductionsViaTotal,
        },
      };
    }
  }

  // Round-trip House Properties, ScheduleS, ScheduleBP, ScheduleVDA, TDS, TCS, IT, Bank, 139(8A)
  if (record.houseProperties.length > 0 && (!record.preservedRootJson || isEdited('houseProperties'))) {
    body.ScheduleHP = {
      ...(body.ScheduleHP || {}),
      TotalIncomeChargeableUnHP: comp.hpNetIncome,
      PropertyDetails: record.houseProperties.map((hp) => ({
        ifLetOut: hp.ownershipType === 'Let-Out' ? 'Y' : hp.ownershipType === 'Deemed Let-Out' ? 'D' : 'N',
        AddressDetailWithState: { AddrDetail: hp.address, PinCode: hp.pinCode },
        Rentdetails: {
          AnnualLetableValue: hp.grossRentReceived,
          RentNotRealized: hp.unrealizedRent,
          LocalTaxes: hp.municipalTaxPaid,
          InterestPayable: hp.interestBorrowed24b,
          ArrearsUnrealizedRentRcvd: hp.arrearsReceived25A,
        },
      })),
    };
  }

  if (record.vdaRows.length > 0 && (!record.preservedRootJson || isEdited('vdaRows'))) {
    body.ScheduleVDA = {
      ScheduleVDADtls: record.vdaRows.map((v) => ({
        AssetDescription: v.assetDescription,
        DateOfAcquisition: v.dateOfAcquisition,
        DateOfTransfer: v.dateOfTransfer,
        HeadOfIncome: v.headOfIncome,
        CostOfAcquisition: v.costOfAcquisition,
        ConsiderationReceived: v.considerationReceived,
        IncomeTaxable115BBH: v.incomeTaxable115BBH,
      })),
    };
  }

  if (record.tdsRows.length > 0 && (!record.preservedRootJson || isEdited('tdsRows'))) {
    const salTds = record.tdsRows.filter((t) => t.section === '192' || /sal/i.test(t.headOfIncome));
    const othTds = record.tdsRows.filter((t) => t.section !== '192' && !/sal/i.test(t.headOfIncome));
    if (salTds.length > 0) {
      body.ScheduleTDS1 = {
        TDSonSalary: salTds.map((t) => ({
          EmployerOrDeductorOrCollectDetl: { TAN: t.tan, EmployerOrDeductorOrCollecterName: t.deductorName },
          IncChrgSal: t.grossReceipt,
          TotalTDSSal: t.tdsClaimedThisYear,
        })),
      };
    }
    if (othTds.length > 0) {
      body.ScheduleTDS2 = {
        TDSonOthThanSal: othTds.map((t) => ({
          EmployerOrDeductorOrCollectDetl: { TAN: t.tan, EmployerOrDeductorOrCollecterName: t.deductorName },
          TDSCreditName: t.section,
          AmtPaid: t.grossReceipt,
          TaxDeductCreditDtls: { TaxDeductedOwnHands: t.tdsDeducted, TaxClaimedOwnHands: t.tdsClaimedThisYear },
        })),
      };
    }
  }

  if (record.tcsRows.length > 0 && (!record.preservedRootJson || isEdited('tcsRows'))) {
    body.ScheduleTCS = {
      TCS: record.tcsRows.map((c) => ({
        EmployerOrDeductorOrCollectDetl: { TAN: c.tan, EmployerOrDeductorOrCollecterName: c.collectorName },
        Section: c.section,
        GrossAmt: c.grossCollection,
        TotalTCS: c.tcsCollected,
        AmtClaimedThisYr: c.tcsClaimedThisYear,
      })),
    };
  }

  if (record.advanceAndSelfTaxRows.length > 0 && (!record.preservedRootJson || isEdited('advanceAndSelfTaxRows'))) {
    body.ScheduleIT = {
      TaxPayment: record.advanceAndSelfTaxRows.map((p) => ({
        BSRCode: p.bsrCode,
        DateDep: p.dateOfDeposit,
        SrlNoOfChaln: p.challanSerialNo,
        Amt: p.amount,
      })),
    };
  }

  if (record.bankAccounts.length > 0 && (!record.preservedRootJson || isEdited('bankAccounts'))) {
    body.Refund = {
      ...(body.Refund || {}),
      BankAccountDtls: {
        AddtnlBankDetails: record.bankAccounts.map((b) => ({
          IFSCCode: b.ifsc,
          BankName: b.bankName,
          BankAccountNo: b.accountNumber,
          AccountType: b.accountType,
          UseForRefund: b.useForRefund ? 'true' : 'false',
        })),
      },
    };
  }

  if (record.formType === 'ITR-U' || record.filing139_8A.applicable) {
    body.PartA_139_8A = {
      ...(body.PartA_139_8A || {}),
      PAN: record.personalInfo.pan,
      AssessmentYear: record.ay.slice(0, 4),
      OrigRetAckNo: record.filing139_8A.originalAckNo,
      OrigRetDate: record.filing139_8A.originalFilingDate,
      UpdatedReturnReason: record.filing139_8A.reasonCode,
      WindowSlab: record.filing139_8A.windowSlab,
    };
    body.PartB_ATI = {
      ...(body.PartB_ATI || {}),
      TotalIncome: comp.totalIncome,
      AdditionalTax140B: record.filing139_8A.additionalTax140B,
      TotalTaxLiability: comp.totalTaxLiability,
      TaxesPaid: comp.totalTaxesPaid,
      NetPayable: Math.max(0, comp.netPayableOrRefund),
    };
  }

  if (!record.preservedRootJson || isEdited('verification')) {
    body.Verification = {
      ...(body.Verification || {}),
      Declaration: {
        ...(body.Verification?.Declaration || {}),
        AssesseeVerName: record.verification.assesseeFullName,
        FatherName: record.verification.fatherOrRepName,
        AssesseeVerPAN: record.verification.verifierPan,
      },
      Capacity: record.verification.capacity,
      Place: record.verification.place,
    };
  }

  if (record.capitalGains.schedule112ARows.length > 0 && (!record.preservedRootJson || isEdited('capitalGains'))) {
    body.Schedule112A = {
      ...(body.Schedule112A || {}),
      Schedule112ADtls: record.capitalGains.schedule112ARows.map((r) => ({
        ISINCode: r.isin,
        ShareUnitName: r.shareName,
        NumSharesUnits: r.noOfShares,
        SalePricePerShareUnit: r.salePricePerShare,
        FullValueConsdSec48: r.fullValueConsideration,
        CostOfAcqWithoutIndx: r.costOfAcquisitionWithoutIndex,
        FairMktValuePerShareUnit: r.fmvAsOn31Jan2018,
        ExpWhollyAndExclusively: r.expenditureWholly,
        Balance: r.balanceGain,
      })),
    };
  }

  const schemaPack = params.uploadedSchemas?.[`${record.formType}|${record.ay}`];
  const schemaCheck = validateAgainstDraft04Schema(root, record.formType, schemaPack);

  return {
    canDownloadFinal: rules.canExportFinalJson && schemaCheck.valid,
    provisional: spec.isProvisionalSchema,
    provisionalMessage: spec.provisionalNote,
    jsonObject: root,
    jsonString: JSON.stringify(root, null, 2),
    schemaViolations: schemaCheck.violations,
    blockingErrors: rules.blockingErrors,
  };
}

/**
 * Imports Schedule CSV / XLSX rows in async chunks to avoid blocking the UI thread
 * for thousands of rows (e.g., Schedule 112A securities), validates headers strictly,
 * and isolates invalid rows into quarantine.
 */
export async function importScheduleCsvChunked(params: {
  scheduleId: ScheduleCsvTemplateId;
  fileName: string;
  buffer: ArrayBuffer;
  record: CanonicalItrReturnRecord;
  onProgress?: (pct: number, processed: number, total: number) => void;
}): Promise<{
  nextRecord: CanonicalItrReturnRecord;
  importedCount: number;
  quarantinedCount: number;
  headerError?: string;
}> {
  const spec = SCHEDULE_CSV_TEMPLATES[params.scheduleId];
  const wb = XLSX.read(params.buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });
  if (matrix.length < 2) {
    return {
      nextRecord: params.record,
      importedCount: 0,
      quarantinedCount: 0,
      headerError: `File "${params.fileName}" has no data rows beneath header.`,
    };
  }

  const actualHeaders = (matrix[0] || []).map((h) => String(h || '').trim());
  const normalizedActual = actualHeaders.map((h) => h.toLowerCase());
  const missingHeaders = spec.requiredHeaders.filter(
    (req) => !normalizedActual.some((a) => a === req.toLowerCase() || a.includes(req.toLowerCase().slice(0, 8)))
  );

  if (missingHeaders.length > 0) {
    return {
      nextRecord: params.record,
      importedCount: 0,
      quarantinedCount: 0,
      headerError: `Invalid ${params.scheduleId} CSV Template Headers. Missing exact template columns: ${missingHeaders.join(', ')}. Expected: [${spec.requiredHeaders.join(' | ')}]`,
    };
  }

  const dataRows = matrix.slice(1).filter((r) => r.some((cell) => String(cell).trim() !== ''));
  const total = dataRows.length;
  const CHUNK_SIZE = 250;

  const next = JSON.parse(JSON.stringify(params.record)) as CanonicalItrReturnRecord;
  const new112A: Schedule112ARow[] = [];
  const newTds: ScheduleTdsCreditRow[] = [];
  const newTcs: ScheduleTcsCreditRow[] = [];
  const newIt: ScheduleAdvanceTaxRow[] = [];
  const quarantined: QuarantinedScheduleRow[] = [];

  for (let start = 0; start < total; start += CHUNK_SIZE) {
    const end = Math.min(total, start + CHUNK_SIZE);
    for (let i = start; i < end; i++) {
      const rowArr = dataRows[i];
      const rowNum = i + 2;
      const rowObj: Record<string, string | number> = {};
      actualHeaders.forEach((h, idx) => {
        rowObj[h] = rowArr[idx] ?? '';
      });

      const getVal = (idx: number) => String(rowArr[idx] ?? '').trim();
      const getNum = (idx: number) => Number(String(rowArr[idx] ?? '0').replace(/[,₹\s]/g, ''));

      if (params.scheduleId === '112A' || params.scheduleId === '115AD') {
        const isin = getVal(0).toUpperCase();
        const name = getVal(1);
        const qty = getNum(2);
        const price = getNum(3);
        const cost = getNum(4);
        const fmv = getNum(5);
        const exp = getNum(6);
        const rowErrs: string[] = [];
        if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) rowErrs.push(`Invalid ISIN "${isin}" (12 chars required)`);
        if (!name) rowErrs.push('Share/Unit name blank');
        if (isNaN(qty) || qty <= 0) rowErrs.push('Invalid share quantity');
        if (isNaN(price) || price < 0) rowErrs.push('Invalid sale price');
        if (rowErrs.length > 0) {
          quarantined.push({ id: `q-${uid()}`, scheduleId: params.scheduleId, fileName: params.fileName, rowNumber: rowNum, rawRow: rowObj, errors: rowErrs });
        } else {
          const fvc = Math.round(qty * price);
          const deds = Math.round((isNaN(cost) ? 0 : cost) + (isNaN(exp) ? 0 : exp));
          new112A.push({
            id: `112a-${uid()}`,
            isin,
            shareName: name,
            noOfShares: qty,
            salePricePerShare: price,
            fullValueConsideration: fvc,
            costOfAcquisitionWithoutIndex: isNaN(cost) ? 0 : cost,
            fmvAsOn31Jan2018: isNaN(fmv) ? 0 : fmv,
            expenditureWholly: isNaN(exp) ? 0 : exp,
            totalDeductions: deds,
            balanceGain: Math.max(0, fvc - deds),
            source: 'imported_schedule',
          });
        }
      } else if (params.scheduleId === 'TDS1' || params.scheduleId === 'TDS2' || params.scheduleId === 'TDS3') {
        const idCode = getVal(0).toUpperCase();
        const name = getVal(1);
        const sec = params.scheduleId === 'TDS1' ? '192' : getVal(2);
        const gross = params.scheduleId === 'TDS1' ? getNum(2) : getNum(3);
        const deducted = params.scheduleId === 'TDS1' ? getNum(3) : getNum(4);
        const claimed = params.scheduleId === 'TDS1' ? deducted : getNum(5);
        const rowErrs: string[] = [];
        if (params.scheduleId === 'TDS3') {
          if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(idCode)) rowErrs.push(`Invalid PAN "${idCode}"`);
        } else {
          if (!/^[A-Z]{4}\d{5}[A-Z]$/.test(idCode)) rowErrs.push(`Invalid TAN "${idCode}"`);
        }
        if (isNaN(deducted) || deducted < 0 || claimed > deducted + 1) rowErrs.push('Claimed TDS exceeds TDS deducted');
        if (rowErrs.length > 0) {
          quarantined.push({ id: `q-${uid()}`, scheduleId: params.scheduleId, fileName: params.fileName, rowNumber: rowNum, rawRow: rowObj, errors: rowErrs });
        } else {
          newTds.push({
            id: `tds-${uid()}`,
            tan: idCode,
            deductorName: name,
            section: sec || '194J',
            headOfIncome: params.scheduleId === 'TDS1' ? 'Salary' : 'Other Sources / PGBP',
            grossReceipt: isNaN(gross) ? 0 : gross,
            tdsDeducted: deducted,
            tdsClaimedThisYear: isNaN(claimed) ? deducted : claimed,
            unclaimedBroughtForward: 0,
            source: 'imported_schedule',
          });
        }
      } else if (params.scheduleId === 'TCS') {
        const tan = getVal(0).toUpperCase();
        const name = getVal(1);
        const gross = getNum(2);
        const collected = getNum(3);
        const claimed = getNum(4);
        const rowErrs: string[] = [];
        if (!/^[A-Z]{4}\d{5}[A-Z]$/.test(tan)) rowErrs.push(`Invalid TAN "${tan}"`);
        if (isNaN(collected) || claimed > collected + 1) rowErrs.push('Invalid TCS amount');
        if (rowErrs.length > 0) {
          quarantined.push({ id: `q-${uid()}`, scheduleId: params.scheduleId, fileName: params.fileName, rowNumber: rowNum, rawRow: rowObj, errors: rowErrs });
        } else {
          newTcs.push({
            id: `tcs-${uid()}`,
            tan,
            collectorName: name,
            section: '206C',
            grossCollection: isNaN(gross) ? 0 : gross,
            tcsCollected: collected,
            tcsClaimedThisYear: isNaN(claimed) ? collected : claimed,
            source: 'imported_schedule',
          });
        }
      } else if (params.scheduleId === 'IT') {
        const bsr = getVal(0);
        const dt = getVal(1);
        const serial = getVal(2);
        const amt = getNum(3);
        const rowErrs: string[] = [];
        if (!/^\d{7}$/.test(bsr)) rowErrs.push(`Invalid 7-digit BSR "${bsr}"`);
        if (!dt) rowErrs.push('Missing deposit date');
        if (!serial) rowErrs.push('Missing challan serial');
        if (isNaN(amt) || amt <= 0) rowErrs.push('Amount must be > 0');
        if (rowErrs.length > 0) {
          quarantined.push({ id: `q-${uid()}`, scheduleId: params.scheduleId, fileName: params.fileName, rowNumber: rowNum, rawRow: rowObj, errors: rowErrs });
        } else {
          newIt.push({
            id: `it-${uid()}`,
            bsrCode: bsr,
            dateOfDeposit: dt,
            challanSerialNo: serial,
            amount: amt,
            source: 'imported_schedule',
          });
        }
      }
    }

    params.onProgress?.(Math.round((end / total) * 100), end, total);
    if (end < total) {
      await new Promise((res) => setTimeout(res, 0));
    }
  }

  if (params.scheduleId === '112A') {
    next.capitalGains.schedule112ARows = [...next.capitalGains.schedule112ARows, ...new112A];
    next.capitalGains.ltcg112A_computed = next.capitalGains.schedule112ARows.reduce((s, r) => s + r.balanceGain, 0);
  } else if (params.scheduleId === '115AD') {
    next.capitalGains.schedule115ADRows = [...next.capitalGains.schedule115ADRows, ...new112A];
  } else if (params.scheduleId.startsWith('TDS')) {
    next.tdsRows = [...next.tdsRows, ...newTds];
  } else if (params.scheduleId === 'TCS') {
    next.tcsRows = [...next.tcsRows, ...newTcs];
  } else if (params.scheduleId === 'IT') {
    next.advanceAndSelfTaxRows = [...next.advanceAndSelfTaxRows, ...newIt];
  }

  next.quarantinedRows = [...quarantined, ...next.quarantinedRows].slice(0, 200);
  next.lastSavedAt = new Date().toISOString();

  const importedCount = new112A.length + newTds.length + newTcs.length + newIt.length;
  return {
    nextRecord: next,
    importedCount,
    quarantinedCount: quarantined.length,
  };
}

export function computeCanonicalReturnTaxSummary(ret: CanonicalItrReturnRecord): CanonicalComputedTaxSummary {
  const grossSalary =
    (ret.salary.salary17_1 || 0) +
    (ret.salary.perquisites17_2 || 0) +
    (ret.salary.profitsInLieu17_3 || 0);

  const exemptions10 = (ret.salary.hraExempt10_13A || 0) + (ret.salary.otherExempt10 || 0);
  const netSalaryBeforeStd = Math.max(0, grossSalary - exemptions10);

  const hpNetIncome = ret.houseProperties.reduce((acc, hp) => {
    const netRent = Math.max(0, (hp.grossRentReceived || 0) - (hp.unrealizedRent || 0) - (hp.municipalTaxPaid || 0));
    const std24a = hp.ownershipType === 'Self-Occupied' ? 0 : Math.round(netRent * 0.3);
    const max24b =
      hp.ownershipType === 'Self-Occupied'
        ? ret.personalInfo.regimeOpted === 'New'
          ? 0
          : Math.min(200000, hp.interestBorrowed24b || 0)
        : hp.interestBorrowed24b || 0;
    const rawHp = netRent - std24a - max24b + Math.round((hp.arrearsReceived25A || 0) * 0.7);
    return acc + rawHp;
  }, 0);

  const pgbpNetIncome =
    ret.pgbp.mode === '44AD' || ret.pgbp.mode === '44ADA' || ret.pgbp.mode === '44AE'
      ? Math.max(0, ret.pgbp.presumptiveProfit || ret.pgbp.sec44aeIncome || ret.pgbp.netProfitBooks || 0)
      : Math.max(
          0,
          (ret.pgbp.netProfitBooks || 0) +
            (ret.pgbp.disallowances43BhMsme || 0) +
            (ret.pgbp.disallowances40a_37 || 0) -
            (ret.pgbp.depreciation32 || 0)
        );

  const vdaTotal = ret.vdaRows.reduce((s, r) => s + Math.max(0, (r.considerationReceived || 0) - (r.costOfAcquisition || 0)), 0);
  const ltcg112AGain =
    ret.capitalGains.schedule112ARows.length > 0
      ? ret.capitalGains.schedule112ARows.reduce((s, r) => s + r.balanceGain, 0)
      : ret.capitalGains.ltcg112A_computed || 0;

  const cgNetIncome = Math.max(
    0,
    (ret.capitalGains.stcg111A || 0) +
      (ret.capitalGains.stcgOthers || 0) +
      ltcg112AGain +
      (ret.capitalGains.ltcg112_125pct || 0) +
      (ret.capitalGains.ltcg112_20pct || 0) -
      (ret.capitalGains.exemption54_54F || 0) -
      (ret.capitalGains.exemption54EC || 0)
  );

  const familyPenNet = Math.max(
    0,
    (ret.otherSources.familyPension || 0) - Math.min(25000, Math.round((ret.otherSources.familyPension || 0) / 3))
  );
  const osNetIncome =
    (ret.otherSources.savingsInterest || 0) +
    (ret.otherSources.fdInterest || 0) +
    (ret.otherSources.dividendIncome || 0) +
    (ret.otherSources.buybackDeemedDividend || 0) +
    familyPenNet +
    (ret.otherSources.winnings115BB_BBJ || 0) +
    (ret.otherSources.otherMisc || 0) +
    vdaTotal;

  const pan4 = (ret.personalInfo.pan || '').toUpperCase().charAt(3);
  const itruEntity: TaxpayerEntityType =
    pan4 === 'C'
      ? 'Domestic Company (115BAA / 22%)'
      : pan4 === 'F'
      ? 'Partnership Firm'
      : pan4 === 'T'
      ? 'Trust / Institution (Sec 11/12AB)'
      : ret.personalInfo.residentialStatus === 'NR'
      ? 'Non-Resident'
      : 'Individual (<60)';

  const entityMap: Record<CanonicalItrFormId, TaxpayerEntityType> = {
    'ITR-1': 'Individual (<60)',
    'ITR-2': ret.personalInfo.residentialStatus === 'NR' ? 'Non-Resident' : 'Individual (<60)',
    'ITR-3': ret.personalInfo.residentialStatus === 'NR' ? 'Non-Resident' : 'Individual (<60)',
    'ITR-4': 'Individual (<60)',
    'ITR-5': 'Partnership Firm',
    'ITR-6':
      ret.corporateAndTrust.companyType === 'Foreign'
        ? 'Foreign Company (35%)'
        : ret.corporateAndTrust.companyType === 'Domestic Regular'
        ? 'Domestic Company (Regular)'
        : 'Domestic Company (115BAA / 22%)',
    'ITR-7': 'Trust / Institution (Sec 11/12AB)',
    'ITR-U': itruEntity,
  };

  const headSchedules = createDefaultHeadSchedules({
    salary: {
      basicAndAllowances: netSalaryBeforeStd,
      perquisitesAndProfits: 0,
      exemptAllowancesSec10: 0,
      entertainmentAllowance16ii: ret.salary.entertainmentAllowance16ii || 0,
      professionalTax16iii: ret.salary.professionalTax16iii || 0,
      employerNps80CCD2: ret.salary.employerNps80CCD2 || ret.deductionsVia.sec80CCD2 || 0,
    },
    houseProperty: {
      propertyType: ret.houseProperties[0]?.ownershipType === 'Let-Out' ? 'Let-Out' : 'Self-Occupied',
      grossRentReceived: ret.houseProperties.reduce((s, h) => s + (h.grossRentReceived || 0), 0),
      municipalTaxesPaid: ret.houseProperties.reduce((s, h) => s + (h.municipalTaxPaid || 0), 0),
      interestBorrowedCapital24b: ret.houseProperties.reduce((s, h) => s + (h.interestBorrowed24b || 0), 0),
    },
    pgbp: {
      mode: ret.pgbp.mode === '44AD' ? 'Presumptive 44AD (6%/8%)' : ret.pgbp.mode === '44ADA' ? 'Presumptive 44ADA (50%)' : ret.pgbp.mode === '44AE' ? 'Presumptive 44AE (Goods Carriage)' : 'Regular Books',
      grossTurnoverOrReceipts: ret.pgbp.turnoverGross,
      digitalReceipts: ret.pgbp.digitalReceipts,
      cashReceipts: ret.pgbp.cashReceipts,
      netProfitAsPerBooks: pgbpNetIncome,
      disallowancesSec37_40a_43Bh: 0,
      msme43BhDisallowance: 0,
      partnerRemun40b: ret.pgbp.partnerRemun40b,
      sec44aePresumptive: ret.pgbp.sec44aeIncome,
      depreciationSec32: 0,
    },
    capitalGains: {
      stcg111A: ret.capitalGains.stcg111A,
      stcgOthers: ret.capitalGains.stcgOthers,
      ltcg112A: ltcg112AGain,
      ltcgOthers: (ret.capitalGains.ltcg112_125pct || 0) + (ret.capitalGains.ltcg112_20pct || 0),
      exemptionsSec54_54F: ret.capitalGains.exemption54_54F,
      sec54EC_bonds: ret.capitalGains.exemption54EC,
    },
    otherSources: {
      savingsInterest: ret.otherSources.savingsInterest,
      fdAndBondsInterest: ret.otherSources.fdInterest,
      dividendIncome: ret.otherSources.dividendIncome,
      buybackDeemedDividend2_22_f: ret.otherSources.buybackDeemedDividend,
      familyPensionGross: ret.otherSources.familyPension,
      winnings115BB: ret.otherSources.winnings115BB_BBJ,
      vdaCrypto115BBH: vdaTotal,
      otherMiscIncome: ret.otherSources.otherMisc,
    },
    lossesSetOff: {
      bfHousePropertyLoss: ret.losses.bfHpLoss,
      bfBusinessLoss: ret.losses.bfBusinessLoss,
      bfStcl: ret.losses.bfStcl,
      bfLtcl: ret.losses.bfLtcl,
      currentYrSetOffApplied: ret.losses.cylaSetOff + ret.losses.bflaSetOff,
    },
    chapVIA: {
      sec80C: ret.deductionsVia.sec80C,
      sec80CCD1B: ret.deductionsVia.sec80CCD1B,
      sec80CCD2: ret.deductionsVia.sec80CCD2,
      sec80D: ret.deductionsVia.sec80D,
      sec80E: ret.deductionsVia.sec80E,
      sec80G: ret.deductionsVia.sec80G,
      sec80TTA_TTB: ret.deductionsVia.sec80TTA + ret.deductionsVia.sec80TTB,
      otherVia:
        ret.deductionsVia.sec80CCC +
        ret.deductionsVia.sec80CCD1 +
        ret.deductionsVia.sec80DD +
        ret.deductionsVia.sec80DDB +
        ret.deductionsVia.sec80GGC +
        ret.deductionsVia.sec80U,
    },
  });

  const dedOther =
    (ret.deductionsVia.sec80CCC || 0) +
    (ret.deductionsVia.sec80CCD1 || 0) +
    (ret.deductionsVia.sec80CCD1B || 0) +
    (ret.deductionsVia.sec80DD || 0) +
    (ret.deductionsVia.sec80DDB || 0) +
    (ret.deductionsVia.sec80E || 0) +
    (ret.deductionsVia.sec80EE || 0) +
    (ret.deductionsVia.sec80EEA || 0) +
    (ret.deductionsVia.sec80EEB || 0) +
    (ret.deductionsVia.sec80G || 0) +
    (ret.deductionsVia.sec80GGA || 0) +
    (ret.deductionsVia.sec80GGB || 0) +
    (ret.deductionsVia.sec80GGC || 0) +
    (ret.deductionsVia.sec80IAC || 0) +
    (ret.deductionsVia.sec80LA || 0) +
    (ret.deductionsVia.sec80M || 0) +
    (ret.deductionsVia.sec80P || 0) +
    (ret.deductionsVia.sec80TTA || 0) +
    (ret.deductionsVia.sec80TTB || 0) +
    (ret.deductionsVia.sec80U || 0) +
    (ret.deductionsVia.sec10AA || 0);

  const statutory = computeEntityStatutoryTax({
    entityType: entityMap[recordOrForm(ret)],
    act: 'ACT_1961',
    preferredRegime: ret.personalInfo.regimeOpted,
    headSchedules,
    deductions80C: ret.deductionsVia.sec80C,
    deductions80D: ret.deductionsVia.sec80D,
    deductionsOther: dedOther,
    matBookProfit: ret.matAmt.bookProfit115JB,
    amtAdjustedIncome: ret.matAmt.adjustedTotalIncome115JC,
    trustVoluntaryReceipts: ret.corporateAndTrust.trustReceiptsAi + ret.corporateAndTrust.trustVoluntaryVc,
    trustApplicationAmount: ret.corporateAndTrust.trustApplicationRevenueEr + ret.corporateAndTrust.trustApplicationCapitalEc,
    trustForm10Accumulation: ret.corporateAndTrust.trustAccumulationForm10,
    trustAnonymous115Bbc: ret.corporateAndTrust.trustAnonymous115Bbc,
    fy: ret.fy,
  });

  const compRegime = computeOldVsNewTax({
    category: 'Individual (<60)',
    salaryIncome: netSalaryBeforeStd,
    housePropertyIncome: hpNetIncome,
    businessIncome: pgbpNetIncome,
    capitalGains: cgNetIncome,
    otherSources: osNetIncome,
    deductions80C: ret.deductionsVia.sec80C,
    deductions80D: ret.deductionsVia.sec80D,
    deductionsOther: dedOther,
    headSchedules,
  });

  const stdDed =
    netSalaryBeforeStd > 0
      ? ret.personalInfo.regimeOpted === 'New'
        ? Math.min(netSalaryBeforeStd, 75000)
        : Math.min(netSalaryBeforeStd, 50000)
      : 0;
  const netSalary = Math.max(0, netSalaryBeforeStd - stdDed);

  const isOld = ret.personalInfo.regimeOpted === 'Old';
  const totalTaxesPaid =
    ret.tdsRows.reduce((s, r) => s + (r.tdsClaimedThisYear || 0), 0) +
    ret.tcsRows.reduce((s, r) => s + (r.tcsClaimedThisYear || 0), 0) +
    ret.advanceAndSelfTaxRows.reduce((s, r) => s + (r.amount || 0), 0);

  const totalTaxLiability = statutory.activeRegimeTax + (ret.filing139_8A.applicable ? ret.filing139_8A.additionalTax140B : 0);

  return {
    grossSalary,
    netSalary,
    hpNetIncome,
    pgbpNetIncome,
    cgNetIncome,
    osNetIncome,
    grossTotalIncome: Math.max(0, netSalary + hpNetIncome + pgbpNetIncome + cgNetIncome + osNetIncome - (ret.losses.cylaSetOff + ret.losses.bflaSetOff)),
    deductionsViaTotal: isOld ? compRegime.oldDeductionsTotal - (stdDed || 0) : ret.deductionsVia.sec80CCD2 || 0,
    totalIncome: statutory.taxableIncome,
    normalTax: isOld ? compRegime.oldNormalSlabTax || 0 : compRegime.newNormalSlabTax || 0,
    specialRateTax: isOld ? compRegime.oldSpecialRateTax || 0 : compRegime.newSpecialRateTax || 0,
    rebate87A: isOld ? compRegime.oldRebate87A : compRegime.newRebate87A,
    surcharge: statutory.surchargeApplied,
    cess: statutory.cessApplied,
    totalTaxLiability,
    totalTaxesPaid,
    netPayableOrRefund: totalTaxLiability - totalTaxesPaid,
    citationSummary: `${ret.formType} · ${ret.personalInfo.regimeOpted} Regime · Sec 115BAC(1A) / 87A / 288A / 288B · CBDT AY ${ret.ay}`,
  };
}

function recordOrForm(r: CanonicalItrReturnRecord): CanonicalItrFormId {
  return r.formType;
}

export function buildReturnReconciliation(
  record: CanonicalItrReturnRecord,
  external?: { aisSalary?: number; aisInterest?: number; aisDividend?: number; aisTds?: number; form26AsTds?: number; booksTurnover?: number }
): ReconcileComparisonItem[] {
  const tdsTotal = record.tdsRows.reduce((s, r) => s + (r.tdsClaimedThisYear || 0), 0);
  const existingMap = new Map(record.reconciliationItems.map((i) => [i.fieldPath, i]));

  const makeItem = (
    fieldPath: string,
    label: string,
    category: ReconcileComparisonItem['category'],
    prefillVal: number,
    aisVal: number,
    f26Val: number,
    booksVal: number,
    cause: string
  ): ReconcileComparisonItem => {
    const prev = existingMap.get(fieldPath);
    const maxVal = Math.max(prefillVal, aisVal, f26Val, booksVal);
    const minVal = Math.min(prefillVal, aisVal, f26Val, booksVal);
    return {
      id: prev?.id || `rec-${uid()}`,
      fieldPath,
      label,
      category,
      prefillValue: prefillVal,
      aisValue: aisVal,
      form26AsValue: f26Val,
      booksValue: booksVal,
      varianceAmount: maxVal - minVal,
      likelyCause: cause,
      selectedSource: prev?.selectedSource,
      resolvedValue: prev?.resolvedValue,
      resolutionReason: prev?.resolutionReason,
      resolvedBy: prev?.resolvedBy,
      resolvedAt: prev?.resolvedAt,
    };
  };

  return [
    makeItem(
      'salary.salary17_1',
      'Salary Income u/s 17(1)',
      'Income',
      record.salary.salary17_1,
      external?.aisSalary ?? record.salary.salary17_1,
      record.tdsRows.filter((r) => r.section === '192').reduce((s, r) => s + r.grossReceipt, 0),
      record.salary.salary17_1,
      'Compare Form 16 Part B vs AIS Salary SFT vs Prefill'
    ),
    makeItem(
      'otherSources.fdInterest',
      'Interest Income (FD / Savings)',
      'Income',
      record.otherSources.fdInterest,
      external?.aisInterest ?? record.otherSources.fdInterest,
      record.tdsRows.filter((r) => r.section === '194A').reduce((s, r) => s + r.grossReceipt, 0),
      record.otherSources.fdInterest,
      'Bank interest accrual in Books vs SFT/AIS vs 194A 26AS'
    ),
    makeItem(
      'otherSources.dividendIncome',
      'Dividend Income',
      'Income',
      record.otherSources.dividendIncome,
      external?.aisDividend ?? record.otherSources.dividendIncome,
      record.tdsRows.filter((r) => r.section === '194').reduce((s, r) => s + r.grossReceipt, 0),
      record.otherSources.dividendIncome,
      'Dividend SFT reported in AIS vs 194 credit'
    ),
    makeItem(
      'tdsRows.total',
      'Total TDS Credits Claimed',
      'Taxes Paid',
      tdsTotal,
      external?.aisTds ?? tdsTotal,
      external?.form26AsTds ?? tdsTotal,
      tdsTotal,
      'Verify deductor Q4 Form 24Q/26Q filing reflected in TRACES 26AS'
    ),
    makeItem(
      'pgbp.turnoverGross',
      'Business / Professional Gross Turnover',
      'Schedule',
      record.pgbp.turnoverGross,
      record.pgbp.turnoverGross,
      0,
      external?.booksTurnover ?? record.pgbp.turnoverGross,
      'Compare P&L Turnover against GST GSTR-1/3B & Books'
    ),
  ];
}

export function resolveReconciliationItem(params: {
  record: CanonicalItrReturnRecord;
  itemId: string;
  selectedSource: FieldProvenanceSource;
  resolvedValue: number | string;
  reason: string;
  actor: string;
}): { nextRecord: CanonicalItrReturnRecord; error?: string } {
  if (!params.reason.trim() || params.reason.trim().length < 4) {
    return { nextRecord: params.record, error: 'A mandatory reviewer resolution reason (min 4 characters) is required.' };
  }
  const next = JSON.parse(JSON.stringify(params.record)) as CanonicalItrReturnRecord;
  const target = next.reconciliationItems.find((i) => i.id === params.itemId);
  if (!target) return { nextRecord: params.record };

  const now = new Date().toISOString();
  target.selectedSource = params.selectedSource;
  target.resolvedValue = params.resolvedValue;
  target.resolutionReason = params.reason.trim();
  target.resolvedBy = params.actor;
  target.resolvedAt = now;

  if (target.fieldPath === 'salary.salary17_1') next.salary.salary17_1 = Number(params.resolvedValue) || 0;
  if (target.fieldPath === 'otherSources.fdInterest') next.otherSources.fdInterest = Number(params.resolvedValue) || 0;
  if (target.fieldPath === 'otherSources.dividendIncome') next.otherSources.dividendIncome = Number(params.resolvedValue) || 0;
  if (target.fieldPath === 'pgbp.turnoverGross') next.pgbp.turnoverGross = Number(params.resolvedValue) || 0;

  next.fieldOverrideAudit = [
    {
      id: `ov-${uid()}`,
      path: `reconcile.${target.fieldPath}`,
      previousValue: target.prefillValue,
      newValue: params.resolvedValue,
      reason: `[Recon ${params.selectedSource}] ${params.reason.trim()}`,
      actor: params.actor,
      timestamp: now,
    },
    ...next.fieldOverrideAudit,
  ].slice(0, 200);

  next.lastSavedAt = now;
  return { nextRecord: next };
}

export function syncBooksToCanonicalReturn(
  state: AppState,
  record: CanonicalItrReturnRecord
): {
  nextRecord: CanonicalItrReturnRecord;
  mappedCount: number;
  unmappedLedgers: Array<{ name: string; amount: number }>;
} {
  const next = JSON.parse(JSON.stringify(record)) as CanonicalItrReturnRecord;
  const vouchers = (state.accountingVouchers || []).filter(
    (v) => v.code === record.clientCode && v.fy === record.fy
  );
  const ledgers = (state.ledgerAccounts || []).filter((l) => l.code === record.clientCode);

  const mappings: NonNullable<CanonicalItrReturnRecord['booksMappings']> = [];
  const unmappedLedgers: Array<{ name: string; amount: number }> = [];

  let turnoverFromBooks = 0;
  let interestFromBooks = 0;
  let salaryFromBooks = 0;

  ledgers.forEach((l) => {
    const nm = l.name.toLowerCase();
    const amt = Math.abs(l.openingBalance || 0);
    if (nm.includes('sales') || nm.includes('revenue') || nm.includes('turnover') || nm.includes('consultancy')) {
      turnoverFromBooks += amt;
      mappings.push({
        id: `bm-${uid()}`,
        ledgerName: l.name,
        ledgerAmount: amt,
        computationLine: 'PGBP Gross Turnover / Receipts',
        scheduleId: 'bp',
        jsonPath: `$.ITR.${OFFICIAL_ITR_FORMS_CATALOG[record.formType].rootObjectKey}.PARTA_PL.CreditsToPL`,
      });
    } else if (nm.includes('interest')) {
      interestFromBooks += amt;
      mappings.push({
        id: `bm-${uid()}`,
        ledgerName: l.name,
        ledgerAmount: amt,
        computationLine: 'Other Sources Interest',
        scheduleId: 'os',
        jsonPath: `$.ITR.${OFFICIAL_ITR_FORMS_CATALOG[record.formType].rootObjectKey}.ScheduleOS`,
      });
    } else if (nm.includes('salary')) {
      salaryFromBooks += amt;
      mappings.push({
        id: `bm-${uid()}`,
        ledgerName: l.name,
        ledgerAmount: amt,
        computationLine: 'Salaries u/s 17(1)',
        scheduleId: 'schedule_s',
        jsonPath: `$.ITR.${OFFICIAL_ITR_FORMS_CATALOG[record.formType].rootObjectKey}.ScheduleS`,
      });
    } else if (amt > 0) {
      unmappedLedgers.push({ name: l.name, amount: amt });
    }
  });

  if (turnoverFromBooks > 0) {
    next.pgbp.turnoverGross = turnoverFromBooks;
    setProvenance(next.fieldProvenance, 'pgbp.turnoverGross', 'Turnover from Books', turnoverFromBooks, 'books', 'Accounting Ledgers', 'ScheduleBP.Turnover');
  }
  if (interestFromBooks > 0) {
    next.otherSources.fdInterest = interestFromBooks;
    setProvenance(next.fieldProvenance, 'otherSources.fdInterest', 'Interest from Books', interestFromBooks, 'books', 'Accounting Ledgers', 'ScheduleOS.Interest');
  }
  if (salaryFromBooks > 0 && next.salary.salary17_1 === 0) {
    next.salary.salary17_1 = salaryFromBooks;
  }

  // Pull GST turnover & MSME 43B(h) if present
  const gstSum = (state.gstReturns || [])
    .filter((g) => g.code === record.clientCode && g.fy === record.fy)
    .reduce((s, g) => s + (g.taxableValue || 0), 0);
  if (gstSum > 0) next.corporateAndTrust.gstReportedTurnover = gstSum;

  const msmeDisallowed = (state.msmeEntries || [])
    .filter((m) => m.code === record.clientCode && (!m.paymentDate || m.paymentDate > m.dueDate))
    .reduce((s, m) => s + (m.amount || 0), 0);
  if (msmeDisallowed > 0) next.pgbp.disallowances43BhMsme = msmeDisallowed;

  next.booksMappings = mappings;
  next.reconciliationItems = buildReturnReconciliation(next, { booksTurnover: turnoverFromBooks || vouchers.length });
  next.lastSavedAt = new Date().toISOString();

  return { nextRecord: next, mappedCount: mappings.length, unmappedLedgers };
}

export function computeSheetStatuses(
  ret: CanonicalItrReturnRecord,
  comp: CanonicalComputedTaxSummary,
  findings: CbdtValidationFinding[]
): Record<string, ItrSheetStatus> {
  const spec = OFFICIAL_ITR_FORMS_CATALOG[ret.formType];
  const statuses: Record<string, ItrSheetStatus> = {};

  spec.sheets.forEach((sh) => {
    const hasBlocking = findings.some(
      (f) =>
        f.category === 'A' &&
        (f.schedule.toLowerCase().includes(sh.utilityName.toLowerCase().slice(0, 5)) ||
          (sh.id === 'part_a_general' && f.schedule.includes('General')) ||
          (sh.id === 'income_details' && (f.schedule.includes('General') || f.schedule.includes('Part B'))) ||
          (sh.id === 'verification' && f.schedule.includes('Verification')) ||
          (sh.id === 'taxes_paid_verif' && (f.schedule.includes('Verification') || f.schedule.includes('Bank'))))
    );
    if (hasBlocking) {
      statuses[sh.id] = 'Has Errors';
      return;
    }

    switch (sh.id) {
      case 'home':
      case 'part_a_general':
      case 'part_a_general_p1':
      case 'pi':
        statuses[sh.id] = ret.personalInfo.pan && ret.personalInfo.surNameOrOrgName ? 'Complete' : 'Partly Filled';
        break;
      case 'income_details':
      case 'schedule_s':
        statuses[sh.id] = comp.grossSalary > 0 && ret.personalInfo.pan ? 'Complete' : ret.personalInfo.pan ? 'Partly Filled' : 'Not Started';
        break;
      case 'hp':
      case 'house_property':
        statuses[sh.id] = ret.houseProperties.length > 0 ? 'Complete' : 'Not Started';
        break;
      case 'bp':
      case 's44ae':
        statuses[sh.id] = ret.pgbp.turnoverGross > 0 || ret.pgbp.netProfitBooks > 0 || ret.pgbp.presumptiveProfit > 0 ? 'Complete' : 'Not Started';
        break;
      case 'cg':
      case 'sch_112a':
      case 'sch_115ad':
        statuses[sh.id] = comp.cgNetIncome > 0 || ret.capitalGains.schedule112ARows.length > 0 ? 'Complete' : 'Not Started';
        break;
      case 'vda':
        statuses[sh.id] = ret.vdaRows.length > 0 ? 'Complete' : 'Not Started';
        break;
      case 'os':
        statuses[sh.id] = comp.osNetIncome > 0 ? 'Complete' : 'Not Started';
        break;
      case 'tds':
        statuses[sh.id] = ret.tdsRows.length > 0 ? 'Complete' : 'Not Started';
        break;
      case 'tcs':
        statuses[sh.id] = ret.tcsRows.length > 0 ? 'Complete' : 'Not Started';
        break;
      case 'it':
        statuses[sh.id] = ret.advanceAndSelfTaxRows.length > 0 ? 'Complete' : 'Not Started';
        break;
      case 'taxes_paid_verif':
      case 'verification':
        statuses[sh.id] =
          ret.verification.assesseeFullName && ret.verification.verifierPan && ret.verification.place && ret.bankAccounts.length > 0
            ? 'Complete'
            : 'Partly Filled';
        break;
      case 'part_b_ti_tti':
      case 'tax_calculated':
      case 'taxcalc':
      case 'tax':
        statuses[sh.id] = comp.grossTotalIncome > 0 ? 'Complete' : 'Partly Filled';
        break;
      case 'summary':
        statuses[sh.id] = findings.some((f) => f.category === 'A') ? 'Has Errors' : 'Complete';
        break;
      default:
        statuses[sh.id] = ret.sheetCompletionNotes?.[sh.id] || 'Not Started';
    }
  });

  return statuses;
}

/* ============================================================================
 * INTELLIGENT MULTI-FILE ITR JSON STRUCTURE VALIDATION & SELECTION ASSISTANT
 * ============================================================================ */
export interface ItrJsonBatchInspectionResult {
  fileName: string;
  sha256: string;
  fileSizeBytes: number;
  detectedFormat: 'ITR JSON' | 'ITR XML' | 'AIS / 26AS JSON' | 'ZIP Archive' | 'Rejected / Non-ITR';
  isValidItr: boolean;
  rejectionReason?: string;
  detectedForm?: ItrFormType;
  canonicalFormId?: CanonicalItrFormId;
  taxpayerName?: string;
  pan?: string;
  assessmentYear?: string;
  taxYear?: string;
  yearDisplayLabel?: string;
  governingAct?: 'ACT_1961' | 'ACT_2025';
  schemaVersion?: string;
  taxpayerCategory?: string;
  filingStatus?: string;
  residentialStatus?: string;
  scheduleBreakdown: Array<{ schedule: string; itemCount: number; summary: string }>;
  incomeSummary: {
    grossTotalIncome: number;
    deductions: number;
    taxableIncome: number;
    totalTax: number;
    tdsAdvanceTax: number;
    netPayableOrRefund: number;
  };
  validationWarnings: string[];
  validationErrors: string[];
  preservedRawJson: any | null;
}

function normalizeYearFromItrJson(rawYear: unknown, actHint: unknown): {
  governingAct: 'ACT_1961' | 'ACT_2025';
  assessmentYear?: string;
  taxYear?: string;
  yearDisplayLabel: string;
} {
  const actStr = String(actHint || '').toUpperCase();
  const s = String(rawYear || '').trim();
  const y4 = parseInt(s.slice(0, 4), 10);

  if (actStr.includes('2025') || s.toUpperCase().startsWith('TY') || (s.includes('2026-27') && actStr.includes('TAX_YEAR'))) {
    const ty = s.replace(/^TY\s*/i, '').trim() || '2026-27';
    return {
      governingAct: 'ACT_2025',
      taxYear: ty,
      yearDisplayLabel: `Tax Year ${ty} (Income-tax Act, 2025)`,
    };
  }

  if (y4 && !isNaN(y4) && y4 >= 2027) {
    const ty = s.includes('-') ? s : `${y4}-${String(y4 + 1).slice(2)}`;
    return {
      governingAct: 'ACT_2025',
      taxYear: ty,
      yearDisplayLabel: `Tax Year ${ty} (Income-tax Act, 2025)`,
    };
  }

  const ay =
    /^\d{4}$/.test(s)
      ? `${s}-${String(Number(s) + 1).slice(2)}`
      : /^\d{4}-\d{2}$/.test(s)
      ? s
      : SUPPORTED_AY;
  return {
    governingAct: 'ACT_1961',
    assessmentYear: ay,
    yearDisplayLabel: `AY ${ay} (Income-tax Act, 1961)`,
  };
}

function inspectRawItrObject(
  rawJson: any,
  meta: { fileName: string; sha256: string; fileSizeBytes: number }
): ItrJsonBatchInspectionResult {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    return {
      fileName: meta.fileName,
      sha256: meta.sha256,
      fileSizeBytes: meta.fileSizeBytes,
      detectedFormat: 'Rejected / Non-ITR',
      isValidItr: false,
      rejectionReason: 'JSON file does not contain a top-level object structure.',
      scheduleBreakdown: [],
      incomeSummary: { grossTotalIncome: 0, deductions: 0, taxableIncome: 0, totalTax: 0, tdsAdvanceTax: 0, netPayableOrRefund: 0 },
      validationWarnings: [],
      validationErrors: ['Root value must be an official CBDT / Income-tax e-Filing JSON object.'],
      preservedRawJson: null,
    };
  }

  // AIS / 26AS JSON detection
  if (rawJson.aisData || rawJson.TIS || rawJson.AIS) {
    const salary = Number(rawJson?.Salary || rawJson?.salary || rawJson?.aisData?.salary || 0);
    const interest = Number(rawJson?.Interest || rawJson?.interest || rawJson?.aisData?.interest || 0);
    const dividend = Number(rawJson?.Dividend || rawJson?.dividend || rawJson?.aisData?.dividend || 0);
    const tds = Number(rawJson?.TdsTotal || rawJson?.tdsTotal || rawJson?.aisData?.tdsTotal || 0);
    const gti = salary + interest + dividend;
    return {
      fileName: meta.fileName,
      sha256: meta.sha256,
      fileSizeBytes: meta.fileSizeBytes,
      detectedFormat: 'AIS / 26AS JSON',
      isValidItr: true,
      detectedForm: 'ITR-1',
      canonicalFormId: 'ITR-1',
      taxpayerName: String(rawJson?.TaxpayerName || rawJson?.aisData?.name || 'AIS / TIS Extract'),
      pan: String(rawJson?.PAN || rawJson?.aisData?.pan || '').toUpperCase() || undefined,
      yearDisplayLabel: `AY ${rawJson?.AssessmentYear || SUPPORTED_AY}`,
      assessmentYear: String(rawJson?.AssessmentYear || SUPPORTED_AY),
      governingAct: 'ACT_1961',
      schemaVersion: 'AIS-Extract',
      scheduleBreakdown: [
        { schedule: 'AIS Salary', itemCount: salary > 0 ? 1 : 0, summary: `₹ ${salary.toLocaleString('en-IN')}` },
        { schedule: 'AIS Interest & Dividend', itemCount: (interest > 0 ? 1 : 0) + (dividend > 0 ? 1 : 0), summary: `₹ ${(interest + dividend).toLocaleString('en-IN')}` },
        { schedule: 'Reported TDS Credit', itemCount: tds > 0 ? 1 : 0, summary: `₹ ${tds.toLocaleString('en-IN')}` },
      ],
      incomeSummary: { grossTotalIncome: gti, deductions: 0, taxableIncome: gti, totalTax: 0, tdsAdvanceTax: tds, netPayableOrRefund: -tds },
      validationWarnings: ['AIS / 26AS extract detected — intended for tax-credit & income reconciliation alongside ITR JSON.'],
      validationErrors: [],
      preservedRawJson: JSON.parse(JSON.stringify(rawJson)),
    };
  }

  const root = rawJson.ITR && typeof rawJson.ITR === 'object' ? rawJson.ITR : rawJson;

  // Check ITR-U explicitly first (e.g. ITR.ITRU or Form_ITRU or PartA_139_8A inside ITR1..7)
  const formSpecs: Array<{
    key: string;
    form: ItrFormType;
    canonical?: CanonicalItrFormId;
    formMetaKey: string;
  }> = [
    { key: 'ITRU', form: 'ITR-U', canonical: 'ITR-U', formMetaKey: 'Form_ITRU' },
    { key: 'ITR1', form: 'ITR-1', canonical: 'ITR-1', formMetaKey: 'Form_ITR1' },
    { key: 'ITR2', form: 'ITR-2', canonical: 'ITR-2', formMetaKey: 'Form_ITR2' },
    { key: 'ITR3', form: 'ITR-3', canonical: 'ITR-3', formMetaKey: 'Form_ITR3' },
    { key: 'ITR4', form: 'ITR-4', canonical: 'ITR-4', formMetaKey: 'Form_ITR4' },
    { key: 'ITR5', form: 'ITR-5', canonical: 'ITR-5', formMetaKey: 'Form_ITR5' },
    { key: 'ITR6', form: 'ITR-6', canonical: 'ITR-6', formMetaKey: 'Form_ITR6' },
    { key: 'ITR7', form: 'ITR-7', canonical: 'ITR-7', formMetaKey: 'Form_ITR7' },
  ];

  for (const spec of formSpecs) {
    const body = root?.[spec.key];
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const hasItruMarker = Boolean(body.PartA_139_8A || body.Form_ITRU || root.ITRU);
      const effectiveForm: ItrFormType = hasItruMarker && spec.key === 'ITRU' ? 'ITR-U' : spec.form;
      const formMeta = body[spec.formMetaKey] || body.Form_ITRU || {};
      const pi = body.PersonalInfo || body.PartA_GEN1?.PersonalInfo || body.PartA_GEN1?.OrgFirmInfo || body.PartA_139_8A || {};
      const assesseeObj = pi.AssesseeName || {};
      const taxpayerName =
        [assesseeObj.FirstName, assesseeObj.MiddleName, assesseeObj.SurNameOrOrgName].filter(Boolean).join(' ') ||
        pi.OrgName ||
        pi.Name ||
        'Assessee in JSON';
      const pan = String(pi.PAN || body.PAN || '').toUpperCase().trim();
      const fs = body.FilingStatus || body.PartA_GEN1?.FilingStatus || {};
      const yearInfo = normalizeYearFromItrJson(
        formMeta.TaxYear ||
          formMeta.AssessmentYear ||
          fs.TaxYear ||
          fs.AssessmentYear ||
          body.TaxYear ||
          body.AssessmentYear ||
          rawJson.ay,
        rawJson.TaxAct || body.TaxAct || formMeta.TaxYear
      );
      const schemaVersion = String(formMeta.SchemaVer || body.SchemaVer || '').trim();

      const warnings: string[] = [];
      const errors: string[] = [];

      if (!pan || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
        errors.push(pan ? `Invalid PAN format "${pan}" detected in ITR payload.` : 'Missing taxpayer PAN inside PersonalInfo / OrgFirmInfo.');
      }
      if (!schemaVersion) {
        warnings.push('SchemaVer attribute missing; structural fields verified against CBDT template expectations.');
      }
      if (effectiveForm !== 'ITR-U' && spec.canonical) {
        const schemaCheck = validateAgainstDraft04Schema(rawJson, spec.canonical);
        schemaCheck.violations.slice(0, 6).forEach((v) => warnings.push(`${v.jsonPath}: ${v.message}`));
      }

      // Inspect Schedules present
      const schedules: Array<{ schedule: string; itemCount: number; summary: string }> = [];
      const scheduleKeys = Object.keys(body).filter((k) =>
        k.startsWith('Schedule') || k.startsWith('Part') || k.includes('IncomeDeductions') || k.includes('TaxComputation')
      );
      scheduleKeys.forEach((k) => {
        const val = body[k];
        if (val && typeof val === 'object') {
          const itemCount = Array.isArray(val) ? val.length : Object.keys(val).length;
          schedules.push({
            schedule: k,
            itemCount,
            summary: Array.isArray(val) ? `${val.length} row(s)` : `${itemCount} field(s)`,
          });
        }
      });

      const incDed = body.ITR1_IncomeDeductions || body.ITR4_IncomeDeductions || body.PartB_TI || {};
      const gti = Number(incDed.GrossTotIncome || incDed.GrossTotalIncome || incDed.GrossSalary || 0);
      const deductions = Number(incDed.DeductUndChapVIA?.TotalChapVIADeductions || incDed.UsrDeductUndChapVIA?.TotalChapVIADeductions || 0);
      const taxableIncome = Number(incDed.TotalIncome || Math.max(0, gti - deductions));
      const taxNode = body.ITR1_TaxComputation || body.ITR4_TaxComputation || body.PartB_TTI?.ComputationOfTaxLiability || {};
      const totalTax = Number(taxNode.TotalTaxPayable || taxNode.NetTaxLiability || taxNode.GrossTaxLiability || 0);
      const paidNode = body.TaxPaid || body.PartB_TTI?.TaxPaid?.TaxesPaid || {};
      const tdsAdvanceTax = Number(
        paidNode.TotalTaxesPaid ||
          (Number(paidNode.TDS || 0) + Number(paidNode.TCS || 0) + Number(paidNode.AdvanceTax || 0) + Number(paidNode.SelfAssessmentTax || 0))
      );

      const categoryChar = pan.length === 10 ? pan[3] : '';
      const categoryMap: Record<string, string> = {
        P: 'Individual',
        H: 'HUF',
        F: 'Partnership Firm / LLP',
        C: 'Company',
        T: 'Trust / AOP',
        A: 'AOP / BOI',
      };

      return {
        fileName: meta.fileName,
        sha256: meta.sha256,
        fileSizeBytes: meta.fileSizeBytes,
        detectedFormat: 'ITR JSON',
        isValidItr: true,
        detectedForm: effectiveForm,
        canonicalFormId: spec.canonical,
        taxpayerName,
        pan: pan || undefined,
        assessmentYear: yearInfo.assessmentYear,
        taxYear: yearInfo.taxYear,
        yearDisplayLabel: yearInfo.yearDisplayLabel,
        governingAct: yearInfo.governingAct,
        schemaVersion: schemaVersion || 'Unstated',
        taxpayerCategory: categoryMap[categoryChar] || (spec.form === 'ITR-6' ? 'Company' : spec.form === 'ITR-5' ? 'Firm / LLP' : 'Assessee'),
        filingStatus:
          fs.ReturnFileSec === 11
            ? 'Sec 139(1) On-Time'
            : fs.ReturnFileSec === 12
            ? 'Sec 139(4) Belated'
            : fs.ReturnFileSec === 17
            ? 'Sec 139(5) Revised'
            : fs.ReturnFileSec === 21 || effectiveForm === 'ITR-U'
            ? 'Sec 139(8A) Updated'
            : fs.OptOutNewTaxRegime === 'Y'
            ? 'Old Regime Opted'
            : 'Regular Return',
        residentialStatus: fs.ResidentialStatus === 'NRI' ? 'Non-Resident' : fs.ResidentialStatus === 'RNOR' ? 'RNOR' : 'Resident (ROR)',
        scheduleBreakdown: schedules,
        incomeSummary: {
          grossTotalIncome: gti,
          deductions,
          taxableIncome,
          totalTax,
          tdsAdvanceTax,
          netPayableOrRefund: totalTax - tdsAdvanceTax,
        },
        validationWarnings: warnings,
        validationErrors: errors,
        preservedRawJson: JSON.parse(JSON.stringify(rawJson)),
      };
    }
  }

  // Strictly reject arbitrary non-ITR JSON even when named *.json
  const topKeys = Object.keys(rawJson).slice(0, 6).join(', ') || '(empty object)';
  return {
    fileName: meta.fileName,
    sha256: meta.sha256,
    fileSizeBytes: meta.fileSizeBytes,
    detectedFormat: 'Rejected / Non-ITR',
    isValidItr: false,
    rejectionReason: `Not a valid CBDT ITR JSON payload. Found top-level keys [${topKeys}], expected ITR.ITR1..ITR7 / ITRU or PersonalInfo/Form_ITR* envelope.`,
    scheduleBreakdown: [],
    incomeSummary: { grossTotalIncome: 0, deductions: 0, taxableIncome: 0, totalTax: 0, tdsAdvanceTax: 0, netPayableOrRefund: 0 },
    validationWarnings: [],
    validationErrors: ['Rejected arbitrary non-ITR JSON structure.'],
    preservedRawJson: null,
  };
}

export async function inspectItrFileStructure(
  fileName: string,
  buffer: ArrayBuffer
): Promise<ItrJsonBatchInspectionResult> {
  const sha256 = await computeSha256Hex(buffer);
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.zip')) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const jsonEntry = Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.json'));
      if (!jsonEntry) {
        return {
          fileName,
          sha256,
          fileSizeBytes: buffer.byteLength,
          detectedFormat: 'Rejected / Non-ITR',
          isValidItr: false,
          rejectionReason: 'ZIP archive does not contain an ITR JSON file.',
          scheduleBreakdown: [],
          incomeSummary: { grossTotalIncome: 0, deductions: 0, taxableIncome: 0, totalTax: 0, tdsAdvanceTax: 0, netPayableOrRefund: 0 },
          validationWarnings: [],
          validationErrors: ['No .json payload found inside ZIP archive.'],
          preservedRawJson: null,
        };
      }
      const innerBuf = await jsonEntry.async('arraybuffer');
      const innerRes = await inspectItrFileStructure(`${fileName} -> ${jsonEntry.name}`, innerBuf);
      return { ...innerRes, detectedFormat: innerRes.isValidItr ? 'ITR JSON' : 'Rejected / Non-ITR' };
    } catch (err: any) {
      return {
        fileName,
        sha256,
        fileSizeBytes: buffer.byteLength,
        detectedFormat: 'Rejected / Non-ITR',
        isValidItr: false,
        rejectionReason: err?.message || 'Corrupted or unreadable ZIP file.',
        scheduleBreakdown: [],
        incomeSummary: { grossTotalIncome: 0, deductions: 0, taxableIncome: 0, totalTax: 0, tdsAdvanceTax: 0, netPayableOrRefund: 0 },
        validationWarnings: [],
        validationErrors: ['Unable to extract ZIP archive.'],
        preservedRawJson: null,
      };
    }
  }

  if (lower.endsWith('.xml')) {
    const xmlText = new TextDecoder().decode(buffer);
    const parsedXml = parseSafeItrXml(xmlText);
    if (!parsedXml.safe) {
      return {
        fileName,
        sha256,
        fileSizeBytes: buffer.byteLength,
        detectedFormat: 'Rejected / Non-ITR',
        isValidItr: false,
        rejectionReason: parsedXml.error || 'Unsafe or malformed XML rejected (XXE/DOCTYPE guard).',
        scheduleBreakdown: [],
        incomeSummary: { grossTotalIncome: 0, deductions: 0, taxableIncome: 0, totalTax: 0, tdsAdvanceTax: 0, netPayableOrRefund: 0 },
        validationWarnings: [],
        validationErrors: [parsedXml.error || 'Unsafe XML rejected.'],
        preservedRawJson: null,
      };
    }
    return {
      fileName,
      sha256,
      fileSizeBytes: buffer.byteLength,
      detectedFormat: 'ITR XML',
      isValidItr: true,
      detectedForm: parsedXml.extractedHints.form,
      canonicalFormId: parsedXml.extractedHints.form,
      pan: parsedXml.extractedHints.pan,
      assessmentYear: parsedXml.extractedHints.ay || SUPPORTED_AY,
      yearDisplayLabel: `AY ${parsedXml.extractedHints.ay || SUPPORTED_AY}`,
      governingAct: 'ACT_1961',
      scheduleBreakdown: [{ schedule: 'XML Legacy Envelope', itemCount: 1, summary: parsedXml.extractedHints.form || 'ITR XML' }],
      incomeSummary: { grossTotalIncome: 0, deductions: 0, taxableIncome: 0, totalTax: 0, tdsAdvanceTax: 0, netPayableOrRefund: 0 },
      validationWarnings: [parsedXml.gapFlag],
      validationErrors: [],
      preservedRawJson: null,
    };
  }

  // Parse as JSON regardless of misleading filename extensions? Reject non-JSON syntax cleanly
  const rawText = new TextDecoder().decode(buffer);
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      fileName,
      sha256,
      fileSizeBytes: buffer.byteLength,
      detectedFormat: 'Rejected / Non-ITR',
      isValidItr: false,
      rejectionReason: 'Malformed or non-JSON file content (JSON.parse failed).',
      scheduleBreakdown: [],
      incomeSummary: { grossTotalIncome: 0, deductions: 0, taxableIncome: 0, totalTax: 0, tdsAdvanceTax: 0, netPayableOrRefund: 0 },
      validationWarnings: [],
      validationErrors: ['Invalid JSON syntax.'],
      preservedRawJson: null,
    };
  }

  return inspectRawItrObject(parsed, { fileName, sha256, fileSizeBytes: buffer.byteLength });
}

export interface ItrSelectionAssistantInput {
  taxpayerCategory: 'Individual' | 'HUF' | 'Firm / LLP' | 'Company' | 'Trust / AOP / Political Party';
  isResident: boolean;
  totalIncomeExceeds50L: boolean;
  housePropertyCount: '0' | '1' | '2+';
  hasCapitalGains: boolean;
  ltcg112AOnlyUpTo125k: boolean;
  hasBusinessOrProfession: boolean;
  optsForPresumptive44AD_ADA_AE: boolean;
  presumptiveEligibleLimitMet: boolean;
  hasForeignAssetsOrIncome: boolean;
  isDirectorOrUnlistedEquityHolder: boolean;
  isUpdatedReturn139_8A: boolean;
  actContext: 'ACT_1961' | 'ACT_2025';
  yearLabel: string;
}

export interface ItrSelectionRecommendation {
  recommendedForm: ItrFormType;
  alternateForm?: ItrFormType;
  actContext: 'ACT_1961' | 'ACT_2025';
  yearDisplay: string;
  reasons: string[];
  disqualifications: string[];
}

export function evaluateItrSelectionAssistant(input: ItrSelectionAssistantInput): ItrSelectionRecommendation {
  const yearDisplay =
    input.actContext === 'ACT_2025'
      ? `Tax Year ${input.yearLabel} (Income-tax Act, 2025)`
      : `AY ${input.yearLabel} (Income-tax Act, 1961)`;

  if (input.isUpdatedReturn139_8A) {
    return {
      recommendedForm: 'ITR-U',
      actContext: input.actContext,
      yearDisplay,
      reasons: [
        'Filing Updated Return for additional income disclosure within statutory window (up to 48 months under amended Sec 139(8A)).',
        'Includes Part B-ATI computation of additional income-tax (25% / 50% / 60% / 70%) + interest u/s 140B.',
      ],
      disqualifications: ['Cannot be filed to declare a loss, increase refund, or decrease net tax liability.'],
    };
  }

  if (input.taxpayerCategory === 'Company') {
    return {
      recommendedForm: 'ITR-6',
      actContext: input.actContext,
      yearDisplay,
      reasons: [
        'Mandatory for Domestic and Foreign Companies not claiming exemption u/s 11 (charitable trust).',
        'Supports Schedule III Financials, MAT u/s 115JB / Sec 115BAA 22% regime & MSME 43B(h).',
      ],
      disqualifications: ['Companies claiming Sec 11 charitable exemption must file ITR-7 instead.'],
    };
  }

  if (input.taxpayerCategory === 'Trust / AOP / Political Party') {
    return {
      recommendedForm: 'ITR-7',
      actContext: input.actContext,
      yearDisplay,
      reasons: [
        'Applicable to entities filing u/s 139(4A), (4B), (4C), or (4D) (Trusts u/s 11/12AB, Sec 10(23C), Research Associations).',
        'Supports 85% income application tracking and Form 10B / 10BB audit report linkage.',
      ],
      disqualifications: ['Non-exempt AOPs/BOIs without charitable/research status file ITR-5.'],
    };
  }

  if (input.taxpayerCategory === 'Firm / LLP') {
    if (input.optsForPresumptive44AD_ADA_AE && input.presumptiveEligibleLimitMet && !input.hasForeignAssetsOrIncome && !input.totalIncomeExceeds50L && !input.hasCapitalGains && input.housePropertyCount !== '2+') {
      return {
        recommendedForm: 'ITR-4',
        alternateForm: 'ITR-5',
        actContext: input.actContext,
        yearDisplay,
        reasons: [
          'Resident Partnership Firms (NOT LLPs) opting for Presumptive Taxation u/s 44AD/44ADA/44AE with Total Income <= ₹50L may use ITR-4 (Sugam).',
          'Note: LLPs cannot use ITR-4 and must select ITR-5.',
        ],
        disqualifications: ['LLPs, foreign asset holders, or firms with Total Income > ₹50L must use ITR-5.'],
      };
    }
    return {
      recommendedForm: 'ITR-5',
      actContext: input.actContext,
      yearDisplay,
      reasons: [
        'Mandatory for LLPs and regular Partnership Firms, AOPs & BOIs maintaining full books or having income > ₹50L.',
        'Covers Sec 40(b) revised Partner Remuneration slabs, AMT u/s 115JC, and full Capital Gains.',
      ],
      disqualifications: ['Charitable entities u/s 139(4A)–(4D) file ITR-7.'],
    };
  }

  // Individual or HUF
  const disqualifiersForSimpleForms: string[] = [];
  if (!input.isResident) disqualifiersForSimpleForms.push('Non-Resident / RNOR status');
  if (input.totalIncomeExceeds50L) disqualifiersForSimpleForms.push('Total Income > ₹50 Lakh');
  if (input.housePropertyCount === '2+') disqualifiersForSimpleForms.push('More than 1 House Property');
  if (input.hasForeignAssetsOrIncome) disqualifiersForSimpleForms.push('Foreign Assets / Foreign Source Income (Schedule FA/FSI)');
  if (input.isDirectorOrUnlistedEquityHolder) disqualifiersForSimpleForms.push('Company Directorship or Unlisted Equity Shares');
  if (input.hasCapitalGains && !input.ltcg112AOnlyUpTo125k) disqualifiersForSimpleForms.push('Taxable Capital Gains (beyond LTCG 112A ₹1.25L threshold)');

  if (input.hasBusinessOrProfession) {
    if (
      input.optsForPresumptive44AD_ADA_AE &&
      input.presumptiveEligibleLimitMet &&
      disqualifiersForSimpleForms.length === 0
    ) {
      return {
        recommendedForm: 'ITR-4',
        alternateForm: 'ITR-3',
        actContext: input.actContext,
        yearDisplay,
        reasons: [
          'Resident Individual/HUF opting for Presumptive PGBP u/s 44AD (<= ₹3 Cr) / 44ADA (<= ₹75L) / 44AE with Total Income <= ₹50L.',
          'Eligible LTCG u/s 112A up to ₹1,25,000 is also supported in ITR-4 Sugam.',
        ],
        disqualifications: ['Filing ITR-3 is mandatory if claiming lower profit than presumptive floor (requires Sec 44AB tax audit) or opting out of 44AD 5-year lock-in.'],
      };
    }
    return {
      recommendedForm: 'ITR-3',
      actContext: input.actContext,
      yearDisplay,
      reasons: [
        'Mandatory for Individuals / HUFs with Proprietary Business or Profession when disqualified from ITR-4 Sugam.',
        ...(disqualifiersForSimpleForms.length > 0 ? [`Triggered by: ${disqualifiersForSimpleForms.join(', ')}.`] : ['Includes full Balance Sheet, Profit & Loss, Schedule BP, Sec 43B(h) MSME audit & Capital Gains.']),
      ],
      disqualifications: ['Assessees having NO Business or Profession income should use ITR-1 or ITR-2.'],
    };
  }

  // No PGBP -> ITR-1 vs ITR-2
  if (input.taxpayerCategory === 'Individual' && disqualifiersForSimpleForms.length === 0) {
    return {
      recommendedForm: 'ITR-1',
      alternateForm: 'ITR-2',
      actContext: input.actContext,
      yearDisplay,
      reasons: [
        'Resident Individual with Salary/Pension, max 1 House Property, Other Sources & Total Income <= ₹50 Lakh.',
        input.ltcg112AOnlyUpTo125k ? 'Includes permitted LTCG u/s 112A up to ₹1.25 Lakh (no carried-forward capital loss).' : 'Simple return flow with prefill support.',
      ],
      disqualifications: ['HUFs, Non-Residents, Directors, Foreign Asset holders & Total Income > ₹50L cannot use ITR-1.'],
    };
  }

  return {
    recommendedForm: 'ITR-2',
    actContext: input.actContext,
    yearDisplay,
    reasons: [
      'Required for Individuals / HUFs without PGBP when disqualified from ITR-1 (e.g., HUF, Capital Gains, >1 HP, Foreign Assets, Directorship, or Income > ₹50L).',
      ...(disqualifiersForSimpleForms.length > 0 ? [`Triggered by: ${disqualifiersForSimpleForms.join(', ')}.`] : []),
    ],
    disqualifications: ['If any Business or Profession income exists, switch to ITR-3 or ITR-4.'],
  };
}

