import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AiAgentTaskRun,
  AiAssignment,
  AiAuditException,
  AiWorkingPaper,
  CalculationTrace,
  DocIntelBatchReport,
  DocIntelClientMatchStatus,
  DocIntelDocumentKind,
  DocIntelFileAnalysisResult,
  DocIntelFileInput,
  DocIntelMissingSummary,
  DocIntelStructuredMetrics,
} from '../src/types/aiWorkforce';
import type { AppState, CentralDocumentRecord, ClientMaster } from '../src/types';
import {
  computeAyFromFy,
  evaluateMissingDocumentsForClient,
  findDuplicateRepoDocByHash,
  mapSuiteAndDocToSubfolder,
} from '../src/utils/documentRepositoryEngine';
import {
  decodeUploadedTextBuffer,
  parseAccountingAndFinancialXml,
} from '../src/utils/xmlFinancialEngine';
import {
  parseAndValidateNsdlTxt,
  parseGstJsonFile,
  parseIncomeTaxImportFile,
} from '../src/utils/parsers';
import { determineGoverningTaxAct } from '../src/utils/statutoryTaxEngine';
import { classifyDocumentWithAi, extractUniversalDocumentWithAi } from './aiService';
import type { AiWorkforceStore } from './aiWorkforceStore';

const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const TAN_RE = /\b[A-Z]{4}\d{5}[A-Z]\b/g;
const GSTIN_RE = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;
const FY_RE = /\b(?:FY\s*[:\-]?\s*)?(20\d{2})\s*[-/–]\s*(\d{2,4})\b/i;

function emptyMetrics(): DocIntelStructuredMetrics {
  return {
    rowCount: 0,
    totalDebit: 0,
    totalCredit: 0,
    totalTurnover: 0,
    totalTaxableValue: 0,
    totalItc: 0,
    totalTds: 0,
    closingBalance: 0,
  };
}

function extractIdentifiersFromText(text: string): {
  pan: string;
  tan: string;
  gstin: string;
  fy: string;
} {
  const upper = String(text || '').toUpperCase();
  const gstinMatch = upper.match(GSTIN_RE)?.[0] || '';
  const panCandidates = upper.match(PAN_RE) || [];
  // Prefer PAN that is not simply a substring embedded inside a GSTIN unless no standalone PAN exists
  const standalonePan = panCandidates.find((p) => !gstinMatch.includes(p)) || panCandidates[0] || (gstinMatch ? gstinMatch.slice(2, 12) : '');
  const tanMatch = upper.match(TAN_RE)?.[0] || '';
  const fyMatch = String(text || '').match(FY_RE);
  let fy = '';
  if (fyMatch) {
    const startYear = Number(fyMatch[1]);
    const endRaw = fyMatch[2].length === 4 ? Number(fyMatch[2].slice(-2)) : Number(fyMatch[2]);
    if (endRaw === (startYear + 1) % 100) {
      fy = `${startYear}-${String(endRaw).padStart(2, '0')}`;
    }
  }
  return {
    pan: standalonePan,
    tan: tanMatch,
    gstin: gstinMatch,
    fy,
  };
}

function evaluateClientIdentityMatch(
  client: ClientMaster | undefined,
  detected: { pan: string; tan: string; gstin: string }
): { status: DocIntelClientMatchStatus; mismatchDetail?: string } {
  if (!client) {
    return { status: 'CLIENT_UNIDENTIFIED', mismatchDetail: 'Target ClientMaster record not found.' };
  }
  const clientPan = String(client.pan || '').trim().toUpperCase();
  const clientTan = String(client.tan || '').trim().toUpperCase();
  const clientGstins = new Set<string>(
    [
      client.gstin,
      ...(client.gstRegistrationsList || []).map((g) => g.gstin),
    ]
      .filter(Boolean)
      .map((g) => String(g).trim().toUpperCase())
  );

  if (detected.gstin && clientGstins.size > 0 && !clientGstins.has(detected.gstin.toUpperCase())) {
    return {
      status: 'GSTIN_MISMATCH',
      mismatchDetail: `Document GSTIN (${detected.gstin}) does not match ${client.name}'s registered GSTIN(s) (${Array.from(clientGstins).join(', ')}).`,
    };
  }
  if (detected.pan && clientPan && detected.pan.toUpperCase() !== clientPan) {
    return {
      status: 'PAN_MISMATCH',
      mismatchDetail: `Document PAN (${detected.pan}) does not match ${client.name}'s registered PAN (${clientPan}).`,
    };
  }
  if (detected.tan && clientTan && detected.tan.toUpperCase() !== clientTan) {
    return {
      status: 'TAN_MISMATCH',
      mismatchDetail: `Document TAN (${detected.tan}) does not match ${client.name}'s registered TAN (${clientTan}).`,
    };
  }
  if (!detected.pan && !detected.tan && !detected.gstin) {
    return { status: 'CLIENT_UNIDENTIFIED' };
  }
  return { status: 'MATCHED_CLIENT' };
}

function inferDocumentKind(fileName: string, text: string): DocIntelDocumentKind {
  const combined = `${fileName} ${text.slice(0, 6000)}`.toLowerCase();
  if (/gstr[\s_-]?2b|itc available/.test(combined)) return 'GSTR_2B';
  if (/gstr[\s_-]?3b/.test(combined)) return 'GSTR_3B';
  if (/gstr[\s_-]?1|b2b\s*invoices/.test(combined)) return 'GSTR_1';
  if (/26as|traces.*tax credit/.test(combined)) return 'FORM_26AS';
  if (/\bais\b|\btis\b|annual information statement/.test(combined)) return 'AIS_TIS';
  if (/itr[\s_-]?[1-7u]|acknowledgement.*itr|form_itr/.test(combined)) return 'ITR_ACKNOWLEDGEMENT';
  if (/\^fh\^|\^bh\^|24q|26q|27q|27eq|form\s*16/.test(combined)) return 'TDS_FVU_24Q_26Q';
  if (/trial balance|closing dr|opening dr/.test(combined)) return 'TRIAL_BALANCE';
  if (/tallymessage|voucher|ledger|general ledger|day book/.test(combined)) return 'LEDGER_EXTRACT';
  if (/bank statement|ifsc|opening balance|closing balance|neft|rtgs|imps|upi/.test(combined)) return 'BANK_STATEMENT';
  if (/notice|show cause|drc-01|143\(1\)|148a|142\(1\)|demand/.test(combined)) return 'STATUTORY_NOTICE';
  if (/balance sheet|profit\s*&?\s*loss|schedule iii/.test(combined)) return 'FINANCIAL_STATEMENTS';
  if (/pan card|aadhaar|gstin|incorporation|certificate of reg|reg-06/.test(combined)) return 'KYC_REGISTRATION';
  if (/tax invoice|gst invoice|bill no/.test(combined)) return 'INVOICE_BILL';
  return 'UNKNOWN';
}

function defaultSubfolderHintForKind(kind: DocIntelDocumentKind): { suite: string; category: string } {
  switch (kind) {
    case 'GSTR_1':
    case 'GSTR_2B':
    case 'GSTR_3B':
      return { suite: 'GST', category: kind };
    case 'ITR_ACKNOWLEDGEMENT':
    case 'FORM_26AS':
    case 'AIS_TIS':
      return { suite: 'Income Tax', category: kind };
    case 'TDS_FVU_24Q_26Q':
      return { suite: 'TDS/TCS', category: '26Q FVU' };
    case 'TRIAL_BALANCE':
    case 'LEDGER_EXTRACT':
    case 'FINANCIAL_STATEMENTS':
      return { suite: 'Accounting', category: 'Trial Balance' };
    case 'BANK_STATEMENT':
      return { suite: 'Banking', category: 'Bank Statement' };
    case 'STATUTORY_NOTICE':
      return { suite: 'Legal & Litigation', category: 'Notice' };
    case 'KYC_REGISTRATION':
      return { suite: 'Client Master', category: 'KYC' };
    default:
      return { suite: 'Common', category: 'Supporting Doc' };
  }
}

function parseSimpleCsvRows(text: string): Array<Record<string, string | number>> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(sep).map((h) => h.replace(/^"|"$/g, '').trim() || 'Col');
  const out: Array<Record<string, string | number>> = [];
  for (let i = 1; i < Math.min(lines.length, 500); i++) {
    const cells = lines[i].split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
    if (cells.every((c) => !c)) continue;
    const row: Record<string, string | number> = {};
    headers.forEach((h, idx) => {
      const raw = cells[idx] ?? '';
      const num = Number(raw.replace(/,/g, ''));
      row[h] = raw !== '' && !Number.isNaN(num) && /^-?[\d,.]+$/.test(raw) ? num : raw;
    });
    out.push(row);
  }
  return out;
}

export function buildMissingDocsSummary(
  client: ClientMaster | undefined,
  centralDocs: CentralDocumentRecord[],
  fy: string
): DocIntelMissingSummary {
  if (!client) {
    return {
      clientCode: 'GENERAL',
      clientName: 'Practice General',
      fy,
      totalMandatory: 0,
      presentMandatory: 0,
      missingMandatory: 0,
      readinessPct: 100,
      items: [],
    };
  }
  const checklist = evaluateMissingDocumentsForClient(client, centralDocs, fy);
  const mandatoryItems = checklist.filter((i) => i.mandatory);
  const presentMandatory = mandatoryItems.filter((i) => i.status === 'Present').length;
  const missingMandatory = mandatoryItems.filter((i) => i.status === 'Missing').length;
  const totalMandatory = mandatoryItems.length;
  const readinessPct = totalMandatory > 0 ? Math.round((presentMandatory / totalMandatory) * 10000) / 100 : 100;

  return {
    clientCode: client.code,
    clientName: client.name,
    fy,
    totalMandatory,
    presentMandatory,
    missingMandatory,
    readinessPct,
    items: checklist.map((c) => ({
      key: c.key,
      label: c.label,
      requirementCategory: c.requirementCategory,
      subfolderCode: c.subfolderCode,
      subfolderName: c.subfolderName,
      fyScope: c.fyScope,
      status: c.status,
      mandatory: c.mandatory,
      reason: c.sourceRequirementReason,
    })),
  };
}

function readVaultFilePayload(params: {
  dataDir: string;
  serverFileId?: string;
  expectedClientCode: string;
}): { buffer?: Buffer; mimeType?: string; fileName?: string; accessDenied?: boolean } {
  if (!params.serverFileId) return {};
  const vaultDir = path.resolve(params.dataDir, 'vault_files');
  const cleanId = String(params.serverFileId).trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId)) {
    return {};
  }
  const blobPath = path.resolve(vaultDir, `${cleanId}.bin`);
  const indexPath = path.resolve(vaultDir, 'index.json');
  if (!blobPath.startsWith(vaultDir + path.sep) || !fs.existsSync(blobPath)) {
    return {};
  }
  let meta: any = {};
  try {
    if (fs.existsSync(indexPath)) {
      const idx = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
      meta = idx?.[cleanId] || {};
    }
  } catch {
    meta = {};
  }
  const metaClient = String(meta?.clientCode || '').trim().toUpperCase();
  const targetClient = String(params.expectedClientCode || '').trim().toUpperCase();
  if (
    targetClient &&
    targetClient !== 'GENERAL' &&
    metaClient &&
    metaClient !== 'GENERAL' &&
    metaClient !== 'ALL' &&
    metaClient !== targetClient
  ) {
    return { accessDenied: true };
  }
  return {
    buffer: fs.readFileSync(blobPath),
    mimeType: meta.mimeType,
    fileName: meta.originalFileName,
  };
}

export async function runDepartmentHBatchExamination(params: {
  dataDir: string;
  state: AppState;
  store: AiWorkforceStore;
  clientCode: string;
  fy: string;
  files: DocIntelFileInput[];
  centralDocIds?: string[];
  actorId: string;
  actorName: string;
  allowAiOcr?: boolean;
}): Promise<DocIntelBatchReport> {
  const { dataDir, state, store, fy, actorId, actorName } = params;
  const normalizedClientCode = String(params.clientCode || '').trim().toUpperCase() || 'GENERAL';
  const client = (state.clients || []).find(
    (c) => String(c.code || '').trim().toUpperCase() === normalizedClientCode
  );
  const centralDocs = Array.isArray(state.centralDocuments) ? state.centralDocuments : [];
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  const allowAiOcr = params.allowAiOcr !== false && geminiConfigured;

  if (!store.acquireEngagementLock(normalizedClientCode, fy)) {
    throw new Error(
      `Concurrent Document Intelligence job already active for client ${normalizedClientCode} (FY ${fy}). Please retry shortly.`
    );
  }

  const nowIso = new Date().toISOString();
  const assignmentId = `asg-h-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const batchId = `docb-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;

  try {
    // Combine direct file inputs with selected Central Repository documents owned by this client
    const queuedInputs: DocIntelFileInput[] = [...(params.files || [])];
    if (Array.isArray(params.centralDocIds) && params.centralDocIds.length > 0) {
      for (const docId of params.centralDocIds) {
        const repoDoc = centralDocs.find(
          (d) =>
            d.id === docId &&
            String(d.clientCode || '').trim().toUpperCase() === normalizedClientCode
        );
        if (!repoDoc) continue;
        queuedInputs.push({
          fileName: repoDoc.fileName,
          mimeType: repoDoc.mimeType,
          centralDocId: repoDoc.id,
          serverFileId: repoDoc.serverFileId,
          textContent: repoDoc.serverFileId
            ? undefined
            : repoDoc.remarks || `${repoDoc.title} | ${repoDoc.docType} | FY ${repoDoc.fy}`,
        });
      }
    }

    const batchSeenHashes = new Map<string, string>();
    const results: DocIntelFileAnalysisResult[] = [];
    const exceptionsCreated: AiAuditException[] = [];

    for (const item of queuedInputs) {
      const vaultLoaded =
        !item.base64Data && item.serverFileId
          ? readVaultFilePayload({
              dataDir,
              serverFileId: item.serverFileId,
              expectedClientCode: normalizedClientCode,
            })
          : {};
      if (vaultLoaded.accessDenied) {
        exceptionsCreated.push({
          id: `ex-h-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          assignmentId,
          clientCode: normalizedClientCode,
          fy,
          department: 'H_DOC_INTEL',
          title: `Vault Cross-Client Access Blocked (${item.fileName})`,
          description: `Vault file ${item.serverFileId} belongs to another client and was excluded from ${normalizedClientCode} analysis.`,
          riskLevel: 'Critical',
          statutoryProvision: 'Client Master Data Isolation & Immutable File Vault Control',
          exposureAmount: 0,
          recommendedAction: 'Select only documents owned by the active client folder.',
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
        continue;
      }
      const fileName = item.fileName || vaultLoaded.fileName || 'document.bin';
      const mimeType = item.mimeType || vaultLoaded.mimeType || 'application/octet-stream';

      let rawBuffer: Buffer | undefined = vaultLoaded.buffer;
      let base64Clean: string | undefined;
      if (!rawBuffer && item.base64Data) {
        base64Clean = item.base64Data.includes(',') ? item.base64Data.split(',')[1] : item.base64Data;
        rawBuffer = Buffer.from(base64Clean, 'base64');
      } else if (rawBuffer && !base64Clean) {
        base64Clean = rawBuffer.toString('base64');
      }

      let decodedText = item.textContent || '';
      if (!decodedText && rawBuffer && !/^(image\/|application\/pdf)/i.test(mimeType) && !/\.(pdf|png|jpe?g|webp|tiff?)$/i.test(fileName)) {
        const ab = rawBuffer.buffer.slice(rawBuffer.byteOffset, rawBuffer.byteOffset + rawBuffer.byteLength) as ArrayBuffer;
        decodedText = decodeUploadedTextBuffer(ab);
      }

      const sha256Hash = rawBuffer
        ? crypto.createHash('sha256').update(rawBuffer).digest('hex')
        : crypto.createHash('sha256').update(`${fileName}|${decodedText}`).digest('hex');

      // Check SHA-256 duplicates against Central Repository & current batch
      const repoDup = findDuplicateRepoDocByHash(centralDocs, normalizedClientCode, sha256Hash, item.centralDocId);
      const batchDupFile = batchSeenHashes.get(sha256Hash);
      const isDuplicate = Boolean(repoDup || batchDupFile);
      const duplicateOfDocId = repoDup?.id;
      const duplicateReason = repoDup
        ? `Identical SHA-256 already exists in Central Repository (${repoDup.fileName} in ${repoDup.subfolderName}).`
        : batchDupFile
        ? `Duplicate of "${batchDupFile}" in this batch.`
        : undefined;
      if (!batchSeenHashes.has(sha256Hash)) {
        batchSeenHashes.set(sha256Hash, fileName);
      }

      let detectedKind = inferDocumentKind(fileName, decodedText);
      let identifiers = extractIdentifiersFromText(`${fileName}\n${decodedText}`);
      let extractionMethod: DocIntelFileAnalysisResult['extractionMethod'] = 'Deterministic Parser';
      let confidence = 0.85;
      let summary = '';
      let aiUnavailableNotice: string | undefined;
      const metrics = emptyMetrics();
      let previewRows: Array<Record<string, string | number>> = [];

      const trimmed = decodedText.trim();
      const lowerName = fileName.toLowerCase();

      // 1. Safe XML (Tally / Zoho / SAP)
      if (trimmed.startsWith('<')) {
        try {
          const xmlReport = parseAccountingAndFinancialXml(decodedText, {
            clientCode: normalizedClientCode,
            fy,
            batchTag: fileName,
          });
          extractionMethod = 'Safe XML Engine';
          confidence = 0.96;
          if (xmlReport.ledgers.length > 0 && xmlReport.vouchers.length === 0) {
            detectedKind = 'TRIAL_BALANCE';
          } else if (xmlReport.vouchers.length > 0) {
            detectedKind = 'LEDGER_EXTRACT';
          }
          metrics.rowCount = xmlReport.vouchers.length + xmlReport.ledgers.length;
          metrics.totalDebit = xmlReport.vouchers.reduce((s, v) => s + Number(v.totalDebit || 0), 0);
          metrics.totalCredit = xmlReport.vouchers.reduce((s, v) => s + Number(v.totalCredit || 0), 0);
          previewRows = xmlReport.vouchers.slice(0, 25).map((v) => ({
            date: v.voucherDate,
            voucherNo: v.voucherNo,
            type: v.voucherType,
            debit: v.totalDebit,
            credit: v.totalCredit,
            narration: v.narration || '',
          }));
          if (!identifiers.fy && xmlReport.fyDetected) identifiers.fy = xmlReport.fyDetected;
          summary = `Parsed ${xmlReport.format}: ${xmlReport.ledgers.length} ledgers, ${xmlReport.vouchers.length} vouchers.`;
        } catch (xmlErr: any) {
          summary = `XML safety validation flagged issue: ${xmlErr?.message || 'Malformed XML'}`;
          confidence = 0.4;
        }
      }
      // 2. Structured JSON (GST / ITR / Accounting)
      else if (trimmed.startsWith('{') || trimmed.startsWith('[') || lowerName.endsWith('.json')) {
        try {
          const parsedObj = JSON.parse(trimmed);
          if (parsedObj?.gstin || parsedObj?.b2b || parsedObj?.itc_elg || parsedObj?.sup_details || parsedObj?.data?.docdata || parsedObj?.docdata) {
            const gst = parseGstJsonFile(trimmed, fileName, normalizedClientCode, fy);
            const formType = gst.importRecord.formType;
            detectedKind = formType === 'GSTR-2B' || formType === 'GSTR-2A' ? 'GSTR_2B' : formType === 'GSTR-3B' ? 'GSTR_3B' : 'GSTR_1';
            identifiers.gstin = gst.importRecord.gstin || identifiers.gstin;
            if (!identifiers.pan && identifiers.gstin) identifiers.pan = identifiers.gstin.slice(2, 12);

            if (gst.gstReconToAdd.length > 0) {
              metrics.rowCount = gst.gstReconToAdd.length;
              metrics.totalItc = gst.gstReconToAdd.reduce((s, r) => s + Number(r.gstr2bItc || 0), 0);
              const rawB2b = parsedObj?.data?.docdata?.b2b || parsedObj?.docdata?.b2b || parsedObj?.b2b || [];
              let sumTaxable = 0;
              (Array.isArray(rawB2b) ? rawB2b : []).forEach((sup: any) =>
                (Array.isArray(sup?.inv) ? sup.inv : []).forEach((inv: any) => {
                  sumTaxable += Number(inv?.txval || 0);
                })
              );
              metrics.totalTaxableValue = sumTaxable;
              metrics.totalTurnover = sumTaxable;
              previewRows = gst.gstReconToAdd.slice(0, 25).map((e) => ({
                supplierName: e.supplierName,
                supplierGstin: e.supplierGstin,
                invoiceNo: e.invoiceNo,
                invoiceDate: e.invoiceDate,
                gstr2bItc: e.gstr2bItc,
                status: e.status,
              }));
            } else {
              metrics.rowCount = gst.gstReturnsToAdd.length;
              metrics.totalTaxableValue = gst.gstReturnsToAdd.reduce((s, r) => s + Number(r.taxableValue || 0), 0);
              metrics.totalTurnover = metrics.totalTaxableValue;
              metrics.totalItc = gst.gstReturnsToAdd.reduce((s, r) => s + Number(r.itcClaimed || 0), 0);
              previewRows = gst.gstReturnsToAdd.slice(0, 25).map((r) => ({
                gstin: r.gstin,
                period: r.period,
                returnType: r.returnType,
                taxableValue: r.taxableValue,
                outputTax: r.outputTax,
                itcClaimed: r.itcClaimed,
                status: r.status,
              }));
            }
            confidence = 0.97;
            summary = gst.importRecord.summary;
          } else {
            const itKind: 'PrefilledITR' | 'AIS' | 'TIS' | 'Form26AS' =
              /26as/i.test(fileName) || parsedObj?.Form26AS
                ? 'Form26AS'
                : /\btis\b/i.test(fileName)
                ? 'TIS'
                : /\bais\b/i.test(fileName) || parsedObj?.aisDetails
                ? 'AIS'
                : 'PrefilledITR';
            const it = parseIncomeTaxImportFile(trimmed, fileName, itKind, normalizedClientCode, fy);
            const comp = it.computationRecord;
            const itr = it.itrRecord;
            const grossTotal = comp
              ? comp.salaryIncome + comp.housePropertyIncome + comp.businessIncome + comp.capitalGains + comp.otherSources
              : 0;
            if (it && (comp?.pan || itr?.pan || grossTotal > 0 || it.reconItems.length > 0)) {
              detectedKind = itKind === 'Form26AS' ? 'FORM_26AS' : itKind === 'AIS' || itKind === 'TIS' ? 'AIS_TIS' : 'ITR_ACKNOWLEDGEMENT';
              identifiers.pan = comp?.pan || itr?.pan || identifiers.pan;
              identifiers.fy = it.resolvedFy || identifiers.fy;
              metrics.rowCount = Math.max(1, it.reconItems.length);
              metrics.totalTurnover = grossTotal;
              metrics.totalTds = comp?.tdsAndAdvanceTax || itr?.tdsAdvancePaid || 0;
              previewRows = [
                {
                  docKind: itKind,
                  itrForm: itr?.itrForm || 'N/A',
                  pan: identifiers.pan || '',
                  fy: it.resolvedFy,
                  grossTotalIncome: grossTotal,
                  totalTaxPayable: itr?.taxPayable || 0,
                  totalTdsCredit: metrics.totalTds,
                },
              ];
              confidence = 0.96;
              summary = it.importLog.summary || `Parsed ${itKind} JSON (${identifiers.pan || 'PAN missing'}) with GTI ₹${grossTotal.toLocaleString('en-IN')}.`;
            } else {
              const rowsArr = Array.isArray(parsedObj) ? parsedObj : parsedObj?.rows || parsedObj?.records || [parsedObj];
              metrics.rowCount = Array.isArray(rowsArr) ? rowsArr.length : 1;
              previewRows = (Array.isArray(rowsArr) ? rowsArr : []).slice(0, 25);
              summary = `Parsed structured JSON (${metrics.rowCount} record(s)).`;
            }
          }
        } catch {
          confidence = 0.45;
          summary = 'JSON parse fallback: treated as text payload.';
        }
      }
      // 3. NSDL TDS FVU/TXT or CSV
      else if (/\^FH\^|\^BH\^/i.test(decodedText) || lowerName.endsWith('.fvu') || lowerName.endsWith('.txt')) {
        if (/\^FH\^|\^BH\^/i.test(decodedText)) {
          const fvu = parseAndValidateNsdlTxt(decodedText, fileName, fy);
          const deductees = fvu.parsedDeductees || [];
          detectedKind = 'TDS_FVU_24Q_26Q';
          identifiers.tan = fvu.tan || identifiers.tan;
          identifiers.fy = fvu.fy || identifiers.fy;
          metrics.rowCount = deductees.length;
          metrics.totalTds = fvu.totalTds || 0;
          previewRows = deductees.slice(0, 25).map((d) => ({
            pan: d.pan,
            name: d.name,
            section: d.section,
            amountPaid: d.amountPaid,
            tdsDeducted: d.tdsAmount,
          }));
          confidence = 0.98;
          summary = `Parsed NSDL ${fvu.form || 'TDS'} FVU/TXT (${deductees.length} deductees, TDS ₹${metrics.totalTds.toLocaleString('en-IN')}).`;
        } else {
          const csvRows = parseSimpleCsvRows(decodedText);
          metrics.rowCount = csvRows.length;
          previewRows = csvRows.slice(0, 25);
          summary = `Parsed text/CSV file (${csvRows.length} rows).`;
        }
      } else if (lowerName.endsWith('.csv')) {
        const csvRows = parseSimpleCsvRows(decodedText);
        metrics.rowCount = csvRows.length;
        previewRows = csvRows.slice(0, 25);
        summary = `Parsed CSV file (${csvRows.length} rows).`;
      }
      // 4. Unstructured PDF / Image / Scanned Notice via Gemini 4 AI OCR
      else if (base64Clean && /^(image\/|application\/pdf)/i.test(mimeType) || /\.(pdf|png|jpe?g|webp|tiff?)$/i.test(fileName)) {
        if (allowAiOcr && base64Clean) {
          try {
            const [extracted, cls] = await Promise.all([
              extractUniversalDocumentWithAi({
                fileName,
                mimeType,
                base64Data: base64Clean,
                textSnippet: decodedText || undefined,
              }),
              classifyDocumentWithAi({
                fileName,
                base64Data: base64Clean,
                mimeType,
              }),
            ]);
            extractionMethod = 'Gemini 4 AI OCR';
            confidence = 0.89;
            identifiers = {
              pan: extracted.detectedPan || cls.detectedPan || identifiers.pan,
              tan: extracted.detectedTan || identifiers.tan,
              gstin: extracted.detectedGstin || cls.detectedGstin || identifiers.gstin,
              fy: extracted.detectedPeriod || cls.detectedFy || identifiers.fy,
            };
            detectedKind = inferDocumentKind(fileName, `${extracted.detectedDocType} ${extracted.extractedText} ${cls.category}`);
            metrics.rowCount = extracted.rows.length;
            previewRows = extracted.rows.slice(0, 25);
            summary = extracted.summary || cls.summary || `AI OCR extracted ${extracted.rows.length} structured rows.`;
          } catch (aiErr: any) {
            aiUnavailableNotice = `AI OCR could not complete (${aiErr?.message || 'Service unavailable'}). Metadata checked safely.`;
            extractionMethod = 'Repository Metadata';
            confidence = 0.5;
            summary = aiUnavailableNotice;
          }
        } else {
          aiUnavailableNotice = !base64Clean
            ? 'Binary PDF/image payload not attached; staged with repository metadata inspection only.'
            : params.allowAiOcr === false
            ? 'AI OCR skipped; binary PDF/image staged with metadata inspection only.'
            : 'AI OCR service not configured on server; binary PDF/image staged with metadata inspection only (no OCR output fabricated).';
          extractionMethod = 'Repository Metadata';
          confidence = 0.55;
          summary = aiUnavailableNotice;
        }
      } else {
        extractionMethod = item.centralDocId ? 'Repository Metadata' : 'Deterministic Parser';
        summary = `Inspected ${fileName} metadata & repository tags.`;
      }

      const identityCheck = evaluateClientIdentityMatch(client, identifiers);
      const resolvedFy = identifiers.fy || fy;
      const folderHint = defaultSubfolderHintForKind(detectedKind);
      const subfolderRoute = mapSuiteAndDocToSubfolder(folderHint.suite, folderHint.category, fileName);

      if (
        identityCheck.status === 'PAN_MISMATCH' ||
        identityCheck.status === 'GSTIN_MISMATCH' ||
        identityCheck.status === 'TAN_MISMATCH'
      ) {
        exceptionsCreated.push({
          id: `ex-h-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          assignmentId,
          clientCode: normalizedClientCode,
          fy,
          department: 'H_DOC_INTEL',
          title: `Cross-Client Statutory ID Mismatch (${identityCheck.status})`,
          description: identityCheck.mismatchDetail || `Uploaded file "${fileName}" contains statutory IDs that do not match ${normalizedClientCode}.`,
          documentId: item.centralDocId || item.serverFileId,
          riskLevel: 'Critical',
          statutoryProvision: 'Client Master Data Isolation & ICAI SA 230 Evidence Integrity',
          exposureAmount: 0,
          recommendedAction: 'Quarantine or move file to the matching client folder before processing tax/audit computations.',
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      }

      if (isDuplicate) {
        exceptionsCreated.push({
          id: `ex-h-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          assignmentId,
          clientCode: normalizedClientCode,
          fy,
          department: 'H_DOC_INTEL',
          title: `Duplicate Document Hash Detected (${fileName})`,
          description: duplicateReason || 'File matches an existing active document SHA-256 hash.',
          documentId: duplicateOfDocId || item.centralDocId,
          riskLevel: 'Low',
          statutoryProvision: 'Central Repository Single-Copy Deduplication Control',
          exposureAmount: 0,
          recommendedAction: 'Skip redundant upload and reference the canonical Central Repository document ID.',
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      }

      results.push({
        fileId: item.centralDocId || item.serverFileId || `doc-${crypto.randomBytes(4).toString('hex')}`,
        fileName,
        sha256Hash,
        isDuplicate,
        duplicateOfDocId,
        duplicateReason,
        detectedKind,
        detectedPan: identifiers.pan,
        detectedTan: identifiers.tan,
        detectedGstin: identifiers.gstin,
        detectedFy: resolvedFy,
        detectedAy: resolvedFy === 'Permanent' ? 'Permanent' : computeAyFromFy(resolvedFy),
        clientMatchStatus: identityCheck.status,
        mismatchDetail: identityCheck.mismatchDetail,
        recommendedSubfolderCode: subfolderRoute.subfolderCode,
        recommendedSubfolderName: subfolderRoute.subfolderName,
        recommendedSuite: subfolderRoute.suiteName,
        extractionMethod,
        confidence,
        aiUnavailableNotice,
        structuredMetrics: metrics,
        extractedRowsPreview: previewRows,
        summary,
      });
    }

    // Evaluate mandatory Missing Documents for Client + FY
    const missingSummary = buildMissingDocsSummary(client, centralDocs, fy);
    missingSummary.items
      .filter((m) => m.mandatory && m.status === 'Missing')
      .forEach((m) => {
        exceptionsCreated.push({
          id: `ex-h-miss-${crypto.createHash('sha256').update(`${normalizedClientCode}:${fy}:${m.key}`).digest('hex').slice(0, 8)}`,
          assignmentId,
          clientCode: normalizedClientCode,
          fy,
          department: 'H_DOC_INTEL',
          title: `Missing Mandatory Document: ${m.label}`,
          description: `${m.label} (${m.fyScope}) is missing in ${m.subfolderName}. Triggered by: ${m.reason}`,
          riskLevel: m.requirementCategory === 'Statutory Registration' ? 'High' : 'Medium',
          statutoryProvision: `Central Document Checklist (${m.requirementCategory})`,
          exposureAmount: 0,
          recommendedAction: `Obtain and upload "${m.label}" into Subfolder ${m.subfolderCode} before audit sign-off.`,
          resolutionStatus: 'Open',
          createdAt: nowIso,
        });
      });

    const duplicatesFound = results.filter((r) => r.isDuplicate).length;
    const crossClientMismatches = results.filter((r) =>
      ['PAN_MISMATCH', 'GSTIN_MISMATCH', 'TAN_MISMATCH'].includes(r.clientMatchStatus)
    ).length;

    const traceId = `tr-h-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const calculationTrace: CalculationTrace = {
      id: traceId,
      assignmentId,
      clientCode: normalizedClientCode,
      fy,
      governingAct: 'ICAI_SA',
      metricKey: 'DOC_READINESS_PCT',
      metricLabel: 'Client Document Readiness & Completeness (%)',
      deterministicEngineRef: 'evaluateMissingDocumentsForClient + runDepartmentHBatchExamination',
      statutoryProvision: 'ICAI SA 230 Audit Documentation & Client Master KYC Checklist',
      formulaDescription: 'Readiness % = (Present Mandatory Documents / Total Mandatory Documents) × 100',
      sourceDocIds: results.map((r) => r.fileId),
      inputs: {
        totalMandatoryDocuments: missingSummary.totalMandatory,
        presentMandatoryDocuments: missingSummary.presentMandatory,
        missingMandatoryDocuments: missingSummary.missingMandatory,
        batchFilesAnalyzed: results.length,
        duplicatesFound,
        crossClientMismatches,
      },
      steps: [
        {
          stepNumber: 1,
          label: 'Mandatory Document Universe',
          operation: 'Count required KYC, Registration & FY financial records based on ClientMaster flags',
          inputValues: { clientCode: normalizedClientCode, fy },
          outputValue: missingSummary.totalMandatory,
          statutoryRef: 'ClientMaster Repository Matrix',
        },
        {
          stepNumber: 2,
          label: 'Matched Active Non-Archived Files',
          operation: 'Count verified/present documents inside Central Repository excluding archived/rejected',
          inputValues: { totalMandatory: missingSummary.totalMandatory },
          outputValue: missingSummary.presentMandatory,
        },
        {
          stepNumber: 3,
          label: 'Completeness Percentage',
          operation: 'Compute rounded percentage (100% if 0 mandatory rules triggered)',
          inputValues: {
            present: missingSummary.presentMandatory,
            total: missingSummary.totalMandatory,
          },
          outputValue: `${missingSummary.readinessPct}%`,
        },
      ],
      finalValue: `${missingSummary.readinessPct}%`,
      ruleVersion: 'v2026.1',
      validatedByQualityControl: false,
      computedAt: nowIso,
    };

    const actResolution = determineGoverningTaxAct({ fy, yearMode: 'fy' });
    const workingPaper: AiWorkingPaper = {
      id: `awp-h-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      assignmentId,
      clientCode: normalizedClientCode,
      fy,
      department: 'H_DOC_INTEL',
      linkedAuditArea: 'Audit Evidence',
      title: `Dept H Document Intelligence & Repository Readiness — ${client?.name || normalizedClientCode} (FY ${fy})`,
      governingAct: actResolution.governingAct,
      version: 1,
      proceduresPerformed: [
        `Executed automated SHA-256 deduplication across ${results.length} file(s) against Central Document Repository.`,
        `Validated detected PAN, TAN, and GSTIN against ClientMaster record for ${normalizedClientCode}.`,
        `Evaluated mandatory KYC, statutory registration, and annual financial document checklist for FY ${fy}.`,
      ],
      findingsSummary: `Analyzed ${results.length} file(s): ${duplicatesFound} duplicate(s), ${crossClientMismatches} cross-client ID mismatch(es), ${missingSummary.missingMandatory} missing mandatory document(s). Readiness: ${missingSummary.readinessPct}%.`,
      conclusion:
        crossClientMismatches > 0
          ? 'HOLD: Resolve critical cross-client PAN/GSTIN/TAN mismatch exceptions before downstream tax or audit processing.'
          : missingSummary.missingMandatory > 0
          ? 'INCOMPLETE EVIDENCE: Request missing mandatory documents from client prior to final sign-off.'
          : 'VERIFIED READY: All evaluated files match client identity and mandatory document checklist is complete.',
      sections: [
        {
          heading: 'Ingested File Classification & Identity Verification',
          narrative: `Deterministic & AI-assisted inspection results for ${results.length} document(s).`,
          tableHeaders: ['File Name', 'Detected Kind', 'Subfolder', 'Identity Check', 'Duplicate?', 'Confidence'],
          tableRows: results.map((r) => [
            r.fileName,
            r.detectedKind,
            `${r.recommendedSubfolderCode} (${r.recommendedSuite})`,
            r.clientMatchStatus,
            r.isDuplicate ? 'Yes' : 'No',
            `${Math.round(r.confidence * 100)}%`,
          ]),
          traceIds: [traceId],
        },
      ],
      evidenceDocIds: results.map((r) => r.fileId),
      calculationTraceIds: [traceId],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      approvalStage: 'AI_PREPARATION',
      preparedBy: `Dept H (Document Intelligence AI) · Triggered by ${actorName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const assignment: AiAssignment = {
      id: assignmentId,
      clientCode: normalizedClientCode,
      clientName: client?.name || normalizedClientCode,
      fy,
      ay: computeAyFromFy(fy),
      governingItAct: actResolution.governingAct,
      instruction: `Department H Multi-File Document Examination (${results.length} file(s))`,
      autonomyLevel: 2,
      departmentsDispatched: ['H_DOC_INTEL'],
      status: crossClientMismatches > 0 ? 'Blocked' : 'Awaiting Human Review',
      approvalStage: 'AI_PREPARATION',
      requestedByUserId: actorId,
      requestedByUserName: actorName,
      consolidatedReportMarkdown: workingPaper.findingsSummary,
      conflictSummary: exceptionsCreated
        .filter((e) => e.riskLevel === 'Critical' || e.riskLevel === 'High')
        .map((e) => e.title),
      missingInformation: missingSummary.items
        .filter((i) => i.mandatory && i.status === 'Missing')
        .map((i) => i.label),
      workingPaperIds: [workingPaper.id],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      calculationTraceIds: [traceId],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const taskRun: AiAgentTaskRun = {
      id: `run-h-${Date.now().toString(36)}`,
      assignmentId,
      clientCode: normalizedClientCode,
      fy,
      department: 'H_DOC_INTEL',
      status: crossClientMismatches > 0 ? 'Conflict' : 'Completed',
      inputSummary: `${results.length} file(s) queued for FY ${fy}`,
      outputSummary: workingPaper.findingsSummary,
      confidenceScore: results.length > 0 ? results.reduce((s, r) => s + r.confidence, 0) / results.length : 1,
      conflictNotes: assignment.conflictSummary,
      calculationTraceIds: [traceId],
      exceptionIds: exceptionsCreated.map((e) => e.id),
      workingPaperIds: [workingPaper.id],
      tokensEstimated: results.some((r) => r.extractionMethod === 'Gemini 4 AI OCR') ? 2200 : 150,
      startedAt: nowIso,
      completedAt: new Date().toISOString(),
    };

    store.saveAssignment(assignment);
    store.saveAgentRun(taskRun);
    store.saveCalculationTrace(calculationTrace);
    store.saveWorkingPaper(workingPaper);
    store.saveExceptions(exceptionsCreated);
    store.appendAuditLog({
      userId: actorId,
      userName: actorName,
      userRole: 'Operator',
      clientCode: normalizedClientCode,
      fy,
      department: 'H_DOC_INTEL',
      action: 'BATCH_DOCUMENT_EXAMINATION',
      outcome: 'Completed',
      summary: workingPaper.findingsSummary,
      redactionApplied: true,
    });

    return {
      batchId,
      assignmentId,
      clientCode: normalizedClientCode,
      clientName: client?.name || normalizedClientCode,
      fy,
      filesAnalyzed: results.length,
      duplicatesFound,
      crossClientMismatches,
      missingSummary,
      results,
      exceptionsCreated,
      calculationTrace,
      workingPaper,
      createdAt: nowIso,
    };
  } finally {
    store.releaseEngagementLock(normalizedClientCode, fy);
  }
}
