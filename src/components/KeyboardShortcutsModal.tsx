import React, { useMemo, useState } from 'react';
import {
  Keyboard,
  Lock,
  Monitor,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AppUser } from '../types';
import {
  ShortcutCategory,
  buildKeyboardShortcutsCatalog,
  isMacPlatform,
} from '../utils/keyboardShortcuts';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: AppUser | null;
}

const SHORTCUT_CATEGORIES: Array<'All' | ShortcutCategory> = [
  'All',
  'Global',
  'Navigation',
  'Search',
  'Dialogs & Overlays',
];

export const KeyboardShortcutsReferenceContent: React.FC<{
  currentUser: AppUser | null;
}> = ({ currentUser }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ShortcutCategory>('All');
  const isMac = isMacPlatform();

  const catalog = useMemo(() => buildKeyboardShortcutsCatalog(currentUser), [currentUser]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return [
        item.category,
        item.winKeys,
        item.macKeys,
        item.action,
        item.description,
        item.scope,
        item.availabilityStatus,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [catalog, searchQuery, selectedCategory]);

  const countsByCategory = useMemo(() => {
    const counts: Record<'All' | ShortcutCategory, number> = {
      All: catalog.length,
      Global: 0,
      Navigation: 0,
      Search: 0,
      'Dialogs & Overlays': 0,
    };
    catalog.forEach((c) => {
      counts[c.category] = (counts[c.category] || 0) + 1;
    });
    return counts;
  }, [catalog]);

  return (
    <div className="space-y-4 text-xs text-slate-700">
      {/* Search + Category Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search shortcuts by key, action, suite, or scope..."
            aria-label="Search keyboard shortcuts"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#881337]"
          />
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 shrink-0">
          <Monitor className="w-3.5 h-3.5 text-[#881337]" />
          <span>{isMac ? 'macOS Keymap Active' : 'Windows / Linux Keymap Active'}</span>
        </div>
      </div>

      {/* Category Filter Pills (Tabs) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SHORTCUT_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer flex items-center gap-1.5 ${
                active
                  ? 'bg-[#881337] text-white'
                  : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200/70'
              }`}
            >
              <span>{cat}</span>
              <span
                className={`font-mono text-[10px] px-1 rounded ${
                  active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                }`}
              >
                {countsByCategory[cat]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Authoritative Shortcuts Table */}
      <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
              <tr>
                <th className="py-2.5 px-3">Key Combination</th>
                <th className="py-2.5 px-3">Action &amp; Description</th>
                <th className="py-2.5 px-3">Scope</th>
                <th className="py-2.5 px-3">Availability / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 align-top whitespace-nowrap">
                    <kbd className="inline-block px-2 py-1 rounded border border-slate-300 bg-slate-50 font-mono text-[11px] font-bold text-slate-900">
                      {isMac ? item.macKeys : item.winKeys}
                    </kbd>
                    <div className="text-[10px] text-slate-400 mt-1 font-mono">
                      {isMac ? `Win: ${item.winKeys}` : `Mac: ${item.macKeys}`}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                        {item.category}
                      </span>
                      <span>{item.action}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                      {item.description}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-700 whitespace-nowrap">
                    {item.scope}
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    {item.isAuthorized && !item.isRestricted ? (
                      <span className="inline-flex items-start gap-1 text-[11px] font-semibold text-emerald-700">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{item.availabilityStatus}</span>
                      </span>
                    ) : item.isRestricted ? (
                      <span className="inline-flex items-start gap-1 text-[11px] font-semibold text-rose-700">
                        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{item.availabilityStatus}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-start gap-1 text-[11px] font-semibold text-amber-700">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{item.availabilityStatus}</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    No shortcuts match &ldquo;{searchQuery}&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Safeguards & Browser / OS Constraints */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 leading-relaxed space-y-1">
        <div className="font-bold text-slate-800">Safeguards, Conflict Prevention &amp; Browser Limits</div>
        <p>
          · Only verified, actively bound shortcuts are listed above. No fictitious or unimplemented keybindings are shown.
        </p>
        <p>
          · Shortcuts strictly obey role permissions and suite-locking rules—triggering a restricted suite opens its Lock Screen instead of bypassing authentication.
        </p>
        <p>
          · Suite navigation (<kbd className="px-1 border rounded bg-white font-mono">Ctrl+Alt+1..9</kbd>) is suppressed inside inputs, textareas, dropdowns, and editable table cells to avoid typing conflicts.
        </p>
      </div>
    </div>
  );
};

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  open,
  onClose,
  currentUser,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="kbd-shortcuts-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-[#881337] shadow-2xl max-w-4xl w-full flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#881337]" />
            <h2 id="kbd-shortcuts-title" className="text-sm font-black text-slate-900">
              Keyboard Shortcuts &amp; Quick Navigation Reference
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Keyboard Shortcuts reference"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          <KeyboardShortcutsReferenceContent currentUser={currentUser} />
        </div>
      </div>
    </div>
  );
};
