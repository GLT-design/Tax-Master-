import { CanonicalItrFormId, GapRegisterItem } from '../types';

export const DEFAULT_ITR_GAP_REGISTER: GapRegisterItem[] = [
  {
    id: 'GAP-PREFILL-JSON-SAMPLES',
    area: 'Prefill Sample',
    formScope: 'ITR-1 to ITR-7',
    title: 'Anonymised portal prefilled JSON samples (ITR-1 to ITR-7)',
    status: 'ASSUMED',
    whyItMatters:
      'Defines exact e-Filing portal prefill envelope & keys outside the blank schema. Until real portal samples are supplied, prefill mapping is flagged Assumed rather than Verified.',
    currentSafeBehavior:
      'Pipeline maps known standard CBDT nodes and automatically logs EVERY unrecognized JSON key into the return Unrecognized Key Log while preserving 100% of original keys for lossless round-trip export.',
    requestedArtifact: 'Anonymised prefilled JSON downloaded from incometax.gov.in for each form you file (ITR-1..ITR-7).',
  },
  {
    id: 'GAP-XML-LAYOUT',
    area: 'XML Layout',
    formScope: 'ITR-1 to ITR-7',
    title: 'Prefilled / filing XML sample layouts & XSD definitions',
    status: 'NO_XML_SAMPLE',
    whyItMatters:
      'Prompt archive contains zero XML layout definitions. No XML-to-model mapping may be guessed without an official sample.',
    currentSafeBehavior:
      'Safe XML parser strips DOCTYPE/ENTITY declarations (anti-XXE), extracts verifiable PAN/Form/AY headers if XML-to-model mapping is uploaded, and logs a documented gap instead of inventing XML elements.',
    requestedArtifact: 'Any prefilled XML you use, stating the form number and assessment year.',
  },
  {
    id: 'GAP-JSON-SCHEMAS-1TO6',
    area: 'JSON Schema',
    formScope: 'ITR-1 to ITR-6 (AY 2026-27)',
    title: 'Official CBDT Draft-04 JSON Schema files on disk',
    status: 'MISSING_ATTACHMENT',
    whyItMatters:
      'Exact Draft-04 property constraints (e.g., ITR-6 66 top-level sections & 295 $defs) enforce schema-valid export.',
    currentSafeBehavior:
      'Built-in structural Draft-04 validator checks against attached user-uploaded CBDT schema JSONs when provided via the Schema Pack Uploader, or runs against structural baseline schemas until files are attached.',
    requestedArtifact: 'Official CBDT AY 2026-27 JSON Schema .json files for ITR-1 (V1.1) through ITR-6 (V1.0).',
  },
  {
    id: 'GAP-SCHEMA-ITR7-V01',
    area: 'JSON Schema',
    formScope: 'ITR-7 (AY 2026-27)',
    title: 'ITR-7 JSON schema is V0.1 (Provisional) vs Utility V1.3',
    status: 'PROVISIONAL',
    whyItMatters:
      'Official JSON schema attached by CBDT is V0.1 provisional while offline utility is V1.3; final schema release may add or adjust Trust/NPO nodes.',
    currentSafeBehavior:
      'All ITR-7 utility screens work for data entry and computation, while ITR-7 JSON exports carry explicit "PROVISIONAL (Schema V0.1)" watermarking until released V1.x schema is supplied.',
    requestedArtifact: 'Released V1.x ITR-7 JSON schema for AY 2026-27 from CBDT e-Filing downloads.',
  },
  {
    id: 'GAP-AIS-26AS-SAMPLES',
    area: 'Prefill Sample',
    formScope: 'AIS / TIS / Form 26AS',
    title: 'Anonymised AIS (JSON/PDF) and Form 26AS sample exports',
    status: 'ASSUMED',
    whyItMatters:
      'Used to verify exact field/section codes for side-by-side Prefill vs AIS vs 26AS vs Books reconciliation.',
    currentSafeBehavior:
      'Ingests JSON/CSV/XML/Text AIS & Form 26AS figures using current parser heuristics and surfaces every discrepancy with mandatory reviewer resolution reason.',
    requestedArtifact: 'Anonymised AIS JSON/PDF and Form 26AS TRACES export.',
  },
  {
    id: 'GAP-PREV-FILED-JSON',
    area: 'Prefill Sample',
    formScope: 'Previously Filed Returns',
    title: 'Previously filed return JSON for year-on-year & round-trip checks',
    status: 'MISSING_ATTACHMENT',
    whyItMatters:
      'Enables portal-verified round-trip testing and automated brought-forward loss/CFL cross-checks.',
    currentSafeBehavior:
      'Round-trip tests validate structural lossless preservation on uploaded JSON roots; awaiting anonymised portal-filed JSON.',
    requestedArtifact: 'Anonymised previously filed ITR JSON for the same clients and years.',
  },
  {
    id: 'GAP-CSV-TEMPLATES',
    area: 'CSV Template',
    formScope: '112A, 115AD, AL-1, AL-2, SH-1, SH-2, IT, TCS, TDS1-3',
    title: 'Official utility schedule CSV template workbooks',
    status: 'ASSUMED',
    whyItMatters:
      'Section 6 requires rejecting mismatched headers and accepting only the exact utility CSV column layout.',
    currentSafeBehavior:
      'Strict header validator enforces documented utility CSV column sets for all 11 schedules; if a supplied CSV uses updated portal header names, upload sample template to update exact alias map.',
    requestedArtifact: 'Official AY 2026-27 utility schedule CSV template exports.',
  },
  {
    id: 'GAP-PRIOR-AY-UTILITIES',
    area: 'Prior AY Utility',
    formScope: 'AY 2025-26 & Earlier',
    title: 'Earlier-year utilities and JSON schemas for Revised / Belated / ITR-U',
    status: 'MISSING_ATTACHMENT',
    whyItMatters:
      'Revised, Belated (u/s 139(4)/(5)), and Updated Returns (ITR-U u/s 139(8A) up to 48 months) require prior AY schemas.',
    currentSafeBehavior:
      'AY 2026-27 forms support Part A Gen 139(8A) fields; prior AY schema validation flags prior-year schema absence cleanly.',
    requestedArtifact: 'Earlier-year CBDT schemas/utilities if filing revised, belated, or ITR-U returns for prior AYs.',
  },
  {
    id: 'GAP-CBDT-PORTAL-ONLY-RULES',
    area: 'Portal-Only Rule',
    formScope: 'ITR-1 to ITR-7 Validation PDFs',
    title: 'CBDT validation rules requiring live e-Filing portal database checks',
    status: 'PORTAL_ONLY_GAP',
    whyItMatters:
      'Rules verifying e-Pay Tax Challan CIN real-time OLTAS match, Form 10-IEA portal acknowledgement verification, and PAN-Aadhaar live link status reside solely on CPC/e-Filing servers.',
    currentSafeBehavior:
      'Local engine executes all offline Category A, B & D statutory/format checks and lists portal-only rules visibly in the Rules Coverage & Gap drawer without pretending to validate portal-held state.',
    requestedArtifact: 'Not applicable (portal-held state verified by taxpayer on incometax.gov.in at manual upload).',
  },
];

export function mergeGapRegister(existing?: GapRegisterItem[]): GapRegisterItem[] {
  const byId = new Map<string, GapRegisterItem>();
  DEFAULT_ITR_GAP_REGISTER.forEach((g) => byId.set(g.id, { ...g }));
  (existing || []).forEach((g) => {
    byId.set(g.id, { ...(byId.get(g.id) || g), ...g });
  });
  return Array.from(byId.values());
}

export function markGapVerifiedBySchemaUpload(
  existing: GapRegisterItem[] | undefined,
  formType: CanonicalItrFormId,
  fileName: string,
  schemaVersion: string
): GapRegisterItem[] {
  const merged = mergeGapRegister(existing);
  const now = new Date().toISOString();
  return merged.map((g) => {
    if (formType !== 'ITR-7' && g.id === 'GAP-JSON-SCHEMAS-1TO6') {
      return {
        ...g,
        status: 'USER_VERIFIED',
        verifiedFileName: `${fileName} (${formType} ${schemaVersion})`,
        verifiedAt: now,
      };
    }
    if (formType === 'ITR-7' && g.id === 'GAP-SCHEMA-ITR7-V01' && !schemaVersion.toLowerCase().includes('0.1')) {
      return {
        ...g,
        status: 'USER_VERIFIED',
        verifiedFileName: `${fileName} (${schemaVersion})`,
        verifiedAt: now,
      };
    }
    return g;
  });
}
