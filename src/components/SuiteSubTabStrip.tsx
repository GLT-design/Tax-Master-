import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, LayoutGrid } from 'lucide-react';
import { useSuiteBackNavigation } from './SuiteBackContext';

export interface SuiteSubTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  active?: boolean;
  group?: string;
  badge?: string | number;
}

interface SuiteSubTabStripProps {
  items: SuiteSubTabItem[];
  activeId: string;
  onSelect: (id: string) => void;
  rightActions?: React.ReactNode;
  ariaLabel?: string;
}

function getBalancedGridColsClass(count: number): string {
  if (count <= 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-2';
  if (count === 3) return 'grid-cols-1 sm:grid-cols-3';
  if (count === 4) return 'grid-cols-2 lg:grid-cols-4';
  if (count === 5) return 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5';
  if (count === 6) return 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6';
  if (count === 7) return 'grid-cols-2 md:grid-cols-4 xl:grid-cols-7';
  if (count === 8) return 'grid-cols-2 sm:grid-cols-4';
  if (count <= 10) return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';
  return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';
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
  const [showAllJumpMenu, setShowAllJumpMenu] = useState(false);
  const jumpMenuRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!showAllJumpMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (jumpMenuRef.current && !jumpMenuRef.current.contains(e.target as Node)) {
        setShowAllJumpMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showAllJumpMenu]);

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

  // Organize into groups if items specify `group` metadata
  const groupedStructure = useMemo(() => {
    const hasExplicitGroups = items.some((i) => Boolean(i.group));
    if (!hasExplicitGroups) return null;
    const order: string[] = [];
    const map = new Map<string, SuiteSubTabItem[]>();
    items.forEach((item) => {
      const grp = item.group || 'General';
      if (!map.has(grp)) {
        order.push(grp);
        map.set(grp, []);
      }
      map.get(grp)!.push(item);
    });
    return order.map((name) => ({
      name,
      items: map.get(name)!,
    }));
  }, [items]);

  const activeGroupName = useMemo(() => {
    if (!groupedStructure) return '';
    const match = groupedStructure.find((g) =>
      g.items.some((item) => item.active ?? item.id === activeId)
    );
    return match?.name || groupedStructure[0]?.name || '';
  }, [groupedStructure, activeId]);

  const visibleItems = useMemo(() => {
    if (!groupedStructure) return items;
    return groupedStructure.find((g) => g.name === activeGroupName)?.items || items;
  }, [groupedStructure, activeGroupName, items]);

  const showUtilityBar = Boolean(groupedStructure || canStepBackSub || rightActions);
  const gridColsClass = getBalancedGridColsClass(visibleItems.length);

  return (
    <div className="no-print bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-visible">
      {/* Mobile / Narrow Tablet Selector */}
      <div className="flex md:hidden items-center gap-2 p-2.5 border-b border-slate-200 dark:border-slate-800">
        <label className="sr-only" htmlFor={`subtab-select-${ariaLabel.replace(/\s+/g, '-')}`}>
          {ariaLabel}
        </label>
        <select
          id={`subtab-select-${ariaLabel.replace(/\s+/g, '-')}`}
          value={activeItem?.id || activeId}
          onChange={(e) => onSelect(e.target.value)}
          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#881337]"
        >
          {groupedStructure
            ? groupedStructure.map((grp) => (
                <optgroup key={grp.name} label={grp.name}>
                  {grp.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                      {item.badge !== undefined ? ` (${item.badge})` : ''}
                    </option>
                  ))}
                </optgroup>
              ))
            : items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                  {item.badge !== undefined ? ` (${item.badge})` : ''}
                </option>
              ))}
        </select>
      </div>

      {/* Tier 1: Domain Group Selector + Separated Action Zone (never collides with sub-tabs) */}
      {showUtilityBar && (
        <div className="hidden md:flex items-center justify-between gap-3 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/50 rounded-t-xl">
          {groupedStructure ? (
            <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto">
              {groupedStructure.map((grp) => {
                const isGroupActive = grp.name === activeGroupName;
                const firstItem = grp.items[0];
                return (
                  <button
                    key={grp.name}
                    type="button"
                    onClick={() => {
                      if (!isGroupActive && firstItem) {
                        onSelect(firstItem.id);
                      }
                    }}
                    className={`min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isGroupActive
                        ? 'bg-[#0f2145] dark:bg-[#881337] text-white font-bold shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white font-semibold'
                    }`}
                  >
                    <span>{grp.name}</span>
                    <span
                      className={`font-mono tabular-nums text-[10.5px] ${
                        isGroupActive ? 'text-[#f5d061]' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {grp.items.length}
                    </span>
                  </button>
                );
              })}

              {/* Quick All-Modules Jump Popover for large grouped suites */}
              <div className="relative ml-1 shrink-0" ref={jumpMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowAllJumpMenu((v) => !v)}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                  title={`Browse all ${items.length} modules`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#881337] dark:text-[#f5d061]" />
                  <span>All ({items.length})</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {showAllJumpMenu && (
                  <div className="absolute left-0 top-full mt-1.5 w-[560px] max-w-[85vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 z-40 grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto">
                    {groupedStructure.map((grp) => (
                      <div key={grp.name} className="space-y-1">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
                          {grp.name}
                        </div>
                        <div className="space-y-0.5">
                          {grp.items.map((item) => {
                            const isItemActive = item.active ?? item.id === activeId;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setShowAllJumpMenu(false);
                                  onSelect(item.id);
                                }}
                                className={`w-full text-left px-2 py-1.5 rounded-lg text-[11.5px] flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                                  isItemActive
                                    ? 'bg-[#881337] text-white font-bold'
                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                                }`}
                              >
                                <span className="truncate">{item.label}</span>
                                {item.badge !== undefined && (
                                  <span
                                    className={`font-mono tabular-nums text-[10px] shrink-0 ${
                                      isItemActive ? 'text-[#f5d061]' : 'text-slate-400'
                                    }`}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0 text-xs">
              <span className="font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {ariaLabel}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <span className="font-bold text-[#0f2145] dark:text-[#f5d061] truncate inline-flex items-center gap-1.5">
                {activeItem?.icon}
                <span>{activeItem?.label}</span>
              </span>
            </div>
          )}

          {(canStepBackSub || rightActions) && (
            <div className="flex items-center gap-2 shrink-0 pl-3 border-l border-slate-200 dark:border-slate-700">
              {canStepBackSub && prevTabObj && (
                <button
                  type="button"
                  onClick={handleBackSub}
                  title={`Back to ${prevTabObj.label}`}
                  className="min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0f2145] dark:text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#174EA6] dark:text-[#D6B56D]" />
                  <span>Back to {prevTabObj.label}</span>
                </button>
              )}
              {rightActions}
            </div>
          )}
        </div>
      )}

      {/* Mobile Action Strip */}
      {(canStepBackSub || rightActions) && (
        <div className="flex md:hidden flex-wrap items-center justify-end gap-1.5 px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/40">
          {canStepBackSub && prevTabObj && (
            <button
              type="button"
              onClick={handleBackSub}
              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          {rightActions}
        </div>
      )}

      {/* Tier 2 / Primary Architectural Equal-Width Tab Grid */}
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`hidden md:grid ${gridColsClass} gap-1.5 p-2 bg-white dark:bg-slate-900 ${
          showUtilityBar ? 'rounded-b-xl' : 'rounded-xl'
        }`}
      >
        {visibleItems.map((item) => {
          const isActive = item.active ?? item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(item.id)}
              className={`min-h-[38px] w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-xs cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#881337] ${
                isActive
                  ? 'bg-[#881337] text-white font-bold shadow-xs'
                  : 'bg-slate-50/80 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white font-semibold'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                {item.icon && (
                  <span
                    className={`shrink-0 ${
                      isActive ? 'text-[#f5d061]' : 'text-[#881337]/75 dark:text-slate-400'
                    }`}
                  >
                    {item.icon}
                  </span>
                )}
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`font-mono tabular-nums text-[11px] shrink-0 ${
                    isActive ? 'text-[#f5d061] font-bold' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
