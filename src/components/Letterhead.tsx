import React from 'react';
import { FirmInfo } from '../types';
import { CA_LOGO_PRIMARY_PATH } from '../config/suiteThemes';
import { Phone, Mail, Globe, Hash } from 'lucide-react';

interface LetterheadProps {
  firm: FirmInfo;
  className?: string;
}

export const Letterhead: React.FC<LetterheadProps> = ({ firm, className = '' }) => {
  const hasInfo = firm.phone || firm.email || firm.web || firm.frn;
  const logoSrc = firm.logo || CA_LOGO_PRIMARY_PATH;

  return (
    <div
      className={`border-b-2 border-double border-[#102B60] pb-4 flex flex-col sm:flex-row items-center gap-4 sm:gap-6 ${className}`}
    >
      <div className="h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-lg bg-white p-1 border border-[#DCE3EC] shrink-0 flex items-center justify-center overflow-hidden">
        <img
          src={logoSrc}
          alt={firm.name || 'TAXMASTER PRO Practice Hub CA Logo'}
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain object-center"
        />
      </div>

      <div className="flex-1 text-center sm:text-left">
        <h2 className="text-xl sm:text-2xl font-bold tracking-wide text-[#102B60] dark:text-[#F3E6C5] m-0 leading-tight">
          {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
        </h2>
        {firm.tagline && (
          <div className="text-xs italic text-slate-600 mt-0.5">
            {firm.tagline}
          </div>
        )}
        {firm.address && (
          <div className="text-xs text-slate-700 whitespace-pre-line mt-1.5 leading-relaxed">
            {firm.address}
          </div>
        )}
        {hasInfo && (
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs text-slate-600 mt-2 pt-1 border-t border-slate-100">
            {firm.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" /> {firm.phone}
              </span>
            )}
            {firm.email && (
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" /> {firm.email}
              </span>
            )}
            {firm.web && (
              <span className="inline-flex items-center gap-1">
                <Globe className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" /> {firm.web}
              </span>
            )}
            {firm.frn && (
              <span className="inline-flex items-center gap-1">
                <Hash className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" /> FRN: {firm.frn}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
