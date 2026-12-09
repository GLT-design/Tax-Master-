import React, { useState } from 'react';
import { Deductor } from '../types';
import { okTan, okPan, okGstin, ENTITY_TYPES, DKEYS } from '../utils/tds';
import { DESIGNATION_OPTIONS } from './FirmTab';
import { useUiFeedback } from './UiFeedback';
import { X, Eye, EyeOff, Check, AlertCircle } from 'lucide-react';

interface DeductorModalProps {
  deductor: Deductor | null;
  isNew: boolean;
  onSave: (deductor: Deductor) => void;
  onClose: () => void;
  existingCodes: string[];
}

export const DeductorModal: React.FC<DeductorModalProps> = ({
  deductor,
  isNew,
  onSave,
  onClose,
  existingCodes,
}) => {
  const { confirmAction } = useUiFeedback();
  const [form, setForm] = useState<Deductor>(
    deductor || ({} as Deductor)
  );
  const [showEPw, setShowEPw] = useState(false);
  const [showTPw, setShowTPw] = useState(false);
  const [error, setError] = useState('');

  if (!deductor) return null;

  const handleChange = (field: keyof Deductor, value: string) => {
    let formatted = value;
    if (
      field === 'tan' ||
      field === 'pan' ||
      field === 'rpPan' ||
      field === 'gstin' ||
      field === 'cin' ||
      field === 'msmeTag'
    ) {
      formatted = value.toUpperCase();
    }
    setForm((prev) => ({ ...prev, [field]: formatted }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code.trim()) {
      setError('Code No is required.');
      return;
    }
    if (!form.name.trim() && !form.tan.trim()) {
      setError('Enter at least Deductor Name or TAN.');
      return;
    }

    if (
      isNew &&
      existingCodes.includes(form.code.trim())
    ) {
      setError(`Code No "${form.code}" is already in use.`);
      return;
    }

    const warnings: string[] = [];
    if (form.tan && !okTan(form.tan)) warnings.push('TAN format looks incorrect (expected 4 letters, 5 digits, 1 letter)');
    if (form.pan && !okPan(form.pan)) warnings.push('PAN format looks incorrect (expected 5 letters, 4 digits, 1 letter)');
    if (form.rpPan && !okPan(form.rpPan)) warnings.push('Responsible person PAN looks incorrect');

    if (warnings.length > 0) {
      const ok = await confirmAction({
        title: 'Save Deductor with Format Warnings?',
        message: `${warnings.join(' · ')} — Do you still want to save?`,
        confirmLabel: 'Save Anyway',
      });
      if (!ok) return;
    }

    // Clean deductor
    const cleaned: any = {};
    DKEYS.forEach((k) => {
      cleaned[k] = (form[k] || '').trim();
    });
    cleaned.tan = cleaned.tan.toUpperCase();
    cleaned.pan = cleaned.pan.toUpperCase();
    cleaned.rpPan = cleaned.rpPan.toUpperCase();
    cleaned.gstin = (cleaned.gstin || '').toUpperCase();
    cleaned.cin = (cleaned.cin || '').toUpperCase();
    cleaned.msmeTag = (cleaned.msmeTag || '').toUpperCase();

    onSave(cleaned);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-3xl w-full border-t-4 border-t-[#0f2145] border border-slate-200 dark:border-slate-800 overflow-hidden my-6">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70">
          <div>
            <h3 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061]">
              {isNew ? 'Add New Deductor' : 'Edit Deductor Information'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Deductor code and TAN flow automatically into quarterly filings and client summaries.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Group 1: Deductor Details */}
          <div>
            <div className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-1.5 border-b border-slate-200 dark:border-slate-800 mb-3">
              Deductor Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Code No *</span>
                <input
                  type="text"
                  required
                  value={form.code}
                  onChange={(e) => handleChange('code', e.target.value)}
                  placeholder="e.g. D001"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-bold"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Short Name</span>
                <input
                  type="text"
                  value={form.short}
                  onChange={(e) => handleChange('short', e.target.value)}
                  placeholder="e.g. Apex Corp"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>

              <label className="sm:col-span-1 flex flex-col gap-1">
                <span className="font-semibold text-slate-700 flex items-center justify-between">
                  <span>TAN</span>
                  {form.tan && (
                    <span className="text-[10px]">
                      {okTan(form.tan) ? (
                        <span className="text-emerald-600 font-bold flex items-center gap-0.5">
                          <Check className="w-3 h-3" /> Valid format
                        </span>
                      ) : (
                        <span className="text-rose-600 font-bold">4 alpha, 5 num, 1 alpha</span>
                      )}
                    </span>
                  )}
                </span>
                <input
                  type="text"
                  maxLength={10}
                  value={form.tan}
                  onChange={(e) => handleChange('tan', e.target.value)}
                  placeholder="e.g. MUMB12345A"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono uppercase tracking-wider"
                />
              </label>

              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Deductor / Client Name *</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  placeholder="Full legal entity name"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-medium"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700 flex items-center justify-between">
                  <span>PAN</span>
                  {form.pan && (
                    <span className="text-[10px]">
                      {okPan(form.pan) ? (
                        <span className="text-emerald-600 font-bold flex items-center gap-0.5">
                          <Check className="w-3 h-3" /> Valid
                        </span>
                      ) : (
                        <span className="text-rose-600 font-bold">5 alpha, 4 num, 1 alpha</span>
                      )}
                    </span>
                  )}
                </span>
                <input
                  type="text"
                  maxLength={10}
                  value={form.pan}
                  onChange={(e) => handleChange('pan', e.target.value)}
                  placeholder="e.g. AAACP1234K"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono uppercase tracking-wider"
                />
              </label>

              <label className="sm:col-span-1 flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Deductor Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  placeholder="accounts@client.com"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>

              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Address</span>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => handleChange('address', e.target.value)}
                  placeholder="Office address for official correspondence"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none resize-y"
                />
              </label>

              {/* Additional Required Statutory Profile Fields */}
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Entity Constitution</span>
                <select
                  value={form.entityType || ''}
                  onChange={(e) => handleChange('entityType', e.target.value)}
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                >
                  <option value="">— Select Entity Type —</option>
                  {ENTITY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700 flex items-center justify-between">
                  <span>GSTIN (Optional)</span>
                  {form.gstin && (
                    <span className="text-[10px]">
                      {okGstin(form.gstin) ? (
                        <span className="text-emerald-600 font-bold flex items-center gap-0.5">
                          <Check className="w-3 h-3" /> Valid 15-char
                        </span>
                      ) : (
                        <span className="text-amber-700 font-bold">Check 15-char GSTIN</span>
                      )}
                    </span>
                  )}
                </span>
                <input
                  type="text"
                  maxLength={15}
                  value={form.gstin || ''}
                  onChange={(e) => handleChange('gstin', e.target.value)}
                  placeholder="e.g. 29AAACB1234F1Z5"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono uppercase tracking-wider"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">CIN / LLPIN / Udyam</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={form.cin || ''}
                    onChange={(e) => handleChange('cin', e.target.value)}
                    placeholder="CIN / LLPIN"
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono uppercase text-[11px]"
                  />
                  <input
                    type="text"
                    value={form.msmeTag || ''}
                    onChange={(e) => handleChange('msmeTag', e.target.value)}
                    placeholder="UDYAM / 43B(h)"
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono uppercase text-[11px]"
                  />
                </div>
              </label>
            </div>
          </div>

          {/* Group 2: Accountant */}
          <div>
            <div className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-1.5 border-b border-slate-200 dark:border-slate-800 mb-3">
              Accountant Contact
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Accountant Name</span>
                <input
                  type="text"
                  value={form.accName}
                  onChange={(e) => handleChange('accName', e.target.value)}
                  placeholder="Name of accountant handling TDS"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Phone Number</span>
                <input
                  type="tel"
                  value={form.accPhone}
                  onChange={(e) => handleChange('accPhone', e.target.value)}
                  placeholder="+91 ..."
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* Group 3: Responsible Person */}
          <div>
            <div className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-1.5 border-b border-slate-200 dark:border-slate-800 mb-3">
              Responsible Person (Form 24Q / 26Q / 27Q Signatory)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Name</span>
                <input
                  type="text"
                  value={form.rpName}
                  onChange={(e) => handleChange('rpName', e.target.value)}
                  placeholder="Person responsible for deduction"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Designation</span>
                <input
                  type="text"
                  list="rpDesigList"
                  value={form.rpDesig}
                  onChange={(e) => handleChange('rpDesig', e.target.value)}
                  placeholder="Managing Director / Partner"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
                <datalist id="rpDesigList">
                  {DESIGNATION_OPTIONS.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Phone</span>
                <input
                  type="tel"
                  value={form.rpPhone}
                  onChange={(e) => handleChange('rpPhone', e.target.value)}
                  placeholder="+91 ..."
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">PAN</span>
                <input
                  type="text"
                  maxLength={10}
                  value={form.rpPan}
                  onChange={(e) => handleChange('rpPan', e.target.value)}
                  placeholder="PAN of Responsible Person"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono uppercase"
                />
              </label>

              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Email ID</span>
                <input
                  type="email"
                  value={form.rpEmail}
                  onChange={(e) => handleChange('rpEmail', e.target.value)}
                  placeholder="signatory@company.com"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>

              <label className="sm:col-span-3 flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Address</span>
                <textarea
                  rows={2}
                  value={form.rpAddress}
                  onChange={(e) => handleChange('rpAddress', e.target.value)}
                  placeholder="Residential or official address"
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none resize-y"
                />
              </label>
            </div>
          </div>

          {/* Group 4: Logins */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-1">
            {/* Income Tax e-Filing Login */}
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 space-y-3">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061] text-xs pb-1 border-b border-slate-200 dark:border-slate-700">
                Income Tax e-Filing Portal Login
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">User ID</span>
                <input
                  type="text"
                  value={form.eUser}
                  onChange={(e) => handleChange('eUser', e.target.value)}
                  placeholder="Usually TAN or PAN"
                  className="bg-white border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Password</span>
                <div className="relative flex items-center">
                  <input
                    type={showEPw ? 'text' : 'password'}
                    value={form.ePwd}
                    onChange={(e) => handleChange('ePwd', e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded p-2 pr-8 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEPw(!showEPw)}
                    className="absolute right-2 text-slate-400 hover:text-slate-700 p-0.5"
                    title={showEPw ? 'Hide' : 'Show'}
                  >
                    {showEPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </label>
            </div>

            {/* TRACES Login */}
            <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/50 space-y-3">
              <div className="font-bold text-amber-900 text-xs pb-1 border-b border-amber-200">
                TRACES Portal Login
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">User ID</span>
                <input
                  type="text"
                  value={form.tUser}
                  onChange={(e) => handleChange('tUser', e.target.value)}
                  placeholder="TRACES User ID"
                  className="bg-white border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Password</span>
                <div className="relative flex items-center">
                  <input
                    type={showTPw ? 'text' : 'password'}
                    value={form.tPwd}
                    onChange={(e) => handleChange('tPwd', e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded p-2 pr-8 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTPw(!showTPw)}
                    className="absolute right-2 text-slate-400 hover:text-slate-700 p-0.5"
                    title={showTPw ? 'Hide' : 'Show'}
                  >
                    {showTPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 transition cursor-pointer font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-md bg-[#0f2145] text-white hover:bg-[#162d59] transition font-bold shadow-sm cursor-pointer"
            >
              Save Deductor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
