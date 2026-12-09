import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';

interface DigitalClockProps {
  /** Preferred IANA timezone (defaults to Asia/Kolkata if omitted or invalid). */
  timeZone?: string;
  /** Visual variant to match dark-blue (#0f2145) hero panels or light surfaces. */
  variant?: 'blue' | 'light';
  /** Optional additional class names. */
  className?: string;
}

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

function resolveSafeTimeZone(preferred?: string): string {
  const candidate = (preferred || '').trim();
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-IN', { timeZone: candidate }).format(new Date());
      return candidate;
    } catch {
      // Fall back to default Indian practice timezone if candidate is invalid
    }
  }
  return DEFAULT_TIMEZONE;
}

interface FormattedClockParts {
  hours: string;
  minutes: string;
  seconds: string;
  dayPeriod: string;
  weekday: string;
  dateText: string;
  tzShort: string;
}

function formatClockParts(now: Date, timeZone: string): FormattedClockParts {
  const timeFormatter = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const parts = timeFormatter.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const weekday = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'long',
  }).format(now);

  const dateText = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(now);

  let tzShort = timeZone === 'Asia/Kolkata' ? 'IST' : timeZone;
  try {
    const tzParts = new Intl.DateTimeFormat('en-IN', {
      timeZone,
      timeZoneName: 'short',
    }).formatToParts(now);
    const shortVal = tzParts.find((p) => p.type === 'timeZoneName')?.value;
    if (shortVal) {
      tzShort = shortVal === 'GMT+5:30' ? 'IST' : shortVal;
    }
  } catch {
    // Keep default label
  }

  return {
    hours: pick('hour').padStart(2, '0'),
    minutes: pick('minute').padStart(2, '0'),
    seconds: pick('second').padStart(2, '0'),
    dayPeriod: (pick('dayPeriod') || '').toUpperCase(),
    weekday,
    dateText,
    tzShort,
  };
}

export const DigitalClock: React.FC<DigitalClockProps> = ({
  timeZone,
  variant = 'blue',
  className = '',
}) => {
  const effectiveTimeZone = useMemo(() => resolveSafeTimeZone(timeZone), [timeZone]);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formatted = useMemo(
    () => formatClockParts(now, effectiveTimeZone),
    [now, effectiveTimeZone]
  );

  const isBlue = variant === 'blue';

  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={`Live Practice Time: ${formatted.hours}:${formatted.minutes}:${formatted.seconds} ${formatted.dayPeriod}, ${formatted.weekday}, ${formatted.dateText}`}
      className={`rounded-xl border px-4 py-3 transition-colors ${
        isBlue
          ? 'bg-[#091632]/85 border-white/15 text-white shadow-inner'
          : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-[#0f2145] dark:text-white'
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider">
          <Clock className={`w-3.5 h-3.5 shrink-0 ${isBlue ? 'text-[#f5d061]' : 'text-[#881337]'}`} />
          <span className={isBlue ? 'text-[#f5d061]' : 'text-[#881337]'}>
            Live Practice Clock
          </span>
        </div>
        <span
          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
            isBlue
              ? 'bg-white/10 border-white/15 text-slate-200'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-[#0f2145] dark:text-slate-200'
          }`}
        >
          {formatted.tzShort} · {effectiveTimeZone}
        </span>
      </div>

      <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
        <div
          className={`font-mono tabular-nums text-2xl sm:text-3xl font-extrabold tracking-tight leading-none ${
            isBlue ? 'text-white' : 'text-[#0f2145] dark:text-white'
          }`}
        >
          <span>{formatted.hours}</span>
          <span className={isBlue ? 'text-[#f5d061]' : 'text-[#881337]'}>:</span>
          <span>{formatted.minutes}</span>
          <span className={isBlue ? 'text-[#f5d061]' : 'text-[#881337]'}>:</span>
          <span className={isBlue ? 'text-[#f5d061]' : 'text-[#881337]'}>
            {formatted.seconds}
          </span>
        </div>
        {formatted.dayPeriod && (
          <span
            className={`font-mono text-xs font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded ${
              isBlue
                ? 'bg-[#f5d061]/15 text-[#f5d061] border border-[#f5d061]/30'
                : 'bg-[#0f2145] text-white'
            }`}
          >
            {formatted.dayPeriod}
          </span>
        )}
      </div>

      <div
        className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${
          isBlue ? 'text-slate-200' : 'text-slate-600 dark:text-slate-300'
        }`}
      >
        <Calendar className={`w-3.5 h-3.5 shrink-0 ${isBlue ? 'text-slate-300' : 'text-slate-400'}`} />
        <span>
          <strong className={isBlue ? 'text-white' : 'text-[#0f2145] dark:text-white'}>
            {formatted.weekday}
          </strong>
          {', '}
          <span>{formatted.dateText}</span>
        </span>
      </div>
    </div>
  );
};
