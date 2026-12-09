import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { AppState } from '../types';
import {
  CloudCopilotBriefRecord,
  CloudEmployeeSummary,
  CloudVaultDocSummary,
  CloudWorkspaceSnapshot,
  connectPayrollCloudSync,
  disconnectPayrollCloudSync,
  pushPayrollWorkspaceToCloud,
  saveCopilotBriefToCloud,
  subscribeFirebaseAuthUser,
  subscribePayrollCloudSync,
} from '../services/payrollCloudSync';

export function usePayrollCloudSync(state: AppState, clientCode: string) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudWorkspace, setCloudWorkspace] = useState<CloudWorkspaceSnapshot | null>(null);
  const [cloudEmployees, setCloudEmployees] = useState<CloudEmployeeSummary[]>([]);
  const [cloudVaultDocs, setCloudVaultDocs] = useState<CloudVaultDocSummary[]>([]);
  const [cloudBriefs, setCloudBriefs] = useState<CloudCopilotBriefRecord[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const firmName = state.firm?.name || 'TaxMaster Pro Practice';
  const effectiveClient = clientCode || state.ui?.client || 'GENERAL';

  useEffect(() => {
    const unsub = subscribeFirebaseAuthUser((user) => {
      setFirebaseUser(user);
      if (!user) {
        setCloudWorkspace(null);
        setCloudEmployees([]);
        setCloudVaultDocs([]);
        setCloudBriefs([]);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    setCloudError(null);
    const unsub = subscribePayrollCloudSync(effectiveClient, firebaseUser, {
      onWorkspace: setCloudWorkspace,
      onEmployees: setCloudEmployees,
      onVaultDocs: setCloudVaultDocs,
      onBriefs: setCloudBriefs,
      onError: (msg) => setCloudError(msg),
    });
    return () => unsub();
  }, [effectiveClient, firebaseUser]);

  const connectGoogle = useCallback(async () => {
    setConnecting(true);
    setCloudError(null);
    try {
      const user = await connectPayrollCloudSync();
      setFirebaseUser(user);
      return user;
    } catch (err: any) {
      const msg = err?.message || 'Unable to connect Google Cloud Sync.';
      setCloudError(msg);
      throw err;
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnectGoogle = useCallback(async () => {
    setCloudError(null);
    await disconnectPayrollCloudSync();
    setFirebaseUser(null);
  }, []);

  const syncWorkspaceNow = useCallback(async () => {
    setSyncing(true);
    setCloudError(null);
    try {
      const res = await pushPayrollWorkspaceToCloud({
        state,
        clientCode: effectiveClient,
        firmName,
      });
      return res;
    } catch (err: any) {
      const msg = err?.message || 'Cloud sync write failed.';
      setCloudError(msg);
      throw err;
    } finally {
      setSyncing(false);
    }
  }, [state, effectiveClient, firmName]);

  const saveBrief = useCallback(
    async (params: {
      topic: string;
      promptSummary: string;
      responseText: string;
      modelName?: string;
    }) => {
      setCloudError(null);
      try {
        return await saveCopilotBriefToCloud({
          state,
          clientCode: effectiveClient,
          firmName,
          ...params,
        });
      } catch (err: any) {
        const msg = err?.message || 'Unable to save Copilot brief to Cloud.';
        setCloudError(msg);
        throw err;
      }
    },
    [state, effectiveClient, firmName]
  );

  return {
    firebaseUser,
    isConnected: Boolean(firebaseUser && firebaseUser.emailVerified),
    cloudWorkspace,
    cloudEmployees,
    cloudVaultDocs,
    cloudBriefs,
    connecting,
    syncing,
    cloudError,
    clearError: () => setCloudError(null),
    connectGoogle,
    disconnectGoogle,
    syncWorkspaceNow,
    saveBrief,
  };
}
