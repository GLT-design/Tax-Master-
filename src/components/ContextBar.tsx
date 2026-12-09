import React from 'react';
import { Deductor, UIState } from '../types';
import { FYS, TYS, ayOf, dLabel, getGoverningActInfo } from '../utils/tds';
import { Calendar, User, Info, X, Scale } from 'lucide-react';

interface ContextBarProps {
  ui: UIState;
  deductors: Deductor[];
  onChangeFY: (fy: string) => void;
  onChangeTY: (ty: string) => void;
  onToggleYearMode: (mode: 'fy' | 'ty') => void;
  onChangeClient: (clientId: string) => void;
}

export const ContextBar: React.FC<ContextBarProps> = ({
  ui,
  deductors,
  onChangeFY,
  onChangeTY,
  onToggleYearMode,
  onChangeClient,
}) => {
  const isFYMode = (ui.yearMode || 'fy') === 'fy';
  const governingAct = getGoverningActInfo(isFYMode ? ui.fy : ui.ty, ui.yearMode);

  return (
    <div className="no-print bg-[#fff7f8] border-b border-[#ebd2d7] py-2.5 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          {/* Year Selection Option Dropdown */}
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600 uppercase tracking-wider text-[10px] flex items-center gap-1">
              <Calendar className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" /> Select Year By:
            </span>
            <select
              value={ui.yearMode || 'fy'}
              onChange={(e) => onToggleYearMode(e.target.value as 'fy' | 'ty')}
              className="bg-white border border-slate-300 font-bold text-slate-900 rounded px-2.5 py-1 text-xs focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
            >
              <option value="fy">Financial Year (FY)</option>
              <option value="ty">Tax Year (TY)</option>
            </select>
          </div>

          {/* When FY is selected: Show ONLY Financial Year (FY) and AY. Tax Year is NOT shown! */}
          {isFYMode && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600 uppercase tracking-wider text-[10px]">
                  FY:
                </span>
                <select
                  value={ui.fy}
                  onChange={(e) => onChangeFY(e.target.value)}
                  className="bg-amber-50/90 border border-amber-300 font-semibold text-slate-900 rounded px-2.5 py-1 text-xs focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
                >
                  {FYS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {/* Assessment Year badge corresponding to FY */}
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600 uppercase tracking-wider text-[10px]">
                  AY:
                </span>
                <span className="bg-slate-100 border border-slate-200 text-slate-800 font-medium rounded px-2 py-1 text-xs select-none">
                  {ayOf(ui.fy)}
                </span>
              </div>
            </>
          )}

          {/* When Tax Year is selected: Show ONLY Tax Year (TY). Financial Year (FY) and AY are NOT shown! */}
          {!isFYMode && (
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-600 uppercase tracking-wider text-[10px]">
                Tax Year:
              </span>
              <select
                value={ui.ty}
                onChange={(e) => onChangeTY(e.target.value)}
                className="bg-amber-50/90 border border-amber-300 font-semibold text-slate-900 rounded px-2.5 py-1 text-xs focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
              >
                {TYS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Governing Act & Section Regime Status Pill */}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold shadow-2xs ${governingAct.badgeColor}`}
            title={`${governingAct.actName}: ${governingAct.description} (${governingAct.effectiveDate})`}
          >
            <Scale className="w-3.5 h-3.5 shrink-0" />
            <span>{governingAct.actName}</span>
            <span className="text-[10px] opacity-75 font-mono uppercase">
              ({governingAct.is2025 ? 'New Sections 392/394/406' : 'Old Sections 192/194/206'})
            </span>
          </div>

          {/* Deductor Selector */}
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600 uppercase tracking-wider text-[10px] flex items-center gap-1">
              <User className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" /> Deductor:
            </span>
            <div className="relative inline-flex items-center">
              <select
                value={ui.client}
                onChange={(e) => onChangeClient(e.target.value)}
                className="bg-white border border-slate-300 text-slate-900 font-medium rounded px-2.5 py-1 text-xs focus:ring-1 focus:ring-[#d4af37] focus:outline-none max-w-[260px] sm:max-w-[340px] truncate cursor-pointer"
              >
                <option value="">
                  {ui.tab === 'summary'
                    ? '— Select deductor for dossier —'
                    : 'All deductors'}
                </option>
                {deductors.map((d) => (
                  <option key={d.code} value={d.code}>
                    {dLabel(d)}
                  </option>
                ))}
              </select>
              {ui.client && (
                <button
                  onClick={() => onChangeClient('')}
                  className="ml-1 text-slate-400 hover:text-slate-700 p-0.5"
                  title="Clear deductor filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Advisory footnote */}
        <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-slate-500 max-w-sm">
          <Info className="w-3.5 h-3.5 shrink-0 text-[#0f2145] dark:text-[#f5d061]" />
          <span>
            {governingAct.is2025
              ? 'TY 2026-27+ returns automatically use Income-tax Act, 2025 section codes.'
              : 'FY up to 2025-26 returns automatically use Income-tax Act, 1961 section codes.'}
          </span>
        </div>
      </div>
    </div>
  );
};
