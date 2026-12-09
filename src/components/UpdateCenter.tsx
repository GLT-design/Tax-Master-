import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
  DueDateCalendarItem,
  OfficialSourceStatus,
  StatutoryRuleVersion,
  UpdateHistoryEntry,
  UpdatePackageManifest,
  UpdateSettingsPolicy,
  UpdateSuiteScope,
} from '../types';
import {
  approveUpdatePackageApi,
  checkForUpdatesApi,
  configureUpdateSchedulerApi,
  downloadUpdatePackageApi,
  fetchAiServiceStatus,
  fetchServerIntegritySummary,
  fetchUpdateCenterStatus,
  installUpdatePackagesApi,
  rollbackUpdateVersionApi,
  runOfficialSourceMonitorApi,
  ServerIntegritySummary,
} from '../utils/sync';
import { defaultUpdatePolicy, fmtD } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  AlertTriangle,
  ArrowDownToLine,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCode2,
  Globe,
  History,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { SuiteKpiCard } from './ExecutiveDashboardKit';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { getAuraCardProps } from '../utils/aura3d';

interface UpdateCenterProps {
  state: AppState;
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onUpdatePolicy: (policy: UpdateSettingsPolicy) => void;
  onApplyServerUpdateResult: (payload: {
    appVersion?: string;
    suiteVersions?: Record<UpdateSuiteScope, string>;
    statutoryRuleVersions?: StatutoryRuleVersion[];
    dueDateCalendar?: DueDateCalendarItem[];
    updateHistory?: UpdateHistoryEntry[];
    summary: string;
  }) => void;
}

const ALL_SCOPES: UpdateSuiteScope[] = [
  'GST Suite',
  'Income Tax & ITR Suite',
  'TDS/TCS Suite',
  'Accounting & Bank Reconciliation Suite',
  'Common Utilities & Maintenance Suite',
  'Centralized Master Data',
];

const SUITE_MODULES_MAP: Record<UpdateSuiteScope, string[]> = {
  'GST Suite': ['GST Return Forms', 'GST Validation Engine', 'GST Due Date Calendar', 'GST JSON Import / Export'],
  'Income Tax & ITR Suite': ['ITR Forms', 'Tax Computation Engine', 'Section Rules (1961 & 2025)', 'ITR JSON Import / Export', 'TDS/IT Due Date Rules'],
  'TDS/TCS Suite': ['TDS Forms & Formats', 'TDS Section Codes (1961 / 2025)', 'TDS Rates', 'FVU Validation Rules', 'TDS Due Dates'],
  'Accounting & Bank Reconciliation Suite': ['Accounting Features', 'Bank Reconciliation Rules', 'Financial Reporting Formats', 'MSME 43B(h) Ageing'],
  'Common Utilities & Maintenance Suite': ['Document Vault Controls', 'Security Updates', 'Backup / Restore Engine', 'MCA / ROC Utilities'],
  'Centralized Master Data': ['Updated Statutory Lists', 'Updated Bank Lists', 'Updated Due Date Rules', 'Updated Rate & Section Masters'],
};

export const UpdateCenter: React.FC<UpdateCenterProps> = ({
  state,
  activeTab,
  onChangeTab,
  onUpdatePolicy,
  onApplyServerUpdateResult,
}) => {
  const policy: UpdateSettingsPolicy = state.appSettings?.updatePolicy || defaultUpdatePolicy();
  const [packages, setPackages] = useState<UpdatePackageManifest[]>([]);
  const [sources, setSources] = useState<OfficialSourceStatus[]>([]);
  const [lastScheduledRunAt, setLastScheduledRunAt] = useState<string | null>(null);
  const [signingMode, setSigningMode] = useState<string>('Local Node HMAC-SHA256 Key');
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string>('');
  const [bannerMessage, setBannerMessage] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const [detailPkg, setDetailPkg] = useState<UpdatePackageManifest | null>(null);
  const [approvalModal, setApprovalModal] = useState<{
    packageIds: string[];
    blocked: Array<{ id: string; title: string; reason: string }>;
  } | null>(null);
  const [installReport, setInstallReport] = useState<{
    stepsLog: Array<{ step: string; detail: string; status: 'done' | 'blocked' }>;
    backupFileName?: string;
    installedCount: number;
    historyEntry?: UpdateHistoryEntry;
  } | null>(null);

  const { notify, confirmAction } = useUiFeedback();
  const [ruleSuiteFilter, setRuleSuiteFilter] = useState<string>('all');
  const [ruleActFilter, setRuleActFilter] = useState<string>('all');
  const [pkgCategoryFilter, setPkgCategoryFilter] = useState<string>('all');
  const [serverIntegrity, setServerIntegrity] = useState<ServerIntegritySummary | null>(null);
  const [aiStatus, setAiStatus] = useState<{ available: boolean; model: string; message: string } | null>(null);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    const [res, integ, ai] = await Promise.all([
      fetchUpdateCenterStatus(),
      fetchServerIntegritySummary(),
      fetchAiServiceStatus(),
    ]);
    if (res?.success) {
      setPackages(res.packages || []);
      setSources(res.sources || []);
      setLastScheduledRunAt(res.lastScheduledRunAt || null);
      setSigningMode(res.signingMode || 'Local Node HMAC-SHA256 Key');
    }
    if (integ) setServerIntegrity(integ);
    if (ai) {
      setAiStatus({
        available: ai.configured,
        model: ai.model,
        message: ai.configured ? 'Configured' : 'GEMINI_API_KEY not set',
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const pendingPackages = useMemo(
    () => packages.filter((p) => p.status !== 'Installed' && p.status !== 'Rejected'),
    [packages]
  );

  const installedPackages = useMemo(
    () => packages.filter((p) => p.status === 'Installed'),
    [packages]
  );

  const currentSuiteVersions = state.suiteVersions || {
    'GST Suite': '4.2.0',
    'Income Tax & ITR Suite': '4.2.0',
    'TDS/TCS Suite': '4.2.0',
    'Accounting & Bank Reconciliation Suite': '4.2.0',
    'Common Utilities & Maintenance Suite': '4.2.0',
    'Centralized Master Data': '4.2.0',
  };

  const adminName =
    (state.appUsers || []).find((u) => u.role === 'Admin')?.name || 'Principal Partner (Admin)';

  const handleCheckUpdates = async () => {
    setBusyAction('Checking official portals & update manifest...');
    setBannerMessage(null);
    const res = await checkForUpdatesApi(true);
    setBusyAction('');
    if (!res.success) {
      setBannerMessage({ type: 'err', text: res.error || 'Update check failed' });
      return;
    }
    if (res.packages) setPackages(res.packages);
    if (res.sources) setSources(res.sources);
    if (res.lastScheduledRunAt !== undefined) setLastScheduledRunAt(res.lastScheduledRunAt || null);
    setBannerMessage({
      type: res.availableCount && res.availableCount > 0 ? 'warn' : 'ok',
      text: res.message || 'Update check completed.',
    });
  };

  const handleScanPortalsOnly = async () => {
    setBusyAction('Scanning 7 official government & statutory portals...');
    setBannerMessage(null);
    const res = await runOfficialSourceMonitorApi();
    setBusyAction('');
    if (!res.success) {
      setBannerMessage({ type: 'err', text: res.error || 'Official monitor failed' });
      return;
    }
    if (res.sources) setSources(res.sources);
    if (res.lastScheduledRunAt !== undefined) setLastScheduledRunAt(res.lastScheduledRunAt || null);
    const reachableCount = (res.sources || []).filter((s) => s.reachable).length;
    setBannerMessage({
      type: reachableCount > 0 ? 'ok' : 'warn',
      text: `Official source scan finished: ${reachableCount} of ${(res.sources || []).length} HTTPS endpoints responded directly from this runtime.`,
    });
  };

  const handleDownloadPackage = async (pkgId: string) => {
    setBusyAction('Downloading & verifying SHA-256 + HMAC-SHA256 package...');
    setBannerMessage(null);
    const res = await downloadUpdatePackageApi(pkgId);
    setBusyAction('');
    if (!res.success) {
      setBannerMessage({ type: 'err', text: res.error || 'Package download/verification failed' });
      return;
    }
    if (res.packages) setPackages(res.packages);
    setBannerMessage({
      type: 'ok',
      text: `Package verified (${res.verification}) and staged in data/updates/packages/.`,
    });
  };

  const handleDecision = async (pkgId: string, decision: 'approve' | 'reject' | 'remind_later') => {
    setBusyAction('Recording administrator decision...');
    const res = await approveUpdatePackageApi(pkgId, decision, adminName);
    setBusyAction('');
    if (!res.success) {
      setBannerMessage({ type: 'err', text: res.error || 'Could not update approval state' });
      return;
    }
    if (res.packages) setPackages(res.packages);
    setBannerMessage({
      type: 'ok',
      text:
        decision === 'approve'
          ? 'Update approved by Administrator and ready for installation.'
          : decision === 'reject'
          ? 'Update rejected and excluded from automated installation.'
          : 'Reminder deferred for 24 hours.',
    });
  };

  const executeInstall = async (packageIds: string[], adminApprovedIds: string[] = []) => {
    setBusyAction('Running pre-update backup, cryptographic verification & non-destructive migration...');
    setBannerMessage(null);
    const res = await installUpdatePackagesApi({
      packageIds,
      adminApprovedIds,
      adminName,
      policy,
    });
    setBusyAction('');

    if (res.requiresAdminApproval && res.blockedByPolicy) {
      setApprovalModal({ packageIds, blocked: res.blockedByPolicy });
      return;
    }

    if (!res.success) {
      setBannerMessage({ type: 'err', text: res.error || 'Update installation failed' });
      return;
    }

    if (res.packages) setPackages(res.packages);
    setInstallReport({
      stepsLog: res.stepsLog || [],
      backupFileName: res.backupFileName,
      installedCount: res.installedCount || 0,
      historyEntry: res.historyEntry,
    });
    onApplyServerUpdateResult({
      appVersion: res.appVersion,
      suiteVersions: res.suiteVersions,
      statutoryRuleVersions: res.statutoryRuleVersions,
      dueDateCalendar: res.dueDateCalendar,
      updateHistory: res.updateHistory,
      summary: `Installed ${res.installedCount} signed update(s) → v${res.appVersion} (Backup: ${res.backupFileName})`,
    });
    setBannerMessage({
      type: 'ok',
      text: `Installed ${res.installedCount} update package(s) cleanly. Pre-update backup: ${res.backupFileName}`,
    });
  };

  const handleUpdateAllSuites = () => {
    if (pendingPackages.length === 0) {
      setBannerMessage({ type: 'ok', text: 'All available suites & statutory definitions are already installed.' });
      return;
    }
    const ids = pendingPackages.map((p) => p.id);
    const alreadyApprovedIds = pendingPackages.filter((p) => !p.requiresApproval).map((p) => p.id);
    void executeInstall(ids, alreadyApprovedIds);
  };

  const handleUpdateIndividualSuite = (suite: UpdateSuiteScope) => {
    const suitePkgs = pendingPackages.filter((p) => p.affectedSuites.includes(suite));
    if (suitePkgs.length === 0) {
      setBannerMessage({ type: 'ok', text: `${suite} is already on the latest available manifest version.` });
      return;
    }
    const ids = suitePkgs.map((p) => p.id);
    const alreadyApprovedIds = suitePkgs.filter((p) => !p.requiresApproval).map((p) => p.id);
    void executeInstall(ids, alreadyApprovedIds);
  };

  const handleRollback = async (historyId: string) => {
    const ok = await confirmAction({
      title: 'Rollback Update Package?',
      message: 'A pre-rollback backup will be saved first, and all client, tax, document & accounting entries created after the update will remain 100% intact.',
      confirmLabel: 'Rollback Version',
      danger: true,
    });
    if (!ok) return;
    setBusyAction('Creating pre-rollback backup & restoring previous configuration...');
    const res = await rollbackUpdateVersionApi(historyId, adminName);
    setBusyAction('');
    if (!res.success) {
      setBannerMessage({ type: 'err', text: res.error || 'Rollback failed' });
      notify(res.error || 'Rollback failed', 'error');
      return;
    }
    if (res.packages) setPackages(res.packages);
    setInstallReport(null);
    onApplyServerUpdateResult({
      appVersion: res.appVersion,
      suiteVersions: res.suiteVersions,
      statutoryRuleVersions: res.statutoryRuleVersions,
      dueDateCalendar: res.dueDateCalendar,
      updateHistory: res.updateHistory,
      summary: res.message || `Rolled back cleanly to v${res.appVersion}`,
    });
    setBannerMessage({
      type: 'ok',
      text: res.message || 'Rollback completed without data loss.',
    });
    notify(res.message || 'Rollback completed without data loss.', 'success');
  };

  const filteredRules = useMemo(() => {
    return (state.statutoryRuleVersions || []).filter((r) => {
      if (ruleSuiteFilter !== 'all' && r.suite !== ruleSuiteFilter) return false;
      if (ruleActFilter !== 'all' && !r.act.toLowerCase().includes(ruleActFilter.toLowerCase())) return false;
      return true;
    });
  }, [state.statutoryRuleVersions, ruleSuiteFilter, ruleActFilter]);

  return (
    <div className="aura-stage space-y-5">
      {/* Executive Update Center Hero Strip */}
      <section
        {...getAuraCardProps(2, -1)}
        className="aura-suite-card backdrop-blur-md rounded-xl overflow-hidden shadow-xs border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100"
      >
        <div className="aura-card-content p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#881337] dark:text-rose-300">
              <Sparkles className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
              <span>Automatic Software Update Center · All Suites + Master Data</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              TAXMASTER PRO Release &amp; Statutory Sync Engine
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Installed Baseline: <span className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">v{state.appVersion || '4.2.0'}</span> ·{' '}
              Pending Packages: <span className="font-mono font-bold text-slate-900 dark:text-white">{pendingPackages.length}</span> ·{' '}
              Signing: <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">{signingMode}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => void handleCheckUpdates()}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer transition whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 text-[#0f2145] dark:text-[#f5d061] ${busyAction ? 'animate-spin' : ''}`} />
              <span>Check for Updates</span>
            </button>
            <button
              onClick={handleUpdateAllSuites}
              disabled={Boolean(busyAction) || pendingPackages.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#881337] hover:bg-[#9f1239] disabled:opacity-50 text-white text-xs font-black tracking-wide shadow-sm cursor-pointer transition whitespace-nowrap"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>
                {pendingPackages.length > 0
                  ? `UPDATE ALL SUITES NOW (${pendingPackages.length})`
                  : 'ALL PACKAGES INSTALLED'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Sub-Navigation */}
      <SuiteSubTabStrip
        ariaLabel="Update Center Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={[
          { id: 'overview', label: `Update Feed & Notifications (${pendingPackages.length})`, icon: <RefreshCw className="w-3.5 h-3.5" /> },
          { id: 'suites', label: 'Suite Versions (5 + Master)', icon: <Layers className="w-3.5 h-3.5" /> },
          { id: 'sources', label: `Official Portal Monitor (${sources.length || 7})`, icon: <Globe className="w-3.5 h-3.5" /> },
          { id: 'rules', label: `Statutory Rule Versions (${(state.statutoryRuleVersions || []).length})`, icon: <BookOpen className="w-3.5 h-3.5" /> },
          { id: 'policy', label: 'Admin Policy & Auto-Update', icon: <Sliders className="w-3.5 h-3.5" /> },
          { id: 'history', label: `History & Rollback (${(state.updateHistory || []).length})`, icon: <History className="w-3.5 h-3.5" /> },
          { id: 'architecture', label: 'Deployment & Security', icon: <Server className="w-3.5 h-3.5" /> },
        ]}
      />

      {/* Live Feedback Banner */}
      {busyAction && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-bold flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
          <span>{busyAction}</span>
        </div>
      )}

      {bannerMessage && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            bannerMessage.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : bannerMessage.type === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button onClick={() => setBannerMessage(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Detailed Post-Update 15-Step Verification Report */}
      {installReport && (
        <div className="bg-white rounded-xl border border-emerald-300 shadow-xs p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-bold text-emerald-800 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>
                Post-Update Execution &amp; Data Integrity Report ({installReport.installedCount} package(s) installed)
              </span>
            </div>
            <button onClick={() => setInstallReport(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {installReport.stepsLog.map((s, i) => (
              <div key={i} className="p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-200">
                <div className="font-bold text-emerald-900">{s.step}</div>
                <div className="text-slate-700 mt-0.5">{s.detail}</div>
              </div>
            ))}
          </div>
          {installReport.backupFileName && (
            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
              Rollback Backup Archive: <strong>data/backups/{installReport.backupFileName}</strong> · User data counts verified unchanged.
            </div>
          )}
        </div>
      )}

      {/* TAB 1: OVERVIEW & UPDATE NOTIFICATIONS FEED */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <SuiteKpiCard
              label="Available / Pending"
              value={pendingPackages.length}
              sublabel={`${pendingPackages.filter((p) => p.requiresApproval).length} awaiting Admin approval`}
              tone={pendingPackages.length > 0 ? 'amber' : 'navy'}
              icon={<ArrowDownToLine className="w-4 h-4" />}
            />
            <SuiteKpiCard
              label="Installed Packages"
              value={installedPackages.length}
              sublabel="SHA-256 + HMAC verified"
              tone="emerald"
              icon={<ShieldCheck className="w-4 h-4" />}
            />
            <SuiteKpiCard
              label="Monitor Schedule"
              value={policy.monitoringFrequency}
              sublabel={lastScheduledRunAt ? `Last: ${new Date(lastScheduledRunAt).toLocaleString()}` : 'Manual scan ready'}
              tone="default"
              icon={<Clock className="w-4 h-4" />}
            />
            <SuiteKpiCard
              label="Statutory Rule Versions"
              value={(state.statutoryRuleVersions || []).length}
              sublabel="Historical 1961 + 2025 preserved"
              tone="burgundy"
              icon={<BookOpen className="w-4 h-4" />}
              onClick={() => onChangeTab('rules')}
            />
          </div>

          <div
            {...getAuraCardProps(1.8, -2, 1.002)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
          >
            <div className="aura-card-content px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Release &amp; Amendment Packages</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cryptographically signed packages covering Statutory, Portal API, Section Codes, Tax Rates, Accounting Rules &amp; Security.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={pkgCategoryFilter}
                  onChange={(e) => setPkgCategoryFilter(e.target.value)}
                  className="border border-slate-300 rounded-md px-2.5 py-1 text-xs font-semibold bg-slate-50"
                >
                  <option value="all">All Update Categories ({packages.length})</option>
                  {Array.from(new Set(packages.map((p) => p.category))).map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <button
                  onClick={() => void refreshStatus()}
                  className="text-xs font-bold text-[#0f2145] hover:underline cursor-pointer"
                >
                  Refresh Manifest
                </button>
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading update manifest...</div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {packages
                  .filter((p) => pkgCategoryFilter === 'all' || p.category === pkgCategoryFilter)
                  .map((pkg) => {
                  const isInstalled = pkg.status === 'Installed';
                  const isRejected = pkg.status === 'Rejected';
                  return (
                    <div key={pkg.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs hover:bg-slate-50/70">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800">
                            v{pkg.version}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">{pkg.title}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                              isInstalled
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : isRejected
                                ? 'bg-slate-100 text-slate-500 dark:text-slate-400 border-slate-200'
                                : pkg.requiresApproval
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-100 dark:bg-slate-800 text-[#0f2145] dark:text-[#f5d061] border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {pkg.status}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{pkg.description}</p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          <span>Category: <strong className="text-slate-700">{pkg.category}</strong></span>
                          <span>Effective: {fmtD(pkg.effectiveDate)} ({pkg.fy})</span>
                          <span>Source: {pkg.sourceWebsite}</span>
                          <span>SHA-256: {pkg.sha256.slice(0, 12)}...</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {pkg.affectedSuites.map((s) => (
                            <span key={s} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10.5px] font-semibold">
                              {s}
                            </span>
                          ))}
                          {pkg.affectedSuites.some((s) => s.includes('Income Tax')) && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-mono">
                              Proformas: PRF-D01 · PRF-E01..02
                            </span>
                          )}
                          {pkg.affectedSuites.some((s) => s.includes('TDS')) && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-mono">
                              Proformas: PRF-F01
                            </span>
                          )}
                          {pkg.affectedSuites.some((s) => s.includes('GST')) && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-mono">
                              Proformas: PRF-G01
                            </span>
                          )}
                          {pkg.affectedSuites.some((s) => s.includes('Accounting')) && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-mono">
                              Proformas: PRF-C01 · PRF-K01
                            </span>
                          )}
                        </div>
                        {pkg.requiresApproval && pkg.approvalReason && (
                          <div className="text-[11px] text-amber-800 font-semibold flex items-center gap-1">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            <span>{pkg.approvalReason}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => setDetailPkg(pkg)}
                          className="px-2.5 py-1.5 rounded border border-slate-300 hover:bg-slate-100 font-semibold cursor-pointer"
                        >
                          View Details
                        </button>
                        {!isInstalled && !isRejected && (
                          <>
                            {!pkg.downloadedAt && (
                              <button
                                onClick={() => void handleDownloadPackage(pkg.id)}
                                className="px-2.5 py-1.5 rounded border border-slate-300 hover:bg-slate-100 font-semibold cursor-pointer"
                              >
                                Download Update
                              </button>
                            )}
                            {pkg.requiresApproval && (
                              <button
                                onClick={() => void handleDecision(pkg.id, 'approve')}
                                className="px-2.5 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                              >
                                Approve Update
                              </button>
                            )}
                            <button
                              onClick={() => void executeInstall([pkg.id], pkg.requiresApproval ? [] : [pkg.id])}
                              className="px-3 py-1.5 rounded bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                            >
                              Install Update
                            </button>
                            <button
                              onClick={() => void handleDecision(pkg.id, 'remind_later')}
                              className="px-2.5 py-1.5 rounded border border-slate-300 text-slate-600 dark:text-slate-300 hover:bg-slate-100 font-semibold cursor-pointer"
                            >
                              Remind Later
                            </button>
                            <button
                              onClick={() => void handleDecision(pkg.id, 'reject')}
                              className="px-2.5 py-1.5 rounded border border-rose-200 text-rose-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 font-semibold cursor-pointer"
                            >
                              Reject Update
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SUITE-WISE VERSION MATRIX */}
      {activeTab === 'suites' && (
        <div className="aura-stage grid grid-cols-1 md:grid-cols-2 gap-4">
          {ALL_SCOPES.map((scope) => {
            const ver = currentSuiteVersions[scope] || '4.2.0';
            const suitePending = pendingPackages.filter((p) => p.affectedSuites.includes(scope));
            return (
              <div
                key={scope}
                {...getAuraCardProps(2.5, -2)}
                className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="aura-card-content space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">{scope}</h3>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        Installed Suite Version: <strong className="text-[#0f2145] dark:text-[#f5d061]">v{ver}</strong>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                        suitePending.length === 0
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {suitePending.length === 0 ? 'Current Manifest Installed' : `${suitePending.length} Pending`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-700">Connected Modules:</span>{' '}
                    {SUITE_MODULES_MAP[scope].join(' → ')}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {suitePending.length > 0
                      ? `Next: v${suitePending[0].version} (${suitePending[0].category})`
                      : 'No pending releases for this suite'}
                  </div>
                  <button
                    onClick={() => handleUpdateIndividualSuite(scope)}
                    disabled={suitePending.length === 0 || Boolean(busyAction)}
                    className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] disabled:opacity-40 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Update Suite
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: OFFICIAL PORTAL MONITORING (ALL 7 SOURCES) */}
      {activeTab === 'sources' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                Official Government &amp; Statutory Portal Monitoring (§45.2)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Monitors official government, CBDT, CBIC/GSTN, TRACES, ICAI, MCA &amp; RBI channels only — never scrapes unofficial third-party sites.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <select
                value={policy.monitoringFrequency}
                onChange={async (e) => {
                  const freq = e.target.value as 'Daily' | 'Weekly' | 'Manual';
                  onUpdatePolicy({ ...policy, monitoringFrequency: freq });
                  await configureUpdateSchedulerApi(freq);
                }}
                className="border border-slate-300 rounded-md px-2.5 py-1.5 font-bold bg-slate-50"
              >
                <option value="Daily">Monitor: Daily</option>
                <option value="Weekly">Monitor: Weekly</option>
                <option value="Manual">Monitor: Manual</option>
              </select>
              <button
                onClick={() => void handleScanPortalsOnly()}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
                <span>Probe Official Portals</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Official Portal &amp; URL</th>
                  <th className="py-2.5 px-3">Suite Scope</th>
                  <th className="py-2.5 px-3">Monitored Channel</th>
                  <th className="py-2.5 px-3 text-center">Reachability</th>
                  <th className="py-2.5 px-3">Last Checked &amp; Diagnostic</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sources.map((src) => (
                  <tr key={src.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{src.portalName}</div>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[#0f2145] hover:underline"
                      >
                        {src.url} <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-700">{src.suite}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 text-[11px]">{src.channelType}</td>
                    <td className="py-2.5 px-3 text-center">
                      {src.reachable ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10.5px]">
                          <CheckCircle2 className="w-3 h-3" /> HTTP {src.httpStatus}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-bold text-[10.5px]">
                          <Clock className="w-3 h-3" /> {src.lastCheckedAt ? 'Manifest Fallback' : 'Not Probed'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">
                      <div>{src.message}</div>
                      {src.lastCheckedAt && (
                        <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                          {new Date(src.lastCheckedAt).toLocaleString()} {src.contentHash ? `· Hash ${src.contentHash}` : ''}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Official Reference Library Cards & Historical Statute Archive */}
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-4">
            <div className="p-3 rounded-lg bg-amber-50 text-slate-800 border border-amber-200 border-l-4 border-l-[#d4af37] text-xs">
              <strong className="text-[#9a6b06]">Historical Statute Archive Notice:</strong>{' '}
              Statutory working papers, Form 3CD clauses, TDS sections (192–206C), and ITR schemas governed by{' '}
              <strong>Income-tax Act, 1961 &amp; Rules 1962</strong> (up to FY 2025-26 / AY 2026-27 &amp; prior reassessments) remain permanently locked and immutable alongside TY 2026-27+ <strong>Income-tax Act, 2025 &amp; Rules 2026</strong> updates.
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2.5">
                Official Statutory Reference Library (Proforma &amp; Schema Governance)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {[
                  { title: 'ICAI ASB & Auditing Standards', org: 'icai.org · SA 200–700 / AS / Ind AS', url: 'https://www.icai.org', scope: 'PRF-B01..04 · PRF-C01..02 · 23 Audit Papers' },
                  { title: 'ICAI Direct Tax Committee (DTC)', org: 'icai.org · Tax Audit Guidance Note & 3CD', url: 'https://www.icai.org', scope: 'PRF-E01..02 · 44-Clause 3CD & 43B(h)' },
                  { title: 'ITD Return Schemas (1961 Act)', org: 'incometax.gov.in · AY 2026-27 & Earlier', url: 'https://www.incometax.gov.in', scope: 'PRF-D01 · ITR-1..7 · Rules 1962 Archive' },
                  { title: 'New 2025 IT Forms & Rules 2026 Tracker', org: 'incometaxindia.gov.in · TY 2026-27+', url: 'https://www.incometaxindia.gov.in', scope: 'Clauses 392–394 · Cl. 63 Tax Audit · Rules 2026' },
                  { title: 'CBIC / GSTN Portal & Schemas', org: 'gst.gov.in · GSTR-1..11 / E-Invoice IRN', url: 'https://www.gst.gov.in', scope: 'PRF-G01 · IMS / GSTR-2B · ITC 17(5)' },
                  { title: 'MCA V3 & Schedule III Portal', org: 'mca.gov.in · AOC-4 / MGT-7 / Form 8 & 11', url: 'https://www.mca.gov.in', scope: 'PRF-C01 · PRF-K01 · ROC & LLP Compliance' },
                ].map((card) => (
                  <a
                    key={card.title}
                    href={card.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] dark:hover:border-[#d4af37] transition block"
                  >
                    <div className="flex items-center justify-between gap-2 font-bold text-[#0f2145] dark:text-[#f5d061]">
                      <span className="truncate">{card.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{card.org}</div>
                    <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 mt-1">{card.scope}</div>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: VERSION-CONTROLLED STATUTORY RULE REGISTRY (§45.7) */}
      {activeTab === 'rules' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                Version-Controlled Statutory Rule Database (§45.7)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Historical rules (e.g. Income-tax Act, 1961 up to FY 2025-26) are permanently preserved alongside TY 2026-27+ (Act 2025) &amp; updated GST/ICAI rules.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={ruleSuiteFilter}
                onChange={(e) => setRuleSuiteFilter(e.target.value)}
                className="border border-slate-300 rounded px-2 py-1.5 font-semibold bg-slate-50"
              >
                <option value="all">All Suites</option>
                {ALL_SCOPES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select
                value={ruleActFilter}
                onChange={(e) => setRuleActFilter(e.target.value)}
                className="border border-slate-300 rounded px-2 py-1.5 font-semibold bg-slate-50"
              >
                <option value="all">All Acts / Frameworks</option>
                <option value="1961">Income-tax Act, 1961</option>
                <option value="2025">Income-tax Act, 2025</option>
                <option value="CGST">CGST Act, 2017</option>
                <option value="ICAI">ICAI / Accounting</option>
                <option value="Companies">Companies Act / MCA</option>
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] sticky top-0">
                <tr>
                  <th className="py-2 px-3">Act &amp; Rule</th>
                  <th className="py-2 px-3">Section · Form</th>
                  <th className="py-2 px-3">Rate &amp; Due Date</th>
                  <th className="py-2 px-3">Validation Rule</th>
                  <th className="py-2 px-3">Effective · FY/AY/TY</th>
                  <th className="py-2 px-3">Source &amp; Version</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRules.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{r.act}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.rule} · {r.notification}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">{r.section}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">{r.form}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{r.statutoryRate}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Due: {r.dueDate}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-700 max-w-xs">{r.validationRule}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      <div>Eff: {fmtD(r.effectiveDate)}</div>
                      <div className="text-slate-500 dark:text-slate-400">FY {r.fy} / AY {r.ay} / TY {r.ty}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <div className="font-bold text-emerald-700">
                        v{r.updateVersion} · {r.verificationStatus}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 truncate max-w-[200px]">{r.sourceDocument}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: ADMIN APPROVAL POLICY & AUTO-UPDATE SETTINGS (§45.6) */}
      {activeTab === 'policy' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-5 text-xs">
          <div>
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
              Administrator Approval &amp; Auto-Update Settings (§45.6)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Statutory tax rate, section code, accounting, and database schema updates respect explicit approval locks below and never execute silently when restricted.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="font-bold text-slate-900 dark:text-slate-100 uppercase text-[11px] tracking-wider">
                Automatic Monitoring &amp; Non-Statutory Sync
              </div>
              {(
                [
                  ['autoCheckUpdates', 'Automatically check for updates'],
                  ['autoDownloadUpdates', 'Automatically download verified packages'],
                  ['autoInstallNonStatutory', 'Automatically install non-statutory performance/UI updates'],
                  ['autoApplyVerifiedStatutory', 'Automatically apply verified statutory minor updates'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-2 py-1 cursor-pointer">
                  <span className="font-semibold text-slate-800">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(policy[key])}
                    onChange={(e) => onUpdatePolicy({ ...policy, [key]: e.target.checked })}
                    className="accent-[#0f2145]"
                  />
                </label>
              ))}
            </div>

            <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2.5">
              <div className="font-bold text-amber-950 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>Mandatory Administrator Approval Locks</span>
              </div>
              {(
                [
                  ['requireApprovalTaxRates', 'Require approval before modifying tax rates'],
                  ['requireApprovalSectionCodes', 'Require approval before modifying section codes'],
                  ['requireApprovalAccountingRules', 'Require approval before modifying accounting rules'],
                  ['requireApprovalDbChanges', 'Require approval before database schema changes'],
                  ['requireApprovalMajorUpdates', 'Require approval before major suite updates'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-2 py-1 cursor-pointer">
                  <span className="font-semibold text-slate-800">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(policy[key])}
                    onChange={(e) => onUpdatePolicy({ ...policy, [key]: e.target.checked })}
                    className="accent-[#0f2145]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <label className="flex flex-col gap-1">
              <span className="font-bold text-slate-700">Monitoring Frequency</span>
              <select
                value={policy.monitoringFrequency}
                onChange={async (e) => {
                  const freq = e.target.value as 'Daily' | 'Weekly' | 'Manual';
                  onUpdatePolicy({ ...policy, monitoringFrequency: freq });
                  await configureUpdateSchedulerApi(freq);
                }}
                className="border border-slate-300 rounded p-2 font-bold bg-slate-50"
              >
                <option value="Daily">Daily (24h Server Scheduler)</option>
                <option value="Weekly">Weekly (7d Server Scheduler)</option>
                <option value="Manual">Manual Only</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold text-slate-700">Trusted Update Server Endpoint</span>
              <input
                value={policy.trustedUpdateServerUrl}
                onChange={(e) => onUpdatePolicy({ ...policy, trustedUpdateServerUrl: e.target.value })}
                className="border border-slate-300 rounded p-2 font-mono"
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 6: UPDATE HISTORY & NON-DESTRUCTIVE ROLLBACK (§45.9) */}
      {activeTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
              Update History &amp; Safe Version Rollback Audit Log (§45.9)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Every update logs version transition, modules updated, admin approval, validation outcome, disk backup filename, and rollback capability preserving all client/tax/accounting records.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Date &amp; Version</th>
                  <th className="py-2.5 px-3">Package &amp; Modules</th>
                  <th className="py-2.5 px-3">Source &amp; Approval</th>
                  <th className="py-2.5 px-3">Validation &amp; Backup</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Rollback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(state.updateHistory || []).map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono">
                      <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                        v{h.previousVersion} → v{h.currentVersion}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {h.updateDate} {h.updateTime}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{h.packageTitle}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {h.updatedModules.join(' · ')}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <div className="font-semibold text-slate-700">{h.administratorApproval}</div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono truncate max-w-[180px]">{h.updateSource}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <div className="text-emerald-800 font-semibold">{h.validationResults}</div>
                      {h.backupFileName && (
                        <div className="font-mono text-slate-500 dark:text-slate-400 mt-0.5">Backup: {h.backupFileName}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                          h.installationStatus === 'Success'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : h.installationStatus === 'Rolled Back'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-rose-50 text-rose-800 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {h.installationStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {h.rollbackStatus === 'Available' ? (
                        <button
                          onClick={() => void handleRollback(h.id)}
                          disabled={Boolean(busyAction)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-950 text-white font-bold text-[11px] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Rollback
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-semibold">{h.rollbackStatus}</span>
                      )}
                    </td>
                  </tr>
                ))}
                {(state.updateHistory || []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No updates installed yet in this workspace. Click "UPDATE ALL SUITES NOW" or install an individual suite package to create a versioned history &amp; rollback entry.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 7: SECURITY & PRODUCTION DEPLOYMENT TRANSPARENCY (§45.5 & §45.10) */}
      {activeTab === 'architecture' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-[#d4af37]" />
              <span>Executed Live in Local Express Update Runtime</span>
            </h3>
            <ul className="space-y-2 text-slate-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Signed Update Package Store (<code className="font-mono">data/updates/</code>):</strong> Computes canonical SHA-256 digests and verifies HMAC-SHA256 signatures via <code className="font-mono">crypto.timingSafeEqual</code> before staging or installing packages.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Automatic Pre-Update &amp; Pre-Rollback Backups (<code className="font-mono">data/backups/</code>):</strong> Writes complete state snapshots to disk before any migration and verifies client, filing, document &amp; accounting counts post-install.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Non-Destructive Rule Versioning &amp; Rollback:</strong> Appends new rules/due-date extensions without overwriting historical Act 1961 rules, and rollback preserves all user records added after the update.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Live Official HTTPS Diagnostics:</strong> Directly probes all 7 official portals (GSTN, Income Tax, CBDT, TRACES, ICAI, MCA, RBI) when outbound TLS is permitted.
                </span>
              </li>
            </ul>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Server className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              <span>External Deployment Infrastructure Requirements (§45.10)</span>
            </h3>
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
              <strong>Operational Honesty Notice:</strong> The embedded Update Center executes real local disk verification, backup, rule migration, and HTTPS probes inside the Node server. Full internet-wide distribution requires the external hosting components below:
            </div>
            <ul className="space-y-2 text-slate-700">
              <li className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Trusted Update Server (<code className="font-mono">{policy.trustedUpdateServerUrl}</code>):</strong> Production CDN / HTTPS release server hosting signed release manifests and binary/JSON patch bundles.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Public Key / HSM Management (<code className="font-mono">UPDATE_SIGNING_SECRET</code>):</strong> Dedicated KMS/Ed25519 signing keys injected via environment secrets rather than local workspace key derivation.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Always-On Cron / Scheduler Worker:</strong> External systemd/Cloud Scheduler cron job to keep Daily/Weekly polling running even when the local dev process restarts.
                </span>
              </li>
            </ul>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3 lg:col-span-2">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Live AI Model &amp; Database Integrity Diagnostics</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Schema Version</div>
                <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">v{serverIntegrity?.schemaVersion ?? state.schemaVersion ?? 5}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Server DB Size</div>
                <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {serverIntegrity?.stateSizeBytes !== undefined
                    ? `${(serverIntegrity.stateSizeBytes / 1024).toFixed(1)} KB`
                    : '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Gemini AI Engine</div>
                <div className={`font-bold mt-0.5 ${aiStatus?.available ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {aiStatus ? (aiStatus.available ? aiStatus.model : 'Key Pending') : 'Checking...'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Unbalanced Vouchers</div>
                <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">{serverIntegrity?.unbalancedVouchers ?? 0}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Package Details Modal */}
      {detailPkg && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-2xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="px-4 py-3 border-b bg-slate-50 flex justify-between items-center">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">
                Package Details: v{detailPkg.version} ({detailPkg.id})
              </strong>
              <button onClick={() => setDetailPkg(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">{detailPkg.title}</div>
              <p className="text-slate-600 dark:text-slate-300">{detailPkg.description}</p>
              <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                <div>Category: <strong>{detailPkg.category}</strong></div>
                <div>Status: <strong>{detailPkg.status}</strong></div>
                <div>Effective: <strong>{fmtD(detailPkg.effectiveDate)}</strong></div>
                <div>FY/AY/TY: <strong>{detailPkg.fy} / {detailPkg.ay} / {detailPkg.ty}</strong></div>
                <div className="col-span-2 truncate">Source Doc: <strong>{detailPkg.sourceDocument}</strong></div>
                <div className="col-span-2 truncate">SHA-256: <strong>{detailPkg.sha256}</strong></div>
                <div className="col-span-2 truncate">HMAC-SHA256: <strong>{detailPkg.hmacSignature}</strong></div>
              </div>
              <div>
                <div className="font-bold text-slate-800 mb-1">Planned Non-Destructive Migrations:</div>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
                  {detailPkg.migrationsSummary.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  onClick={() => setDetailPkg(null)}
                  className="px-4 py-1.5 border rounded font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Administrator Approval Lock Confirmation Modal (§45.6) */}
      {approvalModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-lg w-full border-t-4 border-t-[#d4af37] overflow-hidden">
            <div className="px-4 py-3 border-b bg-slate-50 flex justify-between items-center">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                <span>Administrator Approval Required (§45.6)</span>
              </strong>
              <button onClick={() => setApprovalModal(null)} className="cursor-pointer">
                <XCircle className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-700">
                Your configured Update Policy locks automatic installation for the package(s) below because they modify Tax Rates, Section Codes, or Accounting Rules:
              </p>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 rounded-lg bg-amber-50/40">
                {approvalModal.blocked.map((b) => (
                  <div key={b.id} className="p-2.5">
                    <div className="font-bold text-slate-900 dark:text-slate-100">{b.title}</div>
                    <div className="text-[11px] text-amber-800 font-semibold mt-0.5">{b.reason}</div>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Signing Administrator: <strong>{adminName}</strong>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t">
                <button
                  onClick={() => {
                    const nonBlocked = approvalModal.packageIds.filter(
                      (id) => !approvalModal.blocked.some((b) => b.id === id)
                    );
                    setApprovalModal(null);
                    if (nonBlocked.length > 0) {
                      void executeInstall(nonBlocked, []);
                    }
                  }}
                  className="px-3 py-1.5 border rounded font-semibold cursor-pointer"
                >
                  Install Approved Non-Locked Only
                </button>
                <button
                  onClick={() => {
                    const allIds = approvalModal.packageIds;
                    const approvedIds = approvalModal.packageIds;
                    setApprovalModal(null);
                    void executeInstall(allIds, approvedIds);
                  }}
                  className="px-4 py-1.5 bg-[#0f2145] hover:bg-[#162d59] text-white font-bold rounded cursor-pointer"
                >
                  Approve &amp; Install All
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
