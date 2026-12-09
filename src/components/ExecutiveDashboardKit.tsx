import React from 'react';
import { getAuraCardProps } from '../utils/aura3d';

interface SuiteKpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'burgundy' | 'emerald' | 'amber' | 'rose' | 'navy';
  accentColor?: string;
  onClick?: () => void;
}

const VALUE_TONE_CLASS: Record<NonNullable<SuiteKpiCardProps['tone']>, string> = {
  default: 'text-[#18243A] dark:text-slate-100',
  burgundy: 'text-[#963D59] dark:text-rose-300',
  emerald: 'text-[#16835B] dark:text-emerald-400',
  amber: 'text-[#B17A27] dark:text-amber-400',
  rose: 'text-[#963D59] dark:text-rose-400',
  navy: 'text-[#102B60] dark:text-[#F3E6C5]',
};

const ICON_TONE_CLASS: Record<NonNullable<SuiteKpiCardProps['tone']>, string> = {
  default: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  burgundy: 'bg-[#FBF2F5] dark:bg-rose-950/50 text-[#963D59] dark:text-rose-300 border-[#EED0D9] dark:border-rose-900',
  emerald: 'bg-[#EEF9F4] dark:bg-emerald-950/50 text-[#16835B] dark:text-emerald-400 border-[#C5E8D7] dark:border-emerald-900',
  amber: 'bg-[#FCF7EC] dark:bg-amber-950/50 text-[#B17A27] dark:text-amber-400 border-[#F0DEC0] dark:border-amber-900',
  rose: 'bg-[#FBF2F5] dark:bg-rose-950/50 text-[#963D59] dark:text-rose-400 border-[#EED0D9] dark:border-rose-900',
  navy: 'bg-[#F4F7FC] dark:bg-slate-800 text-[#102B60] dark:text-[#F3E6C5] border-[#DCE3EC] dark:border-slate-700',
};

export const SuiteKpiCard: React.FC<SuiteKpiCardProps> = ({
  label,
  value,
  sublabel,
  icon,
  tone = 'default',
  accentColor,
  onClick,
}) => {
  const interactiveCls = onClick
    ? 'cursor-pointer hover:border-[#102B60]/45 dark:hover:border-amber-400/50 hover:shadow-md transition'
    : '';
  const auraProps = getAuraCardProps(3.5, -3, 1.008);
  const topBorderStyle = accentColor ? { borderTopWidth: '3px', borderTopColor: accentColor } : undefined;
  const valueStyle = accentColor ? { color: accentColor } : undefined;

  const content = (
    <div className="aura-card-content">
      <div className="flex items-start justify-between gap-2.5">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-snug">
          {label}
        </span>
        {icon && (
          <span
            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
              accentColor ? 'bg-slate-50 border-[#DCE3EC]' : ICON_TONE_CLASS[tone]
            }`}
            style={accentColor ? { color: accentColor, borderColor: `${accentColor}33`, backgroundColor: `${accentColor}12` } : undefined}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>
      <div
        className={`text-2xl font-bold font-mono tabular-nums tracking-tight mt-2 leading-none ${
          accentColor ? '' : VALUE_TONE_CLASS[tone]
        }`}
        style={valueStyle}
      >
        {value}
      </div>
      {sublabel && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 truncate">
          {sublabel}
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        {...auraProps}
        style={topBorderStyle}
        className={`aura-suite-card backdrop-blur-md w-full text-left bg-white/95 dark:bg-slate-900/95 rounded-xl border border-[#DCE3EC] dark:border-slate-800 p-4 shadow-xs ${interactiveCls}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      {...auraProps}
      style={topBorderStyle}
      className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-[#DCE3EC] dark:border-slate-800 p-4 shadow-xs"
    >
      {content}
    </div>
  );
};

interface SuiteSectionCardProps {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  accentColor?: string;
  children: React.ReactNode;
  className?: string;
}

export const SuiteSectionCard: React.FC<SuiteSectionCardProps> = ({
  title,
  subtitle,
  rightSlot,
  accentColor,
  children,
  className = '',
}) => {
  return (
    <section
      {...getAuraCardProps(2, -2, 1.002)}
      style={accentColor ? { borderTopWidth: '3px', borderTopColor: accentColor } : undefined}
      className={`aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-[#DCE3EC] dark:border-slate-800 p-4 sm:p-5 space-y-3.5 shadow-xs ${className}`}
    >
      <div className="aura-card-content flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#18243A] dark:text-slate-100 leading-snug">
            {title}
          </h3>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>
      <div className="aura-card-content">{children}</div>
    </section>
  );
};
