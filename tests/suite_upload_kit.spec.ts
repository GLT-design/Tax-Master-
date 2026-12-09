import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  bytesToBase64Chunked,
  decodeTextBufferSmart,
  isSafeZipEntryPath,
  unpackSuiteFiles,
} from '../src/utils/suiteUploadKit';

async function runSuiteUploadKitTests() {
  console.log('Running Shared Suite Upload Kit Tests...');

  // 1. UTF-16LE BOM and UTF-8 BOM decoding
  const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...Buffer.from('{"form":"GSTR-1"}', 'utf8')]);
  assert.equal(decodeTextBufferSmart(utf8Bom), '{"form":"GSTR-1"}');

  const utf16Content = 'Ledger,Amount\nBank,5000';
  const utf16Buf = new Uint8Array(2 + utf16Content.length * 2);
  utf16Buf[0] = 0xff;
  utf16Buf[1] = 0xfe;
  for (let i = 0; i < utf16Content.length; i++) {
    const code = utf16Content.charCodeAt(i);
    utf16Buf[2 + i * 2] = code & 0xff;
    utf16Buf[2 + i * 2 + 1] = code >> 8;
  }
  assert.equal(decodeTextBufferSmart(utf16Buf), utf16Content);

  // 2. Chunked base64 encoding across multiple 32KB boundaries
  const bigBytes = new Uint8Array(90000);
  for (let i = 0; i < bigBytes.length; i++) bigBytes[i] = i % 251;
  const b64 = bytesToBase64Chunked(bigBytes);
  assert.equal(Buffer.from(b64, 'base64').byteLength, 90000);

  // 3. ZIP-slip & macOS metadata path guard
  assert.equal(isSafeZipEntryPath('../evil.json'), false);
  assert.equal(isSafeZipEntryPath('nested/../../evil.json'), false);
  assert.equal(isSafeZipEntryPath('/etc/passwd'), false);
  assert.equal(isSafeZipEntryPath('\\Windows\\System32\\x.txt'), false);
  assert.equal(isSafeZipEntryPath('__MACOSX/._junk.json'), false);
  assert.equal(isSafeZipEntryPath('folder/.DS_Store'), false);
  assert.equal(isSafeZipEntryPath('GSTR2B_Apr2026.json'), true);
  assert.equal(isSafeZipEntryPath('nested/Form26Q_Q1.txt'), true);

  // 4. ZIP unpacking + macOS junk skip + extension filter
  const zip = new JSZip();
  zip.file('GSTR2B_Apr2026.json', JSON.stringify({ data: { b2b: [] } }));
  zip.file('nested/Form26Q_Q1.txt', 'FH^SL^...');
  zip.file('__MACOSX/._junk.json', 'junk');
  zip.file('folder/.DS_Store', 'ds');
  zip.file('unsupported.exe', 'MZ');

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const zipFile = new File([zipBytes.slice()], 'portal_bundle.zip', { type: 'application/zip' });

  const res = await unpackSuiteFiles([zipFile], {
    allowedExtensions: ['json', 'txt'],
    unpackZip: true,
  });

  assert.equal(res.items.length, 2);
  assert.deepEqual(
    res.items.map((x) => x.originalFileName).sort(),
    ['Form26Q_Q1.txt', 'GSTR2B_Apr2026.json']
  );
  assert.equal(res.items[0].archivedFromZip, 'portal_bundle.zip');
  assert.ok(res.skipped.some((s) => s.fileName === 'unsupported.exe'));

  // 4. Empty file skipped cleanly
  const emptyFile = new File([], 'blank.json', { type: 'application/json' });
  const emptyRes = await unpackSuiteFiles([emptyFile], { allowedExtensions: ['json'] });
  assert.equal(emptyRes.items.length, 0);
  assert.equal(emptyRes.skipped.length, 1);

  console.log('ALL SUITE UPLOAD KIT TESTS PASSED.');
}

runSuiteUploadKitTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
