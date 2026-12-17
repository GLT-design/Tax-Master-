import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Cloud,
  CloudOff,
  Edit3,
  Eye,
  FolderOpen,
  GitMerge,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  CentralDocumentRecord,
  ClientConstitutionCategory,
  ClientGroupRecord,
  ClientMaster,
  ClientPortalCredentialRecord,
  PayrollRoleCategory,
} from '../../types';
import {
  CloudClientWorkspaceSnapshot,
  pushClientMasterWorkspaceToCloud,
  subscribeClientMasterCloudSync,
} from '../../services/clientMasterCloudSync';
import {
  connectPayrollCloudSync,
  disconnectPayrollCloudSync,
  subscribeFirebaseAuthUser,
} from '../../services/payrollCloudSync';
import {
  CLIENT_CONSTITUTION_CATALOG,
  approveClientChangeRequest,
  buildSyncedSuiteNames,
  computeClientMasterKpis,
  inferConstitutionCategory,
  rejectClientChangeRequest,
  retryFailedClientSync,
  runManualSyncAll,
  syncClientToAllSuites,
  detectSensitiveClientChanges,
  stripSensitiveFieldsFromClientUpdate,
} from '../../utils/clientMasterEngine';
import {
  CLIENT_PERMISSION_LABELS,
  getDefaultClientPermissions,
  hasClientPermission,
} from '../../utils/clientRbac';
import { detectDuplicateClients, mergeClientsNonDestructive } from '../../utils/databaseIntegrity';
import {
  appendDocAudit,
  computeAyFromFy,
  evaluateMissingDocumentsForClient,
  getSubfolderMeta,
  inferClientCategoryFolder,
} from '../../utils/documentRepositoryEngine';
import { uid } from '../../utils/tds';
import { ClientDetail360View } from './ClientDetail360View';
import { ClientPortalCredentialModal } from './ClientPortalCredentialModal';
import { ClientRegistrationModal, KycRegistrationAttachment } from './ClientRegistrationModal';
import { ShareDocumentsToSuitesModal } from '../shared/ShareDocumentsToSuitesModal';
import { useSuiteBackNavigation } from '../SuiteBackContext';

interface CentralizedClientMasterWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenDocumentRepository: (clientCode: string) => void;
}

type MasterSubTab = 'directory' | 'groups' | 'approvals' | 'sync' | 'rbac';
type KpiQuickFilter =
  | 'ALL'
  | ClientConstitutionCategory
  | 'ACTIVE'
  | 'INACTIVE'
  | 'PENDING_KYC'
  | 'MISSING_DOCS'
  | 'PENDING_CREDS';

export const CentralizedClientMasterWorkspace: React.FC<CentralizedClientMasterWorkspaceProps> = ({
  state,
  currentUser,
  onUpdateState,
  onOpenDocumentRepository,
}) => {
  const fy = state.ui?.fy || '2026-27';
  const clients = state.clients || [];
  const clientGroups = state.clientGroups || [];
  const approvals = state.clientChangeApprovals || [];
  const syncLogs = state.clientSyncLogs || [];
  const portalCreds = state.clientPortalCredentials || [];
  const actorName = currentUser?.name || 'Practice Admin';
  const actorRole = currentUser?.roleCategory || currentUser?.role || 'Admin';

  const canCreate = hasClientPermission(currentUser, 'createClient');
  const canEdit = hasClientPermission(currentUser, 'editClient');
  const canDelete = hasClientPermission(currentUser, 'deleteClient');
  const canViewCreds = hasClientPermission(currentUser, 'viewPortalCredentials');
  const canEditCreds = hasClientPermission(currentUser, 'editPortalCredentials');
  const canApprove = hasClientPermission(currentUser, 'approveClientMasterChanges');

  const [subTab, setSubTab] = useState<MasterSubTab>('directory');
  const [kpiFilter, setKpiFilter] = useState<KpiQuickFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [constitutionFilter, setConstitutionFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [managerFilter, setManagerFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');

  const [showRegModal, setShowRegModal] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientMaster | null>(null);
  const [detailClient, setDetailClient] = useState<ClientMaster | null>(null);
  const [credModalClient, setCredModalClient] = useState<ClientMaster | null>(null);
  const [shareDocsTarget, setShareDocsTarget] = useState<CentralDocumentRecord[]>([]);

  useSuiteBackNavigation(
    'cm-subtab',
    subTab !== 'directory' && !detailClient,
    'Client Directory',
    () => setSubTab('directory')
  );
  useSuiteBackNavigation(
    'cm-detail',
    Boolean(detailClient),
    'Client Directory',
    () => setDetailClient(null)
  );

  const [toastMsg, setToastMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [groupMemberPage, setGroupMemberPage] = useState(1);

  useEffect(() => {
    setDirectoryPage(1);
  }, [kpiFilter, searchQuery, constitutionFilter, statusFilter, fyFilter, managerFilter, groupFilter, priorityFilter]);

  // Client Group form state
  const [newGroup, setNewGroup] = useState<{
    groupName: string;
    groupType: ClientGroupRecord['groupType'];
    headClientCode: string;
    memberClientCodes: string[];
    notes: string;
  }>({
    groupName: '',
    groupType: 'Corporate Group',
    headClientCode: clients[0]?.code || '',
    memberClientCodes: [],
    notes: '',
  });

  // Cloud Sync state
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudSnapshot, setCloudSnapshot] = useState<CloudClientWorkspaceSnapshot | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudError, setCloudError] = useState('');

  useEffect(() => {
    const unsubAuth = subscribeFirebaseAuthUser((user) => {
      setCloudUser(user);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified) {
      setCloudSnapshot(null);
      return;
    }
    const unsubWs = subscribeClientMasterCloudSync(cloudUser, {
      onWorkspace: (ws) => {
        setCloudSnapshot(ws);
        setCloudError('');
      },
      onError: (msg) => setCloudError(msg),
    });
    return () => unsubWs();
  }, [cloudUser]);

  const kpis = useMemo(() => computeClientMasterKpis(state), [state]);
  const duplicateGroups = useMemo(() => detectDuplicateClients(clients), [clients]);
  const pendingApprovalsCount = useMemo(
    () => approvals.filter((r) => r.status === 'Pending Approval').length,
    [approvals]
  );

  const uniqueManagers = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => {
      const m = c.relationshipMeta?.assignedManager?.trim();
      if (m) set.add(m);
    });
    return Array.from(set).sort();
  }, [clients]);

  const recentStripClients = useMemo(
    () =>
      [...clients]
        .filter((c) => !c.archived)
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        .slice(0, 6),
    [clients]
  );

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients.filter((c) => {
      const cat = c.constitutionCategory || inferConstitutionCategory(c.constitution, c.category, c.isHni);
      const isAct = c.active !== false && !c.archived && (!c.lifecycleStatus || c.lifecycleStatus === 'Active');

      if (kpiFilter !== 'ALL') {
        if (kpiFilter === 'ACTIVE' && !isAct) return false;
        else if (kpiFilter === 'INACTIVE' && isAct) return false;
        else if (kpiFilter === 'HNI' && !(c.isHni || cat === 'HNI')) return false;
        else if (kpiFilter === 'PENDING_KYC' && c.kycStatus === 'Verified') return false;
        else if (kpiFilter === 'MISSING_DOCS') {
          const checklist = evaluateMissingDocumentsForClient(c, state.centralDocuments || [], fy);
          if (!checklist.some((i) => i.mandatory && i.status === 'Missing')) return false;
        } else if (kpiFilter === 'PENDING_CREDS') {
          const crs = portalCreds.filter((cr) => cr.clientCode === c.code);
          const bad =
            crs.length === 0 ||
            crs.some((cr) => cr.status === 'Expired' || cr.status === 'Expiring Soon' || cr.status === 'Verification Pending');
          if (!bad) return false;
        } else if (
          ['INDIVIDUAL', 'HUF', 'PROPRIETORSHIP', 'PARTNERSHIP', 'LLP', 'COMPANY', 'TRUST_INSTITUTION'].includes(kpiFilter) &&
          cat !== kpiFilter
        ) {
          return false;
        }
      }

      if (constitutionFilter !== 'ALL' && cat !== constitutionFilter) return false;
      if (statusFilter === 'Active' && !isAct) return false;
      if (statusFilter === 'Inactive' && isAct) return false;
      if (statusFilter === 'Draft' && !c.isDraft) return false;
      if (managerFilter !== 'ALL' && c.relationshipMeta?.assignedManager !== managerFilter) return false;
      if (groupFilter !== 'ALL' && c.relationshipMeta?.clientGroupId !== groupFilter) return false;
      if (priorityFilter === 'HNI' && !c.isHni) return false;
      if (priorityFilter !== 'ALL' && priorityFilter !== 'HNI' && c.priorityLevel !== priorityFilter) return false;
      if (fyFilter !== 'ALL' && c.createdAt && !c.createdAt.startsWith(fyFilter.slice(0, 4))) {
        // Non-blocking fallback when legacy clients don't have year tag; only filter if matches year or has repo docs in FY
        const hasFyDoc = (state.centralDocuments || []).some((d) => d.clientCode === c.code && d.fy === fyFilter);
        if (!hasFyDoc) return false;
      }

      if (!q) return true;
      return [
        c.clientId,
        c.code,
        c.name,
        c.tradeName,
        c.pan,
        c.tan,
        c.gstin,
        c.email,
        c.mobile,
        c.constitutionSubtype || c.constitution,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    clients,
    kpiFilter,
    constitutionFilter,
    statusFilter,
    managerFilter,
    groupFilter,
    priorityFilter,
    fyFilter,
    searchQuery,
    state.centralDocuments,
    portalCreds,
    fy,
  ]);

  const handleSaveRegistration = ({
    client,
    mode,
    kycAttachments,
  }: {
    client: ClientMaster;
    mode: 'save' | 'continue' | 'draft';
    kycAttachments: KycRegistrationAttachment[];
  }) => {
    setErrorMsg('');
    const existing = clients.find((c) => c.code === client.code);
    const now = new Date().toISOString();

    if (!existing && !canCreate) {
      setErrorMsg('Permission denied: Your role cannot create new clients.');
      return;
    }
    if (existing && !canEdit) {
      setErrorMsg('Permission denied: Your role cannot edit Client Master records.');
      return;
    }

    onUpdateState((prev) => {
      let workingClient = { ...client };
      const pendingReqs = [...(prev.clientChangeApprovals || [])];
      let makerCheckerTriggered = false;

      if (existing) {
        const sensitiveReq = detectSensitiveClientChanges(existing, workingClient, actorName, actorRole);
        if (sensitiveReq && !canApprove) {
          // Non-approver staff edits to PAN / GSTIN / Bank Details / Constitution go to Maker-Checker queue
          workingClient = stripSensitiveFieldsFromClientUpdate(existing, workingClient);
          pendingReqs.unshift(sensitiveReq);
          makerCheckerTriggered = true;
        }
      }

      workingClient = {
        ...workingClient,
        auditHistory: [
          {
            id: uid(),
            timestamp: now,
            action: existing
              ? makerCheckerTriggered
                ? ('Change Requested' as const)
                : ('Updated' as const)
              : ('Created' as const),
            fieldSummary: existing
              ? makerCheckerTriggered
                ? 'Non-sensitive updates applied; PAN/GSTIN/Bank/Constitution queued for Checker approval'
                : `Updated Client Master (${workingClient.name})`
              : `Registered new client (${workingClient.constitutionSubtype || workingClient.constitution})`,
            actor: actorName,
          },
          ...(existing?.auditHistory || []),
        ].slice(0, 60),
      };

      let nextState: AppState = {
        ...prev,
        clientChangeApprovals: pendingReqs,
      };
      nextState = syncClientToAllSuites(
        nextState,
        workingClient,
        actorName,
        existing ? 'Update Sync' : 'Create Sync'
      );

      // Route attached KYC files directly to Folder 01
      if (kycAttachments.length > 0) {
        const meta01 = getSubfolderMeta('01');
        const newDocs: CentralDocumentRecord[] = kycAttachments.map((att) => ({
          id: `cdoc-${uid()}`,
          clientId: workingClient.clientId,
          clientCode: workingClient.code,
          clientName: workingClient.name,
          categoryFolder: inferClientCategoryFolder(workingClient),
          subfolderCode: '01',
          subfolderName: meta01.fullLabel,
          suiteName: 'Client Master',
          fy: 'Permanent',
          ay: 'Permanent',
          docCategory: meta01.name,
          docType: att.fileName.split('.').pop()?.toUpperCase() || 'PDF',
          title: att.title,
          fileName: att.fileName,
          mimeType: att.mimeType,
          fileSizeBytes: att.sizeBytes,
          sha256Hash: att.sha256Hash,
          versionNumber: 1,
          versionHistory: [
            {
              versionNumber: 1,
              fileName: att.fileName,
              sha256Hash: att.sha256Hash,
              uploadedAt: now,
              uploadedBy: actorName,
              remarks: 'Uploaded during Client Registration KYC',
            },
          ],
          uploadDate: now.slice(0, 10),
          preparedBy: actorName,
          approvalStatus: 'Approved',
          documentStatus: 'Verified',
          tags: ['KYC', 'Registration'],
          remarks: 'Attached via Centralized Client Master',
          isArchived: false,
          missingTrackerKey: 'kyc_constitution',
          localPreviewDataUrl: att.previewDataUrl,
          serverFileId: att.serverFileId,
          vaultOriginalFileName: att.fileName,
          originSuiteId: 'utilities',
          sourceUploader: 'Client Master KYC',
          recognizedClientCreated: !existing,
          sharedWithSuites: [
            {
              suiteId: 'utilities',
              accessLevel: 'Full Access',
              canView: true,
              canDownload: true,
              canImportData: true,
              sharedBy: actorName,
              sharedAt: now,
              remarks: 'KYC Registration Upload',
            },
          ],
          updatedAt: now,
        }));

        let nextAudits = nextState.documentAuditLogs || [];
        for (const nd of newDocs) {
          nextAudits = appendDocAudit(nextAudits, {
            documentId: nd.id,
            clientId: nd.clientId,
            clientCode: nd.clientCode,
            fileName: nd.fileName,
            action: 'Uploaded',
            actor: actorName,
            details: `KYC attached during registration -> Folder ${meta01.fullLabel}`,
          });
        }
        nextState = {
          ...nextState,
          centralDocuments: [...newDocs, ...(nextState.centralDocuments || [])],
          documentAuditLogs: nextAudits,
        };
      }

      return nextState;
    });

    setToastMsg(
      mode === 'draft'
        ? `Saved draft for ${client.name} (${client.clientId}).`
        : `${client.name} (${client.clientId}) saved & synced 1:1 across active suites.`
    );

    if (mode === 'continue') {
      setEditingClient(null);
      // Keep modal open cleanly by closing and immediately re-opening on next tick or staying ready
      setShowRegModal(false);
      setTimeout(() => setShowRegModal(true), 20);
    } else {
      setShowRegModal(false);
      setEditingClient(null);
    }
  };

  const handleSavePortalCred = (cred: ClientPortalCredentialRecord) => {
    onUpdateState((prev) => ({
      ...prev,
      clientPortalCredentials: [cred, ...(prev.clientPortalCredentials || [])],
    }));
    setToastMsg(`Encrypted ${cred.portalName} credential profile saved for ${cred.clientCode}.`);
  };

  const handleDeletePortalCred = (credId: string) => {
    onUpdateState((prev) => ({
      ...prev,
      clientPortalCredentials: (prev.clientPortalCredentials || []).filter((c) => c.id !== credId),
    }));
  };

  const handleLogCredAccess = (credId: string) => {
    onUpdateState((prev) => ({
      ...prev,
      clientPortalCredentials: (prev.clientPortalCredentials || []).map((c) =>
        c.id === credId
          ? { ...c, lastAccessedAt: new Date().toISOString(), lastAccessedBy: actorName }
          : c
      ),
    }));
  };

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroup.groupName.trim()) {
      setErrorMsg('Client Group Name is required.');
      return;
    }
    const groupId = `grp-${uid()}`;
    const members = Array.from(new Set([newGroup.headClientCode, ...newGroup.memberClientCodes].filter(Boolean)));
    const record: ClientGroupRecord = {
      id: groupId,
      groupName: newGroup.groupName.trim(),
      groupType: newGroup.groupType,
      headClientCode: newGroup.headClientCode,
      memberClientCodes: members,
      notes: newGroup.notes.trim(),
      updatedAt: new Date().toISOString(),
    };

    onUpdateState((prev) => ({
      ...prev,
      clientGroups: [record, ...(prev.clientGroups || [])],
      clients: (prev.clients || []).map((c) =>
        members.includes(c.code)
          ? {
              ...c,
              relationshipMeta: {
                ...c.relationshipMeta,
                clientGroupId: groupId,
                clientGroupName: record.groupName,
              },
            }
          : c
      ),
    }));
    setNewGroup({
      groupName: '',
      groupType: 'Corporate Group',
      headClientCode: clients[0]?.code || '',
      memberClientCodes: [],
      notes: '',
    });
    setToastMsg(`Created Client Group "${record.groupName}" linking ${members.length} entities.`);
  };

  const handleCloudPush = async () => {
    setCloudError('');
    setCloudSyncing(true);
    try {
      const res = await pushClientMasterWorkspaceToCloud({ state, firmName: state.firm?.name });
      setToastMsg(
        `Cloud Sync v${res.syncRevision} succeeded: ${res.syncedClients} clients, ${res.syncedPortalCreds} encrypted portal profiles, ${res.syncedRepoDocs} repo docs.`
      );
    } catch (err: any) {
      setCloudError(err?.message || 'Cloud sync failed.');
    } finally {
      setCloudSyncing(false);
    }
  };

  const constitutionStrip: Array<{ key: KpiQuickFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'All Entities', count: kpis.totalClients },
    { key: 'INDIVIDUAL', label: 'Individual', count: kpis.individualCount },
    { key: 'HUF', label: 'HUF', count: kpis.hufCount },
    { key: 'PROPRIETORSHIP', label: 'Proprietorship', count: kpis.proprietorshipCount },
    { key: 'PARTNERSHIP', label: 'Partnership', count: kpis.partnershipCount },
    { key: 'LLP', label: 'LLP', count: kpis.llpCount },
    { key: 'COMPANY', label: 'Company', count: kpis.companyCount },
    { key: 'TRUST_INSTITUTION', label: 'Trust / Inst.', count: kpis.trustCount },
    { key: 'HNI', label: 'HNI', count: kpis.hniCount },
  ];

  return (
    <div className="space-y-4">
      {/* Top Executive Masthead */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#881337] text-[#fff1f2] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-[#0f2145] dark:text-white">
                CENTRALIZED CLIENT MASTER · SINGLE SOURCE OF TRUTH
              </h2>
              <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 font-semibold">
                · 1:1 Synced Across 9 Statutory Suites
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Create once &amp; synchronize automatically across GST, ITR, TDS, Payroll, Accounting, Audit, Banking, Company Tax &amp; Document Repository
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenDocumentRepository('')}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0f2145] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#881337]" />
            <span>Open Document Repository</span>
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingClient(null);
                setShowRegModal(true);
              }}
              className="px-4 py-2 rounded-lg bg-[#881337] text-white text-xs font-semibold hover:bg-[#6e0f2c] flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Client</span>
            </button>
          )}
        </div>
      </div>

      {/* Firebase Cloud Sync Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          {cloudUser ? <Cloud className="w-4 h-4 text-emerald-600" /> : <CloudOff className="w-4 h-4 text-slate-400" />}
          <div>
            <span className="font-bold text-[#0f2145] dark:text-white">Firebase Cloud Sync: </span>
            {cloudUser ? (
              <span className="text-slate-600 dark:text-slate-300 font-mono">
                {cloudUser.email}
                {cloudSnapshot?.exists
                  ? ` · Rev v${cloudSnapshot.syncRevision} · ${cloudSnapshot.totalClients} clients synced`
                  : ' · Ready for initial push'}
              </span>
            ) : (
              <span className="text-slate-500">Not connected · Sign in with verified Google account for encrypted multi-device sync</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {cloudUser ? (
            <>
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={handleCloudPush}
                className="px-3 py-1.5 rounded bg-[#0f2145] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
                <span>{cloudSyncing ? 'Syncing...' : 'Push Client Master & Repo to Cloud'}</span>
              </button>
              <button
                type="button"
                onClick={() => disconnectPayrollCloudSync()}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() =>
                connectPayrollCloudSync().catch((err: any) =>
                  setCloudError(err?.message || 'Google sign-in failed.')
                )
              }
              className="px-3 py-1.5 rounded bg-[#0f2145] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Connect Google Cloud Sync</span>
            </button>
          )}
        </div>
      </div>

      {cloudError && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between">
          <span>{cloudError}</span>
          <button type="button" onClick={() => setCloudError('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {toastMsg && (
        <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 15 Interactive Practice & Client Master KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {([
          { key: 'ALL', label: '1. Total Clients', value: kpis.totalClients, sub: `${kpis.activeCount} active portfolio`, tone: 'navy', onClick: () => { setKpiFilter('ALL'); setSubTab('directory'); } },
          { key: 'ACTIVE', label: '2. Active Clients', value: kpis.activeCount, sub: '1:1 suite synced', tone: 'emerald', onClick: () => { setKpiFilter((p) => (p === 'ACTIVE' ? 'ALL' : 'ACTIVE')); setSubTab('directory'); } },
          { key: 'INACTIVE', label: '3. Inactive / Closed', value: kpis.inactiveCount, sub: 'Lifecycle hold', tone: 'slate', onClick: () => { setKpiFilter((p) => (p === 'INACTIVE' ? 'ALL' : 'INACTIVE')); setSubTab('directory'); } },
          { key: 'INDIVIDUAL', label: '4. Individuals', value: kpis.individualCount, sub: 'Salaried / Bus / NRI', tone: 'navy', onClick: () => { setKpiFilter((p) => (p === 'INDIVIDUAL' ? 'ALL' : 'INDIVIDUAL')); setSubTab('directory'); } },
          { key: 'HUF', label: '5. HUF Clients', value: kpis.hufCount, sub: 'Karta & Coparceners', tone: 'navy', onClick: () => { setKpiFilter((p) => (p === 'HUF' ? 'ALL' : 'HUF')); setSubTab('directory'); } },
          { key: 'PROPRIETORSHIP', label: '6. Proprietorships', value: kpis.proprietorshipCount, sub: 'Sole Prop entities', tone: 'navy', onClick: () => { setKpiFilter((p) => (p === 'PROPRIETORSHIP' ? 'ALL' : 'PROPRIETORSHIP')); setSubTab('directory'); } },
          { key: 'PARTNERSHIP', label: '7. Partnership Firms', value: kpis.partnershipCount, sub: 'Sec 40(b) entities', tone: 'navy', onClick: () => { setKpiFilter((p) => (p === 'PARTNERSHIP' ? 'ALL' : 'PARTNERSHIP')); setSubTab('directory'); } },
          { key: 'LLP', label: '8. LLPs', value: kpis.llpCount, sub: 'Form 8 / 11 entities', tone: 'navy', onClick: () => { setKpiFilter((p) => (p === 'LLP' ? 'ALL' : 'LLP')); setSubTab('directory'); } },
          { key: 'COMPANY', label: '9. Companies', value: kpis.companyCount, sub: 'Sch III · ITR-6 · ROC', tone: 'navy', onClick: () => { setKpiFilter((p) => (p === 'COMPANY' ? 'ALL' : 'COMPANY')); setSubTab('directory'); } },
          { key: 'TRUST_INSTITUTION', label: '10. Trusts / Inst.', value: kpis.trustCount, sub: '12AB / 80G / Society', tone: 'navy', onClick: () => { setKpiFilter((p) => (p === 'TRUST_INSTITUTION' ? 'ALL' : 'TRUST_INSTITUTION')); setSubTab('directory'); } },
          { key: 'HNI', label: '11. HNI / Wealth', value: kpis.hniCount, sub: 'High priority tier', tone: 'gold', onClick: () => { setKpiFilter((p) => (p === 'HNI' ? 'ALL' : 'HNI')); setSubTab('directory'); } },
          { key: 'PENDING_KYC', label: '12. Pending KYC', value: kpis.pendingKycCount, sub: 'KYC check needed', tone: 'rose', onClick: () => { setKpiFilter((p) => (p === 'PENDING_KYC' ? 'ALL' : 'PENDING_KYC')); setSubTab('directory'); } },
          { key: 'MISSING_DOCS', label: '13. Missing Docs', value: kpis.missingDocsClientCount, sub: 'Mandatory vault gap', tone: 'rose', onClick: () => { setKpiFilter((p) => (p === 'MISSING_DOCS' ? 'ALL' : 'MISSING_DOCS')); setSubTab('directory'); } },
          { key: 'PENDING_CREDS', label: '14. Portal Attention', value: kpis.pendingPortalCredsCount, sub: 'Verify ITD/TRACES login', tone: 'amber', onClick: () => { setKpiFilter((p) => (p === 'PENDING_CREDS' ? 'ALL' : 'PENDING_CREDS')); setSubTab('directory'); } },
          { key: 'GROUPS_SYNC', label: '15. Groups & Sync', value: clientGroups.length, sub: `${syncLogs.filter((l) => l.status !== 'Success').length} sync alerts · ${pendingApprovalsCount} pending`, tone: 'emerald', onClick: () => setSubTab('groups') },
        ] as const).map((card) => {
          const active =
            (card.key === 'GROUPS_SYNC' && subTab === 'groups') ||
            (card.key !== 'GROUPS_SYNC' && kpiFilter === card.key && subTab === 'directory');
          return (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              className={`text-left px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                active
                  ? card.tone === 'rose'
                    ? 'bg-[#881337] text-white border-[#881337]'
                    : card.tone === 'emerald'
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : card.tone === 'amber'
                    ? 'bg-amber-800 text-white border-amber-800'
                    : 'bg-[#0f2145] text-white border-[#0f2145]'
                  : 'bg-white dark:bg-slate-900 border-[#DCE3EC] dark:border-slate-800 hover:border-[#0f2145]'
              }`}
            >
              <div className={`text-[10px] font-bold uppercase tracking-wider truncate ${active ? 'text-slate-200' : 'text-slate-500'}`}>
                {card.label}
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span
                  className={`text-xl font-black font-mono tabular-nums ${
                    active
                      ? 'text-white'
                      : card.tone === 'rose'
                      ? 'text-[#881337] dark:text-rose-300'
                      : card.tone === 'emerald'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : card.tone === 'amber'
                      ? 'text-amber-700 dark:text-amber-300'
                      : card.tone === 'gold'
                      ? 'text-[#B17A27]'
                      : 'text-[#0f2145] dark:text-white'
                  }`}
                >
                  {card.value}
                </span>
                <span className={`text-[10px] truncate ${active ? 'text-slate-200' : 'text-slate-500'}`}>
                  {card.sub}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Constitution Quick-Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 text-[11px]">
        {constitutionStrip.map((c) => {
          const active = kpiFilter === c.key;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                setKpiFilter((prev) => (prev === c.key ? 'ALL' : c.key));
                setSubTab('directory');
              }}
              className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                active
                  ? 'bg-[#0f2145] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {c.label} <span className="font-mono tabular-nums opacity-75">({c.count})</span>
            </button>
          );
        })}
      </div>

      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 rounded-xl p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {subTab !== 'directory' && (
            <button
              type="button"
              onClick={() => setSubTab('directory')}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0f2145] dark:text-[#f5d061] hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Directory</span>
            </button>
          )}
          {[
            { id: 'directory' as const, label: `Client Directory (${filteredClients.length})` },
            { id: 'groups' as const, label: `Client Groups (${clientGroups.length})` },
            { id: 'approvals' as const, label: `Approvals Queue (${pendingApprovalsCount})` },
            { id: 'sync' as const, label: `1:1 Sync & Retry (${syncLogs.length})` },
            { id: 'rbac' as const, label: 'RBAC Matrix (11 Controls)' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                subTab === t.id
                  ? 'bg-[#0f2145] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onUpdateState((prev) => runManualSyncAll(prev, actorName));
            setToastMsg('Manual 1:1 Master Sync executed across all clients, deductors, GSTINs & repositories.');
          }}
          className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0f2145] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Sync Now All</span>
        </button>
      </div>

      {subTab === 'directory' && (
        <div className="space-y-4">
          {/* Search + 6 Filters */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <div className="md:col-span-2 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Client ID, Code, Name, PAN, TAN, GSTIN, Email or Mobile..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <select
                value={constitutionFilter}
                onChange={(e) => setConstitutionFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ALL">All Constitutions (8)</option>
                {CLIENT_CONSTITUTION_CATALOG.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ALL">All Lifecycle Status</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Draft">Drafts Only</option>
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={fyFilter}
                onChange={(e) => setFyFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              >
                <option value="ALL">All Financial Years</option>
                <option value="2026-27">FY 2026-27</option>
                <option value="2025-26">FY 2025-26</option>
                <option value="2024-25">FY 2024-25</option>
              </select>
              <select
                value={managerFilter}
                onChange={(e) => setManagerFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ALL">All Assigned Managers</option>
                {uniqueManagers.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ALL">All Client Groups</option>
                {clientGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.groupName}
                  </option>
                ))}
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ALL">All Priority / Segment</option>
                <option value="HNI">HNI / Wealth Clients</option>
                <option value="Critical">Critical</option>
                <option value="Important">Important</option>
                <option value="Normal">Normal</option>
              </select>
            </div>
          </div>

          {/* Recently Added / Updated Quick Strip */}
          {recentStripClients.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 shrink-0">
                Recent Master Updates:
              </span>
              {recentStripClients.map((rc) => (
                <button
                  key={rc.code}
                  type="button"
                  onClick={() => setDetailClient(rc)}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] shrink-0 hover:border-[#881337] flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="font-mono font-bold text-[#881337] dark:text-rose-300">{rc.clientId}</span>
                  <span className="truncate max-w-[140px]">{rc.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Duplicate Client Detector & Non-Destructive Merger */}
          {duplicateGroups.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Duplicate Client Master Candidates Detected ({duplicateGroups.length})</span>
              </div>
              {duplicateGroups.map((grp, idx) => {
                const primaryClient = grp.clients[0];
                const duplicateCodes = grp.clients.slice(1).map((c) => c.code);
                if (!primaryClient || duplicateCodes.length === 0) return null;
                return (
                  <div key={`${grp.matchKey}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span>
                      Primary <strong className="font-mono">{primaryClient.code}</strong> matches{' '}
                      <strong className="font-mono">{duplicateCodes.join(', ')}</strong> ({grp.reason})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateState((prev) =>
                          duplicateCodes.reduce(
                            (acc, dup) => mergeClientsNonDestructive(acc, primaryClient.code, dup).state,
                            prev
                          )
                        );
                        setToastMsg(`Merged ${duplicateCodes.join(', ')} into canonical client ${primaryClient.code}.`);
                      }}
                      className="px-3 py-1 rounded bg-[#0f2145] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>Non-Destructive Merge</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Paginated Client Master Directory Table (Zero Scrollbars) */}
          {(() => {
            const pageSize = 12;
            const totalPages = Math.max(1, Math.ceil(filteredClients.length / pageSize));
            const safePage = Math.min(directoryPage, totalPages);
            const pagedClients = filteredClients.slice((safePage - 1) * pageSize, safePage * pageSize);
            return (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#0f2145] dark:text-white">
                    Directory Records ({filteredClients.length})
                  </span>
                  {totalPages > 1 && (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setDirectoryPage((p) => Math.max(1, p - 1))}
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        Prev
                      </button>
                      <span className="font-mono">
                        Page {safePage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setDirectoryPage((p) => Math.min(totalPages, p + 1))}
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
                <table className="w-full text-left border-collapse text-xs table-fixed">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="py-2.5 px-3 w-[12%]">Client ID</th>
                      <th className="py-2.5 px-3 w-[23%]">Entity &amp; Constitution</th>
                      <th className="py-2.5 px-3 w-[19%]">PAN / TAN / GSTIN</th>
                      <th className="py-2.5 px-3 w-[18%]">Synced Suites</th>
                      <th className="py-2.5 px-3 w-[13%]">KYC &amp; Docs</th>
                      <th className="py-2.5 px-3 w-[15%] text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pagedClients.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No clients match the current filters.
                        </td>
                      </tr>
                    ) : (
                      pagedClients.map((client) => {
                    const docCount = (state.centralDocuments || []).filter(
                      (d) => d.clientCode === client.code && !d.isArchived
                    ).length;
                    const credCount = portalCreds.filter((cr) => cr.clientCode === client.code).length;
                    const suites = buildSyncedSuiteNames(client);
                    return (
                      <tr
                        key={client.code}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-2.5 px-3 align-top font-mono tabular-nums">
                          <div className="font-bold text-[#881337] dark:text-rose-300">{client.clientId}</div>
                          <div className="text-[11px] text-slate-500">{client.code}</div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <button
                            type="button"
                            onClick={() => setDetailClient(client)}
                            className="font-bold text-slate-900 dark:text-white hover:text-[#881337] text-left flex items-center gap-1.5"
                          >
                            <span>{client.name}</span>
                            {client.isHni && <Sparkles className="w-3.5 h-3.5 text-[#d4af37]" />}
                          </button>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {client.constitutionSubtype || client.constitution} · {client.lifecycleStatus || 'Active'}
                            {client.relationshipMeta?.clientGroupName ? ` · ${client.relationshipMeta.clientGroupName}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono text-[11px] tabular-nums space-y-0.5">
                          <div>PAN: {client.pan || '—'}</div>
                          <div className="text-slate-500">TAN: {client.tan || '—'}</div>
                          <div className="text-slate-500">GST: {client.gstin || '—'}</div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="text-[11px] text-slate-700 dark:text-slate-300 max-w-[220px]">
                            {suites.slice(0, 5).join(' · ')}
                            {suites.length > 5 ? ` · +${suites.length - 5} more` : ''}
                          </div>
                          <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 mt-0.5">
                            {client.syncState || 'Synced'} · {credCount} portals
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-semibold">{client.kycStatus || 'Pending KYC'}</div>
                          <div className="font-mono text-[11px] text-slate-500">{docCount} repo files</div>
                          {(client.pendingApprovalCount || 0) > 0 && (
                            <div className="text-[11px] text-amber-700 font-semibold">
                              {client.pendingApprovalCount} pending review
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailClient(client)}
                              className="px-2 py-1 rounded bg-[#0f2145] text-white text-[11px] font-semibold flex items-center gap-1"
                              title="Open 14-Tab Client 360° View"
                            >
                              <Eye className="w-3 h-3" />
                              <span>360°</span>
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClient(client);
                                  setShowRegModal(true);
                                }}
                                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Edit Client Master"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canViewCreds && (
                              <button
                                type="button"
                                onClick={() => setCredModalClient(client)}
                                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Government Portal Credentials Vault"
                              >
                                <KeyRound className="w-3.5 h-3.5 text-[#881337]" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenDocumentRepository(client.code)}
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Open 18-Folder Document Repository"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const cDocs = (state.centralDocuments || []).filter(
                                  (d) => d.clientCode === client.code && !d.isArchived
                                );
                                if (cDocs.length === 0) {
                                  setToastMsg(`No archived files yet for ${client.name}. Opening Document Repository to upload & share.`);
                                  onOpenDocumentRepository(client.code);
                                  return;
                                }
                                setShareDocsTarget(cDocs);
                              }}
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0f2145] dark:text-sky-300"
                              title={`Share ${docCount} Client Document(s) to Suites`}
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            {canEdit && !client.archived && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateState((prev) =>
                                    syncClientToAllSuites(
                                      prev,
                                      { ...client, archived: true, active: false, lifecycleStatus: 'Inactive' },
                                      actorName,
                                      'Update Sync'
                                    )
                                  )
                                }
                                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-100"
                                title="Archive Client (Safe)"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateState((prev) => ({
                                    ...prev,
                                    clients: (prev.clients || []).filter((x) => x.code !== client.code),
                                  }))
                                }
                                className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                                title="Delete Client"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
            );
          })()}
        </div>
      )}

      {subTab === 'groups' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleCreateGroup}
            className="lg:col-span-5 p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
          >
            <div className="font-bold text-sm text-[#0f2145] dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#881337]" />
              <span>Create Family / Corporate / Director Group</span>
            </div>
            <input
              type="text"
              value={newGroup.groupName}
              onChange={(e) => setNewGroup((g) => ({ ...g, groupName: e.target.value }))}
              placeholder="Group Name (e.g. Horizon Industrial Group)"
              className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={newGroup.groupType}
              onChange={(e) =>
                setNewGroup((g) => ({ ...g, groupType: e.target.value as ClientGroupRecord['groupType'] }))
              }
              className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Corporate Group">Corporate Group (Holding & Subsidiaries)</option>
              <option value="Family Group">Family Group</option>
              <option value="Director / Partner Linked">Director / Partner Linked Entities</option>
              <option value="HUF & Associates">HUF & Associates</option>
            </select>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Primary / Head Entity</label>
              <select
                value={newGroup.headClientCode}
                onChange={(e) => setNewGroup((g) => ({ ...g, headClientCode: e.target.value }))}
                className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {clients.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.clientId} · {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold uppercase text-slate-500">Member Entities ({clients.length})</label>
                {clients.length > 10 && (
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      disabled={groupMemberPage <= 1}
                      onClick={() => setGroupMemberPage((p) => Math.max(1, p - 1))}
                      className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <span className="font-mono">
                      {groupMemberPage}/{Math.max(1, Math.ceil(clients.length / 10))}
                    </span>
                    <button
                      type="button"
                      disabled={groupMemberPage >= Math.max(1, Math.ceil(clients.length / 10))}
                      onClick={() => setGroupMemberPage((p) => Math.min(Math.max(1, Math.ceil(clients.length / 10)), p + 1))}
                      className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded p-2 space-y-1">
                {clients.slice((groupMemberPage - 1) * 10, groupMemberPage * 10).map((c) => (
                  <label key={c.code} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newGroup.memberClientCodes.includes(c.code)}
                      onChange={(e) =>
                        setNewGroup((g) => ({
                          ...g,
                          memberClientCodes: e.target.checked
                            ? [...g.memberClientCodes, c.code]
                            : g.memberClientCodes.filter((x) => x !== c.code),
                        }))
                      }
                    />
                    <span className="font-mono text-[11px]">{c.clientId}</span>
                    <span className="truncate">{c.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded bg-[#881337] text-white font-semibold hover:bg-[#6e0f2c]"
            >
              Save Client Group
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
            {clientGroups.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No Client Groups created yet. Group families, HUFs, holding companies & sister concerns here.
              </div>
            ) : (
              clientGroups.map((g) => (
                <div key={g.id} className="p-4 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-sm text-[#0f2145] dark:text-white">{g.groupName}</div>
                    <div className="text-slate-500 mt-0.5">
                      {g.groupType} · Head: <span className="font-mono">{g.headClientCode}</span> · Members:{' '}
                      <span className="font-mono">{g.memberClientCodes.join(', ')}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateState((prev) => ({
                        ...prev,
                        clientGroups: (prev.clientGroups || []).filter((x) => x.id !== g.id),
                      }))
                    }
                    className="p-1.5 text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'approvals' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {approvals.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              Maker-Checker Approval Queue is empty. Sensitive PAN, GSTIN, Bank & Legal Constitution updates made by non-approver staff appear here for verification.
            </div>
          ) : (
            approvals.map((req) => (
              <div key={req.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-white">
                    <span>{req.clientName}</span>
                    <span className="font-mono text-slate-500">({req.clientCode})</span>
                    <span className="text-[#881337] dark:text-rose-300">· {req.changeCategory}</span>
                    <span className="font-mono text-[11px] text-slate-500">· {req.status}</span>
                  </div>
                  <div className="space-y-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {req.fieldChanges.map((fc, i) => (
                      <div key={i}>
                        {fc.fieldLabel}: {fc.oldValue} {'->'} {fc.newValue}
                      </div>
                    ))}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Requested by {req.requestedBy} ({req.requestedByRole}) on {req.requestedAt.slice(0, 16).replace('T', ' ')}
                    {req.reviewedBy ? ` · Reviewed by ${req.reviewedBy}` : ''}
                  </div>
                </div>

                {req.status === 'Pending Approval' && canApprove && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateState((prev) => approveClientChangeRequest(prev, req.id, actorName));
                        setToastMsg(`Approved ${req.changeCategory} update for ${req.clientName}.`);
                      }}
                      className="px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateState((prev) => rejectClientChangeRequest(prev, req.id, actorName));
                        setToastMsg(`Rejected ${req.changeCategory} update for ${req.clientName}.`);
                      }}
                      className="px-3 py-1.5 rounded bg-rose-700 text-white font-semibold flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'sync' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {syncLogs.length === 0 ? (
            <div className="p-8 text-center text-slate-500">No 1:1 sync history logged yet.</div>
          ) : (
            syncLogs.map((log) => (
              <div key={log.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    {log.clientId} · {log.clientName} ({log.action})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Suites: {log.suitesSynced.join(', ')} · Actor: {log.actor}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono font-bold ${
                      log.status === 'Success' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'
                    }`}
                  >
                    {log.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateState((prev) => retryFailedClientSync(prev, log.clientCode, actorName));
                      setToastMsg(`Re-synced ${log.clientName} across all suites.`);
                    }}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry Sync</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'rbac' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 overflow-hidden text-xs">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <div className="font-bold text-sm text-[#0f2145] dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#881337]" />
                <span>Client Master & Unified Document Repository RBAC Matrix (11 Permission Controls)</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Per-operator overrides can be customized inside User Access Management (Utilities {'->'} Users).
              </p>
            </div>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2.5 px-4">Permission Control</th>
                <th className="py-2.5 px-3 text-center">Admin</th>
                <th className="py-2.5 px-3 text-center">Manager</th>
                <th className="py-2.5 px-3 text-center">Team Leader</th>
                <th className="py-2.5 px-3 text-center">Articles / Staff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {CLIENT_PERMISSION_LABELS.map((perm) => (
                <tr key={perm.key}>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{perm.label}</div>
                    <div className="text-[11px] text-slate-500">{perm.description}</div>
                  </td>
                  {(['Admin', 'Manager', 'Team Leader', 'Articles'] as PayrollRoleCategory[]).map((role) => {
                    const allowed = getDefaultClientPermissions(role)[perm.key];
                    return (
                      <td key={role} className="py-2.5 px-3 text-center">
                        {allowed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 inline-block" />
                        ) : (
                          <Lock className="w-4 h-4 text-slate-400 inline-block" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      {showRegModal && (
        <ClientRegistrationModal
          initialClient={editingClient}
          existingClients={clients}
          deductorCodes={state.deductors}
          clientGroups={clientGroups}
          appUsers={state.appUsers || []}
          currentUser={currentUser}
          fy={fy}
          onClose={() => {
            setShowRegModal(false);
            setEditingClient(null);
          }}
          onSave={handleSaveRegistration}
        />
      )}

      {detailClient && (
        <ClientDetail360View
          client={clients.find((c) => c.code === detailClient.code) || detailClient}
          state={state}
          currentUser={currentUser}
          onClose={() => setDetailClient(null)}
          onEditClient={(cl) => {
            setDetailClient(null);
            setEditingClient(cl);
            setShowRegModal(true);
          }}
          onOpenPortalVault={(cl) => setCredModalClient(cl)}
          onOpenDocumentRepository={(code) => {
            setDetailClient(null);
            onOpenDocumentRepository(code);
          }}
          onUpdateState={onUpdateState}
        />
      )}

      {credModalClient && (
        <ClientPortalCredentialModal
          client={credModalClient}
          credentials={portalCreds}
          currentUser={currentUser}
          canEdit={canEditCreds}
          onClose={() => setCredModalClient(null)}
          onSaveCredential={handleSavePortalCred}
          onDeleteCredential={handleDeletePortalCred}
          onLogAccess={handleLogCredAccess}
        />
      )}

      <ShareDocumentsToSuitesModal
        open={shareDocsTarget.length > 0}
        onClose={() => setShareDocsTarget([])}
        documents={shareDocsTarget}
        state={state}
        actorName={actorName}
        onCommitState={(updater, msg) => {
          onUpdateState(updater);
          if (msg) setToastMsg(msg);
        }}
      />
    </div>
  );
};
