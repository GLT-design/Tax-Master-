import React, { useEffect, useRef, useState } from 'react';
import { FirmInfo, SuiteId } from '../types';
import { CA_LOGO_PRIMARY_PATH } from '../config/suiteThemes';
import { CaMonogramBadge } from './SuitePedestalEmblem';
import {
  Printer,
  FileSpreadsheet,
  Download,
  RotateCcw,
  Menu,
  X,
  ArrowLeft,
  Cloud,
  UserCheck,
  Bell,
  Bot,
  Lock,
  Moon,
  Sun,
  Search,
  Keyboard,
  FileUp,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';

interface HeaderProps {
  firm: FirmInfo;
  activeSuite?: SuiteId;
  activeSuiteTitle?: string;
  onGoWelcome?: () => void;
  unreadAlertsCount?: number;
  urgentAlertsCount?: number;
  pendingFilingsCount?: number;
  onOpenDueDateAlerts?: () => void;
  activeUserLabel?: string;
  activeUserRole?: string;
  activeUserPermissions?: string[];
  lockTimeoutMinutes?: number;
  onLockWorkspace?: () => void;
  onPrint: () => void;
  onExportExcel: () => void;
  onImportExcel: (file: File) => void;
  onBackupJson: () => void;
  onRestoreJson: (file: File) => void;
  onOpenStorageInfo: () => void;
  isSyncing: boolean;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onOpenAiAssistant?: () => void;
  onOpenGlobalSearch?: () => void;
  onOpenShortcutsHelp?: () => void;
  onOpenUniversalImport?: () => void;
  canExport?: boolean;
  canPrint?: boolean;
  canImport?: boolean;
  canBackup?: boolean;
  canRestore?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  firm,
  activeSuite = 'welcome',
  activeSuiteTitle,
  onGoWelcome,
  unreadAlertsCount = 0,
  urgentAlertsCount = 0,
  pendingFilingsCount = 0,
  onOpenDueDateAlerts,
  activeUserLabel,
  activeUserRole,
  activeUserPermissions = [],
  lockTimeoutMinutes = 30,
  onLockWorkspace,
  onPrint,
  onExportExcel,
  onImportExcel,
  onBackupJson,
  onRestoreJson,
  onOpenStorageInfo,
  isSyncing,
  theme = 'light',
  onToggleTheme,
  onOpenAiAssistant,
  onOpenGlobalSearch,
  onOpenShortcutsHelp,
  onOpenUniversalImport,
  canExport = true,
  canPrint = true,
  canImport = true,
  canBackup = true,
  canRestore = true,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const fileXlsxRef = useRef<HTMLInputElement>(null);
  const fileJsonRef = useRef<HTMLInputElement>(null);

  const isSuiteLockedMode = activeSuite !== 'welcome';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
        setToolsMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleXlsxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      onImportExcel(e.target.files[0]);
      e.target.value = '';
    }
  };

  const handleJsonChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      onRestoreJson(e.target.files[0]);
      e.target.value = '';
    }
  };

  return (
    <header className="no-print bg-gradient-to-r from-[#050C1F] via-[#091A38] to-[#0B224D] text-white border-b border-[#D6B56D]/25 sticky top-0 z-30 shadow-sm">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2 flex items-center justify-between gap-3">
        {/* Left: Brand Identity OR Isolated Suite Back Button (flex-1 min-w-0 prevents overlap with right controls) */}
        {isSuiteLockedMode ? (
          <div className="flex items-center gap-2.5 flex-1 min-w-0 overflow-hidden">
            {onGoWelcome && (
              <button
                type="button"
                onClick={onGoWelcome}
                className="suite-back-btn min-h-[36px] inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 text-xs font-bold rounded-lg bg-[#102B60] hover:bg-[#174EA6] text-white border border-[#D6B56D]/50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B56D] whitespace-nowrap shrink-0"
                title="Close active suite and return to Enterprise Suite Dashboard"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0 text-[#D6B56D]" />
                <span className="hidden 2xl:inline">BACK TO WELCOME</span>
                <span className="2xl:hidden">WELCOME</span>
              </button>
            )}

            <div className="hidden sm:flex items-center gap-2 min-w-0 flex-1 pl-2.5 border-l border-white/20">
              <div className="h-8 w-8 bg-white p-0.5 rounded-lg border border-[#D6B56D]/75 shrink-0 overflow-hidden flex items-center justify-center">
                <img
                  src={firm.logo || CA_LOGO_PRIMARY_PATH}
                  alt={firm.name || 'CA Practice Logo'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-[6px] object-contain object-center"
                />
              </div>
              <CaMonogramBadge size="xs" className="hidden 2xl:flex" />
              <div className="min-w-0 flex-1">
                <div className="text-xs xl:text-sm font-bold tracking-tight text-white truncate">
                  {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
                </div>
                <div className="text-[10.5px] font-semibold text-[#F3E6C5] truncate flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5 text-[#D6B56D] shrink-0" />
                  <span className="truncate">{activeSuiteTitle || activeSuite.toUpperCase()}</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 flex-1 min-w-0 overflow-hidden">
            <div className="h-9 w-9 bg-white p-0.5 rounded-lg border border-[#D6B56D]/75 shadow-2xs shrink-0 overflow-hidden flex items-center justify-center">
              <img
                src={firm.logo || CA_LOGO_PRIMARY_PATH}
                alt={firm.name || 'TAXMASTER PRO Logo'}
                referrerPolicy="no-referrer"
                className="w-full h-full rounded-[6px] object-contain object-center"
              />
            </div>
            <CaMonogramBadge size="sm" className="hidden sm:flex" />
            <div className="min-w-0 flex-1">
              <div className="text-sm sm:text-base font-extrabold tracking-tight text-white truncate">
                {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
              </div>
              <div className="text-[11px] text-[#DCE3EC] truncate hidden md:block">
                {firm.tagline || 'Chartered Accountants & Statutory Compliance Desk'}
              </div>
            </div>
          </div>
        )}

        {/* Right Zone: Profile, Search, Copilot, Notifications, Sync Status, Import, Lock & Tools */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
          {/* User Profile Menu */}
          {activeUserLabel && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((p) => !p);
                  setToolsMenuOpen(false);
                }}
                aria-expanded={profileMenuOpen}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg whitespace-nowrap cursor-pointer transition"
                title={activeUserLabel}
              >
                <UserCheck className="w-3.5 h-3.5 text-[#f5d061] shrink-0" />
                <span className="max-w-[95px] xl:max-w-[130px] 2xl:max-w-[165px] truncate">
                  {activeUserLabel.split('·')[0].trim()}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-200 shrink-0" />
              </button>
              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-700 shadow-2xl p-4 text-[#18243A] dark:text-slate-100 z-50 space-y-3 text-xs">
                  <div className="flex items-center gap-2.5 rounded-lg bg-[#F4F7FC] dark:bg-slate-800 border border-[#DCE3EC] dark:border-slate-700 p-2">
                    <div className="w-10 h-10 rounded-lg bg-white p-1 border border-[#D6B56D]/70 shrink-0 flex items-center justify-center overflow-hidden">
                      <img
                        src={firm.logo || CA_LOGO_PRIMARY_PATH}
                        alt={firm.name || 'CA Practice Logo'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain object-center"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold text-[#102B60] dark:text-[#F3E6C5] uppercase tracking-wide truncate">
                        {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                        {firm.tagline || 'Chartered Accountants'}{firm.frn ? ` · FRN ${firm.frn}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProfileMenuOpen(false)}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                      aria-label="Close profile menu"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="border-b border-slate-200 dark:border-slate-800 pb-2.5">
                    <div className="font-bold text-[#18243A] dark:text-slate-100 truncate">
                      {activeUserLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Role: {activeUserRole || 'Admin'} · Auto-lock: {lockTimeoutMinutes || 30}m
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Authorized Suite Permissions
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {activeUserPermissions.length > 0
                        ? activeUserPermissions.join(' · ')
                        : 'Full Practice Administration Access'}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onOpenStorageInfo();
                      }}
                      className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Server Health
                    </button>
                    {onLockWorkspace && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onLockWorkspace();
                        }}
                        className="px-3 py-1.5 rounded-md bg-[#102B60] hover:bg-[#174EA6] text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Lock className="w-3 h-3 text-[#D6B56D]" />
                        Lock Session
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {onOpenGlobalSearch && (
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white border border-[#D6B56D]/35 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Open Global Search (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5 text-[#f5d061] shrink-0" />
              <span className="hidden xl:inline text-blue-100">Search</span>
              <kbd className="px-1 py-0.5 rounded bg-[#050C1F] border border-white/20 font-mono text-[10px] text-[#F3E6C5]">
                Ctrl+K
              </kbd>
            </button>
          )}

          {onOpenShortcutsHelp && (
            <button
              type="button"
              onClick={onOpenShortcutsHelp}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Keyboard Shortcuts Guide (Ctrl+/ or ? or F1)"
            >
              <Keyboard className="w-3.5 h-3.5 text-[#f5d061] shrink-0" />
              <span className="hidden 2xl:inline">Shortcuts</span>
              <kbd className="hidden xl:inline px-1 py-0.5 rounded bg-[#091632] border border-white/20 font-mono text-[10px] text-slate-200">
                ?
              </kbd>
            </button>
          )}

          {onOpenAiAssistant && (
            <button
              type="button"
              onClick={onOpenAiAssistant}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer whitespace-nowrap shrink-0"
              title="AI Compliance Copilot"
            >
              <Bot className="w-3.5 h-3.5 text-[#f5d061] shrink-0" />
              <span className="hidden xl:inline">AI Copilot</span>
            </button>
          )}

          {/* Notification Centre */}
          {onOpenDueDateAlerts && (
            <button
              type="button"
              onClick={onOpenDueDateAlerts}
              className="relative min-h-[36px] min-w-[36px] inline-flex items-center justify-center p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer shrink-0"
              aria-label={`Notification Centre (${unreadAlertsCount} unread)`}
              title={
                unreadAlertsCount > 0
                  ? `Notification Centre: ${unreadAlertsCount} unread (${urgentAlertsCount} urgent, ${pendingFilingsCount} pending)`
                  : 'Notification Centre — View Statutory Alerts'
              }
            >
              <Bell className={`w-4 h-4 ${unreadAlertsCount > 0 ? 'text-[#f5d061]' : 'text-slate-200'}`} />
              {unreadAlertsCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#881337] text-white font-mono text-[10px] font-bold flex items-center justify-center border border-white">
                  {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                </span>
              )}
            </button>
          )}

          {/* Cloud Synchronization Status */}
          <button
            type="button"
            onClick={onOpenStorageInfo}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 border border-emerald-400/35 transition cursor-pointer whitespace-nowrap shrink-0"
            title="Cloud Synchronization Status & Storage Health"
          >
            <Cloud className={`w-3.5 h-3.5 ${isSyncing ? 'text-[#f5d061]' : 'text-emerald-300'}`} />
            <span className="hidden xl:inline">{isSyncing ? 'Syncing...' : 'Synced'}</span>
          </button>

          {canImport && onOpenUniversalImport && (
            <button
              type="button"
              onClick={onOpenUniversalImport}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-white/12 hover:bg-white/22 text-white border border-white/25 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Universal Data Import"
            >
              <FileUp className="w-3.5 h-3.5 text-[#f5d061] shrink-0" />
              <span className="hidden 2xl:inline">Import</span>
            </button>
          )}

          {onLockWorkspace && (
            <button
              type="button"
              onClick={onLockWorkspace}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-[#102B60] hover:bg-[#174EA6] text-white transition cursor-pointer whitespace-nowrap shrink-0 shadow-2xs ring-1 ring-[#D6B56D]/55"
              title="Lock Session Immediately (Ctrl+Shift+L)"
            >
              <Lock className="w-3.5 h-3.5 text-[#D6B56D] shrink-0" />
              <span className="hidden xl:inline">Lock</span>
            </button>
          )}

          {/* Secondary Tools Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setToolsMenuOpen((v) => !v);
                setProfileMenuOpen(false);
              }}
              aria-expanded={toolsMenuOpen}
              aria-label="Workspace Tools & Quick Actions"
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Import, Print, Export, Backup & Shortcuts"
            >
              <MoreHorizontal className="w-4 h-4 text-[#f5d061]" />
              <span>Tools</span>
              <ChevronDown className="w-3 h-3 text-slate-200" />
            </button>

            {toolsMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2 z-50 text-xs space-y-1">
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Workbench Actions
                </div>
                {canImport && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      if (onOpenUniversalImport) onOpenUniversalImport();
                      else fileXlsxRef.current?.click();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <FileUp className="w-4 h-4 text-[#881337] shrink-0" />
                    <span>Universal Data Import</span>
                  </button>
                )}
                {canPrint && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onPrint();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#0f2145] shrink-0" />
                    <span>Print Executive Report</span>
                  </button>
                )}
                {canExport && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onExportExcel();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Export Workbook (.xlsx)</span>
                  </button>
                )}
                {canBackup && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onBackupJson();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                    <span>Download Backup (.json)</span>
                  </button>
                )}
                {canRestore && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      fileJsonRef.current?.click();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                    <span>Restore from JSON</span>
                  </button>
                )}

                <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                {onOpenShortcutsHelp && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onOpenShortcutsHelp();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <Keyboard className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                    <span>Keyboard Shortcuts &amp; Help</span>
                  </button>
                )}

                {onToggleTheme && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onToggleTheme();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <Sun className="w-4 h-4 text-[#c99a2e] shrink-0" />
                    ) : (
                      <Moon className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode</span>
                  </button>
                )}

                {onLockWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onLockWorkspace();
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#fff1f2] hover:bg-[#ffe4e6] text-[#881337] font-bold text-left cursor-pointer"
                  >
                    <Lock className="w-4 h-4 text-[#9f1239] shrink-0" />
                    <span>Lock Workspace</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile & Tablet Compact Action Bar */}
        <div className="flex lg:hidden items-center gap-2 shrink-0">
          {onOpenGlobalSearch && (
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
              aria-label="Global Search"
            >
              <Search className="w-4 h-4 text-[#f5d061]" />
            </button>
          )}
          {onOpenDueDateAlerts && (
            <button
              type="button"
              onClick={onOpenDueDateAlerts}
              className="relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
              aria-label={`Notification Centre (${unreadAlertsCount} unread)`}
            >
              <Bell className={`w-4 h-4 ${unreadAlertsCount > 0 ? 'text-[#f5d061]' : 'text-slate-200'}`} />
              {unreadAlertsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#881337] text-white font-mono text-[9px] font-black flex items-center justify-center border border-white">
                  {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                </span>
              )}
            </button>
          )}
          {canPrint && (
            <button
              type="button"
              onClick={onPrint}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 cursor-pointer"
              title="Print Report"
              aria-label="Print Report"
            >
              <Printer className="w-4 h-4 text-[#f5d061]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
            aria-label="Toggle Navigation Menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drop-down tools */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 py-3 space-y-2.5">
          {activeUserLabel && (
            <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between gap-2">
              <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                {activeUserLabel}
              </span>
              <span className="text-[11px] text-slate-500 shrink-0">
                {activeUserRole || 'Admin'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-xs">
            {canExport && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onExportExcel();
                }}
                className="min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Export Excel</span>
              </button>
            )}
            {canImport && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (onOpenUniversalImport) onOpenUniversalImport();
                  else fileXlsxRef.current?.click();
                }}
                className="min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-[#fff1f2] text-[#881337] border border-[#fecdd3] font-bold cursor-pointer"
              >
                <FileUp className="w-4 h-4" />
                <span>Import Data</span>
              </button>
            )}
            {canBackup && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onBackupJson();
                }}
                className="min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Backup (JSON)</span>
              </button>
            )}
            {canRestore && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  fileJsonRef.current?.click();
                }}
                className="min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restore (JSON)</span>
              </button>
            )}
            {onOpenAiAssistant && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAiAssistant();
                }}
                className="min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <Bot className="w-4 h-4 text-[#881337]" />
                <span>AI Copilot</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenStorageInfo();
              }}
              className="min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold cursor-pointer"
            >
              <Cloud className="w-4 h-4 text-emerald-600" />
              <span>{isSyncing ? 'Syncing...' : 'Cloud Synced'}</span>
            </button>
            {onOpenShortcutsHelp && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenShortcutsHelp();
                }}
                className="col-span-2 min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <Keyboard className="w-4 h-4 text-[#0f2145]" />
                <span>Keyboard Shortcuts (? · Ctrl+/)</span>
              </button>
            )}
            {onLockWorkspace && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLockWorkspace();
                }}
                className="col-span-2 min-h-[44px] flex items-center justify-center gap-2 p-2.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-300 font-bold cursor-pointer"
              >
                <Lock className="w-4 h-4 text-[#c99a2e]" />
                <span>Lock Workspace {activeUserLabel ? `(${activeUserLabel})` : ''}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hidden file inputs */}
      <input
        type="file"
        ref={fileXlsxRef}
        onChange={handleXlsxChange}
        accept=".xlsx,.xls,.csv"
        className="hidden"
      />
      <input
        type="file"
        ref={fileJsonRef}
        onChange={handleJsonChange}
        accept=".json"
        className="hidden"
      />
    </header>
  );
};
