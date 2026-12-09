/**
 * Automatic Client & Deductor Resolution / Creation Engine
 * Ensures Trial Balance, TallyPrime XML, Financial Statements XML, or Zoho Books uploads
 * automatically match or create a ClientMaster + Deductor record without interrupting the user.
 */

import { AppState, ClientMaster } from '../types';
import { clientToDeductor, deriveClientId, inferCategory, syncClientsAndDeductors } from './masterSync';
import { nextCode, okGstin, okPan, okTan, uid } from './tds';

function sanitizeDisplayName(raw: string | undefined, fileName?: string): string {
  const clean = String(raw || '').trim();
  if (clean && !/^(taxmaster|imported|general|unknown|default|tally|zoho)/i.test(clean)) {
    return clean;
  }
  const base = String(fileName || 'Imported Entity')
    .replace(/\.(xml|xlsx|xls|csv|json|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(trial[\s_]?balance|tally|zoho|financials?|statements?|books?|export|import|fy\s*\d{2,4})\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (base.length >= 2) {
    return base.replace(/\b\w/g, (m) => m.toUpperCase());
  }
  return clean || 'Imported Accounting Entity';
}

export function resolveOrAutoCreateClientForUpload(params: {
  state: AppState;
  preferredClientCode?: string;
  companyNameHint?: string;
  panHint?: string;
  tanHint?: string;
  gstinHint?: string;
  fileName?: string;
  suiteKey?: 'accounting' | 'tds' | 'gst' | 'incometax';
  actor?: string;
}): {
  resolvedCode: string;
  client: ClientMaster;
  clients: ClientMaster[];
  deductors: AppState['deductors'];
  autoCreated: boolean;
} {
  const { state, preferredClientCode, companyNameHint, panHint, tanHint, gstinHint, fileName } = params;
  const actor = params.actor || 'Auto Upload';
  const suiteKey = params.suiteKey || 'accounting';

  const syncedInit = syncClientsAndDeductors(state.deductors || [], state.clients || []);
  let clients = [...syncedInit.clients];
  let deductors = [...syncedInit.deductors];

  const cleanPan = okPan((panHint || '').toUpperCase().trim()) ? panHint!.toUpperCase().trim() : '';
  const cleanTan = okTan((tanHint || '').toUpperCase().trim()) ? tanHint!.toUpperCase().trim() : '';
  const cleanGstin = okGstin((gstinHint || '').toUpperCase().trim()) ? gstinHint!.toUpperCase().trim() : '';
  const derivedName = sanitizeDisplayName(companyNameHint, fileName);
  const normalizedName = derivedName.toLowerCase();

  // 1. If a company/tax-id hint from the file strongly identifies another or new entity:
  // Only match preferredClientCode when it isn't empty/'GENERAL' AND either no conflicting company name hint exists OR it matches
  let matched: ClientMaster | undefined;

  if (cleanGstin) {
    matched = clients.find((c) => (c.gstin || '').toUpperCase() === cleanGstin);
  }
  if (!matched && cleanPan) {
    matched = clients.find((c) => (c.pan || '').toUpperCase() === cleanPan);
  }
  if (!matched && cleanTan) {
    matched = clients.find((c) => (c.tan || '').toUpperCase() === cleanTan);
  }
  if (!matched && companyNameHint && companyNameHint.trim().length >= 3) {
    matched = clients.find((c) => (c.name || '').trim().toLowerCase() === normalizedName);
  }
  if (!matched && preferredClientCode && preferredClientCode !== 'GENERAL') {
    // If file did not explicitly provide a distinct different company name, bind to selected client
    const selectedObj = clients.find((c) => c.code === preferredClientCode);
    const hasDistinctFileCompany =
      Boolean(companyNameHint && companyNameHint.trim().length >= 3) &&
      selectedObj &&
      !selectedObj.name.toLowerCase().includes(normalizedName) &&
      !normalizedName.includes(selectedObj.name.toLowerCase());
    if (selectedObj && !hasDistinctFileCompany) {
      matched = selectedObj;
    }
  }

  if (matched) {
    const updatedClient: ClientMaster = {
      ...matched,
      gstin: matched.gstin || cleanGstin,
      pan: matched.pan || cleanPan,
      tan: matched.tan || cleanTan,
      suitesActive: {
        ...matched.suitesActive,
        ...(suiteKey === 'gst' ? { gst: true } : {}),
        ...(suiteKey === 'incometax' ? { incometax: true } : {}),
        ...(suiteKey === 'tds' ? { tds: true } : {}),
      },
      updatedAt: new Date().toISOString(),
    };
    clients = clients.map((c) => (c.code === matched!.code ? updatedClient : c));
    const reSynced = syncClientsAndDeductors(deductors, clients);
    return {
      resolvedCode: updatedClient.code,
      client: updatedClient,
      clients: reSynced.clients,
      deductors: reSynced.deductors,
      autoCreated: false,
    };
  }

  // 2. Automatically create a fresh ClientMaster + Deductor record without prompting!
  const allUsedCodes = [
    ...deductors,
    ...clients.map((c) => ({ ...clientToDeductor(c), code: c.code })),
  ];
  const newCode = nextCode(allUsedCodes);
  const now = new Date().toISOString();

  const newClient: ClientMaster = {
    clientId: deriveClientId(newCode),
    code: newCode,
    name: derivedName,
    tradeName: derivedName,
    pan: cleanPan,
    tan: cleanTan,
    gstin: cleanGstin,
    category: inferCategory(derivedName),
    constitution: /llp/i.test(derivedName)
      ? 'LLP'
      : /(pvt|private|ltd|limited)/i.test(derivedName)
      ? 'Private Limited Company'
      : 'Proprietorship / Entity',
    state: '',
    pinCode: '',
    address: '',
    contactPerson: '',
    mobile: '',
    email: '',
    itWardCircle: '',
    dateOfIncorporation: '',
    authorizedSignatory: '',
    signatoryPan: cleanPan,
    suitesActive: {
      gst: suiteKey === 'gst' || Boolean(cleanGstin),
      incometax: suiteKey === 'incometax' || Boolean(cleanPan),
      tds: true,
    },
    active: true,
    archived: false,
    updatedAt: now,
    auditHistory: [
      {
        id: uid(),
        timestamp: now,
        action: 'Created',
        fieldSummary: `Auto-created automatically upon uploading ${fileName || suiteKey}`,
        actor,
      },
    ],
  };

  clients = [newClient, ...clients];
  const reSynced = syncClientsAndDeductors(deductors, clients);
  return {
    resolvedCode: newClient.code,
    client: newClient,
    clients: reSynced.clients,
    deductors: reSynced.deductors,
    autoCreated: true,
  };
}
