import type {
  AccountGroup,
  AccountingVoucher,
  AppState,
  LedgerAccount,
  VoucherLine,
} from '../types';

export interface GoogleSheetTabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface GoogleSpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: GoogleSheetTabMeta[];
}

export type PracticeSheetDatasetKey =
  | 'clients'
  | 'trial_balance'
  | 'vouchers'
  | 'tds_register'
  | 'compliance_tasks';

export const PRACTICE_SHEET_DATASETS: Array<{
  id: PracticeSheetDatasetKey;
  label: string;
  description: string;
  defaultTabTitle: string;
}> = [
  {
    id: 'clients',
    label: 'Client Master Register',
    description: 'PAN, TAN, GSTIN, Constitution, Contact Email & Lifecycle status.',
    defaultTabTitle: 'Client Master',
  },
  {
    id: 'trial_balance',
    label: 'Trial Balance & Ledgers',
    description: 'Active client/FY ledger codes, Schedule III groups, Opening & Closing Dr/Cr.',
    defaultTabTitle: 'Trial Balance',
  },
  {
    id: 'vouchers',
    label: 'Accounting Vouchers Daybook',
    description: 'Journal, Sales, Purchase, Receipt, Payment & Contra entries for active client/FY.',
    defaultTabTitle: 'Vouchers Daybook',
  },
  {
    id: 'tds_register',
    label: 'TDS / TCS Filing Register',
    description: 'Quarterly Form 24Q/26Q/27Q/27EQ return records, challan totals & status.',
    defaultTabTitle: 'TDS Register',
  },
  {
    id: 'compliance_tasks',
    label: 'Compliance Tasks & SLA Tracker',
    description: 'Pending statutory deadlines, priorities, assignees & completion state.',
    defaultTabTitle: 'Compliance Tracker',
  },
];

export function extractSpreadsheetId(urlOrId: string): string | null {
  const raw = String(urlOrId || '').trim();
  if (!raw) return null;
  const urlMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,})/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(raw)) return raw;
  return null;
}

export function formatA1Range(sheetTitle: string, cellRange = 'A1:Z200'): string {
  const safeTitle = String(sheetTitle || 'Sheet1').replace(/'/g, "''");
  return `'${safeTitle}'!${cellRange}`;
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<GoogleSpreadsheetMeta> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties)`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Google Sheets API error (HTTP ${res.status})`);
  }

  return {
    spreadsheetId: String(json.spreadsheetId || spreadsheetId),
    title: String(json.properties?.title || 'Untitled Spreadsheet'),
    spreadsheetUrl: String(
      json.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
    ),
    sheets: Array.isArray(json.sheets)
      ? json.sheets.map((s: any) => ({
          sheetId: Number(s.properties?.sheetId || 0),
          title: String(s.properties?.title || 'Sheet1'),
          rowCount: Number(s.properties?.gridProperties?.rowCount || 1000),
          columnCount: Number(s.properties?.gridProperties?.columnCount || 26),
        }))
      : [],
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  a1Range: string
): Promise<{ range: string; values: string[][] }> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(a1Range)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Unable to read Google Sheet range (HTTP ${res.status})`);
  }

  const values: string[][] = Array.isArray(json.values)
    ? json.values.map((row: any[]) => (Array.isArray(row) ? row.map((c) => String(c ?? '')) : []))
    : [];

  return {
    range: String(json.range || a1Range),
    values,
  };
}

export async function createGoogleSpreadsheet(
  accessToken: string,
  params: { title: string; sheetTitles?: string[] }
): Promise<GoogleSpreadsheetMeta> {
  const tabs = (params.sheetTitles && params.sheetTitles.length > 0
    ? params.sheetTitles
    : ['Summary']
  ).map((t) => ({ properties: { title: t } }));

  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: params.title.trim() || 'CA360 Practice Workbook' },
      sheets: tabs,
    }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Failed creating spreadsheet (HTTP ${res.status})`);
  }

  return {
    spreadsheetId: String(json.spreadsheetId),
    title: String(json.properties?.title || params.title),
    spreadsheetUrl: String(
      json.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${json.spreadsheetId}/edit`
    ),
    sheets: Array.isArray(json.sheets)
      ? json.sheets.map((s: any) => ({
          sheetId: Number(s.properties?.sheetId || 0),
          title: String(s.properties?.title || 'Summary'),
          rowCount: Number(s.properties?.gridProperties?.rowCount || 1000),
          columnCount: Number(s.properties?.gridProperties?.columnCount || 26),
        }))
      : [],
  };
}

export async function clearSheetValues(
  accessToken: string,
  spreadsheetId: string,
  a1Range: string
): Promise<void> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(a1Range)}:clear`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const json: any = await res.json().catch(() => ({}));
    throw new Error(json?.error?.message || `Failed clearing sheet range (HTTP ${res.status})`);
  }
}

export async function writeSheetValues(
  accessToken: string,
  params: {
    spreadsheetId: string;
    a1Range: string;
    values: (string | number)[][];
    mode: 'overwrite' | 'append';
  }
): Promise<{ updatedCells: number; updatedRange: string }> {
  if (params.mode === 'overwrite') {
    await clearSheetValues(accessToken, params.spreadsheetId, params.a1Range);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      params.spreadsheetId
    )}/values/${encodeURIComponent(params.a1Range)}?valueInputOption=USER_ENTERED`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ majorDimension: 'ROWS', values: params.values }),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error?.message || `Failed overwriting sheet (HTTP ${res.status})`);
    }
    return {
      updatedCells: Number(json.updatedCells || 0),
      updatedRange: String(json.updatedRange || params.a1Range),
    };
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    params.spreadsheetId
  )}/values/${encodeURIComponent(
    params.a1Range
  )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ majorDimension: 'ROWS', values: params.values }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Failed appending rows to sheet (HTTP ${res.status})`);
  }
  return {
    updatedCells: Number(json.updates?.updatedCells || 0),
    updatedRange: String(json.updates?.updatedRange || params.a1Range),
  };
}

export function buildPracticeDatasetMatrix(
  state: AppState,
  dataset: PracticeSheetDatasetKey,
  clientCode: string,
  fy: string
): (string | number)[][] {
  if (dataset === 'clients') {
    const header = ['Code', 'Name', 'PAN', 'TAN', 'GSTIN', 'Constitution', 'Category', 'Email', 'Active'];
    const rows = (state.clients || [])
      .filter((c) => !c.archived)
      .map((c) => [
        c.code,
        c.name,
        c.pan || '',
        c.tan || '',
        c.gstin || '',
        c.constitution || '',
        c.category || '',
        c.email || '',
        c.active ? 'Yes' : 'No',
      ]);
    return [header, ...rows];
  }

  if (dataset === 'trial_balance') {
    const groupMap = new Map((state.accountGroups || []).map((g) => [g.id, g.name]));
    const header = ['Client', 'Ledger Code', 'Ledger Name', 'Group', 'Nature', 'GSTIN', 'Opening Balance', 'Dr/Cr'];
    const rows = (state.ledgerAccounts || [])
      .filter((l) => !clientCode || l.code === clientCode)
      .map((l) => [
        l.code,
        l.id,
        l.name,
        groupMap.get(l.groupId) || l.groupId,
        l.nature,
        l.gstin || '',
        Number(l.openingBalance || 0),
        l.openingType || 'Dr',
      ]);
    return [header, ...rows];
  }

  if (dataset === 'vouchers') {
    const header = ['Date', 'Voucher No', 'Type', 'Particulars / Narration', 'Ledger', 'Dr Amount', 'Cr Amount', 'Client', 'FY'];
    const rows: (string | number)[][] = [];
    for (const v of state.accountingVouchers || []) {
      if (clientCode && v.code !== clientCode) continue;
      if (fy && v.fy !== fy) continue;
      for (const line of v.lines || []) {
        rows.push([
          v.voucherDate,
          v.voucherNo,
          v.voucherType,
          v.narration || '',
          line.ledgerName,
          line.drCr === 'Dr' ? Number(line.amount || 0) : 0,
          line.drCr === 'Cr' ? Number(line.amount || 0) : 0,
          v.code,
          v.fy,
        ]);
      }
    }
    return [header, ...rows];
  }

  if (dataset === 'tds_register') {
    const header = ['Deductor Code', 'FY', 'Quarter', 'Form', 'Status', 'Total Deduction', 'Challan Paid', 'Ack / Token', 'Filed Date'];
    const rows = (state.records || [])
      .filter((r) => !clientCode || r.code === clientCode)
      .filter((r) => !fy || r.fy === fy)
      .map((r) => {
        const totalDeducted = (r.deductees || []).reduce(
          (acc, d) => acc + (Number(String(d.tdsDeducted || 0).replace(/,/g, '')) || 0),
          0
        );
        const totalChallan = (r.challans || []).reduce(
          (acc, c) => acc + (Number(String(c.total || 0).replace(/,/g, '')) || 0),
          0
        );
        return [
          r.code,
          r.fy,
          r.q,
          r.form,
          r.status,
          totalDeducted,
          totalChallan,
          r.ack || '',
          r.filed || '',
        ];
      });
    return [header, ...rows];
  }

  const header = ['Client', 'Suite', 'FY', 'Task Title', 'Priority', 'Status', 'Due Date', 'Assigned To', 'Remarks'];
  const rows = (state.complianceTasks || [])
    .filter((t) => !clientCode || t.code === clientCode)
    .filter((t) => !fy || t.fy === fy)
    .map((t) => [
      t.code,
      t.suite,
      t.fy,
      t.title,
      t.priority,
      t.status,
      t.dueDate,
      t.assignedTo,
      t.remarks || '',
    ]);
  return [header, ...rows];
}

export function parseGoogleSheetMatrixToImport(params: {
  matrix: string[][];
  clientCode: string;
  fy: string;
}): {
  groups: AccountGroup[];
  ledgers: LedgerAccount[];
  vouchers: AccountingVoucher[];
} {
  if (!params.matrix || params.matrix.length < 2) {
    throw new Error('Sheet range must include a header row and at least one data row.');
  }

  const headers = params.matrix[0].map((h) => String(h || '').trim().toLowerCase());
  const dataRows = params.matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
  if (dataRows.length === 0) {
    throw new Error('No non-empty data rows detected beneath the header row.');
  }

  const findCol = (candidates: string[]): number =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const dateCol = findCol(['date', 'dt']);
  const vchNoCol = findCol(['voucher no', 'vch no', 'ref', 'invoice']);
  const ledgerCol = findCol(['ledger name', 'ledger', 'account', 'particular', 'party']);
  const drCol = findCol(['dr amount', 'debit', 'dr']);
  const crCol = findCol(['cr amount', 'credit', 'cr']);
  const amtCol = findCol(['amount', 'balance', 'closing', 'opening', 'value']);
  const typeCol = findCol(['voucher type', 'type', 'dr/cr']);

  if (ledgerCol < 0) {
    throw new Error('Could not find a Ledger / Account / Particular column in row 1.');
  }

  const parseNum = (val: string | undefined): number => {
    if (!val) return 0;
    const cleaned = String(val).replace(/[₹,\s]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? Math.abs(num) : 0;
  };

  const defaultGroupId = `grp-gs-${params.clientCode}`;
  const groups: AccountGroup[] = [
    {
      id: defaultGroupId,
      code: params.clientCode,
      name: 'Google Sheets Imported Accounts',
      nature: 'Expense',
      scheduleIIIHead: 'Other Expenses',
    },
  ];

  const ledgerMap = new Map<string, LedgerAccount>();
  const vouchers: AccountingVoucher[] = [];
  const hasDateAndVoucher = dateCol >= 0 && (drCol >= 0 || crCol >= 0 || amtCol >= 0);

  dataRows.forEach((row, idx) => {
    const ledgerName = String(row[ledgerCol] || '').trim();
    if (!ledgerName) return;

    const ledgerKey = ledgerName.toLowerCase();
    if (!ledgerMap.has(ledgerKey)) {
      const openingBal = amtCol >= 0 && dateCol < 0 ? parseNum(row[amtCol]) : 0;
      const drCrHint =
        typeCol >= 0 && String(row[typeCol] || '').toLowerCase().includes('cr') ? 'Cr' : 'Dr';
      ledgerMap.set(ledgerKey, {
        id: `ldg-gs-${params.clientCode}-${ledgerMap.size + 1}`,
        code: params.clientCode,
        name: ledgerName,
        groupId: defaultGroupId,
        nature: 'Expense',
        openingBalance: openingBal,
        openingType: drCrHint,
        active: true,
      });
    }

    if (hasDateAndVoucher) {
      const drVal = drCol >= 0 ? parseNum(row[drCol]) : 0;
      const crVal = crCol >= 0 ? parseNum(row[crCol]) : 0;
      const fallbackAmt = amtCol >= 0 ? parseNum(row[amtCol]) : 0;
      const amount = drVal > 0 ? drVal : crVal > 0 ? crVal : fallbackAmt;
      if (amount > 0) {
        const ledger = ledgerMap.get(ledgerKey)!;
        const drCr: 'Dr' | 'Cr' = crVal > 0 && drVal === 0 ? 'Cr' : 'Dr';
        const contraDrCr: 'Dr' | 'Cr' = drCr === 'Dr' ? 'Cr' : 'Dr';
        const contraName = 'Google Sheets Suspense / Contra';
        if (!ledgerMap.has(contraName.toLowerCase())) {
          ledgerMap.set(contraName.toLowerCase(), {
            id: `ldg-gs-${params.clientCode}-contra`,
            code: params.clientCode,
            name: contraName,
            groupId: defaultGroupId,
            nature: 'Liability',
            openingBalance: 0,
            openingType: 'Cr',
            active: true,
          });
        }
        const contraLedger = ledgerMap.get(contraName.toLowerCase())!;
        const lines: VoucherLine[] = [
          { id: `vl-gs-${idx}-1`, ledgerId: ledger.id, ledgerName: ledger.name, drCr, amount },
          { id: `vl-gs-${idx}-2`, ledgerId: contraLedger.id, ledgerName: contraName, drCr: contraDrCr, amount },
        ];
        vouchers.push({
          id: `vch-gs-${Date.now().toString(36)}-${idx}`,
          code: params.clientCode,
          fy: params.fy,
          voucherNo: String(vchNoCol >= 0 && row[vchNoCol] ? row[vchNoCol] : `GS-${idx + 1}`),
          voucherDate: String(row[dateCol] || new Date().toISOString().slice(0, 10)).slice(0, 10),
          voucherType: 'Journal',
          narration: `Imported from Google Sheets (${ledgerName})`,
          lines,
          totalDebit: amount,
          totalCredit: amount,
          status: 'Draft',
          createdBy: 'Google Sheets Bridge',
          createdAt: new Date().toISOString(),
        });
      }
    }
  });

  return {
    groups,
    ledgers: Array.from(ledgerMap.values()),
    vouchers,
  };
}
