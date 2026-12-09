/**
 * Centralized Statutory Validation Engine
 * Covers PAN, TAN, GSTIN (including Mod-36 checksum), CIN, IFSC, Udyam, BSR,
 * Double-Entry Dr === Cr balance, ITR Form eligibility, and Income-tax Act 1961 vs 2025 rate checks.
 */

import { AccountingVoucher, ClientMaster, ItrFormType, StatutoryRuleVersion } from '../types';

export interface FieldValidationResult {
  valid: boolean;
  message: string;
  severity: 'ok' | 'warning' | 'error';
  meta?: Record<string, string>;
}

const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const PAN_4TH_CHAR_ENTITY: Record<string, string> = {
  P: 'Individual',
  C: 'Company',
  H: 'HUF',
  F: 'Firm / LLP',
  A: 'AOP',
  T: 'Trust',
  B: 'BOI',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
  G: 'Government',
};

export const INDIAN_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

export function validatePan(raw: string, required = false): FieldValidationResult {
  const v = (raw || '').trim().toUpperCase();
  if (!v) {
    return required
      ? { valid: false, severity: 'error', message: 'PAN is mandatory (10 alphanumeric characters)' }
      : { valid: true, severity: 'ok', message: '' };
  }
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v)) {
    return {
      valid: false,
      severity: 'error',
      message: `Invalid PAN "${v}". Expected format AAAAA9999A.`,
    };
  }
  const entityLabel = PAN_4TH_CHAR_ENTITY[v[3]] || 'Unknown Entity Type';
  return {
    valid: true,
    severity: 'ok',
    message: `Valid PAN (${entityLabel})`,
    meta: { entityType: entityLabel },
  };
}

export function validateTan(raw: string, required = false): FieldValidationResult {
  const v = (raw || '').trim().toUpperCase();
  if (!v) {
    return required
      ? { valid: false, severity: 'error', message: 'TAN is mandatory (4 alpha + 5 digits + 1 alpha)' }
      : { valid: true, severity: 'ok', message: '' };
  }
  if (!/^[A-Z]{4}[0-9]{5}[A-Z]$/.test(v)) {
    return {
      valid: false,
      severity: 'error',
      message: `Invalid TAN "${v}". Expected format AAAA99999A.`,
    };
  }
  return { valid: true, severity: 'ok', message: 'Valid 10-character TAN' };
}

export function computeGstinCheckDigit(first14: string): string {
  let factor = 2;
  let sum = 0;
  const n = GSTIN_CHARSET.length;
  for (let i = first14.length - 1; i >= 0; i--) {
    let codePoint = GSTIN_CHARSET.indexOf(first14[i]);
    if (codePoint < 0) return '';
    let addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / n) + (addend % n);
    sum += addend;
  }
  const remainder = sum % n;
  const checkCodePoint = (n - remainder) % n;
  return GSTIN_CHARSET[checkCodePoint] || '';
}

export function validateGstin(raw: string, required = false): FieldValidationResult {
  const v = (raw || '').trim().toUpperCase();
  if (!v) {
    return required
      ? { valid: false, severity: 'error', message: 'GSTIN is required (15 characters)' }
      : { valid: true, severity: 'ok', message: '' };
  }
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v)) {
    return {
      valid: false,
      severity: 'error',
      message: `Invalid GSTIN format "${v}". Expected 2-digit State + PAN + Entity + Z + Checksum.`,
    };
  }
  const stateCode = v.slice(0, 2);
  const stateName = INDIAN_STATE_CODES[stateCode];
  if (!stateName) {
    return {
      valid: false,
      severity: 'error',
      message: `Unrecognized GST State Code "${stateCode}".`,
    };
  }
  const expectedChecksum = computeGstinCheckDigit(v.slice(0, 14));
  if (expectedChecksum && expectedChecksum !== v[14]) {
    return {
      valid: false,
      severity: 'error',
      message: `GSTIN checksum mismatch: expected 15th char "${expectedChecksum}", found "${v[14]}".`,
    };
  }
  return {
    valid: true,
    severity: 'ok',
    message: `Valid GSTIN · State: ${stateName} (${stateCode}) · Embedded PAN: ${v.slice(2, 12)}`,
    meta: { stateCode, stateName, pan: v.slice(2, 12) },
  };
}

export function validateIfsc(raw: string, required = false): FieldValidationResult {
  const v = (raw || '').trim().toUpperCase();
  if (!v) {
    return required
      ? { valid: false, severity: 'error', message: 'IFSC code is mandatory (11 characters)' }
      : { valid: true, severity: 'ok', message: '' };
  }
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v)) {
    return {
      valid: false,
      severity: 'error',
      message: `Invalid IFSC "${v}". Expected 4 bank letters + 0 + 6 branch alphanumeric characters.`,
    };
  }
  return { valid: true, severity: 'ok', message: `Valid IFSC (${v.slice(0, 4)})` };
}

export function validateCinOrLlpin(raw: string): FieldValidationResult {
  const v = (raw || '').trim().toUpperCase();
  if (!v) return { valid: true, severity: 'ok', message: '' };
  if (/^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/.test(v)) {
    return { valid: true, severity: 'ok', message: 'Valid 21-character CIN' };
  }
  if (/^[A-Z]{3}-[0-9]{4}$/.test(v)) {
    return { valid: true, severity: 'ok', message: 'Valid LLPIN' };
  }
  return {
    valid: false,
    severity: 'warning',
    message: `CIN/LLPIN "${v}" does not match standard MCA 21-char CIN or AAA-9999 LLPIN pattern.`,
  };
}

export function validateUdyam(raw: string): FieldValidationResult {
  const v = (raw || '').trim().toUpperCase();
  if (!v) return { valid: true, severity: 'ok', message: '' };
  if (!/^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/.test(v)) {
    return {
      valid: false,
      severity: 'warning',
      message: `Udyam "${v}" should follow UDYAM-XX-00-0000000 format.`,
    };
  }
  return { valid: true, severity: 'ok', message: 'Valid Udyam MSME Number' };
}

export function validateBsrAndChallan(bsrCode: string, challanNo: string): FieldValidationResult {
  const b = (bsrCode || '').trim();
  const c = (challanNo || '').trim();
  if (b && !/^[0-9]{7}$/.test(b)) {
    return { valid: false, severity: 'error', message: `BSR Code "${b}" must be exactly 7 digits.` };
  }
  if (c && !/^[0-9]{5}$/.test(c)) {
    return { valid: false, severity: 'error', message: `Challan Serial No "${c}" must be exactly 5 digits.` };
  }
  return { valid: true, severity: 'ok', message: 'Valid OLTAS BSR / Challan reference' };
}

export function validateDoubleEntryVoucher(v: Pick<AccountingVoucher, 'lines' | 'voucherDate' | 'narration'>): FieldValidationResult {
  const lines = v.lines || [];
  if (lines.length < 2) {
    return { valid: false, severity: 'error', message: 'Double-entry voucher requires at least 2 ledger lines.' };
  }
  let dr = 0;
  let cr = 0;
  for (const line of lines) {
    if (!line.ledgerId && !line.ledgerName) {
      return { valid: false, severity: 'error', message: 'Every voucher line must reference a valid ledger account.' };
    }
    if (!Number.isFinite(line.amount) || line.amount <= 0) {
      return { valid: false, severity: 'error', message: 'Every voucher line amount must be greater than zero.' };
    }
    if (line.drCr === 'Dr') dr += line.amount;
    else cr += line.amount;
  }
  const diff = Math.abs(dr - cr);
  if (diff > 0.01) {
    return {
      valid: false,
      severity: 'error',
      message: `Unbalanced voucher: Total Debit (${dr.toFixed(2)}) ≠ Total Credit (${cr.toFixed(2)}), difference ${diff.toFixed(2)}.`,
    };
  }
  if (!v.voucherDate || !/^\d{4}-\d{2}-\d{2}$/.test(v.voucherDate)) {
    return { valid: false, severity: 'error', message: 'Valid ISO voucher date (YYYY-MM-DD) is required.' };
  }
  return { valid: true, severity: 'ok', message: `Balanced double-entry (Dr = Cr = ₹${dr.toFixed(2)})` };
}

export function validateItrEligibility(params: {
  itrForm: ItrFormType;
  category?: ClientMaster['category'];
  salary?: number;
  houseProperty?: number;
  business?: number;
  capitalGains?: number;
  otherSources?: number;
}): FieldValidationResult {
  const total =
    (params.salary || 0) +
    (params.houseProperty || 0) +
    (params.business || 0) +
    (params.capitalGains || 0) +
    (params.otherSources || 0);
  const cat = params.category || 'Individual / HUF';

  if (params.itrForm === 'ITR-6' && cat !== 'Corporate') {
    return {
      valid: false,
      severity: 'error',
      message: 'ITR-6 is exclusively for Companies not claiming exemption u/s 11.',
    };
  }
  if (params.itrForm === 'ITR-5' && cat === 'Individual / HUF') {
    return {
      valid: false,
      severity: 'error',
      message: 'ITR-5 applies to Partnership Firms, LLPs, AOPs, and BOIs — not Individuals/HUFs.',
    };
  }
  if (params.itrForm === 'ITR-1') {
    if (cat !== 'Individual / HUF') {
      return { valid: false, severity: 'error', message: 'ITR-1 (Sahaj) applies only to Resident Individuals.' };
    }
    if ((params.business || 0) !== 0 || (params.capitalGains || 0) !== 0) {
      return {
        valid: false,
        severity: 'error',
        message: 'ITR-1 is ineligible when Business/Profession income or Capital Gains exist (use ITR-2 or ITR-3).',
      };
    }
    if (total > 5000000) {
      return {
        valid: false,
        severity: 'error',
        message: 'ITR-1 total income cannot exceed ₹50,00,000 (switch to ITR-2).',
      };
    }
  }
  if (params.itrForm === 'ITR-2' && (params.business || 0) !== 0) {
    return {
      valid: false,
      severity: 'error',
      message: 'ITR-2 cannot contain Business/Profession (PGBP) income (switch to ITR-3 or ITR-4).',
    };
  }
  return { valid: true, severity: 'ok', message: `${params.itrForm} form applicability verified` };
}

export function getEffectiveRulesForFy(
  rules: StatutoryRuleVersion[],
  fy: string,
  suite?: StatutoryRuleVersion['suite']
): StatutoryRuleVersion[] {
  const startYr = parseInt((fy || '2026').slice(0, 4), 10);
  const isAct2025 = startYr >= 2026;
  return (rules || []).filter((r) => {
    if (suite && r.suite !== suite) return false;
    if (r.fy === fy) return true;
    // Do not cross-apply 2025 Act rules into 1961 years or vice versa
    if (r.act.includes('2025') && !isAct2025) return false;
    if (r.act.includes('1961') && isAct2025 && r.verificationStatus === 'Historical Archive') return false;
    return true;
  });
}

export function validateClientComplianceIdentity(client: ClientMaster): FieldValidationResult[] {
  const out: FieldValidationResult[] = [];
  const panRes = validatePan(client.pan, true);
  if (!panRes.valid) out.push(panRes);
  if (client.tan) {
    const tanRes = validateTan(client.tan, false);
    if (!tanRes.valid) out.push(tanRes);
  }
  if (client.gstin) {
    const gstRes = validateGstin(client.gstin, false);
    if (!gstRes.valid) {
      out.push(gstRes);
    } else if (client.pan && client.gstin.slice(2, 12).toUpperCase() !== client.pan.toUpperCase()) {
      out.push({
        valid: false,
        severity: 'warning',
        message: `GSTIN embedded PAN (${client.gstin.slice(2, 12)}) does not match Client PAN (${client.pan}).`,
      });
    }
  }
  if (client.cin) {
    const cinRes = validateCinOrLlpin(client.cin);
    if (!cinRes.valid) out.push(cinRes);
  }
  return out;
}
