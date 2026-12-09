import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, OAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';
import { CloudAppCheckStatus } from './types';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

const DEFAULT_PROVISIONED_FIRESTORE_DB_ID =
  'ai-studio-tdscomplianceman-09e4b831-c8bd-4ff6-8d6d-f51895c6bcdd';
const firestoreDbId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  DEFAULT_PROVISIONED_FIRESTORE_DB_ID;

export const db = (() => {
  try {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 15 },
          ignoreUndefinedProperties: true,
        },
        firestoreDbId
      );
    }
    return getFirestore(app, firestoreDbId);
  } catch {
    return getFirestore(app, firestoreDbId);
  }
})();

export const storage = getStorage(app);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/meetings.space.created',
  'https://www.googleapis.com/auth/meetings.space.readonly',
  'https://www.googleapis.com/auth/meetings.space.settings',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.acls.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.calendars',
  'https://www.googleapis.com/auth/calendar.calendars.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.events.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
  'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  'https://www.googleapis.com/auth/calendar.events.public.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.settings.readonly',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/presentations.readonly',
] as const;

export const GOOGLE_SHEETS_SCOPES = GOOGLE_WORKSPACE_SCOPES;

export const GMAIL_WORKSPACE_SCOPES = GOOGLE_WORKSPACE_SCOPES;

export function createGoogleWorkspaceOAuthProvider(
  scopes: readonly string[] = GOOGLE_WORKSPACE_SCOPES
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of scopes) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent select_account' });
  return provider;
}

export function createGmailOAuthProvider(): GoogleAuthProvider {
  return createGoogleWorkspaceOAuthProvider(GOOGLE_WORKSPACE_SCOPES);
}

export function createGoogleSheetsOAuthProvider(): GoogleAuthProvider {
  return createGoogleWorkspaceOAuthProvider(GOOGLE_WORKSPACE_SCOPES);
}

export const microsoftProvider = new OAuthProvider('microsoft.com');
microsoftProvider.setCustomParameters({ prompt: 'select_account' });
microsoftProvider.addScope('User.Read');
microsoftProvider.addScope('Mail.Read');
microsoftProvider.addScope('Mail.ReadWrite');
microsoftProvider.addScope('Mail.Send');

export function getCloudCapabilityStatus(appCheckConfiguredServer = false): CloudAppCheckStatus {
  const fcmSupported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator;
  const fcmPermission: CloudAppCheckStatus['fcmPermission'] = fcmSupported
    ? (Notification.permission as CloudAppCheckStatus['fcmPermission'])
    : 'unsupported';
  return {
    appCheckConfigured: appCheckConfiguredServer,
    appCheckMode: appCheckConfiguredServer ? 'Production' : 'Readiness Verification',
    fcmSupported,
    fcmPermission,
    offlinePersistenceEnabled: typeof window !== 'undefined' && 'indexedDB' in window,
    securityRulesVersion: 'v2-strict-rbac',
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function verifyFirestoreConfigViaRest(): Promise<boolean> {
  if (typeof fetch !== 'function' || !firebaseConfig.projectId || !firebaseConfig.apiKey) {
    return false;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(firestoreDbId)}/documents/test/connection?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const response = await fetch(endpoint, {
      method: 'GET',
      signal: controller?.signal,
    });
    // 200 (doc exists) or 404 (doc absent, rules & config valid) confirms Firestore is reachable & configured properly
    return response.status === 200 || response.status === 404;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      const restReachable = await verifyFirestoreConfigViaRest();
      if (restReachable) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        try {
          await getDocFromServer(doc(db, 'test', 'connection'));
          return;
        } catch {
          // Config and REST endpoint verified reachable; transient WebChannel wakeup only
          return;
        }
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  void testConnection();
}

export { app, firebaseConfig };

