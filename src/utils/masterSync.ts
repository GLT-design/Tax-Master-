/**
 * Centralized Master Data Synchronization & Global Cross-Suite Client Search
 */

import { AppState, ClientMaster, Deductor } from '../types';
import { normDed } from './tds';

export function deriveClientId(code: string = ''): string {
  const safe = String(code || '').trim();
  const num = safe.replace(/\D+/g, '');
  if (num) return `CL${num.padStart(3, '0')}`;
  return `CL-${safe.toUpperCase() || '001'}`;
}

export function inferCategory(entityType?: string): ClientMaster['category'] {
  const s = (entityType || '').toLowerCase();
  if (s.includes('company') || s.includes('pvt') || s.includes('ltd')) return 'Corporate';
  if (s.includes('llp') || s.includes('firm') || s.includes('partner')) return 'Firm / LLP';
  if (s.includes('gov') || s.includes('local') || s.includes('psu')) return 'Government';
  if (s.includes('trust') || s.includes('aop') || s.includes('boi') || s.includes('soc')) return 'Trust / AOP';
  return 'Individual / HUF';
}

export function extractStateCodeFromGstin(gstin?: string): string {
  const clean = (gstin || '').trim();
  if (/^\d{2}/.test(clean)) return clean.slice(0, 2);
  return '';
}

export function deductorToClient(d: Deductor, existing?: ClientMaster): ClientMaster {
  const now = new Date().toISOString();
  const code = String(d?.code || existing?.code || '').trim();
  return {
    clientId: existing?.clientId || deriveClientId(code),
    code,
    name: d?.name || existing?.name || '',
    tradeName: existing?.tradeName || d?.short || d?.name || '',
    pan: String(d?.pan || existing?.pan || '').toUpperCase(),
    tan: String(d?.tan || existing?.tan || '').toUpperCase(),
    gstin: String(d?.gstin || existing?.gstin || '').toUpperCase(),
    cin: String(d?.cin || existing?.cin || '').toUpperCase(),
    msmeTag: String(d?.msmeTag || existing?.msmeTag || '').toUpperCase(),
    constitution: d?.entityType || existing?.constitution || 'Private Limited Company',
    address: d?.address || existing?.address || '',
    state: existing?.state || '',
    pinCode: existing?.pinCode || '',
    jurisdiction: existing?.jurisdiction || '',
    contactPerson: existing?.contactPerson || d?.rpName || d?.accName || '',
    mobile: existing?.mobile || d?.rpPhone || d?.accPhone || '',
    email: d?.email || existing?.email || d?.rpEmail || '',
    dateOfIncorporation: existing?.dateOfIncorporation || '',
    category: existing?.category || inferCategory(d?.entityType),
    active: existing ? existing.active : true,
    archived: existing?.archived || false,
    suitesActive: existing?.suitesActive || {
      gst: Boolean(d?.gstin),
      incometax: false,
      tds: true,
    },
    gstStateCode: extractStateCodeFromGstin(d?.gstin) || existing?.gstStateCode || '',
    itWardCircle: existing?.itWardCircle || '',
    authorizedSignatory: existing?.authorizedSignatory || d?.rpName || '',
    signatoryPan: String(existing?.signatoryPan || d?.rpPan || '').toUpperCase(),
    updatedAt: now,
    auditHistory: existing?.auditHistory || [
      {
        id: Math.random().toString(36).slice(2, 9),
        timestamp: now,
        action: 'Created',
        fieldSummary: 'Linked from Deductor Master',
        actor: 'System Sync',
      },
    ],
  };
}

export function clientToDeductor(c: ClientMaster, existing?: Deductor): Deductor {
  const safeName = String(c?.name || existing?.name || '');
  const safeTrade = String(c?.tradeName || '');
  return normDed({
    ...(existing || {}),
    code: String(c?.code || existing?.code || '').trim(),
    short: existing?.short || safeTrade || safeName.slice(0, 14),
    name: safeName,
    tan: String(c?.tan || existing?.tan || '').toUpperCase(),
    pan: String(c?.pan || existing?.pan || '').toUpperCase(),
    email: c?.email || existing?.email || '',
    address: c?.address || existing?.address || '',
    accName: existing?.accName || c?.contactPerson || '',
    accPhone: existing?.accPhone || c?.mobile || '',
    rpName: existing?.rpName || c?.authorizedSignatory || c?.contactPerson || '',
    rpDesig: existing?.rpDesig || 'Authorised Signatory',
    rpPhone: existing?.rpPhone || c?.mobile || '',
    rpPan: existing?.rpPan || c?.signatoryPan || '',
    rpEmail: existing?.rpEmail || c?.email || '',
    rpAddress: existing?.rpAddress || c?.address || '',
    eUser: existing?.eUser || '',
    ePwd: existing?.ePwd || '',
    tUser: existing?.tUser || '',
    tPwd: existing?.tPwd || '',
    entityType: c?.constitution || existing?.entityType || '',
    gstin: String(c?.gstin || existing?.gstin || '').toUpperCase(),
    cin: String(c?.cin || existing?.cin || '').toUpperCase(),
    msmeTag: String(c?.msmeTag || existing?.msmeTag || '').toUpperCase(),
  });
}

/**
 * Ensures 1:1 bidirectional synchronization between `clients` (Central Master Data)
 * and `deductors` (legacy & TDS workflows) without creating duplicates.
 */
export function syncClientsAndDeductors(
  deductors: Deductor[],
  clients: ClientMaster[] = []
): { deductors: Deductor[]; clients: ClientMaster[] } {
  const clientByCode = new Map<string, ClientMaster>();
  (clients || []).forEach((c) => {
    if (c?.code) clientByCode.set(String(c.code).toUpperCase(), c);
  });

  const mergedDeductors: Deductor[] = [];
  const seenCodes = new Set<string>();

  (deductors || []).forEach((d) => {
    if (!d?.code) return;
    const key = String(d.code).toUpperCase();
    if (seenCodes.has(key)) return;
    seenCodes.add(key);

    const existingClient = clientByCode.get(key);
    const syncedClient = deductorToClient(d, existingClient);
    clientByCode.set(key, syncedClient);
    // Keep Deductor fields up-to-date from newer master edits if client exists
    mergedDeductors.push(
      existingClient
        ? normDed({
            ...d,
            name: d.name || existingClient.name || '',
            pan: d.pan || existingClient.pan || '',
            tan: d.tan || existingClient.tan || '',
            gstin: d.gstin || existingClient.gstin || '',
            email: d.email || existingClient.email || '',
            address: d.address || existingClient.address || '',
          })
        : d
    );
  });

  // Only sync clients into TDS Deductors if TDS suite is enabled on that client
  clientByCode.forEach((c, key) => {
    if (!seenCodes.has(key) && c.suitesActive?.tds !== false) {
      seenCodes.add(key);
      mergedDeductors.push(clientToDeductor(c));
    }
  });

  const mergedClients = Array.from(clientByCode.values()).sort((a, b) =>
    String(a.code || '').localeCompare(String(b.code || ''))
  );
  mergedDeductors.sort((a, b) => String(a.code || '').localeCompare(String(b.code || '')));

  return { deductors: mergedDeductors, clients: mergedClients };
}

export interface GlobalSearchMatch {
  code: string;
  name: string;
  pan: string;
  tan: string;
  gstin: string;
  suiteCounts: {
    gst: number;
    itr: number;
    tds: number;
    docs: number;
  };
}

export function searchClientsAcrossSuites(
  state: AppState,
  query: string
): GlobalSearchMatch[] {
  const q = query.trim().toLowerCase();
  const baseClients =
    state.clients && state.clients.length > 0
      ? state.clients
      : state.deductors.map((d) => deductorToClient(d));

  return baseClients
    .filter((c) => {
      if (!q) return true;
      return [c.clientId, c.code, c.name, c.tradeName, c.pan, c.tan, c.gstin, c.email]
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .map((c) => ({
      code: c.code,
      name: c.name,
      pan: c.pan,
      tan: c.tan,
      gstin: c.gstin,
      suiteCounts: {
        gst: (state.gstReturns || []).filter((g) => g.code === c.code).length,
        itr: (state.itrFilings || []).filter((i) => i.code === c.code).length,
        tds: state.records.filter((r) => r.code === c.code).length,
        docs: (state.documents || []).filter((d) => d.code === c.code).length,
      },
    }));
}
