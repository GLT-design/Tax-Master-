import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  CentralDocumentRecord,
  CentralRepoSubfolderCode,
  ClientConstitutionCategory,
  ClientMaster,
  DocumentApprovalStatus,
  DocumentCustomFolderConfig,
  ManagedSuiteId,
} from '../../types';
import { hasClientPermission } from '../../utils/clientRbac';
import {
  isAdminUser,
  isUserAuthorizedForAiDepartment,
  resolveEffectiveAllowedClientCodes,
} from '../../utils/accessGovernanceEngine';
import { DocIntelAgentPanel } from './DocIntelAgentPanel';
import {
  fetchServerVaultBlob,
  getServerVaultDownloadUrl,
  uploadFileToServerVault,
} from '../../utils/fileVaultClient';
import {
  CENTRAL_REPO_CATEGORY_FOLDERS,
  CENTRAL_REPO_SUBFOLDERS,
  MissingDocRequirementCategory,
  analyzeRepositoryDocumentFile,
  appendDocAudit,
  computeAyFromFy,
  computeFileSha256,
  computeMissingDocSummaryForPortfolio,
  evaluateMissingDocumentsForClient,
  formatFileSize,
  getActiveGrantForSuite,
  getShareableSuites,
  getSubfolderMeta,
  inferClientCategoryFolder,
  registerRecognizedUploadIntoState,
  syncSuiteDocToCentralRepo,
} from '../../utils/documentRepositoryEngine';
import { uid } from '../../utils/tds';
import { unpackSuiteFiles } from '../../utils/suiteUploadKit';
import { ShareDocumentsToSuitesModal } from '../shared/ShareDocumentsToSuitesModal';
import { useSuiteBackNavigation } from '../SuiteBackContext';
import { ClientDocumentCompletenessPanel } from '../documents/ClientDocumentCompletenessPanel';

interface MasterDocumentRepositoryWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  initialClientCode?: string;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

const FY_CHOICES = ['2026-27', '2025-26', '2024-25', '2023-24'];

export const MasterDocumentRepositoryWorkspace: React.FC<MasterDocumentRepositoryWorkspaceProps> = ({
  state,
  currentUser,
  initialClientCode,
  onUpdateState,
}) => {
  const activeFy = state.ui?.fy || '2026-27';
  const isAdmin = isAdminUser(currentUser);
  const allowedClientScope = useMemo(
    () => resolveEffectiveAllowedClientCodes(currentUser || null, state),
    [currentUser, state]
  );
  const clients = useMemo(
    () =>
      (state.clients || []).filter((c) => {
        if (c.archived) return false;
        if (allowedClientScope === 'ALL') return true;
        return allowedClientScope.has(String(c.code || '').trim().toUpperCase());
      }),
    [state.clients, allowedClientScope]
  );

  const effectiveInitialClient = initialClientCode || state.ui?.client || '';
  const [selectedCategory, setSelectedCategory] = useState<ClientConstitutionCategory | 'ALL'>('ALL');
  const [selectedClientCode, setSelectedClientCode] = useState<string>(effectiveInitialClient);
  const [selectedSubfolder, setSelectedSubfolder] = useState<CentralRepoSubfolderCode | 'ALL'>('ALL');
  const [selectedFyFilter, setSelectedFyFilter] = useState<string>('ALL');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>(() => {
    const initialClient = effectiveInitialClient
      ? clients.find((c) => c.code === effectiveInitialClient)
      : undefined;
    if (initialClient) {
      return { [inferClientCategoryFolder(initialClient)]: true };
    }
    return {};
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<DocumentApprovalStatus | 'ALL'>('ALL');
  const [activeSubView, setActiveSubView] = useState<'explorer' | 'missing' | 'expiring' | 'audit' | 'doc_intel'>('explorer');
  const canUseDocIntel = Boolean(currentUser && isUserAuthorizedForAiDepartment(currentUser, 'H_DOC_INTEL'));

  useSuiteBackNavigation(
    'repo-client',
    activeSubView === 'explorer' && Boolean(selectedClientCode),
    'All Client Vaults',
    () => {
      setSelectedClientCode('');
      setSelectedSubfolder('ALL');
    }
  );
  useSuiteBackNavigation(
    'repo-subfolder',
    activeSubView === 'explorer' && Boolean(selectedClientCode) && selectedSubfolder !== 'ALL',
    'Client Statutory Folders',
    () => setSelectedSubfolder('ALL')
  );
  useSuiteBackNavigation(
    'repo-subview',
    activeSubView !== 'explorer',
    'Folder Explorer',
    () => setActiveSubView('explorer')
  );
  const [trackerFy, setTrackerFy] = useState<string>(activeFy);
  const [trackerScope, setTrackerScope] = useState<'all' | 'selected'>('all');
  const [trackerCategoryFilter, setTrackerCategoryFilter] = useState<MissingDocRequirementCategory | 'ALL'>('ALL');
  const [trackerStatusFilter, setTrackerStatusFilter] = useState<'ALL' | 'Missing' | 'Present'>('ALL');
  const [trackerSearch, setTrackerSearch] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [docPage, setDocPage] = useState<number>(1);
  const [autoDetectSubfolder, setAutoDetectSubfolder] = useState<boolean>(true);
  const [lastUploadAnalysis, setLastUploadAnalysis] = useState<
    Array<{
      fileName: string;
      status: 'Stored' | 'Duplicate Skipped' | 'Version Updated';
      docType: string;
      subfolderLabel: string;
      fy: string;
      clientName?: string;
      clientCode?: string;
      clientCreated?: boolean;
      pan?: string;
      tan?: string;
      gstin?: string;
      keyMetrics: string[];
      summary: string;
    }>
  >([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [shareModalDocs, setShareModalDocs] = useState<CentralDocumentRecord[]>([]);
  const [sharedSuiteFilter, setSharedSuiteFilter] = useState<ManagedSuiteId | 'ALL'>('ALL');
  const shareableSuites = useMemo(() => getShareableSuites(), []);
  const suiteLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    shareableSuites.forEach((s) => map.set(s.id, s.shortName));
    return map;
  }, [shareableSuites]);

  // Upload & custom folder options
  const [uploadSubfolder, setUploadSubfolder] = useState<CentralRepoSubfolderCode>('01');
  const [uploadFy, setUploadFy] = useState<string>(activeFy);
  const [uploadTags, setUploadTags] = useState<string>('');
  const [uploadExpiry, setUploadExpiry] = useState<string>('');
  const [missingTargetKey, setMissingTargetKey] = useState<string | undefined>(undefined);
  const [customFolderFilter, setCustomFolderFilter] = useState<string>('ALL');
  const [uploadCustomFolderId, setUploadCustomFolderId] = useState<string>('');
  const [showCustomFolderModal, setShowCustomFolderModal] = useState(false);
  const [newCustomFolderName, setNewCustomFolderName] = useState('');

  // Modals
  const [previewDoc, setPreviewDoc] = useState<CentralDocumentRecord | null>(null);
  const [renameDoc, setRenameDoc] = useState<CentralDocumentRecord | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [moveSubfolder, setMoveSubfolder] = useState<CentralRepoSubfolderCode>('01');
  const [moveFy, setMoveFy] = useState<string>(activeFy);
  const [versionDocTarget, setVersionDocTarget] = useState<CentralDocumentRecord | null>(null);
  const [copyDoc, setCopyDoc] = useState<CentralDocumentRecord | null>(null);
  const [copySubfolder, setCopySubfolder] = useState<CentralRepoSubfolderCode>('01');
  const [copyFy, setCopyFy] = useState<string>(activeFy);
  const [copyCustomFolderId, setCopyCustomFolderId] = useState<string>('');
  const [tagEditDoc, setTagEditDoc] = useState<CentralDocumentRecord | null>(null);
  const [tagEditInput, setTagEditInput] = useState<string>('');

  const actorName = currentUser?.name || 'Practice Operator';
  const canUpload = hasClientPermission(currentUser, 'uploadDocuments');
  const canDelete = hasClientPermission(currentUser, 'deleteDocuments');
  const canDownload = hasClientPermission(currentUser, 'downloadDocuments');
  const canApprove = hasClientPermission(currentUser, 'approveClientMasterChanges');
  const canViewAudit = hasClientPermission(currentUser, 'viewClientAuditLogs');

  const selectedClient: ClientMaster | undefined = useMemo(
    () => (selectedClientCode ? clients.find((c) => c.code === selectedClientCode) : undefined),
    [clients, selectedClientCode]
  );

  useEffect(() => {
    if (initialClientCode && initialClientCode !== selectedClientCode) {
      setSelectedClientCode(initialClientCode);
      const cl = clients.find((c) => c.code === initialClientCode);
      if (cl) {
        const folder = inferClientCategoryFolder(cl);
        setExpandedCategories((prev) => ({ ...prev, [folder]: true }));
      }
    }
  }, [initialClientCode, clients]);

  // Auto-reconcile any suite `documents` or synced `documentIntelligenceRecords` not yet indexed in `centralDocuments`
  useEffect(() => {
    const suiteDocs = state.documents || [];
    const existingCentral = state.centralDocuments || [];
    const linkedIds = new Set(existingCentral.map((cd) => cd.linkedLegacyDocId).filter(Boolean));
    const missingSuite = suiteDocs.filter((d) => !linkedIds.has(d.id));
    if (missingSuite.length === 0) return;
    onUpdateState((prev) => {
      let next = prev;
      const curLinked = new Set((prev.centralDocuments || []).map((cd) => cd.linkedLegacyDocId).filter(Boolean));
      for (const doc of prev.documents || []) {
        if (!curLinked.has(doc.id)) {
          next = syncSuiteDocToCentralRepo(next, doc, actorName);
        }
      }
      return next;
    });
  }, [state.documents?.length, state.centralDocuments?.length, state.clients?.length]);

  useEffect(() => {
    setDocPage(1);
    setSelectedDocIds([]);
  }, [selectedClientCode, selectedSubfolder, selectedFyFilter, statusFilter, searchQuery, selectedCategory, sharedSuiteFilter]);

  const centralDocs = useMemo(
    () =>
      (state.centralDocuments || []).filter((d) => {
        if (allowedClientScope === 'ALL') return true;
        return allowedClientScope.has(String(d.clientCode || '').trim().toUpperCase());
      }),
    [state.centralDocuments, allowedClientScope]
  );

  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setPreviewObjectUrl(null);
    if (previewDoc && !previewDoc.localPreviewDataUrl && previewDoc.serverFileId) {
      void fetchServerVaultBlob(previewDoc.serverFileId).then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewObjectUrl(createdUrl);
      });
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [previewDoc]);

  const clientsByCategory = useMemo(() => {
    const map = new Map<ClientConstitutionCategory, ClientMaster[]>();
    CENTRAL_REPO_CATEGORY_FOLDERS.forEach((cat) => map.set(cat.id, []));
    for (const c of clients) {
      const cat = inferClientCategoryFolder(c);
      const list = map.get(cat) || [];
      list.push(c);
      map.set(cat, list);
    }
    return map;
  }, [clients]);

  const customFolders = useMemo(
    () => state.documentCustomFolders || [],
    [state.documentCustomFolders]
  );

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return centralDocs.filter((doc) => {
      if (selectedCategory !== 'ALL' && doc.categoryFolder !== selectedCategory) return false;
      if (selectedClientCode && doc.clientCode !== selectedClientCode) return false;
      if (selectedSubfolder !== 'ALL' && doc.subfolderCode !== selectedSubfolder) return false;
      if (customFolderFilter !== 'ALL' && doc.customFolderId !== customFolderFilter) return false;
      if (selectedFyFilter !== 'ALL' && doc.fy !== selectedFyFilter) return false;
      if (statusFilter !== 'ALL' && doc.approvalStatus !== statusFilter) return false;
      if (
        sharedSuiteFilter !== 'ALL' &&
        !getActiveGrantForSuite(doc, sharedSuiteFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return [
        doc.title,
        doc.fileName,
        doc.clientName,
        doc.clientCode,
        doc.subfolderName,
        doc.customFolderName || '',
        doc.suiteName,
        doc.fy,
        doc.analysisSummary || '',
        doc.remarks || '',
        doc.detectedIdentifiers?.pan || '',
        doc.detectedIdentifiers?.tan || '',
        doc.detectedIdentifiers?.gstin || '',
        doc.detectedIdentifiers?.docType || '',
        ...(doc.tags || []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    centralDocs,
    selectedCategory,
    selectedClientCode,
    selectedSubfolder,
    customFolderFilter,
    selectedFyFilter,
    statusFilter,
    sharedSuiteFilter,
    searchQuery,
  ]);

  const portfolioMissingSummary = useMemo(
    () => computeMissingDocSummaryForPortfolio(clients, centralDocs, activeFy),
    [clients, centralDocs, activeFy]
  );

  const missingCountByClient = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of clients) {
      const items = evaluateMissingDocumentsForClient(c, centralDocs, activeFy);
      map.set(c.code, items.filter((i) => i.mandatory && i.status === 'Missing').length);
    }
    return map;
  }, [clients, centralDocs, activeFy]);

  const selectedClientMissingItems = useMemo(
    () => (selectedClient ? evaluateMissingDocumentsForClient(selectedClient, centralDocs, activeFy) : []),
    [selectedClient, centralDocs, activeFy]
  );

  const missingReport = useMemo(() => {
    const q = trackerSearch.trim().toLowerCase();
    const baseList =
      trackerScope === 'selected' && selectedClient ? [selectedClient] : clients;
    return baseList
      .filter((c) => {
        if (!q) return true;
        return [c.clientId, c.code, c.name, c.pan, c.gstin, c.tan, c.constitution]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .map((c) => {
        const allItems = evaluateMissingDocumentsForClient(c, centralDocs, trackerFy);
        const filteredItems = allItems.filter((item) => {
          if (trackerCategoryFilter !== 'ALL' && item.requirementCategory !== trackerCategoryFilter) return false;
          if (trackerStatusFilter !== 'ALL' && item.status !== trackerStatusFilter) return false;
          return true;
        });
        return {
          client: c,
          allItems,
          items: filteredItems,
        };
      })
      .filter((entry) => entry.items.length > 0);
  }, [
    trackerScope,
    selectedClient,
    clients,
    centralDocs,
    trackerFy,
    trackerCategoryFilter,
    trackerStatusFilter,
    trackerSearch,
  ]);

  const trackerSummary = useMemo(() => {
    const scopedClients = trackerScope === 'selected' && selectedClient ? [selectedClient] : clients;
    return computeMissingDocSummaryForPortfolio(scopedClients, centralDocs, trackerFy);
  }, [trackerScope, selectedClient, clients, centralDocs, trackerFy]);

  const expiringDocs = useMemo(() => {
    const nowMs = Date.now();
    const horizonMs = nowMs + 60 * 24 * 60 * 60 * 1000;
    return centralDocs.filter((d) => {
      if (!d.expiryDate || d.isArchived) return false;
      const t = Date.parse(d.expiryDate);
      return !Number.isNaN(t) && t <= horizonMs;
    });
  }, [centralDocs]);

  const vaultGovernanceSummary = useMemo(() => {
    const nowMs = Date.now();
    const horizonMs = nowMs + 60 * 24 * 60 * 60 * 1000;
    const activeClientCodes = new Set(clients.map((c) => String(c.code || '').trim().toUpperCase()).filter(Boolean));
    const isCodeAllowed = (code?: string) => {
      if (allowedClientScope === 'ALL') return true;
      const c = String(code || '').trim().toUpperCase();
      return Boolean(c) && allowedClientScope.has(c);
    };
    const activeDocs = centralDocs.filter((d) => !d.isArchived);
    const activeFyDocs = activeDocs.filter((d) => d.fy === activeFy || d.fy === 'Permanent');
    const archivedCount = centralDocs.length - activeDocs.length;
    const verifiedCount = activeDocs.filter(
      (d) => d.approvalStatus === 'Approved' || d.documentStatus === 'Verified'
    ).length;
    const rejectedCount = activeDocs.filter(
      (d) => d.approvalStatus === 'Rejected'
    ).length;
    const pendingReviewCount = Math.max(0, activeDocs.length - verifiedCount - rejectedCount);
    const clientsWithDocsCount = new Set(
      activeDocs
        .map((d) => String(d.clientCode || '').trim().toUpperCase())
        .filter((c) => Boolean(c) && activeClientCodes.has(c))
    ).size;
    const clientsWithActiveFyDocsCount = new Set(
      activeFyDocs
        .map((d) => String(d.clientCode || '').trim().toUpperCase())
        .filter((c) => Boolean(c) && activeClientCodes.has(c))
    ).size;
    const selectedClientActiveCount = selectedClientCode
      ? activeDocs.filter((d) => d.clientCode === selectedClientCode).length
      : activeDocs.length;
    const dscExpiringCount = (state.dscTokens || []).filter((t) => {
      if (!isCodeAllowed(t.code) || !t.expiryDate) return false;
      const ts = Date.parse(t.expiryDate);
      return !Number.isNaN(ts) && ts <= horizonMs;
    }).length;
    const storedNoticesCount =
      (state.notices || []).filter((n) => isCodeAllowed(n.code)).length +
      (state.gstNotices || []).filter((n) => isCodeAllowed(n.code)).length +
      (state.itNotices || []).filter((n) => isCodeAllowed(n.code)).length;
    const activityLogCount = (state.documentAuditLogs || []).filter(
      (l) => !l.clientCode || isCodeAllowed(l.clientCode)
    ).length;

    return {
      totalCentralDocs: activeDocs.length,
      activeFyDocsCount: activeFyDocs.length,
      totalIndexedAll: centralDocs.length,
      archivedCount,
      verifiedCount,
      pendingReviewCount,
      rejectedCount,
      clientsWithDocsCount,
      clientsWithActiveFyDocsCount,
      selectedClientActiveCount,
      expiryAlertsTotal: expiringDocs.length + dscExpiringCount,
      dscExpiringCount,
      storedNoticesCount,
      activityLogCount,
    };
  }, [
    allowedClientScope,
    activeFy,
    clients,
    centralDocs,
    selectedClientCode,
    expiringDocs.length,
    state.documentAuditLogs,
    state.dscTokens,
    state.gstNotices,
    state.itNotices,
    state.notices,
  ]);

  const ingestFiles = async (
    files: File[],
    overrideSubfolder?: CentralRepoSubfolderCode,
    overrideFy?: string,
    trackerKey?: string
  ) => {
    setErrorBanner('');
    setStatusBanner('');
    if (!canUpload) {
      setErrorBanner('Upload restricted: Your role lacks Upload Documents permission.');
      return;
    }

    let added = 0;
    let duplicatesSkipped = 0;
    let autoCreatedClients = 0;
    let lastResolvedClientCode = selectedClient?.code || '';
    const batchAnalysis: Array<{
      fileName: string;
      status: 'Stored' | 'Duplicate Skipped' | 'Version Updated';
      docType: string;
      subfolderLabel: string;
      fy: string;
      clientName?: string;
      clientCode?: string;
      clientCreated?: boolean;
      pan?: string;
      tan?: string;
      gstin?: string;
      keyMetrics: string[];
      summary: string;
    }> = [];

    let activeVersionTarget = versionDocTarget;
    if (activeVersionTarget) {
      setVersionDocTarget(null);
    }

    const { items: unpackedItems, skipped } = await unpackSuiteFiles(files, {
      unpackZip: !activeVersionTarget,
    });
    if (skipped.length > 0) {
      setErrorBanner(
        `Skipped ${skipped.length} file(s): ${skipped.map((s) => `${s.fileName} (${s.reason})`).join('; ')}`
      );
    }
    const vaultNotes: string[] = [];
    let rollingPreviewState: AppState = state;
    const manualTags = uploadTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const chosenCustomFolder = uploadCustomFolderId
      ? customFolders.find((cf) => cf.id === uploadCustomFolderId)
      : undefined;

    for (const item of unpackedItems) {
      const file = item.file;
      const bytes = item.bytes;
      const sha256Hash = item.sha256Hash || (await computeFileSha256(bytes));
      const effectiveFileName = item.originalFileName || file.name;
      const mimeType = item.mimeType || file.type || 'application/octet-stream';

      const preAnalysis = analyzeRepositoryDocumentFile({
        fileName: effectiveFileName,
        mimeType,
        bytes,
        defaultFy: overrideFy || uploadFy || activeFy,
      });

      const explicitSubfolder =
        overrideSubfolder ||
        (!activeVersionTarget && !autoDetectSubfolder ? uploadSubfolder : undefined);
      const effectiveSubCode: CentralRepoSubfolderCode =
        explicitSubfolder || preAnalysis.suggestedSubfolder || uploadSubfolder;
      const sfMeta = getSubfolderMeta(effectiveSubCode);
      const fyHint = sfMeta.hasFySubfolders
        ? overrideFy ||
          (autoDetectSubfolder && preAnalysis.suggestedFy !== 'Permanent'
            ? preAnalysis.suggestedFy
            : uploadFy || activeFy)
        : 'Permanent';

      let previewDataUrl: string | undefined;
      if (file.size <= 1_800_000) {
        previewDataUrl = await new Promise<string | undefined>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(file);
        });
      }

      const replaceTargetForItem = activeVersionTarget;
      if (activeVersionTarget) {
        activeVersionTarget = null;
      }

      // Preview outcome synchronously to obtain resolved client code & status
      const previewOutcome = registerRecognizedUploadIntoState(rollingPreviewState, {
        fileName: effectiveFileName,
        mimeType,
        bytes,
        fileSizeBytes: file.size,
        sha256Hash,
        localPreviewDataUrl: previewDataUrl,
        originSuiteId: 'utilities',
        sourceUploader: 'Master Document Repository',
        clientCodeHint: selectedClient?.code,
        fyHint,
        overrideSubfolder: explicitSubfolder,
        tags: manualTags,
        trackerKey,
        replaceDocId: replaceTargetForItem?.id,
        actorName,
        actorUserId: currentUser?.id,
      });
      rollingPreviewState = previewOutcome.nextState;
      lastResolvedClientCode = previewOutcome.resolvedClient.code;
      if (previewOutcome.clientCreated) {
        autoCreatedClients += 1;
      }

      if (previewOutcome.status === 'Duplicate Skipped') {
        duplicatesSkipped += 1;
        batchAnalysis.push({
          fileName: effectiveFileName,
          status: 'Duplicate Skipped',
          docType: previewOutcome.analysis.detectedDocType,
          subfolderLabel: sfMeta.fullLabel,
          fy: previewOutcome.record.fy,
          clientName: previewOutcome.resolvedClient.name,
          clientCode: previewOutcome.resolvedClient.code,
          clientCreated: previewOutcome.clientCreated,
          pan: previewOutcome.analysis.detectedPan,
          tan: previewOutcome.analysis.detectedTan,
          gstin: previewOutcome.analysis.detectedGstin,
          keyMetrics: previewOutcome.analysis.keyMetrics,
          summary: `Duplicate SHA-256 prevented (${previewOutcome.analysis.summary})`,
        });
        continue;
      }

      let serverFileId: string | undefined;
      try {
        const vaultRes = await uploadFileToServerVault({
          fileName: effectiveFileName,
          mimeType,
          bytes,
          suite: sfMeta.defaultSuite,
          clientCode: previewOutcome.resolvedClient.code,
          fy: previewOutcome.record.fy,
          replaceFileId: replaceTargetForItem?.serverFileId,
        });
        if (vaultRes.ok) {
          serverFileId = vaultRes.meta?.fileId;
        } else {
          vaultNotes.push(`${effectiveFileName}: ${vaultRes.error || 'Vault offline'}`);
        }
      } catch (err: any) {
        vaultNotes.push(`${effectiveFileName}: ${err?.message || 'Vault unreachable'}`);
      }

      onUpdateState((prev) => {
        const outcome = registerRecognizedUploadIntoState(prev, {
          fileName: effectiveFileName,
          mimeType,
          bytes,
          fileSizeBytes: file.size,
          sha256Hash,
          serverFileId,
          localPreviewDataUrl: previewDataUrl,
          originSuiteId: 'utilities',
          sourceUploader: 'Master Document Repository',
          clientCodeHint: selectedClient?.code,
          fyHint,
          overrideSubfolder: explicitSubfolder,
          tags: manualTags,
          trackerKey,
          replaceDocId: replaceTargetForItem?.id,
          actorName,
          actorUserId: currentUser?.id,
        });
        let nextState = outcome.nextState;
        if (chosenCustomFolder && outcome.record) {
          nextState = {
            ...nextState,
            centralDocuments: (nextState.centralDocuments || []).map((d) =>
              d.id === outcome.record.id
                ? {
                    ...d,
                    customFolderId: chosenCustomFolder.id,
                    customFolderName: chosenCustomFolder.name,
                  }
                : d
            ),
          };
        }
        return nextState;
      });

      added += 1;
      batchAnalysis.push({
        fileName: effectiveFileName,
        status: previewOutcome.status,
        docType: previewOutcome.analysis.detectedDocType,
        subfolderLabel: chosenCustomFolder
          ? `${previewOutcome.record.subfolderName} / ${chosenCustomFolder.name}`
          : previewOutcome.record.subfolderName,
        fy: previewOutcome.record.fy,
        clientName: previewOutcome.resolvedClient.name,
        clientCode: previewOutcome.resolvedClient.code,
        clientCreated: previewOutcome.clientCreated,
        pan: previewOutcome.analysis.detectedPan,
        tan: previewOutcome.analysis.detectedTan,
        gstin: previewOutcome.analysis.detectedGstin,
        keyMetrics: previewOutcome.analysis.keyMetrics,
        summary: previewOutcome.analysis.summary,
      });
    }

    setLastUploadAnalysis(batchAnalysis);
    setMissingTargetKey(undefined);
    if (!selectedClient && lastResolvedClientCode && added > 0) {
      setSelectedClientCode(lastResolvedClientCode);
    }
    if (added > 0 || duplicatesSkipped > 0) {
      setStatusBanner(
        `Analyzed & processed ${unpackedItems.length} file(s): ${added} stored${
          autoCreatedClients > 0 ? `, ${autoCreatedClients} new client(s) auto-created in Client Master` : ''
        }${duplicatesSkipped > 0 ? `, ${duplicatesSkipped} duplicate SHA-256 prevented` : ''}.${
          vaultNotes.length > 0 ? ` Vault notice: ${vaultNotes.slice(0, 2).join('; ')}` : ''
        }`
      );
    }
  };

  const handleBulkZipExport = async () => {
    if (!canDownload) {
      setErrorBanner('Export blocked: Download Documents permission required.');
      return;
    }
    const docsToExport = filteredDocs;
    if (docsToExport.length === 0) {
      setErrorBanner('No matching documents in current filter to bundle into ZIP.');
      return;
    }
    const zip = new JSZip();
    const manifest: string[] = [
      `TaxMaster Pro Master Document Repository Export`,
      `Generated: ${new Date().toISOString()}`,
      `Client Scope: ${selectedClient ? `${selectedClient.clientId} - ${selectedClient.name}` : 'Practice-Wide'}`,
      `Total Files: ${docsToExport.length}`,
      '------------------------------------------------------------',
    ];

    for (const d of docsToExport) {
      const catMeta = CENTRAL_REPO_CATEGORY_FOLDERS.find((c) => c.id === d.categoryFolder);
      const baseFolder = `${catMeta?.folderName || d.categoryFolder}/${d.clientId} - ${d.clientName}/${d.subfolderName}${
        d.fy !== 'Permanent' ? `/FY ${d.fy}` : ''
      }`;
      manifest.push(`${baseFolder}/${d.fileName} | v${d.versionNumber} | ${d.approvalStatus} | SHA256:${d.sha256Hash.slice(0, 12)}`);
      if (d.localPreviewDataUrl && d.localPreviewDataUrl.includes(',')) {
        const b64 = d.localPreviewDataUrl.split(',')[1];
        zip.file(`${baseFolder}/${d.fileName}`, b64, { base64: true });
      } else if (d.serverFileId) {
        const blob = await fetchServerVaultBlob(d.serverFileId);
        if (blob) {
          zip.file(`${baseFolder}/${d.fileName}`, await blob.arrayBuffer());
        } else {
          zip.file(
            `${baseFolder}/${d.fileName}.meta.txt`,
            `Title: ${d.title}\nClient: ${d.clientName} (${d.clientCode})\nFolder: ${d.subfolderName}\nFY: ${d.fy}\nStatus: ${d.approvalStatus}\nSHA-256: ${d.sha256Hash}\n`
          );
        }
      } else {
        zip.file(
          `${baseFolder}/${d.fileName}.meta.txt`,
          `Title: ${d.title}\nClient: ${d.clientName} (${d.clientCode})\nFolder: ${d.subfolderName}\nFY: ${d.fy}\nStatus: ${d.approvalStatus}\nSHA-256: ${d.sha256Hash}\n`
        );
      }
    }
    zip.file('REPOSITORY_MANIFEST.txt', manifest.join('\n'));
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TaxMaster_Repo_${selectedClient?.clientId || 'All'}_${activeFy}.zip`;
    a.click();
    URL.revokeObjectURL(url);

    onUpdateState((prev) => ({
      ...prev,
      documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
        documentId: 'bulk-zip',
        clientId: selectedClient?.clientId || 'ALL',
        clientCode: selectedClient?.code || 'ALL',
        fileName: a.download,
        action: 'Bulk Exported',
        actor: actorName,
        details: `Exported ${docsToExport.length} documents into structured ZIP archive`,
      }),
    }));
    setStatusBanner(`Exported ${docsToExport.length} document(s) into ${a.download}.`);
  };

  const handleVerifyOrStatus = (doc: CentralDocumentRecord, nextStatus: DocumentApprovalStatus) => {
    const isArch = nextStatus === 'Archived';
    onUpdateState((prev) => ({
      ...prev,
      centralDocuments: (prev.centralDocuments || []).map((d) =>
        d.id === doc.id
          ? {
              ...d,
              approvalStatus: nextStatus,
              documentStatus: nextStatus === 'Approved' ? 'Verified' : nextStatus === 'Archived' ? 'Archived' : d.documentStatus,
              reviewedBy: actorName,
              isArchived: isArch,
              subfolderCode: isArch ? '18' : d.subfolderCode,
              subfolderName: isArch ? getSubfolderMeta('18').fullLabel : d.subfolderName,
              updatedAt: new Date().toISOString(),
            }
          : d
      ),
      documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
        documentId: doc.id,
        clientId: doc.clientId,
        clientCode: doc.clientCode,
        fileName: doc.fileName,
        action: nextStatus === 'Approved' ? 'Verified' : nextStatus === 'Archived' ? 'Archived' : 'Rejected',
        actor: actorName,
        details: `Updated approval status to ${nextStatus}`,
      }),
    }));
  };

  const handleRenameMoveSave = () => {
    if (!renameDoc) return;
    const meta = getSubfolderMeta(moveSubfolder);
    const fyVal = meta.hasFySubfolders ? moveFy : 'Permanent';
    onUpdateState((prev) => ({
      ...prev,
      centralDocuments: (prev.centralDocuments || []).map((d) =>
        d.id === renameDoc.id
          ? {
              ...d,
              title: renameTitle.trim() || d.title,
              subfolderCode: moveSubfolder,
              subfolderName: meta.fullLabel,
              fy: fyVal,
              ay: fyVal === 'Permanent' ? 'Permanent' : computeAyFromFy(fyVal),
              isArchived: moveSubfolder === '18',
              updatedAt: new Date().toISOString(),
            }
          : d
      ),
      documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
        documentId: renameDoc.id,
        clientId: renameDoc.clientId,
        clientCode: renameDoc.clientCode,
        fileName: renameDoc.fileName,
        action: renameDoc.subfolderCode !== moveSubfolder ? 'Moved' : 'Renamed',
        actor: actorName,
        details: `Title: "${renameTitle.trim() || renameDoc.title}" -> ${meta.fullLabel} (${fyVal})`,
      }),
    }));
    setRenameDoc(null);
  };

  const handleRestoreArchived = (doc: CentralDocumentRecord, targetSub: CentralRepoSubfolderCode = '17') => {
    const meta = getSubfolderMeta(targetSub);
    onUpdateState((prev) => ({
      ...prev,
      centralDocuments: (prev.centralDocuments || []).map((d) =>
        d.id === doc.id
          ? {
              ...d,
              isArchived: false,
              approvalStatus: 'Pending Review',
              documentStatus: 'Pending Review',
              subfolderCode: targetSub,
              subfolderName: meta.fullLabel,
              updatedAt: new Date().toISOString(),
            }
          : d
      ),
      documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
        documentId: doc.id,
        clientId: doc.clientId,
        clientCode: doc.clientCode,
        fileName: doc.fileName,
        action: 'Restored',
        actor: actorName,
        details: `Restored from Archive to ${meta.fullLabel}`,
      }),
    }));
    setStatusBanner(`Restored ${doc.fileName} to ${meta.fullLabel}.`);
  };

  const handleCopySave = () => {
    if (!copyDoc) return;
    const meta = getSubfolderMeta(copySubfolder);
    const fyVal = meta.hasFySubfolders ? copyFy : 'Permanent';
    const customF = copyCustomFolderId ? customFolders.find((cf) => cf.id === copyCustomFolderId) : undefined;
    const clonedDoc: CentralDocumentRecord = {
      ...copyDoc,
      id: `cdoc-${uid()}`,
      subfolderCode: copySubfolder,
      subfolderName: meta.fullLabel,
      fy: fyVal,
      ay: fyVal === 'Permanent' ? 'Permanent' : computeAyFromFy(fyVal),
      isArchived: copySubfolder === '18',
      customFolderId: customF?.id,
      customFolderName: customF?.name,
      uploadDate: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString(),
    };
    onUpdateState((prev) => ({
      ...prev,
      centralDocuments: [clonedDoc, ...(prev.centralDocuments || [])],
      documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
        documentId: clonedDoc.id,
        clientId: copyDoc.clientId,
        clientCode: copyDoc.clientCode,
        fileName: copyDoc.fileName,
        action: 'Copied',
        actor: actorName,
        details: `Copied from ${copyDoc.subfolderName} to ${meta.fullLabel}${customF ? ` / ${customF.name}` : ''} (${fyVal})`,
      }),
    }));
    setStatusBanner(`Copied ${copyDoc.fileName} into ${meta.fullLabel}${customF ? ` / ${customF.name}` : ''}.`);
    setCopyDoc(null);
  };

  const handleTagEditSave = () => {
    if (!tagEditDoc) return;
    const parsedTags = Array.from(
      new Set(
        tagEditInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      )
    );
    onUpdateState((prev) => ({
      ...prev,
      centralDocuments: (prev.centralDocuments || []).map((d) =>
        d.id === tagEditDoc.id ? { ...d, tags: parsedTags, updatedAt: new Date().toISOString() } : d
      ),
      documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
        documentId: tagEditDoc.id,
        clientId: tagEditDoc.clientId,
        clientCode: tagEditDoc.clientCode,
        fileName: tagEditDoc.fileName,
        action: 'Tagged',
        actor: actorName,
        details: `Updated tags: ${parsedTags.length > 0 ? parsedTags.join(', ') : '(cleared)'}`,
      }),
    }));
    setTagEditDoc(null);
  };

  const handleCreateCustomFolder = () => {
    if (!isAdmin) return;
    const trimmed = newCustomFolderName.trim();
    if (!trimmed) return;
    if (customFolders.some((f) => f.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorBanner(`Custom folder "${trimmed}" already exists.`);
      return;
    }
    const newFolder: DocumentCustomFolderConfig = {
      id: `cfolder-${uid()}`,
      name: trimmed,
      createdBy: actorName,
      createdAt: new Date().toISOString(),
    };
    onUpdateState((prev) => ({
      ...prev,
      documentCustomFolders: [...(prev.documentCustomFolders || []), newFolder],
    }));
    setNewCustomFolderName('');
    setShowCustomFolderModal(false);
    setStatusBanner(`Created Admin custom folder "${trimmed}".`);
  };

  const handleDeleteCustomFolder = (folderId: string) => {
    if (!isAdmin) return;
    onUpdateState((prev) => ({
      ...prev,
      documentCustomFolders: (prev.documentCustomFolders || []).filter((f) => f.id !== folderId),
    }));
    if (customFolderFilter === folderId) setCustomFolderFilter('ALL');
    if (uploadCustomFolderId === folderId) setUploadCustomFolderId('');
  };

  return (
    <div className="space-y-4">
      {/* Module Header */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0f2145] text-[#d4af37] flex items-center justify-center">
            <FolderTree className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0f2145] dark:text-white">
              MASTER DATA & DOCUMENT REPOSITORY
            </h2>
            <p className="text-xs text-slate-500">
              Standardized 8 Category Folders · 18 Statutory Subfolders · Financial Year Versioning · SHA-256 Deduplication
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] font-mono">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200">
                <Cloud className="w-3 h-3" /> Firebase Cloud Sync: Active
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                  state.microsoft365State?.accountConnected
                    ? 'border-sky-200 bg-sky-50 text-sky-800 dark:bg-sky-950/30 dark:border-sky-800 dark:text-sky-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Cloud className="w-3 h-3" />
                OneDrive ({state.microsoft365State?.oneDriveRootFolder || '/TaxMasterPro'}):{' '}
                {state.microsoft365State?.accountConnected ? 'Connected' : 'Ready to Connect'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300">
                Server Vault: {centralDocs.filter((d) => Boolean(d.serverFileId)).length}/{centralDocs.length} Linked
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['explorer', 'missing', 'expiring', 'audit'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveSubView(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeSubView === tab
                  ? 'bg-[#881337] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab === 'explorer' && `Folder Explorer (${centralDocs.length})`}
              {tab === 'missing' && (
                <>
                  <span>Missing Document Tracker</span>
                  {portfolioMissingSummary.totalPendingMandatory > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] font-bold uppercase tracking-wide ${
                        activeSubView === 'missing'
                          ? 'bg-white text-[#881337]'
                          : 'bg-rose-100 dark:bg-rose-950/70 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700'
                      }`}
                    >
                      Pending · {portfolioMissingSummary.totalPendingMandatory}
                    </span>
                  )}
                </>
              )}
              {tab === 'expiring' && `Expiry Alerts (${expiringDocs.length})`}
              {tab === 'audit' && 'Document Audit Trail'}
            </button>
          ))}
          {canUseDocIntel && (
            <button
              type="button"
              onClick={() => setActiveSubView('doc_intel')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeSubView === 'doc_intel'
                  ? 'bg-[#881337] text-white'
                  : 'bg-[#fff1f2] dark:bg-[#881337]/25 text-[#881337] dark:text-rose-200 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-[#881337]/40'
              }`}
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              <span>AI Doc Intel · Dept H</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleBulkZipExport}
            className="px-3 py-1.5 rounded-md bg-[#0f2145] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#1a346b]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Bulk ZIP Export</span>
          </button>
        </div>
      </div>

      {/* Amber Gold (#B17A27 / #E5C88C) Client Document Vault Governance Summary */}
      <div className="rounded-xl border border-[#E5C88C] dark:border-amber-700/60 border-t-[3px] border-t-[#B17A27] bg-[#FCF7EC] dark:bg-[#1e170b] p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 bg-[#B17A27]">
              <FolderOpen className="w-4 h-4" />
            </span>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#754F14] dark:text-amber-300">
                CLIENT DOCUMENT VAULT GOVERNANCE SUMMARY
              </div>
              <div className="text-[11px] text-[#8F611D] dark:text-amber-400/80">
                Amber Gold Vault Identity · Centralized 18-Folder Statutory Evidence &amp; DSC Alerts
              </div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md text-[10.5px] font-bold font-mono bg-[#F9EFD8] dark:bg-amber-950/60 text-[#754F14] dark:text-amber-200 border border-[#E5C88C] dark:border-amber-700/60">
            FY {activeFy}: {vaultGovernanceSummary.activeFyDocsCount} doc(s) · All FYs: {vaultGovernanceSummary.totalCentralDocs} · {clients.length} Client Vault(s) ({vaultGovernanceSummary.clientsWithDocsCount} populated)
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-[#E5C88C] dark:border-amber-800/50 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Central Docs
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-[#754F14] dark:text-amber-300 mt-0.5">
              {vaultGovernanceSummary.totalCentralDocs}
              {selectedClientCode && (
                <span className="ml-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                  ({vaultGovernanceSummary.selectedClientActiveCount} in {selectedClientCode})
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {vaultGovernanceSummary.activeFyDocsCount} in FY {activeFy} · {vaultGovernanceSummary.archivedCount} archived
            </div>
          </div>

          <div className="rounded-lg bg-white dark:bg-slate-900 border border-[#E5C88C] dark:border-amber-800/50 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Verified / Pending
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-[#102B60] dark:text-slate-100 mt-0.5">
              {vaultGovernanceSummary.verifiedCount}{' '}
              <span className="text-xs font-bold text-[#B17A27] dark:text-amber-400">
                / {vaultGovernanceSummary.pendingReviewCount}
              </span>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              Approved vs Pending Review{vaultGovernanceSummary.rejectedCount > 0 ? ` · ${vaultGovernanceSummary.rejectedCount} rejected` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveSubView('expiring')}
            className="text-left rounded-lg bg-white dark:bg-slate-900 border border-[#E5C88C] dark:border-amber-800/50 hover:border-[#B17A27] px-3 py-2 transition cursor-pointer"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Expiry &amp; DSC Alerts
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-[#B17A27] dark:text-amber-400 mt-0.5">
              {vaultGovernanceSummary.expiryAlertsTotal}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {expiringDocs.length} docs · {vaultGovernanceSummary.dscExpiringCount} DSCs ≤60d
            </div>
          </button>

          <div className="rounded-lg bg-white dark:bg-slate-900 border border-[#E5C88C] dark:border-amber-800/50 px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Stored Notices
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-[#963D59] dark:text-rose-400 mt-0.5">
              {vaultGovernanceSummary.storedNoticesCount}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">TDS · GST · Income Tax</div>
          </div>

          <button
            type="button"
            onClick={() => setActiveSubView('audit')}
            className="text-left rounded-lg bg-white dark:bg-slate-900 border border-[#E5C88C] dark:border-amber-800/50 hover:border-[#B17A27] px-3 py-2 transition cursor-pointer"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Activity Log Count
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-[#102B60] dark:text-slate-100 mt-0.5">
              {vaultGovernanceSummary.activityLogCount}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Immutable vault events</div>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {errorBanner && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-700 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeSubView !== 'explorer' && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setActiveSubView('explorer')}
            className="inline-flex items-center gap-1.5 font-semibold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Folder Explorer</span>
          </button>
          <span className="font-mono text-slate-500">
            {activeSubView === 'missing'
              ? 'Missing Document Tracker'
              : activeSubView === 'expiring'
              ? 'Expiry Alerts'
              : activeSubView === 'audit'
              ? 'Document Audit Trail'
              : 'AI Doc Intel'}
          </span>
        </div>
      )}

      {activeSubView === 'explorer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Client Folder Hierarchy — Category Folders & Client Nodes ONLY (No nested subfolder/doc clutter) */}
          <div className="lg:col-span-4 xl:col-span-3 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between px-1 pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-xs font-bold text-[#0f2145] dark:text-white uppercase tracking-wide">
                  Client Folder Hierarchy
                </span>
                <div className="text-[10.5px] text-slate-500">Click a client to view vault &amp; 18 subfolders</div>
              </div>
              {selectedClientCode && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('ALL');
                    setSelectedClientCode('');
                    setSelectedSubfolder('ALL');
                  }}
                  className="text-[11px] font-semibold text-[#881337] dark:text-rose-300 hover:underline shrink-0 cursor-pointer"
                >
                  All Vaults
                </button>
              )}
            </div>

            {CENTRAL_REPO_CATEGORY_FOLDERS.map((cat) => {
              const catClients = clientsByCategory.get(cat.id) || [];
              const expanded = Boolean(expandedCategories[cat.id]);
              return (
                <div key={cat.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedCategories((p) => ({ ...p, [cat.id]: !p[cat.id] }));
                      setSelectedCategory(cat.id);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      selectedCategory === cat.id
                        ? 'bg-[#fff1f2] dark:bg-[#881337]/30 text-[#881337] dark:text-rose-200 border border-rose-200/80 dark:border-rose-800'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      {expanded ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                      <Folder className="w-3.5 h-3.5 text-[#d4af37] shrink-0" />
                      <span className="truncate">{cat.folderName}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">{catClients.length}</span>
                  </button>

                  {expanded && catClients.length > 0 && (
                    <div className="pl-3 space-y-1 border-l border-slate-200 dark:border-slate-800 ml-3">
                      {catClients.map((cl) => {
                        const isClSelected = selectedClientCode === cl.code;
                        const clCount = centralDocs.filter((d) => d.clientCode === cl.code && !d.isArchived).length;
                        const clPending = missingCountByClient.get(cl.code) || 0;
                        return (
                          <button
                            key={cl.code}
                            type="button"
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setSelectedClientCode(cl.code);
                              setSelectedSubfolder('ALL');
                            }}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] gap-1.5 transition-colors cursor-pointer ${
                              isClSelected
                                ? 'bg-[#0f2145] text-white font-semibold'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="truncate text-left">
                              <span className="font-mono">{cl.clientId}</span> · {cl.name}
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                              {clPending > 0 && (
                                <span
                                  title={`${clPending} pending mandatory document(s)`}
                                  className={`text-[10px] font-bold ${
                                    isClSelected ? 'text-amber-300' : 'text-[#881337] dark:text-rose-300'
                                  }`}
                                >
                                  {clPending}!
                                </span>
                              )}
                              <span className="opacity-80">{clCount}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right Dashboard — Client Vault Selector Grid or Selected Client 18-Subfolder Vault */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-4">
            {!selectedClient ? (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-bold text-[#0f2145] dark:text-white">
                      Client Document Vaults ({clients.filter((c) => selectedCategory === 'ALL' || inferClientCategoryFolder(c) === selectedCategory).length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Click any client vault card below or select from the left Client Folder Hierarchy to open their 18 statutory subfolders, smart file analyzer, and indexed archive.
                    </p>
                  </div>
                  <div className="relative min-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter client vaults by name, PAN, ID..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>

                {canUpload && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setDragOver(false);
                      const files = Array.from(e.dataTransfer.files || []);
                      if (files.length > 0) await ingestFiles(files);
                    }}
                    className={`p-3.5 rounded-xl border-2 border-dashed flex flex-wrap items-center justify-between gap-3 transition-colors ${
                      dragOver
                        ? 'border-[#881337] bg-[#fff1f2] dark:bg-[#881337]/20'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#0f2145] dark:text-white">
                        <Sparkles className="w-4 h-4 text-[#881337]" />
                        <span>Universal Zero-Preselection Upload (Auto-Recognize Client, PAN/TAN/GSTIN &amp; Archive)</span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Drop any ITR JSON, AIS/26AS, GST JSON, Bank CSV, TDS FVU/CONSO or KYC PDF here — automatically matches or creates the Client Master record &amp; files into the 18 statutory folders.
                      </p>
                    </div>
                    <label className="px-3.5 py-2 rounded-lg bg-[#881337] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-[#6e0f2c] shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload &amp; Auto-Recognize Files</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={async (e) => {
                          const files = Array.from(e.target.files || []);
                          if (files.length > 0) await ingestFiles(files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                )}

                {clients.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No active clients created yet. Create a client in Centralized Client Master to provision their 18-folder repository vault.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {clients
                      .filter((c) => {
                        if (selectedCategory !== 'ALL' && inferClientCategoryFolder(c) !== selectedCategory) return false;
                        const q = searchQuery.trim().toLowerCase();
                        if (!q) return true;
                        return [c.clientId, c.code, c.name, c.pan, c.gstin].filter(Boolean).join(' ').toLowerCase().includes(q);
                      })
                      .map((cl) => {
                        const clDocs = centralDocs.filter((d) => d.clientCode === cl.code && !d.isArchived);
                        const clPending = missingCountByClient.get(cl.code) || 0;
                        const catMeta = CENTRAL_REPO_CATEGORY_FOLDERS.find((f) => f.id === inferClientCategoryFolder(cl));
                        return (
                          <button
                            key={cl.code}
                            type="button"
                            onClick={() => {
                              setSelectedCategory(inferClientCategoryFolder(cl));
                              setSelectedClientCode(cl.code);
                              setSelectedSubfolder('ALL');
                            }}
                            className="text-left p-3.5 rounded-xl border border-[#DCE3EC] dark:border-slate-800 hover:border-[#0f2145] dark:hover:border-amber-400 bg-slate-50/50 dark:bg-slate-950/30 transition cursor-pointer space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-mono text-[11px] font-bold text-[#881337] dark:text-rose-300">
                                  {cl.clientId} · {catMeta?.shortLabel || cl.category}
                                </div>
                                <div className="font-bold text-xs text-slate-900 dark:text-white truncate mt-0.5">
                                  {cl.name}
                                </div>
                              </div>
                              <FolderOpen className="w-4 h-4 text-[#B17A27] shrink-0" />
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              {cl.pan ? `PAN ${cl.pan}` : 'PAN Pending'} {cl.gstin ? `· GST ${cl.gstin}` : ''}
                            </div>
                            <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 dark:border-slate-800 text-[11px] font-mono tabular-nums">
                              <span className="text-[#0f2145] dark:text-slate-200 font-semibold">
                                {clDocs.length} Document(s)
                              </span>
                              <span className={clPending > 0 ? 'text-[#881337] dark:text-rose-300 font-bold' : 'text-emerald-700 dark:text-emerald-300 font-semibold'}>
                                {clPending > 0 ? `${clPending} Pending` : 'Complete'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Selected Client Vault Identity Header + Back Navigation */}
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClientCode('');
                          setSelectedSubfolder('ALL');
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" /> All Client Vaults
                      </button>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono font-bold text-[#881337] dark:text-rose-300">
                        {selectedClient.clientId}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500">{selectedClient.constitution || selectedClient.category}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                      {selectedClient.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-500">
                      {selectedClient.pan && <span>PAN: {selectedClient.pan}</span>}
                      {selectedClient.tan && <span>TAN: {selectedClient.tan}</span>}
                      {selectedClient.gstin && <span>GSTIN: {selectedClient.gstin}</span>}
                      <span>
                        Stored: {centralDocs.filter((d) => d.clientCode === selectedClient.code && !d.isArchived).length} file(s)
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedSubfolder !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setSelectedSubfolder('ALL')}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" /> All 18 Folders
                      </button>
                    )}
                    {selectedClientMissingItems.some((i) => i.mandatory && i.status === 'Missing') && (
                      <button
                        type="button"
                        onClick={() => {
                          setTrackerScope('selected');
                          setTrackerFy(activeFy);
                          setTrackerStatusFilter('Missing');
                          setActiveSubView('missing');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-semibold hover:bg-[#6e0f2c] cursor-pointer"
                      >
                        Resolve {selectedClientMissingItems.filter((i) => i.mandatory && i.status === 'Missing').length} Pending Doc(s)
                      </button>
                    )}
                  </div>
                </div>

                {/* 18-Subfolder Interactive Dashboard Grid (Displays ONLY inside Right Dashboard when Client is Clicked) */}
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0f2145] dark:text-white">
                      18 Statutory Compliance Folders — {selectedClient.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedSubfolder('ALL')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        selectedSubfolder === 'ALL'
                          ? 'bg-[#0f2145] text-white'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      All Folders ({centralDocs.filter((d) => d.clientCode === selectedClient.code).length})
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
                    {CENTRAL_REPO_SUBFOLDERS.map((sf) => {
                      const sfCount = centralDocs.filter(
                        (d) => d.clientCode === selectedClient.code && d.subfolderCode === sf.code
                      ).length;
                      const activeSf = selectedSubfolder === sf.code;
                      return (
                        <button
                          key={sf.code}
                          type="button"
                          onClick={() => {
                            setSelectedSubfolder(sf.code);
                            setUploadSubfolder(sf.code);
                          }}
                          className={`text-left p-2 rounded-lg border text-[11px] transition cursor-pointer ${
                            activeSf
                              ? 'bg-[#881337] text-white border-[#881337]'
                              : sfCount > 0
                              ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 hover:border-[#0f2145]'
                              : 'bg-slate-50/70 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono font-bold">
                            <span>#{sf.code}</span>
                            <span className="tabular-nums">{sfCount}</span>
                          </div>
                          <div className={`truncate mt-0.5 ${activeSf ? 'text-rose-100' : 'text-slate-600 dark:text-slate-300'}`} title={sf.name}>
                            {sf.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Admin Custom Folders Bar */}
                  {(customFolders.length > 0 || isAdmin) && (
                    <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-600 dark:text-slate-300">Custom Folders:</span>
                        <button
                          type="button"
                          onClick={() => setCustomFolderFilter('ALL')}
                          className={`px-2 py-0.5 rounded border cursor-pointer ${
                            customFolderFilter === 'ALL'
                              ? 'bg-[#0f2145] text-white border-[#0f2145]'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          All
                        </button>
                        {customFolders.map((cf) => {
                          const cfCount = centralDocs.filter(
                            (d) => d.clientCode === selectedClient.code && d.customFolderId === cf.id
                          ).length;
                          const isCfActive = customFolderFilter === cf.id;
                          return (
                            <span key={cf.id} className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setCustomFolderFilter(cf.id)}
                                className={`px-2 py-0.5 rounded border cursor-pointer font-semibold ${
                                  isCfActive
                                    ? 'bg-[#881337] text-white border-[#881337]'
                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {cf.name} ({cfCount})
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCustomFolder(cf.id)}
                                  title={`Remove custom folder ${cf.name}`}
                                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </span>
                          );
                        })}
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setShowCustomFolderModal(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#0f2145] text-[#0f2145] dark:border-amber-400 dark:text-amber-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <FolderPlus className="w-3 h-3" />
                          <span>New Custom Folder</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Search & Filters */}
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  <div className="sm:col-span-2 relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by file name, tag, summary, PAN, GSTIN, subfolder, FY..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <select
                    value={selectedFyFilter}
                    onChange={(e) => setSelectedFyFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value="ALL">All Financial Years</option>
                    <option value="Permanent">Permanent Docs</option>
                    {FY_CHOICES.map((f) => (
                      <option key={f} value={f}>
                        FY {f}
                      </option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as DocumentApprovalStatus | 'ALL')}
                    className="px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="ALL">All Approval Status</option>
                    <option value="Draft">Draft</option>
                    <option value="Pending Review">Pending Review</option>
                    <option value="Approved">Approved</option>
                    <option value="Rejected">Rejected</option>
                    <option value="Archived">Archived</option>
                  </select>
                  <select
                    value={sharedSuiteFilter}
                    onChange={(e) => setSharedSuiteFilter(e.target.value as ManagedSuiteId | 'ALL')}
                    className="px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="ALL">All Shared Suites</option>
                    {shareableSuites.map((s) => (
                      <option key={s.id} value={s.id}>
                        Shared: {s.shortName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Smart Multi-File & Folder Analyzer & Upload Bar */}
                {canUpload && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setDragOver(false);
                      const files = Array.from(e.dataTransfer.files || []);
                      if (files.length > 0) await ingestFiles(files);
                    }}
                    className={`p-4 rounded-xl border-2 border-dashed transition-colors space-y-3 ${
                      dragOver
                        ? 'border-[#881337] bg-[#fff1f2] dark:bg-[#881337]/20'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#0f2145] dark:text-white">
                        <Upload className="w-4 h-4 text-[#881337]" />
                        <span>
                          {versionDocTarget
                            ? `Uploading New Version for: ${versionDocTarget.fileName} (v${versionDocTarget.versionNumber + 1})`
                            : `Smart Document Analyzer & Multi-File / Folder Upload · ${selectedClient.clientId} - ${selectedClient.name}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px]">
                        <label className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoDetectSubfolder}
                            onChange={(e) => setAutoDetectSubfolder(e.target.checked)}
                          />
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Auto-Analyze &amp; Route Folder (PAN / GSTIN / FY)</span>
                        </label>
                        {versionDocTarget && (
                          <button
                            type="button"
                            onClick={() => setVersionDocTarget(null)}
                            className="text-rose-600 font-semibold cursor-pointer"
                          >
                            Cancel Version Upload
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                      <select
                        value={uploadSubfolder}
                        onChange={(e) => {
                          setUploadSubfolder(e.target.value as CentralRepoSubfolderCode);
                          setAutoDetectSubfolder(false);
                        }}
                        className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {CENTRAL_REPO_SUBFOLDERS.map((sf) => (
                          <option key={sf.code} value={sf.code}>
                            {autoDetectSubfolder ? `Fallback: ${sf.fullLabel}` : sf.fullLabel}
                          </option>
                        ))}
                      </select>
                      <select
                        value={uploadFy}
                        onChange={(e) => setUploadFy(e.target.value)}
                        disabled={!autoDetectSubfolder && !getSubfolderMeta(uploadSubfolder).hasFySubfolders}
                        className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono disabled:opacity-50"
                      >
                        {FY_CHOICES.map((f) => (
                          <option key={f} value={f}>
                            FY {f}
                          </option>
                        ))}
                      </select>
                      {customFolders.length > 0 ? (
                        <select
                          value={uploadCustomFolderId}
                          onChange={(e) => setUploadCustomFolderId(e.target.value)}
                          className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="">No Custom Folder</option>
                          {customFolders.map((cf) => (
                            <option key={cf.id} value={cf.id}>
                              {cf.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={uploadTags}
                          onChange={(e) => setUploadTags(e.target.value)}
                          placeholder="Tags (comma-separated)"
                          className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      )}
                      <label className="px-3 py-1.5 rounded bg-[#881337] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#6e0f2c]">
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Analyze &amp; Upload</span>
                        <input
                          type="file"
                          multiple={!versionDocTarget}
                          className="hidden"
                          onChange={async (e) => {
                            const files = Array.from(e.target.files || []);
                            if (files.length > 0) await ingestFiles(files, undefined, undefined, missingTargetKey);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <label className="px-3 py-1.5 rounded bg-[#0f2145] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#1a346b]">
                        <Folder className="w-3.5 h-3.5" />
                        <span>Upload Folder</span>
                        <input
                          type="file"
                          multiple
                          {...({ webkitdirectory: '', directory: '' } as any)}
                          className="hidden"
                          onChange={async (e) => {
                            const files = Array.from(e.target.files || []);
                            if (files.length > 0) await ingestFiles(files, undefined, undefined, missingTargetKey);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {customFolders.length > 0 && (
                      <input
                        type="text"
                        value={uploadTags}
                        onChange={(e) => setUploadTags(e.target.value)}
                        placeholder="Optional tags (comma-separated, e.g., Verified, Bank Statement, Q4)"
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    )}
                  </div>
                )}

                {/* Extracted Upload Analysis & Mapping Result Card */}
                {lastUploadAnalysis.length > 0 && (
                  <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-900 dark:text-emerald-200">
                        Extracted File Analysis &amp; Folder Routing ({lastUploadAnalysis.length} File(s))
                      </span>
                      <button
                        type="button"
                        onClick={() => setLastUploadAnalysis([])}
                        className="text-[11px] font-semibold underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="divide-y divide-emerald-200/70 dark:divide-emerald-800/60">
                      {lastUploadAnalysis.map((item, idx) => (
                        <div key={idx} className="py-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {item.fileName} <span className="text-emerald-700 dark:text-emerald-300 font-semibold">· {item.status}</span>
                              {item.clientName && (
                                <span className="ml-2 text-[11px] font-semibold text-[#0f2145] dark:text-sky-300">
                                  · {item.clientCreated ? 'New Client Created: ' : 'Linked: '}
                                  {item.clientName} ({item.clientCode})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              {item.docType} · Folder: <strong>{item.subfolderLabel}</strong> · FY {item.fy}
                              {item.pan ? ` · PAN ${item.pan}` : ''}
                              {item.tan ? ` · TAN ${item.tan}` : ''}
                              {item.gstin ? ` · GSTIN ${item.gstin}` : ''}
                              {item.keyMetrics.length > 0 ? ` · ${item.keyMetrics.join(', ')}` : ''}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Paginated Document List */}
                {(() => {
                  const pageSize = 12;
                  const totalPages = Math.max(1, Math.ceil(filteredDocs.length / pageSize));
                  const safePage = Math.min(docPage, totalPages);
                  const pagedDocs = filteredDocs.slice((safePage - 1) * pageSize, safePage * pageSize);
                  return (
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[#0f2145] dark:text-white">
                            Files ({filteredDocs.length})
                            {selectedSubfolder !== 'ALL' ? ` · ${getSubfolderMeta(selectedSubfolder).fullLabel}` : ''}
                          </span>
                          {filteredDocs.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedDocIds((prev) =>
                                  prev.length === filteredDocs.length ? [] : filteredDocs.map((d) => d.id)
                                )
                              }
                              className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {selectedDocIds.length === filteredDocs.length
                                ? 'Clear Selection'
                                : 'Select All Filtered'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={selectedDocIds.length === 0}
                            onClick={() => {
                              const picked = filteredDocs.filter((d) => selectedDocIds.includes(d.id));
                              if (picked.length > 0) setShareModalDocs(picked);
                            }}
                            className="px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                          >
                            <Share2 className="w-3 h-3" />
                            <span>Share Selected to Suites ({selectedDocIds.length})</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-3">
                          {totalPages > 1 && (
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <button
                                type="button"
                                disabled={safePage <= 1}
                                onClick={() => setDocPage((p) => Math.max(1, p - 1))}
                                className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                              >
                                Prev
                              </button>
                              <span className="font-mono">
                                {safePage}/{totalPages}
                              </span>
                              <button
                                type="button"
                                disabled={safePage >= totalPages}
                                onClick={() => setDocPage((p) => Math.min(totalPages, p + 1))}
                                className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                              >
                                Next
                              </button>
                            </div>
                          )}
                          <span className="font-mono text-[11px] text-slate-500">
                            Duplicate SHA-256 Guard Active
                          </span>
                        </div>
                      </div>

                      {pagedDocs.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">
                          No documents stored in this folder/filter selection yet. Upload documents above to analyze &amp; archive them.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {pagedDocs.map((doc) => {
                            const activeGrants = (doc.sharedWithSuites || []).filter((g) => !g.revoked);
                            const checked = selectedDocIds.includes(doc.id);
                            return (
                            <div
                              key={doc.id}
                              className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                            >
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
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
                                  aria-label={`Select ${doc.fileName}`}
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <FolderOpen className="w-3.5 h-3.5 text-[#881337] shrink-0" />
                                  <span className="font-bold text-slate-900 dark:text-white truncate">{doc.title}</span>
                                  <span className="font-mono text-[11px] text-slate-500">v{doc.versionNumber}</span>
                                  <span className="text-[11px] font-semibold text-[#0f2145] dark:text-sky-300">
                                    · {doc.approvalStatus}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                                  <span className="font-mono">{doc.docType}</span>
                                  <span>·</span>
                                  <span>{doc.subfolderName}</span>
                                  {doc.customFolderName && (
                                    <>
                                      <span>·</span>
                                      <span className="font-semibold text-[#881337] dark:text-rose-300">
                                        {doc.customFolderName}
                                      </span>
                                    </>
                                  )}
                                  <span>·</span>
                                  <span className="font-mono">FY {doc.fy}</span>
                                  <span>·</span>
                                  <span className="font-mono">{formatFileSize(doc.fileSizeBytes)}</span>
                                  <span>·</span>
                                  <span>By {doc.preparedBy}</span>
                                  <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                                    · {doc.serverFileId ? 'Vault Linked' : 'Local Indexed'}
                                  </span>
                                </div>
                                {(doc.analysisSummary || doc.detectedIdentifiers?.pan || doc.detectedIdentifiers?.gstin) && (
                                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 truncate">
                                    {doc.analysisSummary || [doc.detectedIdentifiers?.pan ? `PAN ${doc.detectedIdentifiers.pan}` : '', doc.detectedIdentifiers?.gstin ? `GSTIN ${doc.detectedIdentifiers.gstin}` : ''].filter(Boolean).join(' · ')}
                                  </div>
                                )}
                                {((doc.tags && doc.tags.length > 0) || activeGrants.length > 0) && (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {activeGrants.map((g) => (
                                      <span
                                        key={g.suiteId}
                                        className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[10px] font-semibold text-[#0f2145] dark:text-sky-200"
                                      >
                                        {suiteLabelMap.get(g.suiteId) || g.suiteId} · {g.accessLevel}
                                      </span>
                                    ))}
                                    {(doc.tags || []).slice(0, 6).map((tg) => (
                                      <span
                                        key={tg}
                                        className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-600 dark:text-slate-300"
                                      >
                                        #{tg}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setShareModalDocs([doc])}
                                  className="px-2 py-1 rounded border border-[#0f2145]/30 dark:border-sky-700 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100 dark:hover:bg-sky-900/40 text-[#0f2145] dark:text-sky-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  title="Share to Suites with role & access permissions"
                                >
                                  <Share2 className="w-3 h-3 text-[#881337] dark:text-rose-300" />
                                  <span>Share</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewDoc(doc);
                                    onUpdateState((prev) => ({
                                      ...prev,
                                      documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
                                        documentId: doc.id,
                                        clientId: doc.clientId,
                                        clientCode: doc.clientCode,
                                        fileName: doc.fileName,
                                        action: 'Viewed',
                                        actor: actorName,
                                        details: `Previewed ${doc.fileName}`,
                                      }),
                                    }));
                                  }}
                                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  title="Inline preview & version history"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {canDownload && (doc.serverFileId || doc.localPreviewDataUrl) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const a = document.createElement('a');
                                      a.href = doc.serverFileId
                                        ? getServerVaultDownloadUrl(doc.serverFileId, false)
                                        : doc.localPreviewDataUrl || '#';
                                      a.download = doc.fileName;
                                      a.click();
                                    }}
                                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0f2145] dark:text-sky-300 cursor-pointer"
                                    title={`Download ${doc.fileName}`}
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canUpload && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenameDoc(doc);
                                        setRenameTitle(doc.title);
                                        setMoveSubfolder(doc.subfolderCode);
                                        setMoveFy(doc.fy === 'Permanent' ? activeFy : doc.fy);
                                      }}
                                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                      title="Rename / Move across 18 subfolders or FY"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCopyDoc(doc);
                                        setCopySubfolder(doc.subfolderCode);
                                        setCopyFy(doc.fy === 'Permanent' ? activeFy : doc.fy);
                                        setCopyCustomFolderId(doc.customFolderId || '');
                                      }}
                                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                      title="Copy document to another folder or FY"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setTagEditDoc(doc);
                                        setTagEditInput((doc.tags || []).join(', '));
                                      }}
                                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                      title="Edit document tags"
                                    >
                                      <Tag className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setVersionDocTarget(doc)}
                                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                      title="Upload new version"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                {canApprove && doc.approvalStatus !== 'Approved' && !doc.isArchived && (
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyOrStatus(doc, 'Approved')}
                                    className="p-1.5 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                                    title="Verify & Approve document"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canUpload && !doc.isArchived && (
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyOrStatus(doc, 'Archived')}
                                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    title="Move to 18. Archived Documents"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canUpload && (doc.isArchived || doc.subfolderCode === '18') && (
                                  <button
                                    type="button"
                                    onClick={() => handleRestoreArchived(doc, '17')}
                                    className="p-1.5 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                                    title="Restore archived document to folder 17"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateState((prev) => ({
                                        ...prev,
                                        centralDocuments: (prev.centralDocuments || []).filter((x) => x.id !== doc.id),
                                        documentAuditLogs: appendDocAudit(prev.documentAuditLogs, {
                                          documentId: doc.id,
                                          clientId: doc.clientId,
                                          clientCode: doc.clientCode,
                                          fileName: doc.fileName,
                                          action: 'Deleted',
                                          actor: actorName,
                                          details: `Deleted document ${doc.fileName}`,
                                        }),
                                      }))
                                    }
                                    className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                    title="Delete document"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </div>
      )}

      {activeSubView === 'missing' && (
        <div className="space-y-4">
          <ClientDocumentCompletenessPanel
            state={state}
            actorName={currentUser?.name || currentUser?.username || 'Practice Admin'}
            initialClientCode={selectedClientCode}
            onMutateState={(updater) => onUpdateState(updater)}
            onTriggerUploadForClient={(code) => {
              setSelectedClientCode(code);
              setActiveSubView('explorer');
            }}
          />

          {/* Cross-Reference Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500">Clients with Pending Docs</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono tabular-nums text-[#881337] dark:text-rose-300">
                  {trackerSummary.clientsWithPendingMandatory}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  / {trackerSummary.totalClientsAudited} Audited
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500">Pending KYC &amp; Constitution</div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white">
                  {trackerSummary.pendingByCategory.kyc}
                </span>
                {trackerSummary.pendingByCategory.kyc > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700 text-[10px] font-bold uppercase">
                    Pending
                  </span>
                )}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500">Pending Statutory Copies</div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white">
                  {trackerSummary.pendingByCategory.statutory}
                </span>
                {trackerSummary.pendingByCategory.statutory > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700 text-[10px] font-bold uppercase">
                    Pending
                  </span>
                )}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500">
                Pending FY {trackerFy} Financial Records
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white">
                  {trackerSummary.pendingByCategory.annualFinancial}
                </span>
                {trackerSummary.pendingByCategory.annualFinancial > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700 text-[10px] font-bold uppercase">
                    Pending
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Filter & Action Toolbar */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => setTrackerScope('all')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                    trackerScope === 'all'
                      ? 'bg-[#0f2145] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  All Active Clients ({clients.length})
                </button>
                <button
                  type="button"
                  disabled={!selectedClient}
                  onClick={() => setTrackerScope('selected')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                    trackerScope === 'selected'
                      ? 'bg-[#0f2145] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {selectedClient ? selectedClient.clientId : 'Selected Client'}
                </button>
              </div>

              <select
                value={trackerFy}
                onChange={(e) => setTrackerFy(e.target.value)}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              >
                {FY_CHOICES.map((f) => (
                  <option key={f} value={f}>
                    FY {f}{f === activeFy ? ' (Current FY)' : ''}
                  </option>
                ))}
              </select>

              <select
                value={trackerCategoryFilter}
                onChange={(e) => setTrackerCategoryFilter(e.target.value as MissingDocRequirementCategory | 'ALL')}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="ALL">All Requirement Categories</option>
                <option value="KYC">KYC &amp; Constitution</option>
                <option value="Statutory Registration">Statutory Registration Copies</option>
                <option value="Annual Financial Record">Annual Financial Records</option>
              </select>

              <select
                value={trackerStatusFilter}
                onChange={(e) => setTrackerStatusFilter(e.target.value as 'ALL' | 'Missing' | 'Present')}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="Missing">Pending Alerts Only</option>
                <option value="Present">Verified / Present Only</option>
              </select>

              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={trackerSearch}
                  onChange={(e) => setTrackerSearch(e.target.value)}
                  placeholder="Filter client by name, PAN, GSTIN, code..."
                  className="w-full pl-8 pr-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const rows = [
                  ['Client ID', 'Client Name', 'PAN', 'GSTIN', 'Requirement Category', 'Document Requirement', 'Cross-Reference Source', 'Subfolder', 'FY Scope', 'Mandatory', 'Status'],
                ];
                for (const entry of missingReport) {
                  for (const item of entry.items) {
                    if (item.status !== 'Missing') continue;
                    rows.push([
                      entry.client.clientId,
                      entry.client.name,
                      entry.client.pan || '',
                      entry.client.gstin || '',
                      item.requirementCategory,
                      item.label,
                      item.sourceRequirementReason,
                      item.subfolderName,
                      item.fyScope,
                      item.mandatory ? 'Mandatory' : 'Optional',
                      'Pending',
                    ]);
                  }
                }
                if (rows.length <= 1) {
                  setStatusBanner(`No Pending missing documents to export for FY ${trackerFy}.`);
                  return;
                }
                const csv = rows
                  .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
                  .join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `Missing_Documents_Pending_FY_${trackerFy}.csv`;
                a.click();
                URL.revokeObjectURL(url);
                setStatusBanner(`Exported ${rows.length - 1} Pending missing document item(s) to CSV.`);
              }}
              className="px-3 py-1.5 rounded bg-[#0f2145] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#1a346b] whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Pending CSV</span>
            </button>
          </div>

          {/* Client Cross-Referenced Checklist Cards */}
          {missingReport.length === 0 ? (
            <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              No clients or document requirements match the selected tracker filters for FY {trackerFy}.
            </div>
          ) : (
            <div className="space-y-3">
              {missingReport.map(({ client, allItems, items }) => {
                const missingMandatory = allItems.filter((i) => i.mandatory && i.status === 'Missing').length;
                const missingOptional = allItems.filter((i) => !i.mandatory && i.status === 'Missing').length;
                return (
                  <div
                    key={client.code}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#0f2145] dark:text-sky-300">
                            {client.clientId}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{client.name}</span>
                          {missingMandatory > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Pending · {missingMandatory} Required</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>FY {trackerFy} Complete</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono flex flex-wrap items-center gap-x-2">
                          <span>{client.constitution || client.category}</span>
                          {client.pan && (
                            <>
                              <span>·</span>
                              <span>PAN: {client.pan}</span>
                            </>
                          )}
                          {client.gstin && (
                            <>
                              <span>·</span>
                              <span>GSTIN: {client.gstin}</span>
                            </>
                          )}
                          {client.tan && (
                            <>
                              <span>·</span>
                              <span>TAN: {client.tan}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-xs font-mono tabular-nums text-right">
                        <span className={missingMandatory > 0 ? 'font-bold text-[#881337] dark:text-rose-300' : 'font-bold text-emerald-600'}>
                          {missingMandatory} Mandatory Pending
                        </span>
                        {missingOptional > 0 && (
                          <span className="text-slate-500 ml-2">· {missingOptional} Optional</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {items.map((item) => {
                        const matchedDoc = item.matchedDocId
                          ? centralDocs.find((d) => d.id === item.matchedDocId)
                          : undefined;
                        return (
                          <div
                            key={item.key}
                            className={`p-3 rounded-lg border flex items-start justify-between gap-3 text-xs ${
                              item.status === 'Missing' && item.mandatory
                                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/10'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wide text-[#0f2145] dark:text-sky-300">
                                  {item.requirementCategory}
                                </span>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <span className="text-[10px] font-mono text-slate-500">
                                  {item.fyScope === 'Permanent' ? 'Permanent' : `FY ${item.fyScope}`}
                                </span>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <span className="text-[10px] text-slate-500">
                                  {item.mandatory ? 'Mandatory' : 'Optional'}
                                </span>
                              </div>
                              <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                                {item.label}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate" title={item.sourceRequirementReason}>
                                {item.sourceRequirementReason} · {item.subfolderName}
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              {item.status === 'Missing' ? (
                                <>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                                      item.mandatory
                                        ? 'bg-rose-100 dark:bg-rose-950/70 text-[#881337] dark:text-rose-200 border border-rose-300 dark:border-rose-700'
                                        : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700'
                                    }`}
                                  >
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>Pending</span>
                                  </span>
                                  {canUpload && (
                                    <label className="px-2.5 py-1 rounded bg-[#881337] text-white text-[11px] font-semibold cursor-pointer flex items-center gap-1 hover:bg-[#6e0f2c] whitespace-nowrap">
                                      <Upload className="w-3 h-3" />
                                      <span>1-Click Upload</span>
                                      <input
                                        type="file"
                                        className="hidden"
                                        onChange={async (e) => {
                                          const files = Array.from(e.target.files || []);
                                          if (files.length > 0) {
                                            setSelectedClientCode(client.code);
                                            await ingestFiles(files, item.subfolderCode, item.fyScope, item.key);
                                          }
                                          e.target.value = '';
                                        }}
                                      />
                                    </label>
                                  )}
                                </>
                              ) : (
                                <>
                                  <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Present</span>
                                  </span>
                                  {matchedDoc && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewDoc(matchedDoc)}
                                      className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>View</span>
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeSubView === 'expiring' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
          {expiringDocs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No expiring certificates, authorizations, or DSC support documents within the next 60 days.
            </div>
          ) : (
            expiringDocs.map((d) => (
              <div key={d.id} className="p-3.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    <span>{d.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {d.clientId} · {d.clientName} · {d.subfolderName}
                  </div>
                </div>
                <span className="font-mono font-bold text-rose-600">Expiry: {d.expiryDate}</span>
              </div>
            ))
          )}
        </div>
      )}

      {activeSubView === 'audit' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
          {!canViewAudit ? (
            <div className="p-6 text-xs text-amber-700 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" />
              <span>View Client Audit Logs permission required to inspect repository audit trail.</span>
            </div>
          ) : (state.documentAuditLogs || []).length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No document audit events recorded yet.</div>
          ) : (
            (state.documentAuditLogs || []).map((log) => (
              <div key={log.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[#0f2145] dark:text-white">{log.action}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span className="font-mono">{log.clientCode}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span>{log.fileName}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span className="text-slate-500">{log.details}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  {log.actor} · {log.timestamp.slice(0, 19).replace('T', ' ')}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeSubView === 'doc_intel' && canUseDocIntel && (
        <DocIntelAgentPanel
          clients={clients}
          selectedClient={selectedClient}
          centralDocs={centralDocs}
          activeFy={activeFy}
          currentUser={currentUser}
          onSelectClientCode={(code) => setSelectedClientCode(code)}
          onUpdateState={(updater) => onUpdateState?.(updater)}
        />
      )}

      {/* Preview & Version History Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
            <div className="bg-[#0f2145] text-white px-4 py-3 flex items-center justify-between">
              <div className="font-bold text-xs truncate">
                {previewDoc.title} · v{previewDoc.versionNumber}
              </div>
              <button type="button" onClick={() => setPreviewDoc(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 p-3 rounded bg-slate-50 dark:bg-slate-950 font-mono text-[11px]">
                <span>Client: {previewDoc.clientId} - {previewDoc.clientName}</span>
                <span>Folder: {previewDoc.subfolderName}</span>
                <span>FY / AY: {previewDoc.fy} / {previewDoc.ay}</span>
                <span>SHA-256: {previewDoc.sha256Hash.slice(0, 20)}...</span>
              </div>

              {(previewDoc.localPreviewDataUrl || previewObjectUrl) ? (
                previewDoc.mimeType.startsWith('image/') ? (
                  <img
                    src={previewDoc.localPreviewDataUrl || previewObjectUrl || ''}
                    alt={previewDoc.title}
                    className="max-h-80 mx-auto rounded border border-slate-200"
                  />
                ) : (
                  <iframe
                    src={previewDoc.localPreviewDataUrl || previewObjectUrl || ''}
                    title={previewDoc.title}
                    className="w-full h-80 rounded border border-slate-200"
                  />
                )
              ) : (
                <div className="p-6 text-center rounded border border-dashed border-slate-300 text-slate-500">
                  <FileCheck2 className="w-8 h-8 mx-auto mb-2 text-[#881337]" />
                  <div>Binary preview unavailable for migrated metadata record.</div>
                </div>
              )}

              <div>
                <div className="font-bold text-[#0f2145] dark:text-white mb-1 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  <span>Version History</span>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded">
                  {(previewDoc.versionHistory || []).map((v) => (
                    <div key={v.versionNumber} className="px-3 py-1.5 flex items-center justify-between text-[11px] font-mono">
                      <span>v{v.versionNumber} · {v.fileName}</span>
                      <span>{v.uploadedBy} · {v.uploadedAt.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rename / Move Modal */}
      {renameDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between font-bold text-sm">
              <span>Rename / Move Repository Document</span>
              <button type="button" onClick={() => setRenameDoc(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Document Title</label>
              <input
                type="text"
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Target Subfolder (01–18)</label>
              <select
                value={moveSubfolder}
                onChange={(e) => setMoveSubfolder(e.target.value as CentralRepoSubfolderCode)}
                className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {CENTRAL_REPO_SUBFOLDERS.map((sf) => (
                  <option key={sf.code} value={sf.code}>
                    {sf.fullLabel}
                  </option>
                ))}
              </select>
            </div>
            {getSubfolderMeta(moveSubfolder).hasFySubfolders && (
              <div>
                <label className="block font-semibold mb-1">Financial Year</label>
                <select
                  value={moveFy}
                  onChange={(e) => setMoveFy(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                >
                  {FY_CHOICES.map((f) => (
                    <option key={f} value={f}>
                      FY {f}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenameDoc(null)}
                className="px-3 py-1.5 rounded border border-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRenameMoveSave}
                className="px-3.5 py-1.5 rounded bg-[#881337] text-white font-semibold"
              >
                Apply Move / Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Copy-to-Folder Modal */}
      {copyDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between font-bold text-sm">
              <span>Copy Document to Folder</span>
              <button type="button" onClick={() => setCopyDoc(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[11px] text-slate-500">
              Creates a linked repository copy preserving the source file ({copyDoc.fileName}).
            </div>
            <div>
              <label className="block font-semibold mb-1">Destination Subfolder (01–18)</label>
              <select
                value={copySubfolder}
                onChange={(e) => setCopySubfolder(e.target.value as CentralRepoSubfolderCode)}
                className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {CENTRAL_REPO_SUBFOLDERS.map((sf) => (
                  <option key={sf.code} value={sf.code}>
                    {sf.fullLabel}
                  </option>
                ))}
              </select>
            </div>
            {getSubfolderMeta(copySubfolder).hasFySubfolders && (
              <div>
                <label className="block font-semibold mb-1">Financial Year</label>
                <select
                  value={copyFy}
                  onChange={(e) => setCopyFy(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                >
                  {FY_CHOICES.map((f) => (
                    <option key={f} value={f}>
                      FY {f}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {customFolders.length > 0 && (
              <div>
                <label className="block font-semibold mb-1">Custom Folder (Optional)</label>
                <select
                  value={copyCustomFolderId}
                  onChange={(e) => setCopyCustomFolderId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">None</option>
                  {customFolders.map((cf) => (
                    <option key={cf.id} value={cf.id}>
                      {cf.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCopyDoc(null)}
                className="px-3 py-1.5 rounded border border-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCopySave}
                className="px-3.5 py-1.5 rounded bg-[#0f2145] text-white font-semibold"
              >
                Copy Document
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tag Editor Modal */}
      {tagEditDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between font-bold text-sm">
              <span>Edit Document Tags</span>
              <button type="button" onClick={() => setTagEditDoc(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="font-mono text-[11px] text-slate-500">{tagEditDoc.fileName}</div>
            <div>
              <label className="block font-semibold mb-1">Tags (comma-separated)</label>
              <input
                type="text"
                value={tagEditInput}
                onChange={(e) => setTagEditInput(e.target.value)}
                placeholder="e.g., Form 168, Verified, Audited, Q4"
                className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTagEditDoc(null)}
                className="px-3 py-1.5 rounded border border-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleTagEditSave}
                className="px-3.5 py-1.5 rounded bg-[#881337] text-white font-semibold"
              >
                Save Tags
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Admin Custom Folder Modal */}
      {showCustomFolderModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between font-bold text-sm">
              <span>Create Admin Custom Folder</span>
              <button type="button" onClick={() => setShowCustomFolderModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Custom Folder Name</label>
              <input
                type="text"
                value={newCustomFolderName}
                onChange={(e) => setNewCustomFolderName(e.target.value)}
                placeholder="e.g., FEMA / RBI Filings, Due Diligence Working"
                className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomFolderModal(false)}
                className="px-3 py-1.5 rounded border border-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateCustomFolder}
                className="px-3.5 py-1.5 rounded bg-[#0f2145] text-white font-semibold"
              >
                Create Folder
              </button>
            </div>
          </div>
        </div>
      )}

      <ShareDocumentsToSuitesModal
        open={shareModalDocs.length > 0}
        onClose={() => setShareModalDocs([])}
        documents={shareModalDocs}
        state={state}
        actorName={actorName}
        onCommitState={(updater, msg) => {
          onUpdateState(updater);
          setSelectedDocIds([]);
          if (msg) setStatusBanner(msg);
        }}
      />
    </div>
  );
};
