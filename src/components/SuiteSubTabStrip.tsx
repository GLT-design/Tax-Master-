import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getAuraCardProps } from '../utils/aura3d';
import { useSuiteBackNavigation } from './SuiteBackContext';

export interface SuiteSubTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  active?: boolean;
}

interface SuiteSubTabStripProps {
  items: SuiteSubTabItem[];
  activeId: string;
  onSelect: (id: string) => void;
  rightActions?: React.ReactNode;
  ariaLabel?: string;
}

export const SuiteSubTabStrip: React.FC<SuiteSubTabStripProps> = ({
  items,
  activeId,
  onSelect,
  rightActions,
  ariaLabel = 'Suite Sub-Modules',
}) => {
  const activeItem = items.find((item) => item.active ?? item.id === activeId) || items[0];
  const rootTab = items[0];
  const [subHistory, setSubHistory] = useState<string[]>([]);
  const prevIdRef = useRef<string>(activeItem?.id || activeId);
  const skipPushRef = useRef(false);

  useEffect(() => {
    const curr = activeItem?.id || activeId;
    if (prevIdRef.current !== curr) {
      if (!skipPushRef.current && prevIdRef.current) {
        const previousId = prevIdRef.current;
        setSubHistory((h) => [...h.slice(-10), previousId]);
      }
      skipPushRef.current = false;
      prevIdRef.current = curr;
    }
  }, [activeItem?.id, activeId]);

  const prevTabId =
    subHistory.length > 0
      ? subHistory[subHistory.length - 1]
      : rootTab && activeItem?.id !== rootTab.id
      ? rootTab.id
      : null;
  const prevTabObj = prevTabId ? items.find((i) => i.id === prevTabId) : null;
  const canStepBackSub = Boolean(prevTabObj && prevTabObj.id !== activeItem?.id);

  const handleBackSub = () => {
    if (!prevTabObj) return;
    skipPushRef.current = true;
    setSubHistory((h) => h.slice(0, -1));
    onSelect(prevTabObj.id);
  };

  useSuiteBackNavigation(
    `subtab-${ariaLabel}`,
    canStepBackSub,
    prevTabObj?.label || 'Previous View',
    handleBackSub
  );

  return (
    <div className="no-print aura-stage bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shadow-xs">
      {/* Mobile / Narrow Tablet Selector */}
      <div className="flex md:hidden items-center gap-2 min-w-0 flex-1">
        <label className="sr-only" htmlFor={`subtab-select-${ariaLabel.replace(/\s+/g, '-')}`}>
          {ariaLabel}
        </label>
        <select
          id={`subtab-select-${ariaLabel.replace(/\s+/g, '-')}`}
          value={activeItem?.id || activeId}
          onChange={(e) => onSelect(e.target.value)}
          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#881337]"
        >
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop Zero-Scrollbar Multi-Row Wrapped Architectural Tab Dock */}
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="hidden md:flex flex-wrap items-center gap-1.5 min-w-0 flex-1 text-xs"
      >
        {items.map((item) => {
          const isActive = item.active ?? item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(item.id)}
              {...getAuraCardProps(4, -2, 1.015)}
              className={`aura-tab-3d min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#881337] ${
                isActive
                  ? 'bg-[#881337] text-white font-bold shadow-xs ring-1 ring-[#d4af37]/50'
                  : 'bg-slate-50/85 dark:bg-slate-800/60 text-[#0f2145] dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 hover:bg-[#fff1f2] hover:text-[#881337] hover:border-[#fecdd3] dark:hover:bg-slate-800'
              }`}
            >
              <span className="aura-card-content inline-flex items-center gap-1.5">
                {item.icon && (
                  <span className={isActive ? 'text-[#f5d061]' : 'text-[#881337]/75 dark:text-slate-400'}>
                    {item.icon}
                  </span>
                )}
                <span>{item.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {(canStepBackSub || rightActions) && (
        <div className="flex flex-wrap items-center gap-1.5 shrink-0 lg:pl-3 lg:border-l lg:border-slate-200 dark:lg:border-slate-800">
          {canStepBackSub && prevTabObj && (
            <button
              type="button"
              onClick={handleBackSub}
              title={`Back to ${prevTabObj.label}`}
              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[#102B60] dark:text-slate-100 text-[11px] font-bold cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#174EA6] dark:text-[#D6B56D]" />
              <span>Back to {prevTabObj.label}</span>
            </button>
          )}
          {rightActions}
        </div>
      )}
    </div>
  );
};
