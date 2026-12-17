import JSZip from 'jszip';
import { uploadFileToServerVault, UploadedVaultFileMeta } from './fileVaultClient';

export interface UnpackedSuiteFile {
  file: File;
  originalFileName: string;
  relativePath?: string;
  extension: string;
  mimeType: string;
  bytes: Uint8Array;
  sizeBytes: number;
  sha256Hash: string;
  archivedFromZip?: string;
  detectedSignature?: string;
  extensionMismatchWarning?: string;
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

export const DEFAULT_MAX_UPLOAD_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per-file vault limit
export const MAX_ARCHIVE_ENTRIES = 150;
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB ZIP-bomb cap

export function detectTrueFormatSignature(
  bytes: Uint8Array,
  fileName: string
): { detectedFormat: string; mismatchWarning?: string } {
  const ext = getFileExtensionLower(fileName);
  if (bytes.byteLength >= 4) {
    // %PDF
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return {
        detectedFormat: 'PDF',
        mismatchWarning: ext && ext !== 'pdf' ? `True signature is PDF despite .${ext} extension.` : undefined,
      };
    }
    // PK\x03\x04 (ZIP / XLSX / XLSM / DOCX)
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      const ooxml = ['xlsx', 'xlsm', 'docx', 'zip'].includes(ext);
      return {
        detectedFormat: ooxml ? ext.toUpperCase() : 'ZIP/OOXML',
        mismatchWarning: !ooxml && ext ? `True signature is ZIP/OOXML despite .${ext} extension.` : undefined,
      };
    }
    // D0 CF 11 E0 (OLE2 .xls / .doc)
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      return {
        detectedFormat: ext === 'doc' ? 'DOC' : 'XLS',
      };
    }
    // PNG
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return { detectedFormat: 'PNG' };
    }
    // JPEG
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { detectedFormat: 'JPEG' };
    }
    // TIFF (II* or MM*)
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
    ) {
      return { detectedFormat: 'TIFF' };
    }
  }
  const headText = decodeTextBufferSmart(bytes.subarray(0, Math.min(bytes.byteLength, 512))).trimStart();
  if (headText.startsWith('{') || headText.startsWith('[')) {
    return {
      detectedFormat: 'JSON',
      mismatchWarning: ext && ext !== 'json' ? `JSON content detected inside .${ext} file.` : undefined,
    };
  }
  if (/^<\?xml|^<[a-zA-Z0-9_:-]+/i.test(headText)) {
    const isHtml = /^<!doctype\s+html|^<html/i.test(headText);
    return { detectedFormat: isHtml ? 'HTML' : 'XML' };
  }
  return { detectedFormat: ext ? ext.toUpperCase() : 'TEXT' };
}

export function containsSensitiveCredentials(text: string): boolean {
  if (!text) return false;
  return /(?:password|passcode|pin|otp|secret|api[_-]?key|bearer\s+[a-z0-9\-_.]{12,}|client[_-]?secret)\s*[:=]\s*[^\s,;]{3,}/i.test(
    text
  );
}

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
    case 'tsv':
      return 'text/tab-separated-values';
    case 'txt':
    case 'fvu':
      return 'text/plain';
    case 'html':
    case 'htm':
      return 'text/html';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xlsm':
      return 'application/vnd.ms-excel.sheet.macroEnabled.12';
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

function isTraversalZipEntryPath(entryName: string): boolean {
  if (!entryName) return true;
  if (entryName.includes('\0')) return true;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return true;
  const segments = entryName.split(/[/\\]/);
  return segments.some((s) => s === '..');
}

export function isSafeZipEntryPath(entryName: string): boolean {
  if (isTraversalZipEntryPath(entryName)) return false;
  if (entryName.startsWith('__MACOSX/') || entryName.includes('/__MACOSX/')) return false;
  const segments = entryName.split(/[/\\]/);
  const base = segments[segments.length - 1] || '';
  if (!base || base.startsWith('._') || base === '.DS_Store') return false;
  return true;
}

export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (!items || items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
  return results;
}

export async function unpackSuiteFiles(
  fileList: FileList | File[],
  options?: {
    allowedExtensions?: string[];
    unpackZip?: boolean;
    maxFileBytes?: number;
    concurrency?: number;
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
  const concurrency = options?.concurrency ?? 4;

  const processOne = async (file: File, archivedFromZip?: string) => {
    const cleanName = file.name.split(/[/\\]/).pop() || file.name;
    const relativePath = ((file as any).webkitRelativePath as string | undefined) || undefined;
    const ext = getFileExtensionLower(cleanName);

    if (file.size === 0) {
      skipped.push({
        fileName: cleanName,
        reason: 'Empty file (0 bytes). Re-export the file from the portal and upload again.',
      });
      return;
    }

    if (ext === 'zip' && shouldUnpackZip) {
      try {
        const zipBuf = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(zipBuf);
        const allNonDir = Object.values(zip.files).filter((e) => !e.dir);
        const unsafePaths = allNonDir.filter((e) => isTraversalZipEntryPath(e.name));
        if (unsafePaths.length > 0) {
          skipped.push({
            fileName: cleanName,
            reason: `Blocked unsafe archive entry path (${unsafePaths[0].name}) — ZIP-slip protection triggered.`,
          });
          return;
        }
        const entries = allNonDir.filter((e) => isSafeZipEntryPath(e.name));
        if (entries.length === 0) {
          skipped.push({
            fileName: cleanName,
            reason: 'ZIP archive contains no readable files. Verify archive contents before re-uploading.',
          });
          return;
        }
        if (entries.length > MAX_ARCHIVE_ENTRIES) {
          skipped.push({
            fileName: cleanName,
            reason: `Archive contains ${entries.length} entries, exceeding the ${MAX_ARCHIVE_ENTRIES}-file ZIP-bomb protection cap. Upload in smaller batches.`,
          });
          return;
        }
        let cumulativeUncompressedBytes = 0;
        let extractedCount = 0;
        await runWithConcurrency(entries, concurrency, async (entry) => {
          const entryBase = entry.name.split(/[/\\]/).pop() || entry.name;
          const entryExt = getFileExtensionLower(entryBase);
          if (allowedSet && entryExt !== 'zip' && !allowedSet.has(entryExt)) {
            skipped.push({
              fileName: entryBase,
              reason: `Unsupported format ".${entryExt || 'unknown'}" inside ${cleanName}. Convert to PDF, XLSX, CSV, JSON, XML, or image.`,
            });
            return;
          }
          const u8 = await entry.async('uint8array');
          cumulativeUncompressedBytes += u8.byteLength;
          if (cumulativeUncompressedBytes > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
            skipped.push({
              fileName: entryBase,
              reason: `Cumulative uncompressed archive payload exceeds ${formatBytesCompact(MAX_ARCHIVE_UNCOMPRESSED_BYTES)} ZIP-bomb cap.`,
            });
            return;
          }
          if (u8.byteLength === 0) {
            skipped.push({ fileName: entryBase, reason: `Empty file inside ${cleanName}.` });
            return;
          }
          if (u8.byteLength > maxBytes) {
            skipped.push({
              fileName: entryBase,
              reason: `Exceeds ${formatBytesCompact(maxBytes)} limit (${formatBytesCompact(u8.byteLength)}).`,
            });
            return;
          }
          const mime = guessMimeType(entryBase);
          const childFile = new File([u8.slice()], entryBase, { type: mime });
          if (entryExt === 'zip' && !archivedFromZip) {
            await processOne(childFile, cleanName);
          } else {
            const sig = detectTrueFormatSignature(u8, entryBase);
            const sha256Hash = await computeSha256HexSafe(u8);
            items.push({
              file: childFile,
              originalFileName: entryBase,
              relativePath: entry.name,
              extension: entryExt,
              mimeType: mime,
              bytes: u8,
              sizeBytes: u8.byteLength,
              sha256Hash,
              archivedFromZip: archivedFromZip || cleanName,
              detectedSignature: sig.detectedFormat,
              extensionMismatchWarning: sig.mismatchWarning,
            });
            extractedCount += 1;
          }
        });
        if (extractedCount === 0 && skipped.length === 0) {
          skipped.push({ fileName: cleanName, reason: 'No matching files extracted from ZIP archive.' });
        }
        return;
      } catch (err: any) {
        skipped.push({
          fileName: cleanName,
          reason: `Could not read ZIP archive (${err?.message || 'corrupt or encrypted ZIP'}). Extract locally or supply password-free ZIP.`,
        });
        return;
      }
    }

    if (allowedSet && !allowedSet.has(ext)) {
      skipped.push({
        fileName: cleanName,
        reason: `Unsupported file format ".${ext || 'unknown'}". Allowed formats: ${Array.from(allowedSet).slice(0, 12).join(', ')}.`,
      });
      return;
    }

    if (file.size > maxBytes) {
      skipped.push({
        fileName: cleanName,
        reason: `File size ${formatBytesCompact(file.size)} exceeds ${formatBytesCompact(maxBytes)} limit. Split into smaller documents or compress.`,
      });
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const sig = detectTrueFormatSignature(bytes, cleanName);
      const sha256Hash = await computeSha256HexSafe(bytes);
      items.push({
        file,
        originalFileName: cleanName,
        relativePath: relativePath || undefined,
        extension: ext,
        mimeType: guessMimeType(cleanName, file.type),
        bytes,
        sizeBytes: bytes.byteLength,
        sha256Hash,
        archivedFromZip,
        detectedSignature: sig.detectedFormat,
        extensionMismatchWarning: sig.mismatchWarning,
      });
    } catch (err: any) {
      skipped.push({
        fileName: cleanName,
        reason: err?.message || 'Unable to read file bytes from disk.',
      });
    }
  };

  await runWithConcurrency(inputFiles, concurrency, async (f) => {
    await processOne(f);
  });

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
