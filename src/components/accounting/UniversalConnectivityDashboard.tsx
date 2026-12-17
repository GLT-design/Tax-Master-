import React, { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  ErpConnectionConfig,
  ErpConnectorType,
  TallyDatasetKind,
  ZohoOrgMapping,
} from '../../types';
import {
  buildUniversalConnectorCatalog,
  exportNormalizedVouchersToErpJson,
  parseSapOdataPayloadToNormalized,
  parseTallyXmlToNormalized,
  parseZohoPayloadToNormalized,
  TALLY_27_DATASETS,
} from '../../utils/erpConnectorsEngine';
import { exportVouchersToTallyXml } from '../../utils/accountingEngine';
import { decodeUploadedTextBuffer } from '../../utils/xmlFinancialEngine';
import { auth } from '../../firebase';
import { getActiveWorkspaceSessionInfo } from '../../utils/emailClientConnectors';
import { fmtD } from '../../utils/tds';
import { buildAuthHeaders as getSyncHeaders } from '../../utils/sync';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { useUiFeedback } from '../UiFeedback';
import { GoogleSheetsWorkbenchPanel } from './GoogleSheetsWorkbenchPanel';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';

interface UniversalConnectivityDashboardProps {
  state: AppState;
  actorName: string;
  onMutateAccounting: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onImportNormalizedErpData: (params: {
    sourceSoftware: string;
    companyName: string;
    fyDetected?: string;
    groups: any[];
    ledgers: any[];
    vouchers: any[];
    fixedAssets?: any[];
    fileSizeKb?: number;
    warnings?: string[];
    detectedDatasets?: TallyDatasetKind[];
    fileName: string;
  }) => void;
  onOpenStatements?: () => void;
  onOpenLedgers?: () => void;
}

async function safeReadJson(res: Response): Promise<Record<string, any>> {
  const ctype = res.headers.get('content-type') || '';
  if (ctype.includes('application/json')) {
    try {
      return await res.json();
    } catch {
      return { success: false, error: `Invalid JSON response (HTTP ${res.status})` };
    }
  }
  const text = await res.text();
  return {
    success: false,
    error: text.slice(0, 180) || `Unexpected server response (HTTP ${res.status})`,
  };
}

export const UniversalConnectivityDashboard: React.FC<UniversalConnectivityDashboardProps> = ({
  state,
  actorName,
  onMutateAccounting,
  onImportNormalizedErpData,
  onOpenStatements,
  onOpenLedgers,
}) => {
  const { notify } = useUiFeedback();
  const explicitClient = state.ui?.client || '';
  const activeClient = explicitClient || state.clients?.[0]?.code || 'COMMON';
  const activeFy = state.ui?.fy || '2026-27';

  const [sourceFilter, setSourceFilter] = useState<'All' | ErpConnectionConfig['category']>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [selectedConnector, setSelectedConnector] = useState<ErpConnectorType>('tallyprime');
  const [busyConnector, setBusyConnector] = useState<string | null>(null);
  const [downloadingAgent, setDownloadingAgent] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [commandShell, setCommandShell] = useState<'bash' | 'powershell'>('bash');
  const [showAllConnectorLogs, setShowAllConnectorLogs] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<{
    status: 'PROCESSING' | 'VALIDATED' | 'WARNING' | 'ERROR';
    sourceLabel: string;
    fileName: string;
    detail: string;
    companyName?: string;
    fyDetected?: string;
    ledgerCount?: number;
    voucherCount?: number;
    totalDebit?: number;
    totalCredit?: number;
    datasets?: string[];
    sampleLedgers?: Array<{ name: string; nature: string; openingBalance: number; openingType: string }>;
    sampleVouchers?: Array<{ voucherNo: string; voucherDate: string; voucherType: string; narration: string; totalDebit: number }>;
    warnings?: string[];
  } | null>(null);

  // Tally Pairing State
  const [generatedPairingToken, setGeneratedPairingToken] = useState<string | null>(null);
  const [tallyServerUrl, setTallyServerUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );

  // Cloud Telemetry Summary
  const [cloudSummary, setCloudSummary] = useState<{
    pendingQueueCount: number;
    failedQueueCount: number;
    openConflictsCount: number;
    appCheckConfigured: boolean;
  } | null>(null);

  // OAuth inline guidance when env vars missing or popup blocked
  const [oauthNotice, setOauthNotice] = useState<{
    provider: 'microsoft' | 'zoho';
    message: string;
    url?: string;
    redirectUri?: string;
    webhookUrl?: string;
  } | null>(null);

  // SAP Config State (credentials submitted only to server vault, cleared after save)
  const [sapProduct, setSapProduct] = useState<'SAP Business One' | 'SAP S/4HANA'>('SAP Business One');
  const [sapUrl, setSapUrl] = useState('');
  const [sapCompanyDb, setSapCompanyDb] = useState('');
  const [sapSystemId, setSapSystemId] = useState('SB1');
  const [sapUser, setSapUser] = useState('');
  const [sapSecret, setSapSecret] = useState('');
  const [sapAllowTunnel, setSapAllowTunnel] = useState(false);

  // Zoho Org Mapping Input
  const [zohoOrgIdInput, setZohoOrgIdInput] = useState('');
  const [zohoOrgNameInput, setZohoOrgNameInput] = useState('');
  const [zohoDc, setZohoDc] = useState<'in' | 'com' | 'eu' | 'au'>('in');

  // M365 SharePoint / OneDrive input
  const [sharePointSite, setSharePointSite] = useState(
    state.microsoft365State?.sharePointSiteName || 'Firm Compliance Site'
  );
  const [sharePointLib, setSharePointLib] = useState(
    state.microsoft365State?.sharePointLibraryName || 'Shared Documents'
  );

  const connectors = useMemo(
    () => buildUniversalConnectorCatalog(state, auth.currentUser?.email, getActiveWorkspaceSessionInfo()?.email),
    [state, selectedConnector, busyConnector]
  );

  const filteredConnectors = useMemo(() => {
    return connectors.filter((c) => {
      if (sourceFilter !== 'All' && c.category !== sourceFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      return true;
    });
  }, [connectors, sourceFilter, statusFilter]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.data?.type === 'TAXMASTER_OAUTH_RESULT') {
        setOauthNotice(null);
        if (ev.data.success) {
          notify(
            `Connected ${ev.data.provider === 'zoho' ? 'Zoho Books' : 'Microsoft 365'} OAuth cleanly.`,
            'success'
          );
        } else {
          notify(ev.data.error || 'OAuth authorization did not complete.', 'error');
        }
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [notify]);

  const copyTextSafe = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
      notify(`${label} copied to clipboard.`, 'success');
    } catch {
      notify('Clipboard access blocked — select the command text manually to copy.', 'info');
    }
  };

  const handleOpenOAuthPopup = async (provider: 'microsoft' | 'zoho') => {
    setOauthNotice(null);
    try {
      const res = await fetch(`/api/oauth/${provider}/url`, {
        credentials: 'include',
        headers: getSyncHeaders({ Accept: 'application/json' }),
      });
      const json = await safeReadJson(res);
      if (!res.ok || !json.configured || !json.url) {
        const msg = json.error || 'OAuth credentials are not configured on the server yet.';
        setOauthNotice({
          provider,
          message: msg,
          redirectUri: json.redirectUri,
          webhookUrl: json.webhookUrl,
        });
        notify(
          `${msg}${json.redirectUri ? ` Callback URI: ${json.redirectUri}` : ''}`,
          'warning'
        );
        return;
      }
      const popup = window.open(json.url, `${provider}_oauth_popup`, 'width=620,height=720,noopener=no');
      if (!popup) {
        setOauthNotice({
          provider,
          message: 'Browser blocked the authorization popup inside the preview frame. Use the direct launch link below:',
          url: json.url,
          redirectUri: json.redirectUri,
          webhookUrl: json.webhookUrl,
        });
        notify('Popup blocked by browser — direct OAuth launch link shown below.', 'warning');
      }
    } catch (err: any) {
      notify(err?.message || 'Failed initiating OAuth authorization.', 'error');
    }
  };

  const handleRefreshCloudSummary = async () => {
    setBusyConnector('firebase');
    try {
      const res = await fetch('/api/cloud-sync/summary', {
        credentials: 'include',
        headers: getSyncHeaders({ Accept: 'application/json' }),
      });
      const json = await safeReadJson(res);
      if (!res.ok || !json.success) {
        notify(json.error || 'Unable to query server cloud sync queue.', 'warning');
        return;
      }
      setCloudSummary({
        pendingQueueCount: Number(json.pendingQueueCount || 0),
        failedQueueCount: Number(json.failedQueueCount || 0),
        openConflictsCount: Number(json.openConflictsCount || 0),
        appCheckConfigured: Boolean(json.appCheckConfigured),
      });
      notify('Cloud sync telemetry refreshed cleanly.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Cloud sync telemetry check failed.', 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleRefreshTallyStatus = async (silent = false) => {
    setBusyConnector('tallyprime');
    try {
      const res = await fetch('/api/integrations/tally/status', {
        credentials: 'include',
        headers: getSyncHeaders({ Accept: 'application/json' }),
      });
      const json = await safeReadJson(res);
      if (!res.ok || !json.success || !json.tallyAgentStatus) {
        if (!silent) {
          notify(json.error || 'Unable to fetch Tally Desktop Agent status.', 'warning');
        }
        return;
      }
      onMutateAccounting((prev) => ({
        ...prev,
        tallyAgentStatus: {
          ...(prev.tallyAgentStatus || { paired: false, tallyPort: 9000, queuedExportCount: 0, importedDatasets: [] }),
          ...json.tallyAgentStatus,
        },
      }));
      if (!silent) {
        notify(
          json.tallyAgentStatus.paired
            ? `Tally Agent connected (${json.tallyAgentStatus.tallyCompanyName || 'TallyPrime'})`
            : 'Tally Agent awaiting first heartbeat.',
          json.tallyAgentStatus.paired ? 'success' : 'info'
        );
      }
    } catch (err: any) {
      if (!silent) notify(err?.message || 'Failed checking Tally agent status.', 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleTestConnector = async (conn: ErpConnectionConfig) => {
    setBusyConnector(conn.connectorType);
    try {
      if (conn.connectorType === 'firebase') {
        await handleRefreshCloudSummary();
      } else if (conn.connectorType === 'google_sheets') {
        const ws = getActiveWorkspaceSessionInfo();
        setSelectedConnector('google_sheets');
        notify(
          ws?.accessToken
            ? `Google Sheets connected as ${ws.email}. Paste a Sheet ID or create a new workbook below.`
            : 'Click Sign in with Google below to authorize Google Sheets in memory.',
          ws?.accessToken ? 'success' : 'info'
        );
      } else if (conn.connectorType === 'tallyprime') {
        await handleRefreshTallyStatus(false);
      } else if (
        conn.connectorType === 'microsoft_account' ||
        conn.connectorType === 'onedrive' ||
        conn.connectorType === 'sharepoint'
      ) {
        const res = await fetch('/api/integrations/microsoft/test', {
          method: 'POST',
          credentials: 'include',
          headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
        });
        const json = await safeReadJson(res);
        notify(
          json.message || (json.success ? 'Microsoft 365 verified.' : json.error || 'Verification failed.'),
          json.success ? 'success' : 'warning'
        );
      } else if (conn.connectorType === 'sap_b1' || conn.connectorType === 'sap_s4hana') {
        const meta = (state.sapConnectionMetas || []).find(
          (s) => s.product === (conn.connectorType === 'sap_s4hana' ? 'SAP S/4HANA' : 'SAP Business One')
        );
        if (!meta) {
          setSelectedConnector(conn.connectorType);
          notify('Save SAP endpoint and server-vault credentials first.', 'warning');
          return;
        }
        const res = await fetch('/api/integrations/sap/test', {
          method: 'POST',
          credentials: 'include',
          headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ metaId: meta.id }),
        });
        const json = await safeReadJson(res);
        notify(json.message || json.error || 'SAP test finished.', res.ok && json.success ? 'success' : 'error');
      } else if (conn.connectorType === 'zoho_books') {
        const res = await fetch('/api/integrations/zoho/sync', {
          method: 'POST',
          credentials: 'include',
          headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ organizationId: state.zohoOrgMappings?.[0]?.zohoOrganizationId }),
        });
        const json = await safeReadJson(res);
        if (!res.ok || !json.success) {
          notify(json.error || 'Zoho Books API test needs OAuth connection.', 'warning');
        } else {
          notify(`Zoho Books API v3 live: ${json.chartofaccounts?.length || 0} ledgers reachable.`, 'success');
        }
      } else {
        setSelectedConnector(conn.connectorType);
        notify(`${conn.displayName} ready for XML / JSON / CSV exchange.`, 'info');
      }
    } catch (err: any) {
      notify(err?.message || `Connection test failed for ${conn.displayName}.`, 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleGenerateTallyToken = async () => {
    setBusyConnector('tally_pair');
    try {
      const res = await fetch('/api/integrations/tally/pair-token', {
        method: 'POST',
        credentials: 'include',
        headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
      });
      const json = await safeReadJson(res);
      if (!res.ok || !json.success) {
        notify(json.error || 'Could not generate Tally pairing token.', 'error');
        return;
      }
      setGeneratedPairingToken(json.pairingToken);
      setTallyServerUrl(json.serverUrl || window.location.origin);
      notify('Tally Desktop Agent pairing token generated cleanly.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Error generating Tally pairing token.', 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleDownloadTallyAgent = async () => {
    setDownloadingAgent(true);
    try {
      const res = await fetch('/api/integrations/tally/agent-script', {
        method: 'GET',
        credentials: 'include',
        headers: getSyncHeaders({ Accept: 'application/javascript, text/javascript' }),
      });
      const ctype = res.headers.get('content-type') || '';
      if (!res.ok || ctype.includes('application/json')) {
        const errJson = await safeReadJson(res);
        notify(errJson.error || `Failed downloading Desktop Agent (HTTP ${res.status}).`, 'error');
        return;
      }
      const scriptText = await res.text();
      if (!scriptText || scriptText.trim().startsWith('{')) {
        notify('Server returned an unexpected response instead of the .mjs script.', 'error');
        return;
      }
      const blob = new Blob([scriptText], { type: 'application/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'taxmaster-tally-agent.mjs';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify('Downloaded taxmaster-tally-agent.mjs cleanly.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to download Desktop Agent script.', 'error');
    } finally {
      setDownloadingAgent(false);
    }
  };

  const handleDownloadDirectTallyXml = () => {
    const vouchers = (state.accountingVouchers || []).filter(
      (v) => v.fy === activeFy && (!activeClient || v.code === activeClient) && v.status !== 'Cancelled'
    );
    const ledgers = (state.ledgerAccounts || []).filter((l) => !activeClient || l.code === activeClient);
    const xml = exportVouchersToTallyXml({
      companyName: state.clients?.find((c) => c.code === activeClient)?.name || activeClient,
      vouchers,
      ledgers,
    });
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TallyPrime_${activeClient}_${activeFy}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify(`Downloaded Tally XML (${vouchers.length} voucher(s), ${ledgers.length} ledger(s)).`, 'success');
  };

  const handleQueueTallyExport = async () => {
    const vouchers = (state.accountingVouchers || []).filter(
      (v) => v.fy === activeFy && (!activeClient || v.code === activeClient) && v.status !== 'Cancelled'
    );
    if (vouchers.length === 0) {
      notify('No approved vouchers found for active client & FY.', 'warning');
      return;
    }
    setBusyConnector('tally_queue');
    try {
      const xml = exportVouchersToTallyXml({
        companyName: state.clients?.find((c) => c.code === activeClient)?.name || activeClient,
        vouchers,
        ledgers: (state.ledgerAccounts || []).filter((l) => !activeClient || l.code === activeClient),
      });
      const res = await fetch('/api/integrations/tally/queue-export', {
        method: 'POST',
        credentials: 'include',
        headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ clientCode: activeClient, fy: activeFy, xmlPayload: xml }),
      });
      const json = await safeReadJson(res);
      if (res.ok && json.success) {
        notify(
          `Queued ${vouchers.length} voucher(s) for Tally Desktop Connector Agent (Job ${json.jobId}).`,
          'success'
        );
      } else {
        notify(json.error || 'Failed queueing Tally export.', 'error');
      }
    } catch (err: any) {
      notify(err?.message || 'Error queueing Tally export.', 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSaveSapConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyConnector('sap_save');
    try {
      const res = await fetch('/api/integrations/sap/save-config', {
        method: 'POST',
        credentials: 'include',
        headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          product: sapProduct,
          endpointUrl: sapUrl,
          companyDbOrClient: sapCompanyDb,
          systemId: sapSystemId,
          username: sapUser,
          secret: sapSecret,
          clientCode: activeClient,
          allowTunnel: sapAllowTunnel,
        }),
      });
      const json = await safeReadJson(res);
      if (!res.ok || !json.success) {
        notify(json.error || 'Failed saving SAP server vault config.', 'error');
        return;
      }
      setSapSecret('');
      onMutateAccounting((prev) => {
        const list = prev.sapConnectionMetas || [];
        const exists = list.some((m) => m.id === json.meta.id);
        return {
          ...prev,
          sapConnectionMetas: exists
            ? list.map((m) => (m.id === json.meta.id ? json.meta : m))
            : [json.meta, ...list],
        };
      }, `Configured ${sapProduct} connection (${sapCompanyDb}) in server vault`);
      notify(`${sapProduct} credentials stored securely in server vault.`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Error saving SAP configuration.', 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSyncToOneDriveOrSharePoint = async (source: 'OneDrive' | 'SharePoint') => {
    const vouchers = (state.accountingVouchers || []).filter(
      (v) => v.fy === activeFy && (!activeClient || v.code === activeClient)
    );
    const payload = JSON.stringify(
      {
        clientCode: activeClient,
        fy: activeFy,
        exportedBy: actorName,
        exportedAt: new Date().toISOString(),
        voucherCount: vouchers.length,
        vouchers,
      },
      null,
      2
    );
    setBusyConnector(source);
    try {
      const res = await fetch('/api/integrations/microsoft/onedrive/sync-file', {
        method: 'POST',
        credentials: 'include',
        headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          clientCode: activeClient,
          fy: activeFy,
          suiteId: 'accounting',
          fileName: `${activeClient}_${activeFy}_Books_Snapshot.json`,
          contentText: payload,
          source,
        }),
      });
      const json = await safeReadJson(res);
      if (!res.ok || !json.success) {
        notify(json.error || `Failed syncing to ${source}.`, 'error');
        return;
      }
      onMutateAccounting((prev) => {
        const m365 = prev.microsoft365State || {
          accountConnected: false,
          grantedScopes: [],
          oneDriveRootFolder: '/TaxMasterPro',
          files: [],
          outlookLogs: [],
        };
        return {
          ...prev,
          microsoft365State: {
            ...m365,
            sharePointSiteName: sharePointSite,
            sharePointLibraryName: sharePointLib,
            files: [json.item, ...(m365.files || [])].slice(0, 300),
          },
        };
      }, `Synced Books Snapshot to Microsoft ${source}`);
      notify(
        json.graphUploaded
          ? `Uploaded snapshot live to Microsoft ${source}.`
          : `Staged snapshot in ${source} folder hierarchy (connect Graph OAuth for live cloud push).`,
        json.graphUploaded ? 'success' : 'info'
      );
    } catch (err: any) {
      notify(err?.message || `Failed pushing snapshot to ${source}.`, 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handlePullZohoLive = async () => {
    setBusyConnector('zoho_pull');
    try {
      const mappedOrg = (state.zohoOrgMappings || []).find((m) => m.clientCode === activeClient) || state.zohoOrgMappings?.[0];
      const res = await fetch('/api/integrations/zoho/sync', {
        method: 'POST',
        credentials: 'include',
        headers: getSyncHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ organizationId: mappedOrg?.zohoOrganizationId }),
      });
      const json = await safeReadJson(res);
      if (!res.ok || !json.success) {
        notify(json.error || 'Authorize Zoho OAuth 2.0 or import Zoho JSON/CSV directly.', 'warning');
        return;
      }
      const normalized = parseZohoPayloadToNormalized(
        JSON.stringify({
          organization_name: mappedOrg?.zohoOrganizationName || activeClient,
          chartofaccounts: json.chartofaccounts || [],
          journals: json.journals || [],
        }),
        activeClient,
        activeFy
      );
      onImportNormalizedErpData({
        ...normalized,
        fileName: `zoho-live-${json.organizationId || 'org'}.json`,
      });
    } catch (err: any) {
      notify(err?.message || 'Zoho Books API pull failed.', 'error');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSaveZohoMapping = (e: React.FormEvent) => {
    e.preventDefault();
    if (!zohoOrgIdInput.trim()) return;
    const clientObj = state.clients?.find((c) => c.code === activeClient);
    const mapping: ZohoOrgMapping = {
      id: `zmap-${Date.now().toString(36)}`,
      zohoOrganizationId: zohoOrgIdInput.trim(),
      zohoOrganizationName: zohoOrgNameInput.trim() || `Zoho Org ${zohoOrgIdInput.trim()}`,
      clientCode: activeClient,
      globalClientId: clientObj?.clientId || clientObj?.code || activeClient,
      dataCenter: zohoDc,
      status: 'Connected',
      lastSyncedAt: new Date().toISOString(),
    };
    onMutateAccounting(
      (prev) => ({
        ...prev,
        zohoOrgMappings: [
          mapping,
          ...(prev.zohoOrgMappings || []).filter((z) => z.clientCode !== activeClient),
        ],
      }),
      `Mapped Zoho Org ${mapping.zohoOrganizationId} -> Client ${activeClient}`
    );
    setZohoOrgIdInput('');
    setZohoOrgNameInput('');
    notify('Zoho Organization mapped to Global Client ID.', 'success');
  };

  const handleErpFileImport = async (file: File, kind: 'tally' | 'zoho' | 'sap_b1' | 'sap_s4hana') => {
    const labelMap: Record<typeof kind, string> = {
      tally: 'TallyPrime XML',
      zoho: 'Zoho Books',
      sap_b1: 'SAP Business One',
      sap_s4hana: 'SAP S/4HANA',
    };
    const sourceLabel = labelMap[kind];
    setUploadFeedback({
      status: 'PROCESSING',
      sourceLabel,
      fileName: file.name,
      detail: 'Decoding uploaded file (UTF-8 / UTF-16 / Excel) and checking double-entry integrity...',
    });

    try {
      const buf = await file.arrayBuffer();
      if (buf.byteLength === 0) {
        const msg = `"${file.name}" is empty (0 bytes).`;
        setUploadFeedback({ status: 'WARNING', sourceLabel, fileName: file.name, detail: msg });
        notify(msg, 'warning');
        return;
      }
      const bytes = new Uint8Array(buf);
      const isBinaryOffice =
        (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
        (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf);
      const text = !isBinaryOffice ? decodeUploadedTextBuffer(buf) : '';

      const parseClientHint = explicitClient || 'AUTO';
      const fileSizeKb = Math.max(1, Math.round(buf.byteLength / 1024));
      const buildAnalysisFeedback = (res: {
        sourceSoftware: string;
        companyName?: string;
        fyDetected?: string;
        ledgers: any[];
        vouchers: any[];
        detectedDatasets?: TallyDatasetKind[];
        warnings?: string[];
      }) => {
        const totalDebit = res.vouchers.reduce((s, v) => s + Number(v.totalDebit || 0), 0);
        const totalCredit = res.vouchers.reduce((s, v) => s + Number(v.totalCredit || 0), 0);
        setUploadFeedback({
          status: res.warnings && res.warnings.length > 0 && res.ledgers.length === 0 && res.vouchers.length === 0 ? 'WARNING' : 'VALIDATED',
          sourceLabel: res.sourceSoftware,
          fileName: file.name,
          detail: `${res.ledgers.length} ledger(s) & ${res.vouchers.length} voucher(s) analyzed and synced${res.fyDetected ? ` · FY ${res.fyDetected}` : ''}.`,
          companyName: res.companyName || explicitClient || 'Auto-Resolved Client',
          fyDetected: res.fyDetected || activeFy,
          ledgerCount: res.ledgers.length,
          voucherCount: res.vouchers.length,
          totalDebit,
          totalCredit,
          datasets: (res.detectedDatasets || []).map(String),
          sampleLedgers: res.ledgers.slice(0, 5).map((l) => ({
            name: String(l.name || 'Ledger'),
            nature: String(l.nature || 'Expense'),
            openingBalance: Number(l.openingBalance || 0),
            openingType: String(l.openingType || 'Dr'),
          })),
          sampleVouchers: res.vouchers.slice(0, 5).map((v) => ({
            voucherNo: String(v.voucherNo || 'VCH'),
            voucherDate: String(v.voucherDate || ''),
            voucherType: String(v.voucherType || 'Journal'),
            narration: String(v.narration || ''),
            totalDebit: Number(v.totalDebit || 0),
          })),
          warnings: res.warnings || [],
        });
      };

      const registerErpUpload = async (res: {
        sourceSoftware: string;
        companyName?: string;
        fyDetected?: string;
      }) => {
        let serverFileId: string | undefined;
        try {
          const up = await uploadFileToServerVault({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            bytes,
            suite: 'Accounting',
            clientCode: parseClientHint !== 'AUTO' ? parseClientHint : activeClient || 'GENERAL',
            fy: res.fyDetected || activeFy,
            remarks: `ERP Connector (${res.sourceSoftware})`,
          });
          if (up.ok) serverFileId = up.meta?.fileId;
        } catch {
          // non-blocking offline fallback
        }
        onMutateAccounting((prev) =>
          registerRecognizedUploadIntoState(prev, {
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            bytes,
            serverFileId,
            originSuiteId: 'accounting',
            sourceUploader: `${res.sourceSoftware} Connector Bridge`,
            clientCodeHint: parseClientHint !== 'AUTO' ? parseClientHint : activeClient || undefined,
            fyHint: res.fyDetected || activeFy,
            actorName,
            hints: {
              entityName: res.companyName || undefined,
            },
            remarks: `${res.sourceSoftware} Connector Bridge`,
          }).nextState
        );
      };

      if (kind === 'tally') {
        const res = parseTallyXmlToNormalized(isBinaryOffice ? buf : (text || buf), parseClientHint, activeFy);
        if (res.ledgers.length === 0 && res.vouchers.length === 0) {
          const msg = 'No Tally ledgers, vouchers, Display Report rows, or SpreadsheetML tables found in file.';
          setUploadFeedback({ status: 'WARNING', sourceLabel, fileName: file.name, detail: msg });
          notify(msg, 'warning');
          return;
        }
        onImportNormalizedErpData({ ...res, fileSizeKb, fileName: file.name });
        void registerErpUpload(res);
        buildAnalysisFeedback(res);
      } else if (kind === 'zoho') {
        const res = parseZohoPayloadToNormalized(isBinaryOffice ? buf : text, parseClientHint, activeFy);
        if (res.ledgers.length === 0 && res.vouchers.length === 0) {
          const msg = 'No Zoho Books ledgers, journals, invoices, bills, or expenses found in file.';
          setUploadFeedback({ status: 'WARNING', sourceLabel, fileName: file.name, detail: msg });
          notify(msg, 'warning');
          return;
        }
        onImportNormalizedErpData({ ...res, fileSizeKb, fileName: file.name });
        void registerErpUpload(res);
        buildAnalysisFeedback(res);
      } else {
        const prod = kind === 'sap_s4hana' ? 'SAP S/4HANA' : 'SAP Business One';
        const res = parseSapOdataPayloadToNormalized(isBinaryOffice ? buf : text, prod, parseClientHint, activeFy);
        if (res.ledgers.length === 0 && res.vouchers.length === 0) {
          const msg = `No valid ${prod} Chart of Accounts or Journal Entry rows found in file.`;
          setUploadFeedback({ status: 'WARNING', sourceLabel: prod, fileName: file.name, detail: msg });
          notify(msg, 'warning');
          return;
        }
        onImportNormalizedErpData({ ...res, fileSizeKb, fileName: file.name });
        void registerErpUpload(res);
        buildAnalysisFeedback(res);
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Failed parsing ERP file.';
      setUploadFeedback({ status: 'ERROR', sourceLabel, fileName: file.name, detail: errMsg });
      notify(errMsg, 'error');
    }
  };

  const handleDownloadErpJson = (targetErp: 'zoho_books' | 'sap_b1' | 'sap_s4hana') => {
    const vouchers = (state.accountingVouchers || []).filter(
      (v) => v.fy === activeFy && (!activeClient || v.code === activeClient)
    );
    const jsonText = exportNormalizedVouchersToErpJson({
      vouchers,
      targetErp,
      clientCode: activeClient,
      fy: activeFy,
    });
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeClient}_${activeFy}_${targetErp}_export.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify(`Exported ${vouchers.length} voucher(s) in ${targetErp} schema.`, 'success');
  };

  const tallyPairingCommand = generatedPairingToken
    ? commandShell === 'powershell'
      ? `$env:TAXMASTER_PAIR_TOKEN="${generatedPairingToken}"; $env:TAXMASTER_SERVER_URL="${tallyServerUrl}"; node taxmaster-tally-agent.mjs`
      : `TAXMASTER_PAIR_TOKEN="${generatedPairingToken}" TAXMASTER_SERVER_URL="${tallyServerUrl}" node taxmaster-tally-agent.mjs`
    : '';

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#881337]" /> Universal Connectivity &amp; ERP Control Desk
          </h3>
          <p className="text-slate-500">
            Client: <strong>{explicitClient || 'Auto-Match / Create'}</strong> · FY: <strong>{activeFy}</strong> · Normalized Accounting Data Model
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer"
          >
            <option value="All">All Platforms</option>
            <option value="Cloud Platform">Cloud Platform</option>
            <option value="Google Workspace">Google Workspace</option>
            <option value="Microsoft 365">Microsoft 365</option>
            <option value="Accounting ERP">Accounting ERP</option>
            <option value="File Exchange">File Exchange</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value="Connected">Connected</option>
            <option value="Not Configured">Not Configured</option>
            <option value="Disconnected">Disconnected</option>
            <option value="Error">Error</option>
          </select>
        </div>
      </div>

      {uploadFeedback && (
        <div
          className={`rounded-xl border p-4 shadow-xs space-y-3 text-xs ${
            uploadFeedback.status === 'VALIDATED'
              ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
              : uploadFeedback.status === 'ERROR'
              ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
              : uploadFeedback.status === 'WARNING'
              ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100'
              : 'bg-sky-50 dark:bg-sky-950/35 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`px-2.5 py-1 rounded font-bold shrink-0 ${
                  uploadFeedback.status === 'VALIDATED'
                    ? 'bg-emerald-700 text-white'
                    : uploadFeedback.status === 'ERROR'
                    ? 'bg-rose-700 text-white'
                    : uploadFeedback.status === 'WARNING'
                    ? 'bg-amber-600 text-white'
                    : 'bg-[#0f2145] text-white'
                }`}
              >
                {uploadFeedback.status}
              </span>
              <div className="min-w-0">
                <div className="font-mono font-bold truncate">
                  {uploadFeedback.fileName} · {uploadFeedback.sourceLabel}
                </div>
                <div className="text-[11px] opacity-90">{uploadFeedback.detail}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {uploadFeedback.status === 'VALIDATED' && onOpenLedgers && (
                <button
                  type="button"
                  onClick={onOpenLedgers}
                  className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 font-semibold cursor-pointer"
                >
                  View Ledgers ({uploadFeedback.ledgerCount ?? 0})
                </button>
              )}
              {uploadFeedback.status === 'VALIDATED' && onOpenStatements && (
                <button
                  type="button"
                  onClick={onOpenStatements}
                  className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold hover:bg-[#162d59] cursor-pointer"
                >
                  Open Schedule III Statements →
                </button>
              )}
              <button
                type="button"
                onClick={() => setUploadFeedback(null)}
                className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss upload status"
              >
                ✕
              </button>
            </div>
          </div>

          {uploadFeedback.status === 'VALIDATED' && (
            <div className="space-y-3 pt-2 border-t border-emerald-200/80 dark:border-emerald-800/70">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-800/60 p-2.5">
                  <div className="text-[10.5px] text-slate-500">Entity / Period</div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    {uploadFeedback.companyName || 'Auto-Resolved'} · FY {uploadFeedback.fyDetected || activeFy}
                  </div>
                </div>
                <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-800/60 p-2.5">
                  <div className="text-[10.5px] text-slate-500">Ledgers Extracted</div>
                  <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {uploadFeedback.ledgerCount ?? 0} account(s)
                  </div>
                </div>
                <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-800/60 p-2.5">
                  <div className="text-[10.5px] text-slate-500">Vouchers Parsed</div>
                  <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {uploadFeedback.voucherCount ?? 0} entry(ies)
                  </div>
                </div>
                <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-800/60 p-2.5">
                  <div className="text-[10.5px] text-slate-500">Dr / Cr Balance Check</div>
                  <div className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    ₹{(uploadFeedback.totalDebit || 0).toLocaleString('en-IN')} = ₹
                    {(uploadFeedback.totalCredit || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {(uploadFeedback.sampleLedgers && uploadFeedback.sampleLedgers.length > 0) ||
              (uploadFeedback.sampleVouchers && uploadFeedback.sampleVouchers.length > 0) ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {uploadFeedback.sampleLedgers && uploadFeedback.sampleLedgers.length > 0 && (
                    <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Top Extracted Ledgers (Preview)
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {uploadFeedback.sampleLedgers.map((l, idx) => (
                          <div key={idx} className="py-1 flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium">
                              {l.name} <span className="text-slate-400">· {l.nature}</span>
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              ₹{l.openingBalance.toLocaleString('en-IN')} {l.openingType}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {uploadFeedback.sampleVouchers && uploadFeedback.sampleVouchers.length > 0 && (
                    <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Top Extracted Vouchers (Preview)
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {uploadFeedback.sampleVouchers.map((v, idx) => (
                          <div key={idx} className="py-1 flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium">
                              <span className="font-mono text-slate-500">{v.voucherDate}</span> · {v.voucherType} #{v.voucherNo}{' '}
                              {v.narration ? `· ${v.narration.slice(0, 36)}` : ''}
                            </span>
                            <span className="font-mono tabular-nums shrink-0 font-semibold">
                              ₹{v.totalDebit.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {uploadFeedback.warnings && uploadFeedback.warnings.length > 0 && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                  <strong>Validation Notes:</strong> {uploadFeedback.warnings.slice(0, 3).join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 9-Connector Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filteredConnectors.map((c) => {
          const isSelected = selectedConnector === c.connectorType;
          const isConnected = c.status === 'Connected';
          const isTesting = busyConnector === c.connectorType;
          return (
            <div
              key={c.id}
              className={`bg-white dark:bg-slate-900 rounded-xl border p-4 space-y-3 text-xs transition ${
                isSelected
                  ? 'border-[#881337] ring-1 ring-[#881337]/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {c.category}
                  </div>
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                    {c.displayName}
                  </h4>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {c.organizationName} · {c.endpointOrTenant}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold text-[11px] shrink-0 ${
                    isConnected
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : c.status === 'Error'
                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isConnected ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                  {c.status}
                </span>
              </div>

              <div className="text-[11px] text-slate-500 leading-relaxed">
                {c.capabilities.join(' · ')}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isTesting}
                  onClick={() => void handleTestConnector(c)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                >
                  {isTesting ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedConnector(c.connectorType)}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer inline-flex items-center gap-1 transition ${
                    isSelected
                      ? 'bg-[#881337] text-white'
                      : 'bg-[#0f2145] text-white hover:bg-[#162d59]'
                  }`}
                >
                  <Settings className="w-3 h-3" /> {isSelected ? 'Active Workbench' : 'Configure / Sync'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline OAuth guidance banner (replaces alert/blocked popup errors) */}
      {oauthNotice && (
        <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <strong className="font-bold">
              {oauthNotice.provider === 'zoho' ? 'Zoho Books OAuth Setup' : 'Microsoft 365 OAuth Setup'}
            </strong>
            <button
              type="button"
              onClick={() => setOauthNotice(null)}
              className="text-[11px] font-bold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <p>{oauthNotice.message}</p>
          {oauthNotice.redirectUri && (
            <div className="font-mono text-[11px] bg-white/80 dark:bg-slate-900/70 px-2.5 py-1.5 rounded border border-amber-200 dark:border-amber-800 break-all">
              Redirect URI: {oauthNotice.redirectUri}
            </div>
          )}
          {oauthNotice.url && (
            <a
              href={oauthNotice.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Authorization Window
            </a>
          )}
        </div>
      )}

      {/* Selected Connector Deep Configuration Workbench */}
      {selectedConnector === 'firebase' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Cloud className="w-4 h-4 text-[#881337]" /> Firebase Cloud Infrastructure &amp; Sync Queue Monitor
              </h3>
              <p className="text-slate-500">
                Real-time Firestore persistence, offline-queued mutations, SHA-256 integrity, and multi-device conflict resolution.
              </p>
            </div>
            <button
              type="button"
              disabled={busyConnector === 'firebase'}
              onClick={() => void handleRefreshCloudSummary()}
              className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyConnector === 'firebase' ? 'animate-spin' : ''}`} />
              Refresh Queue Telemetry
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Active Auth Session</div>
              <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {auth.currentUser?.email || state.firm?.email || 'Server Session Active'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Pending Sync Queue</div>
              <div className="font-mono font-bold text-sm text-[#0f2145] dark:text-[#f5d061] mt-0.5 tabular-nums">
                {cloudSummary ? cloudSummary.pendingQueueCount : (state.cloudSyncQueue || []).filter((q) => q.syncStatus === 'Pending').length}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Failed / Conflicts</div>
              <div className="font-mono font-bold text-sm text-rose-700 dark:text-rose-300 mt-0.5 tabular-nums">
                {cloudSummary
                  ? `${cloudSummary.failedQueueCount} / ${cloudSummary.openConflictsCount}`
                  : `${(state.cloudSyncQueue || []).filter((q) => q.syncStatus === 'Failed').length} / ${(state.cloudSyncConflicts || []).filter((c) => c.status === 'Open').length}`}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Sync Events / Vouchers</div>
              <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                {(state.cloudSyncHistory || []).length} / {(state.accountingVouchers || []).length}
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedConnector === 'google_sheets' && (
        <GoogleSheetsWorkbenchPanel
          state={state}
          clientCode={activeClient}
          fy={activeFy}
          onImportNormalizedErpData={onImportNormalizedErpData}
          onNotify={notify}
        />
      )}

      {(selectedConnector === 'microsoft_account' ||
        selectedConnector === 'onedrive' ||
        selectedConnector === 'sharepoint') && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Microsoft 365, OneDrive &amp; SharePoint Integration
              </h3>
              <p className="text-slate-500">
                Folder structure: <code>/TaxMasterPro/{activeClient}/{activeFy}/{'{suite}'}</code>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleOpenOAuthPopup('microsoft')}
                className="px-3.5 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Authorize Microsoft Graph OAuth
              </button>
              <button
                type="button"
                disabled={busyConnector === 'OneDrive'}
                onClick={() => void handleSyncToOneDriveOrSharePoint('OneDrive')}
                className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Cloud className="w-3.5 h-3.5" /> {busyConnector === 'OneDrive' ? 'Syncing...' : 'Sync Books to OneDrive'}
              </button>
              <button
                type="button"
                disabled={busyConnector === 'SharePoint'}
                onClick={() => void handleSyncToOneDriveOrSharePoint('SharePoint')}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer disabled:opacity-60"
              >
                {busyConnector === 'SharePoint' ? 'Pushing...' : 'Push to SharePoint Library'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">SharePoint Site Name</span>
              <input
                value={sharePointSite}
                onChange={(e) => setSharePointSite(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">SharePoint Document Library</span>
              <input
                value={sharePointLib}
                onChange={(e) => setSharePointLib(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="font-bold text-slate-700 dark:text-slate-300">
              Synchronized OneDrive / SharePoint Files ({state.microsoft365State?.files?.length || 0})
            </div>
            {(state.microsoft365State?.files || []).slice(0, 8).map((f) => (
              <div
                key={f.id}
                className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 truncate">
                  <span className="font-bold">[{f.source}]</span> {f.folderPath}/{f.name}
                </div>
                <span className="font-mono text-[11px] shrink-0">{f.syncStatus}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedConnector === 'tallyprime' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Terminal className="w-4 h-4 text-[#881337]" /> TallyPrime Outbound Desktop Connector Agent &amp; 27-Dataset Sync
              </h3>
              <p className="text-slate-500">
                Runs outbound-only on the operator PC against <code>http://localhost:9000</code> (never exposes local Tally port publicly).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyConnector === 'tally_pair'}
                onClick={() => void handleGenerateTallyToken()}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {busyConnector === 'tally_pair' ? 'Generating...' : 'Generate Agent Pairing Token'}
              </button>
              <button
                type="button"
                data-testid="download-tally-agent-btn"
                disabled={downloadingAgent}
                onClick={() => void handleDownloadTallyAgent()}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
              >
                {downloadingAgent ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[#881337]" />
                )}
                <span>{downloadingAgent ? 'Downloading...' : 'Download Desktop Agent (.mjs)'}</span>
              </button>
              <label className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Import Tally XML
                <input
                  type="file"
                  accept=".xml,.XML,.xls,.xlsx,.csv,.json,text/xml,application/xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleErpFileImport(f, 'tally');
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                disabled={busyConnector === 'tally_queue'}
                onClick={() => void handleQueueTallyExport()}
                className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {busyConnector === 'tally_queue' ? 'Queueing...' : 'Queue Approved Export to Tally'}
              </button>
              <button
                type="button"
                onClick={handleDownloadDirectTallyXml}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export Tally XML File
              </button>
            </div>
          </div>

          {/* Agent Telemetry Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] text-slate-500">Agent Connection</div>
              <div className={`font-bold mt-0.5 ${state.tallyAgentStatus?.paired ? 'text-emerald-700' : 'text-slate-700 dark:text-slate-300'}`}>
                {state.tallyAgentStatus?.paired ? 'Paired & Syncing' : 'Awaiting Agent Pairing'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] text-slate-500">Active Tally Company</div>
              <div className="font-bold mt-0.5 truncate">
                {state.tallyAgentStatus?.tallyCompanyName || '—'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] text-slate-500">Queued Push Jobs</div>
              <div className="font-mono font-bold mt-0.5 tabular-nums">
                {state.tallyAgentStatus?.queuedExportCount || 0}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] text-slate-500">Last Heartbeat</div>
              <div className="font-mono text-[11px] font-semibold mt-0.5 truncate">
                {state.tallyAgentStatus?.lastHeartbeatAt
                  ? fmtD(state.tallyAgentStatus.lastHeartbeatAt.slice(0, 10))
                  : 'Never'}
              </div>
            </div>
            <div className="flex items-center justify-end">
              <button
                type="button"
                disabled={busyConnector === 'tallyprime'}
                onClick={() => void handleRefreshTallyStatus(false)}
                className="w-full h-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyConnector === 'tallyprime' ? 'animate-spin' : ''}`} />
                Refresh Agent Status
              </button>
            </div>
          </div>

          {generatedPairingToken && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-amber-900 dark:text-amber-200">
                  One-Time Tally Desktop Agent Launch Command (Node.js 18+):
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCommandShell('bash')}
                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                      commandShell === 'bash' ? 'bg-[#0f2145] text-white' : 'bg-white text-slate-700 border border-amber-300'
                    }`}
                  >
                    macOS / Linux
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommandShell('powershell')}
                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                      commandShell === 'powershell' ? 'bg-[#0f2145] text-white' : 'bg-white text-slate-700 border border-amber-300'
                    }`}
                  >
                    Windows PowerShell
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyTextSafe(tallyPairingCommand, 'Tally agent command')}
                    className="px-2.5 py-0.5 rounded bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedCmd ? 'Copied' : 'Copy Command'}
                  </button>
                </div>
              </div>
              <div className="font-mono break-all select-all bg-white/80 dark:bg-slate-900/70 p-2 rounded border border-amber-200/80">
                {tallyPairingCommand}
              </div>
            </div>
          )}

          <div>
            <div className="font-bold text-slate-700 dark:text-slate-300 mb-2">
              Supported TallyPrime Datasets ({TALLY_27_DATASETS.length})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
              {TALLY_27_DATASETS.map((ds, i) => (
                <div
                  key={ds}
                  className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-[11px] truncate"
                  title={ds}
                >
                  <span className="font-mono text-slate-400 mr-1">{i + 1}.</span>
                  {ds}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {selectedConnector === 'zoho_books' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Zoho Books Official API v3, OAuth 2.0 &amp; Webhooks
              </h3>
              <p className="text-slate-500">
                Webhook Endpoint: <code>{window.location.origin}/api/integrations/zoho/webhook</code>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleOpenOAuthPopup('zoho')}
                className="px-3.5 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Authorize Zoho OAuth 2.0
              </button>
              <button
                type="button"
                disabled={busyConnector === 'zoho_pull'}
                onClick={() => void handlePullZohoLive()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyConnector === 'zoho_pull' ? 'animate-spin' : ''}`} />
                {busyConnector === 'zoho_pull' ? 'Pulling...' : 'Pull Live Books from Zoho API'}
              </button>
              <label className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Import Zoho XML / JSON / CSV
                <input
                  type="file"
                  accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,text/xml,application/xml,application/json,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleErpFileImport(f, 'zoho');
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => handleDownloadErpJson('zoho_books')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export Zoho v3 JSON
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveZohoMapping} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Zoho Organization ID *</span>
              <input
                required
                value={zohoOrgIdInput}
                onChange={(e) => setZohoOrgIdInput(e.target.value)}
                placeholder="e.g. 60012345678"
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Organization Label</span>
              <input
                value={zohoOrgNameInput}
                onChange={(e) => setZohoOrgNameInput(e.target.value)}
                placeholder="Client Zoho Entity"
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Zoho Region</span>
              <select
                value={zohoDc}
                onChange={(e) => setZohoDc(e.target.value as any)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="in">India (.zoho.in)</option>
                <option value="com">US (.zoho.com)</option>
                <option value="eu">EU (.zoho.eu)</option>
                <option value="au">AU (.zoho.com.au)</option>
              </select>
            </label>
            <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer">
              Map Org → {activeClient}
            </button>
          </form>

          {(state.zohoOrgMappings || []).length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="font-bold text-slate-700 dark:text-slate-300">
                Mapped Zoho Organizations ({state.zohoOrgMappings!.length})
              </div>
              {state.zohoOrgMappings!.map((m) => (
                <div
                  key={m.id}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div>
                    <strong>{m.zohoOrganizationName}</strong> · Org ID{' '}
                    <code className="font-mono">{m.zohoOrganizationId}</code> → Client{' '}
                    <strong>{m.clientCode}</strong> (.zoho.{m.dataCenter})
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onMutateAccounting(
                        (prev) => ({
                          ...prev,
                          zohoOrgMappings: (prev.zohoOrgMappings || []).filter((x) => x.id !== m.id),
                        }),
                        `Removed Zoho org mapping ${m.zohoOrganizationId}`
                      )
                    }
                    className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Remove Zoho mapping"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(selectedConnector === 'sap_b1' || selectedConnector === 'sap_s4hana') && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Server className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" /> SAP Business One &amp; SAP S/4HANA Integration
              </h3>
              <p className="text-slate-500">
                Credentials are encrypted/stored strictly in the server vault (never stored in browser storage or Firestore).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Import SAP XML / OData JSON
                <input
                  type="file"
                  accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,text/xml,application/xml,application/json,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleErpFileImport(f, selectedConnector === 'sap_s4hana' ? 'sap_s4hana' : 'sap_b1');
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => handleDownloadErpJson(selectedConnector === 'sap_s4hana' ? 'sap_s4hana' : 'sap_b1')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export SAP JSON
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveSapConfig} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">SAP Product Edition</span>
              <select
                value={sapProduct}
                onChange={(e) => setSapProduct(e.target.value as any)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="SAP Business One">SAP Business One (Service Layer OData v4)</option>
                <option value="SAP S/4HANA">SAP S/4HANA (Released OData APIs)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Service Layer / OData HTTPS URL *</span>
              <input
                required
                value={sapUrl}
                onChange={(e) => setSapUrl(e.target.value)}
                placeholder="https://sap-server.company.com:50000"
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">
                {sapProduct === 'SAP Business One' ? 'CompanyDB *' : 'SAP Client (e.g. 100) *'}
              </span>
              <input
                required
                value={sapCompanyDb}
                onChange={(e) => setSapCompanyDb(e.target.value)}
                placeholder={sapProduct === 'SAP Business One' ? 'SBODEMOIN' : '100'}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">System ID</span>
              <input
                value={sapSystemId}
                onChange={(e) => setSapSystemId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">API Username *</span>
              <input
                required
                value={sapUser}
                onChange={(e) => setSapUser(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Password / Token (Vault Only) *</span>
              <input
                required
                type="password"
                value={sapSecret}
                onChange={(e) => setSapSecret(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </label>
            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sapAllowTunnel}
                  onChange={(e) => setSapAllowTunnel(e.target.checked)}
                />
                Allow encrypted local connector tunnel endpoint
              </label>
              <button
                type="submit"
                disabled={busyConnector === 'sap_save'}
                className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {busyConnector === 'sap_save' ? 'Saving Vault...' : 'Save SAP Credentials to Server Vault'}
              </button>
            </div>
          </form>

          {(state.sapConnectionMetas || []).length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="font-bold text-slate-700 dark:text-slate-300">
                Saved SAP Vault Profiles ({state.sapConnectionMetas!.length})
              </div>
              {state.sapConnectionMetas!.map((m) => (
                <div
                  key={m.id}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <strong>{m.product}</strong> · <span className="font-mono">{m.companyDbOrClient}</span> ·{' '}
                    <span className="text-slate-500">{m.serviceLayerOrOdataUrl}</span>
                  </div>
                  <span className="font-mono text-[11px] font-bold">{m.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {selectedConnector === 'excel_csv' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" /> Standardized XML, JSON &amp; CSV Batch Bridge
            </h3>
            <p className="text-slate-500">
              Import or export vouchers across TallyPrime XML, Zoho Books JSON/CSV, and SAP OData JSON using the normalized Chart of Accounts schema.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-2">
              <div className="font-bold text-slate-900 dark:text-slate-100">TallyPrime XML</div>
              <div className="flex flex-wrap gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Import XML
                  <input
                    type="file"
                    accept=".xml,.XML,.xls,.xlsx,.csv,.json,text/xml,application/xml"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleErpFileImport(f, 'tally');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleDownloadDirectTallyXml}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Export XML
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-2">
              <div className="font-bold text-slate-900 dark:text-slate-100">Zoho Books XML / JSON / CSV</div>
              <div className="flex flex-wrap gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Import Zoho
                  <input
                    type="file"
                    accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,text/xml,application/xml,application/json,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleErpFileImport(f, 'zoho');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleDownloadErpJson('zoho_books')}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Export JSON
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-2">
              <div className="font-bold text-slate-900 dark:text-slate-100">SAP XML / OData JSON</div>
              <div className="flex flex-wrap gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Import SAP
                  <input
                    type="file"
                    accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,text/xml,application/xml,application/json,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleErpFileImport(f, 'sap_b1');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleDownloadErpJson('sap_b1')}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Export JSON
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Connector Activity Log */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Database className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" /> External ERP &amp; Cloud Sync Activity Log
          </h4>
          {(state.connectorActivityLogs || []).length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllConnectorLogs((p) => !p)}
              className="text-[11px] font-semibold text-[#0f2145] dark:text-[#f5d061] underline cursor-pointer"
            >
              {showAllConnectorLogs ? 'Show Latest 6' : `Show All (${(state.connectorActivityLogs || []).length})`}
            </button>
          )}
        </div>
        {(state.connectorActivityLogs || []).length === 0 ? (
          <p className="text-slate-500">No external connector activity logged yet.</p>
        ) : (
          <div className="space-y-1.5">
            {(state.connectorActivityLogs || [])
              .slice(0, showAllConnectorLogs ? 30 : 6)
              .map((log) => (
                <div
                  key={log.id}
                  className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-bold uppercase text-[11px]">{log.connectorType}</span> ·{' '}
                    <span className="font-semibold">{log.action}</span> · {log.message}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{fmtD(log.timestamp.slice(0, 10))}</span>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
};
