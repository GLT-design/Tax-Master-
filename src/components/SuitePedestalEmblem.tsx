import React from 'react';
import { SuiteId } from '../types';
import { CA_MONOGRAM_GOLD_PATH } from '../config/suiteThemes';

export type EmblemSuiteKey =
  | Exclude<SuiteId, 'welcome'>
  | 'client_vault'
  | 'ai_workforce'
  | 'security_shield';

export interface SuiteVisualGlowSpec {
  key: EmblemSuiteKey;
  domainTag: string;
  commandCentreTitle: string;
  accentHex: string;
  secondaryHex: string;
  borderGlow: string;
  radialBg: string;
  badgeTextHex: string;
}

export const SUITE_GLOW_SPECS: Record<EmblemSuiteKey, SuiteVisualGlowSpec> = {
  gst: {
    key: 'gst',
    domainTag: 'INDIRECT TAX ENGINE',
    commandCentreTitle: 'GST Compliance Command Centre',
    accentHex: '#22D3EE',
    secondaryHex: '#087F8C',
    borderGlow: 'rgba(34, 211, 238, 0.36)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(34, 211, 238, 0.24) 0%, rgba(8, 127, 140, 0.08) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#67E8F9',
  },
  incometax: {
    key: 'incometax',
    domainTag: 'DIRECT TAX & ITR ENGINE',
    commandCentreTitle: 'Direct Tax Intelligence Centre',
    accentHex: '#A78BFA',
    secondaryHex: '#5745A5',
    borderGlow: 'rgba(167, 139, 250, 0.38)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(167, 139, 250, 0.26) 0%, rgba(87, 69, 165, 0.1) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#C4B5FD',
  },
  tds: {
    key: 'tds',
    domainTag: 'WITHHOLDING TAX & FORM 16',
    commandCentreTitle: 'TDS Compliance & Filing Centre',
    accentHex: '#FBBF24',
    secondaryHex: '#963D59',
    borderGlow: 'rgba(251, 191, 36, 0.36)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(251, 191, 36, 0.22) 0%, rgba(150, 61, 89, 0.12) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#FDE68A',
  },
  accounting: {
    key: 'accounting',
    domainTag: 'BOOKS & SCHEDULE III',
    commandCentreTitle: 'Financial Accounting & Banking Centre',
    accentHex: '#34D399',
    secondaryHex: '#16835B',
    borderGlow: 'rgba(52, 211, 153, 0.36)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(52, 211, 153, 0.24) 0%, rgba(22, 131, 91, 0.09) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#6EE7B7',
  },
  audit: {
    key: 'audit',
    domainTag: 'ASSURANCE & WORKING PAPERS',
    commandCentreTitle: 'Audit & Assurance Workspace',
    accentHex: '#60A5FA',
    secondaryHex: '#426A91',
    borderGlow: 'rgba(96, 165, 250, 0.38)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(96, 165, 250, 0.25) 0%, rgba(66, 106, 145, 0.1) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#93C5FD',
  },
  proformas: {
    key: 'proformas',
    domainTag: 'ICAI PROFORMA LIBRARY',
    commandCentreTitle: 'Statutory Proformas & Templates Centre',
    accentHex: '#E6C265',
    secondaryHex: '#174EA6',
    borderGlow: 'rgba(230, 194, 101, 0.36)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(230, 194, 101, 0.22) 0%, rgba(23, 78, 166, 0.1) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#F3E6C5',
  },
  payroll: {
    key: 'payroll',
    domainTag: 'PAYROLL & EMPLOYEE TDS',
    commandCentreTitle: 'HR & Payroll Compliance Centre',
    accentHex: '#2DD4BF',
    secondaryHex: '#268078',
    borderGlow: 'rgba(45, 212, 191, 0.36)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(45, 212, 191, 0.24) 0%, rgba(38, 128, 120, 0.1) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#5EEAD4',
  },
  banking: {
    key: 'banking',
    domainTag: 'BANKING & SMART BRS',
    commandCentreTitle: 'Financial Accounting & Banking Centre',
    accentHex: '#38BDF8',
    secondaryHex: '#0F766E',
    borderGlow: 'rgba(56, 189, 248, 0.36)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(56, 189, 248, 0.24) 0%, rgba(15, 118, 110, 0.1) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#7DD3FC',
  },
  mis: {
    key: 'mis',
    domainTag: 'PARTNER MIS & RATIOS',
    commandCentreTitle: 'Executive Practice MIS & Analytics Centre',
    accentHex: '#60A5FA',
    secondaryHex: '#174EA6',
    borderGlow: 'rgba(96, 165, 250, 0.38)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(96, 165, 250, 0.26) 0%, rgba(23, 78, 166, 0.1) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#BFDBFE',
  },
  global_tax: {
    key: 'global_tax',
    domainTag: 'DTAA & CROSS-BORDER TAX',
    commandCentreTitle: 'International Taxation & DTAA Centre',
    accentHex: '#38BDF8',
    secondaryHex: '#4F46E5',
    borderGlow: 'rgba(56, 189, 248, 0.38)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(56, 189, 248, 0.24) 0%, rgba(79, 70, 229, 0.12) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#A5F3FC',
  },
  company_tax: {
    key: 'company_tax',
    domainTag: 'CORPORATE LAW & MCA ROC',
    commandCentreTitle: 'Corporate Governance & ROC Centre',
    accentHex: '#C084FC',
    secondaryHex: '#6950A2',
    borderGlow: 'rgba(192, 132, 252, 0.38)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(192, 132, 252, 0.24) 0%, rgba(105, 80, 162, 0.12) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#E9D5FF',
  },
  client_vault: {
    key: 'client_vault',
    domainTag: 'CLIENT MASTER & VAULT',
    commandCentreTitle: 'Client Records & Document Governance Centre',
    accentHex: '#FBBF24',
    secondaryHex: '#B17A27',
    borderGlow: 'rgba(251, 191, 36, 0.4)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(251, 191, 36, 0.24) 0%, rgba(177, 122, 39, 0.12) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#FDE68A',
  },
  utilities: {
    key: 'utilities',
    domainTag: 'GOVERNANCE, VAULT & TOOLS',
    commandCentreTitle: 'System Administration & Practice Utilities Centre',
    accentHex: '#94A3B8',
    secondaryHex: '#46566E',
    borderGlow: 'rgba(148, 163, 184, 0.36)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(148, 163, 184, 0.22) 0%, rgba(70, 86, 110, 0.1) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#E2E8F0',
  },
  updates: {
    key: 'updates',
    domainTag: 'STATUTORY RULEBOOK FEED',
    commandCentreTitle: 'Statutory Rulebook & Update Centre',
    accentHex: '#FACC15',
    secondaryHex: '#174EA6',
    borderGlow: 'rgba(250, 204, 21, 0.35)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(250, 204, 21, 0.2) 0%, rgba(23, 78, 166, 0.12) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#FEF08A',
  },
  ai_workforce: {
    key: 'ai_workforce',
    domainTag: 'CA360 NEURAL COMMAND',
    commandCentreTitle: 'CA360 AI Workforce Command Centre',
    accentHex: '#F5D061',
    secondaryHex: '#174EA6',
    borderGlow: 'rgba(245, 208, 97, 0.42)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(245, 208, 97, 0.24) 0%, rgba(23, 78, 166, 0.16) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#FDE68A',
  },
  security_shield: {
    key: 'security_shield',
    domainTag: 'ZERO-TRUST ENTRY VAULT',
    commandCentreTitle: 'Zero-Trust Access Vault',
    accentHex: '#F5D061',
    secondaryHex: '#102B60',
    borderGlow: 'rgba(245, 208, 97, 0.42)',
    radialBg: 'radial-gradient(circle at 50% 34%, rgba(245, 208, 97, 0.24) 0%, rgba(16, 43, 96, 0.15) 48%, rgba(5, 12, 31, 0) 76%)',
    badgeTextHex: '#F3E6C5',
  },
};

export function getSuiteGlowSpec(
  suiteId: SuiteId | EmblemSuiteKey | string,
  subTab?: string
): SuiteVisualGlowSpec {
  if (suiteId === 'utilities' && subTab === 'vault') {
    return SUITE_GLOW_SPECS.client_vault;
  }
  if (suiteId in SUITE_GLOW_SPECS) {
    return SUITE_GLOW_SPECS[suiteId as EmblemSuiteKey];
  }
  return SUITE_GLOW_SPECS.utilities;
}

interface CaMonogramBadgeProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const CaMonogramBadge: React.FC<CaMonogramBadgeProps> = ({
  size = 'sm',
  className = '',
}) => {
  const dimClass =
    size === 'lg'
      ? 'w-14 h-14 p-1.5 rounded-2xl'
      : size === 'md'
      ? 'w-10 h-10 p-1 rounded-xl'
      : size === 'sm'
      ? 'w-8 h-8 p-1 rounded-lg'
      : 'w-6 h-6 p-0.5 rounded-md';

  return (
    <div
      className={`${dimClass} bg-white border border-[#D6B56D]/90 shadow-[0_4px_16px_rgba(214,181,109,0.3)] flex items-center justify-center overflow-hidden shrink-0 ${className}`}
    >
      <img
        src={CA_MONOGRAM_GOLD_PATH}
        alt="CA Gold Monogram"
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain object-center"
      />
    </div>
  );
};

interface SuitePedestalEmblemProps {
  suiteId: EmblemSuiteKey | SuiteId;
  subTab?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showPedestal?: boolean;
  showMonogramTag?: boolean;
  className?: string;
}

export const SuitePedestalEmblem: React.FC<SuitePedestalEmblemProps> = ({
  suiteId,
  subTab,
  size = 'md',
  showPedestal = true,
  showMonogramTag = false,
  className = '',
}) => {
  const spec = getSuiteGlowSpec(suiteId, subTab);
  const gradId = `pedestal-${spec.key}-${size}`;

  const sizeClass =
    size === 'xl'
      ? 'w-32 h-32'
      : size === 'lg'
      ? 'w-24 h-24'
      : size === 'md'
      ? 'w-20 h-20'
      : size === 'sm'
      ? 'w-12 h-12'
      : 'w-9 h-9';

  const renderGlyph = () => {
    switch (spec.key) {
      case 'gst':
        return (
          <g>
            {/* Glowing Outer Medallion */}
            <circle cx="50" cy="44" r="24" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2.2" />
            <circle cx="50" cy="44" r="19" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeDasharray="3 2" />
            <text
              x="50"
              y="49"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="14.5"
              fontWeight="900"
              fontFamily="system-ui, sans-serif"
              letterSpacing="0.5"
            >
              GST
            </text>
          </g>
        );
      case 'incometax':
        return (
          <g>
            {/* Yottaverse-style Luminous Shield + Rupee Badge */}
            <path
              d="M50 16 L73 26 V45 C73 60 62 71 50 76 C38 71 27 60 27 45 V26 Z"
              fill={`url(#${gradId}-core)`}
              stroke={spec.accentHex}
              strokeWidth="2.2"
            />
            <path
              d="M50 22 L67 29.5 V44 C67 55.5 59 64.5 50 68.5 C41 64.5 33 55.5 33 44 V29.5 Z"
              fill="rgba(255,255,255,0.08)"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
            />
            <text
              x="50"
              y="49"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="18"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
            >
              ₹
            </text>
            <text
              x="50"
              y="60"
              textAnchor="middle"
              fill={spec.badgeTextHex}
              fontSize="7.5"
              fontWeight="800"
              letterSpacing="1"
            >
              ITR
            </text>
          </g>
        );
      case 'tds':
        return (
          <g>
            {/* Stacked Golden Coins + TDS Ledger Seal (Option B & Deductly inspired) */}
            <ellipse cx="44" cy="60" rx="18" ry="6" fill="#B45309" stroke="#FCD34D" strokeWidth="1.3" />
            <ellipse cx="44" cy="52" rx="18" ry="6" fill="#D97706" stroke="#FDE68A" strokeWidth="1.3" />
            <ellipse cx="44" cy="44" rx="18" ry="6" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="1.5" />
            <rect x="52" y="25" width="22" height="30" rx="4" fill="#18121E" stroke={spec.accentHex} strokeWidth="1.6" />
            <rect x="55" y="29" width="16" height="6" rx="1.5" fill="rgba(251,191,36,0.22)" />
            <text x="63" y="45" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="900">
              TDS
            </text>
            <rect x="56" y="48" width="14" height="3" rx="1" fill={spec.accentHex} />
          </g>
        );
      case 'accounting':
        return (
          <g>
            {/* Classical Ledger / Bank Pillars */}
            <rect x="27" y="24" width="46" height="46" rx="10" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2" />
            <polygon points="50,30 68,39 32,39" fill="#FFFFFF" fillOpacity="0.92" />
            <rect x="36" y="42" width="5" height="16" rx="1.5" fill="#A7F3D0" />
            <rect x="47.5" y="42" width="5" height="16" rx="1.5" fill="#FFFFFF" />
            <rect x="59" y="42" width="5" height="16" rx="1.5" fill="#A7F3D0" />
            <rect x="32" y="60" width="36" height="4" rx="1.5" fill="#FFFFFF" />
          </g>
        );
      case 'audit':
        return (
          <g>
            {/* Assurance Shield + Magnifying Verification Lens */}
            <path
              d="M50 18 L72 27 V46 C72 60 62 70 50 75 C38 70 28 60 28 46 V27 Z"
              fill={`url(#${gradId}-core)`}
              stroke={spec.accentHex}
              strokeWidth="2.1"
            />
            <circle cx="48" cy="45" r="11" fill="rgba(7,18,45,0.65)" stroke="#FFFFFF" strokeWidth="2.2" />
            <line x1="56" y1="53" x2="64" y2="61" stroke={spec.accentHex} strokeWidth="3.2" strokeLinecap="round" />
            <polyline points="43,45 46.5,48.5 53.5,41.5" fill="none" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      case 'proformas':
        return (
          <g>
            {/* Layered Statutory Proforma Sheets + Gold Seal */}
            <rect x="33" y="21" width="36" height="44" rx="5" fill="#102B60" stroke="rgba(230,194,101,0.5)" strokeWidth="1.4" />
            <rect x="28" y="27" width="36" height="44" rx="5" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2" />
            <line x1="35" y1="36" x2="57" y2="36" stroke="#F3E6C5" strokeWidth="2" strokeLinecap="round" />
            <line x1="35" y1="44" x2="57" y2="44" stroke="rgba(255,255,255,0.6)" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="35" y1="52" x2="49" y2="52" stroke="rgba(255,255,255,0.45)" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="58" cy="59" r="7" fill="#E6C265" stroke="#FFFBEB" strokeWidth="1.2" />
          </g>
        );
      case 'payroll':
        return (
          <g>
            <rect x="26" y="23" width="48" height="46" rx="12" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2" />
            <circle cx="50" cy="39" r="7" fill="#FFFFFF" />
            <circle cx="37" cy="43" r="5" fill="#99F6E4" />
            <circle cx="63" cy="43" r="5" fill="#99F6E4" />
            <path d="M38 59 C38 51 62 51 62 59" fill="#FFFFFF" />
            <path d="M29 59 C29 53 39 53 39 59" fill="#99F6E4" opacity="0.8" />
            <path d="M61 59 C61 53 71 53 71 59" fill="#99F6E4" opacity="0.8" />
          </g>
        );
      case 'banking':
        return (
          <g>
            <rect x="24" y="28" width="52" height="36" rx="7" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2.1" />
            <rect x="24" y="36" width="52" height="7" fill="rgba(5,12,31,0.55)" />
            <rect x="31" y="49" width="14" height="7" rx="2" fill="#FDE68A" />
            <circle cx="63" cy="52" r="5" fill="#7DD3FC" fillOpacity="0.85" />
          </g>
        );
      case 'mis':
        return (
          <g>
            <rect x="25" y="23" width="50" height="46" rx="10" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2" />
            <rect x="34" y="49" width="7" height="13" rx="2" fill="#93C5FD" />
            <rect x="46.5" y="40" width="7" height="22" rx="2" fill="#FFFFFF" />
            <rect x="59" y="31" width="7" height="31" rx="2" fill="#FDE68A" />
          </g>
        );
      case 'global_tax':
        return (
          <g>
            <circle cx="50" cy="45" r="22" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2.2" />
            <ellipse cx="50" cy="45" rx="10" ry="22" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.5" />
            <line x1="28" y1="45" x2="72" y2="45" stroke="rgba(255,255,255,0.65)" strokeWidth="1.5" />
            <path d="M32 35 Q50 40 68 35" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.2" />
            <path d="M32 55 Q50 50 68 55" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.2" />
          </g>
        );
      case 'company_tax':
        return (
          <g>
            <rect x="26" y="22" width="48" height="48" rx="11" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2" />
            <path d="M34 38 L50 28 L66 38 Z" fill="#FFFFFF" />
            <rect x="36" y="40" width="28" height="21" rx="2" fill="rgba(255,255,255,0.16)" stroke="#FFFFFF" strokeWidth="1.4" />
            <line x1="43" y1="40" x2="43" y2="61" stroke="#FFFFFF" strokeWidth="1.8" />
            <line x1="50" y1="40" x2="50" y2="61" stroke="#FFFFFF" strokeWidth="1.8" />
            <line x1="57" y1="40" x2="57" y2="61" stroke="#FFFFFF" strokeWidth="1.8" />
          </g>
        );
      case 'client_vault':
        return (
          <g>
            {/* Yottaverse Rentory-style Glowing Folder Stack */}
            <rect x="33" y="24" width="38" height="32" rx="4" fill="#132A4A" stroke="rgba(251,191,36,0.45)" strokeWidth="1.3" />
            <rect x="29" y="29" width="38" height="32" rx="4" fill="#1B3A63" stroke="rgba(251,191,36,0.65)" strokeWidth="1.4" />
            <path d="M25 36 H41 L45 40 H67 V66 H25 Z" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2.1" strokeLinejoin="round" />
            <circle cx="46" cy="52" r="5" fill="#091A38" stroke="#FEF3C7" strokeWidth="1.3" />
          </g>
        );
      case 'utilities':
        return (
          <g>
            <circle cx="50" cy="45" r="22" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2" />
            <circle cx="50" cy="45" r="10" fill="#0F172A" stroke="#E2E8F0" strokeWidth="3.5" strokeDasharray="5 3" />
            <circle cx="50" cy="45" r="4.5" fill={spec.accentHex} />
          </g>
        );
      case 'updates':
        return (
          <g>
            <polygon points="50,18 72,33 65,64 35,64 28,33" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2.1" />
            <polyline points="41,45 47,51 60,37" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      case 'ai_workforce':
        return (
          <g>
            <polygon points="50,17 72,30 72,56 50,69 28,56 28,30" fill={`url(#${gradId}-core)`} stroke={spec.accentHex} strokeWidth="2.2" />
            <circle cx="50" cy="43" r="10" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
            <circle cx="50" cy="43" r="4" fill="#F5D061" />
            <line x1="50" y1="24" x2="50" y2="33" stroke="#F5D061" strokeWidth="1.8" />
            <line x1="50" y1="53" x2="50" y2="62" stroke="#F5D061" strokeWidth="1.8" />
            <line x1="33" y1="43" x2="40" y2="43" stroke="#F5D061" strokeWidth="1.8" />
            <line x1="60" y1="43" x2="67" y2="43" stroke="#F5D061" strokeWidth="1.8" />
          </g>
        );
      case 'security_shield':
      default:
        return (
          <g>
            <path
              d="M50 14 L76 24 V46 C76 62 64 74 50 80 C36 74 24 62 24 46 V24 Z"
              fill={`url(#${gradId}-core)`}
              stroke="#FCE79C"
              strokeWidth="2.4"
            />
            <circle cx="50" cy="41" r="6.5" fill="#091A38" />
            <polygon points="46,45 54,45 56,59 44,59" fill="#091A38" />
          </g>
        );
    }
  };

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 select-none ${sizeClass} ${className}`}>
      <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={`${gradId}-core`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={spec.accentHex} stopOpacity="0.95" />
            <stop offset="100%" stopColor={spec.secondaryHex} stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id={`${gradId}-base`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#081228" />
            <stop offset="50%" stopColor="#162B5A" />
            <stop offset="100%" stopColor="#081228" />
          </linearGradient>
          <filter id={`${gradId}-glow`} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="4" stdDeviation="4.5" floodColor={spec.accentHex} floodOpacity="0.45" />
          </filter>
        </defs>

        {showPedestal && (
          <g>
            {/* Glowing Halo Ellipse */}
            <ellipse cx="50" cy="79" rx="34" ry="8" fill={spec.accentHex} fillOpacity="0.18" />
            {/* 3D Beveled Pedestal Platform (Yottaverse Style) */}
            <polygon
              points="18,77 50,67 82,77 50,87"
              fill={`url(#${gradId}-base)`}
              stroke={spec.accentHex}
              strokeOpacity="0.55"
              strokeWidth="1.2"
            />
            <polygon points="18,77 50,87 50,92 18,82" fill="#060D20" stroke="rgba(255,255,255,0.12)" strokeWidth="0.7" />
            <polygon points="82,77 50,87 50,92 82,82" fill="#0B1938" stroke="rgba(255,255,255,0.12)" strokeWidth="0.7" />
          </g>
        )}

        <g filter={`url(#${gradId}-glow)`}>{renderGlyph()}</g>
      </svg>

      {showMonogramTag && (
        <div className="absolute -bottom-1 -right-1">
          <CaMonogramBadge size="xs" />
        </div>
      )}
    </div>
  );
};
