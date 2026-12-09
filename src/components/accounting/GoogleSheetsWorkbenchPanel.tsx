import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth } from '../../firebase';
import type { AppState, TallyDatasetKind } from '../../types';
import {
  connectGoogleSheetsViaPopup,
  disconnectGmailFirebaseSession,
  getActiveWorkspaceSessionInfo,
} from '../../utils/emailClientConnectors';
import {
  buildPracticeDatasetMatrix,
  clearSheetValues,
  createGoogleSpreadsheet,
  extractSpreadsheetId,
  formatA1Range,
  getSpreadsheetMetadata,
  type GoogleSpreadsheetMeta,
  parseGoogleSheetMatrixToImport,
  PRACTICE_SHEET_DATASETS,
  type PracticeSheetDatasetKey,
  readSheetValues,
  writeSheetValues,
} from '../../utils/googleSheetsEngine';

interface GoogleSheetsWorkbenchPanelProps {
  state: AppState;
  clientCode: string;
  fy: string;
  onImportNormalizedErpData?: (params: {
    sourceSoftware: string;
    companyName: string;
    fyDetected?: string;
    groups: any[];
    ledgers: any[];
    vouchers: any[];
    detectedDatasets?: TallyDatasetKind[];
    fileName: string;
  }) => void;
  onNotify?: (msg: string, type?: 'success' | 'warning' | 'error' | 'info') => void;
}

type PendingMutationAction =
  | {
      kind: 'create';
      title: string;
      sheetTitles: string[];
    }
  | {
      kind: 'write';
      spreadsheetId: string;
      spreadsheetTitle: string;
      tabTitle: string;
      a1Range: string;
      mode: 'overwrite' | 'append';
      datasetLabel: string;
      values: (string | number)[][];
    }
  | {
      kind: 'clear';
      spreadsheetId: string;
      spreadsheetTitle: string;
      tabTitle: string;
      a1Range: string;
    };

export const GoogleSignInMaterialButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled, label = 'Sign in with Google' }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs font-semibold text-xs cursor-pointer transition disabled:opacity-60"
  >
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0 block"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
    <span>{label}</span>
  </button>
);

export const GoogleSheetsWorkbenchPanel: React.FC<GoogleSheetsWorkbenchPanelProps> = ({
  state,
  clientCode,
  fy,
  onImportNormalizedErpData,
  onNotify,
}) => {
  const [session, setSession] = useState(() => getActiveWorkspaceSessionInfo());
  const [signingIn, setSigningIn] = useState(false);

  const [sheetUrlOrId, setSheetUrlOrId] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState(
    () => `CA360 ${clientCode || 'Practice'} — FY ${fy || '2026-27'}`
  );
  const [meta, setMeta] = useState<GoogleSpreadsheetMeta | null>(null);
  const [selectedTab, setSelectedTab] = useState('');
  const [cellRange, setCellRange] = useState('A1:Z100');
  const [gridValues, setGridValues] = useState<string[][]>([]);
  const [lastLoadedRange, setLastLoadedRange] = useState('');

  const [datasetKey, setDatasetKey] = useState<PracticeSheetDatasetKey>('trial_balance');
  const [writeMode, setWriteMode] = useState<'overwrite' | 'append'>('overwrite');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingMutation, setPendingMutation] = useState<PendingMutationAction | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, () => {
      setSession(getActiveWorkspaceSessionInfo());
    });
    return () => unsub();
  }, []);

  const needsAuth = !session?.accessToken;

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    const res = await connectGoogleSheetsViaPopup();
    setSigningIn(false);
    if (!res.ok || !res.accessToken) {
      setErrorMsg(res.error || 'Google Sheets authorization did not complete.');
      onNotify?.(res.error || 'Google Sheets authorization cancelled or failed.', 'warning');
      return;
    }
    setSession(getActiveWorkspaceSessionInfo());
    onNotify?.(`Connected Google Sheets as ${res.email}.`, 'success');
  };

  const handleSignOut = async () => {
    await disconnectGmailFirebaseSession();
    setSession(null);
    setMeta(null);
    setGridValues([]);
    onNotify?.('Signed out of Google Workspace session cleanly.', 'info');
  };

  const loadTabValues = async (
    token: string,
    spreadsheetId: string,
    tabTitle: string,
    rangeExpr = cellRange
  ) => {
    setBusyAction('read');
    setErrorMsg(null);
    try {
      const a1 = formatA1Range(tabTitle, rangeExpr.trim() || 'A1:Z100');
      const res = await readSheetValues(token, spreadsheetId, a1);
      setGridValues(res.values);
      setLastLoadedRange(res.range);
    } catch (err: any) {
      const msg = err?.message || 'Unable to read Google Sheet tab.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadSpreadsheet = async (overrideId?: string) => {
    const token = session?.accessToken;
    if (!token) {
      onNotify?.('Sign in with Google first to access your Google Sheets.', 'warning');
      return;
    }
    const id = extractSpreadsheetId(overrideId || sheetUrlOrId);
    if (!id) {
      setErrorMsg('Enter a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }
    setBusyAction('meta');
    setErrorMsg(null);
    try {
      const loaded = await getSpreadsheetMetadata(token, id);
      setMeta(loaded);
      setSheetUrlOrId(loaded.spreadsheetId);
      const firstTab = loaded.sheets[0]?.title || '';
      setSelectedTab(firstTab);
      if (firstTab) {
        await loadTabValues(token, loaded.spreadsheetId, firstTab);
      } else {
        setGridValues([]);
      }
      onNotify?.(`Loaded "${loaded.title}" (${loaded.sheets.length} tab(s)).`, 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed fetching spreadsheet metadata.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const previewMatrix = useMemo(
    () => buildPracticeDatasetMatrix(state, datasetKey, clientCode, fy),
    [state, datasetKey, clientCode, fy]
  );

  const requestCreateSpreadsheet = () => {
    if (!session?.accessToken) {
      onNotify?.('Sign in with Google first.', 'warning');
      return;
    }
    setPendingMutation({
      kind: 'create',
      title: newSheetTitle.trim() || `CA360 ${clientCode || 'Practice'} — FY ${fy}`,
      sheetTitles: PRACTICE_SHEET_DATASETS.map((d) => d.defaultTabTitle),
    });
  };

  const requestWriteDataset = () => {
    if (!session?.accessToken || !meta || !selectedTab) {
      onNotify?.('Connect and load a Google Spreadsheet & tab first.', 'warning');
      return;
    }
    if (previewMatrix.length <= 1) {
      onNotify?.('No data rows exist in the selected dataset for the active client/FY.', 'warning');
      return;
    }
    const dsLabel =
      PRACTICE_SHEET_DATASETS.find((d) => d.id === datasetKey)?.label || datasetKey;
    setPendingMutation({
      kind: 'write',
      spreadsheetId: meta.spreadsheetId,
      spreadsheetTitle: meta.title,
      tabTitle: selectedTab,
      a1Range: formatA1Range(selectedTab, 'A1'),
      mode: writeMode,
      datasetLabel: dsLabel,
      values: previewMatrix,
    });
  };

  const requestClearTab = () => {
    if (!session?.accessToken || !meta || !selectedTab) return;
    setPendingMutation({
      kind: 'clear',
      spreadsheetId: meta.spreadsheetId,
      spreadsheetTitle: meta.title,
      tabTitle: selectedTab,
      a1Range: formatA1Range(selectedTab, 'A1:Z1000'),
    });
  };

  const executeConfirmedMutation = async () => {
    if (!pendingMutation || !session?.accessToken) return;
    const action = pendingMutation;
    setPendingMutation(null);
    setBusyAction('mutate');
    setErrorMsg(null);
    try {
      if (action.kind === 'create') {
        const created = await createGoogleSpreadsheet(session.accessToken, {
          title: action.title,
          sheetTitles: action.sheetTitles,
        });
        setMeta(created);
        setSheetUrlOrId(created.spreadsheetId);
        const firstTab = created.sheets[0]?.title || '';
        setSelectedTab(firstTab);
        setGridValues([]);
        onNotify?.(
          `Created Google Spreadsheet "${created.title}" with ${created.sheets.length} practice tabs.`,
          'success'
        );
      } else if (action.kind === 'write') {
        const res = await writeSheetValues(session.accessToken, {
          spreadsheetId: action.spreadsheetId,
          a1Range: action.a1Range,
          values: action.values,
          mode: action.mode,
        });
        onNotify?.(
          `Synced ${action.values.length - 1} row(s) (${res.updatedCells} cell(s)) to "${action.tabTitle}".`,
          'success'
        );
        await loadTabValues(session.accessToken, action.spreadsheetId, action.tabTitle);
      } else if (action.kind === 'clear') {
        await clearSheetValues(session.accessToken, action.spreadsheetId, action.a1Range);
        setGridValues([]);
        onNotify?.(`Cleared values in tab "${action.tabTitle}".`, 'info');
      }
    } catch (err: any) {
      const msg = err?.message || 'Google Sheets operation failed.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const [gridPage, setGridPage] = useState(1);
  const [sheetImportPreview, setSheetImportPreview] = useState<{
    sheetTitle: string;
    tabTitle: string;
    ledgerCount: number;
    voucherCount: number;
    totalDebit: number;
    sampleLedgers: string[];
  } | null>(null);

  const handleImportSheetToAccounting = () => {
    if (!onImportNormalizedErpData) {
      onNotify?.('Open this connector from Accounting Suite -> Universal Connectivity to import into Books.', 'info');
      return;
    }
    if (gridValues.length < 2) {
      onNotify?.('Load a Google Sheet tab with a header row and data rows first.', 'warning');
      return;
    }
    try {
      const parsed = parseGoogleSheetMatrixToImport({
        matrix: gridValues,
        clientCode: clientCode || 'COMMON',
        fy: fy || '2026-27',
      });
      if (parsed.ledgers.length === 0 && parsed.vouchers.length === 0) {
        onNotify?.('No accounting ledger or voucher rows could be recognized in the active sheet tab.', 'warning');
        return;
      }
      onImportNormalizedErpData({
        sourceSoftware: 'Google Sheets',
        companyName: meta?.title || 'Google Sheet Import',
        fyDetected: fy,
        groups: parsed.groups,
        ledgers: parsed.ledgers,
        vouchers: parsed.vouchers,
        fileName: `${meta?.title || 'sheet'}_${selectedTab || 'tab'}.gsheet`,
      });
      setSheetImportPreview({
        sheetTitle: meta?.title || 'Google Sheet',
        tabTitle: selectedTab || 'Sheet1',
        ledgerCount: parsed.ledgers.length,
        voucherCount: parsed.vouchers.length,
        totalDebit: parsed.vouchers.reduce((s, v) => s + Number(v.totalDebit || 0), 0),
        sampleLedgers: parsed.ledgers.slice(0, 6).map((l) => l.name),
      });
      onNotify?.(
        `Imported ${parsed.ledgers.length} ledger(s) and ${parsed.vouchers.length} voucher(s) from Google Sheets.`,
        'success'
      );
    } catch (err: any) {
      onNotify?.(err?.message || 'Could not map Google Sheet rows to accounting entries.', 'error');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Google Sheets Live Workspace Sync (Sheets API v4)
          </h3>
          <p className="text-slate-500 mt-0.5">
            Client: <strong>{clientCode || 'ALL'}</strong> · FY: <strong>{fy}</strong> · In-memory session token · Confirmations enforced before every Sheet write
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {needsAuth ? (
            <GoogleSignInMaterialButton
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn}
              label={signingIn ? 'Connecting Google...' : 'Sign in with Google'}
            />
          ) : (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                {session.email}
              </span>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold cursor-pointer inline-flex items-center gap-1"
                title="Refresh or switch Google account"
              >
                <RefreshCw className="w-3 h-3" /> Switch
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer inline-flex items-center gap-1"
              >
                <LogOut className="w-3 h-3" /> Sign Out
              </button>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between gap-2">
          <span className="font-medium">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[11px] font-bold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {needsAuth ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-3">
          <FileSpreadsheet className="w-9 h-9 text-emerald-700 mx-auto" />
          <div className="space-y-1 max-w-lg mx-auto">
            <h4 className="font-bold text-sm text-slate-900">Connect your Google Account for Google Sheets</h4>
            <p className="text-slate-600 leading-relaxed">
              Sign in with Google to open any spreadsheet by link/ID, create structured CA workbooks, sync Client Master, Trial Balance, Vouchers, or TDS registers, and import tabular sheets into Accounting Books. Access tokens remain strictly in browser memory.
            </p>
          </div>
          <div className="pt-1">
            <GoogleSignInMaterialButton
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn}
              label={signingIn ? 'Connecting Google...' : 'Sign in with Google'}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Open Existing OR Create New Spreadsheet */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
              <div className="font-bold text-slate-800">Open Existing Google Spreadsheet</div>
              <div className="flex gap-2">
                <input
                  value={sheetUrlOrId}
                  onChange={(e) => setSheetUrlOrId(e.target.value)}
                  placeholder="Paste Google Sheets URL or Spreadsheet ID..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px]"
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleLoadSpreadsheet()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {busyAction === 'meta' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Table2 className="w-3.5 h-3.5" />}
                  Load Tabs
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
              <div className="font-bold text-slate-800">Create New CA Practice Workbook</div>
              <div className="flex gap-2">
                <input
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="Spreadsheet Title..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={requestCreateSpreadsheet}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Create Sheet
                </button>
              </div>
            </div>
          </div>

          {/* Active Spreadsheet Controls + Dataset Sync */}
          {meta && (
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-sm text-slate-900">{meta.title}</div>
                  <div className="text-[11px] font-mono text-slate-500">ID: {meta.spreadsheetId}</div>
                </div>
                <a
                  href={meta.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 font-bold text-[#0f2145]"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open in Google Sheets
                </a>
              </div>

              {/* Tab & Range Controls */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <label className="md:col-span-4 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Worksheet Tab ({meta.sheets.length})</span>
                  <select
                    value={selectedTab}
                    onChange={(e) => {
                      const nextTab = e.target.value;
                      setSelectedTab(nextTab);
                      if (session.accessToken && nextTab) {
                        void loadTabValues(session.accessToken, meta.spreadsheetId, nextTab);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    {meta.sheets.map((s) => (
                      <option key={s.sheetId} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="md:col-span-3 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">A1 Range</span>
                  <input
                    value={cellRange}
                    onChange={(e) => setCellRange(e.target.value)}
                    placeholder="A1:Z100"
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono"
                  />
                </label>

                <div className="md:col-span-5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null || !selectedTab}
                    onClick={() =>
                      session.accessToken &&
                      selectedTab &&
                      void loadTabValues(session.accessToken, meta.spreadsheetId, selectedTab, cellRange)
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {busyAction === 'read' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Read Range
                  </button>

                  {onImportNormalizedErpData && gridValues.length > 1 && (
                    <button
                      type="button"
                      onClick={handleImportSheetToAccounting}
                      className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Import into Accounting Books
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyAction !== null || !selectedTab}
                    onClick={requestClearTab}
                    className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear Tab
                  </button>
                </div>
              </div>

              {/* Sync Practice Dataset Box */}
              <div className="p-3 rounded-lg bg-white border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <label className="md:col-span-5 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Practice Dataset to Push</span>
                  <select
                    value={datasetKey}
                    onChange={(e) => setDatasetKey(e.target.value as PracticeSheetDatasetKey)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    {PRACTICE_SHEET_DATASETS.map((ds) => (
                      <option key={ds.id} value={ds.id}>
                        {ds.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="md:col-span-3 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Write Mode</span>
                  <select
                    value={writeMode}
                    onChange={(e) => setWriteMode(e.target.value as 'overwrite' | 'append')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="overwrite">Overwrite Tab (Clear + Write)</option>
                    <option value="append">Append Rows</option>
                  </select>
                </label>

                <div className="md:col-span-4 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-500">
                    {Math.max(0, previewMatrix.length - 1)} row(s) ready
                  </span>
                  <button
                    type="button"
                    disabled={busyAction !== null || !selectedTab}
                    onClick={requestWriteDataset}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Sync to &ldquo;{selectedTab || 'Tab'}&rdquo;
                  </button>
                </div>
              </div>
            </div>
          )}

          {sheetImportPreview && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 dark:bg-emerald-950/35 dark:border-emerald-800 p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-emerald-900 dark:text-emerald-200">
                  Google Sheets Import Verified: {sheetImportPreview.sheetTitle} ({sheetImportPreview.tabTitle})
                </div>
                <button
                  type="button"
                  onClick={() => setSheetImportPreview(null)}
                  className="text-[11px] font-bold underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              <div className="flex flex-wrap gap-4 text-[11px] font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                <span>Ledgers: <strong>{sheetImportPreview.ledgerCount}</strong></span>
                <span>Vouchers: <strong>{sheetImportPreview.voucherCount}</strong></span>
                <span>Total Dr: <strong>₹{sheetImportPreview.totalDebit.toLocaleString('en-IN')}</strong></span>
              </div>
              {sheetImportPreview.sampleLedgers.length > 0 && (
                <div className="text-[11px] text-slate-700 dark:text-slate-300">
                  Sample Accounts: {sheetImportPreview.sampleLedgers.join(' · ')}
                </div>
              )}
            </div>
          )}

          {/* Live Sheet Grid Preview (Paginated, Zero Inner Scrollbars) */}
          {meta && (() => {
            const totalDataRows = Math.max(0, gridValues.length - 1);
            const pageSize = 15;
            const totalPages = Math.max(1, Math.ceil(totalDataRows / pageSize));
            const safePage = Math.min(gridPage, totalPages);
            const sliceStart = 1 + (safePage - 1) * pageSize;
            const pageRows = gridValues.slice(sliceStart, sliceStart + pageSize);
            return (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Live Grid Preview {lastLoadedRange ? `(${lastLoadedRange})` : ''}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums text-slate-500">{gridValues.length} row(s)</span>
                    {totalPages > 1 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setGridPage((p) => Math.max(1, p - 1))}
                          className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          Prev
                        </button>
                        <span className="font-mono">
                          {safePage}/{totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setGridPage((p) => Math.min(totalPages, p + 1))}
                          className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {gridValues.length === 0 ? (
                  <div className="p-6 text-center text-slate-500">
                    No cell values in this range yet. Select a dataset above to push data, or adjust the A1 range and click Read Range.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-[11px] table-fixed">
                    <thead className="bg-slate-100 dark:bg-slate-800">
                      <tr>
                        <th className="px-2.5 py-1.5 border-b border-r border-slate-200 dark:border-slate-700 text-slate-400 font-mono w-10">#</th>
                        {gridValues[0].slice(0, 10).map((col, idx) => (
                          <th
                            key={idx}
                            className="px-2.5 py-1.5 border-b border-r border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-200 break-words"
                          >
                            {col || `Col ${idx + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-2.5 py-1 border-b border-r border-slate-100 dark:border-slate-800 text-slate-400 font-mono">
                            {sliceStart + rIdx + 1}
                          </td>
                          {gridValues[0].slice(0, 10).map((_, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-2.5 py-1 border-b border-r border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300 break-words"
                            >
                              {row[cIdx] ?? ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Explicit Confirmation Modal for ALL mutating Google Sheets operations */}
      {pendingMutation && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">
                  {pendingMutation.kind === 'create'
                    ? 'Confirm New Google Spreadsheet Creation'
                    : pendingMutation.kind === 'clear'
                    ? `Confirm Clear Tab "${pendingMutation.tabTitle}"?`
                    : `Confirm ${pendingMutation.mode === 'overwrite' ? 'Overwrite' : 'Append'} to "${pendingMutation.tabTitle}"?`}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {pendingMutation.kind === 'create' && (
                    <>
                      Create Google Spreadsheet <strong>{pendingMutation.title}</strong> with{' '}
                      <strong>{pendingMutation.sheetTitles.length}</strong> worksheet tab(s) (
                      {pendingMutation.sheetTitles.join(', ')}) in your Google Drive?
                    </>
                  )}
                  {pendingMutation.kind === 'write' && (
                    <>
                      {pendingMutation.mode === 'overwrite'
                        ? 'This will CLEAR existing cells in range '
                        : 'This will APPEND rows to '}
                      <strong className="font-mono">{pendingMutation.a1Range}</strong> of spreadsheet{' '}
                      <strong>{pendingMutation.spreadsheetTitle}</strong> ({pendingMutation.values.length - 1}{' '}
                      data row(s) from <strong>{pendingMutation.datasetLabel}</strong>).
                    </>
                  )}
                  {pendingMutation.kind === 'clear' && (
                    <>
                      This will permanently clear all cell values in{' '}
                      <strong className="font-mono">{pendingMutation.a1Range}</strong> of spreadsheet{' '}
                      <strong>{pendingMutation.spreadsheetTitle}</strong>.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedMutation()}
                className={`px-4 py-1.5 rounded-lg text-white font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                  pendingMutation.kind === 'clear'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {pendingMutation.kind === 'create'
                  ? 'Confirm & Create'
                  : pendingMutation.kind === 'clear'
                  ? 'Confirm Clear Tab'
                  : 'Confirm & Sync Rows'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
