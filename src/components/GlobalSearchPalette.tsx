import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AppState,
  AppUser,
  RecentlyAccessedRecord,
  SuiteId,
} from '../types';
import {
  GlobalSearchResultItem,
  SEARCH_CATEGORIES,
  SearchCategory,
  executeAuthorizedGlobalSearch,
  filterPermittedRecentRecords,
} from '../utils/globalSearch';
import {
  executePracticeCommandQuery,
  PracticeCommandResult,
} from '../utils/practiceManagerEngine';
import { isMacPlatform } from '../utils/keyboardShortcuts';
import {
  ArrowRight,
  Clock,
  CornerDownLeft,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

interface GlobalSearchPaletteProps {
  open: boolean;
  onClose: () => void;
  state: AppState;
  currentUser: AppUser | null;
  recentRecords: RecentlyAccessedRecord[];
  onSelectResult: (item: GlobalSearchResultItem) => void;
  onSelectRecent: (rec: RecentlyAccessedRecord) => void;
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q || !text) return <>{text}</>;
  const tokens = Array.from(new Set(q.split(/\s+/).filter(Boolean))).sort(
    (a, b) => b.length - a.length
  );
  if (tokens.length === 0) return <>{text}</>;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'ig');
  const tokenLowerSet = new Set(tokens.map((t) => t.toLowerCase()));
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) =>
        part && tokenLowerSet.has(part.toLowerCase()) ? (
          <mark
            key={idx}
            className="bg-[#ffe4e6] text-[#881337] font-bold px-0.5 rounded-xs"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export const GlobalSearchPalette: React.FC<GlobalSearchPaletteProps> = ({
  open,
  onClose,
  state,
  currentUser,
  recentRecords,
  onSelectResult,
  onSelectRecent,
}) => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [category, setCategory] = useState<SearchCategory>('All');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isMac = isMacPlatform();

  useEffect(() => {
    if (open) {
      setQuery('');
      setDebouncedQuery('');
      setCategory('All');
      setActiveIndex(0);
      setIsSearching(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // Brief non-blocking debounce for large datasets to render a clean loading indicator
  useEffect(() => {
    if (!open) return;
    if (!query.trim()) {
      setDebouncedQuery('');
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setIsSearching(false);
    }, 90);
    return () => clearTimeout(timer);
  }, [open, query]);

  const searchOutput = useMemo(() => {
    return executeAuthorizedGlobalSearch({
      state,
      currentUser,
      query: debouncedQuery,
      category,
      limit: 60,
    });
  }, [state, currentUser, debouncedQuery, category]);

  const practiceCommandResult: PracticeCommandResult | null = useMemo(() => {
    if (!debouncedQuery.trim()) return null;
    return executePracticeCommandQuery({
      query: debouncedQuery,
      state,
      currentUser,
    });
  }, [debouncedQuery, state, currentUser]);

  const showRecent = Boolean(state.appSettings?.allowRecentlyAccessedSearch);
  const permittedRecents = useMemo(
    () => (showRecent ? filterPermittedRecentRecords(recentRecords, currentUser, state) : []),
    [showRecent, recentRecords, currentUser, state]
  );

  const showingRecentsList = !debouncedQuery.trim() && showRecent && permittedRecents.length > 0;
  const visibleLength = debouncedQuery.trim()
    ? searchOutput.items.length
    : showingRecentsList
    ? permittedRecents.length
    : 0;

  useEffect(() => {
    setActiveIndex(0);
  }, [debouncedQuery, category]);

  useEffect(() => {
    if (!listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-search-idx="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open || !currentUser) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleLength > 0) {
        setActiveIndex((prev) => (prev + 1) % visibleLength);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleLength > 0) {
        setActiveIndex((prev) => (prev - 1 + visibleLength) % visibleLength);
      }
      return;
    }
    if (e.key === 'Enter' && visibleLength > 0) {
      e.preventDefault();
      if (debouncedQuery.trim()) {
        const picked = searchOutput.items[activeIndex];
        if (picked) onSelectResult(picked);
      } else if (showingRecentsList) {
        const rec = permittedRecents[activeIndex];
        if (rec) onSelectRecent(rec);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-start justify-center pt-[8vh] p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Client & Compliance Search"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
      >
        {/* Top Search Input Row */}
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center gap-3 bg-white">
          <Search className="w-5 h-5 text-[#881337] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search authorized Clients, Codes, PAN, TAN, GSTIN, TDS, GST, ITR, Documents or Suites..."
            className="flex-1 text-sm sm:text-base font-medium text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
            aria-label="Global search query"
          />
          {isSearching && (
            <Loader2 className="w-4 h-4 text-[#881337] animate-spin shrink-0" />
          )}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded border border-slate-300 bg-slate-50 font-mono text-[11px] font-bold text-slate-600 shrink-0">
            Esc
          </kbd>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 text-xs">
          {SEARCH_CATEGORIES.map((cat) => {
            const count = debouncedQuery.trim()
              ? searchOutput.countsByCategory[cat] || 0
              : null;
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#881337] text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                <span>{cat}</span>
                {count !== null && (
                  <span
                    className={`font-mono text-[10px] px-1 rounded ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Results Surface */}
        <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-slate-100 bg-white">
          {practiceCommandResult && (
            <div className="p-3.5 bg-[#f4f7fc] border-b border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0f2145]">
                  <Sparkles className="w-3.5 h-3.5 text-[#d4af37]" />
                  <span>AI Practice Command: {practiceCommandResult.matchedCommand}</span>
                </div>
                <span className="text-[11px] font-mono text-slate-600">{practiceCommandResult.summary}</span>
              </div>
              {practiceCommandResult.rows.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {practiceCommandResult.rows.slice(0, 6).map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => {
                        const targetSuite: SuiteId =
                          (row.suite as SuiteId) ||
                          (practiceCommandResult.targetSuite as SuiteId) ||
                          'welcome';
                        onSelectResult({
                          id: `cmd-${row.id}`,
                          dedupeKey: `cmd-${row.id}`,
                          title: row.title,
                          recordType: 'Practice Command',
                          clientCode: row.clientCode || 'ALL',
                          maskedIdentifier: row.badge || '',
                          fy: state.ui?.fy || '2026-27',
                          description: row.subtitle,
                          category: 'Suites',
                          suiteId: targetSuite,
                          suiteName: targetSuite.toUpperCase(),
                          subTab: practiceCommandResult.targetTab,
                          suiteLocked: false,
                          score: 100,
                        });
                      }}
                      className="text-left p-2 rounded-lg bg-white border border-slate-200 hover:border-[#0f2145] text-[11px] transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[#0f2145] truncate">{row.title}</span>
                        {row.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-semibold text-slate-700 shrink-0">
                            {row.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 truncate mt-0.5">{row.subtitle}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {!debouncedQuery.trim() ? (
            showingRecentsList ? (
              <div className="divide-y divide-slate-100">
                <div className="px-4 py-2 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#881337]" />
                  <span>Recently Accessed Authorized Records</span>
                </div>
                {permittedRecents.map((rec, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      data-search-idx={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => onSelectRecent(rec)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition cursor-pointer ${
                        active ? 'bg-[#fff8f9] border-l-2 border-l-[#881337]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {rec.title}
                          </span>
                          {rec.clientCode && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10.5px] font-bold text-slate-700">
                              {rec.clientCode}
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-[#fff1f2] border border-[#fecdd3] text-[10.5px] font-bold text-[#881337]">
                            {rec.recordType}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {rec.maskedIdentifier ? `${rec.maskedIdentifier} · ` : ''}
                          {rec.fy ? `FY ${rec.fy} · ` : ''}
                          {rec.description}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-6 py-8 text-center space-y-3">
                <Search className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="text-sm font-bold text-slate-800">
                  Authorized Quick Search &amp; AI Practice Commands
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Type a partial Client Name, Code, PAN, TAN, GSTIN, Document, or try a natural-language Practice Command below:
                </p>
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  {[
                    "Today's critical P0 assignments",
                    'Unprocessed Form 168 / 26AS',
                    'Pending TDS corrections',
                    'GST awaiting filing',
                    'Unresolved justification defaults',
                    'Weekly practice report',
                  ].map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => setQuery(cmd)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:border-[#0f2145] text-[11px] font-semibold text-[#0f2145] cursor-pointer"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : searchOutput.items.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <div className="text-sm font-bold text-slate-800">
                No matching authorized records found for &ldquo;{debouncedQuery}&rdquo;
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Try another Client Code, partial name, or switch category filters. Records from restricted suites or unassigned clients are hidden by security policy.
              </p>
            </div>
          ) : (
            searchOutput.items.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-search-idx={idx}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => onSelectResult(item)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition cursor-pointer ${
                    active ? 'bg-[#fff8f9] border-l-2 border-l-[#881337]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 truncate">
                        <HighlightedText text={item.title} query={debouncedQuery} />
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10.5px] font-bold text-slate-700">
                        <HighlightedText text={item.clientCode} query={debouncedQuery} />
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10.5px] font-semibold text-slate-700">
                        <HighlightedText text={item.recordType} query={debouncedQuery} />
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#fff1f2] border border-[#fecdd3] text-[10.5px] font-bold text-[#881337]">
                        <HighlightedText text={item.suiteName} query={debouncedQuery} />
                      </span>
                      {item.suiteLocked && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-rose-700">
                          <Lock className="w-3 h-3" /> Locked
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                      {item.maskedIdentifier && (
                        <span className="font-mono text-slate-700">
                          <HighlightedText text={item.maskedIdentifier} query={debouncedQuery} />
                        </span>
                      )}
                      {item.fy && (
                        <span className="font-mono text-slate-500">
                          <HighlightedText text={`FY ${item.fy}`} query={debouncedQuery} />
                        </span>
                      )}
                      <span className="text-slate-500 truncate">
                        <HighlightedText text={item.description} query={debouncedQuery} />
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-[#881337]">
                    {active && <CornerDownLeft className="w-3.5 h-3.5" />}
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Security & Keyboard Hint */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>
              Scoped to <strong className="text-slate-700">{currentUser.name}</strong> ({currentUser.role}) · Identifiers masked
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>{isMac ? '⌘K' : 'Ctrl+K'} Toggle</span>
          </div>
        </div>
      </div>
    </div>
  );
};
