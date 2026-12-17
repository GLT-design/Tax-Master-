import { buildAuthHeaders } from './sync';

export interface UploadedVaultFileMeta {
  fileId: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  suite: string;
  clientCode: string;
  fy: string;
  versionNumber: number;
  uploadedBy: string;
  uploadedAt: string;
  replacedFileId?: string;
}

function arrayBufferToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export async function uploadFileToServerVault(params: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  suite: string;
  clientCode: string;
  fy: string;
  replaceFileId?: string;
  remarks?: string;
}): Promise<{ ok: boolean; meta?: UploadedVaultFileMeta; error?: string }> {
  if (typeof fetch === 'undefined') {
    return { ok: false, error: 'Fetch unavailable in current runtime' };
  }
  if (!params.bytes || params.bytes.byteLength === 0) {
    return { ok: false, error: 'Empty file (0 bytes)' };
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 7500) : null;
  try {
    const base64Data = arrayBufferToBase64(params.bytes);
    const resp = await fetch('/api/files/upload', {
      method: 'POST',
      credentials: 'include',
      signal: controller?.signal,
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        fileName: params.fileName,
        mimeType: params.mimeType || 'application/octet-stream',
        sizeBytes: params.bytes.byteLength,
        base64Data,
        suite: params.suite,
        clientCode: params.clientCode,
        fy: params.fy,
        replaceFileId: params.replaceFileId,
        remarks: params.remarks,
      }),
    });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json?.file) {
      return { ok: false, error: json?.error || `HTTP ${resp.status}` };
    }
    return { ok: true, meta: json.file as UploadedVaultFileMeta };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: false, error: 'Vault upload timed out (7.5s) — saved locally' };
    }
    return { ok: false, error: err?.message || 'Vault upload failed' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getServerVaultDownloadUrl(fileId: string, inline = false): string {
  const safeId = encodeURIComponent(fileId);
  return `/api/files/${safeId}${inline ? '?inline=1' : ''}`;
}

export async function fetchServerVaultBlob(fileId: string): Promise<Blob | null> {
  if (!fileId || typeof fetch === 'undefined') return null;
  try {
    const resp = await fetch(getServerVaultDownloadUrl(fileId, true), {
      method: 'GET',
      credentials: 'include',
      headers: buildAuthHeaders(),
    });
    if (!resp.ok) return null;
    return await resp.blob();
  } catch {
    return null;
  }
}
