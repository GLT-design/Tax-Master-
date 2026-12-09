import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EMAIL_DEPARTMENTS,
  EMAIL_DRAFT_CATEGORIES,
  type AppState,
  type AppUser,
  type EmailAuditLogEntry,
  type EmailDraftCategory,
  type EmailDraftRecord,
  type EmailFolder,
  type EmailFollowUpRecord,
  type EmailHealthSnapshot,
  type EmailMailboxConnection,
  type EmailOfficePolicy,
  type UnifiedEmailMessage,
  type UserEmailPermissions,
} from '../../types';
import {
  assignEmailClientManualApi,
  assignMailboxUsersApi,
  approveEmailDraftApi,
  connectGmailMailboxApi,
  connectOutlookMailboxApi,
  createEmailFollowUpApi,
  createTaskFromEmailApi,
  disconnectMailboxApi,
  fetchEmailAuditLogsApi,
  fetchEmailDraftsApi,
  fetchEmailFollowUpsApi,
  fetchEmailOfficeOverviewApi,
  fetchMicrosoftOAuthUrlApi,
  fetchUnifiedMessagesApi,
  generateEmailDraftApi,
  ingestEmailAttachmentApi,
  performEmailMessageActionApi,
  processDueFollowUpsApi,
  saveEmailDraftApi,
  sendEmailDraftApi,
  syncEmailOfficeApi,
  updateEmailFollowUpApi,
  updateEmailOfficePolicyApi,
  updateUserEmailPermissionsApi,
  verifyMailboxApi,
} from '../../utils/sync';
import {
  connectGmailViaPopup,
  connectMicrosoft365ViaPopup,
  connectOutlookViaFirebasePopup,
  getActiveGmailToken,
} from '../../utils/emailClientConnectors';
import { isAdminUser, resolveEffectiveAllowedClientCodes } from '../../utils/accessGovernanceEngine';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FileCheck2,
  FolderUp,
  Inbox,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  MailCheck,
  Paperclip,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Unplug,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface UnifiedEmailOfficePanelProps {
  state: AppState;
  currentUser: AppUser | null;
  selectedClientCode?: string;
  selectedFy?: string;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onDocumentSaved?: (docInfo: { clientCode: string; docId?: string; subfolder?: string }) => void;
}

type OfficeSubTab = 'inbox' | 'drafts' | 'followups' | 'accounts' | 'admin';

const FOLDERS: Array<{ id: EmailFolder; label: string }> = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'sent', label: 'Sent' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'important', label: 'Important' },
  { id: 'archived', label: 'Archived' },
  { id: 'spam', label: 'Spam' },
];

const OFFICIAL_GOOGLE_SVG = (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const MICROSOFT_SVG = (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
  </svg>
);

export const UnifiedEmailOfficePanel: React.FC<UnifiedEmailOfficePanelProps> = ({
  state,
  currentUser,
  selectedClientCode,
  selectedFy = '2026-27',
  onNotify,
}) => {
  const userIsAdmin = isAdminUser(currentUser);
  const allowedClientScope = useMemo(
    () => resolveEffectiveAllowedClientCodes(currentUser, state),
    [currentUser, state]
  );

  const scopedClients = useMemo(
    () =>
      (state.clients || []).filter(
        (c) =>
          !c.archived &&
          (allowedClientScope === 'ALL' ||
            allowedClientScope.has(String(c.code || '').trim().toUpperCase()))
      ),
    [state.clients, allowedClientScope]
  );

  const [subTab, setSubTab] = useState<OfficeSubTab>('inbox');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connectingProvider, setConnectingProvider] = useState<'gmail' | 'outlook' | null>(null);

  const [policy, setPolicy] = useState<EmailOfficePolicy | null>(null);
  const [myPermissions, setMyPermissions] = useState<UserEmailPermissions | null>(null);
  const [health, setHealth] = useState<EmailHealthSnapshot | null>(null);

  // Unified Inbox State
  const [providerFilter, setProviderFilter] = useState<string>('');
  const [folderFilter, setFolderFilter] = useState<EmailFolder>('inbox');
  const [deptFilter, setDeptFilter] = useState<string>('');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('');
  const [clientFilter, setClientFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [messages, setMessages] = useState<UnifiedEmailMessage[]>([]);
  const [selectedMessageId, setSelectedMessageId] = useState<string>('');
  const [manualClientPick, setManualClientPick] = useState<string>('');
  const [busyMsgAction, setBusyMsgAction] = useState<string | null>(null);

  // Drafts & Approvals State
  const [drafts, setDrafts] = useState<EmailDraftRecord[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string>('');
  const [genCategory, setGenCategory] = useState<EmailDraftCategory>(EMAIL_DRAFT_CATEGORIES[0]);
  const [genMailboxId, setGenMailboxId] = useState<string>('');
  const [genClientCode, setGenClientCode] = useState<string>(
    selectedClientCode && selectedClientCode !== 'GENERAL' ? selectedClientCode : scopedClients[0]?.code || ''
  );
  const [genTo, setGenTo] = useState<string>('');
  const [genContext, setGenContext] = useState<string>('');
  const [genReplyToMsgId, setGenReplyToMsgId] = useState<string>('');
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [editDraft, setEditDraft] = useState<EmailDraftRecord | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  // Explicit Confirmation Modal (Mandatory before external send / trash / archive)
  const [sendConfirmDraft, setSendConfirmDraft] = useState<EmailDraftRecord | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [msgConfirmAction, setMsgConfirmAction] = useState<{
    message: UnifiedEmailMessage;
    action: 'archive' | 'trash';
  } | null>(null);

  // Follow-ups State
  const [followUps, setFollowUps] = useState<EmailFollowUpRecord[]>([]);
  const [fuClientCode, setFuClientCode] = useState<string>(scopedClients[0]?.code || '');
  const [fuCategory, setFuCategory] = useState<string>('Missing Document Request');
  const [fuSubject, setFuSubject] = useState<string>('Pending Statutory Documents Reminder');
  const [fuEmail, setFuEmail] = useState<string>('');
  const [fuDueDate, setFuDueDate] = useState<string>(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [fuIntervalDays, setFuIntervalDays] = useState<number>(3);
  const [fuMaxReminders, setFuMaxReminders] = useState<number>(3);
  const [fuBusy, setFuBusy] = useState(false);

  // Microsoft Config Banner Info
  const [msConfigHint, setMsConfigHint] = useState<{
    redirectUri?: string;
    sharedRedirectUri?: string;
    launchUrl?: string;
    requiredEnvVars?: string[];
    error?: string;
  } | null>(null);

  // Admin Policy & Audit State
  const [auditLogs, setAuditLogs] = useState<EmailAuditLogEntry[]>([]);
  const [assigningMailbox, setAssigningMailbox] = useState<EmailMailboxConnection | null>(null);
  const [assignUserIdsDraft, setAssignUserIdsDraft] = useState<string[]>([]);
  const [adminSelectedUserId, setAdminSelectedUserId] = useState<string>(
    () => (state.appUsers || [])[0]?.id || ''
  );
  const [adminUserPermDraft, setAdminUserPermDraft] = useState<UserEmailPermissions>({
    enabled: true,
    assignedMailboxIds: [],
    allowedClientScopeOnly: true,
    canReadInbox: true,
    canDownloadAttachments: true,
    canCreateDrafts: true,
    canSendEmailWithoutApproval: false,
    canDeleteOrArchive: false,
    dailySendLimit: 30,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [ovRes, msgRes, drRes, fuRes] = await Promise.all([
      fetchEmailOfficeOverviewApi(),
      fetchUnifiedMessagesApi({
        provider: providerFilter || undefined,
        folder: folderFilter,
        department: deptFilter || undefined,
        urgency: urgencyFilter || undefined,
        clientCode: clientFilter || undefined,
        q: searchQuery.trim() || undefined,
      }),
      fetchEmailDraftsApi(),
      fetchEmailFollowUpsApi(),
    ]);

    if (ovRes.success) {
      if (ovRes.policy) setPolicy(ovRes.policy);
      if (ovRes.permissions) setMyPermissions(ovRes.permissions);
      if (ovRes.health) {
        setHealth(ovRes.health);
        if (!genMailboxId && ovRes.health.mailboxes.length > 0) {
          setGenMailboxId(ovRes.health.mailboxes[0].id);
        }
      }
      if (ovRes.isAdmin) {
        const logRes = await fetchEmailAuditLogsApi(200);
        if (logRes.success && logRes.logs) setAuditLogs(logRes.logs);
      }
    }
    if (msgRes.success && msgRes.messages) {
      setMessages(msgRes.messages);
      setSelectedMessageId((prev) =>
        msgRes.messages!.some((m) => m.id === prev) ? prev : msgRes.messages![0]?.id || ''
      );
    }
    if (drRes.success && drRes.drafts) {
      setDrafts(drRes.drafts);
      setSelectedDraftId((prev) =>
        drRes.drafts!.some((d) => d.id === prev) ? prev : drRes.drafts![0]?.id || ''
      );
    }
    if (fuRes.success && fuRes.followups) {
      setFollowUps(fuRes.followups);
    }
    setLoading(false);
  }, [providerFilter, folderFilter, deptFilter, urgencyFilter, clientFilter, searchQuery, genMailboxId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const found = drafts.find((d) => d.id === selectedDraftId) || null;
    setEditDraft(found ? { ...found } : null);
  }, [selectedDraftId, drafts]);

  useEffect(() => {
    const usr = (state.appUsers || []).find((u) => u.id === adminSelectedUserId);
    if (usr?.emailPermissions) {
      setAdminUserPermDraft(usr.emailPermissions);
    } else {
      setAdminUserPermDraft({
        enabled: true,
        assignedMailboxIds: [],
        allowedClientScopeOnly: true,
        canReadInbox: true,
        canDownloadAttachments: true,
        canCreateDrafts: true,
        canSendEmailWithoutApproval: usr ? isAdminUser(usr) : false,
        canDeleteOrArchive: usr ? isAdminUser(usr) : false,
        dailySendLimit: 30,
      });
    }
  }, [adminSelectedUserId, state.appUsers]);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMessageId) || null,
    [messages, selectedMessageId]
  );

  const handleConnectGmail = async () => {
    setConnectingProvider('gmail');
    const popupRes = await connectGmailViaPopup();
    if (!popupRes.ok || !popupRes.accessToken) {
      setConnectingProvider(null);
      onNotify?.(popupRes.error || 'Gmail connection was cancelled or failed.', 'warning');
      return;
    }
    const srvRes = await connectGmailMailboxApi(popupRes.accessToken, popupRes.email);
    setConnectingProvider(null);
    if (!srvRes.success || !srvRes.mailbox) {
      onNotify?.(srvRes.error || 'Failed registering Gmail mailbox.', 'error');
      return;
    }
    onNotify?.(`Gmail mailbox connected & verified: ${srvRes.mailbox.emailAddress}`, 'success');
    await loadAll();
  };

  const handleConnectMicrosoft = async () => {
    setConnectingProvider('outlook');
    setMsConfigHint(null);

    // 1. Try server-configured Microsoft Entra ID OAuth 2.0 Authorization Code flow (supports refresh tokens & delta sync)
    const urlRes = await fetchMicrosoftOAuthUrlApi();
    if (urlRes.configured && urlRes.url) {
      const res = await connectMicrosoft365ViaPopup(urlRes);
      setConnectingProvider(null);
      if (res.ok) {
        onNotify?.(`Microsoft 365 / Outlook connected: ${res.userEmail || 'Verified Mailbox'}`, 'success');
        await loadAll();
        return;
      }
      if (res.popupBlocked && res.launchUrl) {
        setMsConfigHint({
          launchUrl: res.launchUrl,
          redirectUri: res.redirectUri,
          sharedRedirectUri: res.sharedRedirectUri,
          error: res.error,
        });
        onNotify?.(res.error || 'Popup blocked. Use the direct launch link shown below.', 'warning');
        return;
      }
      onNotify?.(res.error || 'Microsoft 365 sign-in did not complete.', 'warning');
      return;
    }

    // 2. Fallback to Firebase Microsoft OAuth popup if Entra server env vars aren't configured yet
    const fbMsRes = await connectOutlookViaFirebasePopup();
    if (fbMsRes.ok && fbMsRes.accessToken) {
      const srvRes = await connectOutlookMailboxApi(fbMsRes.accessToken, fbMsRes.email);
      setConnectingProvider(null);
      if (srvRes.success && srvRes.mailbox) {
        onNotify?.(`Microsoft 365 / Outlook connected: ${srvRes.mailbox.emailAddress}`, 'success');
        await loadAll();
        return;
      }
      onNotify?.(srvRes.error || 'Failed verifying Microsoft 365 mailbox connection.', 'error');
      return;
    }

    setConnectingProvider(null);
    // If user simply closed the Firebase Microsoft popup intentionally, just notify quietly
    if (!fbMsRes.notEnabled && fbMsRes.error?.includes('closed')) {
      onNotify?.(fbMsRes.error, 'info');
      return;
    }

    setMsConfigHint({
      redirectUri: urlRes.redirectUri,
      sharedRedirectUri: urlRes.sharedRedirectUri,
      requiredEnvVars: urlRes.requiredEnvVars,
      error: urlRes.error || fbMsRes.error,
    });
    onNotify?.(
      'Microsoft 365 / Outlook needs Entra ID App credentials on the server. Review the setup details below.',
      'info'
    );
  };

  const handleSyncMailboxes = async (mailboxId?: string) => {
    setSyncing(true);
    const res = await syncEmailOfficeApi(mailboxId);
    setSyncing(false);
    if (!res.success) {
      onNotify?.(res.error || 'Email sync failed.', 'error');
      return;
    }
    const failures = (res.results || []).filter((r) => !r.ok);
    if (failures.length > 0 && res.syncedCount === 0) {
      onNotify?.(`Sync finished with error: ${failures[0].error || 'Check mailbox OAuth state.'}`, 'warning');
    } else {
      onNotify?.(`Synced ${res.syncedCount || 0} email message(s) across connected mailboxes.`, 'success');
    }
    await loadAll();
  };

  const handleVerifyMailbox = async (mb: EmailMailboxConnection) => {
    if (mb.provider === 'gmail' && !getActiveGmailToken(mb.emailAddress)) {
      onNotify?.('Gmail browser session token not in memory. Click "Reconnect Gmail" to authorize.', 'warning');
      return;
    }
    const res = await verifyMailboxApi(mb.id, mb.emailAddress);
    if (!res.success) {
      onNotify?.(res.error || 'Mailbox verification failed.', 'error');
    } else {
      onNotify?.(`Verified live connection for ${mb.emailAddress}: ${res.mailbox?.status}`, 'success');
    }
    await loadAll();
  };

  const handleDisconnectMailbox = async (mb: EmailMailboxConnection) => {
    const res = await disconnectMailboxApi(mb.id);
    if (res.success) {
      onNotify?.(`Disconnected mailbox ${mb.emailAddress}.`, 'info');
      await loadAll();
    } else {
      onNotify?.(res.error || 'Failed disconnecting mailbox.', 'error');
    }
  };

  const handleMessageQuickAction = async (
    msg: UnifiedEmailMessage,
    action: 'mark_read' | 'mark_unread' | 'star' | 'archive' | 'trash'
  ) => {
    setBusyMsgAction(action);
    const res = await performEmailMessageActionApi(msg.id, action);
    setBusyMsgAction(null);
    if (!res.success) {
      onNotify?.(res.error || `Failed action (${action})`, 'error');
      return;
    }
    onNotify?.(`Updated message (${action.replace('_', ' ')}).`, 'success');
    await loadAll();
  };

  const handleManualClientMap = async (msgId: string) => {
    if (!manualClientPick) {
      onNotify?.('Select a client to assign.', 'warning');
      return;
    }
    setBusyMsgAction('assign-client');
    const res = await assignEmailClientManualApi(msgId, manualClientPick);
    setBusyMsgAction(null);
    if (!res.success) {
      onNotify?.(res.error || 'Failed assigning client.', 'error');
      return;
    }
    onNotify?.(`Verified & mapped email to client ${manualClientPick}.`, 'success');
    await loadAll();
  };

  const handleIngestAttachment = async (msg: UnifiedEmailMessage, attachmentId: string) => {
    const targetClient =
      msg.clientMatch.matchedClientCode ||
      manualClientPick ||
      (selectedClientCode && selectedClientCode !== 'GENERAL' ? selectedClientCode : '');
    if (!targetClient) {
      onNotify?.('Verify or select a client before saving attachments to the Client Repository.', 'warning');
      return;
    }
    setBusyMsgAction(`att-${attachmentId}`);
    const res = await ingestEmailAttachmentApi({
      messageId: msg.id,
      attachmentId,
      clientCode: targetClient,
      fy: msg.extractedRefs.fyDetected || selectedFy,
    });
    setBusyMsgAction(null);
    if (!res.success) {
      onNotify?.(res.error || 'Attachment ingestion failed.', 'error');
      return;
    }
    onNotify?.(
      res.status === 'Duplicate Skipped'
        ? `Duplicate attachment skipped (already filed in ${res.subfolder || 'Client Repository'}).`
        : `Saved attachment to ${res.subfolder || 'Client Repository'} (${res.docId}).`,
      res.status === 'Duplicate Skipped' ? 'info' : 'success'
    );
    await loadAll();
  };

  const handleCreateTaskFromEmail = async (msg: UnifiedEmailMessage) => {
    setBusyMsgAction('create-task');
    const res = await createTaskFromEmailApi(
      msg.id,
      msg.clientMatch.matchedClientCode || manualClientPick || undefined
    );
    setBusyMsgAction(null);
    if (!res.success || !res.task) {
      onNotify?.(res.error || 'Could not create task from email.', 'error');
      return;
    }
    onNotify?.(`Created compliance task: ${res.task.title} (${res.task.code}).`, 'success');
    await loadAll();
  };

  const handleOpenReplyDraft = (msg: UnifiedEmailMessage) => {
    setGenMailboxId(msg.mailboxId);
    setGenClientCode(msg.clientMatch.matchedClientCode || genClientCode);
    setGenTo(msg.fromEmail);
    setGenReplyToMsgId(msg.id);
    setGenCategory(
      msg.classification === 'Tax Notice' || msg.classification === 'Demand / Intimation'
        ? 'Tax Notice Acknowledgement / Clarification'
        : msg.classification === 'Client Document Submission'
        ? 'Document Receipt Confirmation'
        : 'Client Clarification Reply'
    );
    setGenContext(`Replying to email "${msg.subject}" from ${msg.fromEmail}.`);
    setSubTab('drafts');
  };

  const handleGenerateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingDraft(true);
    const toList = genTo
      .split(/[,;]/)
      .map((x) => x.trim())
      .filter(Boolean);
    const res = await generateEmailDraftApi({
      category: genCategory,
      mailboxId: genMailboxId || undefined,
      clientCode: genClientCode || undefined,
      fy: selectedFy,
      contextNotes: genContext.trim(),
      replyToMessageId: genReplyToMsgId || undefined,
      to: toList.length > 0 ? toList : undefined,
    });
    setGeneratingDraft(false);
    if (!res.success || !res.draft) {
      onNotify?.(res.error || 'Failed generating AI draft.', 'error');
      return;
    }
    onNotify?.(
      `Generated ${res.draft.category} draft (${res.usedGemini ? 'Gemini AI + CA Template' : 'CA Template Mode'}).`,
      'success'
    );
    setSelectedDraftId(res.draft.id);
    setGenReplyToMsgId('');
    await loadAll();
  };

  const handleSaveEditedDraft = async () => {
    if (!editDraft) return;
    setSavingDraft(true);
    const res = await saveEmailDraftApi(editDraft);
    setSavingDraft(false);
    if (!res.success) {
      onNotify?.(res.error || 'Failed saving draft.', 'error');
      return;
    }
    onNotify?.('Draft saved.', 'success');
    await loadAll();
  };

  const handleApproveDraft = async (draftId: string, decision: 'Approve' | 'Reject') => {
    const res = await approveEmailDraftApi(draftId, decision);
    if (!res.success) {
      onNotify?.(res.error || 'Approval action failed.', 'error');
      return;
    }
    onNotify?.(
      decision === 'Approve' ? 'Draft approved by CA and ready to send.' : 'Draft returned as Rejected.',
      decision === 'Approve' ? 'success' : 'warning'
    );
    await loadAll();
  };

  const handleConfirmSendEmail = async () => {
    if (!sendConfirmDraft) return;
    setSendingEmail(true);
    const res = await sendEmailDraftApi(sendConfirmDraft.id, true);
    setSendingEmail(false);
    if (!res.success) {
      onNotify?.(res.error || 'Failed sending email.', 'error');
      return;
    }
    setSendConfirmDraft(null);
    onNotify?.(`Email sent via ${res.draft?.provider?.toUpperCase()} successfully.`, 'success');
    await loadAll();
  };

  const handleCreateFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuClientCode || !fuEmail.trim()) {
      onNotify?.('Select a client and enter a recipient email address.', 'warning');
      return;
    }
    setFuBusy(true);
    const res = await createEmailFollowUpApi({
      clientCode: fuClientCode,
      fy: selectedFy,
      category: fuCategory,
      subject: fuSubject.trim(),
      toEmail: fuEmail.trim(),
      mailboxId: genMailboxId || health?.mailboxes[0]?.id,
      dueDate: fuDueDate,
      reminderIntervalDays: fuIntervalDays,
      maxReminders: fuMaxReminders,
    });
    setFuBusy(false);
    if (!res.success) {
      onNotify?.(res.error || 'Failed creating follow-up workflow.', 'error');
      return;
    }
    onNotify?.('Follow-up workflow created.', 'success');
    await loadAll();
  };

  const handleProcessDueFollowUps = async () => {
    setFuBusy(true);
    const res = await processDueFollowUpsApi();
    setFuBusy(false);
    if (!res.success) {
      onNotify?.(res.error || 'Failed processing due follow-ups.', 'error');
      return;
    }
    onNotify?.(
      `Processed due follow-ups: ${res.draftsQueued || 0} reminder draft(s) queued, ${res.escalated || 0} escalated to CA.`,
      'info'
    );
    await loadAll();
  };

  const handleSavePolicy = async () => {
    if (!policy) return;
    const res = await updateEmailOfficePolicyApi(policy);
    if (!res.success) {
      onNotify?.(res.error || 'Failed updating Email Office policy.', 'error');
      return;
    }
    onNotify?.('Firm Email Office Governance Policy updated.', 'success');
    await loadAll();
  };

  const handleSaveEmployeePerms = async () => {
    if (!adminSelectedUserId) return;
    const res = await updateUserEmailPermissionsApi(adminSelectedUserId, adminUserPermDraft);
    if (!res.success) {
      onNotify?.(res.error || 'Failed updating employee email permissions.', 'error');
      return;
    }
    onNotify?.('Employee email permissions updated.', 'success');
    await loadAll();
  };

  const mailboxes = health?.mailboxes || [];
  const connectedMailboxes = mailboxes.filter((m) => m.status === 'Connected');

  return (
    <div className="space-y-4 text-xs">
      {/* Top Bar: Provider Connect + Sync + Health Indicators */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 font-black text-sm text-[#0f2145]">
            <Mail className="w-4 h-4 text-[#881337]" />
            <span>CA AI Office — Unified Gmail &amp; Microsoft 365 Inbox</span>
          </div>
          <p className="text-[11px] text-slate-500">
            Official client-isolated OAuth mailboxes · AI Tax/GST notice intelligence · Safe Document Vault ingestion · Human CA Approval Gate
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Official Google Sign-In Branding Button */}
          <button
            type="button"
            disabled={connectingProvider !== null}
            onClick={() => void handleConnectGmail()}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold shadow-2xs cursor-pointer disabled:opacity-50"
          >
            {connectingProvider === 'gmail' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : OFFICIAL_GOOGLE_SVG}
            <span>Sign in with Google (Gmail)</span>
          </button>

          {/* Microsoft 365 / Outlook OAuth Button */}
          <button
            type="button"
            disabled={connectingProvider !== null}
            onClick={() => void handleConnectMicrosoft()}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold shadow-2xs cursor-pointer disabled:opacity-50"
          >
            {connectingProvider === 'outlook' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : MICROSOFT_SVG}
            <span>Connect Outlook / M365</span>
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncMailboxes()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#f5d061] ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Mailboxes'}</span>
          </button>
        </div>
      </div>

      {/* Microsoft 365 / Outlook Setup Guidance or Direct Sign-In Link */}
      {msConfigHint && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              {msConfigHint.launchUrl
                ? 'Continue Microsoft 365 / Outlook Sign-In'
                : 'Microsoft 365 / Outlook Connection Setup'}
            </span>
            <button
              type="button"
              onClick={() => setMsConfigHint(null)}
              className="text-amber-800 hover:text-amber-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px]">
            {msConfigHint.error ||
              'Register this app in Microsoft Entra ID (Azure AD) and add the Secrets below in AI Studio to connect Outlook / Microsoft 365 mailboxes:'}
          </p>
          {msConfigHint.launchUrl && (
            <div>
              <a
                href={msConfigHint.launchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold text-[11px] hover:bg-[#1a3469]"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#f5d061]" />
                <span>Open Microsoft 365 Sign-In Window</span>
              </a>
            </div>
          )}
          <div className="text-[11px] font-mono bg-white/90 border border-amber-200 rounded p-2.5 space-y-1">
            <div>
              <strong>AI Studio Env Vars:</strong>{' '}
              {(msConfigHint.requiredEnvVars || ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID']).join(', ')}
            </div>
            {msConfigHint.redirectUri && (
              <div className="break-all">
                <strong>Dev Callback URL:</strong> {msConfigHint.redirectUri}
              </div>
            )}
            {msConfigHint.sharedRedirectUri && msConfigHint.sharedRedirectUri !== msConfigHint.redirectUri && (
              <div className="break-all">
                <strong>Shared Callback URL:</strong> {msConfigHint.sharedRedirectUri}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'inbox', label: `Unified Inbox (${health?.totalMessagesSynced ?? messages.length})`, icon: <Inbox className="w-3.5 h-3.5" /> },
              { id: 'drafts', label: `AI Drafts & CA Approval (${health?.draftsPendingApprovalCount ?? 0} pending)`, icon: <Sparkles className="w-3.5 h-3.5" /> },
              { id: 'followups', label: `Follow-ups & Escalations (${health?.activeFollowUpsCount ?? 0})`, icon: <Clock className="w-3.5 h-3.5" /> },
              { id: 'accounts', label: `Mailboxes & Health (${connectedMailboxes.length}/${mailboxes.length})`, icon: <Link2 className="w-3.5 h-3.5" /> },
              ...(userIsAdmin
                ? [{ id: 'admin' as const, label: 'Admin Policy & Audit', icon: <Shield className="w-3.5 h-3.5" /> }]
                : []),
            ] as Array<{ id: OfficeSubTab; label: string; icon: React.ReactNode }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                subTab === t.id
                  ? 'bg-[#881337] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500">
          {health && (
            <>
              <span>Manual Match Queue: <strong className="text-[#881337]">{health.awaitingManualMatchCount}</strong></span>
              <span>Vault Docs Saved: <strong className="text-[#0f2145]">{health.attachmentsSavedCount}</strong></span>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: UNIFIED INBOX */}
      {subTab === 'inbox' && (
        <div className="space-y-3">
          {/* Folder + Filters Bar */}
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {FOLDERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFolderFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      folderFilter === f.id
                        ? 'bg-[#0f2145] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <select
                  value={providerFilter}
                  onChange={(e) => setProviderFilter(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2 py-1 text-[11px] bg-white font-semibold"
                >
                  <option value="">All Providers</option>
                  <option value="gmail">Gmail</option>
                  <option value="outlook">Outlook / M365</option>
                </select>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2 py-1 text-[11px] bg-white font-semibold"
                >
                  <option value="">All Departments</option>
                  {EMAIL_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <select
                  value={urgencyFilter}
                  onChange={(e) => setUrgencyFilter(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2 py-1 text-[11px] bg-white font-semibold"
                >
                  <option value="">Any Urgency</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Normal">Normal</option>
                  <option value="Low">Low</option>
                </select>
                <select
                  value={clientFilter}
                  onChange={(e) => setClientFilter(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2 py-1 text-[11px] bg-white font-semibold max-w-[180px]"
                >
                  <option value="">All Authorized Clients</option>
                  {scopedClients.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subject, PAN, GSTIN, sender..."
                  className="border border-slate-300 rounded-lg px-2.5 py-1 text-[11px] w-48"
                />
              </div>
            </div>
          </div>

          {!myPermissions?.canReadInbox && (
            <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 font-semibold">
              Your operator profile does not currently hold Inbox Read permission. Contact Practice Admin.
            </div>
          )}

          {myPermissions?.canReadInbox && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              {/* Message List */}
              <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-[#0f2145] flex items-center justify-between">
                  <span>Messages ({messages.length})</span>
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
                </div>
                <div className="divide-y divide-slate-100">
                  {messages.length === 0 && (
                    <div className="p-6 text-center text-slate-500 space-y-2">
                      <div>No messages in {folderFilter}.</div>
                      {mailboxes.length === 0 && (
                        <div className="text-[11px]">
                          Connect a Gmail or Microsoft 365 / Outlook mailbox above and click Sync Mailboxes.
                        </div>
                      )}
                    </div>
                  )}
                  {messages.map((m) => {
                    const active = m.id === selectedMessageId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMessageId(m.id);
                          setManualClientPick(m.clientMatch.matchedClientCode || '');
                        }}
                        className={`w-full text-left p-3 hover:bg-slate-50 cursor-pointer space-y-1 transition ${
                          active ? 'bg-[#eef3fa]' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {!m.isRead && <span className="w-2 h-2 rounded-full bg-[#881337] shrink-0" />}
                            <span className="font-bold text-slate-900 truncate">
                              {m.fromName || m.fromEmail}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            {m.provider === 'gmail' ? 'Gmail' : 'Outlook'} · {new Date(m.receivedAt).toLocaleDateString('en-IN')}
                          </span>
                        </div>
                        <div className={`text-xs truncate ${!m.isRead ? 'font-bold text-[#0f2145]' : 'text-slate-800'}`}>
                          {m.subject}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{m.snippet}</div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              m.urgency === 'Critical'
                                ? 'bg-rose-100 text-rose-800'
                                : m.urgency === 'High'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {m.classification}
                          </span>
                          {m.clientMatch.status === 'Verified Match' ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                              Client: {m.clientMatch.matchedClientCode}
                            </span>
                          ) : m.clientMatch.status === 'Needs Manual Verification' ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                              Needs Verification
                            </span>
                          ) : null}
                          {m.attachments.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-slate-500 font-mono">
                              <Paperclip className="w-3 h-3" /> {m.attachments.length}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Message Reader & Intelligence Panel */}
              <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                {!selectedMessage && (
                  <div className="py-16 text-center text-slate-400">
                    Select an email to inspect AI tax intelligence, attachments, client mapping, and reply options.
                  </div>
                )}

                {selectedMessage && (
                  <>
                    {/* Header + Action Toolbar */}
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200">
                      <div className="space-y-1 min-w-0 flex-1">
                        <h3 className="font-black text-sm text-[#0f2145]">{selectedMessage.subject}</h3>
                        <div className="text-[11px] text-slate-600">
                          From: <strong>{selectedMessage.fromName}</strong> &lt;{selectedMessage.fromEmail}&gt; ·{' '}
                          <span className="font-mono">{new Date(selectedMessage.receivedAt).toLocaleString()}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Departments: {selectedMessage.departmentLabels.join(', ') || 'General'} · Urgency:{' '}
                          <strong>{selectedMessage.urgency}</strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenReplyDraft(selectedMessage)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#f5d061]" /> AI Reply
                        </button>
                        <button
                          type="button"
                          disabled={busyMsgAction !== null}
                          onClick={() => void handleCreateTaskFromEmail(selectedMessage)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Create Task
                        </button>
                        <button
                          type="button"
                          disabled={busyMsgAction !== null}
                          onClick={() =>
                            void handleMessageQuickAction(
                              selectedMessage,
                              selectedMessage.isRead ? 'mark_unread' : 'mark_read'
                            )
                          }
                          className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 cursor-pointer"
                          title={selectedMessage.isRead ? 'Mark Unread' : 'Mark Read'}
                        >
                          <MailCheck className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyMsgAction !== null}
                          onClick={() => void handleMessageQuickAction(selectedMessage, 'star')}
                          className={`p-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 cursor-pointer ${
                            selectedMessage.isStarred ? 'text-amber-500' : 'text-slate-500'
                          }`}
                          title="Star / Flag"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                        {myPermissions.canDeleteOrArchive && (
                          <>
                            <button
                              type="button"
                              onClick={() => setMsgConfirmAction({ message: selectedMessage, action: 'archive' })}
                              className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-600 cursor-pointer"
                              title="Archive"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setMsgConfirmAction({ message: selectedMessage, action: 'trash' })}
                              className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 cursor-pointer"
                              title="Move to Trash"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Client Verification Guardrail */}
                    <div
                      className={`p-3 rounded-lg border space-y-2 ${
                        selectedMessage.clientMatch.status === 'Verified Match'
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-amber-50 border-amber-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold flex items-center gap-1.5 text-slate-900">
                          {selectedMessage.clientMatch.status === 'Verified Match' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-700" />
                          )}
                          <span>
                            Client Mapping: {selectedMessage.clientMatch.status}
                            {selectedMessage.clientMatch.matchedClientName
                              ? ` — ${selectedMessage.clientMatch.matchedClientName} (${selectedMessage.clientMatch.matchedClientCode})`
                              : ''}
                          </span>
                        </div>
                        <span className="text-[10.5px] font-mono text-slate-600">
                          Confidence {selectedMessage.clientMatch.confidence}%
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700">{selectedMessage.clientMatch.reason}</div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <select
                          value={manualClientPick}
                          onChange={(e) => setManualClientPick(e.target.value)}
                          className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white font-semibold"
                        >
                          <option value="">Select client to verify / override...</option>
                          {scopedClients.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.code} — {c.name} ({c.pan || c.gstin || 'No ID'})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!manualClientPick || busyMsgAction !== null}
                          onClick={() => void handleManualClientMap(selectedMessage.id)}
                          className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                        >
                          Verify &amp; Map Client
                        </button>
                      </div>
                    </div>

                    {/* Extracted Statutory Identifiers */}
                    {(selectedMessage.extractedRefs.pans.length > 0 ||
                      selectedMessage.extractedRefs.gstins.length > 0 ||
                      selectedMessage.extractedRefs.tans.length > 0 ||
                      selectedMessage.extractedRefs.dinOrRefNos.length > 0 ||
                      selectedMessage.extractedRefs.amountsInr.length > 0 ||
                      selectedMessage.extractedRefs.fyDetected) && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="font-bold text-[#0f2145] text-[11px] uppercase tracking-wider">
                          AI Extracted Tax Identifiers
                        </div>
                        <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                          {selectedMessage.extractedRefs.pans.map((p) => (
                            <span key={p} className="px-2 py-0.5 rounded bg-white border border-slate-300">
                              PAN: {p}
                            </span>
                          ))}
                          {selectedMessage.extractedRefs.gstins.map((g) => (
                            <span key={g} className="px-2 py-0.5 rounded bg-white border border-slate-300">
                              GSTIN: {g}
                            </span>
                          ))}
                          {selectedMessage.extractedRefs.tans.map((t) => (
                            <span key={t} className="px-2 py-0.5 rounded bg-white border border-slate-300">
                              TAN: {t}
                            </span>
                          ))}
                          {selectedMessage.extractedRefs.dinOrRefNos.map((d) => (
                            <span key={d} className="px-2 py-0.5 rounded bg-white border border-slate-300">
                              Ref/DIN: {d}
                            </span>
                          ))}
                          {selectedMessage.extractedRefs.fyDetected && (
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-300">
                              FY: {selectedMessage.extractedRefs.fyDetected}
                            </span>
                          )}
                          {selectedMessage.extractedRefs.amountsInr.slice(0, 3).map((amt, i) => (
                            <span key={i} className="px-2 py-0.5 rounded bg-white border border-slate-300">
                              ₹ {amt.toLocaleString('en-IN')}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Email Body */}
                    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/40 whitespace-pre-wrap text-xs text-slate-800 leading-relaxed">
                      {selectedMessage.bodyText || selectedMessage.snippet}
                    </div>

                    {/* Attachments -> Save to Client Master Repository */}
                    {selectedMessage.attachments.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-bold text-[#0f2145] flex items-center gap-1.5">
                          <Paperclip className="w-3.5 h-3.5" />
                          <span>Attachments ({selectedMessage.attachments.length})</span>
                        </div>
                        <div className="space-y-1.5">
                          {selectedMessage.attachments.map((att) => (
                            <div
                              key={att.id}
                              className="p-2.5 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">{att.fileName}</div>
                                <div className="text-[11px] text-slate-500">
                                  {(att.sizeBytes / 1024).toFixed(1)} KB · {att.ingestionStatus}
                                  {att.ingestedSubfolder ? ` · Subfolder: ${att.ingestedSubfolder}` : ''}
                                  {att.ingestionNote ? ` · ${att.ingestionNote}` : ''}
                                </div>
                              </div>
                              {myPermissions.canDownloadAttachments &&
                                att.ingestionStatus !== 'Saved to Repository' && (
                                  <button
                                    type="button"
                                    disabled={busyMsgAction !== null}
                                    onClick={() => void handleIngestAttachment(selectedMessage, att.id)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                                  >
                                    <FolderUp className="w-3.5 h-3.5" />
                                    <span>Save to Client Repository</span>
                                  </button>
                                )}
                              {att.ingestionStatus === 'Saved to Repository' && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-100 text-emerald-800 font-bold text-[10.5px]">
                                  <FileCheck2 className="w-3.5 h-3.5" /> Saved
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AI DRAFTS & CA APPROVAL QUEUE */}
      {subTab === 'drafts' && (
        <div className="space-y-4">
          <form
            onSubmit={handleGenerateDraft}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="font-bold text-[#0f2145] text-sm flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#881337]" />
              <span>AI CA Office Email Composer (12 Statutory Categories · CA Approval Gate Active)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-bold text-slate-700">Email Category</span>
                <select
                  value={genCategory}
                  onChange={(e) => setGenCategory(e.target.value as EmailDraftCategory)}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                >
                  {EMAIL_DRAFT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-bold text-slate-700">Send From Mailbox</span>
                <select
                  value={genMailboxId}
                  onChange={(e) => setGenMailboxId(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                >
                  <option value="">Default Connected Mailbox</option>
                  {mailboxes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.provider === 'gmail' ? 'Gmail' : 'Outlook'} — {m.emailAddress} ({m.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-bold text-slate-700">Client Scope</span>
                <select
                  value={genClientCode}
                  onChange={(e) => setGenClientCode(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                >
                  <option value="">General / No Client</option>
                  {scopedClients.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-bold text-slate-700">Recipient Email(s)</span>
                <input
                  type="text"
                  value={genTo}
                  onChange={(e) => setGenTo(e.target.value)}
                  placeholder="client@domain.com"
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </label>
            </div>

            <textarea
              rows={2}
              value={genContext}
              onChange={(e) => setGenContext(e.target.value)}
              placeholder="Optional instructions or points to include in the drafted communication..."
              className="w-full border border-slate-300 rounded-lg p-2.5"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Policy: {policy?.approvalBeforeSendDefault ? 'CA Approval required before sending' : 'Safe routine categories checked'}
              </span>
              <button
                type="submit"
                disabled={generatingDraft || !myPermissions?.canCreateDrafts}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {generatingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#f5d061]" />}
                <span>{generatingDraft ? 'Drafting...' : 'Generate AI Draft'}</span>
              </button>
            </div>
          </form>

          {/* Draft Queue + Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-[#0f2145]">
                Draft Queue ({drafts.length})
              </div>
              <div className="divide-y divide-slate-100">
                {drafts.length === 0 && (
                  <div className="p-6 text-center text-slate-400">No drafts created yet.</div>
                )}
                {drafts.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDraftId(d.id)}
                    className={`w-full text-left p-3 hover:bg-slate-50 cursor-pointer space-y-1 ${
                      d.id === selectedDraftId ? 'bg-[#eef3fa]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">{d.subject}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          d.status === 'Sent' || d.status === 'Auto-Sent Safe'
                            ? 'bg-emerald-100 text-emerald-800'
                            : d.status === 'Approved Ready'
                            ? 'bg-indigo-100 text-indigo-800'
                            : d.status === 'Rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {d.category} · To: {d.to.join(', ') || 'Unspecified'} · {d.clientCode || 'General'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              {!editDraft && (
                <div className="py-12 text-center text-slate-400">Select a draft to review, approve, or send.</div>
              )}
              {editDraft && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <div>
                      <div className="font-bold text-[#0f2145]">{editDraft.category}</div>
                      <div className="text-[11px] text-slate-500">
                        Status: <strong>{editDraft.status}</strong> · Provider: {editDraft.provider.toUpperCase()}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {userIsAdmin &&
                        editDraft.status !== 'Sent' &&
                        editDraft.status !== 'Approved Ready' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleApproveDraft(editDraft.id, 'Approve')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" /> CA Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleApproveDraft(editDraft.id, 'Reject')}
                              className="px-2.5 py-1.5 rounded-lg border border-rose-300 text-rose-800 hover:bg-rose-50 font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      {editDraft.status !== 'Sent' && (
                        <button
                          type="button"
                          onClick={() => setSendConfirmDraft(editDraft)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5 text-[#f5d061]" /> Send Email
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-bold text-slate-700">To</span>
                      <input
                        type="text"
                        disabled={editDraft.status === 'Sent'}
                        value={editDraft.to.join(', ')}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            to: e.target.value.split(/[,;]/).map((x) => x.trim()).filter(Boolean),
                          })
                        }
                        className="border border-slate-300 rounded px-2.5 py-1.5"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-bold text-slate-700">CC</span>
                      <input
                        type="text"
                        disabled={editDraft.status === 'Sent'}
                        value={editDraft.cc.join(', ')}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            cc: e.target.value.split(/[,;]/).map((x) => x.trim()).filter(Boolean),
                          })
                        }
                        className="border border-slate-300 rounded px-2.5 py-1.5"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="font-bold text-slate-700">Subject</span>
                    <input
                      type="text"
                      disabled={editDraft.status === 'Sent'}
                      value={editDraft.subject}
                      onChange={(e) => setEditDraft({ ...editDraft, subject: e.target.value })}
                      className="border border-slate-300 rounded px-2.5 py-1.5 font-semibold"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-bold text-slate-700">Body</span>
                    <textarea
                      rows={8}
                      disabled={editDraft.status === 'Sent'}
                      value={editDraft.bodyText}
                      onChange={(e) => setEditDraft({ ...editDraft, bodyText: e.target.value })}
                      className="border border-slate-300 rounded p-2.5 leading-relaxed"
                    />
                  </label>

                  {editDraft.status !== 'Sent' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingDraft}
                        onClick={() => void handleSaveEditedDraft()}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold cursor-pointer"
                      >
                        {savingDraft ? 'Saving...' : 'Save Draft Edits'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FOLLOW-UPS & ESCALATIONS */}
      {subTab === 'followups' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateFollowUp}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#0f2145] text-sm">
                Automated Follow-Up &amp; CA Escalation Scheduler
              </div>
              <button
                type="button"
                disabled={fuBusy}
                onClick={() => void handleProcessDueFollowUps()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <Clock className="w-3.5 h-3.5 text-[#f5d061]" />
                <span>Process Due Reminders &amp; Escalate</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <select
                value={fuClientCode}
                onChange={(e) => setFuClientCode(e.target.value)}
                className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold"
              >
                {scopedClients.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              <input
                type="email"
                value={fuEmail}
                onChange={(e) => setFuEmail(e.target.value)}
                placeholder="Client recipient email"
                className="border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
              <input
                type="text"
                value={fuSubject}
                onChange={(e) => setFuSubject(e.target.value)}
                placeholder="Subject / Missing doc description"
                className="border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
              <input
                type="date"
                value={fuDueDate}
                onChange={(e) => setFuDueDate(e.target.value)}
                className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={fuIntervalDays}
                  onChange={(e) => setFuIntervalDays(Number(e.target.value) || 3)}
                  title="Interval Days"
                  className="w-16 border border-slate-300 rounded-lg px-2 py-1.5 font-mono"
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={fuMaxReminders}
                  onChange={(e) => setFuMaxReminders(Number(e.target.value) || 3)}
                  title="Max Reminders before Escalation"
                  className="w-16 border border-slate-300 rounded-lg px-2 py-1.5 font-mono"
                />
                <button
                  type="submit"
                  disabled={fuBusy}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2 px-3">Client / Subject</th>
                  <th className="py-2 px-3">Recipient</th>
                  <th className="py-2 px-3 text-center">Reminders</th>
                  <th className="py-2 px-3">Due / Next</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {followUps.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">
                        {f.clientCode} — {f.subject}
                      </div>
                      <div className="text-[11px] text-slate-500">{f.category} · FY {f.fy}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">{f.toEmail}</td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {f.reminderCount} / {f.maxReminders}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      <div>Due: {f.dueDate}</div>
                      {f.nextReminderAt && <div>Next: {f.nextReminderAt.slice(0, 10)}</div>}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10.5px] ${
                          f.status === 'Escalated to CA'
                            ? 'bg-rose-100 text-rose-800'
                            : f.status.startsWith('Stopped')
                            ? 'bg-emerald-100 text-emerald-800'
                            : f.status === 'Active'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {f.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1">
                      {f.status === 'Active' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void updateEmailFollowUpApi(f.id, 'Paused', 'Paused manually').then(() => loadAll())
                            }
                            className="p-1 rounded border border-slate-300 hover:bg-slate-100 cursor-pointer"
                            title="Pause"
                          >
                            <PauseCircle className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void updateEmailFollowUpApi(
                                f.id,
                                'Stopped - Documents Completed',
                                'Documents completed manually'
                              ).then(() => loadAll())
                            }
                            className="p-1 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Mark Documents Completed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {f.status === 'Paused' && (
                        <button
                          type="button"
                          onClick={() => void updateEmailFollowUpApi(f.id, 'Active').then(() => loadAll())}
                          className="p-1 rounded border border-slate-300 hover:bg-slate-100 cursor-pointer"
                          title="Resume"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {followUps.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      No follow-up workflows scheduled.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: ACCOUNTS & HEALTH DASHBOARD */}
      {subTab === 'accounts' && (
        <div className="space-y-4">
          {health && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {[
                { label: 'Connected Boxes', val: connectedMailboxes.length },
                { label: 'Emails Synced', val: health.totalMessagesSynced },
                { label: 'Unread Emails', val: health.unreadCount },
                { label: 'Manual Match Queue', val: health.awaitingManualMatchCount },
                { label: 'Vault Attachments', val: health.attachmentsSavedCount },
                { label: 'Pending CA Approval', val: health.draftsPendingApprovalCount },
                { label: 'Escalated Follow-ups', val: health.escalationsCount },
              ].map((m) => (
                <div key={m.label} className="p-3 rounded-xl border border-slate-200 bg-white">
                  <div className="text-[10.5px] text-slate-500">{m.label}</div>
                  <div className="text-lg font-black text-[#0f2145] tabular-nums">{m.val}</div>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#0f2145] text-sm">
                Connected Office Mailboxes ({mailboxes.length})
              </div>
              <span className="text-[11px] text-slate-500">{health?.pollingModeNote}</span>
            </div>

            {mailboxes.length === 0 && (
              <div className="p-6 text-center text-slate-500 border border-dashed border-slate-300 rounded-xl">
                No mailboxes connected yet. Use <strong>Sign in with Google (Gmail)</strong> or{' '}
                <strong>Connect Outlook / M365</strong> above to link your firm mailboxes.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {mailboxes.map((mb) => {
                const isGmailNoToken = mb.provider === 'gmail' && !getActiveGmailToken(mb.emailAddress);
                return (
                  <div key={mb.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {mb.provider === 'gmail' ? OFFICIAL_GOOGLE_SVG : MICROSOFT_SVG}
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{mb.emailAddress}</div>
                          <div className="text-[11px] text-slate-500">
                            {mb.accountType || mb.provider.toUpperCase()} · Assigned users:{' '}
                            {mb.assignedUserIds.length || 'Admin Only'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          mb.status === 'Connected' && !isGmailNoToken
                            ? 'bg-emerald-100 text-emerald-800'
                            : mb.status === 'Disconnected'
                            ? 'bg-slate-100 text-slate-600'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {isGmailNoToken && mb.status === 'Connected' ? 'Session Re-auth Needed' : mb.status}
                      </span>
                    </div>

                    {mb.lastError && (
                      <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded p-1.5">
                        {mb.lastError}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {mb.provider === 'gmail' && (isGmailNoToken || mb.status !== 'Connected') ? (
                        <button
                          type="button"
                          onClick={() => void handleConnectGmail()}
                          className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                        >
                          Reconnect Gmail
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleVerifyMailbox(mb)}
                          className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50 font-bold text-[11px] cursor-pointer"
                        >
                          Verify Live
                        </button>
                      )}
                      {userIsAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setAssigningMailbox(mb);
                            setAssignUserIdsDraft(mb.assignedUserIds || []);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50 font-bold text-[11px] cursor-pointer"
                        >
                          <Users className="w-3 h-3" /> Assign Staff
                        </button>
                      )}
                      {userIsAdmin && mb.status !== 'Disconnected' && (
                        <button
                          type="button"
                          onClick={() => void handleDisconnectMailbox(mb)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold text-[11px] cursor-pointer"
                        >
                          <Unplug className="w-3 h-3" /> Disconnect
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {health && health.recentErrors.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-white p-4 space-y-2">
              <div className="font-bold text-rose-800 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                <span>Sync &amp; OAuth Error Log ({health.recentErrors.length})</span>
              </div>
              <div className="divide-y divide-slate-100">
                {health.recentErrors.map((err) => (
                  <div key={err.id} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                    <div>
                      <strong>[{err.provider.toUpperCase()}] {err.mailboxEmail}:</strong> {err.error}
                    </div>
                    <span className="font-mono text-slate-400 shrink-0">
                      {new Date(err.at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ADMIN POLICY, EMPLOYEE EMAIL CONTROLS & AUDIT LOGS */}
      {subTab === 'admin' && userIsAdmin && policy && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Firm Email Office Policy */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="font-bold text-[#0f2145] text-sm flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[#881337]" />
                <span>Firm Email Governance Policy</span>
              </div>
              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.approvalBeforeSendDefault}
                  onChange={(e) =>
                    setPolicy({ ...policy, approvalBeforeSendDefault: e.target.checked })
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Require CA Approval Before Sending</div>
                  <div className="text-[11px] text-slate-500">
                    All AI-drafted client emails stay in Awaiting CA Approval until approved by Partner/Admin.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.allowSafeRoutineAutoSend}
                  onChange={(e) =>
                    setPolicy({ ...policy, allowSafeRoutineAutoSend: e.target.checked })
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Allow Limited Safe Routine Auto-Send</div>
                  <div className="text-[11px] text-slate-500">
                    Never allowed for tax notices, demand acceptance, statutory legal opinions, or penalty replies.
                  </div>
                </div>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-bold text-slate-700">Polling Fallback Interval (Minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={policy.pollingIntervalMinutes}
                  onChange={(e) =>
                    setPolicy({ ...policy, pollingIntervalMinutes: Math.max(1, Number(e.target.value) || 5) })
                  }
                  className="border border-slate-300 rounded px-2.5 py-1.5 font-mono w-32"
                />
              </label>

              <button
                type="button"
                onClick={() => void handleSavePolicy()}
                className="px-4 py-2 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                Save Firm Email Policy
              </button>
            </div>

            {/* Per-Employee Email Permissions */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[#0f2145] text-sm flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#881337]" />
                  <span>Employee Email Permissions</span>
                </div>
                <select
                  value={adminSelectedUserId}
                  onChange={(e) => setAdminSelectedUserId(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2.5 py-1 font-bold"
                >
                  {(state.appUsers || []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { key: 'enabled' as const, label: 'CA AI Office Enabled' },
                  { key: 'allowedClientScopeOnly' as const, label: 'Assigned Clients Only' },
                  { key: 'canReadInbox' as const, label: 'Read Allocated Inbox' },
                  { key: 'canDownloadAttachments' as const, label: 'Save Attachments to Repo' },
                  { key: 'canCreateDrafts' as const, label: 'Generate AI Drafts' },
                  { key: 'canSendEmailWithoutApproval' as const, label: 'Direct Send (No CA Approval)' },
                  { key: 'canDeleteOrArchive' as const, label: 'Archive / Trash Emails' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between p-2 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                  >
                    <span className="font-semibold text-slate-800">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(adminUserPermDraft[item.key])}
                      onChange={(e) =>
                        setAdminUserPermDraft((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                    />
                  </label>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void handleSaveEmployeePerms()}
                className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
              >
                Save Employee Email Access
              </button>
            </div>
          </div>

          {/* Immutable Email Audit Log */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="font-bold text-[#0f2145]">Immutable Email Office Audit Log ({auditLogs.length})</div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                  <div>
                    <strong className="text-[#0f2145]">{log.action}</strong> ({log.outcome}) · {log.detail} ·{' '}
                    <span className="font-mono text-slate-500">{log.userName}</span>
                  </div>
                  <span className="font-mono text-slate-400 shrink-0">
                    {new Date(log.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <div className="p-4 text-center text-slate-400">No email office events recorded yet.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Dialog Before Sending Email */}
      {sendConfirmDraft && (
        <div className="fixed inset-0 z-70 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-[#881337] text-white flex items-center justify-between">
              <strong className="text-xs flex items-center gap-1.5">
                <Send className="w-4 h-4 text-[#f5d061]" /> Confirm Real Email Dispatch
              </strong>
              <button type="button" onClick={() => setSendConfirmDraft(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-700">
                You are about to send a live external email through{' '}
                <strong>{sendConfirmDraft.provider.toUpperCase()}</strong>:
              </p>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-[11px]">
                <div><strong>To:</strong> {sendConfirmDraft.to.join(', ') || 'No recipients!'}</div>
                {sendConfirmDraft.cc.length > 0 && <div><strong>CC:</strong> {sendConfirmDraft.cc.join(', ')}</div>}
                <div><strong>Subject:</strong> {sendConfirmDraft.subject}</div>
                <div><strong>Client:</strong> {sendConfirmDraft.clientCode || 'General'}</div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSendConfirmDraft(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sendingEmail}
                  onClick={() => void handleConfirmSendEmail()}
                  className="px-4 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {sendingEmail ? 'Sending...' : 'Confirm & Send Email'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Dialog Before Archive / Trash */}
      {msgConfirmAction && (
        <div className="fixed inset-0 z-70 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full border border-slate-200 shadow-2xl overflow-hidden p-4 space-y-3 text-xs">
            <div className="font-bold text-sm text-[#0f2145]">
              Confirm {msgConfirmAction.action === 'trash' ? 'Move to Trash' : 'Archive Message'}
            </div>
            <p className="text-slate-600">
              Proceed with {msgConfirmAction.action} for "{msgConfirmAction.message.subject}"? This syncs with your connected{' '}
              {msgConfirmAction.message.provider.toUpperCase()} mailbox.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMsgConfirmAction(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = msgConfirmAction;
                  setMsgConfirmAction(null);
                  await handleMessageQuickAction(target.message, target.action);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
              >
                Confirm {msgConfirmAction.action === 'trash' ? 'Trash' : 'Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mailbox Staff Assignment Modal */}
      {assigningMailbox && (
        <div className="fixed inset-0 z-70 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-2xl p-4 space-y-3 text-xs">
            <div className="font-bold text-sm text-[#0f2145]">
              Allocate Staff to {assigningMailbox.emailAddress}
            </div>
            <div className="space-y-1.5">
              {(state.appUsers || []).map((u) => {
                const checked = assignUserIdsDraft.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className="flex items-center justify-between p-2 rounded border border-slate-200 cursor-pointer"
                  >
                    <span>
                      <strong>{u.name}</strong> ({u.role})
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setAssignUserIdsDraft((prev) =>
                          e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                        )
                      }
                    />
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssigningMailbox(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await assignMailboxUsersApi(assigningMailbox.id, assignUserIdsDraft);
                  if (res.success) {
                    onNotify?.('Updated mailbox staff assignment.', 'success');
                    setAssigningMailbox(null);
                    await loadAll();
                  } else {
                    onNotify?.(res.error || 'Failed updating assignment.', 'error');
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                Save Allocation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
