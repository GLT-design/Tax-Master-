import JSZip from 'jszip';
import { uploadFileToServerVault, UploadedVaultFileMeta } from './fileVaultClient';

export interface UnpackedSuiteFile {
  file: File;
  originalFileName: string;
  extension: string;
  mimeType: string;
  bytes: Uint8Array;
  sizeBytes: number;
  sha256Hash: string;
  archivedFromZip?: string;
}

export interface UnpackSkippedEntry {
  fileName: string;
  reason: string;
}

export type UploadItemStage =
  | 'queued'
  | 'reading'
  | 'vaulting'
  | 'parsing'
  | 'done'
  | 'warning'
  | 'error';

export interface UploadQueueRow {
  id: string;
  fileName: string;
  sizeBytes: number;
  archivedFromZip?: string;
  stage: UploadItemStage;
  stageLabel: string;
  detail?: string;
  vaultFileId?: string;
  vaultStatus?: 'stored' | 'skipped' | 'failed';
}

export const DEFAULT_MAX_UPLOAD_FILE_BYTES = 20 * 1024 * 1024; // 20 MB vault limit

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getFileExtensionLower(fileName: string): string {
  const base = fileName.split('/').pop() || fileName;
  const idx = base.lastIndexOf('.');
  return idx >= 0 ? base.slice(idx + 1).toLowerCase() : '';
}

export function guessMimeType(fileName: string, provided?: string): string {
  if (provided && provided !== 'application/octet-stream') return provided;
  const ext = getFileExtensionLower(fileName);
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'json':
      return 'application/json';
    case 'xml':
      return 'application/xml';
    case 'csv':
      return 'text/csv';
    case 'txt':
    case 'fvu':
      return 'text/plain';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'doc':
      return 'application/msword';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'tif':
    case 'tiff':
      return 'image/tiff';
    case 'zip':
      return 'application/zip';
    default:
      return provided || 'application/octet-stream';
  }
}

export function bytesToBase64Chunked(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export function decodeTextBufferSmart(buf: ArrayBuffer | Uint8Array): string {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.byteLength >= 2) {
    if (u8[0] === 0xff && u8[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(u8.subarray(2));
    }
    if (u8[0] === 0xfe && u8[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(u8.subarray(2));
    }
  }
  if (u8.byteLength >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(u8.subarray(3));
  }
  return new TextDecoder('utf-8').decode(u8);
}

export async function computeSha256HexSafe(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes.slice().buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (bytes[i] + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${bytes.byteLength.toString(16)}`;
}

export function isSafeZipEntryPath(entryName: string): boolean {
  if (!entryName) return false;
  if (entryName.includes('\0')) return false;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return false;
  const segments = entryName.split(/[/\\]/);
  if (segments.some((s) => s === '..')) return false;
  if (entryName.startsWith('__MACOSX/') || entryName.includes('/__MACOSX/')) return false;
  const base = segments[segments.length - 1] || '';
  if (!base || base.startsWith('._') || base === '.DS_Store') return false;
  return true;
}

export async function unpackSuiteFiles(
  fileList: FileList | File[],
  options?: {
    allowedExtensions?: string[];
    unpackZip?: boolean;
    maxFileBytes?: number;
  }
): Promise<{
  items: UnpackedSuiteFile[];
  skipped: UnpackSkippedEntry[];
}> {
  const inputFiles = Array.from(fileList || []);
  const items: UnpackedSuiteFile[] = [];
  const skipped: UnpackSkippedEntry[] = [];
  const allowedSet = options?.allowedExtensions?.length
    ? new Set(options.allowedExtensions.map((e) => e.replace(/^\./, '').toLowerCase()))
    : null;
  const shouldUnpackZip = options?.unpackZip !== false;
  const maxBytes = options?.maxFileBytes ?? DEFAULT_MAX_UPLOAD_FILE_BYTES;

  const processOne = async (file: File, archivedFromZip?: string) => {
    const cleanName = file.name.split(/[/\\]/).pop() || file.name;
    const ext = getFileExtensionLower(cleanName);

    if (file.size === 0) {
      skipped.push({ fileName: cleanName, reason: 'Empty file (0 bytes).' });
      return;
    }

    if (ext === 'zip' && shouldUnpackZip) {
      try {
        const zipBuf = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(zipBuf);
        const entries = Object.values(zip.files).filter((e) => !e.dir && isSafeZipEntryPath(e.name));
        if (entries.length === 0) {
          skipped.push({ fileName: cleanName, reason: 'ZIP archive contains no readable files.' });
          return;
        }
        let extractedCount = 0;
        for (const entry of entries) {
          const entryBase = entry.name.split(/[/\\]/).pop() || entry.name;
          const entryExt = getFileExtensionLower(entryBase);
          if (allowedSet && entryExt !== 'zip' && !allowedSet.has(entryExt)) {
            skipped.push({
              fileName: entryBase,
              reason: `Unsupported format ".${entryExt || 'unknown'}" inside ${cleanName}.`,
            });
            continue;
          }
          const u8 = await entry.async('uint8array');
          if (u8.byteLength === 0) {
            skipped.push({ fileName: entryBase, reason: `Empty file inside ${cleanName}.` });
            continue;
          }
          if (u8.byteLength > maxBytes) {
            skipped.push({
              fileName: entryBase,
              reason: `Exceeds ${formatBytesCompact(maxBytes)} limit (${formatBytesCompact(u8.byteLength)}).`,
            });
            continue;
          }
          const mime = guessMimeType(entryBase);
          const childFile = new File([u8.slice()], entryBase, { type: mime });
          if (entryExt === 'zip' && !archivedFromZip) {
            await processOne(childFile, cleanName);
          } else {
            const sha256Hash = await computeSha256HexSafe(u8);
            items.push({
              file: childFile,
              originalFileName: entryBase,
              extension: entryExt,
              mimeType: mime,
              bytes: u8,
              sizeBytes: u8.byteLength,
              sha256Hash,
              archivedFromZip: archivedFromZip || cleanName,
            });
            extractedCount += 1;
          }
        }
        if (extractedCount === 0 && skipped.length === 0) {
          skipped.push({ fileName: cleanName, reason: 'No matching files extracted from ZIP archive.' });
        }
        return;
      } catch (err: any) {
        skipped.push({
          fileName: cleanName,
          reason: `Could not read ZIP archive (${err?.message || 'corrupt or encrypted ZIP'}).`,
        });
        return;
      }
    }

    if (allowedSet && !allowedSet.has(ext)) {
      skipped.push({
        fileName: cleanName,
        reason: `Unsupported file format ".${ext || 'unknown'}".`,
      });
      return;
    }

    if (file.size > maxBytes) {
      skipped.push({
        fileName: cleanName,
        reason: `File size ${formatBytesCompact(file.size)} exceeds ${formatBytesCompact(maxBytes)} limit.`,
      });
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const sha256Hash = await computeSha256HexSafe(bytes);
      items.push({
        file,
        originalFileName: cleanName,
        extension: ext,
        mimeType: guessMimeType(cleanName, file.type),
        bytes,
        sizeBytes: bytes.byteLength,
        sha256Hash,
        archivedFromZip,
      });
    } catch (err: any) {
      skipped.push({
        fileName: cleanName,
        reason: err?.message || 'Unable to read file bytes from disk.',
      });
    }
  };

  for (const f of inputFiles) {
    await processOne(f);
  }

  return { items, skipped };
}

export async function archiveSuiteFileToVault(params: {
  item: UnpackedSuiteFile;
  suite: string;
  clientCode: string;
  fy: string;
  remarks?: string;
}): Promise<{ ok: boolean; meta?: UploadedVaultFileMeta; error?: string }> {
  return uploadFileToServerVault({
    fileName: params.item.originalFileName,
    mimeType: params.item.mimeType,
    bytes: params.item.bytes,
    suite: params.suite,
    clientCode: params.clientCode || 'GENERAL',
    fy: params.fy || 'Permanent',
    remarks:
      params.remarks ||
      (params.item.archivedFromZip
        ? `Unpacked from ${params.item.archivedFromZip}`
        : `${params.suite} Upload`),
  });
}
