import React from 'react';
import { NavTab } from '../types';
import {
  Sparkles,
  Building2,
  Users,
  FolderKanban,
  FileCheck2,
  BarChart3,
  AlertTriangle,
  Clock,
  Printer,
  RotateCcw,
  Bell,
  FolderArchive,
  ReceiptText,
  Calculator,
  ClipboardCheck,
  BriefcaseBusiness,
  Share2,
} from 'lucide-react';

interface NavigationProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  deductorCount: number;
  filingCount: number;
  overdueCount: number;
  upcomingCount: number;
  upcoming7DaysCount: number;
  openDocsAlertsCount?: number;
  isPrintPreview: boolean;
  onExitPrintPreview: () => void;
  onEnterPrintPreview: () => void;
}

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onSelectTab,
  deductorCount,
  filingCount,
  overdueCount,
  upcomingCount,
  upcoming7DaysCount,
  openDocsAlertsCount = 0,
  isPrintPreview,
  onExitPrintPreview,
  onEnterPrintPreview,
}) => {
  const tabs: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: React.ReactNode;
  }[] = [
    {
      id: 'home',
      label: 'WELCOME Screen',
      icon: <Sparkles className="w-4 h-4 text-[#d4af37]" />,
      badge: (
        <span className="hidden sm:inline-block px-1.5 py-0.2 rounded text-[10px] font-black uppercase bg-[#d4af37]/20 text-[#0f2145] dark:text-[#f5d061] border border-[#d4af37]/40">
          Home
        </span>
      ),
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badge:
        upcoming7DaysCount > 0 ? (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-slate-950 shadow-xs animate-pulse"
            title={`${upcoming7DaysCount} statutory filing deadline(s) within 7 days`}
          >
            {upcoming7DaysCount} Due
          </span>
        ) : undefined,
    },
    { id: 'firm', label: 'Firm & Signatory', icon: <Building2 className="w-4 h-4" /> },
    {
      id: 'deductors',
      label: 'Deductor Information',
      icon: <Users className="w-4 h-4" />,
      badge:
        deductorCount > 0 ? (
          <span className="text-[11px] px-1.5 py-0.2 rounded-full font-bold bg-slate-200 text-slate-700">
            {deductorCount}
          </span>
        ) : undefined,
    },
    {
      id: 'filing',
      label: 'Filing Information',
      icon: <FolderKanban className="w-4 h-4" />,
      badge: (
        <div className="flex items-center gap-1">
          {overdueCount > 0 ? (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white shadow-xs animate-pulse"
              title={`${overdueCount} statutory return(s) overdue`}
            >
              <AlertTriangle className="w-3 h-3" />
              {overdueCount} Overdue
            </span>
          ) : upcomingCount > 0 ? (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-amber-950 shadow-xs"
              title={`${upcomingCount} return(s) due within 15 days`}
            >
              <Clock className="w-3 h-3" />
              {upcomingCount} Due
            </span>
          ) : filingCount > 0 ? (
            <span className="text-[11px] px-1.5 py-0.2 rounded-full font-bold bg-slate-200 text-slate-700">
              {filingCount}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      id: 'documents',
      label: 'Docs, 26AS & Notices',
      icon: <FolderArchive className="w-4 h-4" />,
      badge:
        openDocsAlertsCount > 0 ? (
          <span
            className="text-[10.5px] px-1.5 py-0.2 rounded-full font-bold bg-amber-100 text-amber-900 border border-amber-300"
            title={`${openDocsAlertsCount} open notices or 26AS variances`}
          >
            {openDocsAlertsCount}
          </span>
        ) : undefined,
    },
    { id: 'summary', label: 'Client Summary', icon: <FileCheck2 className="w-4 h-4" /> },
    { id: 'overview', label: 'Annual Overview', icon: <BarChart3 className="w-4 h-4" /> },
  ];

  const practiceTabs: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'gst', label: 'GST Suite (GSTR & 2B)', icon: <ReceiptText className="w-3.5 h-3.5" /> },
    { id: 'incometax', label: 'Income Tax & ITR', icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'audit', label: 'Tax Audit (3CD, 43B(h) & UDIN)', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
    { id: 'practice', label: 'ROC, DSC & Billing', icon: <BriefcaseBusiness className="w-3.5 h-3.5" /> },
    { id: 'connect', label: 'Client Connect & Share', icon: <Share2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <nav className="no-print bg-white border-b border-slate-200 shadow-xs sticky top-[57px] z-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3">
        {/* Main Tab Items */}
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          {tabs.map((tab) => {
            const isActive = currentTab === tab.id && !isPrintPreview;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  if (isPrintPreview) onExitPrintPreview();
                  onSelectTab(tab.id);
                }}
                className={`flex items-center gap-2 py-2.5 px-3 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition cursor-pointer select-none ${
                  isActive
                    ? 'border-[#d4af37] text-[#0f2145] dark:text-[#f5d061] bg-slate-50 dark:bg-slate-900/60 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <span className={isActive ? 'text-[#0f2145] dark:text-[#f5d061]' : 'text-slate-400'}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
                {tab.badge}
              </button>
            );
          })}
        </div>

        {/* Global Print Mode / Return Switcher */}
        <div className="shrink-0 py-2">
          {isPrintPreview ? (
            <button
              onClick={onExitPrintPreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold text-xs hover:bg-[#941230] shadow-xs transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>← Return to Main Screen</span>
            </button>
          ) : (
            <button
              onClick={onEnterPrintPreview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:border-[#0f2145] hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 hover:text-[#0f2145] dark:text-[#f5d061] font-semibold text-xs transition cursor-pointer"
              title="Open executive printable preview"
            >
              <Printer className="w-3.5 h-3.5 text-[#0f2145]" />
              <span className="hidden sm:inline">Print Preview</span>
            </button>
          )}
        </div>
      </div>

      {/* Practice Document Views Bar */}
      <div className="bg-slate-50/90 border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center gap-1.5 py-1">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]/80 pr-2 border-r border-slate-300 whitespace-nowrap">
            Practice Views
          </span>
          {practiceTabs.map((tab) => {
            const isActive = currentTab === tab.id && !isPrintPreview;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  if (isPrintPreview) onExitPrintPreview();
                  onSelectTab(tab.id);
                }}
                className={`flex items-center gap-1.5 py-1.5 px-3 rounded-md text-xs font-semibold border-b-2 whitespace-nowrap transition cursor-pointer select-none ${
                  isActive
                    ? 'border-[#d4af37] text-[#0f2145] dark:text-[#f5d061] bg-slate-50 dark:bg-slate-900/60 font-bold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                <span className={isActive ? 'text-[#0f2145] dark:text-[#f5d061]' : 'text-slate-400'}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
