import { AppUser, ClientPermissionSet, PayrollRoleCategory } from '../types';

export type ClientPermissionKey = keyof ClientPermissionSet;

export const CLIENT_PERMISSION_LABELS: Array<{
  key: ClientPermissionKey;
  label: string;
  description: string;
  group: 'Client Master' | 'Portal Vault' | 'Documents & Governance';
}> = [
  {
    key: 'createClient',
    label: 'Create Client',
    description: 'Register new clients into Centralized Client Master & 1:1 sync',
    group: 'Client Master',
  },
  {
    key: 'editClient',
    label: 'Edit Client',
    description: 'Update entity profiles, addresses, registrations & relationships',
    group: 'Client Master',
  },
  {
    key: 'deleteClient',
    label: 'Delete Client',
    description: 'Permanently delete client & deductor records (Archive preferred)',
    group: 'Client Master',
  },
  {
    key: 'viewClient',
    label: 'View Client',
    description: 'Open Client Master directory and 14-tab 360° profile view',
    group: 'Client Master',
  },
  {
    key: 'viewPortalCredentials',
    label: 'View Portal Credentials',
    description: 'Inspect masked portal profiles & unlock AES-256 credentials',
    group: 'Portal Vault',
  },
  {
    key: 'editPortalCredentials',
    label: 'Edit Portal Credentials',
    description: 'Add, rotate, disable or delete encrypted portal credentials',
    group: 'Portal Vault',
  },
  {
    key: 'uploadDocuments',
    label: 'Upload Documents',
    description: 'Upload files & create versions in Master Document Repository',
    group: 'Documents & Governance',
  },
  {
    key: 'deleteDocuments',
    label: 'Delete Documents',
    description: 'Remove or purge archived files from Document Repository',
    group: 'Documents & Governance',
  },
  {
    key: 'downloadDocuments',
    label: 'Download Documents',
    description: 'Download single documents or bulk ZIP client archives',
    group: 'Documents & Governance',
  },
  {
    key: 'approveClientMasterChanges',
    label: 'Approve Client Changes',
    description: 'Maker-checker approval for sensitive PAN, GSTIN, Bank & Constitution changes',
    group: 'Documents & Governance',
  },
  {
    key: 'viewClientAuditLogs',
    label: 'View Client Audit Logs',
    description: 'Inspect complete Client Master, Sync & Document audit trails',
    group: 'Documents & Governance',
  },
];

export function resolveRoleCategory(roleOrCategory?: string): PayrollRoleCategory {
  const s = String(roleOrCategory || '').trim().toLowerCase();
  if (s === 'super admin' || s === 'admin') return 'Admin';
  if (s === 'manager' || s === 'reviewer') return 'Manager';
  if (s === 'team leader') return 'Team Leader';
  return 'Articles';
}

export function getDefaultClientPermissions(roleOrCategory?: string): ClientPermissionSet {
  const cat = resolveRoleCategory(roleOrCategory);
  if (cat === 'Admin') {
    return {
      createClient: true,
      editClient: true,
      deleteClient: true,
      viewClient: true,
      viewPortalCredentials: true,
      editPortalCredentials: true,
      uploadDocuments: true,
      deleteDocuments: true,
      downloadDocuments: true,
      approveClientMasterChanges: true,
      viewClientAuditLogs: true,
    };
  }
  if (cat === 'Manager') {
    return {
      createClient: true,
      editClient: true,
      deleteClient: false,
      viewClient: true,
      viewPortalCredentials: true,
      editPortalCredentials: true,
      uploadDocuments: true,
      deleteDocuments: true,
      downloadDocuments: true,
      approveClientMasterChanges: true,
      viewClientAuditLogs: true,
    };
  }
  if (cat === 'Team Leader') {
    return {
      createClient: true,
      editClient: true,
      deleteClient: false,
      viewClient: true,
      viewPortalCredentials: true,
      editPortalCredentials: false,
      uploadDocuments: true,
      deleteDocuments: false,
      downloadDocuments: true,
      approveClientMasterChanges: false,
      viewClientAuditLogs: true,
    };
  }
  // Articles / Staff
  return {
    createClient: false,
    editClient: true,
    deleteClient: false,
    viewClient: true,
    viewPortalCredentials: false,
    editPortalCredentials: false,
    uploadDocuments: true,
    deleteDocuments: false,
    downloadDocuments: true,
    approveClientMasterChanges: false,
    viewClientAuditLogs: false,
  };
}

export function getEffectiveClientPermissions(user?: AppUser | null): ClientPermissionSet {
  if (!user) return getDefaultClientPermissions('Admin');
  const rawRole = user.roleCategory || user.role;
  const base = getDefaultClientPermissions(rawRole === 'Super Admin' ? 'Admin' : rawRole);
  return {
    ...base,
    ...(user.clientPermissions || {}),
  };
}

export function hasClientPermission(
  user: AppUser | null | undefined,
  permission: ClientPermissionKey
): boolean {
  if (!user) return true;
  if (user.role === 'Super Admin' || user.roleCategory === 'Super Admin') {
    return true;
  }
  const docLevel = user.documentAccessLevel;
  if (docLevel === 'None' && (permission === 'uploadDocuments' || permission === 'downloadDocuments' || permission === 'deleteDocuments')) {
    return false;
  }
  if (docLevel === 'View Only' && (permission === 'uploadDocuments' || permission === 'deleteDocuments')) {
    return false;
  }
  if (docLevel === 'Upload & View' && permission === 'deleteDocuments') {
    return false;
  }
  if (user.role === 'Admin' || user.roleCategory === 'Admin') {
    return user.clientPermissions?.[permission] ?? true;
  }
  const effective = getEffectiveClientPermissions(user);
  return Boolean(effective[permission]);
}
