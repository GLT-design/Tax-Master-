import { SuiteId } from '../types';

/**
 * Mandatory Existing CA Logo Asset Paths (Preserved Unchanged)
 */
export const CA_LOGO_PRIMARY_PATH = '/assets/aistudio/image_1_1b6305d3.jpg';
export const CA_LOGO_LOCK_PATH = '/assets/aistudio/image_2_cbf667d6.jpg';
export const CA_RECEPTION_IMG_PATH = '/assets/aistudio/image_3_a134ef5f.jpg';
export const CA_MONOGRAM_GOLD_PATH = '/assets/aistudio/CA_monogram_logo_vector_design_66ae5f58.jpg';

/**
 * Unified Corporate Brand Identity Colour System — TAXMASTER PRO PRACTICE HUB
 */
export const BRAND_PALETTE = {
  deepRoyalBlue: '#102B60',
  midnightNavy: '#091A38',
  royalBlue: '#174EA6',
  white: '#FFFFFF',
  champagneGold: '#D6B56D',
  lightChampagne: '#F3E6C5',
  platinumSilver: '#DCE3EC',
  softBackground: '#F4F7FC',
  mainText: '#18243A',
} as const;

export type SuiteThemeId =
  | 'welcome'
  | 'gst'
  | 'incometax'
  | 'tds'
  | 'accounting'
  | 'audit'
  | 'company_tax'
  | 'payroll'
  | 'client_vault'
  | 'utilities'
  | 'ai_workforce';

export interface SuiteColorTheme {
  id: SuiteThemeId;
  suiteDisplayTitle: string;
  primary: string;
  primaryHover: string;
  secondary: string;
  tintBg: string;
  tintBorder: string;
  badgeBg: string;
  badgeText: string;
  heroFrom: string;
  heroTo: string;
  chartAccent1: string;
  chartAccent2: string;
  chartAccent3: string;
}

export const SUITE_THEMES: Record<SuiteThemeId, SuiteColorTheme> = {
  welcome: {
    id: 'welcome',
    suiteDisplayTitle: 'Executive Practice Hub',
    primary: BRAND_PALETTE.deepRoyalBlue,
    primaryHover: BRAND_PALETTE.royalBlue,
    secondary: BRAND_PALETTE.champagneGold,
    tintBg: BRAND_PALETTE.softBackground,
    tintBorder: BRAND_PALETTE.platinumSilver,
    badgeBg: BRAND_PALETTE.lightChampagne,
    badgeText: BRAND_PALETTE.midnightNavy,
    heroFrom: BRAND_PALETTE.midnightNavy,
    heroTo: BRAND_PALETTE.deepRoyalBlue,
    chartAccent1: BRAND_PALETTE.deepRoyalBlue,
    chartAccent2: BRAND_PALETTE.royalBlue,
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  ai_workforce: {
    id: 'ai_workforce',
    suiteDisplayTitle: 'CA360 AI Workforce',
    primary: BRAND_PALETTE.royalBlue,
    primaryHover: BRAND_PALETTE.deepRoyalBlue,
    secondary: BRAND_PALETTE.champagneGold,
    tintBg: '#EEF4FF',
    tintBorder: '#C7D7F4',
    badgeBg: BRAND_PALETTE.lightChampagne,
    badgeText: BRAND_PALETTE.midnightNavy,
    heroFrom: BRAND_PALETTE.midnightNavy,
    heroTo: BRAND_PALETTE.royalBlue,
    chartAccent1: BRAND_PALETTE.royalBlue,
    chartAccent2: BRAND_PALETTE.deepRoyalBlue,
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 1. GST Suite — Emerald Teal (#087F8C / #48B8B1)
  gst: {
    id: 'gst',
    suiteDisplayTitle: 'GST & Indirect Tax Suite',
    primary: '#087F8C',
    primaryHover: '#066671',
    secondary: '#48B8B1',
    tintBg: '#EDF8F9',
    tintBorder: '#BCE5E8',
    badgeBg: '#E1F5F6',
    badgeText: '#065A63',
    heroFrom: '#064E57',
    heroTo: '#087F8C',
    chartAccent1: '#087F8C',
    chartAccent2: '#48B8B1',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 2. Income Tax Suite — Royal Indigo (#5745A5 / #A99AE1)
  incometax: {
    id: 'incometax',
    suiteDisplayTitle: 'Income Tax & Return Filing Suite',
    primary: '#5745A5',
    primaryHover: '#46368A',
    secondary: '#A99AE1',
    tintBg: '#F3F1FC',
    tintBorder: '#D8D1F5',
    badgeBg: '#EBE7FA',
    badgeText: '#3F307E',
    heroFrom: '#36296D',
    heroTo: '#5745A5',
    chartAccent1: '#5745A5',
    chartAccent2: '#A99AE1',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 3. TDS & TCS Suite — Rich Crimson Plum (#963D59 / #D58A9E)
  tds: {
    id: 'tds',
    suiteDisplayTitle: 'TDS & TCS Suite',
    primary: '#963D59',
    primaryHover: '#7B3048',
    secondary: '#D58A9E',
    tintBg: '#FBF2F5',
    tintBorder: '#EED0D9',
    badgeBg: '#F7E5EB',
    badgeText: '#722B42',
    heroFrom: '#5E2236',
    heroTo: '#963D59',
    chartAccent1: '#963D59',
    chartAccent2: '#D58A9E',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 4. Accounting & Banking Suite — Forest Green (#16835B / #83C9A6)
  accounting: {
    id: 'accounting',
    suiteDisplayTitle: 'Accounting, Books & Banking Suite',
    primary: '#16835B',
    primaryHover: '#116848',
    secondary: '#83C9A6',
    tintBg: '#EEF9F4',
    tintBorder: '#C5E8D7',
    badgeBg: '#E2F5EC',
    badgeText: '#0E5B3E',
    heroFrom: '#0C4F36',
    heroTo: '#16835B',
    chartAccent1: '#16835B',
    chartAccent2: '#83C9A6',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 5. Audit Suite — Steel Slate Blue (#426A91 / #9DB8D2)
  audit: {
    id: 'audit',
    suiteDisplayTitle: 'Audit, Assurance & Working Papers Suite',
    primary: '#426A91',
    primaryHover: '#345576',
    secondary: '#9DB8D2',
    tintBg: '#F1F5FA',
    tintBorder: '#CEDCEB',
    badgeBg: '#E6EEF6',
    badgeText: '#2A4865',
    heroFrom: '#26415C',
    heroTo: '#426A91',
    chartAccent1: '#426A91',
    chartAccent2: '#9DB8D2',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 6. Company & ROC Suite — Imperial Violet (#6950A2 / #B2A2D8)
  company_tax: {
    id: 'company_tax',
    suiteDisplayTitle: 'Company Law, Corporate Tax & ROC Suite',
    primary: '#6950A2',
    primaryHover: '#553F86',
    secondary: '#B2A2D8',
    tintBg: '#F5F2FB',
    tintBorder: '#DDD5F2',
    badgeBg: '#ECE7F8',
    badgeText: '#493576',
    heroFrom: '#3E2D67',
    heroTo: '#6950A2',
    chartAccent1: '#6950A2',
    chartAccent2: '#B2A2D8',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 7. Payroll Suite — Teal Mint (#268078 / #8AC8B6)
  payroll: {
    id: 'payroll',
    suiteDisplayTitle: 'Payroll, Attendance & HR Suite',
    primary: '#268078',
    primaryHover: '#1D6660',
    secondary: '#8AC8B6',
    tintBg: '#EEF8F7',
    tintBorder: '#C2E6DE',
    badgeBg: '#E1F3F0',
    badgeText: '#17544F',
    heroFrom: '#144D48',
    heroTo: '#268078',
    chartAccent1: '#268078',
    chartAccent2: '#8AC8B6',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
  // 8. Client Document Vault — Amber Gold (#B17A27 / #E5C88C)
  client_vault: {
    id: 'client_vault',
    suiteDisplayTitle: 'Client Master & Document Vault Suite',
    primary: '#B17A27',
    primaryHover: '#8F611D',
    secondary: '#E5C88C',
    tintBg: '#FCF7EC',
    tintBorder: '#F0DEC0',
    badgeBg: '#F9EFD8',
    badgeText: '#754F14',
    heroFrom: '#6D4912',
    heroTo: '#B17A27',
    chartAccent1: '#B17A27',
    chartAccent2: '#E5C88C',
    chartAccent3: BRAND_PALETTE.deepRoyalBlue,
  },
  // 9. Utilities & Practice Administration — Slate Graphite (#46566E / #AEB9C8)
  utilities: {
    id: 'utilities',
    suiteDisplayTitle: 'Utilities & Practice Administration Suite',
    primary: '#46566E',
    primaryHover: '#364357',
    secondary: '#AEB9C8',
    tintBg: '#F3F5F8',
    tintBorder: '#D4DBE4',
    badgeBg: '#E8ECF2',
    badgeText: '#2F3B4D',
    heroFrom: '#293445',
    heroTo: '#46566E',
    chartAccent1: '#46566E',
    chartAccent2: '#AEB9C8',
    chartAccent3: BRAND_PALETTE.champagneGold,
  },
};

export function getSuiteTheme(suiteId: SuiteId | string, subTab?: string): SuiteColorTheme {
  switch (suiteId) {
    case 'gst':
      return SUITE_THEMES.gst;
    case 'incometax':
    case 'global_tax':
      return SUITE_THEMES.incometax;
    case 'tds':
      return SUITE_THEMES.tds;
    case 'accounting':
    case 'banking':
      return SUITE_THEMES.accounting;
    case 'audit':
    case 'proformas':
      return SUITE_THEMES.audit;
    case 'company_tax':
      return SUITE_THEMES.company_tax;
    case 'payroll':
      return SUITE_THEMES.payroll;
    case 'utilities':
      if (subTab && ['vault', 'clients', 'bookmark_nav'].includes(subTab)) {
        return SUITE_THEMES.client_vault;
      }
      return SUITE_THEMES.utilities;
    case 'updates':
    case 'mis':
      return SUITE_THEMES.utilities;
    default:
      return SUITE_THEMES.welcome;
  }
}

export const TDS_STATUTORY_FORM_TITLES: Record<'24Q' | '26Q' | '27Q' | '27EQ', string> = {
  '24Q': 'Form 138 (24Q) · Salary TDS',
  '26Q': 'Form 140 (26Q) · Non-Salary Domestic TDS',
  '27Q': 'Form 144 (27Q) · Non-Resident Payments TDS',
  '27EQ': 'Form 143 (27EQ) · Tax Collected at Source (TCS)',
};
