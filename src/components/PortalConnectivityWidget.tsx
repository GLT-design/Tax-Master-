import React from 'react';
import { GOV_PORTAL_DIRECTORY, assertSafeHttpsUrl } from '../utils/govPortalDirectory';
import { CheckCircle2, ExternalLink, Globe, KeyRound, ShieldCheck } from 'lucide-react';
import { getAuraCardProps } from '../utils/aura3d';

export type PortalKey = 'GSTN' | 'Income Tax' | 'TRACES';
export type PortalHealthStatus = 'Ready' | 'Up' | 'Maintenance' | 'Down';
export type DiagnosticScenario = 'official_directory';

export interface PortalStatusSnapshot {
  key: PortalKey;
  label: string;
  url: string;
  status: PortalHealthStatus;
  latencyMs: number;
  httpCode: number;
  checkedAt: string;
  detail: string;
}

const PORTAL_QUICK_MAP: Array<{ key: PortalKey; portalId: string }> = [
  { key: 'GSTN', portalId: 'gst_portal' },
  { key: 'Income Tax', portalId: 'it_efiling' },
  { key: 'TRACES', portalId: 'traces' },
];

interface PortalConnectivityWidgetProps {
  highlightPortal: PortalKey;
  onOpenPortalManager?: () => void;
  activeClientCode?: string;
}

export const PortalConnectivityWidget: React.FC<PortalConnectivityWidgetProps> = ({
  highlightPortal,
  onOpenPortalManager,
  activeClientCode,
}) => {
  const ordered = [...PORTAL_QUICK_MAP].sort((a, b) =>
    a.key === highlightPortal ? -1 : b.key === highlightPortal ? 1 : 0
  );

  return (
    <div
      {...getAuraCardProps(2, -2, 1.002)}
      className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3"
    >
      <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-[#d4af37]" />
            <span>Official Government Portals &amp; Guided Access</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Direct HTTPS launch to verified GSTN, Income Tax e-Filing &amp; TRACES portals · Primary focus: {highlightPortal}
            {activeClientCode ? ` · Client ${activeClientCode}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>No Passwords Stored</span>
          </span>
          {onOpenPortalManager && (
            <button
              type="button"
              onClick={onOpenPortalManager}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#091326] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#f5d061]" />
              <span>Portal Access Vault (16 Portals)</span>
            </button>
          )}
        </div>
      </div>

      <div className="aura-card-content aura-stage grid grid-cols-1 md:grid-cols-3 gap-3">
        {ordered.map((item) => {
          const spec = GOV_PORTAL_DIRECTORY.find((g) => g.id === item.portalId);
          if (!spec) return null;
          const safeUrl = assertSafeHttpsUrl(spec.officialUrl);
          const isPrimary = item.key === highlightPortal;
          return (
            <div
              key={item.key}
              {...getAuraCardProps(3.5, -2.5, 1.008)}
              className={`aura-suite-card backdrop-blur-md rounded-lg border p-3 transition-colors ${
                isPrimary
                  ? 'bg-slate-50/95 dark:bg-slate-800/80 border-[#0f2145]/40 dark:border-[#f5d061]/50'
                  : 'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="aura-card-content">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                      {spec.shortName}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {spec.category} · ID: {spec.identifierType}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>HTTPS</span>
                  </span>
                </div>

                <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    {spec.authRequirements.slice(0, 2).join(' + ')}
                  </span>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#0f2145] dark:text-[#f5d061] hover:underline shrink-0"
                    >
                      <span>Launch Portal</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
