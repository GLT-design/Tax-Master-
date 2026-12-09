import React, { useState, useEffect, useRef } from 'react';
import {
  FilePlus2,
  UserPlus,
  FileSpreadsheet,
  Zap,
  X,
} from 'lucide-react';

interface QuickActionsProps {
  onAddFiling: () => void;
  onAddDeductor: () => void;
  onGenerateReport: () => void;
}

export const QuickActions: React.FC<QuickActionsProps> = ({
  onAddFiling,
  onAddDeductor,
  onGenerateReport,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const actions = [
    {
      id: 'add-filing',
      label: 'Add Filing',
      icon: <FilePlus2 className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061] shrink-0" />,
      onClick: () => {
        setIsOpen(false);
        onAddFiling();
      },
    },
    {
      id: 'add-deductor',
      label: 'Add Deductor',
      icon: <UserPlus className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061] shrink-0" />,
      onClick: () => {
        setIsOpen(false);
        onAddDeductor();
      },
    },
    {
      id: 'generate-report',
      label: 'Generate Report',
      icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />,
      onClick: () => {
        setIsOpen(false);
        onGenerateReport();
      },
    },
  ];

  return (
    <div
      ref={containerRef}
      className="no-print fixed bottom-6 right-6 z-40 flex flex-col items-end gap-2.5"
    >
      {/* Expandable Floating Action Menu */}
      {isOpen && (
        <div
          role="menu"
          aria-label="Quick Actions Menu"
          className="w-52 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden py-1.5"
        >
          <div className="px-3.5 py-1.5 border-b border-slate-100 text-[10.5px] font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
            Quick Actions
          </div>
          <div className="p-1.5 space-y-1">
            {actions.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={item.onClick}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-[#0f2145] dark:text-[#f5d061] transition cursor-pointer whitespace-nowrap"
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Floating Action Button (FAB) */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="Quick Actions"
        className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs shadow-xl border-2 border-[#d4af37] transition cursor-pointer whitespace-nowrap"
      >
        {isOpen ? (
          <X className="w-4 h-4 text-[#d4af37] shrink-0" />
        ) : (
          <Zap className="w-4 h-4 text-[#d4af37] shrink-0" />
        )}
        <span>Quick Actions</span>
      </button>
    </div>
  );
};
