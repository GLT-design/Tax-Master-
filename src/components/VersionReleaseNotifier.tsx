import React, { useCallback, useEffect, useState } from 'react';
import { UpdatePackageManifest } from '../types';
import { checkForUpdatesApi, fetchUpdateCenterStatus } from '../utils/sync';
import { useUiFeedback } from './UiFeedback';
import { ArrowUpRight, CheckCircle2, RefreshCw, Sparkles } from 'lucide-react';

const NOTIFIED_SIGNATURE_KEY = 'taxmaster_notified_update_sig';

export function buildPendingUpdateSignature(packages: UpdatePackageManifest[]): string {
  const pending = packages.filter((p) => p.status !== 'Installed' && p.status !== 'Rejected');
  if (pending.length === 0) return '';
  return pending
    .map((p) => `${p.id}@${p.version}`)
    .sort()
    .join('|');
}

export function notifyOnceForPendingUpdates(
  packages: UpdatePackageManifest[],
  notify: (title: string, type?: 'success' | 'error' | 'warning' | 'info', detail?: string) => void
): number {
  const pending = packages.filter((p) => p.status !== 'Installed' && p.status !== 'Rejected');
  if (pending.length === 0) return 0;

  const signature = buildPendingUpdateSignature(packages);
  try {
    const prevSig = sessionStorage.getItem(NOTIFIED_SIGNATURE_KEY);
    if (prevSig === signature) return pending.length;
    sessionStorage.setItem(NOTIFIED_SIGNATURE_KEY, signature);
  } catch {
    // ignore storage errors
  }

  const lead = pending[0];
  notify(
    `New Release Ready: ${lead.title} (v${lead.version})`,
    'info',
    pending.length > 1
      ? `${pending.length} compliance updates ready to install in Update Center.`
      : lead.description || 'Open Update Center to review release notes and install.'
  );
  return pending.length;
}

interface VersionReleaseNotifierProps {
  collapsed?: boolean;
  currentVersion: string;
  onOpenUpdateCenter?: () => void;
  onPendingCountChange?: (count: number) => void;
  variant?: 'light' | 'blue';
}

export const VersionReleaseNotifier: React.FC<VersionReleaseNotifierProps> = ({
  collapsed = false,
  currentVersion,
  onOpenUpdateCenter,
  onPendingCountChange,
  variant = 'light',
}) => {
  const { notify } = useUiFeedback();
  const [liveAppVersion, setLiveAppVersion] = useState<string>(currentVersion);
  const [pendingPackages, setPendingPackages] = useState<UpdatePackageManifest[]>([]);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState<boolean>(false);

  useEffect(() => {
    setLiveAppVersion(currentVersion);
  }, [currentVersion]);

  const pollStatus = useCallback(async () => {
    const res = await fetchUpdateCenterStatus();
    if (!res?.success || !Array.isArray(res.packages)) return;
    if (res.appVersion) setLiveAppVersion(res.appVersion);
    if (res.lastScheduledRunAt) setLastCheckedAt(res.lastScheduledRunAt);
    const pending = res.packages.filter(
      (p) => p.status !== 'Installed' && p.status !== 'Rejected'
    );
    setPendingPackages(pending);
    onPendingCountChange?.(pending.length);
    notifyOnceForPendingUpdates(res.packages, notify);
  }, [notify, onPendingCountChange]);

  useEffect(() => {
    void pollStatus();
    const timer = setInterval(() => {
      void pollStatus();
    }, 45000);
    return () => clearInterval(timer);
  }, [pollStatus]);

  const handleManualCheck = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const res = await checkForUpdatesApi(true);
      if (res.success && Array.isArray(res.packages)) {
        const pending = res.packages.filter(
          (p) => p.status !== 'Installed' && p.status !== 'Rejected'
        );
        setPendingPackages(pending);
        setLastCheckedAt(res.lastScheduledRunAt || new Date().toISOString());
        onPendingCountChange?.(pending.length);
        if (pending.length > 0) {
          notify(
            `${pending.length} Compliance Update(s) Available`,
            'info',
            `${pending[0].title} (v${pending[0].version}) is ready to review.`
          );
        } else {
          notify('Software Up to Date', 'success', `Running v${liveAppVersion} with latest statutory rules.`);
        }
      } else if (res.error) {
        notify('Update Check Failed', 'warning', res.error);
      }
    } finally {
      setChecking(false);
    }
  };

  const lead = pendingPackages[0] || null;
  const hasPending = pendingPackages.length > 0;
  const isBlue = variant === 'blue';

  if (collapsed) {
    return (
      <div className="px-2 pb-2">
        <button
          type="button"
          onClick={() => (hasPending && onOpenUpdateCenter ? onOpenUpdateCenter() : void handleManualCheck())}
          title={
            hasPending && lead
              ? `Version & Release · ${pendingPackages.length} update(s) ready: v${lead.version}`
              : `Version & Release · v${liveAppVersion} (Check for updates)`
          }
          className={`relative w-full flex items-center justify-center p-2 rounded-lg border transition cursor-pointer ${
            isBlue
              ? hasPending
                ? 'bg-[#881337] border-[#f5d061]/60 text-white hover:bg-[#9f1239]'
                : 'bg-[#162f61]/80 border-white/15 text-blue-100 hover:bg-white/15'
              : hasPending
              ? 'bg-[#fff1f2] border-[#fecdd3] text-[#881337] hover:bg-[#ffe4e6]'
              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
          }`}
          aria-label="Version and Release Status"
        >
          {checking ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : hasPending ? (
            <Sparkles className={`w-4 h-4 ${isBlue ? 'text-[#f5d061]' : 'text-[#881337]'}`} />
          ) : (
            <CheckCircle2 className={`w-4 h-4 ${isBlue ? 'text-emerald-300' : 'text-emerald-600'}`} />
          )}
          {hasPending && (
            <span className="absolute -top-1.5 -right-1 min-w-[16px] h-4 px-1 rounded bg-[#881337] text-white font-mono text-[9px] font-bold tabular-nums flex items-center justify-center border border-white/60">
              {pendingPackages.length}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="px-3 pb-2">
      <div
        className={`rounded-xl border p-2.5 space-y-2 text-[11px] ${
          isBlue
            ? hasPending
              ? 'bg-gradient-to-br from-[#881337]/75 to-[#162f61]/90 border-[#f5d061]/55 text-white'
              : 'bg-[#142c5c]/80 border-[#284c90]/80 text-slate-100'
            : hasPending
            ? 'bg-[#fff8f9] border-[#fecdd3] text-slate-900'
            : 'bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`font-bold uppercase tracking-wider text-[10px] truncate ${
              isBlue ? 'text-[#f5d061]' : 'text-[#881337]'
            }`}
          >
            Version &amp; Release
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`font-mono font-bold text-[10.5px] tabular-nums ${
                isBlue ? 'text-white' : 'text-slate-800'
              }`}
            >
              v{liveAppVersion}
            </span>
            <button
              type="button"
              onClick={() => void handleManualCheck()}
              disabled={checking}
              title="Check for API software & statutory updates"
              aria-label="Check for updates"
              className={`p-1 rounded border cursor-pointer disabled:opacity-50 ${
                isBlue
                  ? 'border-white/20 bg-white/10 hover:bg-white/20 text-[#f5d061]'
                  : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-600'
              }`}
            >
              <RefreshCw
                className={`w-3 h-3 ${
                  checking ? (isBlue ? 'animate-spin text-[#f5d061]' : 'animate-spin text-[#881337]') : ''
                }`}
              />
            </button>
          </div>
        </div>

        {hasPending && lead ? (
          <div className="space-y-1.5">
            <div className={`font-bold leading-snug line-clamp-2 ${isBlue ? 'text-white' : 'text-slate-900'}`}>
              {lead.title}
            </div>
            <div
              className={`flex items-center justify-between gap-2 text-[10.5px] ${
                isBlue ? 'text-blue-100' : 'text-slate-600'
              }`}
            >
              <span
                className={`font-mono tabular-nums font-semibold ${
                  isBlue ? 'text-[#f5d061]' : 'text-[#881337]'
                }`}
              >
                v{lead.version}
              </span>
              <span className="tabular-nums">
                {pendingPackages.length} ready
              </span>
            </div>
            {onOpenUpdateCenter && (
              <button
                type="button"
                onClick={onOpenUpdateCenter}
                className={`w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg font-bold text-[10.5px] cursor-pointer transition ${
                  isBlue
                    ? 'bg-[#881337] hover:bg-[#9f1239] border border-[#f5d061]/55 text-white'
                    : 'bg-[#881337] hover:bg-[#9f1239] text-white'
                }`}
              >
                <span>Review &amp; Install</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        ) : (
          <div
            className={`flex items-center justify-between gap-2 text-[10.5px] ${
              isBlue ? 'text-blue-100' : 'text-slate-600'
            }`}
          >
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                isBlue ? 'text-emerald-300' : 'text-emerald-700'
              }`}
            >
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span>Up to date</span>
            </span>
            {onOpenUpdateCenter && (
              <button
                type="button"
                onClick={onOpenUpdateCenter}
                className={`text-[10.5px] font-bold hover:underline cursor-pointer ${
                  isBlue ? 'text-[#f5d061]' : 'text-[#881337]'
                }`}
              >
                Releases
              </button>
            )}
          </div>
        )}

        {lastCheckedAt && (
          <div
            className={`text-[9.5px] font-mono tabular-nums truncate ${
              isBlue ? 'text-blue-200/75' : 'text-slate-400'
            }`}
          >
            Checked {new Date(lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
        )}
      </div>
    </div>
  );
};
