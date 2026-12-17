import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUserRole,
  CentralDocumentRecord,
  ManagedSuiteId,
  SuiteDocumentAccessLevel,
} from '../../types';
import {
  SUITE_ACCESS_LEVEL_PRESETS,
  getShareableSuites,
  revokeCentralDocSuiteAccess,
  shareCentralDocumentsToSuites,
} from '../../utils/documentRepositoryEngine';

interface ShareDocumentsToSuitesModalProps {
  open: boolean;
  onClose: () => void;
  documents: CentralDocumentRecord[];
  state: AppState;
  actorName: string;
  onCommitState: (updater: (prev: AppState) => AppState, toastMessage?: string) => void;
}

const ROLE_OPTIONS: AppUserRole[] = [
  'Admin',
  'Manager',
  'Team Leader',
  'Articles',
  'Reviewer',
  'Staff',
];

export const ShareDocumentsToSuitesModal: React.FC<ShareDocumentsToSuitesModalProps> = ({
  open,
  onClose,
  documents,
  state,
  actorName,
  onCommitState,
}) => {
  const shareableSuites = useMemo(() => getShareableSuites(), []);
  const liveDocs = useMemo(() => {
    const idSet = new Set(documents.map((d) => d.id));
    return (state.centralDocuments || []).filter((d) => idSet.has(d.id));
  }, [documents, state.centralDocuments]);

  const singleDoc = liveDocs.length === 1 ? liveDocs[0] : undefined;

  const [selectedSuites, setSelectedSuites] = useState<ManagedSuiteId[]>([]);
  const [accessLevel, setAccessLevel] = useState<SuiteDocumentAccessLevel>('Use & Import');
  const [canView, setCanView] = useState(true);
  const [canDownload, setCanDownload] = useState(true);
  const [canImportData, setCanImportData] = useState(true);
  const [allowedRoles, setAllowedRoles] = useState<AppUserRole[]>([]);
  const [expiresAt, setExpiresAt] = useState('');
  const [remarks, setRemarks] = useState('');
  const [alsoActivateClientSuites, setAlsoActivateClientSuites] = useState(true);

  useEffect(() => {
    if (!open) return;
    const preselected = singleDoc
      ? (singleDoc.sharedWithSuites || [])
          .filter((g) => !g.revoked)
          .map((g) => g.suiteId)
      : [];
    setSelectedSuites(preselected);
    setAccessLevel('Use & Import');
    setCanView(true);
    setCanDownload(true);
    setCanImportData(true);
    setAllowedRoles([]);
    setExpiresAt('');
    setRemarks('');
    setAlsoActivateClientSuites(true);
  }, [open, singleDoc?.id]);

  if (!open || liveDocs.length === 0) return null;

  const handleSelectAccessLevel = (level: SuiteDocumentAccessLevel) => {
    setAccessLevel(level);
    const preset = SUITE_ACCESS_LEVEL_PRESETS[level];
    setCanView(preset.canView);
    setCanDownload(preset.canDownload);
    setCanImportData(preset.canImportData);
  };

  const toggleSuite = (id: ManagedSuiteId) => {
    setSelectedSuites((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const toggleRole = (role: AppUserRole) => {
    setAllowedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSuites.length === 0) return;
    onCommitState(
      (prev) =>
        shareCentralDocumentsToSuites(prev, {
          documentIds: liveDocs.map((d) => d.id),
          targetSuites: selectedSuites,
          accessLevel,
          permissionsOverride: { canView, canDownload, canImportData },
          allowedRoles: allowedRoles.length > 0 ? allowedRoles : undefined,
          expiresAt: expiresAt || undefined,
          remarks: remarks || undefined,
          alsoActivateClientSuites,
          actorName,
        }),
      `Shared ${liveDocs.length} document(s) to ${selectedSuites.length} Suite(s) [${accessLevel}].`
    );
    onClose();
  };

  const handleRevokeGrant = (docId: string, suiteId: ManagedSuiteId) => {
    onCommitState(
      (prev) =>
        revokeCentralDocSuiteAccess(prev, {
          documentId: docId,
          suiteId,
          actorName,
          reason: 'Revoked from Share & Access Control dialog',
        }),
      `Revoked ${suiteId} access.`
    );
    setSelectedSuites((prev) => prev.filter((s) => s !== suiteId));
  };

  const activeGrants = singleDoc
    ? (singleDoc.sharedWithSuites || []).filter((g) => !g.revoked)
    : [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl text-xs"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0f2145] text-[#f5d061] flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-white">
                Share Documents to Suites &amp; Grant Access Control
              </h3>
              <p className="text-[11px] text-slate-500">
                Select target Statutory Suites and configure View / Download / Import permissions ({liveDocs.length} document{liveDocs.length > 1 ? 's' : ''} selected)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected Documents Summary */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
            Selected Documents ({liveDocs.length})
          </div>
          <div className="max-h-28 overflow-y-auto space-y-1">
            {liveDocs.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-white">{doc.fileName}</span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {doc.clientName} ({doc.clientCode})
                  </span>
                </div>
                <span className="font-mono text-[10.5px] text-slate-500">
                  {doc.subfolderCode} · {doc.fy} · v{doc.versionNumber}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Existing Active Grants (Single Doc Mode) */}
        {singleDoc && activeGrants.length > 0 && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Currently Shared Suites ({activeGrants.length})</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeGrants.map((g) => {
                const label = shareableSuites.find((s) => s.id === g.suiteId)?.shortName || g.suiteId;
                return (
                  <div
                    key={g.suiteId}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-[11px]"
                  >
                    <span className="font-bold text-[#0f2145] dark:text-white">{label}</span>
                    <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                      {g.accessLevel}
                    </span>
                    {g.expiresAt && (
                      <span className="font-mono text-[10px] text-slate-500">exp {g.expiresAt}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRevokeGrant(singleDoc.id, g.suiteId)}
                      title={`Revoke ${label} access`}
                      className="text-rose-600 hover:text-rose-800 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Target Suites Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#0f2145] dark:text-white">
              1. Select Target Suites ({selectedSuites.length} selected)
            </span>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setSelectedSuites(shareableSuites.map((s) => s.id))}
                className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
              >
                Select All (12)
              </button>
              <button
                type="button"
                onClick={() => setSelectedSuites([])}
                className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {shareableSuites.map((suite) => {
              const checked = selectedSuites.includes(suite.id);
              return (
                <label
                  key={suite.id}
                  className={`p-2 rounded-lg border flex items-center gap-2 cursor-pointer transition ${
                    checked
                      ? 'bg-[#0f2145]/5 dark:bg-[#0f2145]/40 border-[#0f2145] dark:border-[#d4af37]'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSuite(suite.id)}
                    className="accent-[#881337]"
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {suite.shortName}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">{suite.id}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Access Level & Granular Permissions */}
        <div className="space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-3">
          <div className="font-bold text-[#0f2145] dark:text-white">
            2. Access Level &amp; Suite Permissions
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(['View Only', 'Use & Import', 'Full Access'] as SuiteDocumentAccessLevel[]).map(
              (lvl) => {
                const active = accessLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => handleSelectAccessLevel(lvl)}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition ${
                      active
                        ? 'bg-[#881337]/10 border-[#881337] text-[#881337] dark:text-rose-200'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="font-bold flex items-center justify-between">
                      <span>{lvl}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                      {SUITE_ACCESS_LEVEL_PRESETS[lvl].description}
                    </div>
                  </button>
                );
              }
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={canView}
                onChange={(e) => setCanView(e.target.checked)}
                className="accent-[#0f2145]"
              />
              <span>Can View / Preview</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={canDownload}
                onChange={(e) => setCanDownload(e.target.checked)}
                className="accent-[#0f2145]"
              />
              <span>Can Download Copy</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={canImportData}
                onChange={(e) => setCanImportData(e.target.checked)}
                className="accent-[#0f2145]"
              />
              <span>Can Use &amp; Import in Suite</span>
            </label>
          </div>
        </div>

        {/* Optional Role Scope, Expiry & Master Sync */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-slate-200 dark:border-slate-800 pt-3">
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Optional Role Restriction (leave empty for all suite roles)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_OPTIONS.map((role) => (
                <label
                  key={role}
                  className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
                    allowedRoles.includes(role)
                      ? 'bg-[#0f2145] text-white border-[#0f2145]'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={allowedRoles.includes(role)}
                    onChange={() => toggleRole(role)}
                    className="sr-only"
                  />
                  <span>{role}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Optional Access Expiry Date</span>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Access / Sharing Remarks</span>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Shared for GSTR-2B / 44AB tax audit verification"
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
          </div>
        </div>

        <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={alsoActivateClientSuites}
            onChange={(e) => setAlsoActivateClientSuites(e.target.checked)}
            className="accent-[#881337]"
          />
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            Activate selected Suites on the client record in Centralized Client Master (1:1 Sync)
          </span>
        </label>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={selectedSuites.length === 0 || (!canView && !canDownload && !canImportData)}
            className="px-4 py-1.5 rounded-lg bg-[#881337] text-white font-bold hover:bg-[#6e0f2c] disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>
              Share to {selectedSuites.length} Suite{selectedSuites.length === 1 ? '' : 's'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
