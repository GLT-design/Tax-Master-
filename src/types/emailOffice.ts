export type EmailProvider = 'gmail' | 'outlook';

export type EmailFolder = 'inbox' | 'sent' | 'drafts' | 'archived' | 'important' | 'spam';

export type EmailConnectionStatus =
  | 'Connected'
  | 'Needs OAuth'
  | 'Token Expired'
  | 'Error'
  | 'Env Not Configured'
  | 'Disconnected';

export type EmailClassificationCategory =
  | 'Tax Notice'
  | 'Demand / Intimation'
  | 'Refund Update'
  | 'Filing Acknowledgement'
  | 'Client Document Submission'
  | 'Verification / Query'
  | 'Compliance Deadline'
  | 'Internal / Advisory'
  | 'Uncertain / General';

export type EmailDraftCategory =
  | 'Missing Document Request'
  | 'Monthly Compliance Reminder'
  | 'GST Query / Reconciliation Follow-up'
  | 'ITR Filing Update / Clarification'
  | 'TDS Mismatch / Default Follow-up'
  | 'Tax Notice Acknowledgement / Clarification'
  | 'Document Receipt Confirmation'
  | 'Fee / Invoice Reminder'
  | 'Audit Working Paper Request'
  | 'Signature / Approval Request'
  | 'Appointment / Hearing Scheduling'
  | 'Client Clarification Reply';

export const EMAIL_DRAFT_CATEGORIES: EmailDraftCategory[] = [
  'Missing Document Request',
  'Monthly Compliance Reminder',
  'GST Query / Reconciliation Follow-up',
  'ITR Filing Update / Clarification',
  'TDS Mismatch / Default Follow-up',
  'Tax Notice Acknowledgement / Clarification',
  'Document Receipt Confirmation',
  'Fee / Invoice Reminder',
  'Audit Working Paper Request',
  'Signature / Approval Request',
  'Appointment / Hearing Scheduling',
  'Client Clarification Reply',
];

export const EMAIL_DEPARTMENTS = [
  'Income Tax',
  'GST',
  'TDS/TCS',
  'Audit & Assurance',
  'Accounting',
  'ROC / Corporate',
  'Payroll & HR',
  'Practice Admin & Billing',
] as const;

export type EmailDepartmentTag = (typeof EMAIL_DEPARTMENTS)[number];

export interface EmailMailboxConnection {
  id: string;
  provider: EmailProvider;
  emailAddress: string;
  displayName: string;
  tenantId?: string;
  accountType?: 'Google Workspace' | 'Gmail Personal' | 'Microsoft 365 Business' | 'Entra ID' | 'Outlook Personal';
  status: EmailConnectionStatus;
  scopes: string[];
  connectedByUserId: string;
  connectedByUserName: string;
  connectedAt: string;
  lastVerifiedAt?: string;
  lastSyncAt?: string;
  lastError?: string;
  assignedUserIds: string[];
  historyId?: string;
  deltaLink?: string;
  subscriptionId?: string;
  subscriptionExpiresAt?: string;
  webhookStatus: 'Active' | 'Polling Fallback' | 'Not Configured' | 'Error';
}

export interface UnifiedEmailAttachment {
  id: string;
  providerAttachmentId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  scanStatus: 'Pending' | 'Verified Safe' | 'Blocked Unsupported' | 'Duplicate Skipped';
  ingestedDocId?: string;
  ingestedSubfolder?: string;
  ingestionStatus:
    | 'Pending'
    | 'Saved to Repository'
    | 'Duplicate Skipped'
    | 'Needs Classification'
    | 'Error';
  ingestionNote?: string;
}

export interface EmailClientMatchResult {
  status: 'Verified Match' | 'Needs Manual Verification' | 'Unmatched';
  matchedClientCode?: string;
  matchedClientName?: string;
  confidence: number;
  matchedBy: Array<'Email' | 'PAN' | 'GSTIN' | 'TAN' | 'Context'>;
  candidateCodes?: string[];
  reason: string;
}

export interface UnifiedEmailMessage {
  id: string;
  mailboxId: string;
  provider: EmailProvider;
  providerMessageId: string;
  threadId: string;
  folder: EmailFolder;
  subject: string;
  fromName: string;
  fromEmail: string;
  to: string[];
  cc: string[];
  receivedAt: string;
  sentAt?: string;
  snippet: string;
  bodyText: string;
  isRead: boolean;
  isStarred: boolean;
  departmentLabels: string[];
  classification: EmailClassificationCategory;
  urgency: 'Critical' | 'High' | 'Normal' | 'Low';
  clientMatch: EmailClientMatchResult;
  extractedRefs: {
    pans: string[];
    gstins: string[];
    tans: string[];
    amountsInr: number[];
    dates: string[];
    dinOrRefNos: string[];
    fyDetected?: string;
  };
  attachments: UnifiedEmailAttachment[];
  linkedTaskId?: string;
  linkedAssignmentId?: string;
  followUpId?: string;
  syncedAt: string;
}

export interface EmailDraftRecord {
  id: string;
  mailboxId: string;
  provider: EmailProvider;
  clientCode?: string;
  clientName?: string;
  threadId?: string;
  replyToMessageId?: string;
  category: EmailDraftCategory;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  attachmentDocIds: string[];
  signatureText?: string;
  requiresCaApproval: boolean;
  approvedByUserId?: string;
  approvedByUserName?: string;
  approvedAt?: string;
  rejectionReason?: string;
  status: 'Draft' | 'Awaiting CA Approval' | 'Approved Ready' | 'Sent' | 'Rejected' | 'Auto-Sent Safe';
  sentAt?: string;
  providerSentId?: string;
  sendError?: string;
  createdByUserId: string;
  createdByUserName: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailFollowUpRecord {
  id: string;
  clientCode: string;
  clientName: string;
  fy: string;
  category: string;
  subject: string;
  toEmail: string;
  mailboxId: string;
  dueDate: string;
  reminderIntervalDays: number;
  reminderCount: number;
  maxReminders: number;
  lastReminderSentAt?: string;
  nextReminderAt?: string;
  status:
    | 'Active'
    | 'Paused'
    | 'Stopped - Reply Received'
    | 'Stopped - Documents Completed'
    | 'Escalated to CA'
    | 'Closed';
  stopReason?: string;
  linkedDraftIds: string[];
  history: Array<{ at: string; event: string; actor: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface UserEmailPermissions {
  enabled: boolean;
  assignedMailboxIds: string[];
  allowedClientScopeOnly: boolean;
  canReadInbox: boolean;
  canDownloadAttachments: boolean;
  canCreateDrafts: boolean;
  canSendEmailWithoutApproval: boolean;
  canDeleteOrArchive: boolean;
  dailySendLimit: number;
}

export interface EmailOfficePolicy {
  approvalBeforeSendDefault: boolean;
  allowSafeRoutineAutoSend: boolean;
  safeAutoSendCategories: EmailDraftCategory[];
  blockedAutoSendKeywords: string[];
  maxAttachmentBytes: number;
  allowedExtensions: string[];
  pollingIntervalMinutes: number;
  updatedAt: string;
  updatedBy: string;
}

export interface EmailAuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: string;
  provider?: EmailProvider;
  mailboxId?: string;
  mailboxEmail?: string;
  clientCode?: string;
  action: string;
  targetId?: string;
  outcome: 'Success' | 'Denied' | 'Failed' | 'Awaiting Approval';
  detail: string;
}

export interface EmailHealthErrorEntry {
  id: string;
  at: string;
  provider: EmailProvider;
  mailboxId?: string;
  mailboxEmail: string;
  error: string;
  recoverable: boolean;
}

export interface EmailHealthSnapshot {
  mailboxes: EmailMailboxConnection[];
  totalMessagesSynced: number;
  unreadCount: number;
  awaitingManualMatchCount: number;
  attachmentsSavedCount: number;
  draftsPendingApprovalCount: number;
  activeFollowUpsCount: number;
  escalationsCount: number;
  recentErrors: EmailHealthErrorEntry[];
  pollingModeNote: string;
  microsoftOAuthConfigured: boolean;
}
