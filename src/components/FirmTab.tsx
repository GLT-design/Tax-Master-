import React, { useRef } from 'react';
import { FirmInfo, SignerInfo } from '../types';
import { CA_LOGO_PRIMARY_PATH } from '../config/suiteThemes';
import { Letterhead } from './Letterhead';
import { SignatureBlock } from './SignatureBlock';
import { diff, todayISO } from '../utils/tds';
import { Building2, Award, ShieldCheck, Upload, Trash2, Eye, Printer } from 'lucide-react';

interface FirmTabProps {
  firm: FirmInfo;
  signer: SignerInfo;
  onUpdateFirm: (firm: FirmInfo) => void;
  onUpdateSigner: (signer: SignerInfo) => void;
  onPrintTab: () => void;
}

export const DESIGNATION_OPTIONS = [
  'Proprietor',
  'Partner',
  'Managing Partner',
  'Director',
  'Managing Director',
  'Chartered Accountant',
  'Company Secretary',
  'Cost Accountant',
  'Authorised Signatory',
  'Principal Officer',
  'Tax Practitioner',
];

export const FirmTab: React.FC<FirmTabProps> = ({
  firm,
  signer,
  onUpdateFirm,
  onUpdateSigner,
  onPrintTab,
}) => {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = (
    file: File,
    maxW: number,
    callback: (base64: string) => void
  ) => {
    const reader = new FileReader();
    reader.onerror = () => {
      // Silently ignore unreadable image without crashing form
    };
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => {
        if (typeof e.target?.result === 'string' && e.target.result.startsWith('data:image/')) {
          callback(e.target.result);
        }
      };
      img.onload = () => {
        const scale = Math.min(1, maxW / (img.width || maxW));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.width || maxW) * scale));
        canvas.height = Math.max(1, Math.round((img.height || maxW) * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          callback(canvas.toDataURL('image/png'));
        }
      };
      if (e.target?.result) {
        img.src = e.target.result as string;
      }
    };
    reader.readAsDataURL(file);
  };

  const today = todayISO();
  const dscTo = signer.dsc.to;
  let dscWarning = '';
  if (dscTo) {
    if (dscTo < today) {
      dscWarning = '⚠ This digital signature certificate has expired. Please renew it.';
    } else if (diff(dscTo, today) <= 30) {
      dscWarning = '⚠ Digital signature certificate expires within 30 days.';
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
      {/* Left Column: Form Controls */}
      <div className="space-y-6">
        {/* 1. Firm Details */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-[#0f2145] dark:text-[#f5d061] font-bold text-xs uppercase tracking-wider">
            <Building2 className="w-4 h-4" />
            Firm Header (Appears on Home &amp; all printouts)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Firm Name</span>
              <input
                type="text"
                value={firm.name}
                onChange={(e) => onUpdateFirm({ ...firm, name: e.target.value })}
                placeholder="e.g. M/s S. K. &amp; Associates"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Sub-heading / Profession
              </span>
              <input
                type="text"
                value={firm.tagline}
                onChange={(e) =>
                  onUpdateFirm({ ...firm, tagline: e.target.value })
                }
                placeholder="e.g. Chartered Accountants"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Address</span>
              <textarea
                value={firm.address}
                onChange={(e) =>
                  onUpdateFirm({ ...firm, address: e.target.value })
                }
                placeholder="Office suite, street, city, state and PIN code"
                rows={2}
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none resize-y"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Email ID</span>
              <input
                type="email"
                value={firm.email}
                onChange={(e) => onUpdateFirm({ ...firm, email: e.target.value })}
                placeholder="contact@firm.com"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Phone Number</span>
              <input
                type="tel"
                value={firm.phone}
                onChange={(e) => onUpdateFirm({ ...firm, phone: e.target.value })}
                placeholder="+91 98765 43210"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Firm Reg. No. (FRN)
              </span>
              <input
                type="text"
                value={firm.frn}
                onChange={(e) => onUpdateFirm({ ...firm, frn: e.target.value })}
                placeholder="e.g. 012345N"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Website (Optional)
              </span>
              <input
                type="text"
                value={firm.web}
                onChange={(e) => onUpdateFirm({ ...firm, web: e.target.value })}
                placeholder="https://..."
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            {/* Firm Logo upload */}
            <div className="sm:col-span-2 pt-1 border-t border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-lg border border-[#DCE3EC] bg-white p-1 flex items-center justify-center overflow-hidden shrink-0">
                  <img
                    src={firm.logo || CA_LOGO_PRIMARY_PATH}
                    alt={firm.name || 'Default CA Practice Emblem'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain object-center"
                  />
                </div>
                <div>
                  <span className="text-xs font-semibold text-[#18243A] block">
                    {firm.logo ? 'Custom Practice Logo Active' : 'Default CA Practice Emblem Active'}
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    Preserved CA logo shown across lock screen, suites, navigation &amp; reports
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={logoInputRef}
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleImageUpload(e.target.files[0], 400, (base64) =>
                        onUpdateFirm({ ...firm, logo: base64 })
                      );
                    }
                    e.target.value = '';
                  }}
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-slate-300 hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {firm.logo ? 'Change' : 'Upload Logo'}
                </button>
                {firm.logo && (
                  <button
                    type="button"
                    onClick={() => onUpdateFirm({ ...firm, logo: '' })}
                    className="p-1.5 text-rose-600 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-md"
                    title="Remove Logo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Signing Authority */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-[#0f2145] dark:text-[#f5d061] font-bold text-xs uppercase tracking-wider">
            <Award className="w-4 h-4" />
            Signing Authority
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Name of Signatory
              </span>
              <input
                type="text"
                value={signer.name}
                onChange={(e) =>
                  onUpdateSigner({ ...signer, name: e.target.value })
                }
                placeholder="e.g. CA. Rajesh Sharma"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Designation</span>
              <input
                type="text"
                list="designationList"
                value={signer.designation}
                onChange={(e) =>
                  onUpdateSigner({ ...signer, designation: e.target.value })
                }
                placeholder="Partner / Proprietor / CA"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
              <datalist id="designationList">
                {DESIGNATION_OPTIONS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Registration Label
              </span>
              <input
                type="text"
                value={signer.regLabel}
                onChange={(e) =>
                  onUpdateSigner({ ...signer, regLabel: e.target.value })
                }
                placeholder="e.g. Membership / Registration No."
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Membership / Reg. No.
              </span>
              <input
                type="text"
                value={signer.regNo}
                onChange={(e) =>
                  onUpdateSigner({ ...signer, regNo: e.target.value })
                }
                placeholder="e.g. 504123"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono"
              />
            </label>

            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Place</span>
              <input
                type="text"
                value={signer.place}
                onChange={(e) =>
                  onUpdateSigner({ ...signer, place: e.target.value })
                }
                placeholder="e.g. Mumbai"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            {/* Signature image upload */}
            <div className="sm:col-span-2 pt-1 border-t border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {signer.sigImg ? (
                  <img
                    src={signer.sigImg}
                    alt="Signature"
                    className="h-10 w-24 object-contain rounded border border-slate-200 bg-white p-1"
                  />
                ) : (
                  <div className="h-10 w-24 rounded border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
                    No signature
                  </div>
                )}
                <span className="text-xs text-slate-600">
                  Scanned Signature
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={sigInputRef}
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleImageUpload(e.target.files[0], 520, (base64) =>
                        onUpdateSigner({ ...signer, sigImg: base64 })
                      );
                    }
                    e.target.value = '';
                  }}
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => sigInputRef.current?.click()}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-slate-300 hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {signer.sigImg ? 'Change' : 'Upload Signature'}
                </button>
                {signer.sigImg && (
                  <button
                    type="button"
                    onClick={() => onUpdateSigner({ ...signer, sigImg: '' })}
                    className="p-1.5 text-rose-600 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-md"
                    title="Remove Signature"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <label className="sm:col-span-2 flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={signer.showImg}
                onChange={(e) =>
                  onUpdateSigner({ ...signer, showImg: e.target.checked })
                }
                className="w-4 h-4 rounded text-[#0f2145] dark:text-[#f5d061] border-slate-300 focus:ring-[#0f2145]"
              />
              <span className="font-medium text-slate-800">
                Print scanned signature image on client summaries and reports
              </span>
            </label>
          </div>
        </div>

        {/* 3. Digital Signature (DSC) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-[#0f2145] dark:text-[#f5d061] font-bold text-xs uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" />
            Digital Signature Certificate (DSC)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Certificate Holder Name
              </span>
              <input
                type="text"
                value={signer.dsc.holder}
                onChange={(e) =>
                  onUpdateSigner({
                    ...signer,
                    dsc: { ...signer.dsc, holder: e.target.value },
                  })
                }
                placeholder="e.g. Rajesh Sharma"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">DSC Class</span>
              <input
                type="text"
                value={signer.dsc.cls}
                onChange={(e) =>
                  onUpdateSigner({
                    ...signer,
                    dsc: { ...signer.dsc, cls: e.target.value },
                  })
                }
                placeholder="Class 3"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Provider / Token
              </span>
              <input
                type="text"
                value={signer.dsc.provider}
                onChange={(e) =>
                  onUpdateSigner({
                    ...signer,
                    dsc: { ...signer.dsc, provider: e.target.value },
                  })
                }
                placeholder="e.g. eMudhra / Sify / SafeScrypt"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Certificate Serial Number
              </span>
              <input
                type="text"
                value={signer.dsc.serial}
                onChange={(e) =>
                  onUpdateSigner({
                    ...signer,
                    dsc: { ...signer.dsc, serial: e.target.value },
                  })
                }
                placeholder="Hex or alphanumeric serial"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono"
              />
            </label>

            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold text-slate-700">
                Certifying Authority (Issuer)
              </span>
              <input
                type="text"
                value={signer.dsc.issuer}
                onChange={(e) =>
                  onUpdateSigner({
                    ...signer,
                    dsc: { ...signer.dsc, issuer: e.target.value },
                  })
                }
                placeholder="e.g. eMudhra Sub-CA for Class 3 Individual"
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Valid From</span>
              <input
                type="date"
                value={signer.dsc.from}
                onChange={(e) =>
                  onUpdateSigner({
                    ...signer,
                    dsc: { ...signer.dsc, from: e.target.value },
                  })
                }
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700">Valid To</span>
              <input
                type="date"
                value={signer.dsc.to}
                onChange={(e) =>
                  onUpdateSigner({
                    ...signer,
                    dsc: { ...signer.dsc, to: e.target.value },
                  })
                }
                className="bg-amber-50/50 border border-slate-300 rounded-md p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
            </label>

            {dscWarning && (
              <div className="sm:col-span-2 p-2 rounded bg-rose-50 text-rose-700 font-semibold text-xs border border-slate-200 dark:border-slate-700">
                {dscWarning}
              </div>
            )}

            <label className="sm:col-span-2 flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={signer.showDsc}
                onChange={(e) =>
                  onUpdateSigner({ ...signer, showDsc: e.target.checked })
                }
                className="w-4 h-4 rounded text-[#0f2145] dark:text-[#f5d061] border-slate-300 focus:ring-[#0f2145]"
              />
              <span className="font-medium text-slate-800">
                Print digital signature details block on client summaries
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Right Column: Live Printable Preview */}
      <div className="space-y-6 sticky top-28">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-md">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
            <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5">
              <Eye className="w-4 h-4" />
              Live Letterhead &amp; Signature Preview
            </h3>
            <button
              onClick={onPrintTab}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e6b219] text-slate-950 font-bold text-xs shadow-xs transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Practice Profile</span>
            </button>
          </div>

          <div className="border border-slate-200/90 rounded-lg p-6 bg-white shadow-xs space-y-6">
            <Letterhead firm={firm} />

            <div className="py-6 text-center text-xs text-slate-400 italic">
              [ Document Body / Quarterly Filing Data Will Appear Here ]
            </div>

            <SignatureBlock firm={firm} signer={signer} />
          </div>
        </div>
      </div>
    </div>
  );
};
