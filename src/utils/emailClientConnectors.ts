import { GoogleAuthProvider, OAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  auth,
  createGoogleSheetsOAuthProvider,
  createGoogleWorkspaceOAuthProvider,
  microsoftProvider,
} from '../firebase';

interface WorkspaceMemoryTokenEntry {
  email: string;
  displayName: string;
  accessToken: string;
  expiresAt: number;
}

// Strict security policy: Google Workspace OAuth tokens live ONLY in active browser JS memory
// (never persisted to localStorage, sessionStorage, IndexedDB, or server plaintext logs).
const gmailMemoryTokens = new Map<string, WorkspaceMemoryTokenEntry>();
let isGoogleSigningIn = false;

if (typeof window !== 'undefined') {
  onAuthStateChanged(auth, (fbUser) => {
    if (!fbUser && !isGoogleSigningIn) {
      gmailMemoryTokens.clear();
    }
  });
}

function purgeExpiredWorkspaceTokens(): void {
  const now = Date.now();
  for (const [k, v] of gmailMemoryTokens.entries()) {
    if (now > v.expiresAt) gmailMemoryTokens.delete(k);
  }
}

export function getActiveGmailToken(emailHint?: string): string | undefined {
  purgeExpiredWorkspaceTokens();
  if (emailHint) {
    return gmailMemoryTokens.get(emailHint.toLowerCase())?.accessToken;
  }
  const first = gmailMemoryTokens.values().next();
  return first.done ? undefined : first.value.accessToken;
}

export function getActiveGoogleWorkspaceToken(emailHint?: string): string | undefined {
  return getActiveGmailToken(emailHint);
}

export function getActiveWorkspaceSessionInfo(): { email: string; displayName: string; accessToken: string } | null {
  purgeExpiredWorkspaceTokens();
  const first = gmailMemoryTokens.values().next();
  if (first.done) return null;
  return {
    email: first.value.email,
    displayName: first.value.displayName,
    accessToken: first.value.accessToken,
  };
}

export function clearGmailMemoryTokens(): void {
  gmailMemoryTokens.clear();
}

export async function disconnectGmailFirebaseSession(): Promise<void> {
  clearGmailMemoryTokens();
  try {
    await signOut(auth);
  } catch {
    // ignore signout noise if already signed out
  }
}

export async function connectGoogleWorkspaceViaPopup(mode: 'all' | 'sheets' = 'all'): Promise<{
  ok: boolean;
  email?: string;
  displayName?: string;
  accessToken?: string;
  error?: string;
}> {
  try {
    isGoogleSigningIn = true;
    const provider =
      mode === 'sheets' ? createGoogleSheetsOAuthProvider() : createGoogleWorkspaceOAuthProvider();
    const result = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = cred?.accessToken;
    const email = (result.user.email || '').toLowerCase();
    const displayName = result.user.displayName || email;

    if (!accessToken || !email) {
      return {
        ok: false,
        error: 'Google authorization completed without an active session token or verified email address.',
      };
    }

    gmailMemoryTokens.set(email, {
      email,
      displayName,
      accessToken,
      expiresAt: Date.now() + 50 * 60 * 1000,
    });

    return { ok: true, email, displayName, accessToken };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Google sign-in popup was cancelled before completion.' };
    }
    if (code === 'auth/popup-blocked') {
      return { ok: false, error: 'Browser blocked the Google authorization popup. Allow popups for this site and retry.' };
    }
    return {
      ok: false,
      error: err?.message || 'Unable to connect Google Workspace account.',
    };
  } finally {
    isGoogleSigningIn = false;
  }
}

export async function connectGmailViaPopup() {
  return connectGoogleWorkspaceViaPopup('all');
}

export async function connectGoogleSheetsViaPopup() {
  return connectGoogleWorkspaceViaPopup('sheets');
}

export async function connectOutlookViaFirebasePopup(): Promise<{
  ok: boolean;
  email?: string;
  displayName?: string;
  accessToken?: string;
  notEnabled?: boolean;
  error?: string;
}> {
  try {
    const result = await signInWithPopup(auth, microsoftProvider);
    const cred = OAuthProvider.credentialFromResult(result);
    const accessToken = cred?.accessToken;
    const email = (result.user.email || '').toLowerCase();
    const displayName = result.user.displayName || email;
    if (!accessToken || !email) {
      return {
        ok: false,
        error: 'Microsoft sign-in completed without a Graph mail access token or verified email.',
      };
    }
    return { ok: true, email, displayName, accessToken };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return {
        ok: false,
        notEnabled: true,
        error: 'Microsoft sign-in provider is not yet enabled in Firebase Authentication or Entra ID.',
      };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Microsoft sign-in popup was closed before completion.' };
    }
    if (code === 'auth/popup-blocked') {
      return { ok: false, error: 'Browser blocked the Microsoft sign-in popup. Allow popups and retry.' };
    }
    return {
      ok: false,
      error: err?.message || 'Microsoft 365 Firebase sign-in failed.',
    };
  }
}

export async function connectMicrosoft365ViaPopup(
  oauthUrlEndpointRes: {
    success?: boolean;
    configured?: boolean;
    url?: string;
    redirectUri?: string;
    sharedRedirectUri?: string;
    error?: string;
  }
): Promise<{
  ok: boolean;
  userEmail?: string;
  displayName?: string;
  configured?: boolean;
  popupBlocked?: boolean;
  launchUrl?: string;
  redirectUri?: string;
  sharedRedirectUri?: string;
  error?: string;
}> {
  if (!oauthUrlEndpointRes.configured || !oauthUrlEndpointRes.url) {
    return {
      ok: false,
      configured: false,
      redirectUri: oauthUrlEndpointRes.redirectUri,
      sharedRedirectUri: oauthUrlEndpointRes.sharedRedirectUri,
      error:
        oauthUrlEndpointRes.error ||
        'Microsoft Graph credentials are not yet configured on the server.',
    };
  }

  return new Promise((resolve) => {
    const width = 560;
    const height = 660;
    const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
    const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2);
    const popup = window.open(
      oauthUrlEndpointRes.url,
      'taxmaster_ms_oauth',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
    if (!popup) {
      resolve({
        ok: false,
        configured: true,
        popupBlocked: true,
        launchUrl: oauthUrlEndpointRes.url,
        redirectUri: oauthUrlEndpointRes.redirectUri,
        sharedRedirectUri: oauthUrlEndpointRes.sharedRedirectUri,
        error: 'Browser blocked the Microsoft 365 sign-in popup. Use the direct launch button below or allow popups.',
      });
      return;
    }

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
    };

    const onMessage = (ev: MessageEvent) => {
      const origin = ev.origin || '';
      const trustedOrigin =
        origin === window.location.origin ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost');
      if (!trustedOrigin) return;
      const data = ev.data;
      if (!data || data.type !== 'TAXMASTER_OAUTH_RESULT' || data.provider !== 'microsoft') return;
      settled = true;
      cleanup();
      if (data.success) {
        resolve({
          ok: true,
          configured: true,
          userEmail: data.userEmail,
          displayName: data.displayName,
        });
      } else {
        resolve({
          ok: false,
          configured: true,
          error: data.error || 'Microsoft 365 authorization failed.',
        });
      }
    };

    const pollTimer = window.setInterval(() => {
      if (!settled && popup.closed) {
        settled = true;
        cleanup();
        resolve({ ok: false, configured: true, error: 'Microsoft 365 authorization popup was closed.' });
      }
    }, 500);

    window.addEventListener('message', onMessage);
  });
}
