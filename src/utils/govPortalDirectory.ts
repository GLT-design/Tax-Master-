import { PortalCategory, PortalCredentialProfile } from '../types';

export interface PortalLoginFormSpec {
  usernameSelector: string;
  passwordSelector: string;
  submitSelector: string;
  otpOrCaptchaSelector?: string;
  requiresOtpOrCaptcha: boolean;
  autoSubmitAllowed: boolean;
  handoffNote: string;
}

export interface GovPortalSpec {
  id: string;
  name: string;
  shortName: string;
  category: PortalCategory;
  officialUrl: string;
  loginUrl: string;
  identifierType: 'PAN' | 'TAN' | 'GSTIN' | 'CIN' | 'LIN / PF' | 'ESIC Code' | 'IEC' | 'TIN / PT';
  authRequirements: Array<'Password' | 'OTP' | 'CAPTCHA' | 'DSC' | 'EVC / Aadhaar OTP'>;
  loginFormSpec: PortalLoginFormSpec;
  loginSteps: string[];
  filingAndDownloadSteps: string[];
  commonErrorsAndFixes: Array<{ error: string; fix: string }>;
}

export function assertSafeHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function maskLoginIdentifier(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'Not Configured';
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 3)}${'•'.repeat(Math.max(3, clean.length - 5))}${clean.slice(-2)}`;
}

export function containsProhibitedSecretField(input: Record<string, unknown>): boolean {
  const forbidden = ['password', 'passwd', 'otp', 'pin', 'mpin', 'tpin', 'privatekey', 'dscpin', 'secret'];
  return Object.keys(input).some((k) => forbidden.includes(k.toLowerCase().replace(/[^a-z]/g, '')));
}

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new Error('Web Crypto API unavailable in current execution environment.');
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function encryptVaultSecret(
  secretText: string,
  passphrase: string,
  label = 'Vault value'
): Promise<NonNullable<PortalCredentialProfile['encryptedLoginEnvelope']>> {
  const cleanVal = secretText.trim();
  const cleanPass = passphrase.trim();
  if (!cleanVal) throw new Error(`${label} cannot be empty.`);
  if (cleanPass.length < 6) throw new Error('Vault passphrase must be at least 6 characters.');

  const subtle = getSubtleCrypto();
  const enc = new TextEncoder();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));

  const keyMaterial = await subtle.importKey('raw', enc.encode(cleanPass), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, enc.encode(cleanVal));
  return {
    encryptedEnvelope: 'AES-256-GCM-PBKDF2',
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptVaultSecret(
  envelope: NonNullable<PortalCredentialProfile['encryptedLoginEnvelope']>,
  passphrase: string
): Promise<string> {
  const subtle = getSubtleCrypto();
  const enc = new TextEncoder();
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const cipherBytes = fromBase64(envelope.ciphertext);

  const keyMaterial = await subtle.importKey('raw', enc.encode(passphrase.trim()), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const plainBuf = await subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, cipherBytes as BufferSource);
  return new TextDecoder().decode(plainBuf);
}

export async function encryptPortalLoginId(
  loginId: string,
  passphrase: string
): Promise<PortalCredentialProfile['encryptedLoginEnvelope']> {
  return encryptVaultSecret(loginId, passphrase, 'Portal Login User ID');
}

export async function decryptPortalLoginId(
  envelope: NonNullable<PortalCredentialProfile['encryptedLoginEnvelope']>,
  passphrase: string
): Promise<string> {
  return decryptVaultSecret(envelope, passphrase);
}

export const GOV_PORTAL_DIRECTORY: GovPortalSpec[] = [
  /* ---------- DIRECT TAX ---------- */
  {
    id: 'it_efiling',
    name: 'Income Tax e-Filing Portal (CBDT)',
    shortName: 'IT e-Filing',
    category: 'Direct Tax',
    officialUrl: 'https://www.incometax.gov.in/',
    loginUrl: 'https://eportal.incometax.gov.in/iec/foservices/#/login',
    identifierType: 'PAN',
    authRequirements: ['Password', 'OTP', 'EVC / Aadhaar OTP', 'DSC'],
    loginFormSpec: {
      usernameSelector: '#panAdhaarUserId, input[name="panAdhaarUserId"], input[type="text"]',
      passwordSelector: '#loginPasswordField, input[name="password"], input[type="password"]',
      submitSelector: 'button.large-button-primary, button[type="submit"]',
      otpOrCaptchaSelector: 'input[name="otp"], input[placeholder*="OTP" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Step 1: Enter User ID -> Continue -> Step 2: Confirm Secure Access Message & paste Password -> Complete OTP/DSC.',
    },
    loginSteps: [
      'Open official portal in a separate tab and click Login.',
      'Enter client PAN / TAN / Aadhaar User ID (decrypt from vault if needed).',
      'Confirm Secure Access Message, enter client-authorized password, and complete Aadhaar/Mobile OTP or DSC verification on portal.',
    ],
    filingAndDownloadSteps: [
      'File Return: e-File > Income Tax Returns > File Income Tax Return > Select AY / Tax Year & upload validated ITR JSON.',
      'Download AIS/TIS: AIS tab > Annual Information Statement (JSON + PDF) for Form 26AS cross-check.',
      'Download ITR-V / Intimation: e-File > Income Tax Returns > View Filed Returns > Download Form & Receipt.',
    ],
    commonErrorsAndFixes: [
      { error: 'Invalid Schema / Draft-04 Validation Failed', fix: 'Re-export JSON from Form-Wise ITR Suite with Schema Pack verified.' },
      { error: 'DSC Token Not Detected / emSigner Error', fix: 'Restart emBridge / emSigner service with USB token plugged in and trusted localhost port.' },
    ],
  },
  {
    id: 'it_reporting',
    name: 'Income Tax Reporting Portal (Insight / SFT)',
    shortName: 'Reporting Portal',
    category: 'Direct Tax',
    officialUrl: 'https://report.insight.gov.in/',
    loginUrl: 'https://report.insight.gov.in/',
    identifierType: 'PAN',
    authRequirements: ['Password', 'OTP', 'DSC'],
    loginFormSpec: {
      usernameSelector: 'input[name="userId"], input[id*="user" i], input[type="text"]',
      passwordSelector: 'input[name="password"], input[type="password"]',
      submitSelector: 'button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: 'input[name="captcha"], input[name="otp"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill ITDREIN / Principal Officer User ID + Password, then complete Mobile OTP and CAPTCHA.',
    },
    loginSteps: [
      'Navigate to Insight Reporting Portal and log in using ITDREIN + Principal Officer PAN.',
      'Complete Registered Mobile OTP and CAPTCHA challenge directly on portal.',
    ],
    filingAndDownloadSteps: [
      'Submit Form 61A (SFT) / Form 61B / Statement validation utilities.',
      'Download submission acknowledgement and FVU defect reports.',
    ],
    commonErrorsAndFixes: [
      { error: 'Principal Officer PAN Not Linked to ITDREIN', fix: 'Authorize Principal Officer under Manage ITDREIN on e-Filing before logging in.' },
    ],
  },
  {
    id: 'traces',
    name: 'TRACES (TDS Reconciliation Analysis & Correction Enabling System)',
    shortName: 'TRACES',
    category: 'Direct Tax',
    officialUrl: 'https://www.tdscpc.gov.in/',
    loginUrl: 'https://www.tdscpc.gov.in/app/login.xhtml',
    identifierType: 'TAN',
    authRequirements: ['Password', 'CAPTCHA', 'DSC'],
    loginFormSpec: {
      usernameSelector: '#userId, input[name="userId"], input[name*="username" i]',
      passwordSelector: '#psw, input[name="password"], input[type="password"]',
      submitSelector: '#clickLogin, button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: '#captcha, input[name*="captcha" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Select Deductor role, fill User ID + Password + TAN, enter image CAPTCHA, and submit.',
    },
    loginSteps: [
      'Select Deductor login tab on TRACES.',
      'Enter Registered Deductor User ID, Password, TAN, and complete image CAPTCHA directly on TRACES.',
    ],
    filingAndDownloadSteps: [
      'Downloads > Form 16 / 16A / 27D / Justification Report / Consolidated FVU (.tds) file.',
      'Statements/Payments > Statement Status to check processed vs default demand notices.',
    ],
    commonErrorsAndFixes: [
      { error: 'Conso File Request Rejected', fix: 'Verify latest accepted Token Number and 3 distinct challan/deductee KYC rows matching last filed statement.' },
      { error: 'DSC Expired on TRACES Profile', fix: 'Re-register renewed Class-3 DSC under Profile > Signature.' },
    ],
  },
  {
    id: 'epay_tax',
    name: 'Income Tax e-Pay Tax (Challan 280 / 281)',
    shortName: 'e-Pay Tax',
    category: 'Direct Tax',
    officialUrl: 'https://eportal.incometax.gov.in/iec/foservices/#/e-pay-tax-prelogin',
    loginUrl: 'https://eportal.incometax.gov.in/iec/foservices/#/e-pay-tax-prelogin',
    identifierType: 'TAN',
    authRequirements: ['OTP'],
    loginFormSpec: {
      usernameSelector: 'input[name="panTan"], input[type="text"]',
      passwordSelector: 'input[type="password"]',
      submitSelector: 'button[type="submit"]',
      otpOrCaptchaSelector: 'input[name="otp"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Pre-login Challan portal uses PAN/TAN + Mobile OTP verification (no static password needed).',
    },
    loginSteps: [
      'Use authenticated e-Filing session or Pre-login e-Pay Tax with PAN/TAN + Mobile OTP verification.',
    ],
    filingAndDownloadSteps: [
      'Select Assessment Year / Tax Year, Major Head (0020/0021) & Minor Head (200/300/400).',
      'Pay via NetBanking / NEFT-RTGS / UPI / Debit Card and save CRN + BSR Challan Counterfoil.',
    ],
    commonErrorsAndFixes: [
      { error: 'Challan Pending at Bank Gateway', fix: 'Wait 15 minutes and verify Payment History using CRN before re-initiating.' },
    ],
  },
  {
    id: 'protean_tin',
    name: 'Protean (NSDL) TIN-FC / PAN / TAN Portal',
    shortName: 'Protean TIN',
    category: 'Direct Tax',
    officialUrl: 'https://www.protean-tinpan.com/',
    loginUrl: 'https://www.protean-tinpan.com/',
    identifierType: 'TAN',
    authRequirements: ['CAPTCHA'],
    loginFormSpec: {
      usernameSelector: 'input[name="tan"], input[type="text"]',
      passwordSelector: 'input[type="password"]',
      submitSelector: 'button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: 'input[name*="captcha" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'TIN-FC services prompt for TAN/PAN and CAPTCHA verification.',
    },
    loginSteps: [
      'Access Protean TIN-FC services for TAN/PAN application tracking, FVU utility updates, and CSI challan file downloads.',
    ],
    filingAndDownloadSteps: [
      'Download Challan Status Inquiry (.csi) file for TDS FVU validation.',
      'Track Form 49A / 49B acknowledgement status.',
    ],
    commonErrorsAndFixes: [
      { error: 'CSI Hash Validation Mismatch in FVU', fix: 'Download fresh .csi covering full quarter + buffer window from Protean.' },
    ],
  },

  /* ---------- GST & INDIRECT TAX ---------- */
  {
    id: 'gst_portal',
    name: 'GST Common Portal (GSTN)',
    shortName: 'GST Portal',
    category: 'GST & Indirect Tax',
    officialUrl: 'https://www.gst.gov.in/',
    loginUrl: 'https://services.gst.gov.in/services/login',
    identifierType: 'GSTIN',
    authRequirements: ['Password', 'CAPTCHA', 'OTP', 'DSC', 'EVC / Aadhaar OTP'],
    loginFormSpec: {
      usernameSelector: '#username, input[name="user_name"], input[name="username"]',
      passwordSelector: '#user_pass, input[name="user_pass"], input[type="password"]',
      submitSelector: 'button[type="submit"], button.btn-primary',
      otpOrCaptchaSelector: '#captcha, input[name="captcha"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill GST Username (#username) + Password (#user_pass), complete GSTN CAPTCHA, then Login.',
    },
    loginSteps: [
      'Launch official GST Portal and click Login.',
      'Enter client GST Username (from vault), authorized password, and complete CAPTCHA on GSTN.',
    ],
    filingAndDownloadSteps: [
      'Upload GSTR-1 / 1A JSON or Prepare Online; verify GSTR-2B auto-drafted ITC statement.',
      'Generate PMT-06 challan if Electronic Cash Ledger shortfall exists; file GSTR-3B using DSC or Authorized Signatory EVC.',
    ],
    commonErrorsAndFixes: [
      { error: 'GSTR-1 JSON Upload Error: Duplicate Invoice / Invalid HSN', fix: 'Check HSN digit length (4/6 digits per turnover threshold) and unique Invoice No in GST workbench.' },
      { error: 'EVC Failed for Company/LLP', fix: 'Companies and LLPs must sign GSTR-1/3B strictly with registered Class-3 DSC.' },
    ],
  },
  {
    id: 'einvoice_portal',
    name: 'NIC e-Invoice IRP Portal',
    shortName: 'e-Invoice IRP',
    category: 'GST & Indirect Tax',
    officialUrl: 'https://einvoice1.gst.gov.in/',
    loginUrl: 'https://einvoice1.gst.gov.in/',
    identifierType: 'GSTIN',
    authRequirements: ['Password', 'CAPTCHA', 'OTP'],
    loginFormSpec: {
      usernameSelector: '#txtUserName, input[name*="UserName" i], input[type="text"]',
      passwordSelector: '#txtPassword, input[name*="Password" i], input[type="password"]',
      submitSelector: '#btnLogin, button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: '#txtCaptcha, input[name*="Captcha" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill IRP Username + Password and enter NIC CAPTCHA before submitting.',
    },
    loginSteps: [
      'Log in using registered GSTIN API/IRP credentials and CAPTCHA.',
    ],
    filingAndDownloadSteps: [
      'Upload bulk B2B/Export JSON to generate 64-character IRN & QR code or download MIS IRN registers.',
    ],
    commonErrorsAndFixes: [
      { error: '2150 Duplicate IRN', fix: 'Verify Document No + FY combination against already generated active IRNs (must be cancelled within 24h if erroneous).' },
    ],
  },
  {
    id: 'ewaybill_portal',
    name: 'NIC E-Way Bill System',
    shortName: 'E-Way Bill',
    category: 'GST & Indirect Tax',
    officialUrl: 'https://ewaybillgst.gov.in/',
    loginUrl: 'https://ewaybillgst.gov.in/',
    identifierType: 'GSTIN',
    authRequirements: ['Password', 'CAPTCHA', 'OTP'],
    loginFormSpec: {
      usernameSelector: '#txt_username, input[name*="username" i], input[type="text"]',
      passwordSelector: '#txt_password, input[name*="password" i], input[type="password"]',
      submitSelector: '#btnLogin, button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: '#txtCaptcha, input[name*="captcha" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill EWB Username + Password and enter image CAPTCHA to sign in.',
    },
    loginSteps: [
      'Log in with E-Way Bill Username and CAPTCHA.',
    ],
    filingAndDownloadSteps: [
      'Generate Part-A/Part-B EWB, consolidate multi-consignment EWBs, or export monthly outward/inward EWB register for GSTR-1 check.',
    ],
    commonErrorsAndFixes: [
      { error: 'EWB Blocked u/r 138E', fix: 'Ensure last 2 consecutive GSTR-3B / CMP-08 returns are filed to unblock EWB generation.' },
    ],
  },
  {
    id: 'icegate',
    name: 'ICEGATE (Customs & Import-Export Gateway)',
    shortName: 'ICEGATE',
    category: 'GST & Indirect Tax',
    officialUrl: 'https://www.icegate.gov.in/',
    loginUrl: 'https://www.icegate.gov.in/',
    identifierType: 'IEC',
    authRequirements: ['Password', 'OTP', 'DSC'],
    loginFormSpec: {
      usernameSelector: 'input[name="icegateId"], input[name*="user" i], input[type="text"]',
      passwordSelector: 'input[name="password"], input[type="password"]',
      submitSelector: 'button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: 'input[name="otp"], input[name="captcha"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Enter ICEGATE ID + Password and complete OTP or PKI DSC prompt.',
    },
    loginSteps: [
      'Log in via ICEGATE ID + Password/OTP or PKI DSC token.',
    ],
    filingAndDownloadSteps: [
      'Verify Bills of Entry (BOE) & Shipping Bills; track IGST Export Refund scroll and RoDTEP scrips.',
    ],
    commonErrorsAndFixes: [
      { error: 'IGST Scroll Hold (SB005)', fix: 'Rectify invoice mismatch between Shipping Bill and GSTR-1 Table 6A via ICEGATE.' },
    ],
  },
  {
    id: 'cbic',
    name: 'CBIC (Central Board of Indirect Taxes & Customs)',
    shortName: 'CBIC Portal',
    category: 'GST & Indirect Tax',
    officialUrl: 'https://www.cbic.gov.in/',
    loginUrl: 'https://www.cbic.gov.in/',
    identifierType: 'GSTIN',
    authRequirements: ['CAPTCHA'],
    loginFormSpec: {
      usernameSelector: 'input[type="text"]',
      passwordSelector: 'input[type="password"]',
      submitSelector: 'button[type="submit"]',
      otpOrCaptchaSelector: 'input[name*="captcha" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Public CBIC reference & DIN verification portal (no vault password required).',
    },
    loginSteps: [
      'Access official CBIC circulars, notifications, HSN Tariff schedules, and DIN verification.',
    ],
    filingAndDownloadSteps: [
      'Verify CBIC DIN authenticity on tax notices and download latest GST notifications.',
    ],
    commonErrorsAndFixes: [
      { error: 'DIN Verification Mismatch', fix: 'Confirm 20-digit DIN exact casing via verify.cbic.gov.in.' },
    ],
  },

  /* ---------- CORPORATE & MCA ---------- */
  {
    id: 'mca21',
    name: 'MCA21 V3 Portal (Ministry of Corporate Affairs)',
    shortName: 'MCA21 V3',
    category: 'Corporate & MCA',
    officialUrl: 'https://www.mca.gov.in/',
    loginUrl: 'https://www.mca.gov.in/content/mca/global/en/foportal/fologin.html',
    identifierType: 'CIN',
    authRequirements: ['Password', 'OTP', 'DSC'],
    loginFormSpec: {
      usernameSelector: '#guidecontainer-rootPanel-panel_1850819046-guidetextbox___widget, input[name="userId"], input[type="email"], input[type="text"]',
      passwordSelector: 'input[type="password"]',
      submitSelector: 'button[type="submit"], button.guideButton',
      otpOrCaptchaSelector: 'input[name="otp"], input[name*="captcha" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill MCA V3 User ID + Password, then complete V3 OTP/CAPTCHA and connect emBridge DSC.',
    },
    loginSteps: [
      'Log in using MCA V3 Business User / Registered User Email ID + Password + OTP.',
      'Ensure emBridge / DSC token is attached for Form V3 signing.',
    ],
    filingAndDownloadSteps: [
      'File AOC-4, MGT-7/7A, ADT-1, DPT-3, MSME-1, LLP Form 8/11 & DIR-3 KYC.',
      'Check SRN status and download MCA payment challan / public inspection documents.',
    ],
    commonErrorsAndFixes: [
      { error: 'DIN / DSC Role Check Failure on V3', fix: 'Link Director/Partner Business User account with PAN & Associate DSC cleanly in V3 Profile.' },
    ],
  },
  {
    id: 'dgft',
    name: 'DGFT Portal (Directorate General of Foreign Trade)',
    shortName: 'DGFT',
    category: 'Corporate & MCA',
    officialUrl: 'https://www.dgft.gov.in/',
    loginUrl: 'https://www.dgft.gov.in/',
    identifierType: 'IEC',
    authRequirements: ['Password', 'OTP', 'DSC'],
    loginFormSpec: {
      usernameSelector: '#username, input[name="username"], input[type="text"]',
      passwordSelector: '#password, input[name="password"], input[type="password"]',
      submitSelector: 'button[type="submit"]',
      otpOrCaptchaSelector: 'input[name="captcha"], input[name="otp"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill DGFT Username + Password and complete CAPTCHA / DSC sign-in.',
    },
    loginSteps: [
      'Log in using Importer-Exporter portal username + OTP or DSC.',
    ],
    filingAndDownloadSteps: [
      'Complete annual IEC update (Apr–Jun), LUT/EPCG/Advance Authorization returns.',
    ],
    commonErrorsAndFixes: [
      { error: 'IEC Deactivated for Non-Update', fix: 'Submit zero-fee Annual IEC KYC confirmation to reactivate ICEGATE linkage.' },
    ],
  },

  /* ---------- STATUTORY & REGULATORY ---------- */
  {
    id: 'epfo',
    name: 'EPFO Unified Employer Portal',
    shortName: 'EPFO Employer',
    category: 'Statutory & Regulatory',
    officialUrl: 'https://unifiedportal-emp.epfindia.gov.in/',
    loginUrl: 'https://unifiedportal-emp.epfindia.gov.in/epfo/',
    identifierType: 'LIN / PF',
    authRequirements: ['Password', 'CAPTCHA', 'DSC'],
    loginFormSpec: {
      usernameSelector: '#username, input[name="username"], input[type="text"]',
      passwordSelector: '#password, input[name="password"], input[type="password"]',
      submitSelector: 'button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: '#captcha, input[name="captcha"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill EPFO Establishment Username + Password and enter CAPTCHA before Sign In.',
    },
    loginSteps: [
      'Log in with Establishment User ID, Password & CAPTCHA; authorize DSC/e-Sign for KYC.',
    ],
    filingAndDownloadSteps: [
      'Upload monthly ECR text file, verify TRRN challan, pay before 15th & download ECR/Payment Receipt for Sec 36(1)(va)/43B audit.',
    ],
    commonErrorsAndFixes: [
      { error: 'UAN-Aadhaar Seeding Rejection', fix: 'Reconcile employee Name/DOB spelling with Aadhaar before ECR upload.' },
    ],
  },
  {
    id: 'esic',
    name: 'ESIC Employer Portal',
    shortName: 'ESIC Employer',
    category: 'Statutory & Regulatory',
    officialUrl: 'https://www.esic.gov.in/',
    loginUrl: 'https://www.esic.gov.in/',
    identifierType: 'ESIC Code',
    authRequirements: ['Password', 'CAPTCHA'],
    loginFormSpec: {
      usernameSelector: '#txtUserName, input[name*="user" i], input[type="text"]',
      passwordSelector: '#txtPassword, input[type="password"]',
      submitSelector: '#btnLogin, button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: '#txtCaptcha, input[name*="captcha" i]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill 17-digit Employer Code + Password and enter image CAPTCHA.',
    },
    loginSteps: [
      'Log in using 17-digit Employer Code, Password & CAPTCHA.',
    ],
    filingAndDownloadSteps: [
      'Submit monthly MC Excel/CSV wages return & download ESIC Challan Receipt prior to 15th.',
    ],
    commonErrorsAndFixes: [
      { error: 'IP Reason Code Error on Exit Date', fix: 'Populate zero-days reason code cleanly for employees on leave without pay.' },
    ],
  },
  {
    id: 'rbi_fema',
    name: 'RBI FIRMS / Regulatory Reporting Portal',
    shortName: 'RBI FIRMS',
    category: 'Statutory & Regulatory',
    officialUrl: 'https://www.rbi.org.in/',
    loginUrl: 'https://firms.rbi.org.in/',
    identifierType: 'CIN',
    authRequirements: ['Password', 'OTP'],
    loginFormSpec: {
      usernameSelector: 'input[name="userName"], input[name*="user" i], input[type="text"]',
      passwordSelector: 'input[name="password"], input[type="password"]',
      submitSelector: 'button[type="submit"]',
      otpOrCaptchaSelector: 'input[name="otp"], input[name="captcha"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill FIRMS Business User ID + Password and verify Entity OTP/CAPTCHA.',
    },
    loginSteps: [
      'Access RBI Entity User / Business User login for FLA Annual Return and FC-GPR / FC-TRS filings.',
    ],
    filingAndDownloadSteps: [
      'Submit FLAIR annual FDI/ODI return by 15th July & save AD Bank approval acknowledgement.',
    ],
    commonErrorsAndFixes: [
      { error: 'Entity Master Freeze', fix: 'Coordinate with Authorized Dealer (AD Category-I) Bank to reset Business User authority.' },
    ],
  },
  {
    id: 'state_pt',
    name: 'State Commercial Tax / Profession Tax Portal Directory',
    shortName: 'State PT / CTD',
    category: 'Statutory & Regulatory',
    officialUrl: 'https://www.gst.gov.in/',
    loginUrl: 'https://mahagst.gov.in/',
    identifierType: 'TIN / PT',
    authRequirements: ['Password', 'OTP', 'CAPTCHA'],
    loginFormSpec: {
      usernameSelector: 'input[name="username"], input[type="text"]',
      passwordSelector: 'input[name="password"], input[type="password"]',
      submitSelector: 'button[type="submit"], input[type="submit"]',
      otpOrCaptchaSelector: 'input[name*="captcha" i], input[name="otp"]',
      requiresOtpOrCaptcha: true,
      autoSubmitAllowed: false,
      handoffNote: 'Fill State PT/TIN User ID + Password and complete CAPTCHA/OTP.',
    },
    loginSteps: [
      'Select applicable State Commercial Tax / PTRC / PTEC portal (e.g., Mahagst, KPT, WBComtax, TNCTD).',
    ],
    filingAndDownloadSteps: [
      'File monthly/annual Profession Tax PTRC return and download challan for Sec 43B verification.',
    ],
    commonErrorsAndFixes: [
      { error: 'PTRC Periodicity Mismatch', fix: 'Verify slab-based tax liability threshold for monthly vs annual PT filing conversion.' },
    ],
  },
];

export function findGovPortalById(id: string): GovPortalSpec | undefined {
  return GOV_PORTAL_DIRECTORY.find((p) => p.id === id);
}

export interface PortalLaunchHandoffResult {
  status: 'ready' | 'locked' | 'no_credential' | 'blocked_url';
  safeUrl: string | null;
  portalId: string;
  portalShortName: string;
  hasSavedCredential: boolean;
  hasSavedPassword: boolean;
  loginId?: string;
  password?: string;
  clipboardValue?: string;
  clipboardLabel?: 'User ID' | 'Password';
  canAutoSubmitForm: boolean;
  reason: string;
  formSpec?: PortalLoginFormSpec;
}

export function preparePortalLaunchHandoff(params: {
  portal: GovPortalSpec;
  targetUrl?: string;
  credential?: PortalCredentialProfile | null;
  unlockedLoginId?: string;
  unlockedPassword?: string;
  preferredCopy?: 'password' | 'loginId';
}): PortalLaunchHandoffResult {
  const {
    portal,
    targetUrl,
    credential,
    unlockedLoginId,
    unlockedPassword,
    preferredCopy = 'password',
  } = params;

  const safeUrl = assertSafeHttpsUrl(targetUrl || portal.loginUrl || portal.officialUrl);
  if (!safeUrl) {
    return {
      status: 'blocked_url',
      safeUrl: null,
      portalId: portal.id,
      portalShortName: portal.shortName,
      hasSavedCredential: Boolean(credential),
      hasSavedPassword: Boolean(credential?.hasEncryptedPassword),
      canAutoSubmitForm: false,
      reason: 'Blocked unsafe or non-HTTPS portal URL.',
      formSpec: portal.loginFormSpec,
    };
  }

  if (!credential) {
    return {
      status: 'no_credential',
      safeUrl,
      portalId: portal.id,
      portalShortName: portal.shortName,
      hasSavedCredential: false,
      hasSavedPassword: false,
      canAutoSubmitForm: false,
      reason: `No vault credential saved yet for ${portal.shortName}.`,
      formSpec: portal.loginFormSpec,
    };
  }

  const needsIdUnlock = Boolean(credential.encryptedLoginEnvelope) && !unlockedLoginId;
  const needsPwUnlock = Boolean(credential.hasEncryptedPassword || credential.encryptedPasswordEnvelope) && !unlockedPassword;

  if (needsIdUnlock || needsPwUnlock) {
    return {
      status: 'locked',
      safeUrl,
      portalId: portal.id,
      portalShortName: portal.shortName,
      hasSavedCredential: true,
      hasSavedPassword: Boolean(credential.hasEncryptedPassword || credential.encryptedPasswordEnvelope),
      canAutoSubmitForm: false,
      reason: `Saved vault credentials for ${portal.shortName} are encrypted. Unlock with your vault passphrase to auto-fill.`,
      formSpec: portal.loginFormSpec,
    };
  }

  const cleanUid = (unlockedLoginId || '').trim();
  const cleanPw = (unlockedPassword || '').trim();
  let clipboardValue: string | undefined;
  let clipboardLabel: 'User ID' | 'Password' | undefined;

  if (preferredCopy === 'loginId') {
    if (cleanUid) {
      clipboardValue = cleanUid;
      clipboardLabel = 'User ID';
    } else if (cleanPw) {
      clipboardValue = cleanPw;
      clipboardLabel = 'Password';
    }
  } else {
    if (cleanPw) {
      clipboardValue = cleanPw;
      clipboardLabel = 'Password';
    } else if (cleanUid) {
      clipboardValue = cleanUid;
      clipboardLabel = 'User ID';
    }
  }

  const canAutoSubmitForm = Boolean(
    portal.loginFormSpec?.autoSubmitAllowed && !portal.loginFormSpec?.requiresOtpOrCaptcha
  );

  return {
    status: 'ready',
    safeUrl,
    portalId: portal.id,
    portalShortName: portal.shortName,
    hasSavedCredential: true,
    hasSavedPassword: Boolean(cleanPw || credential.hasEncryptedPassword),
    loginId: cleanUid || undefined,
    password: cleanPw || undefined,
    clipboardValue,
    clipboardLabel,
    canAutoSubmitForm,
    reason: canAutoSubmitForm
      ? `Credentials ready for ${portal.shortName}: form can be auto-filled and submitted.`
      : `Credentials unlocked for ${portal.shortName}: ${clipboardLabel || 'User ID'} ready for instant paste; portal requires manual OTP/CAPTCHA/DSC completion.`,
    formSpec: portal.loginFormSpec,
  };
}

export interface AutoFillQueryableRoot {
  querySelector: (selector: string) => any;
}

export interface AutoFillFormOutcome {
  usernameFilled: boolean;
  passwordFilled: boolean;
  submitted: boolean;
  blockedReason?: string;
  matchedSelectors: {
    username?: string;
    password?: string;
    submit?: string;
  };
}

function setFormInputElementValue(el: any, value: string): void {
  if (!el) return;
  try {
    if (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      if (descriptor?.set) {
        descriptor.set.call(el, value);
      } else {
        el.value = value;
      }
    } else {
      el.value = value;
    }
    if (typeof el.dispatchEvent === 'function' && typeof Event === 'function') {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  } catch {
    el.value = value;
  }
}

export function applyCredentialAutoFillToForm(params: {
  root: AutoFillQueryableRoot | null | undefined;
  formSpec: PortalLoginFormSpec;
  loginId?: string;
  password?: string;
  allowAutoSubmit?: boolean;
}): AutoFillFormOutcome {
  const { root, formSpec, loginId, password, allowAutoSubmit = true } = params;
  const outcome: AutoFillFormOutcome = {
    usernameFilled: false,
    passwordFilled: false,
    submitted: false,
    matchedSelectors: {},
  };

  if (!root || typeof root.querySelector !== 'function') {
    outcome.blockedReason = 'Target login form container is unavailable.';
    return outcome;
  }

  const userEl = formSpec.usernameSelector ? root.querySelector(formSpec.usernameSelector) : null;
  if (userEl && loginId && loginId.trim()) {
    setFormInputElementValue(userEl, loginId.trim());
    outcome.usernameFilled = true;
    outcome.matchedSelectors.username = formSpec.usernameSelector;
  }

  const passEl = formSpec.passwordSelector ? root.querySelector(formSpec.passwordSelector) : null;
  if (passEl && password && password.trim()) {
    setFormInputElementValue(passEl, password.trim());
    outcome.passwordFilled = true;
    outcome.matchedSelectors.password = formSpec.passwordSelector;
  }

  if (!outcome.usernameFilled && !outcome.passwordFilled) {
    outcome.blockedReason = 'Could not match username or password form controls.';
    return outcome;
  }

  if (!allowAutoSubmit || !formSpec.autoSubmitAllowed || formSpec.requiresOtpOrCaptcha) {
    outcome.blockedReason = formSpec.requiresOtpOrCaptcha
      ? 'Auto-submit paused cleanly so user can complete OTP / CAPTCHA / DSC verification.'
      : 'Auto-submit disabled by policy.';
    return outcome;
  }

  const submitEl = formSpec.submitSelector ? root.querySelector(formSpec.submitSelector) : null;
  if (submitEl && typeof submitEl.click === 'function') {
    outcome.matchedSelectors.submit = formSpec.submitSelector;
    submitEl.click();
    outcome.submitted = true;
  } else {
    const formEl = typeof (userEl as any)?.closest === 'function' ? (userEl as any).closest('form') : null;
    if (formEl && typeof formEl.requestSubmit === 'function') {
      formEl.requestSubmit();
      outcome.submitted = true;
    } else if (formEl && typeof formEl.submit === 'function') {
      formEl.submit();
      outcome.submitted = true;
    } else {
      outcome.blockedReason = 'Submit button not found for auto-submit.';
    }
  }

  return outcome;
}

