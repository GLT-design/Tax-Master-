import { BankCategory, BankStatementLine } from '../types';
import { assertSafeHttpsUrl } from './govPortalDirectory';

export interface IndianBankSpec {
  id: string;
  bankName: string;
  shortCode: string;
  category: BankCategory;
  retailUrl: string;
  corporateUrl: string;
  ifscPrefixes: string[];
  statementFormats: Array<'PDF' | 'CSV' | 'Excel (.xls/.xlsx)' | 'MT940'>;
  retailDownloadGuide: string[];
  corporateDownloadGuide: string[];
}

export const INDIAN_BANK_DIRECTORY: IndianBankSpec[] = [
  /* ---------- 12 PUBLIC SECTOR BANKS ---------- */
  {
    id: 'sbi',
    bankName: 'State Bank of India',
    shortCode: 'SBI',
    category: 'Public Sector',
    retailUrl: 'https://retail.onlinesbi.sbi/',
    corporateUrl: 'https://corp.onlinesbi.sbi/',
    ifscPrefixes: ['SBIN'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)', 'MT940'],
    retailDownloadGuide: ['Login > My Accounts & Profile > Account Statement', 'Select By Date Range -> View / Download Excel or PDF'],
    corporateDownloadGuide: ['Login (YONO Business / Corporate SBI) > Accounts > Account Statement', 'Select Custom Period -> Export Excel (.xls) or Signed PDF'],
  },
  {
    id: 'pnb',
    bankName: 'Punjab National Bank',
    shortCode: 'PNB',
    category: 'Public Sector',
    retailUrl: 'https://ibanking.pnb.bank.in/',
    corporateUrl: 'https://pnb.bank.in/',
    ifscPrefixes: ['PUNB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Login > Manage Accounts > Account Statement > Download Excel/PDF'],
    corporateDownloadGuide: ['Login Corporate Portal > Transaction Inquiry > Export CSV/XLS'],
  },
  {
    id: 'bob',
    bankName: 'Bank of Baroda',
    shortCode: 'BOB',
    category: 'Public Sector',
    retailUrl: 'https://www.bobibanking.com/',
    corporateUrl: 'https://www.bobibanking.com/',
    ifscPrefixes: ['BARB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Baroda Connect > Operative Accounts > Account Statement > Download XLS/PDF'],
    corporateDownloadGuide: ['Corporate NetBanking > Statement > Full Financial Year CSV/PDF'],
  },
  {
    id: 'canara',
    bankName: 'Canara Bank',
    shortCode: 'CANARA',
    category: 'Public Sector',
    retailUrl: 'https://www.canarabank.bank.in/',
    corporateUrl: 'https://www.canarabank.bank.in/',
    ifscPrefixes: ['CNRB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Accounts > Account Statement > Date Range > Export XLS/CSV/PDF'],
    corporateDownloadGuide: ['Corporate Login > Reports > Detailed Statement Download'],
  },
  {
    id: 'union',
    bankName: 'Union Bank of India',
    shortCode: 'UBI',
    category: 'Public Sector',
    retailUrl: 'https://unionbankonline.bank.in/',
    corporateUrl: 'https://unionbankonline.bank.in/',
    ifscPrefixes: ['UBIN'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Accounts > View Statement > Select Dates > Download CSV/PDF'],
    corporateDownloadGuide: ['Corporate Login > Account Summary > Detailed Statement Download'],
  },
  {
    id: 'boi',
    bankName: 'Bank of India',
    shortCode: 'BOI',
    category: 'Public Sector',
    retailUrl: 'https://bankofindia.bank.in/',
    corporateUrl: 'https://bankofindia.bank.in/',
    ifscPrefixes: ['BKID'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['StarConnect > Accounts > Transaction History > Download XLS/PDF'],
    corporateDownloadGuide: ['Corporate StarConnect > Bulk Statement Export'],
  },
  {
    id: 'indian',
    bankName: 'Indian Bank',
    shortCode: 'INDB',
    category: 'Public Sector',
    retailUrl: 'https://www.indianbank.bank.in/',
    corporateUrl: 'https://www.indianbank.bank.in/',
    ifscPrefixes: ['IDIB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Accounts > Statement of Account > Download CSV/XLS/PDF'],
    corporateDownloadGuide: ['Corporate NetBanking > Statements > Export Period'],
  },
  {
    id: 'cbi',
    bankName: 'Central Bank of India',
    shortCode: 'CBI',
    category: 'Public Sector',
    retailUrl: 'https://www.centralbank.net.in/',
    corporateUrl: 'https://www.centralbank.net.in/',
    ifscPrefixes: ['CBIN'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Accounts > Account Statement > Export PDF/XLS'],
    corporateDownloadGuide: ['Corporate e-Banking > Account Statements > Download'],
  },
  {
    id: 'iob',
    bankName: 'Indian Overseas Bank',
    shortCode: 'IOB',
    category: 'Public Sector',
    retailUrl: 'https://www.iobnet.co.in/',
    corporateUrl: 'https://www.iobnet.co.in/',
    ifscPrefixes: ['IOBA'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Account Details > Statement > Download CSV/PDF'],
    corporateDownloadGuide: ['IOB Corporate > Statement Reports > Download'],
  },
  {
    id: 'uco',
    bankName: 'UCO Bank',
    shortCode: 'UCO',
    category: 'Public Sector',
    retailUrl: 'https://www.ucoebanking.com/',
    corporateUrl: 'https://www.ucoebanking.com/',
    ifscPrefixes: ['UCBA'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Accounts > Detailed Statement > Export PDF/Excel'],
    corporateDownloadGuide: ['Corporate Banking > Statement Export'],
  },
  {
    id: 'bom',
    bankName: 'Bank of Maharashtra',
    shortCode: 'BOM',
    category: 'Public Sector',
    retailUrl: 'https://www.bankofmaharashtra.bank.in/',
    corporateUrl: 'https://www.bankofmaharashtra.bank.in/',
    ifscPrefixes: ['MAHB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['MahaConnect > Accounts > Download Statement XLS/PDF'],
    corporateDownloadGuide: ['Corporate MahaConnect > Period Statement'],
  },
  {
    id: 'psb',
    bankName: 'Punjab & Sind Bank',
    shortCode: 'PSB',
    category: 'Public Sector',
    retailUrl: 'https://www.psbonline.in/',
    corporateUrl: 'https://www.psbonline.in/',
    ifscPrefixes: ['PSIB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['PSB Online > Accounts > Statement Download'],
    corporateDownloadGuide: ['Corporate Portal > Account Statement Download'],
  },

  /* ---------- PRIVATE SECTOR BANKS ---------- */
  {
    id: 'hdfc',
    bankName: 'HDFC Bank',
    shortCode: 'HDFC',
    category: 'Private Sector',
    retailUrl: 'https://now.hdfc.bank.in/retail-app/',
    corporateUrl: 'https://www.hdfc.bank.in/',
    ifscPrefixes: ['HDFC'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)', 'MT940'],
    retailDownloadGuide: ['NetBanking > Accounts > Enquire > Download Historical Statement (Excel / Delimited / PDF)'],
    corporateDownloadGuide: ['ENet / CBX Portal > Accounts > Statement Download (XLS / CSV / MT940 / PDF)'],
  },
  {
    id: 'icici',
    bankName: 'ICICI Bank',
    shortCode: 'ICICI',
    category: 'Private Sector',
    retailUrl: 'https://infinity.icicibank.com/',
    corporateUrl: 'https://cibnext.icici.bank.in/',
    ifscPrefixes: ['ICIC'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)', 'MT940'],
    retailDownloadGuide: ['Bank Accounts > Detailed Statement > Select Financial Year -> Download XLS/CSV/PDF'],
    corporateDownloadGuide: ['CIB Connected Banking > Accounts > Detailed Statement -> Excel / CSV / Signed PDF'],
  },
  {
    id: 'axis',
    bankName: 'Axis Bank',
    shortCode: 'AXIS',
    category: 'Private Sector',
    retailUrl: 'https://omni.axis.bank.in/',
    corporateUrl: 'https://nfc.axis.bank.in/pre-login-interim',
    ifscPrefixes: ['UTIB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)', 'MT940'],
    retailDownloadGuide: ['Accounts > Account Statement > Download Format: Excel / CSV / PDF'],
    corporateDownloadGuide: ['Corporate iBanking > Account Services > Download Statement (.xlsx / .csv / PDF)'],
  },
  {
    id: 'kotak',
    bankName: 'Kotak Mahindra Bank',
    shortCode: 'KOTAK',
    category: 'Private Sector',
    retailUrl: 'https://netbanking.kotak.bank.in/knb2/',
    corporateUrl: 'https://fyn.kotak.bank.in/customer/portal/',
    ifscPrefixes: ['KKBK'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)', 'MT940'],
    retailDownloadGuide: ['Banking > Account Statements > Select Date Range -> Download CSV / Excel / PDF'],
    corporateDownloadGuide: ['Kotak fyn Corporate > Statements > Bulk Export CSV/XLSX/PDF'],
  },
  {
    id: 'idfc',
    bankName: 'IDFC FIRST Bank',
    shortCode: 'IDFC',
    category: 'Private Sector',
    retailUrl: 'https://my.idfcfirst.bank.in/',
    corporateUrl: 'https://www.idfcfirst.bank.in/',
    ifscPrefixes: ['IDFB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Accounts > View Statement > Export Excel / CSV / PDF'],
    corporateDownloadGuide: ['Beyond Banking Corporate > Statements > Download'],
  },
  {
    id: 'indusind',
    bankName: 'IndusInd Bank',
    shortCode: 'INDUSIND',
    category: 'Private Sector',
    retailUrl: 'https://indusnet.indusind.com/',
    corporateUrl: 'https://indusdirect.indusind.bank.in/',
    ifscPrefixes: ['INDB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['IndusNet > Accounts > Statement > Export CSV / XLS / PDF'],
    corporateDownloadGuide: ['IndusDirect > Reports > Detailed Statement Download'],
  },
  {
    id: 'federal',
    bankName: 'Federal Bank',
    shortCode: 'FED',
    category: 'Private Sector',
    retailUrl: 'https://www.fednetbank.com/',
    corporateUrl: 'https://www.fednetbank.com/',
    ifscPrefixes: ['FDRL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['FedNet > Accounts > Account Statement > Export CSV / XLS / PDF'],
    corporateDownloadGuide: ['FedNet Corporate > Reports > Download Statement'],
  },
  {
    id: 'yes',
    bankName: 'Yes Bank',
    shortCode: 'YES',
    category: 'Private Sector',
    retailUrl: 'https://www.yes.bank.in/',
    corporateUrl: 'https://www.yes.bank.in/',
    ifscPrefixes: ['YESB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['YES Online > Accounts > Account Statement > Download Excel/PDF'],
    corporateDownloadGuide: ['YES Transact > Statements > Download CSV/XLS'],
  },
  {
    id: 'rbl',
    bankName: 'RBL Bank',
    shortCode: 'RBL',
    category: 'Private Sector',
    retailUrl: 'https://online.rbl.bank.in/',
    corporateUrl: 'https://www.rbl.bank.in/',
    ifscPrefixes: ['RATN'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['MoBank / NetBanking > Statements > Export CSV/PDF'],
    corporateDownloadGuide: ['RBL CIB > Statements > Period Export'],
  },
  {
    id: 'sib',
    bankName: 'South Indian Bank',
    shortCode: 'SIB',
    category: 'Private Sector',
    retailUrl: 'https://sibernet.southindianbank.com/',
    corporateUrl: 'https://sibernet.southindianbank.com/',
    ifscPrefixes: ['SIBL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['SIBerNet > Accounts > Statement of Account > Download'],
    corporateDownloadGuide: ['Corporate SIBerNet > Statement Download'],
  },
  {
    id: 'cub',
    bankName: 'City Union Bank',
    shortCode: 'CUB',
    category: 'Private Sector',
    retailUrl: 'https://www.cityunionbank.bank.in/',
    corporateUrl: 'https://www.cityunionbank.bank.in/',
    ifscPrefixes: ['CIUB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['CUB NetBanking > Accounts > Account Statement > Export'],
    corporateDownloadGuide: ['Corporate NetBanking > Reports > Export CSV/PDF'],
  },
  {
    id: 'kvb',
    bankName: 'Karur Vysya Bank',
    shortCode: 'KVB',
    category: 'Private Sector',
    retailUrl: 'https://www.kvb.bank.in/',
    corporateUrl: 'https://www.kvb.bank.in/',
    ifscPrefixes: ['KVBL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['KVB NetBanking > Accounts > Statement > Export Excel/PDF'],
    corporateDownloadGuide: ['KVB Corporate > Statement Download'],
  },
  {
    id: 'karnataka',
    bankName: 'Karnataka Bank',
    shortCode: 'KBL',
    category: 'Private Sector',
    retailUrl: 'https://www.karnatakabank.bank.in/',
    corporateUrl: 'https://www.karnatakabank.bank.in/',
    ifscPrefixes: ['KARB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['MoneyClick > Accounts > Download Statement'],
    corporateDownloadGuide: ['Corporate MoneyClick > Statements'],
  },
  {
    id: 'dcb',
    bankName: 'DCB Bank',
    shortCode: 'DCB',
    category: 'Private Sector',
    retailUrl: 'https://www.dcb.bank.in/',
    corporateUrl: 'https://www.dcb.bank.in/',
    ifscPrefixes: ['DCBL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['DCB Personal > Statements > Export CSV/PDF'],
    corporateDownloadGuide: ['DCB Business > Statement Download'],
  },
  {
    id: 'bandhan',
    bankName: 'Bandhan Bank',
    shortCode: 'BANDHAN',
    category: 'Private Sector',
    retailUrl: 'https://netbanking.bandhan.bank.in/',
    corporateUrl: 'https://corporate.bandhan.bank.in/Corporatebanking/prelogin',
    ifscPrefixes: ['BDBL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Bandhan NetBanking > Account Statement > Download'],
    corporateDownloadGuide: ['Corporate Banking > Statements > Download'],
  },
  {
    id: 'csb',
    bankName: 'CSB Bank',
    shortCode: 'CSB',
    category: 'Private Sector',
    retailUrl: 'https://netbanking.csb.bank.in/',
    corporateUrl: 'https://netbanking.csb.bank.in/',
    ifscPrefixes: ['CSBK'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['CSBNet > Accounts > Detailed Statement'],
    corporateDownloadGuide: ['CSB Corporate > Statement Export'],
  },
  {
    id: 'tmb',
    bankName: 'Tamilnad Mercantile Bank',
    shortCode: 'TMB',
    category: 'Private Sector',
    retailUrl: 'https://www.tmbnet.in/',
    corporateUrl: 'https://www.tmbnet.in/',
    ifscPrefixes: ['TMBL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['TMB Net > Statement > Export CSV/PDF'],
    corporateDownloadGuide: ['TMB Corporate > Statement Download'],
  },
  {
    id: 'dhanlaxmi',
    bankName: 'Dhanlaxmi Bank',
    shortCode: 'DHAN',
    category: 'Private Sector',
    retailUrl: 'https://www.dhanbank.com/',
    corporateUrl: 'https://www.dhanbank.com/',
    ifscPrefixes: ['DLXB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['DhanNet > Accounts > Statement Export'],
    corporateDownloadGuide: ['Dhan Corporate > Account Statement'],
  },
  {
    id: 'au_sfb',
    bankName: 'AU Small Finance Bank',
    shortCode: 'AUBANK',
    category: 'Private Sector',
    retailUrl: 'https://netbanking.au.bank.in/',
    corporateUrl: 'https://www.au.bank.in/',
    ifscPrefixes: ['AUBL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['AU0101 > Accounts > Account Statement > Excel/PDF'],
    corporateDownloadGuide: ['AU Corporate > Statements > Download'],
  },

  /* ---------- SMALL FINANCE / PAYMENTS / COOPERATIVE / RRB ---------- */
  {
    id: 'equitas_sfb',
    bankName: 'Equitas Small Finance Bank',
    shortCode: 'EQUITAS',
    category: 'Small Finance & Payments',
    retailUrl: 'https://inet.equitasbank.com/',
    corporateUrl: 'https://inet.equitasbank.com/',
    ifscPrefixes: ['ESFB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Equitas Internet Banking > Accounts > Download Statement'],
    corporateDownloadGuide: ['Equitas Business > Statement Export'],
  },
  {
    id: 'ujjivan_sfb',
    bankName: 'Ujjivan Small Finance Bank',
    shortCode: 'UJJIVAN',
    category: 'Small Finance & Payments',
    retailUrl: 'https://www.ujjivansfb.bank.in/',
    corporateUrl: 'https://www.ujjivansfb.bank.in/',
    ifscPrefixes: ['UJVN'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Ujjivan NetBanking > Statement > Export CSV/PDF'],
    corporateDownloadGuide: ['Corporate Portal > Download Statement'],
  },
  {
    id: 'ippb',
    bankName: 'India Post Payments Bank',
    shortCode: 'IPPB',
    category: 'Small Finance & Payments',
    retailUrl: 'https://ippbonline.bank.in/',
    corporateUrl: 'https://ippbonline.bank.in/',
    ifscPrefixes: ['IPOS'],
    statementFormats: ['PDF', 'CSV'],
    retailDownloadGuide: ['IPPB Mobile App / Online > Mini Statement / Email Statement PDF'],
    corporateDownloadGuide: ['Merchant / Business Portal > Settlement Statement Download'],
  },
  {
    id: 'saraswat',
    bankName: 'Saraswat Co-operative Bank',
    shortCode: 'SARASWAT',
    category: 'Cooperative & RRB',
    retailUrl: 'https://www.saraswatbank.com/',
    corporateUrl: 'https://www.saraswatbank.com/',
    ifscPrefixes: ['SRCB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['GoMo / NetBanking > Account Statement > Download XLS/PDF'],
    corporateDownloadGuide: ['Corporate e-Banking > Account Statements'],
  },
  {
    id: 'cosmos',
    bankName: 'Cosmos Co-operative Bank',
    shortCode: 'COSMOS',
    category: 'Cooperative & RRB',
    retailUrl: 'https://www.cosmosbank.com/',
    corporateUrl: 'https://www.cosmosbank.com/',
    ifscPrefixes: ['COSB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['Cosmos e-Banking > Statement > Export Excel/PDF'],
    corporateDownloadGuide: ['Corporate Banking > Statement Export'],
  },
  {
    id: 'svc',
    bankName: 'SVC Co-operative Bank',
    shortCode: 'SVC',
    category: 'Cooperative & RRB',
    retailUrl: 'https://www.svcbank.com/',
    corporateUrl: 'https://www.svcbank.com/',
    ifscPrefixes: ['SVCB'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['SVC Net > Accounts > Statement > Export'],
    corporateDownloadGuide: ['SVC Corporate > Download Statement'],
  },
  {
    id: 'idbi',
    bankName: 'IDBI Bank',
    shortCode: 'IDBI',
    category: 'Private Sector',
    retailUrl: 'https://inet.idbibank.co.in/',
    corporateUrl: 'https://inet.idbibank.co.in/',
    ifscPrefixes: ['IBKL'],
    statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
    retailDownloadGuide: ['IDBI NetBanking > Account Summary > Detailed Statement'],
    corporateDownloadGuide: ['Corporate iNet > Statements > Export Period'],
  },
];

export const ACCOUNT_AGGREGATOR_FIPS: Array<{ fipId: string; fipName: string; category: string }> = [
  { fipId: 'SBI-FIP', fipName: 'State Bank of India (FIP)', category: 'Public Sector' },
  { fipId: 'HDFC-FIP', fipName: 'HDFC Bank Ltd (FIP)', category: 'Private Sector' },
  { fipId: 'ICICI-FIP', fipName: 'ICICI Bank Ltd (FIP)', category: 'Private Sector' },
  { fipId: 'AXIS-FIP', fipName: 'Axis Bank Ltd (FIP)', category: 'Private Sector' },
  { fipId: 'KOTAK-FIP', fipName: 'Kotak Mahindra Bank (FIP)', category: 'Private Sector' },
  { fipId: 'BOB-FIP', fipName: 'Bank of Baroda (FIP)', category: 'Public Sector' },
  { fipId: 'PNB-FIP', fipName: 'Punjab National Bank (FIP)', category: 'Public Sector' },
  { fipId: 'CANARA-FIP', fipName: 'Canara Bank (FIP)', category: 'Public Sector' },
  { fipId: 'IDFC-FIP', fipName: 'IDFC FIRST Bank (FIP)', category: 'Private Sector' },
  { fipId: 'FEDERAL-FIP', fipName: 'Federal Bank (FIP)', category: 'Private Sector' },
  { fipId: 'INDUSIND-FIP', fipName: 'IndusInd Bank (FIP)', category: 'Private Sector' },
  { fipId: 'AUBANK-FIP', fipName: 'AU Small Finance Bank (FIP)', category: 'Small Finance' },
];

export function findBankSpec(
  bankName?: string,
  ifscCode?: string,
  customBanks?: Array<{
    id: string;
    bankName: string;
    category: BankCategory;
    retailUrl?: string;
    corporateUrl?: string;
    notes?: string;
  }>
): IndianBankSpec | null {
  const cleanName = String(bankName || '').trim().toLowerCase();
  const ifscPrefix = String(ifscCode || '').trim().toUpperCase().slice(0, 4);

  if (ifscPrefix.length === 4) {
    const byIfsc = INDIAN_BANK_DIRECTORY.find((b) => b.ifscPrefixes.includes(ifscPrefix));
    if (byIfsc) return byIfsc;
  }

  if (cleanName) {
    const byName = INDIAN_BANK_DIRECTORY.find(
      (b) =>
        b.bankName.toLowerCase() === cleanName ||
        b.shortCode.toLowerCase() === cleanName ||
        cleanName.includes(b.shortCode.toLowerCase()) ||
        b.bankName.toLowerCase().includes(cleanName)
    );
    if (byName) return byName;

    const custom = (customBanks || []).find((c) => c.bankName.toLowerCase() === cleanName);
    if (custom) {
      return {
        id: custom.id,
        bankName: custom.bankName,
        shortCode: custom.bankName.slice(0, 8).toUpperCase(),
        category: custom.category,
        retailUrl: assertSafeHttpsUrl(custom.retailUrl || '') || 'https://www.rbi.org.in/',
        corporateUrl: assertSafeHttpsUrl(custom.corporateUrl || '') || 'https://www.rbi.org.in/',
        ifscPrefixes: [],
        statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
        retailDownloadGuide: ['Download periodic CSV/Excel/PDF statement from bank netbanking.'],
        corporateDownloadGuide: ['Download corporate current account CSV/Excel/PDF statement.'],
      };
    }
  }
  return null;
}

export function detectBankFromStatementText(
  sampleText: string,
  customBanks?: Array<{
    id: string;
    bankName: string;
    category: BankCategory;
    retailUrl?: string;
    corporateUrl?: string;
    notes?: string;
  }>
): { detectedBankName: string | null; detectedIfsc: string | null; detectedPeriod: string | null } {
  const upper = sampleText.toUpperCase();
  const ifscMatch = upper.match(/\b([A-Z]{4}0[A-Z0-9]{6})\b/);
  const detectedIfsc = ifscMatch ? ifscMatch[1] : null;
  const specByIfsc = detectedIfsc ? findBankSpec(undefined, detectedIfsc, customBanks) : null;
  if (specByIfsc) {
    return {
      detectedBankName: specByIfsc.bankName,
      detectedIfsc,
      detectedPeriod: extractStatementPeriod(sampleText),
    };
  }

  for (const bank of INDIAN_BANK_DIRECTORY) {
    if (upper.includes(bank.bankName.toUpperCase()) || upper.includes(` ${bank.shortCode} `)) {
      return {
        detectedBankName: bank.bankName,
        detectedIfsc,
        detectedPeriod: extractStatementPeriod(sampleText),
      };
    }
  }

  return {
    detectedBankName: null,
    detectedIfsc,
    detectedPeriod: extractStatementPeriod(sampleText),
  };
}

function extractStatementPeriod(text: string): string | null {
  const m = text.match(/(\d{2}[/-]\d{2}[/-]\d{2,4})\s+(?:to|TO|-)\s+(\d{2}[/-]\d{2}[/-]\d{2,4})/);
  return m ? `${m[1]} to ${m[2]}` : null;
}

export function classifyTransactionModeAndCategory(narration: string, debit: number, credit: number): {
  mode: 'UPI' | 'NEFT' | 'RTGS' | 'IMPS' | 'NACH / ECS' | 'EMI / Loan' | 'Bank Charges' | 'Interest' | 'Tax / GST / TDS' | 'Cheque / Transfer';
  category: string;
  suggestedLedger: string;
  confidence: number;
} {
  const n = String(narration || '').toUpperCase();
  if (n.includes('UPI') || n.includes('@OK') || n.includes('@YBL') || n.includes('@ICICI')) {
    return {
      mode: 'UPI',
      category: credit > 0 ? 'UPI Customer Receipt' : 'UPI Vendor / Expense',
      suggestedLedger: credit > 0 ? 'Sundry Debtors' : 'Operating Expenses',
      confidence: 0.9,
    };
  }
  if (n.includes('RTGS')) {
    return {
      mode: 'RTGS',
      category: credit > 0 ? 'RTGS High-Value Receipt' : 'RTGS Vendor / Capital Payment',
      suggestedLedger: credit > 0 ? 'Sundry Debtors' : 'Sundry Creditors',
      confidence: 0.93,
    };
  }
  if (n.includes('NEFT')) {
    return {
      mode: 'NEFT',
      category: credit > 0 ? 'NEFT Receipt' : 'NEFT Supplier Settlement',
      suggestedLedger: credit > 0 ? 'Sundry Debtors' : 'Sundry Creditors',
      confidence: 0.92,
    };
  }
  if (n.includes('IMPS')) {
    return {
      mode: 'IMPS',
      category: credit > 0 ? 'IMPS Instant Receipt' : 'IMPS Payout',
      suggestedLedger: credit > 0 ? 'Sundry Debtors' : 'Sundry Creditors',
      confidence: 0.89,
    };
  }
  if (n.includes('NACH') || n.includes('ECS') || n.includes('MANDATE') || n.includes('ACH')) {
    return {
      mode: 'NACH / ECS',
      category: 'NACH Auto-Debit Mandate',
      suggestedLedger: 'Recurring Utility / Loan EMIs',
      confidence: 0.9,
    };
  }
  if (n.includes('EMI') || n.includes('LOAN') || n.includes('INSTALMENT')) {
    return {
      mode: 'EMI / Loan',
      category: 'Term Loan / Equipment EMI',
      suggestedLedger: 'Secured / Unsecured Loans',
      confidence: 0.91,
    };
  }
  if (
    n.includes('SMS CHG') ||
    n.includes('BANK CHG') ||
    n.includes('FOLIO') ||
    n.includes('MAB CHG') ||
    n.includes('NEFT CHG') ||
    n.includes('IMPS CHG') ||
    n.includes('SERVICE CHARGE')
  ) {
    return {
      mode: 'Bank Charges',
      category: 'Bank Charges & Commission',
      suggestedLedger: 'Bank Charges',
      confidence: 0.96,
    };
  }
  if (n.includes('INT.PD') || n.includes('INTEREST') || n.includes('CREDIT INT')) {
    return {
      mode: 'Interest',
      category: credit > 0 ? 'Interest Received from Bank' : 'Overdraft / CC Interest',
      suggestedLedger: credit > 0 ? 'Interest Income' : 'Interest Expense',
      confidence: 0.94,
    };
  }
  if (n.includes('GST') || n.includes('PMT06') || n.includes('CBDT') || n.includes('CHALLAN') || n.includes('TRACES') || n.includes('OLTAS')) {
    return {
      mode: 'Tax / GST / TDS',
      category: 'Statutory Tax / Challan Payment',
      suggestedLedger: 'Duties & Taxes Payable',
      confidence: 0.95,
    };
  }
  return {
    mode: 'Cheque / Transfer',
    category: credit > 0 ? 'General Credit Deposit' : 'General Payment',
    suggestedLedger: credit > 0 ? 'Suspense / Debtors' : 'Suspense / Creditors',
    confidence: debit > 0 || credit > 0 ? 0.72 : 0.5,
  };
}

export interface BankStatementIntegrityReport {
  totalLines: number;
  totalDebits: number;
  totalCredits: number;
  computedClosingBalance: number;
  statementClosingBalance: number;
  openingPlusDeltaMatchesClosing: boolean;
  balanceMismatchAmount: number;
  duplicateLinesCount: number;
  sequenceWarnings: string[];
  lineDiscontinuities: Array<{ lineId: string; txnDate: string; expectedBalance: number; actualBalance: number }>;
}

export function validateBankStatementIntegrity(
  lines: BankStatementLine[],
  declaredOpeningBalance?: number
): BankStatementIntegrityReport {
  const ordered = [...lines].sort((a, b) => a.txnDate.localeCompare(b.txnDate));
  const totalDebits = ordered.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCredits = ordered.reduce((s, l) => s + Number(l.credit || 0), 0);

  const first = ordered[0];
  const inferredOpening =
    typeof declaredOpeningBalance === 'number'
      ? declaredOpeningBalance
      : first
      ? Number((first.closingBalance - (first.credit || 0) + (first.debit || 0)).toFixed(2))
      : 0;

  const computedClosingBalance = Number((inferredOpening + totalCredits - totalDebits).toFixed(2));
  const last = ordered[ordered.length - 1];
  const statementClosingBalance = last ? Number(last.closingBalance || 0) : inferredOpening;
  const balanceMismatchAmount = Number(Math.abs(computedClosingBalance - statementClosingBalance).toFixed(2));
  const openingPlusDeltaMatchesClosing = ordered.length === 0 || balanceMismatchAmount <= 1.0;

  const seenKeys = new Map<string, string>();
  let duplicateLinesCount = 0;
  const sequenceWarnings: string[] = [];
  const lineDiscontinuities: BankStatementIntegrityReport['lineDiscontinuities'] = [];

  let runningBalance = inferredOpening;
  for (let i = 0; i < ordered.length; i++) {
    const line = ordered[i];
    const key = `${line.txnDate}|${Number(line.debit || 0).toFixed(2)}|${Number(line.credit || 0).toFixed(2)}|${(line.referenceNo || line.narration).slice(0, 32).toUpperCase()}`;
    if (seenKeys.has(key) || line.duplicateOfId) {
      duplicateLinesCount++;
    } else {
      seenKeys.set(key, line.id);
    }

    if (line.closingBalance > 0 || i > 0) {
      const expected = Number((runningBalance + (line.credit || 0) - (line.debit || 0)).toFixed(2));
      if (line.closingBalance !== 0 && Math.abs(expected - line.closingBalance) > 1.5) {
        lineDiscontinuities.push({
          lineId: line.id,
          txnDate: line.txnDate,
          expectedBalance: expected,
          actualBalance: line.closingBalance,
        });
      }
      runningBalance = line.closingBalance !== 0 ? line.closingBalance : expected;
    }

    if (i > 0) {
      const prevDate = new Date(ordered[i - 1].txnDate).getTime();
      const currDate = new Date(line.txnDate).getTime();
      if (!isNaN(prevDate) && !isNaN(currDate)) {
        const diffDays = Math.round((currDate - prevDate) / (1000 * 60 * 60 * 24));
        if (diffDays > 45) {
          sequenceWarnings.push(
            `Chronological gap of ${diffDays} days between ${ordered[i - 1].txnDate} and ${line.txnDate}.`
          );
        }
      }
    }
  }

  if (lineDiscontinuities.length > 0) {
    sequenceWarnings.push(
      `${lineDiscontinuities.length} row(s) show running-balance discontinuity; verify missing intermediate pages or reversed order.`
    );
  }

  return {
    totalLines: ordered.length,
    totalDebits,
    totalCredits,
    computedClosingBalance,
    statementClosingBalance,
    openingPlusDeltaMatchesClosing,
    balanceMismatchAmount,
    duplicateLinesCount,
    sequenceWarnings,
    lineDiscontinuities,
  };
}
