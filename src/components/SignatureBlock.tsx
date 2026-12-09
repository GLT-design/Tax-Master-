import React from 'react';
import { FirmInfo, SignerInfo } from '../types';
import { fmtD, todayISO } from '../utils/tds';
import { ShieldCheck } from 'lucide-react';

interface SignatureBlockProps {
  firm: FirmInfo;
  signer: SignerInfo;
  className?: string;
}

export const SignatureBlock: React.FC<SignatureBlockProps> = ({
  firm,
  signer,
  className = '',
}) => {
  const d = signer.dsc;

  return (
    <div
      className={`grid grid-cols-1 md:grid-cols-2 gap-6 mt-6 pt-4 border-t border-slate-200 text-xs text-slate-800 ${className}`}
    >
      {/* Left: Signing Authority Signature */}
      <div className="flex flex-col justify-between min-h-[120px]">
        <div>
          <div className="text-slate-600 mb-1">
            For <strong className="text-slate-900">{firm.name || 'Firm Name'}</strong>
          </div>
          {signer.showImg && signer.sigImg ? (
            <div className="my-1.5 h-14 flex items-center">
              <img
                src={signer.sigImg}
                alt="Signature"
                className="max-h-12 max-w-[180px] object-contain"
              />
            </div>
          ) : (
            <div className="h-12 border-b border-dashed border-slate-300 w-52 mb-2"></div>
          )}
        </div>

        <div>
          <div className="font-bold text-slate-900 text-sm">
            {signer.name || 'Signing Authority Name'}
          </div>
          <div className="text-slate-700">{signer.designation || 'Designation'}</div>
          <div className="text-slate-600">
            {signer.regLabel || 'Membership / Registration No.'}:{' '}
            <span className="font-mono">{signer.regNo || '—'}</span>
          </div>
          <div className="text-slate-500 mt-1.5 text-[11px]">
            Place: {signer.place || '—'} &nbsp;&nbsp;|&nbsp;&nbsp; Date:{' '}
            {fmtD(todayISO())}
          </div>
        </div>
      </div>

      {/* Right: Digital Signature (DSC) details */}
      {signer.showDsc ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-3.5 space-y-1 text-[11.5px] leading-relaxed">
          <div className="flex items-center gap-1.5 text-[#0f2145] dark:text-[#f5d061] font-bold uppercase tracking-wider text-[11px] mb-1.5 pb-1 border-b border-slate-200 dark:border-slate-700/80">
            <ShieldCheck className="w-3.5 h-3.5" />
            Digital Signature Details
          </div>
          <div>
            <span className="text-slate-500">Holder:</span>{' '}
            <strong className="text-slate-900">{d.holder || signer.name || '—'}</strong>
          </div>
          <div>
            <span className="text-slate-500">Class / Token:</span>{' '}
            <span className="text-slate-800">
              {[d.cls, d.provider].filter(Boolean).join(' · ') || '—'}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Serial No.:</span>{' '}
            <span className="font-mono text-slate-800">{d.serial || '—'}</span>
          </div>
          <div>
            <span className="text-slate-500">Certifying Authority:</span>{' '}
            <span className="text-slate-800">{d.issuer || '—'}</span>
          </div>
          <div>
            <span className="text-slate-500">Validity:</span>{' '}
            <span className="text-slate-800 font-medium">
              {fmtD(d.from) || '—'} to {fmtD(d.to) || '—'}
            </span>
          </div>
          <div className="text-[10.5px] text-slate-500 italic pt-1 border-t border-slate-200 dark:border-slate-700/60">
            Recorded for audit reference. Apply cryptographic DSC token when e-filing.
          </div>
        </div>
      ) : (
        <div></div>
      )}
    </div>
  );
};
