import React, { useEffect, useState } from 'react';
import { SupportPublicConfig } from '../types';
import { fetchPublicSupportConfig } from '../utils/sync';
import { ClientAssistancePanel } from './ClientAssistancePanel';
import { ArrowRight, Headphones, Lock, ShieldCheck } from 'lucide-react';

interface PublicClientSupportPageProps {
  onGoToInternalPortal: () => void;
}

export const PublicClientSupportPage: React.FC<PublicClientSupportPageProps> = ({
  onGoToInternalPortal,
}) => {
  const [config, setConfig] = useState<SupportPublicConfig>({
    firmName: 'TAXMASTER PRO PRACTICE HUB',
    firmTagline: 'Chartered Accountants & Statutory Compliance Desk',
    teamsMeetingUrl: '',
    teamsConfigured: false,
    supportHours: 'Mon–Sat · 10:00 AM to 6:30 PM IST',
  });

  useEffect(() => {
    let mounted = true;
    void fetchPublicSupportConfig().then((res) => {
      if (mounted && res.success && res.config) {
        setConfig(res.config);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#fdf9fa] via-[#f8fafc] to-[#eef2f6] text-slate-900 font-sans flex flex-col">
      {/* Clean Isolated Public Top Bar (Zero internal suite data or navigation) */}
      <header className="bg-white border-t-2 border-t-[#881337] border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/image_1_1b6305d3.jpg"
              alt={config.firmName}
              referrerPolicy="no-referrer"
              className="h-10 w-10 object-contain bg-white p-0.5 rounded-lg border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black tracking-tight text-slate-900 truncate">
                {config.firmName}
              </div>
              <div className="text-[11px] font-medium text-slate-500 truncate">
                Client Assistance &amp; Remote Support Access Portal
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Public Support Portal</span>
            </span>
            <button
              type="button"
              onClick={onGoToInternalPortal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold cursor-pointer transition"
            >
              <Lock className="w-3.5 h-3.5 text-[#881337]" />
              <span>Staff Workspace Login</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#881337]">
              <Headphones className="w-3.5 h-3.5" />
              <span>External Client Service Desk</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
              Client Discussion, Screen Sharing &amp; Technical Support
            </h1>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              Launch our inbuilt encrypted Screen-Sharing &amp; Video Room directly in your browser, submit a consultation request, join a Microsoft Teams meeting, or initiate client-approved remote troubleshooting via AnyDesk or UltraViewer. This portal is strictly isolated from all internal accounting, tax, GST, and TDS databases.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1 shrink-0 md:max-w-[280px]">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Strict Privacy &amp; Consent</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Screen-sharing, microphone, camera, and remote access sessions never start silently and always require your explicit consent in the browser room or Teams/AnyDesk/UltraViewer.
            </p>
          </div>
        </div>

        <ClientAssistancePanel source="Public Client URL" isAdmin={false} />
      </main>

      <footer className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 text-center text-[11px] text-slate-500 border-t border-slate-200/70">
        {config.firmName} · Isolated Public Client Support Access · Support Hours: {config.supportHours}
      </footer>
    </div>
  );
};
