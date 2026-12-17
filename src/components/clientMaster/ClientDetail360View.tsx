import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  Edit3,
  FileCheck2,
  FolderOpen,
  History,
  KeyRound,
  Layers,
  Receipt,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  CentralDocumentRecord,
  ClientMaster,
  ClientPortalCredentialRecord,
} from '../../types';
import {
  CLIENT_CONSTITUTION_CATALOG,
  buildSyncedSuiteNames,
  inferConstitutionCategory,
} from '../../utils/clientMasterEngine';
import { hasClientPermission } from '../../utils/clientRbac';
import {
  CENTRAL_REPO_SUBFOLDERS,
  evaluateMissingDocumentsForClient,
  formatFileSize,
  getShareableSuites,
} from '../../utils/documentRepositoryEngine';
import { ShareDocumentsToSuitesModal } from '../shared/ShareDocumentsToSuitesModal';
import { ClientDocumentCompletenessPanel } from '../documents/ClientDocumentCompletenessPanel';

interface ClientDetail360ViewProps {
  client: ClientMaster;
  state: AppState;
  currentUser?: AppUser | null;
  onClose: () => void;
  onEditClient: (client: ClientMaster) => void;
  onOpenPortalVault: (client: ClientMaster) => void;
  onOpenDocumentRepository: (clientCode: string) => void;
  onUpdateState?: (updater: (prev: AppState) => AppState) => void;
}

type DetailTabId =
  | 'overview'
  | 'entity'
  | 'statutory'
  | 'authorized'
  | 'portals'
  | 'banking'
  | 'gst'
  | 'incometax'
  | 'tds'
  | 'payroll'
  | 'documents'
  | 'assignments'
  | 'activity'
  | 'audit';

export const ClientDetail360View: React.FC<ClientDetail360ViewProps> = ({
  client,
  state,
  currentUser,
  onClose,
  onEditClient,
  onOpenPortalVault,
  onOpenDocumentRepository,
  onUpdateState,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTabId>('overview');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [shareModalDocs, setShareModalDocs] = useState<CentralDocumentRecord[]>([]);
  const [shareBanner, setShareBanner] = useState('');
  const fy = state.ui?.fy || '2026-27';
  const actorName = currentUser?.name || 'Practice Admin';
  const suiteLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    getShareableSuites().forEach((s) => map.set(s.id, s.shortName));
    return map;
  }, []);

  const canEditClient = hasClientPermission(currentUser, 'editClient');
  const canViewPortalCreds = hasClientPermission(currentUser, 'viewPortalCredentials');
  const canViewAudit = hasClientPermission(currentUser, 'viewClientAuditLogs');

  const categoryFolder = inferConstitutionCategory(client.constitution, client.category, client.isHni);
  const constitutionLabel =
    CLIENT_CONSTITUTION_CATALOG.find((c) => c.category === categoryFolder)?.label || 'Entity';

  const portalCreds: ClientPortalCredentialRecord[] = useMemo(
    () => (state.clientPortalCredentials || []).filter((c) => c.clientCode === client.code),
    [state.clientPortalCredentials, client.code]
  );

  const clientDocs: CentralDocumentRecord[] = useMemo(
    () => (state.centralDocuments || []).filter((d) => d.clientCode === client.code && !d.isArchived),
    [state.centralDocuments, client.code]
  );

  const missingChecklist = useMemo(
    () => evaluateMissingDocumentsForClient(client, state.centralDocuments || [], fy),
    [client, state.centralDocuments, fy]
  );

  const gstRegistrations = useMemo(
    () => (state.gstRegistrations || []).filter((r) => r.code === client.code),
    [state.gstRegistrations, client.code]
  );
  const gstReturns = useMemo(
    () => (state.gstReturns || []).filter((r) => r.code === client.code),
    [state.gstReturns, client.code]
  );
  const itrFilings = useMemo(
    () => (state.itrFilings || []).filter((r) => r.code === client.code),
    [state.itrFilings, client.code]
  );
  const taxComputations = useMemo(
    () => (state.taxComputations || []).filter((r) => r.code === client.code),
    [state.taxComputations, client.code]
  );
  const tdsFilings = useMemo(
    () => (state.records || []).filter((r) => r.code === client.code),
    [state.records, client.code]
  );
  const deductor = useMemo(
    () => (state.deductors || []).find((d) => d.code === client.code),
    [state.deductors, client.code]
  );
  const payrollEmps = useMemo(
    () => (state.payrollEmployees || []).filter((e) => e.code === client.code),
    [state.payrollEmployees, client.code]
  );
  const payrollRuns = useMemo(
    () => (state.payrollRuns || []).filter((r) => r.code === client.code),
    [state.payrollRuns, client.code]
  );
  const activityLogs = useMemo(
    () => (state.auditLogs || []).filter((a) => a.code === client.code).slice(0, 40),
    [state.auditLogs, client.code]
  );
  const syncLogs = useMemo(
    () => (state.clientSyncLogs || []).filter((l) => l.clientCode === client.code).slice(0, 20),
    [state.clientSyncLogs, client.code]
  );

  const tabs: Array<{ id: DetailTabId; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: '1. Overview / 360°', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'entity', label: '2. Entity & Address', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'statutory', label: '3. Statutory Regs', icon: <CreditCard className="w-3.5 h-3.5" /> },
    { id: 'authorized', label: '4. Authorized Persons', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'portals', label: '5. Portal Credentials', icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'banking', label: '6. Bank Details', icon: <Banknote className="w-3.5 h-3.5" /> },
    { id: 'gst', label: '7. GST Info', icon: <Receipt className="w-3.5 h-3.5" /> },
    { id: 'incometax', label: '8. Income Tax', icon: <FileCheck2 className="w-3.5 h-3.5" /> },
    { id: 'tds', label: '9. TDS Info', icon: <Wallet className="w-3.5 h-3.5" /> },
    { id: 'payroll', label: '10. Payroll Info', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'documents', label: '11. Document Repo', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    { id: 'assignments', label: '12. Assignments', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'activity', label: '13. Activity History', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'audit', label: '14. Audit Trail', icon: <History className="w-3.5 h-3.5" /> },
  ];

  const missingMandatoryCount = missingChecklist.filter((i) => i.mandatory && i.status === 'Missing').length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-6xl max-h-[90vh] overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl flex flex-col">
        {/* Header */}
        <div className="bg-[#0f2145] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#d4af37]/40 shrink-0">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono tabular-nums text-xs text-[#d4af37] font-bold">
                {client.clientId} · {client.code}
              </span>
              <h2 className="text-base font-bold tracking-tight">{client.name}</h2>
              <span className="text-[11px] text-slate-300">
                · {client.constitutionSubtype || client.constitution} · {client.lifecycleStatus || 'Active'}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 font-mono tabular-nums flex flex-wrap gap-x-3">
              <span>PAN: {client.pan || '—'}</span>
              <span>TAN: {client.tan || '—'}</span>
              <span>GSTIN: {client.gstin || '—'}</span>
              <span>KYC: {client.kycStatus || 'Pending KYC'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canEditClient && (
              <button
                type="button"
                onClick={() => onEditClient(client)}
                className="px-3 py-1.5 rounded bg-[#881337] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#6e0f2c]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Client</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenDocumentRepository(client.code)}
              className="px-3 py-1.5 rounded bg-white/10 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-white/20"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open Full Repo</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10"
              title="Close 360° profile"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 14 Quick-Access Tabs */}
        <div className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 py-2 flex flex-wrap gap-1 shrink-0">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-2.5 py-1.5 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#881337] text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#881337]/40'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4 text-xs">
          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <div className="text-[11px] text-slate-500 uppercase font-bold">1:1 Synced Suites</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white mt-1">
                    {buildSyncedSuiteNames(client).length}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <div className="text-[11px] text-slate-500 uppercase font-bold">Repo Documents</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white mt-1">
                    {clientDocs.length}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <div className="text-[11px] text-slate-500 uppercase font-bold">Missing Mandatory Docs</div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                      missingMandatoryCount > 0 ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                  >
                    {missingMandatoryCount}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <div className="text-[11px] text-slate-500 uppercase font-bold">Portal Profiles</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white mt-1">
                    {portalCreds.length}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <div className="text-[11px] text-slate-500 uppercase font-bold">TDS Returns (Qtrs)</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white mt-1">
                    {tdsFilings.length}
                  </div>
                </div>
              </div>

              {/* Structured Sections A–E Client 360 Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-[#0f2145] dark:text-white border-b border-slate-100 pb-1.5">
                    Section A · Identity, Constitution &amp; Statutory KYC
                  </div>
                  <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                    <span className="text-slate-500">Constitution Category:</span>
                    <span className="font-semibold">{constitutionLabel}</span>
                    <span className="text-slate-500">Subtype:</span>
                    <span>{client.constitutionSubtype || client.constitution}</span>
                    <span className="text-slate-500">PAN / TAN:</span>
                    <span className="font-mono">{client.pan || '—'} / {client.tan || '—'}</span>
                    <span className="text-slate-500">GSTIN / CIN-LLPIN:</span>
                    <span className="font-mono">{client.gstin || '—'} / {client.cin || client.statutoryNumbers?.llpin || '—'}</span>
                    <span className="text-slate-500">KYC &amp; Residential:</span>
                    <span>{client.kycStatus || 'Pending KYC'} · {client.residentialStatus || 'Resident'}</span>
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-[#0f2145] dark:text-white border-b border-slate-100 pb-1.5">
                    Section B · Addresses &amp; Primary Contacts
                  </div>
                  <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                    <span className="text-slate-500">Contact Person:</span>
                    <span className="font-semibold">{client.contactPerson || '—'}</span>
                    <span className="text-slate-500">Mobile / Email:</span>
                    <span className="truncate font-mono">{[client.mobile, client.email].filter(Boolean).join(' · ') || '—'}</span>
                    <span className="text-slate-500">Registered Address:</span>
                    <span className="truncate" title={client.addresses?.registeredAddress || client.address}>{client.addresses?.registeredAddress || client.address || '—'}</span>
                    <span className="text-slate-500">State / PIN:</span>
                    <span className="font-mono">{[client.state, client.pinCode].filter(Boolean).join(' - ') || '—'}</span>
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-[#0f2145] dark:text-white border-b border-slate-100 pb-1.5">
                    Section C · Authorizations, Signatories &amp; Portals
                  </div>
                  <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                    <span className="text-slate-500">Primary Signatory:</span>
                    <span className="font-semibold">{client.authorizedSignatory || client.authorizedPersons?.[0]?.name || '—'}</span>
                    <span className="text-slate-500">Board / Partners / Karta:</span>
                    <span className="font-mono">{(client.authorizedPersons || []).length} profile(s)</span>
                    <span className="text-slate-500">Linked Portals:</span>
                    <span className="font-mono">{portalCreds.length} ({portalCreds.filter((p) => p.status === 'Active').length} active)</span>
                    <span className="text-slate-500">DSC Tokens Monitored:</span>
                    <span className="font-mono">{(state.dscTokens || []).filter((d) => d.code === client.code).length}</span>
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-[#0f2145] dark:text-white border-b border-slate-100 pb-1.5">
                    Section D · Suite Synchronization &amp; Bank Accounts
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    <strong>Synced Suites:</strong> {buildSyncedSuiteNames(client).join(' · ')}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Bank Accounts:</strong> {(client.clientBankAccounts || []).length} masked account(s)
                    {client.clientBankAccounts?.[0]
                      ? ` (${client.clientBankAccounts[0].bankName} ${client.clientBankAccounts[0].accountNumberMasked})`
                      : ''}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Section E · Governance, Client Group &amp; Sync Audit
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    Group: <strong>{client.relationshipMeta?.clientGroupName || 'Standalone'}</strong> · Manager:{' '}
                    <strong>{client.relationshipMeta?.assignedManager || 'Unassigned'}</strong> · Team Lead:{' '}
                    <strong>{client.relationshipMeta?.assignedTeamLeader || 'Unassigned'}</strong> · Billing:{' '}
                    <strong>{client.relationshipMeta?.billingStatus || 'Current'}</strong>
                  </div>
                </div>
                <div className="text-right font-mono text-[11px]">
                  <div className="font-bold text-emerald-700 dark:text-emerald-300">{client.syncState || 'Synced'}</div>
                  <div className="text-slate-500">Last Synced: {(client.lastSyncedAt || client.updatedAt).slice(0, 19).replace('T', ' ')}</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'entity' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">Entity & Contact Profile</div>
                <div className="grid grid-cols-2 gap-y-2">
                  <span className="text-slate-500">Legal Name:</span>
                  <span className="font-semibold">{client.name}</span>
                  <span className="text-slate-500">Trade Name:</span>
                  <span>{client.tradeName || '—'}</span>
                  <span className="text-slate-500">Contact Person:</span>
                  <span>{client.contactPerson || '—'}</span>
                  <span className="text-slate-500">Mobile / Alt:</span>
                  <span className="font-mono">{[client.mobile, client.alternateMobile].filter(Boolean).join(' · ') || '—'}</span>
                  <span className="text-slate-500">Email / Alt:</span>
                  <span>{[client.email, client.alternateEmail].filter(Boolean).join(' · ') || '—'}</span>
                  <span className="text-slate-500">DOB / Incorp Date:</span>
                  <span className="font-mono">{client.dateOfIncorporation || '—'}</span>
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">Structured Addresses</div>
                <div className="space-y-1.5">
                  <div>
                    <span className="text-slate-500 font-semibold">Registered: </span>
                    <span>{client.addresses?.registeredAddress || client.address || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold">Residential: </span>
                    <span>{client.addresses?.residentialAddress || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold">Office: </span>
                    <span>{client.addresses?.officeAddress || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold">Communication: </span>
                    <span>{client.addresses?.communicationAddress || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold">City / State / PIN: </span>
                    <span>
                      {[client.addresses?.city, client.state, client.pinCode].filter(Boolean).join(', ') || '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'statutory' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  ['PAN', client.pan || '—'],
                  ['TAN', client.tan || '—'],
                  ['Primary GSTIN', client.gstin || '—'],
                  ['CIN / LLPIN', client.cin || client.statutoryNumbers?.llpin || '—'],
                  ['Aadhaar (Masked)', client.statutoryNumbers?.aadhaarMasked || '—'],
                  ['Udyam / MSME', client.statutoryNumbers?.udyamRegNo || client.msmeTag || '—'],
                  ['EPFO / ESIC', [client.statutoryNumbers?.epfoCode, client.statutoryNumbers?.esicCode].filter(Boolean).join(' / ') || '—'],
                  ['IT Ward / Circle', client.itWardCircle || '—'],
                ].map(([label, val]) => (
                  <div key={label} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 font-bold uppercase">{label}</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white mt-1">{val}</div>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-[#0f2145] dark:text-white mb-2">
                  Multi-GSTIN Branch Schedule ({(client.gstRegistrationsList || []).length})
                </div>
                {(client.gstRegistrationsList || []).length === 0 ? (
                  <div className="text-slate-500">No additional GSTIN branches recorded.</div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {(client.gstRegistrationsList || []).map((g) => (
                      <div key={g.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold">{g.gstin}</span>
                          <span className="mx-2 text-slate-400">·</span>
                          <span>{g.branchName}</span>
                          <span className="mx-2 text-slate-400">·</span>
                          <span>{g.stateCode} {g.stateName}</span>
                        </div>
                        <span className="text-slate-500">{g.registrationType}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'authorized' && (
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-[#0f2145] dark:text-white mb-3">
                Authorized Signatories, Karta, Partners, Directors & Trustees ({(client.authorizedPersons || []).length})
              </div>
              {(client.authorizedPersons || []).length === 0 ? (
                <div className="text-slate-500">
                  Primary Signatory: {client.authorizedSignatory || client.contactPerson || 'Not recorded'}
                  {client.signatoryPan ? ` (PAN: ${client.signatoryPan})` : ''}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(client.authorizedPersons || []).map((ap) => (
                    <div key={ap.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">{ap.name}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-[#881337] dark:text-rose-300 font-semibold">{ap.roleType}</span>
                        {ap.pan && <span className="ml-2 font-mono text-slate-600 dark:text-slate-400">PAN: {ap.pan}</span>}
                        {ap.dinOrDpin && <span className="ml-2 font-mono text-slate-500">DIN: {ap.dinOrDpin}</span>}
                      </div>
                      <div className="font-mono text-slate-500">
                        {[ap.mobile, ap.email].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'portals' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-[#0f2145] dark:text-white">
                  Encrypted Government Portal Credentials ({portalCreds.length})
                </div>
                {canViewPortalCreds && (
                  <button
                    type="button"
                    onClick={() => onOpenPortalVault(client)}
                    className="px-3 py-1.5 rounded bg-[#0f2145] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Manage & Unlock Credentials</span>
                  </button>
                )}
              </div>
              {!canViewPortalCreds ? (
                <div className="p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
                  Restricted: Your role does not include View Portal Credentials permission.
                </div>
              ) : portalCreds.length === 0 ? (
                <div className="p-5 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-slate-500">
                  No portal credentials saved for this client yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {portalCreds.map((cr) => (
                    <div key={cr.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold">{cr.portalName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          Login: {cr.maskedLoginId} · Auth: {cr.authMode} · Staff: {cr.responsibleStaff}
                        </div>
                      </div>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{cr.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'banking' && (
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-[#0f2145] dark:text-white mb-2">
                Masked Bank Account Directory ({(client.clientBankAccounts || []).length})
              </div>
              {(client.clientBankAccounts || []).length === 0 ? (
                <div className="text-slate-500">No bank accounts recorded on Client Master.</div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(client.clientBankAccounts || []).map((bk) => (
                    <div key={bk.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">{bk.bankName}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="font-mono font-semibold">{bk.accountNumberMasked}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="font-mono text-slate-500">IFSC: {bk.ifscCode || '—'}</span>
                      </div>
                      <span className="text-slate-500">
                        {bk.accountType} {bk.isPrimaryForRefund ? '· Primary ITR Refund' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'gst' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Synced GST Registrations</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">{gstRegistrations.length}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">GSTR Return Periods</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">{gstReturns.length}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">GST Repo Files (Folder 05)</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">
                    {clientDocs.filter((d) => d.subfolderCode === '05').length}
                  </div>
                </div>
              </div>
              {gstReturns.length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {gstReturns.slice(0, 8).map((gr) => (
                    <div key={gr.id} className="px-3 py-2 flex items-center justify-between">
                      <span className="font-mono">
                        {gr.returnType} · {gr.period} ({gr.fy})
                      </span>
                      <span className="font-semibold">{gr.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'incometax' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">ITR Filings</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">{itrFilings.length}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Saved Tax Computations</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">{taxComputations.length}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">IT Repo Files (Folder 06)</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">
                    {clientDocs.filter((d) => d.subfolderCode === '06').length}
                  </div>
                </div>
              </div>
              {itrFilings.length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {itrFilings.slice(0, 8).map((it) => (
                    <div key={it.id} className="px-3 py-2 flex items-center justify-between">
                      <span className="font-mono">
                        {it.itrForm} · FY {it.fy} ({it.regime})
                      </span>
                      <span className="font-semibold">{it.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'tds' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    1:1 Synced Deductor Master Link
                  </div>
                  <div className="font-mono text-slate-500 mt-0.5">
                    Deductor Code: {deductor?.code || client.code} · TAN: {deductor?.tan || client.tan || '—'} · Entity:{' '}
                    {deductor?.entityType || client.constitution}
                  </div>
                </div>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {tdsFilings.length} Quarterly Records
                </span>
              </div>
              {tdsFilings.length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {tdsFilings.slice(0, 10).map((r) => (
                    <div key={r.id} className="px-3 py-2 flex items-center justify-between">
                      <span className="font-mono">
                        {r.form} · {r.q} · FY {r.fy}
                      </span>
                      <span className="font-semibold">{r.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'payroll' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Employees Linked</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">{payrollEmps.length}</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Monthly Payroll Runs</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">{payrollRuns.length}</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">EPFO / ESIC Linked</div>
                <div className="text-sm font-mono font-semibold mt-1">
                  {[client.statutoryNumbers?.epfoCode, client.statutoryNumbers?.esicCode].filter(Boolean).join(' · ') || 'Not Configured'}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'documents' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#0f2145] dark:text-white">
                  18-Folder Standardized Document Summary ({clientDocs.length} active files)
                </div>
                <button
                  type="button"
                  onClick={() => onOpenDocumentRepository(client.code)}
                  className="px-3 py-1.5 rounded bg-[#881337] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Open Client Folder Tree &amp; Upload</span>
                </button>
              </div>

              {onUpdateState && (
                <ClientDocumentCompletenessPanel
                  state={state}
                  actorName={actorName}
                  initialClientCode={client.code}
                  onMutateState={onUpdateState}
                  onTriggerUploadForClient={() => onOpenDocumentRepository(client.code)}
                />
              )}

              {/* Automated Missing Document Tracker (Current FY) */}
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[#0f2145] dark:text-white flex items-center gap-2">
                    <span>Automated Missing Document Tracker (FY {fy})</span>
                    {missingMandatoryCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Pending · {missingMandatoryCount}</span>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Cross-referenced: KYC · Statutory Registrations · Annual Financials
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {missingChecklist.map((item) => (
                    <div
                      key={item.key}
                      className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase text-[#0f2145] dark:text-sky-300">
                          {item.requirementCategory} · {item.fyScope === 'Permanent' ? 'Permanent' : `FY ${item.fyScope}`}
                        </div>
                        <div className="font-semibold truncate">{item.label}</div>
                        <div className="text-[11px] text-slate-500 truncate">{item.sourceRequirementReason}</div>
                      </div>
                      {item.status === 'Missing' ? (
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 ${
                            item.mandatory
                              ? 'bg-rose-100 dark:bg-rose-950/70 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700'
                              : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Pending</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Present</span>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {CENTRAL_REPO_SUBFOLDERS.map((sf) => {
                  const count = clientDocs.filter((d) => d.subfolderCode === sf.code).length;
                  return (
                    <div
                      key={sf.code}
                      className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                    >
                      <span className="truncate font-medium">{sf.fullLabel}</span>
                      <span className="font-mono font-bold text-[#0f2145] dark:text-sky-300 ml-2">{count}</span>
                    </div>
                  );
                })}
              </div>

              {clientDocs.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-[#0f2145] dark:text-white">
                        Client Repository Files ({clientDocs.length})
                      </span>
                      {onUpdateState && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDocIds((prev) =>
                              prev.length === clientDocs.length ? [] : clientDocs.map((d) => d.id)
                            )
                          }
                          className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer"
                        >
                          {selectedDocIds.length === clientDocs.length ? 'Clear Selection' : 'Select All'}
                        </button>
                      )}
                    </div>
                    {onUpdateState && (
                      <button
                        type="button"
                        disabled={selectedDocIds.length === 0}
                        onClick={() => {
                          const picked = clientDocs.filter((d) => selectedDocIds.includes(d.id));
                          if (picked.length > 0) setShareModalDocs(picked);
                        }}
                        className="px-3 py-1 rounded bg-[#0f2145] text-white text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share Selected to Suites ({selectedDocIds.length})</span>
                      </button>
                    )}
                  </div>

                  {shareBanner && (
                    <div className="px-3 py-2 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
                      <span>{shareBanner}</span>
                      <button type="button" onClick={() => setShareBanner('')}>
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-80 overflow-y-auto">
                    {clientDocs.map((doc) => {
                      const activeGrants = (doc.sharedWithSuites || []).filter((g) => !g.revoked);
                      const checked = selectedDocIds.includes(doc.id);
                      return (
                        <div key={doc.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            {onUpdateState && (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedDocIds((prev) =>
                                    e.target.checked
                                      ? [...prev, doc.id]
                                      : prev.filter((id) => id !== doc.id)
                                  )
                                }
                                className="mt-1 shrink-0 cursor-pointer"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold truncate">{doc.fileName}</span>
                                <span className="text-slate-400">·</span>
                                <span className="text-slate-500 text-[11px]">{doc.subfolderName}</span>
                              </div>
                              {activeGrants.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {activeGrants.map((g) => (
                                    <span
                                      key={g.suiteId}
                                      className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[10px] font-semibold text-[#0f2145] dark:text-sky-200"
                                    >
                                      {suiteLabelMap.get(g.suiteId) || g.suiteId} ({g.accessLevel})
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] text-slate-500">
                              {doc.fy} · v{doc.versionNumber} · {formatFileSize(doc.fileSizeBytes)}
                            </span>
                            {onUpdateState && (
                              <button
                                type="button"
                                onClick={() => setShareModalDocs([doc])}
                                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                title="Share this document to Suites with access control"
                              >
                                <Share2 className="w-3 h-3 text-[#881337]" />
                                <span>Share</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {onUpdateState && (
                <ShareDocumentsToSuitesModal
                  open={shareModalDocs.length > 0}
                  onClose={() => setShareModalDocs([])}
                  documents={shareModalDocs}
                  state={state}
                  actorName={actorName}
                  onCommitState={(updater, msg) => {
                    onUpdateState(updater);
                    setSelectedDocIds([]);
                    if (msg) setShareBanner(msg);
                  }}
                />
              )}
            </div>
          )}

          {activeTab === 'assignments' && (
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-slate-500">Relationship Partner / Manager:</span>
                <div className="font-semibold mt-0.5">{client.relationshipMeta?.relationshipManager || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Assigned Manager:</span>
                <div className="font-semibold mt-0.5">{client.relationshipMeta?.assignedManager || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Assigned Team Leader:</span>
                <div className="font-semibold mt-0.5">{client.relationshipMeta?.assignedTeamLeader || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Assigned Articles / Staff:</span>
                <div className="font-semibold mt-0.5">{client.relationshipMeta?.assignedArticles || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Engagement Period & Billing Status:</span>
                <div className="font-semibold mt-0.5">
                  {client.relationshipMeta?.engagementStartDate || 'Ongoing'} · {client.relationshipMeta?.billingStatus || 'Current'}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Annual Retainer (INR):</span>
                <div className="font-mono font-semibold mt-0.5">
                  ₹{(client.relationshipMeta?.annualRetainerInr || 0).toLocaleString('en-IN')}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'activity' && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {activityLogs.length === 0 && syncLogs.length === 0 ? (
                <div className="p-6 text-center text-slate-500">No suite activity logged for this client yet.</div>
              ) : (
                <>
                  {syncLogs.map((l) => (
                    <div key={l.id} className="px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="font-semibold">{l.action}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-300">{l.suitesSynced.join(', ')}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">{l.timestamp.slice(0, 16)}</span>
                    </div>
                  ))}
                  {activityLogs.map((a) => (
                    <div key={a.id} className="px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="font-semibold">{a.module}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-300">{a.summary}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">{a.timestamp.slice(0, 16)}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {activeTab === 'audit' && (
            <div>
              {!canViewAudit ? (
                <div className="p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
                  Restricted: Your role does not include View Client Audit Logs permission.
                </div>
              ) : (client.auditHistory || []).length === 0 ? (
                <div className="p-6 text-center border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500">
                  No client audit entries recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(client.auditHistory || []).map((h) => (
                    <div key={h.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#0f2145] dark:text-white">{h.action}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span>{h.fieldSummary}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-500">By {h.actor}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">{h.timestamp.slice(0, 19).replace('T', ' ')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
