import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  FolderOpen,
  Globe,
  Hash,
  Info,
  Layers,
  Mail,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AppUser,
  ClientAuthorizedPerson,
  ClientBankAccount,
  ClientConstitutionCategory,
  ClientGstinRegistration,
  ClientGroupRecord,
  ClientLifecycleStatus,
  ClientMaster,
  ClientPriorityLevel,
} from '../../types';
import {
  CLIENT_CONSTITUTION_CATALOG,
  INDIAN_STATES_AND_CODES,
  detectClientSaveDuplicates,
  formatGstin,
  formatIfsc,
  formatPan,
  formatTan,
  inferConstitutionCategory,
  maskAadhaarInput,
  maskBankAccountNumber,
  maskPassportInput,
  nextClientIdAndCode,
  okCin,
  okIfsc,
  okLlpin,
  okMobile,
  okPin,
} from '../../utils/clientMasterEngine';
import { computeFileSha256, formatFileSize } from '../../utils/documentRepositoryEngine';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { okGstin, okPan, okTan, uid } from '../../utils/tds';

export interface KycRegistrationAttachment {
  fileName: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  previewDataUrl?: string;
  serverFileId?: string;
}

interface ClientRegistrationModalProps {
  initialClient?: ClientMaster | null;
  existingClients: ClientMaster[];
  deductorCodes?: Array<{ code: string }>;
  clientGroups: ClientGroupRecord[];
  appUsers: AppUser[];
  currentUser?: AppUser | null;
  fy: string;
  onClose: () => void;
  onSave: (payload: {
    client: ClientMaster;
    mode: 'save' | 'continue' | 'draft';
    kycAttachments: KycRegistrationAttachment[];
  }) => void;
}

type RegTabId = 'identity' | 'addresses' | 'statutory' | 'authorized' | 'banking' | 'relationships';

const FIELD_LABEL_CLS = 'flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1';
const INPUT_CLS =
  'w-full px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#881337]/30 focus:border-[#881337]';

export const ClientRegistrationModal: React.FC<ClientRegistrationModalProps> = ({
  initialClient,
  existingClients,
  deductorCodes = [],
  clientGroups,
  appUsers,
  currentUser,
  fy,
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(initialClient?.code);

  const buildInitialDraft = (): ClientMaster => {
    if (initialClient) {
      const cat =
        initialClient.constitutionCategory ||
        inferConstitutionCategory(initialClient.constitution, initialClient.category, initialClient.isHni);
      return {
        ...initialClient,
        constitutionCategory: cat,
        constitutionSubtype:
          initialClient.constitutionSubtype ||
          initialClient.constitution ||
          CLIENT_CONSTITUTION_CATALOG.find((c) => c.category === cat)?.subtypes[0] ||
          'Resident Individual',
        addresses: {
          registeredAddress: initialClient.addresses?.registeredAddress || initialClient.address || '',
          residentialAddress: initialClient.addresses?.residentialAddress || '',
          officeAddress: initialClient.addresses?.officeAddress || '',
          communicationAddress: initialClient.addresses?.communicationAddress || initialClient.address || '',
          city: initialClient.addresses?.city || '',
          district: initialClient.addresses?.district || '',
          country: initialClient.addresses?.country || 'India',
        },
        statutoryNumbers: { ...(initialClient.statutoryNumbers || {}) },
        gstRegistrationsList: [...(initialClient.gstRegistrationsList || [])],
        authorizedPersons: [...(initialClient.authorizedPersons || [])],
        clientBankAccounts: [...(initialClient.clientBankAccounts || [])],
        relationshipMeta: { ...(initialClient.relationshipMeta || {}) },
        suitesActive: {
          gst: Boolean(initialClient.suitesActive?.gst || initialClient.gstin),
          incometax: initialClient.suitesActive?.incometax ?? true,
          tds: initialClient.suitesActive?.tds ?? true,
          payroll: initialClient.suitesActive?.payroll ?? false,
          accounting: initialClient.suitesActive?.accounting ?? true,
          audit: initialClient.suitesActive?.audit ?? false,
          banking: initialClient.suitesActive?.banking ?? true,
          company_tax: initialClient.suitesActive?.company_tax ?? (cat === 'COMPANY' || cat === 'LLP'),
          global_tax: initialClient.suitesActive?.global_tax ?? false,
        },
      };
    }

    const nextIds = nextClientIdAndCode(existingClients, deductorCodes);
    const now = new Date().toISOString();
    return {
      clientId: nextIds.clientId,
      code: nextIds.code,
      name: '',
      tradeName: '',
      shortName: '',
      pan: '',
      tan: '',
      gstin: '',
      cin: '',
      msmeTag: '',
      constitution: 'Resident Individual',
      constitutionCategory: 'INDIVIDUAL',
      constitutionSubtype: 'Resident Individual',
      isHni: false,
      hniCategory: '',
      residentialStatus: 'Resident',
      dobOrIncorporation: '',
      address: '',
      state: 'Maharashtra',
      pinCode: '',
      jurisdiction: '',
      addresses: {
        registeredAddress: '',
        residentialAddress: '',
        officeAddress: '',
        communicationAddress: '',
        city: '',
        district: '',
        country: 'India',
      },
      statutoryNumbers: {
        aadhaarMasked: '',
        passportMasked: '',
        llpin: '',
        udyamRegNo: '',
        iecCode: '',
        mcaRegistrationNo: '',
        ptRegNo: '',
        epfoCode: '',
        esicCode: '',
        shopsEstNo: '',
        trust12abRegNo: '',
        trust80gRegNo: '',
        fcraRegNo: '',
        partnershipDeedDate: '',
        partnershipRegNo: '',
        rocJurisdiction: '',
      },
      gstRegistrationsList: [],
      authorizedPersons: [],
      clientBankAccounts: [],
      relationshipMeta: {
        clientGroupId: '',
        clientGroupName: '',
        parentClientCode: '',
        subsidiaryClientCodes: [],
        relatedPartyNames: [],
        associatedBusinesses: [],
        relationshipManager: currentUser?.name || 'CA Principal Partner',
        assignedManager: '',
        assignedTeamLeader: '',
        assignedArticles: '',
        engagementStartDate: new Date().toISOString().slice(0, 10),
        feeStructure: 'Annual Retainer',
        annualRetainerInr: 0,
        billingStatus: 'Current',
        internalRemarks: '',
      },
      contactPerson: '',
      mobile: '',
      alternateMobile: '',
      email: '',
      alternateEmail: '',
      website: '',
      dateOfIncorporation: '',
      category: 'Individual / HUF',
      lifecycleStatus: 'Active',
      priorityLevel: 'Normal',
      kycStatus: 'Pending KYC',
      active: true,
      archived: false,
      isDraft: false,
      suitesActive: {
        gst: false,
        incometax: true,
        tds: true,
        payroll: false,
        accounting: true,
        audit: false,
        banking: true,
        company_tax: false,
        global_tax: false,
      },
      gstStateCode: '27',
      itWardCircle: '',
      authorizedSignatory: '',
      signatoryPan: '',
      updatedAt: now,
      createdAt: now,
    };
  };

  const [form, setForm] = useState<ClientMaster>(buildInitialDraft);
  const [activeTab, setActiveTab] = useState<RegTabId>('identity');
  const [formError, setFormError] = useState<string>('');
  const [kycAttachments, setKycAttachments] = useState<KycRegistrationAttachment[]>([]);

  // Inline sub-builders state
  const [newGst, setNewGst] = useState({
    gstin: '',
    branchName: 'Branch Office',
    registrationType: 'Regular' as ClientGstinRegistration['registrationType'],
    address: '',
  });
  const [newAuthPerson, setNewAuthPerson] = useState({
    name: '',
    designation: '',
    roleType: 'Authorised Signatory' as ClientAuthorizedPerson['roleType'],
    pan: '',
    dinOrDpin: '',
    mobile: '',
    email: '',
    sharePct: '',
    dscHolder: false,
    dscExpiry: '',
  });
  const [newBank, setNewBank] = useState({
    bankName: '',
    branchName: '',
    accountHolderName: '',
    accountType: 'Current' as ClientBankAccount['accountType'],
    rawAccountNumber: '',
    ifscCode: '',
    micrCode: '',
    isPrimaryForRefund: true,
  });
  const [aadhaarRaw, setAadhaarRaw] = useState(initialClient?.statutoryNumbers?.aadhaarMasked || '');
  const [passportRaw, setPassportRaw] = useState(initialClient?.statutoryNumbers?.passportMasked || '');

  const catalogEntry = useMemo(
    () =>
      CLIENT_CONSTITUTION_CATALOG.find((c) => c.category === (form.constitutionCategory || 'INDIVIDUAL')) ||
      CLIENT_CONSTITUTION_CATALOG[0],
    [form.constitutionCategory]
  );

  const duplicateConflicts = useMemo(
    () => detectClientSaveDuplicates(form, existingClients, isEditing ? initialClient?.code : undefined),
    [form, existingClients, isEditing, initialClient?.code]
  );

  const staffOptions = useMemo(() => appUsers.filter((u) => u.active !== false), [appUsers]);

  const handleConstitutionCategoryChange = (cat: ClientConstitutionCategory) => {
    const entry = CLIENT_CONSTITUTION_CATALOG.find((c) => c.category === cat) || CLIENT_CONSTITUTION_CATALOG[0];
    const defaultSub = entry.subtypes[0];
    setForm((prev) => ({
      ...prev,
      constitutionCategory: cat,
      constitutionSubtype: defaultSub,
      constitution: defaultSub,
      category: entry.legacyCategory,
      isHni: cat === 'HNI' ? true : prev.isHni,
      priorityLevel: cat === 'HNI' ? 'HNI' : prev.priorityLevel,
      hniCategory: cat === 'HNI' ? (defaultSub as ClientMaster['hniCategory']) : prev.hniCategory,
      suitesActive: {
        ...prev.suitesActive,
        company_tax: cat === 'COMPANY' || cat === 'LLP' || prev.suitesActive.company_tax,
      },
    }));
  };

  const handleAddGstinRow = () => {
    const g = formatGstin(newGst.gstin);
    if (!g || !okGstin(g)) {
      setFormError('Enter a valid 15-character GSTIN (e.g. 27AABCU9603R1ZM) before adding.');
      return;
    }
    const stCode = g.slice(0, 2);
    const stName = INDIAN_STATES_AND_CODES.find((s) => s.code === stCode)?.name || form.state || '';
    const item: ClientGstinRegistration = {
      id: `gst-${uid()}`,
      gstin: g,
      stateCode: stCode,
      stateName: stName,
      branchName: newGst.branchName.trim() || 'Additional Place of Business',
      registrationType: newGst.registrationType,
      address: newGst.address.trim() || form.addresses?.registeredAddress || form.address,
      isPrimary: (form.gstRegistrationsList || []).length === 0,
      active: true,
    };
    setForm((prev) => ({
      ...prev,
      gstin: prev.gstin || g,
      gstStateCode: prev.gstStateCode || stCode,
      suitesActive: { ...prev.suitesActive, gst: true },
      gstRegistrationsList: [...(prev.gstRegistrationsList || []), item],
    }));
    setNewGst({ gstin: '', branchName: 'Branch Office', registrationType: 'Regular', address: '' });
    setFormError('');
  };

  const handleAddAuthorizedPerson = () => {
    if (!newAuthPerson.name.trim()) {
      setFormError('Authorized person / Karta / Partner / Director name is required.');
      return;
    }
    if (newAuthPerson.pan && !okPan(formatPan(newAuthPerson.pan))) {
      setFormError('Authorized person PAN must be a valid 10-character PAN.');
      return;
    }
    const entry: ClientAuthorizedPerson = {
      id: `ap-${uid()}`,
      name: newAuthPerson.name.trim(),
      designation: newAuthPerson.designation.trim() || newAuthPerson.roleType,
      roleType: newAuthPerson.roleType,
      pan: formatPan(newAuthPerson.pan),
      dinOrDpin: newAuthPerson.dinOrDpin.trim().toUpperCase(),
      mobile: newAuthPerson.mobile.trim(),
      email: newAuthPerson.email.trim(),
      dscHolder: newAuthPerson.dscHolder,
      dscExpiry: newAuthPerson.dscExpiry || undefined,
      sharePct: newAuthPerson.sharePct ? Number(newAuthPerson.sharePct) : undefined,
      isPrimary: (form.authorizedPersons || []).length === 0,
    };
    setForm((prev) => ({
      ...prev,
      authorizedSignatory: prev.authorizedSignatory || entry.name,
      signatoryPan: prev.signatoryPan || entry.pan,
      authorizedPersons: [...(prev.authorizedPersons || []), entry],
    }));
    setNewAuthPerson({
      name: '',
      designation: '',
      roleType: catalogEntry.authorizedRoles[0] || 'Authorised Signatory',
      pan: '',
      dinOrDpin: '',
      mobile: '',
      email: '',
      sharePct: '',
      dscHolder: false,
      dscExpiry: '',
    });
    setFormError('');
  };

  const handleAddBankAccount = () => {
    if (!newBank.bankName.trim()) {
      setFormError('Bank Name is required before adding bank details.');
      return;
    }
    const { masked, last4 } = maskBankAccountNumber(newBank.rawAccountNumber);
    if (!last4) {
      setFormError('Enter a valid bank account number (stored automatically masked as ********1234).');
      return;
    }
    const ifsc = formatIfsc(newBank.ifscCode);
    if (ifsc && !okIfsc(ifsc)) {
      setFormError('IFSC Code must follow 11-character RBI format (e.g., HDFC0000240).');
      return;
    }
    const item: ClientBankAccount = {
      id: `bnk-${uid()}`,
      bankName: newBank.bankName.trim(),
      branchName: newBank.branchName.trim(),
      accountHolderName: newBank.accountHolderName.trim() || form.name,
      accountType: newBank.accountType,
      accountNumberMasked: masked,
      accountLast4: last4,
      ifscCode: ifsc,
      micrCode: newBank.micrCode.trim(),
      isPrimaryForRefund: newBank.isPrimaryForRefund,
      active: true,
    };
    setForm((prev) => ({
      ...prev,
      clientBankAccounts: [...(prev.clientBankAccounts || []), item],
    }));
    setNewBank({
      bankName: '',
      branchName: '',
      accountHolderName: '',
      accountType: 'Current',
      rawAccountNumber: '',
      ifscCode: '',
      micrCode: '',
      isPrimaryForRefund: false,
    });
    setFormError('');
  };

  const handleKycFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const loaded: KycRegistrationAttachment[] = [];
    for (const file of files) {
      const buf = new Uint8Array(await file.arrayBuffer());
      const sha256Hash = await computeFileSha256(buf);
      let previewDataUrl: string | undefined;
      if (file.size <= 1_500_000) {
        previewDataUrl = await new Promise<string | undefined>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(file);
        });
      }
      let serverFileId: string | undefined;
      try {
        const vaultRes = await uploadFileToServerVault({
          fileName: file.name,
          mimeType: file.type || 'application/pdf',
          bytes: buf,
          suite: 'Client Master',
          clientCode: form.code || 'GENERAL',
          fy: fy || 'Permanent',
        });
        if (vaultRes.ok) serverFileId = vaultRes.meta?.fileId;
      } catch {
        // non-blocking offline fallback
      }
      loaded.push({
        fileName: file.name,
        title: file.name.replace(/\.[^.]+$/, ''),
        mimeType: file.type || 'application/pdf',
        sizeBytes: file.size,
        sha256Hash,
        previewDataUrl,
        serverFileId,
      });
    }
    setKycAttachments((prev) => [...prev, ...loaded]);
    e.target.value = '';
  };

  const validateAndSubmit = (mode: 'save' | 'continue' | 'draft') => {
    setFormError('');
    if (!form.name.trim()) {
      setActiveTab('identity');
      setFormError('Client / Entity Full Legal Name is mandatory.');
      return;
    }
    if (mode !== 'draft') {
      if (!form.pan.trim() || !okPan(form.pan)) {
        setActiveTab('identity');
        setFormError('Valid 10-character PAN (e.g. AABCU9603R) is mandatory for final save.');
        return;
      }
      if (form.tan && !okTan(form.tan)) {
        setActiveTab('statutory');
        setFormError('TAN must match 10-character NSDL format (e.g. DELS12345B).');
        return;
      }
      if (form.gstin && !okGstin(form.gstin)) {
        setActiveTab('statutory');
        setFormError('Primary GSTIN must be a valid 15-character format.');
        return;
      }
      if (form.cin && !okCin(form.cin)) {
        setActiveTab('statutory');
        setFormError('CIN format appears invalid (expected 21-character MCA CIN).');
        return;
      }
      if (form.statutoryNumbers?.llpin && !okLlpin(form.statutoryNumbers.llpin)) {
        setActiveTab('statutory');
        setFormError('LLPIN must follow AAA-1234 format.');
        return;
      }
      if (form.pinCode && !okPin(form.pinCode)) {
        setActiveTab('addresses');
        setFormError('PIN Code must be 6 digits.');
        return;
      }
      if (form.mobile && !okMobile(form.mobile)) {
        setActiveTab('identity');
        setFormError('Primary Mobile must be a valid 10-digit Indian mobile number.');
        return;
      }
      if (duplicateConflicts.some((c) => c.field === 'PAN' || c.field === 'Client Code')) {
        setActiveTab('identity');
        setFormError(
          `Duplicate detected: ${duplicateConflicts
            .map((c) => `${c.field} (${c.value}) belongs to ${c.existingClientCode} - ${c.existingClientName}`)
            .join('; ')}`
        );
        return;
      }
    }

    const regAddr = form.addresses?.registeredAddress?.trim() || form.address.trim();
    const kycOk = okPan(form.pan) && Boolean(regAddr) && Boolean(form.mobile || form.email);

    const finalized: ClientMaster = {
      ...form,
      name: form.name.trim(),
      tradeName: form.tradeName.trim() || form.name.trim(),
      pan: formatPan(form.pan),
      tan: formatTan(form.tan),
      gstin: formatGstin(form.gstin),
      address: regAddr,
      addresses: {
        ...form.addresses,
        registeredAddress: regAddr,
      },
      statutoryNumbers: {
        ...form.statutoryNumbers,
        aadhaarMasked: aadhaarRaw ? maskAadhaarInput(aadhaarRaw) : '',
        passportMasked: passportRaw ? maskPassportInput(passportRaw) : '',
      },
      constitution: form.constitutionSubtype || catalogEntry.subtypes[0] || form.constitution,
      category: catalogEntry.legacyCategory,
      isHni: Boolean(form.isHni || form.constitutionCategory === 'HNI' || form.priorityLevel === 'HNI'),
      isDraft: mode === 'draft',
      kycStatus: mode === 'draft' ? 'Incomplete' : kycOk ? 'Verified' : 'Pending KYC',
      lifecycleStatus: form.lifecycleStatus || 'Active',
      active: (form.lifecycleStatus || 'Active') === 'Active',
      updatedAt: new Date().toISOString(),
    };

    onSave({ client: finalized, mode, kycAttachments });
  };

  const tabs: Array<{ id: RegTabId; label: string; icon: React.ReactNode }> = [
    { id: 'identity', label: '1. Classification & Identity', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'addresses', label: '2. Addresses & Contact', icon: <MapPin className="w-3.5 h-3.5" /> },
    { id: 'statutory', label: '3. Multi-GSTIN & Statutory', icon: <CreditCard className="w-3.5 h-3.5" /> },
    { id: 'authorized', label: '4. Signatories / Karta / Board', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'banking', label: '5. Bank Accounts (Masked)', icon: <Banknote className="w-3.5 h-3.5" /> },
    { id: 'relationships', label: '6. Staff, Suites & KYC Pack', icon: <Layers className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl flex flex-col">
        {/* Header */}
        <div className="bg-[#0f2145] text-white px-5 py-3.5 flex items-center justify-between border-b border-[#d4af37]/40 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#881337] border border-[#d4af37]/60 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-[#fff1f2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold tracking-tight">
                  {isEditing ? `Edit Centralized Client Master · ${form.clientId}` : 'New Client Registration · Single Source of Truth'}
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-[#d4af37]">
                  {form.clientId} · {form.code}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                1:1 Sync across GST, Income Tax (ITR), TDS, Payroll, Accounting, Audit & Document Repository (FY {fy})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title="Close registration form"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 py-2 flex flex-wrap gap-1.5 shrink-0">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#881337] text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-[#881337]/40'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Duplicate Conflict Warning Banner */}
        {duplicateConflicts.length > 0 && (
          <div className="mx-5 mt-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Duplicate Tax Identifier Guard Triggered</div>
              <div className="text-[11px] mt-0.5">
                {duplicateConflicts.map((c, idx) => (
                  <span key={`${c.field}-${idx}`} className="block font-mono">
                    {c.field}: {c.value} already exists on {c.existingClientCode} ({c.existingClientName})
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Validation Error */}
        {formError && (
          <div className="mx-5 mt-3 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Body */}
        <div className="p-5 space-y-5 flex-1">
          {activeTab === 'identity' && (
            <div className="space-y-4">
              {/* Constitution Classification Picker */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0f2145] dark:text-white">
                    <Layers className="w-4 h-4 text-[#881337]" />
                    <span>Legal Constitution & Category (Creates Folder Category Automatically) *</span>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.isHni || form.constitutionCategory === 'HNI')}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          isHni: e.target.checked,
                          priorityLevel: e.target.checked ? 'HNI' : p.priorityLevel === 'HNI' ? 'Normal' : p.priorityLevel,
                        }))
                      }
                      className="rounded border-slate-300 text-[#881337]"
                    />
                    <Sparkles className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Flag as HNI / Wealth Client</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CLIENT_CONSTITUTION_CATALOG.map((item) => {
                    const selected = form.constitutionCategory === item.category;
                    return (
                      <button
                        key={item.category}
                        type="button"
                        onClick={() => handleConstitutionCategoryChange(item.category)}
                        className={`text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                          selected
                            ? 'bg-[#881337] text-white border-[#881337] font-semibold'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#881337]/50'
                        }`}
                      >
                        <div className="truncate">{item.label}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                  <div>
                    <label className={FIELD_LABEL_CLS} title="Exact sub-classification under selected constitution">
                      <FileText className="w-3.5 h-3.5 text-[#881337]" />
                      <span>Constitution Subtype *</span>
                    </label>
                    <select
                      value={form.constitutionSubtype || catalogEntry.subtypes[0]}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          constitutionSubtype: e.target.value,
                          constitution: e.target.value,
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      {catalogEntry.subtypes.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={FIELD_LABEL_CLS} title="Income Tax Act residential classification">
                      <Globe className="w-3.5 h-3.5 text-[#0f2145] dark:text-sky-300" />
                      <span>Residential Status</span>
                    </label>
                    <select
                      value={form.residentialStatus || 'Resident'}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          residentialStatus: e.target.value as ClientMaster['residentialStatus'],
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="Resident">Resident</option>
                      <option value="NRI">Non-Resident Individual (NRI)</option>
                      <option value="RNOR">Resident Not Ordinarily Resident (RNOR)</option>
                      <option value="Foreign Individual">Foreign Individual</option>
                      <option value="Domestic">Domestic Entity</option>
                      <option value="Foreign">Foreign Entity</option>
                    </select>
                  </div>

                  <div>
                    <label className={FIELD_LABEL_CLS} title="Client engagement lifecycle status">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Client Lifecycle Status *</span>
                    </label>
                    <select
                      value={form.lifecycleStatus || 'Active'}
                      onChange={(e) => {
                        const status = e.target.value as ClientLifecycleStatus;
                        setForm((p) => ({
                          ...p,
                          lifecycleStatus: status,
                          active: status === 'Active',
                        }));
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                      <option value="Suspended">Suspended</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Core Identity Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLS} title="Auto-assigned canonical Client ID linked 1:1 across all suites">
                    <Hash className="w-3.5 h-3.5 text-[#881337]" />
                    <span>Client ID / Master Code *</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.clientId}
                      readOnly
                      className={`${INPUT_CLS} font-mono tabular-nums bg-slate-100 dark:bg-slate-800`}
                    />
                    <input
                      type="text"
                      value={form.code}
                      onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') }))}
                      readOnly={isEditing}
                      className={`${INPUT_CLS} font-mono tabular-nums ${isEditing ? 'bg-slate-100 dark:bg-slate-800' : ''}`}
                      placeholder="D001"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className={FIELD_LABEL_CLS} title="Full legal name as per PAN database">
                    <Building2 className="w-3.5 h-3.5 text-[#881337]" />
                    <span>Full Legal Name / Entity Name (As per PAN) *</span>
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., Horizon Precision Systems Private Limited"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="10-character Permanent Account Number">
                    <CreditCard className="w-3.5 h-3.5 text-[#881337]" />
                    <span>PAN * (10 Chars)</span>
                  </label>
                  <input
                    type="text"
                    value={form.pan}
                    onChange={(e) => setForm((p) => ({ ...p, pan: formatPan(e.target.value) }))}
                    placeholder="AABCH1234F"
                    className={`${INPUT_CLS} font-mono uppercase tabular-nums`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Trade Name / DBA Name">
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>Trade Name / Business Name</span>
                  </label>
                  <input
                    type="text"
                    value={form.tradeName}
                    onChange={(e) => setForm((p) => ({ ...p, tradeName: e.target.value }))}
                    placeholder="Brand / Trade Name"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Short alias for quick search & register columns">
                    <Info className="w-3.5 h-3.5 text-slate-500" />
                    <span>Short Name / Alias</span>
                  </label>
                  <input
                    type="text"
                    value={form.shortName || ''}
                    onChange={(e) => setForm((p) => ({ ...p, shortName: e.target.value }))}
                    placeholder="e.g., Horizon Sys"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Date of Birth or Date of Incorporation">
                    <FileCheck2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>DOB / Incorporation Date</span>
                  </label>
                  <input
                    type="date"
                    value={form.dateOfIncorporation || form.dobOrIncorporation || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        dateOfIncorporation: e.target.value,
                        dobOrIncorporation: e.target.value,
                      }))
                    }
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Primary contact person name">
                    <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                    <span>Primary Contact Person</span>
                  </label>
                  <input
                    type="text"
                    value={form.contactPerson}
                    onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                    placeholder="Contact Person Name"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Primary 10-digit mobile number">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Primary Mobile</span>
                  </label>
                  <input
                    type="tel"
                    value={form.mobile}
                    onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))}
                    placeholder="9876543210"
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Primary email for statutory alerts & filings">
                    <Mail className="w-3.5 h-3.5 text-[#0f2145] dark:text-sky-300" />
                    <span>Primary Email</span>
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="accounts@clientdomain.in"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Alternate contact number">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>Alternate Mobile</span>
                  </label>
                  <input
                    type="tel"
                    value={form.alternateMobile || ''}
                    onChange={(e) => setForm((p) => ({ ...p, alternateMobile: e.target.value }))}
                    placeholder="Optional"
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Client corporate website">
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    <span>Website</span>
                  </label>
                  <input
                    type="url"
                    value={form.website || ''}
                    onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                    placeholder="https://"
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'addresses' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={FIELD_LABEL_CLS} title="Registered / Principal Address">
                  <MapPin className="w-3.5 h-3.5 text-[#881337]" />
                  <span>Registered / Principal Address *</span>
                </label>
                <textarea
                  rows={3}
                  value={form.addresses?.registeredAddress || form.address}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      address: e.target.value,
                      addresses: { ...p.addresses, registeredAddress: e.target.value },
                    }))
                  }
                  placeholder="Building, Street, Area, Landmark"
                  className={INPUT_CLS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLS} title="Residential / Karta Address">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  <span>Residential Address (Individual / Proprietor / Karta)</span>
                </label>
                <textarea
                  rows={3}
                  value={form.addresses?.residentialAddress || ''}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      addresses: { ...p.addresses, residentialAddress: e.target.value },
                    }))
                  }
                  placeholder="Residential address if different"
                  className={INPUT_CLS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLS} title="Office / Corporate Headquarters Address">
                  <Building2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Corporate / Branch Office Address</span>
                </label>
                <textarea
                  rows={2}
                  value={form.addresses?.officeAddress || ''}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      addresses: { ...p.addresses, officeAddress: e.target.value },
                    }))
                  }
                  placeholder="Office address"
                  className={INPUT_CLS}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLS} title="Address for postal correspondence & notices">
                  <Mail className="w-3.5 h-3.5 text-slate-500" />
                  <span>Communication Address</span>
                </label>
                <textarea
                  rows={2}
                  value={form.addresses?.communicationAddress || ''}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      addresses: { ...p.addresses, communicationAddress: e.target.value },
                    }))
                  }
                  placeholder="Same as registered if left blank"
                  className={INPUT_CLS}
                />
              </div>

              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    <span>City</span>
                  </label>
                  <input
                    type="text"
                    value={form.addresses?.city || ''}
                    onChange={(e) => setForm((p) => ({ ...p, addresses: { ...p.addresses, city: e.target.value } }))}
                    placeholder="Mumbai"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    <span>State</span>
                  </label>
                  <select
                    value={form.state}
                    onChange={(e) => {
                      const st = INDIAN_STATES_AND_CODES.find((s) => s.name === e.target.value);
                      setForm((p) => ({
                        ...p,
                        state: e.target.value,
                        gstStateCode: st?.code || p.gstStateCode,
                      }));
                    }}
                    className={INPUT_CLS}
                  >
                    {INDIAN_STATES_AND_CODES.map((s) => (
                      <option key={s.code} value={s.name}>
                        {s.code} - {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <Hash className="w-3.5 h-3.5 text-slate-500" />
                    <span>PIN Code (6 Digits)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={form.pinCode}
                    onChange={(e) => setForm((p) => ({ ...p, pinCode: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                    placeholder="400001"
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <Globe className="w-3.5 h-3.5 text-slate-500" />
                    <span>Country</span>
                  </label>
                  <input
                    type="text"
                    value={form.addresses?.country || 'India'}
                    onChange={(e) => setForm((p) => ({ ...p, addresses: { ...p.addresses, country: e.target.value } }))}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'statutory' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLS} title="10-digit Tax Deduction & Collection Account Number">
                    <CreditCard className="w-3.5 h-3.5 text-[#881337]" />
                    <span>TAN (Syncs 1:1 to TDS Deductor)</span>
                  </label>
                  <input
                    type="text"
                    value={form.tan}
                    onChange={(e) => setForm((p) => ({ ...p, tan: formatTan(e.target.value) }))}
                    placeholder="MUMH12345B"
                    className={`${INPUT_CLS} font-mono uppercase tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLS} title="Primary 15-character GSTIN">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#0f2145] dark:text-sky-300" />
                    <span>Primary GSTIN</span>
                  </label>
                  <input
                    type="text"
                    value={form.gstin}
                    onChange={(e) => {
                      const g = formatGstin(e.target.value);
                      setForm((p) => ({
                        ...p,
                        gstin: g,
                        gstStateCode: g.length >= 2 ? g.slice(0, 2) : p.gstStateCode,
                        suitesActive: { ...p.suitesActive, gst: Boolean(g) || p.suitesActive.gst },
                      }));
                    }}
                    placeholder="27AABCH1234F1Z5"
                    className={`${INPUT_CLS} font-mono uppercase tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLS} title="Aadhaar stored strictly masked as XXXX-XXXX-1234">
                    <Shield className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Aadhaar (Auto-Masked Last 4)</span>
                  </label>
                  <input
                    type="text"
                    value={aadhaarRaw}
                    onChange={(e) => setAadhaarRaw(e.target.value)}
                    onBlur={() => setAadhaarRaw((v) => (v ? maskAadhaarInput(v) : ''))}
                    placeholder="Last 4 or 12 digits (stored masked)"
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="21-character MCA Corporate Identification Number">
                    <Building2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>CIN (Companies)</span>
                  </label>
                  <input
                    type="text"
                    value={form.cin || ''}
                    onChange={(e) => setForm((p) => ({ ...p, cin: e.target.value.toUpperCase() }))}
                    placeholder="U72900MH2020PTC123456"
                    className={`${INPUT_CLS} font-mono uppercase tabular-nums`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="LLP Identification Number">
                    <Building2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>LLPIN (LLP)</span>
                  </label>
                  <input
                    type="text"
                    value={form.statutoryNumbers?.llpin || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        statutoryNumbers: { ...p.statutoryNumbers, llpin: e.target.value.toUpperCase() },
                      }))
                    }
                    placeholder="AAA-1234"
                    className={`${INPUT_CLS} font-mono uppercase tabular-nums`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS} title="Income Tax Ward / Assessing Officer Circle">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    <span>IT Ward / Circle / Jurisdiction</span>
                  </label>
                  <input
                    type="text"
                    value={form.itWardCircle || ''}
                    onChange={(e) => setForm((p) => ({ ...p, itWardCircle: e.target.value }))}
                    placeholder="Ward 1(1) / Circle 4(2)"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <Hash className="w-3.5 h-3.5 text-slate-500" />
                    <span>Udyam / MSME Registration</span>
                  </label>
                  <input
                    type="text"
                    value={form.statutoryNumbers?.udyamRegNo || form.msmeTag || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        msmeTag: e.target.value.toUpperCase(),
                        statutoryNumbers: { ...p.statutoryNumbers, udyamRegNo: e.target.value.toUpperCase() },
                      }))
                    }
                    placeholder="UDYAM-MH-18-0012345"
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <Globe className="w-3.5 h-3.5 text-slate-500" />
                    <span>IEC (Import Export Code)</span>
                  </label>
                  <input
                    type="text"
                    value={form.statutoryNumbers?.iecCode || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        statutoryNumbers: { ...p.statutoryNumbers, iecCode: e.target.value.toUpperCase() },
                      }))
                    }
                    placeholder="10-char IEC"
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <Shield className="w-3.5 h-3.5 text-slate-500" />
                    <span>Passport (Masked for NRI/HNI)</span>
                  </label>
                  <input
                    type="text"
                    value={passportRaw}
                    onChange={(e) => setPassportRaw(e.target.value)}
                    onBlur={() => setPassportRaw((v) => (v ? maskPassportInput(v) : ''))}
                    placeholder="Stored masked e.g. ZXXXX45"
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <FileCheck2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>EPFO / PF Establishment Code</span>
                  </label>
                  <input
                    type="text"
                    value={form.statutoryNumbers?.epfoCode || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        statutoryNumbers: { ...p.statutoryNumbers, epfoCode: e.target.value.toUpperCase() },
                      }))
                    }
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <FileCheck2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>ESIC Employer Code</span>
                  </label>
                  <input
                    type="text"
                    value={form.statutoryNumbers?.esicCode || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        statutoryNumbers: { ...p.statutoryNumbers, esicCode: e.target.value.toUpperCase() },
                      }))
                    }
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>
                    <FileCheck2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>PT / Shops & Establishment No.</span>
                  </label>
                  <input
                    type="text"
                    value={form.statutoryNumbers?.ptRegNo || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        statutoryNumbers: { ...p.statutoryNumbers, ptRegNo: e.target.value.toUpperCase() },
                      }))
                    }
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                </div>
              </div>

              {catalogEntry.supportsTrustRegs && (
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={FIELD_LABEL_CLS}>12AB Registration No.</label>
                    <input
                      type="text"
                      value={form.statutoryNumbers?.trust12abRegNo || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          statutoryNumbers: { ...p.statutoryNumbers, trust12abRegNo: e.target.value.toUpperCase() },
                        }))
                      }
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={FIELD_LABEL_CLS}>80G Approval No.</label>
                    <input
                      type="text"
                      value={form.statutoryNumbers?.trust80gRegNo || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          statutoryNumbers: { ...p.statutoryNumbers, trust80gRegNo: e.target.value.toUpperCase() },
                        }))
                      }
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={FIELD_LABEL_CLS}>FCRA Registration No.</label>
                    <input
                      type="text"
                      value={form.statutoryNumbers?.fcraRegNo || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          statutoryNumbers: { ...p.statutoryNumbers, fcraRegNo: e.target.value.toUpperCase() },
                        }))
                      }
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                </div>
              )}

              {/* Multi-GSTIN Builder */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-[#0f2145] dark:text-white">
                    Multi-State / Branch GSTIN Registrations (Synced to GST Suite)
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {(form.gstRegistrationsList || []).length} registered GSTIN(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={newGst.gstin}
                    onChange={(e) => setNewGst((g) => ({ ...g, gstin: formatGstin(e.target.value) }))}
                    placeholder="15-char GSTIN"
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                  <input
                    type="text"
                    value={newGst.branchName}
                    onChange={(e) => setNewGst((g) => ({ ...g, branchName: e.target.value }))}
                    placeholder="Branch / Unit"
                    className={INPUT_CLS}
                  />
                  <select
                    value={newGst.registrationType}
                    onChange={(e) =>
                      setNewGst((g) => ({
                        ...g,
                        registrationType: e.target.value as ClientGstinRegistration['registrationType'],
                      }))
                    }
                    className={INPUT_CLS}
                  >
                    <option value="Regular">Regular</option>
                    <option value="Composition">Composition</option>
                    <option value="ISD">ISD</option>
                    <option value="SEZ">SEZ</option>
                    <option value="Casual">Casual</option>
                    <option value="NRTP">NRTP</option>
                  </select>
                  <input
                    type="text"
                    value={newGst.address}
                    onChange={(e) => setNewGst((g) => ({ ...g, address: e.target.value }))}
                    placeholder="Branch Address"
                    className={INPUT_CLS}
                  />
                  <button
                    type="button"
                    onClick={handleAddGstinRow}
                    className="px-3 py-2 rounded bg-[#0f2145] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#1a346b]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add GSTIN</span>
                  </button>
                </div>

                {(form.gstRegistrationsList || []).length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                    {(form.gstRegistrationsList || []).map((g) => (
                      <div key={g.id} className="px-3 py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-mono font-bold text-[#0f2145] dark:text-sky-300">{g.gstin}</span>
                          <span className="text-slate-400 mx-2">·</span>
                          <span className="font-medium">{g.branchName}</span>
                          <span className="text-slate-400 mx-2">·</span>
                          <span className="text-slate-500">
                            {g.stateCode} {g.stateName} · {g.registrationType}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              gstRegistrationsList: (p.gstRegistrationsList || []).filter((x) => x.id !== g.id),
                            }))
                          }
                          className="text-rose-600 hover:text-rose-800 p-1"
                          title="Remove GSTIN"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'authorized' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-bold text-[#0f2145] dark:text-white">
                  Add Karta / Coparceners / Partners / Designated Partners / Directors / Trustees / Authorised Signatory / PoA
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={newAuthPerson.name}
                    onChange={(e) => setNewAuthPerson((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Full Name *"
                    className={INPUT_CLS}
                  />
                  <select
                    value={newAuthPerson.roleType}
                    onChange={(e) =>
                      setNewAuthPerson((p) => ({
                        ...p,
                        roleType: e.target.value as ClientAuthorizedPerson['roleType'],
                      }))
                    }
                    className={INPUT_CLS}
                  >
                    {Array.from(
                      new Set([
                        ...catalogEntry.authorizedRoles,
                        'Authorised Signatory',
                        'Karta',
                        'Coparcener',
                        'Proprietor',
                        'Managing Partner',
                        'Partner',
                        'Designated Partner',
                        'Director',
                        'Trustee',
                        'Power of Attorney',
                      ])
                    ).map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newAuthPerson.pan}
                    onChange={(e) => setNewAuthPerson((p) => ({ ...p, pan: formatPan(e.target.value) }))}
                    placeholder="PAN (10 chars)"
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                  <input
                    type="text"
                    value={newAuthPerson.dinOrDpin}
                    onChange={(e) => setNewAuthPerson((p) => ({ ...p, dinOrDpin: e.target.value }))}
                    placeholder="DIN / DPIN (if applicable)"
                    className={`${INPUT_CLS} font-mono uppercase`}
                  />
                  <input
                    type="text"
                    value={newAuthPerson.mobile}
                    onChange={(e) => setNewAuthPerson((p) => ({ ...p, mobile: e.target.value }))}
                    placeholder="Mobile"
                    className={`${INPUT_CLS} font-mono`}
                  />
                  <input
                    type="email"
                    value={newAuthPerson.email}
                    onChange={(e) => setNewAuthPerson((p) => ({ ...p, email: e.target.value }))}
                    placeholder="Email"
                    className={INPUT_CLS}
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={newAuthPerson.sharePct}
                    onChange={(e) => setNewAuthPerson((p) => ({ ...p, sharePct: e.target.value }))}
                    placeholder="Share % (Optional)"
                    className={`${INPUT_CLS} font-mono`}
                  />
                  <button
                    type="button"
                    onClick={handleAddAuthorizedPerson}
                    className="px-3 py-2 rounded bg-[#881337] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#6e0f2c]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Member</span>
                  </button>
                </div>
              </div>

              {(form.authorizedPersons || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                  No authorized persons, partners, directors, Karta or trustees added yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(form.authorizedPersons || []).map((ap) => (
                    <div key={ap.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white">{ap.name}</span>
                        <span className="text-slate-400 mx-2">·</span>
                        <span className="font-semibold text-[#881337] dark:text-rose-300">{ap.roleType}</span>
                        {ap.pan && <span className="ml-2 font-mono text-slate-600 dark:text-slate-400">PAN: {ap.pan}</span>}
                        {ap.dinOrDpin && <span className="ml-2 font-mono text-slate-500">DIN: {ap.dinOrDpin}</span>}
                        {ap.sharePct !== undefined && <span className="ml-2 font-mono text-slate-500">{ap.sharePct}% share</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            authorizedPersons: (p.authorizedPersons || []).filter((x) => x.id !== ap.id),
                          }))
                        }
                        className="text-rose-600 hover:text-rose-800 p-1"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'banking' && (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0f2145] dark:text-sky-300 shrink-0" />
                <span>
                  Security Policy: Full bank account numbers are automatically masked (<span className="font-mono">********1234</span>) prior to storage and cloud sync. Changes to Bank Details trigger Maker-Checker review for non-approver staff.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <input
                  type="text"
                  value={newBank.bankName}
                  onChange={(e) => setNewBank((b) => ({ ...b, bankName: e.target.value }))}
                  placeholder="Bank Name * (e.g. HDFC Bank)"
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  value={newBank.branchName}
                  onChange={(e) => setNewBank((b) => ({ ...b, branchName: e.target.value }))}
                  placeholder="Branch Name"
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  value={newBank.rawAccountNumber}
                  onChange={(e) => setNewBank((b) => ({ ...b, rawAccountNumber: e.target.value }))}
                  placeholder="Account No. (Auto-masked) *"
                  className={`${INPUT_CLS} font-mono`}
                />
                <input
                  type="text"
                  value={newBank.ifscCode}
                  onChange={(e) => setNewBank((b) => ({ ...b, ifscCode: formatIfsc(e.target.value) }))}
                  placeholder="IFSC Code (11 chars)"
                  className={`${INPUT_CLS} font-mono uppercase`}
                />
                <select
                  value={newBank.accountType}
                  onChange={(e) =>
                    setNewBank((b) => ({ ...b, accountType: e.target.value as ClientBankAccount['accountType'] }))
                  }
                  className={INPUT_CLS}
                >
                  <option value="Current">Current Account</option>
                  <option value="Savings">Savings Account</option>
                  <option value="Overdraft">Overdraft</option>
                  <option value="Cash Credit">Cash Credit</option>
                  <option value="Escrow">Escrow</option>
                  <option value="FCRA">FCRA Designated</option>
                </select>
                <input
                  type="text"
                  value={newBank.accountHolderName}
                  onChange={(e) => setNewBank((b) => ({ ...b, accountHolderName: e.target.value }))}
                  placeholder="Account Holder Name"
                  className={INPUT_CLS}
                />
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 px-2">
                  <input
                    type="checkbox"
                    checked={newBank.isPrimaryForRefund}
                    onChange={(e) => setNewBank((b) => ({ ...b, isPrimaryForRefund: e.target.checked }))}
                  />
                  <span>Primary ITR Refund A/c</span>
                </label>
                <button
                  type="button"
                  onClick={handleAddBankAccount}
                  className="px-3 py-2 rounded bg-[#0f2145] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#1a346b]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Bank A/c</span>
                </button>
              </div>

              {(form.clientBankAccounts || []).length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(form.clientBankAccounts || []).map((bk) => (
                    <div key={bk.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold">{bk.bankName}</span>
                        {bk.branchName && <span className="text-slate-500"> · {bk.branchName}</span>}
                        <span className="text-slate-400 mx-2">·</span>
                        <span className="font-mono font-semibold text-[#0f2145] dark:text-sky-300">
                          {bk.accountNumberMasked}
                        </span>
                        {bk.ifscCode && <span className="ml-2 font-mono text-slate-500">IFSC: {bk.ifscCode}</span>}
                        <span className="ml-2 text-slate-500">· {bk.accountType}</span>
                        {bk.isPrimaryForRefund && (
                          <span className="ml-2 text-emerald-700 dark:text-emerald-300 font-semibold">
                            · Primary Refund
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            clientBankAccounts: (p.clientBankAccounts || []).filter((x) => x.id !== bk.id),
                          }))
                        }
                        className="text-rose-600 hover:text-rose-800 p-1"
                        title="Remove bank account"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'relationships' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIELD_LABEL_CLS}>Client Group (Family / Corporate Group)</label>
                  <select
                    value={form.relationshipMeta?.clientGroupId || ''}
                    onChange={(e) => {
                      const grp = clientGroups.find((g) => g.id === e.target.value);
                      setForm((p) => ({
                        ...p,
                        relationshipMeta: {
                          ...p.relationshipMeta,
                          clientGroupId: grp?.id || '',
                          clientGroupName: grp?.groupName || '',
                        },
                      }));
                    }}
                    className={INPUT_CLS}
                  >
                    <option value="">No Group Linked</option>
                    {clientGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.groupName} ({g.groupType})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>Priority Level</label>
                  <select
                    value={form.priorityLevel || 'Normal'}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        priorityLevel: e.target.value as ClientPriorityLevel,
                        isHni: e.target.value === 'HNI' ? true : p.isHni,
                      }))
                    }
                    className={INPUT_CLS}
                  >
                    <option value="Normal">Normal</option>
                    <option value="Important">Important</option>
                    <option value="Critical">Critical</option>
                    <option value="HNI">HNI / Wealth</option>
                  </select>
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>Billing Status & Annual Retainer (INR)</label>
                  <div className="flex gap-2">
                    <select
                      value={form.relationshipMeta?.billingStatus || 'Current'}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          relationshipMeta: {
                            ...p.relationshipMeta,
                            billingStatus: e.target.value as NonNullable<ClientMaster['relationshipMeta']>['billingStatus'],
                          },
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="Current">Current</option>
                      <option value="Retainer Active">Retainer Active</option>
                      <option value="Overdue">Overdue</option>
                      <option value="Hold">Hold</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      value={form.relationshipMeta?.annualRetainerInr ?? 0}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          relationshipMeta: {
                            ...p.relationshipMeta,
                            annualRetainerInr: Number(e.target.value || 0),
                          },
                        }))
                      }
                      className={`${INPUT_CLS} font-mono tabular-nums`}
                      placeholder="INR"
                    />
                  </div>
                </div>

                <div>
                  <label className={FIELD_LABEL_CLS}>Assigned Manager</label>
                  <input
                    list="tm-staff-list"
                    value={form.relationshipMeta?.assignedManager || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        relationshipMeta: { ...p.relationshipMeta, assignedManager: e.target.value },
                      }))
                    }
                    placeholder="Select or enter Manager"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLS}>Assigned Team Leader</label>
                  <input
                    list="tm-staff-list"
                    value={form.relationshipMeta?.assignedTeamLeader || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        relationshipMeta: { ...p.relationshipMeta, assignedTeamLeader: e.target.value },
                      }))
                    }
                    placeholder="Select or enter Team Leader"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL_CLS}>Assigned Articles / Staff</label>
                  <input
                    list="tm-staff-list"
                    value={form.relationshipMeta?.assignedArticles || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        relationshipMeta: { ...p.relationshipMeta, assignedArticles: e.target.value },
                      }))
                    }
                    placeholder="Select or enter Articles"
                    className={INPUT_CLS}
                  />
                </div>
                <datalist id="tm-staff-list">
                  {staffOptions.map((u) => (
                    <option key={u.id} value={u.name} />
                  ))}
                </datalist>
              </div>

              {/* 1:1 Synchronized Suite Toggles */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-bold text-[#0f2145] dark:text-white mb-2">
                  1:1 Synchronized Compliance Suites (Auto-Provisioned Across Software)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {(
                    [
                      ['gst', 'GST Suite'],
                      ['incometax', 'Income Tax (ITR)'],
                      ['tds', 'TDS / TCS Suite'],
                      ['payroll', 'Payroll & Statutory'],
                      ['accounting', 'Accounting & FS'],
                      ['audit', 'Audit & Assurance'],
                      ['banking', 'Banking & BRS'],
                      ['company_tax', 'Company Tax & ROC'],
                      ['global_tax', 'Global Tax / DTAA'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(form.suitesActive[key])}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            suitesActive: { ...p.suitesActive, [key]: e.target.checked },
                          }))
                        }
                      />
                      <span className="font-medium truncate">{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* KYC Upload -> Auto-routes to Folder 01 */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0f2145] dark:text-white">
                    <FolderOpen className="w-4 h-4 text-[#881337]" />
                    <span>Attach KYC & Constitution Documents (Auto-Routed to Folder 01. Client KYC & Constitution)</span>
                  </div>
                  <label className="px-3 py-1.5 rounded bg-[#0f2145] text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 hover:bg-[#1a346b]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Attach Files</span>
                    <input type="file" multiple className="hidden" onChange={handleKycFilesSelect} />
                  </label>
                </div>
                {kycAttachments.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Optional during registration: Upload Incorporation Cert, Partnership Deed, Trust Deed, PAN/KYC pack directly into Folder 01.
                  </p>
                ) : (
                  <div className="space-y-1.5 mt-2">
                    {kycAttachments.map((att, idx) => (
                      <div
                        key={`${att.sha256Hash}-${idx}`}
                        className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded flex items-center justify-between text-xs"
                      >
                        <div className="truncate">
                          <span className="font-semibold">{att.fileName}</span>
                          <span className="text-slate-400 mx-2">·</span>
                          <span className="font-mono text-slate-500">{formatFileSize(att.sizeBytes)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setKycAttachments((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-rose-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 px-5 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setForm(buildInitialDraft());
                setKycAttachments([]);
                setFormError('');
              }}
              className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => validateAndSubmit('draft')}
              className="px-3.5 py-1.5 rounded border border-[#0f2145]/30 text-xs font-semibold text-[#0f2145] dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => validateAndSubmit('save')}
              className="px-4 py-1.5 rounded bg-[#0f2145] text-white text-xs font-semibold hover:bg-[#1a346b] flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
            {!isEditing && (
              <button
                type="button"
                onClick={() => validateAndSubmit('continue')}
                className="px-4 py-1.5 rounded bg-[#881337] text-white text-xs font-semibold hover:bg-[#6e0f2c] flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save & Continue</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
