import React, { useState } from 'react';
import { FirmInfo, SuiteId } from '../types';
import { DigitalClock } from './DigitalClock';
import { CA_LOGO_LOCK_PATH } from '../config/suiteThemes';
import {
  CaMonogramBadge,
  EmblemSuiteKey,
  SuitePedestalEmblem,
} from './SuitePedestalEmblem';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';

interface LoginLockScreenProps {
  firm: FirmInfo;
  lockReason?: string;
  showDefaultAdminHint?: boolean;
  onAuthenticate: (
    loginId: string,
    password: string,
    preferredSuite?: SuiteId
  ) => Promise<{ ok: boolean; error?: string }>;
}

interface LockSuiteTile {
  key: string;
  suiteId: SuiteId;
  emblemKey: EmblemSuiteKey;
  label: string;
  borderGlow: string;
}

const LOCK_SUITE_TILES: LockSuiteTile[] = [
  {
    key: 'gst',
    suiteId: 'gst',
    emblemKey: 'gst',
    label: 'GST',
    borderGlow: 'rgba(34, 211, 238, 0.42)',
  },
  {
    key: 'incometax',
    suiteId: 'incometax',
    emblemKey: 'incometax',
    label: 'Income Tax & ITR',
    borderGlow: 'rgba(167, 139, 250, 0.42)',
  },
  {
    key: 'tds',
    suiteId: 'tds',
    emblemKey: 'tds',
    label: 'TDS & TCS',
    borderGlow: 'rgba(251, 191, 36, 0.42)',
  },
  {
    key: 'accounting',
    suiteId: 'accounting',
    emblemKey: 'accounting',
    label: 'Accounting & Banking',
    borderGlow: 'rgba(52, 211, 153, 0.42)',
  },
  {
    key: 'audit',
    suiteId: 'audit',
    emblemKey: 'audit',
    label: 'Audit & Assurance',
    borderGlow: 'rgba(96, 165, 250, 0.42)',
  },
  {
    key: 'company_tax',
    suiteId: 'company_tax',
    emblemKey: 'company_tax',
    label: 'Company & ROC',
    borderGlow: 'rgba(192, 132, 252, 0.42)',
  },
  {
    key: 'payroll',
    suiteId: 'payroll',
    emblemKey: 'payroll',
    label: 'Payroll & Compliance',
    borderGlow: 'rgba(45, 212, 191, 0.42)',
  },
  {
    key: 'client_vault',
    suiteId: 'utilities',
    emblemKey: 'client_vault',
    label: 'Client Vault',
    borderGlow: 'rgba(251, 191, 36, 0.45)',
  },
  {
    key: 'utilities',
    suiteId: 'utilities',
    emblemKey: 'utilities',
    label: 'Utilities',
    borderGlow: 'rgba(148, 163, 184, 0.42)',
  },
];

function splitBrandHeading(rawFirmName: string): { primary: string; secondary: string } {
  const cleaned = rawFirmName.trim();
  if (!cleaned || /^taxmaster\s*pro\s*practice\s*hub$/i.test(cleaned)) {
    return { primary: 'TAXMASTER PRO', secondary: 'PRACTICE HUB' };
  }
  const idx = cleaned.toUpperCase().indexOf('PRACTICE HUB');
  if (idx > 0) {
    return {
      primary: cleaned.slice(0, idx).trim(),
      secondary: cleaned.slice(idx).trim(),
    };
  }
  return { primary: cleaned.toUpperCase(), secondary: 'PRACTICE HUB' };
}

export const LoginLockScreen: React.FC<LoginLockScreenProps> = ({
  firm,
  lockReason,
  showDefaultAdminHint = false,
  onAuthenticate,
}) => {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedTileKey, setSelectedTileKey] = useState<string | null>(null);

  const firmName = (firm?.name || 'TAXMASTER PRO PRACTICE HUB').trim() || 'TAXMASTER PRO PRACTICE HUB';
  const heading = splitBrandHeading(firmName);
  const firmTagline =
    (firm?.tagline || '').trim() ||
    'Integrated Chartered Accountant Practice, Taxation, Audit & Compliance Platform';
  const logoSrc = firm?.logo || CA_LOGO_LOCK_PATH;
  const configuredTimeZone = (firm as { timezone?: string } | undefined)?.timezone;

  const selectedTile = LOCK_SUITE_TILES.find((tile) => tile.key === selectedTileKey) || null;

  const cycleSuiteSelection = (dir: -1 | 1) => {
    const curIdx = selectedTileKey
      ? LOCK_SUITE_TILES.findIndex((t) => t.key === selectedTileKey)
      : -1;
    const nextIdx =
      curIdx < 0
        ? dir > 0
          ? 0
          : LOCK_SUITE_TILES.length - 1
        : (curIdx + dir + LOCK_SUITE_TILES.length) % LOCK_SUITE_TILES.length;
    setSelectedTileKey(LOCK_SUITE_TILES[nextIdx].key);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = loginId.trim();
    if (!cleanId || !password) {
      setErrorMsg('Enter your Operator Login ID and Workspace Password.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await onAuthenticate(cleanId, password, selectedTile?.suiteId);
      if (!res.ok) {
        setErrorMsg(res.error || 'Invalid credentials. Workspace remains locked.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to verify credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#040E27] text-white flex items-center justify-center px-4 py-6 sm:px-8 lg:px-12 xl:px-16">
      {/* Full-Bleed Midnight Navy, Royal Blue & Gold Sweeping Silk Ribbon Backdrop + Golden Security Shield Horizon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 22% 35%, rgba(23, 78, 166, 0.58) 0%, rgba(11, 32, 82, 0.92) 45%, rgba(4, 14, 39, 1) 100%)',
          }}
        />
        <div
          className="absolute bottom-[10%] left-[26%] w-[460px] h-[360px] rounded-full blur-[95px] opacity-30"
          style={{
            background:
              'radial-gradient(circle, rgba(242, 202, 102, 0.65) 0%, rgba(23, 78, 166, 0) 72%)',
          }}
        />

        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full"
        >
          <defs>
            <linearGradient id="tmGoldRibbonTop" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F9DF8B" stopOpacity="0.92" />
              <stop offset="45%" stopColor="#D6A948" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#7C5714" stopOpacity="0.35" />
            </linearGradient>
            <linearGradient id="tmGoldRibbonBottom" x1="0%" y1="0%" x2="100%" y2="80%">
              <stop offset="0%" stopColor="#FCE79C" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#D8A73E" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#091A38" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id="tmBlueRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2563EB" stopOpacity="0.52" />
              <stop offset="50%" stopColor="#103582" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#040E27" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="tmScalesGold" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFE9A3" stopOpacity="0.55" />
              <stop offset="60%" stopColor="#C99634" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#5E400C" stopOpacity="0.18" />
            </linearGradient>
            <linearGradient id="tmDeskSurface" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#0C1B3D" stopOpacity="0.25" />
              <stop offset="40%" stopColor="#07122B" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#030919" stopOpacity="0.98" />
            </linearGradient>
          </defs>

          <path
            d="M 160,-40 C 420,90 610,270 790,560 L 930,560 C 760,240 540,55 290,-40 Z"
            fill="url(#tmBlueRibbon)"
          />
          <path
            d="M 270,-40 C 520,120 680,310 835,610 L 895,610 C 745,295 570,95 335,-40 Z"
            fill="url(#tmBlueRibbon)"
            opacity="0.7"
          />
          <path
            d="M 390,-20 C 575,155 705,365 785,680 L 732,680 C 660,380 535,175 348,-20 Z"
            fill="url(#tmGoldRibbonTop)"
            opacity="0.72"
          />
          <path
            d="M 358,-20 C 542,175 675,385 752,700"
            fill="none"
            stroke="#FCE79C"
            strokeOpacity="0.55"
            strokeWidth="2.5"
          />
          <path
            d="M -20,250 C 65,365 70,505 -20,625 Z"
            fill="url(#tmGoldRibbonBottom)"
            opacity="0.82"
          />
          <path
            d="M 0,680 Q 720,645 1440,685 L 1440,900 L 0,900 Z"
            fill="url(#tmDeskSurface)"
          />
          <g transform="translate(540, 445)" opacity="0.72">
            <rect x="64" y="218" width="72" height="10" rx="5" fill="url(#tmScalesGold)" />
            <rect x="78" y="206" width="44" height="12" rx="4" fill="url(#tmScalesGold)" />
            <rect x="96" y="42" width="8" height="166" rx="4" fill="url(#tmScalesGold)" />
            <circle cx="100" cy="36" r="8" fill="url(#tmScalesGold)" />
            <path
              d="M 28,54 Q 100,36 172,54"
              fill="none"
              stroke="url(#tmScalesGold)"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <line x1="34" y1="54" x2="18" y2="128" stroke="#E5C068" strokeOpacity="0.42" strokeWidth="1.8" />
            <line x1="34" y1="54" x2="50" y2="128" stroke="#E5C068" strokeOpacity="0.42" strokeWidth="1.8" />
            <path d="M 12,128 Q 34,152 56,128 Z" fill="url(#tmScalesGold)" />
            <line x1="166" y1="54" x2="150" y2="128" stroke="#E5C068" strokeOpacity="0.42" strokeWidth="1.8" />
            <line x1="166" y1="54" x2="182" y2="128" stroke="#E5C068" strokeOpacity="0.42" strokeWidth="1.8" />
            <path d="M 144,128 Q 166,152 188,128 Z" fill="url(#tmScalesGold)" />
          </g>
          <path
            d="M -40,625 C 125,705 290,775 495,910 L 355,910 C 175,815 45,765 -40,735 Z"
            fill="url(#tmGoldRibbonBottom)"
            opacity="0.9"
          />
          <path
            d="M -40,680 C 145,760 285,820 420,910 L 295,910 C 165,835 40,795 -40,775 Z"
            fill="url(#tmBlueRibbon)"
            opacity="0.95"
          />
        </svg>
      </div>

      {/* Main Centered Two-Column Content Grid */}
      <div className="relative z-10 w-full max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* LEFT COLUMN — Preserved Original CA Logo + Concept Gold Security Shield & Monogram + Preserved Live Digital Clock */}
        <section
          aria-label="TaxMaster Pro Brand Identity"
          className="lg:col-span-6 flex flex-col items-center text-center space-y-4 px-2 sm:px-6"
        >
          {/* Preserved Original CA Emblem paired seamlessly with Concept Golden Security Shield & Gold CA Monogram */}
          <div className="flex items-center justify-center gap-4">
            <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-[26px] bg-white p-3.5 border-2 border-[#E6C265] shadow-[0_0_42px_rgba(230,194,101,0.34),0_20px_48px_rgba(0,0,0,0.65)] flex items-center justify-center overflow-hidden">
              <img
                src={logoSrc}
                alt={firmName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain object-center rounded-xl"
              />
            </div>

            <div className="flex flex-col items-center gap-2.5">
              <SuitePedestalEmblem suiteId="security_shield" size="md" showPedestal />
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#08173A]/90 border border-[#E6C265]/45 shadow-md">
                <CaMonogramBadge size="sm" />
                <div className="text-left">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#ECC562]">
                    Your Data
                  </div>
                  <div className="text-[10px] font-semibold text-blue-100">
                    Our Responsibility
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* TAXMASTER PRO / PRACTICE HUB Hero Title */}
          <div className="space-y-1">
            <h1 className="text-3xl sm:text-4xl xl:text-[42px] font-black uppercase tracking-wide leading-[1.06] text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.45)]">
              {heading.primary}
            </h1>
            <div className="text-xl sm:text-2xl xl:text-[28px] font-black uppercase tracking-[0.08em] text-[#ECC562] drop-shadow-[0_2px_12px_rgba(230,194,101,0.28)]">
              {heading.secondary}
            </div>
          </div>

          {/* Tagline + Gold Hairline Divider + Description */}
          <div className="space-y-2.5 max-w-md mx-auto">
            <p className="italic text-sm sm:text-base font-medium tracking-wide text-slate-100/95">
              Secure Access &bull; Trusted Compliance &bull; Smart Practice
            </p>
            <div className="w-24 h-[1.5px] mx-auto bg-gradient-to-r from-transparent via-[#ECC562] to-transparent" />
            <p className="text-xs sm:text-sm text-slate-200/90 font-medium leading-relaxed">
              {firmTagline}
            </p>
          </div>

          {/* Preserved Live Digital Clock */}
          <div className="w-full max-w-md pt-0.5 text-left">
            <DigitalClock
              variant="blue"
              timeZone={configuredTimeZone}
              className="!bg-[#08173A]/85 !border-[#ECC562]/40 backdrop-blur-md shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
            />
          </div>

          {firm?.frn && (
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300/90">
              <Building2 className="w-3.5 h-3.5 text-[#ECC562]" />
              <span>FRN: {firm.frn}</span>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN — Frosted Translucent Obsidian-Navy Glass "Secure Access" Panel */}
        <section
          aria-label="Secure Access Login Gate"
          className="lg:col-span-6 flex justify-center lg:justify-end"
        >
          <div className="w-full max-w-[560px] rounded-[28px] bg-[#071434]/82 backdrop-blur-xl border border-white/20 shadow-[0_28px_72px_rgba(2,8,24,0.72),inset_0_1px_0_rgba(255,255,255,0.22)] p-5 sm:p-6 space-y-4">
            {/* Secure Access Header + Previous / Next Sliding Suite Controls */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#F9DF8B] via-[#E5B84B] to-[#B67E1E] border border-[#FFF2BE]/70 shadow-[0_4px_14px_rgba(229,184,75,0.45)] flex items-center justify-center shrink-0"
                >
                  <Lock className="w-4 h-4 text-[#181205]" strokeWidth={2.5} />
                </span>
                <div>
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white leading-tight">
                    Secure Access
                  </h2>
                  <p className="text-xs font-semibold text-blue-100/85">
                    Select Your Suite to Continue
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => cycleSuiteSelection(-1)}
                  aria-label="Previous Suite"
                  title="Previous Suite"
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[#ECC562] flex items-center justify-center cursor-pointer transition"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => cycleSuiteSelection(1)}
                  aria-label="Next Suite"
                  title="Next Suite"
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[#ECC562] flex items-center justify-center cursor-pointer transition"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <CaMonogramBadge size="md" className="ml-1" />
              </div>
            </div>

            {/* 3x3 Interactive Yottaverse-Styled Pedestal Suite Grid */}
            <div
              role="group"
              aria-label="Practice Suites"
              className="grid grid-cols-3 gap-2.5"
            >
              {LOCK_SUITE_TILES.map((tile) => {
                const isSelected = selectedTileKey === tile.key;
                return (
                  <button
                    key={tile.key}
                    type="button"
                    onClick={() =>
                      setSelectedTileKey((prev) => (prev === tile.key ? null : tile.key))
                    }
                    aria-pressed={isSelected}
                    style={{
                      borderColor: isSelected ? '#ECC562' : tile.borderGlow,
                    }}
                    className={`group relative rounded-2xl px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-[#102E6E]/90 shadow-[0_0_22px_rgba(236,197,98,0.3)]'
                        : 'bg-[#050E26]/85 hover:bg-[#0B2050]/90'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#ECC562] text-[#091A38] flex items-center justify-center shadow-xs"
                      >
                        <Check className="w-2.5 h-2.5" strokeWidth={3} />
                      </span>
                    )}

                    <SuitePedestalEmblem
                      suiteId={tile.emblemKey}
                      size="sm"
                      showPedestal
                      className="transition-transform duration-200 group-hover:scale-105"
                    />

                    <span className="text-[11px] font-bold leading-tight text-white/95 line-clamp-2">
                      {tile.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Lock Reason / Default Hint / Auth Error Banners */}
            {lockReason && (
              <div
                role="status"
                className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-300/45 text-amber-100 text-xs flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-[#ECC562] shrink-0 mt-0.5" />
                <span className="font-medium leading-snug">{lockReason}</span>
              </div>
            )}

            {showDefaultAdminHint && (
              <div className="p-2.5 rounded-xl bg-[#102B60]/85 border border-[#ECC562]/45 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-bold text-[#F3E6C5] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#ECC562]" />
                    <span>Default Admin Ready</span>
                  </div>
                  <div className="text-[11px] text-blue-100 font-mono">
                    ID: <strong className="text-white">admin</strong> &middot; PW:{' '}
                    <strong className="text-white">Admin@123</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLoginId('admin');
                    setPassword('Admin@123');
                    setErrorMsg('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#ECC562] hover:bg-[#F3D57C] text-[#091A38] text-[11px] font-extrabold cursor-pointer shrink-0 transition whitespace-nowrap"
                >
                  Fill Admin
                </button>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-100 text-xs font-semibold flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Operator Authentication Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-100 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#ECC562]" />
                    <span>Operator Login ID</span>
                  </span>
                  <input
                    type="text"
                    autoComplete="username"
                    autoFocus
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="admin or email"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-white/25 bg-[#040E27]/90 text-white placeholder:text-slate-400 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#ECC562]/35 focus:border-[#ECC562] transition"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-100 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#ECC562]" />
                      <span>Password</span>
                    </span>
                    {capsLockOn && (
                      <span className="text-[10px] font-bold text-[#091A38] bg-[#ECC562] px-1.5 py-0.5 rounded">
                        CAPS ON
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={(e) =>
                        setCapsLockOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')))
                      }
                      onKeyDown={(e) =>
                        setCapsLockOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')))
                      }
                      placeholder="Workspace password"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-white/25 bg-[#040E27]/90 text-white placeholder:text-slate-400 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#ECC562]/35 focus:border-[#ECC562] transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-[#ECC562] cursor-pointer"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>
              </div>

              {/* Golden Pill Primary CTA */}
              <div className="flex justify-center pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto min-w-[260px] py-3.5 px-8 rounded-full bg-gradient-to-b from-[#F6D574] via-[#E5B84B] to-[#C89028] hover:from-[#FAE08E] hover:to-[#D69E32] text-[#091A38] font-extrabold text-[15px] tracking-wide shadow-[0_8px_28px_rgba(229,184,75,0.42)] flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <span>
                    {submitting
                      ? 'Verifying Credentials...'
                      : selectedTile
                      ? `Unlock ${selectedTile.label}`
                      : 'Unlock Dashboard'}
                  </span>
                  {!submitting && <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={2.5} />}
                </button>
              </div>
            </form>

            {/* Minimal Governance Footer */}
            <div className="pt-2.5 border-t border-white/15 text-[11px] text-blue-100/75 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#ECC562]" />
                <span>Zero-Trust CA Practice Vault</span>
              </span>
              <span className="font-mono font-bold text-[#ECC562]">Lock: Ctrl+Shift+L</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
