import JSZip from 'jszip';

export interface ZipInspectionResult {
  isZip: boolean;
  isEncrypted: boolean;
  usesAesEncryption: boolean;
  entryNames: string[];
}

export interface ExtractedZipEntry {
  fileName: string;
  bytes: Uint8Array;
  textContent: string;
  isTextLike: boolean;
  sha256Hex: string;
}

export interface ZipExtractionOutcome {
  ok: boolean;
  encrypted: boolean;
  needsPassword: boolean;
  wrongPassword: boolean;
  entries: ExtractedZipEntry[];
  methodUsed: 'jszip-plain' | 'client-zipcrypto' | 'server-volatile-decrypt' | 'none';
  error?: string;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback deterministic FNV-like 64-bit hex if WebCrypto unavailable
  }
  let h1 = 0x811c9dc5;
  let h2 = 0xc9dc5118;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function readU16(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readU32(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

export function inspectZipArchive(bytes: Uint8Array): ZipInspectionResult {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return { isZip: false, isEncrypted: false, usesAesEncryption: false, entryNames: [] };
  }

  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  const entryNames: string[] = [];
  let isEncrypted = false;
  let usesAesEncryption = false;

  if (eocdOffset >= 0) {
    const cdSize = readU32(bytes, eocdOffset + 12);
    const cdOffset = readU32(bytes, eocdOffset + 16);
    const cdEnd = Math.min(bytes.length, cdOffset + cdSize);
    let ptr = cdOffset;
    const decoder = new TextDecoder('utf-8', { fatal: false });
    while (ptr + 46 <= cdEnd) {
      if (
        bytes[ptr] !== 0x50 ||
        bytes[ptr + 1] !== 0x4b ||
        bytes[ptr + 2] !== 0x01 ||
        bytes[ptr + 3] !== 0x02
      ) {
        break;
      }
      const flags = readU16(bytes, ptr + 8);
      const method = readU16(bytes, ptr + 10);
      const nameLen = readU16(bytes, ptr + 28);
      const extraLen = readU16(bytes, ptr + 30);
      const commentLen = readU16(bytes, ptr + 32);
      const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      if (!name.endsWith('/')) {
        entryNames.push(name);
      }
      if ((flags & 0x01) !== 0) isEncrypted = true;
      if (method === 99) usesAesEncryption = true;
      ptr += 46 + nameLen + extraLen + commentLen;
    }
  }

  return {
    isZip: true,
    isEncrypted,
    usesAesEncryption,
    entryNames,
  };
}

// Standard CRC32 table for PKWARE ZipCrypto & integrity verification
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32Byte(crc: number, b: number): number {
  return (CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8)) >>> 0;
}

function calcCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function decryptZipCryptoBuffer(encrypted: Uint8Array, password: string, verifyByteA: number, verifyByteB?: number): Uint8Array | null {
  if (encrypted.length < 12) return null;
  let k0 = 0x12345678;
  let k1 = 0x23456789;
  let k2 = 0x34567890;

  const updateKeys = (byteVal: number) => {
    k0 = crc32Byte(k0, byteVal);
    k1 = (k1 + (k0 & 0xff)) >>> 0;
    k1 = (Math.imul(k1, 134775813) + 1) >>> 0;
    k2 = crc32Byte(k2, (k1 >>> 24) & 0xff);
  };

  const decryptByte = (): number => {
    const temp = (k2 | 2) >>> 0;
    return (Math.imul(temp, temp ^ 1) >>> 8) & 0xff;
  };

  const pwdBytes = new TextEncoder().encode(password);
  for (let i = 0; i < pwdBytes.length; i++) {
    updateKeys(pwdBytes[i]);
  }

  let lastHeaderByte = 0;
  for (let i = 0; i < 12; i++) {
    const c = encrypted[i] ^ decryptByte();
    updateKeys(c);
    if (i === 11) lastHeaderByte = c;
  }

  if (lastHeaderByte !== verifyByteA && (verifyByteB === undefined || lastHeaderByte !== verifyByteB)) {
    return null;
  }

  const out = new Uint8Array(encrypted.length - 12);
  for (let i = 12; i < encrypted.length; i++) {
    const c = encrypted[i] ^ decryptByte();
    updateKeys(c);
    out[i - 12] = c;
  }
  return out;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }
  throw new Error('DecompressionStream unavailable in browser');
}

async function tryClientZipCryptoExtract(
  bytes: Uint8Array,
  password: string
): Promise<ExtractedZipEntry[] | null> {
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const cdSize = readU32(bytes, eocdOffset + 12);
  const cdOffset = readU32(bytes, eocdOffset + 16);
  const cdEnd = Math.min(bytes.length, cdOffset + cdSize);
  let ptr = cdOffset;
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const extracted: ExtractedZipEntry[] = [];

  while (ptr + 46 <= cdEnd) {
    if (bytes[ptr] !== 0x50 || bytes[ptr + 1] !== 0x4b || bytes[ptr + 2] !== 0x01 || bytes[ptr + 3] !== 0x02) {
      break;
    }
    const flags = readU16(bytes, ptr + 8);
    const method = readU16(bytes, ptr + 10);
    const modTime = readU16(bytes, ptr + 12);
    const expectedCrc = readU32(bytes, ptr + 16);
    const compSize = readU32(bytes, ptr + 20);
    const nameLen = readU16(bytes, ptr + 28);
    const extraLen = readU16(bytes, ptr + 30);
    const commentLen = readU16(bytes, ptr + 32);
    const localOffset = readU32(bytes, ptr + 42);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (method === 99) return null; // AES must use server fallback

    if (
      localOffset + 30 > bytes.length ||
      bytes[localOffset] !== 0x50 ||
      bytes[localOffset + 1] !== 0x4b ||
      bytes[localOffset + 2] !== 0x03 ||
      bytes[localOffset + 3] !== 0x04
    ) {
      return null;
    }
    const localNameLen = readU16(bytes, localOffset + 26);
    const localExtraLen = readU16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);

    let compressedPayload: Uint8Array;
    if ((flags & 0x01) !== 0) {
      const checkCrc = (expectedCrc >>> 24) & 0xff;
      const checkTime = (modTime >>> 8) & 0xff;
      const decrypted = decryptZipCryptoBuffer(slice, password, checkCrc, (flags & 0x08) !== 0 ? checkTime : undefined);
      if (!decrypted) return null;
      compressedPayload = decrypted;
    } else {
      compressedPayload = slice;
    }

    let plain: Uint8Array;
    if (method === 0) {
      plain = compressedPayload;
    } else if (method === 8) {
      plain = await inflateRawBytes(compressedPayload);
    } else {
      return null;
    }

    if (expectedCrc && calcCrc32(plain) !== expectedCrc) {
      return null;
    }

    const isTextLike = /\.(txt|fvu|csv|json|xml|conso|log|html)$/i.test(name) || isLikelyTextBuffer(plain);
    const textContent = isTextLike ? decoder.decode(plain) : '';
    const sha256Hex = await computeSha256Hex(plain);
    extracted.push({
      fileName: name,
      bytes: plain,
      textContent,
      isTextLike,
      sha256Hex,
    });
  }

  return extracted;
}

function isLikelyTextBuffer(buf: Uint8Array): boolean {
  const sampleLen = Math.min(buf.length, 512);
  if (sampleLen === 0) return true;
  let printable = 0;
  for (let i = 0; i < sampleLen; i++) {
    const c = buf[i];
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c <= 126)) printable++;
  }
  return printable / sampleLen > 0.85;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Extracts a ZIP archive cleanly. Never saves or logs any password.
 */
export async function extractZipArchiveSecurely(
  bytes: Uint8Array,
  volatilePassword?: string
): Promise<ZipExtractionOutcome> {
  const info = inspectZipArchive(bytes);
  if (!info.isZip) {
    return {
      ok: false,
      encrypted: false,
      needsPassword: false,
      wrongPassword: false,
      entries: [],
      methodUsed: 'none',
      error: 'Selected file is not a valid ZIP archive.',
    };
  }

  if (!info.isEncrypted) {
    try {
      const zip = await JSZip.loadAsync(bytes);
      const entries: ExtractedZipEntry[] = [];
      for (const [name, obj] of Object.entries(zip.files)) {
        if (obj.dir) continue;
        const u8 = new Uint8Array(await obj.async('uint8array'));
        const isTextLike = /\.(txt|fvu|csv|json|xml|conso|log|html)$/i.test(name) || isLikelyTextBuffer(u8);
        const textContent = isTextLike ? new TextDecoder('utf-8', { fatal: false }).decode(u8) : '';
        entries.push({
          fileName: name,
          bytes: u8,
          textContent,
          isTextLike,
          sha256Hex: await computeSha256Hex(u8),
        });
      }
      return {
        ok: true,
        encrypted: false,
        needsPassword: false,
        wrongPassword: false,
        entries,
        methodUsed: 'jszip-plain',
      };
    } catch (err: any) {
      return {
        ok: false,
        encrypted: false,
        needsPassword: false,
        wrongPassword: false,
        entries: [],
        methodUsed: 'jszip-plain',
        error: err?.message || 'Unable to unpack unencrypted ZIP archive.',
      };
    }
  }

  if (!volatilePassword) {
    return {
      ok: false,
      encrypted: true,
      needsPassword: true,
      wrongPassword: false,
      entries: [],
      methodUsed: 'none',
      error: 'Password required to decrypt protected ZIP archive.',
    };
  }

  // 1. Try client-side PKWARE ZipCrypto first (zero server round-trip, never leaves memory)
  if (!info.usesAesEncryption) {
    try {
      const clientEntries = await tryClientZipCryptoExtract(bytes, volatilePassword);
      if (clientEntries && clientEntries.length > 0) {
        return {
          ok: true,
          encrypted: true,
          needsPassword: false,
          wrongPassword: false,
          entries: clientEntries,
          methodUsed: 'client-zipcrypto',
        };
      }
    } catch {
      // Fall through to secure volatile backend extractor
    }
  }

  // 2. Fallback to secure volatile server endpoint (/api/tds/extract-protected-zip) for WinZip AES or complex ZIPs
  try {
    const resp = await fetch('/api/tds/extract-protected-zip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64Zip: uint8ToBase64(bytes),
        password: volatilePassword,
      }),
    });
    const payload = await resp.json();
    if (!resp.ok || !payload.success) {
      return {
        ok: false,
        encrypted: true,
        needsPassword: false,
        wrongPassword: Boolean(payload.wrongPassword || resp.status === 401 || resp.status === 422),
        entries: [],
        methodUsed: 'server-volatile-decrypt',
        error: payload.error || 'Incorrect password or unsupported ZIP encryption.',
      };
    }

    const entries: ExtractedZipEntry[] = [];
    for (const item of payload.entries || []) {
      const u8 = base64ToUint8(String(item.base64Data || ''));
      const isTextLike = Boolean(item.isTextLike) || /\.(txt|fvu|csv|json|xml|conso|log|html)$/i.test(item.fileName);
      entries.push({
        fileName: String(item.fileName || 'extracted.bin'),
        bytes: u8,
        textContent: isTextLike ? new TextDecoder('utf-8', { fatal: false }).decode(u8) : '',
        isTextLike,
        sha256Hex: String(item.sha256Hex || (await computeSha256Hex(u8))),
      });
    }

    return {
      ok: true,
      encrypted: true,
      needsPassword: false,
      wrongPassword: false,
      entries,
      methodUsed: 'server-volatile-decrypt',
    };
  } catch (err: any) {
    return {
      ok: false,
      encrypted: true,
      needsPassword: false,
      wrongPassword: true,
      entries: [],
      methodUsed: 'server-volatile-decrypt',
      error: err?.message || 'Unable to decrypt password-protected ZIP archive.',
    };
  }
}
