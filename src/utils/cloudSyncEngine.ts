import {
  CloudSyncHistoryEntry,
  CloudSyncRecordMeta,
  CloudSyncStateTag,
  SuiteId,
  SyncConflictRecord,
  SyncQueueItem,
} from '../types';

export function buildIdempotencyKey(params: {
  globalId: string;
  operation: string;
  versionNumber: number;
  payloadHash: string;
}): string {
  return `${params.globalId}:${params.operation}:v${params.versionNumber}:${params.payloadHash.slice(0, 16)}`;
}

export function deterministicStringHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function stampCloudSyncMetadata(params: {
  existing?: Partial<CloudSyncRecordMeta>;
  globalId: string;
  clientId: string;
  organizationId: string;
  sourceSuite: SuiteId | 'cloud_sync';
  actor: string;
  payloadForHash: unknown;
  syncStatus?: CloudSyncStateTag;
  nowIso?: string;
}): CloudSyncRecordMeta {
  const now = params.nowIso || new Date().toISOString();
  const nextVersion = Math.max(1, Number(params.existing?.versionNumber || 0) + 1);
  const hash = deterministicStringHash(JSON.stringify(params.payloadForHash || {}));
  return {
    globalId: params.existing?.globalId || params.globalId,
    clientId: params.clientId,
    organizationId: params.organizationId,
    sourceSuite: params.sourceSuite,
    createdBy: params.existing?.createdBy || params.actor,
    modifiedBy: params.actor,
    createdDate: params.existing?.createdDate || now,
    lastModifiedDate: now,
    syncStatus: params.syncStatus || 'Pending',
    versionNumber: nextVersion,
    idempotencyKey: buildIdempotencyKey({
      globalId: params.existing?.globalId || params.globalId,
      operation: params.existing ? 'UPDATE' : 'CREATE',
      versionNumber: nextVersion,
      payloadHash: hash,
    }),
  };
}

export function enqueueSyncOperation(
  queue: SyncQueueItem[],
  params: {
    globalId: string;
    entityType: string;
    entityLabel: string;
    clientId: string;
    organizationId: string;
    sourceSuite: SuiteId | 'cloud_sync';
    operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'UPLOAD';
    actor: string;
    payload: unknown;
    versionNumber?: number;
  }
): { queue: SyncQueueItem[]; deduplicated: boolean } {
  const payloadHash = deterministicStringHash(JSON.stringify(params.payload || {}));
  const versionNumber = Math.max(1, Number(params.versionNumber || 1));
  const idempotencyKey = buildIdempotencyKey({
    globalId: params.globalId,
    operation: params.operation,
    versionNumber,
    payloadHash,
  });

  // Strict duplicate prevention via idempotency key
  if (queue.some((q) => q.idempotencyKey === idempotencyKey)) {
    return { queue, deduplicated: true };
  }

  const nowIso = new Date().toISOString();
  const item: SyncQueueItem = {
    id: `sq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    globalId: params.globalId,
    clientId: params.clientId,
    organizationId: params.organizationId,
    sourceSuite: params.sourceSuite,
    createdBy: params.actor,
    modifiedBy: params.actor,
    createdDate: nowIso,
    lastModifiedDate: nowIso,
    syncStatus: 'Pending',
    versionNumber,
    idempotencyKey,
    entityType: params.entityType,
    entityLabel: params.entityLabel,
    operation: params.operation,
    payloadHash,
    retryCount: 0,
    maxRetries: 5,
    queuedAt: nowIso,
  };

  return { queue: [item, ...queue].slice(0, 500), deduplicated: false };
}

export function detectSyncConflict(params: {
  globalId: string;
  entityType: string;
  entityLabel: string;
  clientCode: string;
  localVersion: number;
  cloudVersion: number;
  localModifiedAt: string;
  cloudModifiedAt: string;
  localHash: string;
  cloudHash: string;
  localSummary: string;
  cloudSummary: string;
}): SyncConflictRecord | null {
  if (params.localHash === params.cloudHash) {
    return null;
  }
  if (params.cloudVersion > params.localVersion || (params.cloudVersion === params.localVersion && params.cloudModifiedAt !== params.localModifiedAt)) {
    return {
      id: `conf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      globalId: params.globalId,
      entityType: params.entityType,
      entityLabel: params.entityLabel,
      clientCode: params.clientCode,
      localVersion: params.localVersion,
      cloudVersion: params.cloudVersion,
      localModifiedAt: params.localModifiedAt,
      cloudModifiedAt: params.cloudModifiedAt,
      localSummary: params.localSummary,
      cloudSummary: params.cloudSummary,
      status: 'Open',
    };
  }
  return null;
}

export function resolveSyncConflictRecord(
  conflicts: SyncConflictRecord[],
  conflictId: string,
  resolution: 'client_wins' | 'cloud_wins' | 'manual_merge',
  actor: string
): SyncConflictRecord[] {
  const nowIso = new Date().toISOString();
  return conflicts.map((c) =>
    c.id === conflictId
      ? {
          ...c,
          resolution,
          resolvedBy: actor,
          resolvedAt: nowIso,
          status: 'Resolved',
        }
      : c
  );
}

export function markQueueRetryOrFailure(
  queue: SyncQueueItem[],
  itemId: string,
  errorMessage: string
): SyncQueueItem[] {
  return queue.map((q) => {
    if (q.id !== itemId) return q;
    const nextRetry = q.retryCount + 1;
    const backoffSeconds = Math.min(300, Math.pow(2, nextRetry) * 5);
    return {
      ...q,
      retryCount: nextRetry,
      syncStatus: nextRetry >= q.maxRetries ? 'Failed' : 'Pending',
      lastError: errorMessage,
      nextRetryAt: new Date(Date.now() + backoffSeconds * 1000).toISOString(),
    };
  });
}

export function createSyncHistoryEntry(params: {
  mode: CloudSyncHistoryEntry['mode'];
  direction: CloudSyncHistoryEntry['direction'];
  recordsProcessed: number;
  succeededCount: number;
  failedCount: number;
  conflictCount: number;
  actor: string;
  summary: string;
}): CloudSyncHistoryEntry {
  const status: CloudSyncHistoryEntry['status'] =
    params.failedCount > 0 && params.succeededCount === 0
      ? 'Failed'
      : params.failedCount > 0 || params.conflictCount > 0
      ? 'Partial'
      : 'Completed';
  return {
    id: `sh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...params,
    status,
  };
}
