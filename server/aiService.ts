import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { sanitizeTextForAi, wrapUntrustedAiInput } from './aiDlpGuard';

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server environment. Configure GEMINI_API_KEY in secrets to enable server-side AI assistance.'
    );
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ExtractedBankTxn {
  txnDate: string;
  narration: string;
  referenceNo: string;
  debit: number;
  credit: number;
  closingBalance: number;
  suggestedLedger: string;
  suggestedCategory: string;
  confidence: number;
}

export async function extractBankStatementWithAi(params: {
  base64Data?: string;
  mimeType?: string;
  textContent?: string;
  bankName?: string;
}): Promise<{ transactions: ExtractedBankTxn[]; summary: string }> {
  const ai = getAiClient();

  const parts: any[] = [];
  if (params.base64Data && params.mimeType) {
    parts.push({
      inlineData: {
        data: params.base64Data,
        mimeType: params.mimeType,
      },
    });
  }
  const safeBankText = params.textContent
    ? wrapUntrustedAiInput('bank_statement', sanitizeTextForAi(params.textContent).sanitizedText, 40000)
    : '';
  const textPrompt = `Extract all bank statement transactions accurately into structured JSON.
Bank context: ${sanitizeTextForAi(params.bankName || 'Indian Bank Statement').sanitizedText}.
Rules:
- Convert every date strictly to YYYY-MM-DD format.
- Output debit and credit as positive numbers (0 when not applicable).
- Suggest an Indian Chart of Accounts ledger name (e.g., "Bank Charges", "Rent Expense", "Trade Receivables", "Salaries Payable", "GST Input", "TDS Payable", "Interest Income", "Suspense Account").
- Set confidence between 0.0 and 1.0 reflecting extraction clarity.
${safeBankText ? `\nStatement Text:\n${safeBankText}` : ''}`;

  parts.push({ text: textPrompt });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction:
        'You are an expert Indian Chartered Accountancy bank statement extraction engine. Extract transactions faithfully without fabricating entries. Always return strict JSON matching the schema.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          transactions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                txnDate: { type: Type.STRING },
                narration: { type: Type.STRING },
                referenceNo: { type: Type.STRING },
                debit: { type: Type.NUMBER },
                credit: { type: Type.NUMBER },
                closingBalance: { type: Type.NUMBER },
                suggestedLedger: { type: Type.STRING },
                suggestedCategory: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: [
                'txnDate',
                'narration',
                'referenceNo',
                'debit',
                'credit',
                'closingBalance',
                'suggestedLedger',
                'suggestedCategory',
                'confidence',
              ],
            },
          },
        },
        required: ['summary', 'transactions'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  return {
    summary: String(parsed.summary || 'Extracted transactions staged for human review.'),
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
  };
}

export async function classifyDocumentWithAi(params: {
  fileName: string;
  snippet?: string;
  base64Data?: string;
  mimeType?: string;
}): Promise<{
  suite: 'GST' | 'Income Tax' | 'TDS/TCS' | 'Accounting' | 'Banking' | 'Common';
  category: string;
  detectedPan: string;
  detectedGstin: string;
  detectedFy: string;
  summary: string;
}> {
  const ai = getAiClient();
  const parts: any[] = [];
  if (params.base64Data && params.mimeType) {
    parts.push({ inlineData: { data: params.base64Data, mimeType: params.mimeType } });
  }
  const safeSnippet = wrapUntrustedAiInput(
    params.fileName,
    sanitizeTextForAi(params.snippet || '').sanitizedText,
    12000
  );
  parts.push({
    text: `Classify this Indian tax/accounting compliance document.
File Name: ${sanitizeTextForAi(params.fileName).sanitizedText}
Content snippet:
${safeSnippet}
Choose suite strictly from: GST, Income Tax, TDS/TCS, Accounting, Banking, Common.`,
  });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction:
        'Classify Indian CA practice compliance documents accurately without guessing missing statutory IDs.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suite: { type: Type.STRING },
          category: { type: Type.STRING },
          detectedPan: { type: Type.STRING },
          detectedGstin: { type: Type.STRING },
          detectedFy: { type: Type.STRING },
          summary: { type: Type.STRING },
        },
        required: ['suite', 'category', 'detectedPan', 'detectedGstin', 'detectedFy', 'summary'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const allowedSuites = ['GST', 'Income Tax', 'TDS/TCS', 'Accounting', 'Banking', 'Common'];
  return {
    suite: allowedSuites.includes(parsed.suite) ? parsed.suite : 'Common',
    category: String(parsed.category || 'Other Supporting Doc'),
    detectedPan: String(parsed.detectedPan || ''),
    detectedGstin: String(parsed.detectedGstin || ''),
    detectedFy: String(parsed.detectedFy || ''),
    summary: String(parsed.summary || ''),
  };
}

export async function analyzeStatutoryNoticeWithAi(params: {
  suite: 'GST' | 'Income Tax' | 'TDS/TCS';
  noticeRef: string;
  noticeType: string;
  demandAmount: number;
  noticeText: string;
}): Promise<{
  summary: string;
  keyIssues: string[];
  applicableSections: string[];
  requiredEvidence: string[];
  draftReplyPoints: string[];
}> {
  const ai = getAiClient();
  const safeNotice = wrapUntrustedAiInput(
    params.noticeRef || 'statutory_notice',
    sanitizeTextForAi(params.noticeText).sanitizedText,
    20000
  );
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Analyze this Indian ${params.suite} statutory notice and prepare a structured CA review brief + draft reply outline (explicitly for professional review, NOT auto-filed).
Reference: ${sanitizeTextForAi(params.noticeRef).sanitizedText}
Type: ${sanitizeTextForAi(params.noticeType).sanitizedText}
Demand Amount: INR ${params.demandAmount}
Notice / Details:
${safeNotice}`,
    config: {
      systemInstruction:
        'You are a senior Indian Direct & Indirect Tax litigation assistant. Cite exact CGST/IT Act 1961/2025 sections where relevant and flag evidence required before filing.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          keyIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
          applicableSections: { type: Type.ARRAY, items: { type: Type.STRING } },
          requiredEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
          draftReplyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['summary', 'keyIssues', 'applicableSections', 'requiredEvidence', 'draftReplyPoints'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  return {
    summary: String(parsed.summary || ''),
    keyIssues: Array.isArray(parsed.keyIssues) ? parsed.keyIssues : [],
    applicableSections: Array.isArray(parsed.applicableSections) ? parsed.applicableSections : [],
    requiredEvidence: Array.isArray(parsed.requiredEvidence) ? parsed.requiredEvidence : [],
    draftReplyPoints: Array.isArray(parsed.draftReplyPoints) ? parsed.draftReplyPoints : [],
  };
}

export async function auditComplianceAnomaliesWithAi(params: {
  suite: string;
  fy: string;
  snapshotJson: string;
}): Promise<{
  riskScoreLabel: 'Low' | 'Moderate' | 'Elevated';
  findings: Array<{ title: string; severity: 'High' | 'Medium' | 'Low'; recommendation: string }>;
  summary: string;
}> {
  const ai = getAiClient();
  const safeSnapshot = wrapUntrustedAiInput(
    'compliance_snapshot',
    sanitizeTextForAi(params.snapshotJson).sanitizedText,
    24000
  );
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Review this sanitized compliance summary for ${params.suite} (FY ${params.fy}) and identify statutory anomalies, short deductions, ITC risks, MSME 43B(h) exposures, or unreconciled variances:
${safeSnapshot}`,
    config: {
      systemInstruction:
        'Provide concise, actionable Indian statutory compliance findings grounded strictly in the provided data.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          riskScoreLabel: { type: Type.STRING },
          summary: { type: Type.STRING },
          findings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                severity: { type: Type.STRING },
                recommendation: { type: Type.STRING },
              },
              required: ['title', 'severity', 'recommendation'],
            },
          },
        },
        required: ['riskScoreLabel', 'summary', 'findings'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const risk =
    parsed.riskScoreLabel === 'Elevated' || parsed.riskScoreLabel === 'Moderate'
      ? parsed.riskScoreLabel
      : 'Low';
  return {
    riskScoreLabel: risk,
    summary: String(parsed.summary || ''),
    findings: Array.isArray(parsed.findings) ? parsed.findings : [],
  };
}

export async function askComplianceAssistantWithAi(params: {
  question: string;
  activeSuite: string;
  fy: string;
  contextSummary: string;
}): Promise<{ answer: string; disclaimer: string }> {
  const ai = getAiClient();
  const safeCtx = wrapUntrustedAiInput(
    'practice_context',
    sanitizeTextForAi(params.contextSummary).sanitizedText,
    16000
  );
  const safeQuestion = sanitizeTextForAi(params.question).sanitizedText.slice(0, 4000);
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Active Suite: ${params.activeSuite} | FY: ${params.fy}
Practice Context Summary:
${safeCtx}

User Question: ${safeQuestion}`,
    config: {
      systemInstruction:
        'You are an expert Indian Tax, GST, TDS/TCS, Accounting & Banking compliance copilot. Answer concisely with exact statutory sections (CGST Act 2017, Income-tax Act 1961 / 2025, ICAI Schedule III) based on the user context. Never claim to have filed returns or modified records directly.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return {
    answer: response.text || 'No response generated.',
    disclaimer:
      'AI output is assistive guidance for CA/professional verification and does not modify filings or post ledger vouchers without explicit approval.',
  };
}

function detectDomainCategoryServerFallback(upper: string, suiteHint?: string): {
  detectedDocType: string;
  targetSuite: string;
} {
  if (/GSTR-?2B|AUTO-DRAFTED ITC/i.test(upper)) return { detectedDocType: 'GSTR2B', targetSuite: 'gst' };
  if (/GSTR-?1\b|OUTWARD SUPPLIES/i.test(upper)) return { detectedDocType: 'GSTR1', targetSuite: 'gst' };
  if (/GSTR-?3B\b|3\.1\s*\(A\)/i.test(upper)) return { detectedDocType: 'GSTR3B', targetSuite: 'gst' };
  if (/GSTR-?9C?\b|ANNUAL RETURN.*GST/i.test(upper)) return { detectedDocType: 'GSTR9', targetSuite: 'gst' };
  if (/FORM\s*GST\s*REG-?06|REGISTRATION CERTIFICATE/i.test(upper)) return { detectedDocType: 'GSTRegistration', targetSuite: 'gst' };
  if (/IRN\b|E-?INVOICE|E-?WAY\s*BILL/i.test(upper)) return { detectedDocType: 'EInvoice', targetSuite: 'gst' };
  if (/PMT-?06|GST\s*CHALLAN|CPIN\b/i.test(upper)) return { detectedDocType: 'GSTChallan', targetSuite: 'gst' };
  if (/GSTR|GSTIN|HSN|CGST|SGST|IGST|TAXABLE/.test(upper) && !/26AS|FORM\s*16/.test(upper)) {
    return { detectedDocType: 'GSTStatement', targetSuite: 'gst' };
  }
  if (/FORM\s*(?:NO\.?\s*)?168\b|ANNUAL\s*TAX\s*INFORMATION.*510/i.test(upper)) return { detectedDocType: 'Form168', targetSuite: 'incometax' };
  if (/FORM\s*16A|NON-SALARY|SECTION\s*194/.test(upper) && /CERTIFICATE NO/.test(upper)) return { detectedDocType: 'Form16A', targetSuite: 'incometax' };
  if (/FORM\s*(?:NO\.?\s*)?16\b|PART\s*A.*PART\s*B|SECTION\s*17\(1\)|16\(IA\)/.test(upper)) return { detectedDocType: 'Form16', targetSuite: 'incometax' };
  if (/FORM\s*26AS|ANNUAL TAX STATEMENT|PART\s*A.*DEDUCTOR/.test(upper)) return { detectedDocType: 'Form26AS', targetSuite: 'incometax' };
  if (/TAXPAYER INFORMATION SUMMARY|\bTIS\b.*PROCESSED VALUE/.test(upper)) return { detectedDocType: 'TIS', targetSuite: 'incometax' };
  if (/ANNUAL INFORMATION STATEMENT|\bAIS\b|SFT-0\d\d/.test(upper)) return { detectedDocType: 'AIS', targetSuite: 'incometax' };
  if (/CHALLAN\s*(?:NO|280)|ITNS\s*280|BSR CODE/.test(upper)) return { detectedDocType: 'TaxChallan', targetSuite: 'incometax' };
  if (/INTEREST CERTIFICATE|SAVINGS INTEREST|FIXED DEPOSIT INTEREST|HOUSING LOAN.*24\(B\)/.test(upper)) return { detectedDocType: 'InterestCertificate', targetSuite: 'incometax' };
  if (/CAPITAL GAIN|STCG|LTCG|BROKER P&L|DEMAT HOLDING/.test(upper)) return { detectedDocType: 'CapitalGainsStatement', targetSuite: 'incometax' };
  if (/FORM\s*(?:NO\.?\s*)?67\b|DTAA|FOREIGN\s*TAX\s*CREDIT|\bUSD\b|\bEUR\b|\bGBP\b/.test(upper)) return { detectedDocType: 'ForeignIncomeFTC', targetSuite: 'global_tax' };
  if (/ITR[-_ ]?[1-7U]|ACKNOWLEDGEMENT|GROSS TOTAL INCOME|SECTION 80C/.test(upper)) return { detectedDocType: 'ITR_1961', targetSuite: 'incometax' };
  if (/FORM\s*(?:130|131|132|133|138|140|141|142|143|144)\b|JUSTIFICATION REPORT|CONSO FILE|FVU|197\s*CERTIFICATE|LOWER DEDUCTION/.test(upper)) {
    return { detectedDocType: 'TdsFvuReturn', targetSuite: 'tds' };
  }
  if (/24Q|26Q|27Q|27EQ|TRACES|DEDUCTOR|DEDUCTEE/.test(upper)) return { detectedDocType: 'TDS_RPU_FVU_CSV', targetSuite: 'tds' };
  if (/FORM\s*(?:3CA|3CB|3CD)|TAX AUDIT REPORT/.test(upper)) return { detectedDocType: 'Audit3CD', targetSuite: 'audit' };
  if (/PARTNERSHIP DEED|LLP AGREEMENT|PROFIT SHARING RATIO|PARTNER CAPITAL/.test(upper)) return { detectedDocType: 'PartnershipDeed', targetSuite: 'audit' };
  if (/AOC-?4|MGT-?7|PAS-?3|ADT-?1|MINISTRY OF CORPORATE AFFAIRS|SHAREHOLDING PATTERN/.test(upper)) return { detectedDocType: 'McaRocFiling', targetSuite: 'company_tax' };
  if (/PAYSLIP|PAYROLL|EPF\s*ECR|ESIC\b|PROFESSIONAL TAX|UAN\b/.test(upper)) return { detectedDocType: 'PayrollRegister', targetSuite: 'payroll' };
  if (/IFSC|NEFT|RTGS|IMPS|UPI|CLOSING BALANCE|OPENING BALANCE|BANK STATEMENT|WITHDRAWAL|DEPOSIT/.test(upper)) return { detectedDocType: 'BankStatement', targetSuite: 'banking' };
  if (/TRIAL BALANCE|PROFIT.*LOSS|BALANCE SHEET|SUNDRY DEBTORS|FIXED ASSET.*WDV|LOAN SCHEDULE|TALLY|ENVELOPE/.test(upper)) {
    return { detectedDocType: 'TrialBalance', targetSuite: 'accounting' };
  }
  return { detectedDocType: 'Financial / Tax Document', targetSuite: suiteHint || 'utilities' };
}

function extractUniversalDocumentDeterministicFallback(params: {
  fileName: string;
  textSnippet?: string;
  suiteHint?: string;
}): {
  detectedDocType: string;
  targetSuite: string;
  detectedPan: string;
  detectedTan: string;
  detectedGstin: string;
  detectedPeriod: string;
  detectedAy: string;
  extractedText: string;
  summary: string;
  rows: Array<Record<string, string | number>>;
  ocrQualityMetrics: {
    isLowQualityScan: boolean;
    rotationHintDeg: number;
    handwritingDetected: boolean;
    stampOrSignatureDetected: boolean;
    ocrMethod: string;
    qualityNotes: string[];
  };
  semanticDisambiguations: Array<{
    term: string;
    distinction: string;
    resolvedMeaning: string;
    confidence: 'High' | 'Medium' | 'Low';
  }>;
} {
  const raw = String(params.textSnippet || '').trim();
  const upper = `${params.fileName}\n${raw}`.toUpperCase();
  const panMatch = upper.match(/\b([A-Z]{5}[0-9]{4}[A-Z])\b/);
  const tanMatch = upper.match(/\b([A-Z]{4}[0-9]{5}[A-Z])\b/);
  const gstinMatch = upper.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/);
  const ayMatch = upper.match(/\b(?:AY|ASSESSMENT YEAR)\s*[:-]?\s*(20[0-9]{2}[-/][0-9]{2})\b/);
  const fyMatch = upper.match(/\b(?:FY|AY|TY)?\s*(20[0-9]{2}[-/][0-9]{2})\b/);

  const { detectedDocType, targetSuite } = detectDomainCategoryServerFallback(upper, params.suiteHint);

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 2);

  const rows: Array<Record<string, string | number>> = [];
  for (const line of lines) {
    const dateM = line.match(/\b(\d{2}[/-]\d{2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/);
    const amounts = Array.from(line.matchAll(/(?:₹|RS\.?\s*)?([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.\d{1,2})?|\d+\.\d{2})/gi))
      .map((m) => Number(m[1].replace(/,/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (dateM || amounts.length > 0) {
      const cleanedDesc = line
        .replace(dateM ? dateM[0] : '', '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);
      const isCredit = /\bCR\b|CREDIT|RECEIPT|DEPOSIT|INTEREST|DIVIDEND|SALARY/i.test(line);
      const isDebit = /\bDR\b|DEBIT|WITHDRAWAL|PAYMENT/i.test(line);
      const primaryAmt = amounts[0] || 0;
      const secondaryAmt = amounts[1] || 0;
      const secMatch = line.match(/\b(19[0-9][A-Z]{0,2}|206C|80[A-Z0-9]+|24\(b\))\b/i);
      rows.push({
        date: dateM ? dateM[1] : '',
        originalDescription: line.slice(0, 220),
        interpretedDescription: cleanedDesc || line.slice(0, 140),
        transactionCategory: isCredit ? 'Income / Credit' : isDebit ? 'Expense / Outflow' : 'Extracted Entry',
        sectionCode: secMatch ? secMatch[1].toUpperCase() : '',
        particulars: cleanedDesc || line.slice(0, 120),
        debit: isDebit ? primaryAmt : amounts.length >= 2 && !isCredit ? primaryAmt : 0,
        credit: isCredit ? primaryAmt : amounts.length >= 2 ? secondaryAmt : !isDebit ? primaryAmt : 0,
        amount: primaryAmt,
        tdsAmount: amounts.length >= 2 ? secondaryAmt : 0,
        closingBalance: amounts.length >= 3 ? amounts[amounts.length - 1] : 0,
      });
    }
  }

  const semanticDisambiguations: Array<{
    term: string;
    distinction: string;
    resolvedMeaning: string;
    confidence: 'High' | 'Medium' | 'Low';
  }> = [];
  if (/CREDITED|PAID/.test(upper) && /TDS|DEDUCTED|DEPOSITED/.test(upper)) {
    semanticDisambiguations.push({
      term: 'TDS Deducted vs Deposited / Paid vs Credited',
      distinction: 'Separates accrual/credit entries and deducted tax from actual challan deposit',
      resolvedMeaning: 'Preserves Tax Deducted and TDS Deposited separately without silent merging',
      confidence: 'High',
    });
  }
  if (/TAXABLE\s*VALUE|CGST|SGST|IGST/.test(upper)) {
    semanticDisambiguations.push({
      term: 'GST vs Taxable Value',
      distinction: 'Separates GST components (IGST/CGST/SGST) from base Taxable Value',
      resolvedMeaning: 'Invoice base value isolated from GST input/output tax amounts',
      confidence: 'High',
    });
  }
  if (/\bUSD\b|\bEUR\b|\bGBP\b|\bAED\b|\bSGD\b/.test(upper)) {
    semanticDisambiguations.push({
      term: 'Foreign Currency vs INR',
      distinction: 'Preserves original foreign currency values separate from INR conversion',
      resolvedMeaning: 'Requires explicit SBI TT Buying Rate before INR conversion',
      confidence: 'Medium',
    });
  }

  const unreadableRatio = raw.length > 0 ? (raw.match(/[^\x20-\x7E\r\n\t₹]/g) || []).length / raw.length : 0;
  return {
    detectedDocType,
    targetSuite,
    detectedPan: panMatch?.[1] || '',
    detectedTan: tanMatch?.[1] || '',
    detectedGstin: gstinMatch?.[1] || '',
    detectedPeriod: fyMatch?.[1]?.replace('/', '-') || '',
    detectedAy: ayMatch?.[1]?.replace('/', '-') || '',
    extractedText: raw.slice(0, 16000),
    summary: `Text-layer extraction completed for ${params.fileName}: ${rows.length} structured row(s) detected${
      panMatch?.[1] ? ` · PAN ${panMatch[1]}` : ''
    }${gstinMatch?.[1] ? ` · GSTIN ${gstinMatch[1]}` : ''}${tanMatch?.[1] ? ` · TAN ${tanMatch[1]}` : ''}.`,
    rows,
    ocrQualityMetrics: {
      isLowQualityScan: raw.length < 30 || unreadableRatio > 0.18,
      rotationHintDeg: 0,
      handwritingDetected: false,
      stampOrSignatureDetected: /SIGN|STAMP|SEAL|PROPRIETOR|PARTNER|DIRECTOR|CHARTERED/i.test(raw),
      ocrMethod: 'Native Text Layer Parser',
      qualityNotes: unreadableRatio > 0.18 ? ['High non-ASCII noise ratio detected in extracted text.'] : [],
    },
    semanticDisambiguations,
  };
}

export async function extractUniversalDocumentWithAi(params: {
  fileName: string;
  base64Data?: string;
  mimeType?: string;
  textSnippet?: string;
  suiteHint?: string;
}): Promise<{
  detectedDocType: string;
  targetSuite: string;
  detectedPan: string;
  detectedTan: string;
  detectedGstin: string;
  detectedPeriod: string;
  detectedAy: string;
  extractedText: string;
  summary: string;
  rows: Array<Record<string, string | number>>;
  ocrQualityMetrics?: {
    isLowQualityScan: boolean;
    rotationHintDeg: number;
    handwritingDetected: boolean;
    stampOrSignatureDetected: boolean;
    ocrMethod: string;
    qualityNotes: string[];
  };
  semanticDisambiguations?: Array<{
    term: string;
    distinction: string;
    resolvedMeaning: string;
    confidence: 'High' | 'Medium' | 'Low';
  }>;
}> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    if (params.textSnippet && params.textSnippet.trim().length > 0) {
      return extractUniversalDocumentDeterministicFallback(params);
    }
    getAiClient();
  }
  const ai = getAiClient();
  const parts: any[] = [];
  if (params.base64Data && params.mimeType) {
    parts.push({
      inlineData: {
        data: params.base64Data,
        mimeType: params.mimeType,
      },
    });
  }
  const safeDocSnippet = params.textSnippet
    ? wrapUntrustedAiInput(params.fileName, sanitizeTextForAi(params.textSnippet).sanitizedText, 28000)
    : '';
  parts.push({
    text: `Extract structured Indian tax, GST, TDS/TCS, accounting, audit, payroll, corporate/ROC, or foreign DTAA data from this uploaded document (${sanitizeTextForAi(params.fileName).sanitizedText}).
Target suite hint: ${params.suiteHint || 'Auto-detect'}.
Document Type Identification (set detectedDocType accurately when applicable):
- Domain A Income Tax: AIS, TIS, Form26AS, Form168, Form16, Form16A, ITR_1961, TaxChallan, InterestCertificate, CapitalGainsStatement, SalarySlip, InvestmentProof
- Domain B GST: GSTRegistration, GSTR1, GSTR2B, GSTR3B, GSTR9, EInvoice, GSTChallan, GSTStatement
- Domain C TDS/TCS: TdsFvuReturn, ConsolidatedFile, JustificationReport, LdcCertificate, TdsInvoice, Form130..Form144
- Domain D Accounting/Banking: BankStatement, TrialBalance, FinancialStatements, TallyXmlErp, FixedAssetRegister, LoanSchedule
- Domain E Audit/Corporate: Audit3CD, PartnershipDeed, McaRocFiling, ShareholdingRegister
- Domain F Payroll: PayrollRegister
- Domain G Foreign/DTAA: ForeignIncomeFTC

Layer B Visual/OCR Quality Rules:
- Assess scan quality (isLowQualityScan), orientation needed (rotationHintDeg: 0/90/180/270), handwritingDetected, stampOrSignatureDetected, and concise qualityNotes.

Layer C Semantic Disambiguation Rules:
- Strictly distinguish: paid vs credited, gross vs taxable salary, TDS deducted vs TDS deposited, invoice date vs payment date, GST vs taxable value, turnover vs net profit, opening vs closing balance, original entry vs reversal, gross vs net interest, book vs tax depreciation, and foreign currency vs INR (preserve original currency; NEVER silently convert without an explicit documented FX rate).
- Never fabricate entries or guess unreadable PAN/TAN/GSTIN numbers (leave empty string if absent).
- Extract both Financial Year (detectedPeriod, e.g. 2025-26) and Assessment Year (detectedAy, e.g. 2026-27) if present.
- In 'rowsJson', serialize a JSON array of row objects using consistent keys: originalDescription, interpretedDescription, transactionCategory, reportingEntity, amount (number), tdsAmount (number), date (YYYY-MM-DD), sectionCode, taxApplicableCategory.
- In 'disambiguationsJson', serialize a JSON array of objects: { term, distinction, resolvedMeaning, confidence }.
${safeDocSnippet ? `\nText snippet:\n${safeDocSnippet}` : ''}`,
  });

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction:
          'You are an Indian Chartered Accountancy OCR, Layout Analysis & Semantic Understanding engine. Extract faithfully from PDFs, scans, images, and spreadsheets without hallucination or fabricated numbers.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedDocType: { type: Type.STRING },
            targetSuite: { type: Type.STRING },
            detectedPan: { type: Type.STRING },
            detectedTan: { type: Type.STRING },
            detectedGstin: { type: Type.STRING },
            detectedPeriod: { type: Type.STRING },
            detectedAy: { type: Type.STRING },
            extractedText: { type: Type.STRING },
            summary: { type: Type.STRING },
            isLowQualityScan: { type: Type.BOOLEAN },
            rotationHintDeg: { type: Type.NUMBER },
            handwritingDetected: { type: Type.BOOLEAN },
            stampOrSignatureDetected: { type: Type.BOOLEAN },
            qualityNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
            disambiguationsJson: { type: Type.STRING },
            rowsJson: {
              type: Type.STRING,
              description:
                'JSON serialized array of extracted row objects with originalDescription, interpretedDescription, transactionCategory, reportingEntity, amount, tdsAmount, date, sectionCode, taxApplicableCategory',
            },
          },
          required: [
            'detectedDocType',
            'targetSuite',
            'detectedPan',
            'detectedTan',
            'detectedGstin',
            'detectedPeriod',
            'detectedAy',
            'extractedText',
            'summary',
            'rowsJson',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    let rows: Array<Record<string, string | number>> = [];
    try {
      const rawRows = JSON.parse(String(parsed.rowsJson || '[]'));
      if (Array.isArray(rawRows)) {
        rows = rawRows.filter((r) => r && typeof r === 'object');
      }
    } catch {
      rows = [];
    }
    let semanticDisambiguations: Array<{
      term: string;
      distinction: string;
      resolvedMeaning: string;
      confidence: 'High' | 'Medium' | 'Low';
    }> = [];
    try {
      const rawDisamb = JSON.parse(String(parsed.disambiguationsJson || '[]'));
      if (Array.isArray(rawDisamb)) {
        semanticDisambiguations = rawDisamb
          .filter((d) => d && typeof d === 'object' && d.term)
          .map((d) => ({
            term: String(d.term),
            distinction: String(d.distinction || ''),
            resolvedMeaning: String(d.resolvedMeaning || ''),
            confidence: d.confidence === 'High' || d.confidence === 'Low' ? d.confidence : 'Medium',
          }));
      }
    } catch {
      semanticDisambiguations = [];
    }

    return {
      detectedDocType: String(parsed.detectedDocType || 'Financial / Tax Document'),
      targetSuite: String(parsed.targetSuite || params.suiteHint || 'utilities'),
      detectedPan: String(parsed.detectedPan || ''),
      detectedTan: String(parsed.detectedTan || ''),
      detectedGstin: String(parsed.detectedGstin || ''),
      detectedPeriod: String(parsed.detectedPeriod || ''),
      detectedAy: String(parsed.detectedAy || ''),
      extractedText: String(parsed.extractedText || ''),
      summary: String(parsed.summary || 'Extracted document data staged for human verification.'),
      rows,
      ocrQualityMetrics: {
        isLowQualityScan: Boolean(parsed.isLowQualityScan),
        rotationHintDeg: Number(parsed.rotationHintDeg) || 0,
        handwritingDetected: Boolean(parsed.handwritingDetected),
        stampOrSignatureDetected: Boolean(parsed.stampOrSignatureDetected),
        ocrMethod: params.base64Data ? 'Gemini Vision OCR + Semantic Engine' : 'Gemini Semantic Text Engine',
        qualityNotes: Array.isArray(parsed.qualityNotes) ? parsed.qualityNotes.map(String) : [],
      },
      semanticDisambiguations,
    };
  } catch (err) {
    if (params.textSnippet && params.textSnippet.trim().length > 0) {
      return extractUniversalDocumentDeterministicFallback(params);
    }
    throw err;
  }
}

export interface PayrollCopilotResponse {
  summary: string;
  riskLevel: 'Low' | 'Moderate' | 'High';
  actionItems: Array<{
    title: string;
    priority: 'High' | 'Medium' | 'Low';
    ownerRole: string;
    rationale: string;
  }>;
  statutoryAlerts: string[];
  recommendedBrief: string;
  modelName: string;
}

export async function askPayrollCopilotWithAi(params: {
  prompt: string;
  focusArea: string;
  fy: string;
  payrollSnapshotJson: string;
}): Promise<PayrollCopilotResponse> {
  const ai = getAiClient();
  const safePayroll = wrapUntrustedAiInput(
    'payroll_snapshot',
    sanitizeTextForAi(params.payrollSnapshotJson).sanitizedText,
    26000
  );
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Analyze this live Payroll & Employee Statutory Compliance snapshot for FY ${params.fy}.
Focus Area: ${params.focusArea || 'General Payroll & Statutory Overview'}
Operator Request: ${sanitizeTextForAi(params.prompt).sanitizedText.slice(0, 4000)}

Sanitized Live Payroll Snapshot:
${safePayroll}`,
    config: {
      systemInstruction:
        'You are a senior Indian Chartered Accountancy Payroll, HR Controls & Statutory Compliance Copilot (Income-tax Act 1961 Sec. 192 / Income-tax Act 2025 Cl. 392, EPF 15th, ESIC 15th, PT/LWF, KYC Vault & Internal Controls). Ground every insight strictly in the provided sanitized counts and due dates. Never invent employee salaries or PANs. Recommend concrete owner actions.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          riskLevel: { type: Type.STRING },
          actionItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                priority: { type: Type.STRING },
                ownerRole: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
              required: ['title', 'priority', 'ownerRole', 'rationale'],
            },
          },
          statutoryAlerts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendedBrief: { type: Type.STRING },
        },
        required: ['summary', 'riskLevel', 'actionItems', 'statutoryAlerts', 'recommendedBrief'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const risk =
    parsed.riskLevel === 'High' || parsed.riskLevel === 'Moderate' ? parsed.riskLevel : 'Low';
  return {
    summary: String(parsed.summary || 'Payroll & compliance review generated.'),
    riskLevel: risk,
    actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
    statutoryAlerts: Array.isArray(parsed.statutoryAlerts) ? parsed.statutoryAlerts : [],
    recommendedBrief: String(parsed.recommendedBrief || parsed.summary || ''),
    modelName: GEMINI_MODEL,
  };
}

export interface AccountingAiSuggestionItem {
  kind: 'Ledger Mapping' | 'Scrutiny Review' | 'Year-End Adjustment' | 'GST/IT/TDS Exception' | 'MIS Narrative';
  title: string;
  suggestionText: string;
  confidence: number;
}

export async function generateAccountingSuggestionsWithAi(params: {
  clientName: string;
  fy: string;
  ledgersJson: string;
  scrutinyJson: string;
  focusPrompt?: string;
}): Promise<{
  summary: string;
  suggestions: AccountingAiSuggestionItem[];
  modelName: string;
}> {
  const ai = getAiClient();
  const safeLedgers = wrapUntrustedAiInput(
    'accounting_ledgers',
    sanitizeTextForAi(params.ledgersJson).sanitizedText,
    16000
  );
  const safeScrutiny = wrapUntrustedAiInput(
    'scrutiny_findings',
    sanitizeTextForAi(params.scrutinyJson).sanitizedText,
    12000
  );
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Review accounting ledgers and automated scrutiny alerts for ${sanitizeTextForAi(params.clientName).sanitizedText} (FY ${params.fy}).
Focus Request: ${sanitizeTextForAi(params.focusPrompt || 'Ledger mapping suggestions, year-end accrual/depreciation proposals, GST/IT/TDS exceptions & review notes.').sanitizedText}

Unmapped / Active Ledgers Snapshot:
${safeLedgers}

Scrutiny Findings Snapshot:
${safeScrutiny}`,
    config: {
      systemInstruction:
        'You are an Indian Chartered Accountancy Accounting & Audit Reviewer. Provide strictly structured, conservative review suggestions (never claim auto-posting; every item requires human CA review). Ground every suggestion strictly in the provided ledgers and findings.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          suggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                kind: { type: Type.STRING },
                title: { type: Type.STRING },
                suggestionText: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: ['kind', 'title', 'suggestionText', 'confidence'],
            },
          },
        },
        required: ['summary', 'suggestions'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const allowedKinds = new Set([
    'Ledger Mapping',
    'Scrutiny Review',
    'Year-End Adjustment',
    'GST/IT/TDS Exception',
    'MIS Narrative',
  ]);
  const suggestions: AccountingAiSuggestionItem[] = (
    Array.isArray(parsed.suggestions) ? parsed.suggestions : []
  ).map((s: any) => ({
    kind: allowedKinds.has(s.kind) ? s.kind : 'Scrutiny Review',
    title: String(s.title || 'Accounting Review Suggestion'),
    suggestionText: String(s.suggestionText || ''),
    confidence: Math.min(1, Math.max(0, Number(s.confidence ?? 0.75))),
  }));
  return {
    summary: String(parsed.summary || 'AI suggestions generated for human verification.'),
    suggestions,
    modelName: GEMINI_MODEL,
  };
}

export async function analyzeAccountingStatementsWithAi(params: {
  clientName: string;
  fy: string;
  financialSummaryJson: string;
  question: string;
}): Promise<{
  executiveNarrative: string;
  keyVariances: string[];
  statutoryActionItems: string[];
  modelName: string;
}> {
  const ai = getAiClient();
  const safeSummary = wrapUntrustedAiInput(
    'financial_statements_summary',
    sanitizeTextForAi(params.financialSummaryJson).sanitizedText,
    24000
  );
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Client: ${sanitizeTextForAi(params.clientName).sanitizedText} | FY ${params.fy}
Question / Analysis Scope: ${sanitizeTextForAi(params.question).sanitizedText.slice(0, 4000)}

Financial Statements & Recon Summary:
${safeSummary}`,
    config: {
      systemInstruction:
        'You are a senior Indian Chartered Accountant preparing Schedule III Financial Statement review notes, ratio commentary, and Income Tax / GST / TDS reconciliation highlights. Output clear, concise, factual observations strictly grounded in the input numbers.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveNarrative: { type: Type.STRING },
          keyVariances: { type: Type.ARRAY, items: { type: Type.STRING } },
          statutoryActionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['executiveNarrative', 'keyVariances', 'statutoryActionItems'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  return {
    executiveNarrative: String(parsed.executiveNarrative || 'Analysis completed.'),
    keyVariances: Array.isArray(parsed.keyVariances) ? parsed.keyVariances.map(String) : [],
    statutoryActionItems: Array.isArray(parsed.statutoryActionItems)
      ? parsed.statutoryActionItems.map(String)
      : [],
    modelName: GEMINI_MODEL,
  };
}

export interface NoticeReplyDraftResponse {
  subjectLine: string;
  noticeReference: string;
  statutoryAuthority: string;
  addressedTo: string;
  executiveStandpoint: string;
  pointWiseLegalSubmissions: Array<{
    groundTitle: string;
    legalProvision: string;
    submissionBody: string;
  }>;
  reconciliationSummary: string;
  supportingDocumentsChecklist: string[];
  prayerForRelief: string;
  fullFormattedDraftText: string;
  caveatsForCaReview: string[];
  modelName: string;
}

export async function generateNoticeReplyDraftWithAi(params: {
  suite: 'GST' | 'Income Tax';
  category: string;
  noticeRef: string;
  clientName: string;
  taxId?: string;
  fy: string;
  demandAmount: number;
  issueDate?: string;
  dueDate?: string;
  noticeDetails: string;
  reconciliationFacts?: string;
  tone?: 'Formal Legal' | 'Concise Factual' | 'Pre-Litigation Appeal';
}): Promise<NoticeReplyDraftResponse> {
  const ai = getAiClient();
  const safeSuite = params.suite === 'GST' ? 'GST' : 'Income Tax';
  const safeDetails = wrapUntrustedAiInput(
    params.noticeRef || 'notice_allegations',
    sanitizeTextForAi(params.noticeDetails).sanitizedText,
    6000
  );
  const safeRecon = wrapUntrustedAiInput(
    'reconciliation_facts',
    sanitizeTextForAi(params.reconciliationFacts || 'Standard books vs portal reconciliation records available with assessee.').sanitizedText,
    4000
  );
  const promptBody = `Draft a structured statutory notice reply submission on behalf of the taxpayer/CA practice.

Suite & Jurisdiction: ${safeSuite} (${safeSuite === 'GST' ? 'CGST / SGST / IGST Act, 2017 & CGST Rules, 2017' : 'Income-tax Act, 1961 & Income-tax Act, 2025 (effective TY 2026-27) as applicable'})
Notice Category: ${sanitizeTextForAi(params.category).sanitizedText}
Notice / DIN / Reference Number: ${sanitizeTextForAi(params.noticeRef || 'Not Specified').sanitizedText}
Assessee / Client: ${sanitizeTextForAi(params.clientName).sanitizedText} (${sanitizeTextForAi(params.taxId || 'Tax ID Pending Verification').sanitizedText})
Assessment / Financial Year: ${params.fy}
Issue Date: ${params.issueDate || 'Not Specified'} | Reply Due Date: ${params.dueDate || 'Not Specified'}
Proposed Demand / Variance Amount: INR ${Number(params.demandAmount || 0).toLocaleString('en-IN')}
Drafting Tone: ${params.tone || 'Formal Legal'}

Notice Allegations & Particulars:
${safeDetails}

Reconciliation / Supporting Facts Provided by Operator:
${safeRecon}`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: promptBody,
    config: {
      systemInstruction:
        'You are a Senior Indian Chartered Accountant and Tax Litigation Counsel. Draft a thorough, court-worthy, legally structured notice reply tailored specifically to Indian GST (CGST Act Sec 61/73/74/16(2)(aa), Rules 36(4)/88B/88D, CBIC Circulars) or Income Tax (Sec 139(9)/143(1)/142(1)/143(2)/148A/148/154/245/270A and IT Act 2025 counterparts). Never invent fake DINs, dates, invoice numbers, or case citations; mark verify-before-filing placeholders clearly inside caveatsForCaReview and inside fullFormattedDraftText where client evidence numbers must be attached.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subjectLine: { type: Type.STRING },
          noticeReference: { type: Type.STRING },
          statutoryAuthority: { type: Type.STRING },
          addressedTo: { type: Type.STRING },
          executiveStandpoint: { type: Type.STRING },
          pointWiseLegalSubmissions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                groundTitle: { type: Type.STRING },
                legalProvision: { type: Type.STRING },
                submissionBody: { type: Type.STRING },
              },
              required: ['groundTitle', 'legalProvision', 'submissionBody'],
            },
          },
          reconciliationSummary: { type: Type.STRING },
          supportingDocumentsChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
          prayerForRelief: { type: Type.STRING },
          fullFormattedDraftText: { type: Type.STRING },
          caveatsForCaReview: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'subjectLine',
          'noticeReference',
          'statutoryAuthority',
          'addressedTo',
          'executiveStandpoint',
          'pointWiseLegalSubmissions',
          'reconciliationSummary',
          'supportingDocumentsChecklist',
          'prayerForRelief',
          'fullFormattedDraftText',
          'caveatsForCaReview',
        ],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  return {
    subjectLine: String(parsed.subjectLine || `Reply to ${params.category} (${params.noticeRef || 'Notice'})`),
    noticeReference: String(parsed.noticeReference || params.noticeRef || 'Ref Pending'),
    statutoryAuthority: String(
      parsed.statutoryAuthority ||
        (safeSuite === 'GST' ? 'CGST / SGST Act, 2017' : 'Income-tax Act, 1961 / 2025')
    ),
    addressedTo: String(
      parsed.addressedTo ||
        (safeSuite === 'GST'
          ? 'The Proper Officer, Jurisdiction Goods & Services Tax Ward'
          : 'The Assessing Officer / Faceless Assessment Unit, Income Tax Department')
    ),
    executiveStandpoint: String(parsed.executiveStandpoint || ''),
    pointWiseLegalSubmissions: Array.isArray(parsed.pointWiseLegalSubmissions)
      ? parsed.pointWiseLegalSubmissions.map((g: any) => ({
          groundTitle: String(g?.groundTitle || 'Legal Ground'),
          legalProvision: String(g?.legalProvision || ''),
          submissionBody: String(g?.submissionBody || ''),
        }))
      : [],
    reconciliationSummary: String(parsed.reconciliationSummary || ''),
    supportingDocumentsChecklist: Array.isArray(parsed.supportingDocumentsChecklist)
      ? parsed.supportingDocumentsChecklist.map(String)
      : [],
    prayerForRelief: String(parsed.prayerForRelief || ''),
    fullFormattedDraftText: String(parsed.fullFormattedDraftText || ''),
    caveatsForCaReview: Array.isArray(parsed.caveatsForCaReview)
      ? parsed.caveatsForCaReview.map(String)
      : [],
    modelName: GEMINI_MODEL,
  };
}

const VALID_SEMANTIC_NATURE_KEYS = new Set([
  'professional_services',
  'technical_fts',
  'contractor_work',
  'labour_manpower',
  'rent_land_building',
  'rent_plant_machinery',
  'equipment_hire_with_crew',
  'commission',
  'brokerage',
  'transportation_gta',
  'software_license_commercial',
  'software_custom_development',
  'saas_subscription',
  'maintenance_amc',
  'sale_of_goods',
  'pure_reimbursement',
  'director_remuneration',
  'interest_other_than_sec',
  'non_resident_remittance',
  'salary',
  'ambiguous_insufficient',
]);

const VALID_PAYEE_CATEGORIES = new Set([
  'Individual',
  'HUF',
  'Proprietorship',
  'Partnership',
  'LLP',
  'Company',
  'Trust',
  'Government',
  'Non-Resident',
  'Unknown',
]);

const VALID_DOC_TYPES = new Set([
  'Tax Invoice',
  'Proforma Invoice',
  'Debit Note',
  'Credit Note',
  'Fee Note',
  'Voucher',
  'Agreement',
  'Other',
]);

function normalizeIsoDateString(val: unknown): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return '';
}

export async function extractAndClassifyTdsInvoiceWithAi(params: {
  fileName: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
  clientContext?: {
    clientCode?: string;
    clientName?: string;
    deductorPan?: string;
    deductorTan?: string;
    deductorGstin?: string;
    deductorCategory?: string;
  };
}) {
  const ai = getAiClient();
  const parts: any[] = [];

  const supportedInlineMimes = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
  ]);
  const normalizedMime = String(params.mimeType || '').toLowerCase();
  if (params.base64Data && supportedInlineMimes.has(normalizedMime)) {
    parts.push({
      inlineData: {
        data: params.base64Data,
        mimeType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
      },
    });
  }

  const safeText = params.textContent
    ? wrapUntrustedAiInput(
        params.fileName || 'invoice_document',
        sanitizeTextForAi(params.textContent).sanitizedText,
        35000
      )
    : '';

  const clientHint = params.clientContext
    ? `Selected Client/Deductor Context (for matching verification only; do not fabricate fields not on invoice):
Code: ${sanitizeTextForAi(params.clientContext.clientCode || '').sanitizedText}
Name: ${sanitizeTextForAi(params.clientContext.clientName || '').sanitizedText}
TAN: ${sanitizeTextForAi(params.clientContext.deductorTan || '').sanitizedText}
PAN: ${sanitizeTextForAi(params.clientContext.deductorPan || '').sanitizedText}
GSTIN: ${sanitizeTextForAi(params.clientContext.deductorGstin || '').sanitizedText}
Category: ${sanitizeTextForAi(params.clientContext.deductorCategory || '').sanitizedText}`
    : '';

  parts.push({
    text: `Analyze this Indian/cross-border commercial invoice, fee note, voucher, credit note, or agreement for TDS classification.
File Name: ${sanitizeTextForAi(params.fileName).sanitizedText}
MIME Type: ${sanitizeTextForAi(params.mimeType).sanitizedText}
${clientHint}
${safeText ? `\nExtracted Document Text / Table Content:\n${safeText}` : ''}

STRICT INSTRUCTIONS:
1. Extract factual details ONLY. Never fabricate PAN, GSTIN, TAN, dates, or invoice numbers. Leave absent strings as "" and absent numbers as 0.
2. Convert any detected dates (invoiceDate, accountingCreditDate, paymentDate, servicePeriodFrom, servicePeriodTo, lowerDeductionCertValidFrom/To) strictly to YYYY-MM-DD (or "" if missing). Distinguish invoiceDate vs accountingCreditDate vs paymentDate!
3. Check PAN format ([A-Z]{5}[0-9]{4}[A-Z]) for payeePan; set payeePanFormatValid boolean accurately.
4. Separate taxable value vs GST (CGST, SGST, IGST, UTGST, Cess), discount, freight/packing, pure reimbursement, advance adjusted, previous payments, grossInvoiceTotal, and netPayableBalance.
5. Set semanticNatureKey strictly to ONE of:
   professional_services, technical_fts, contractor_work, labour_manpower, rent_land_building, rent_plant_machinery, equipment_hire_with_crew, commission, brokerage, transportation_gta, software_license_commercial, software_custom_development, saas_subscription, maintenance_amc, sale_of_goods, pure_reimbursement, director_remuneration, interest_other_than_sec, non_resident_remittance, salary, ambiguous_insufficient
6. Commercial substance rules (do NOT compute TDS % or claim an Act section as final—only classify commercial nature & explain rejected alternatives):
   - Distinguish Professional Services (CA/Legal/Audit/Medical/Architect/Advocate) vs Technical/FTS (IT engineering/technical consulting/technical advisory) vs Works/Contractor (civil, turnkey, fabrication, printing, catering, event mgmt) vs Labour/Manpower supply vs AMC/Maintenance.
   - Distinguish Equipment/Machinery Rent WITHOUT crew/operator (rent_plant_machinery) vs Equipment Hire WITH operator/crew doing work (equipment_hire_with_crew) vs Land/Building/Office/Godown Rent (rent_land_building).
   - Distinguish Commercial Packaged Software License (software_license_commercial) vs Custom Software Development (software_custom_development) vs Cloud SaaS Subscription (saas_subscription).
   - Distinguish Sale of Tangible Goods (sale_of_goods) vs Works Contract (contractor_work).
   - Distinguish Pure Agent Reimbursement backed by actual 3rd-party bills (pure_reimbursement, pureAgentReimbursement=true) vs composite fee reimbursement.
   - If vendor is foreign/Non-Resident or billed in foreign currency without domestic PE details, set payeeResidentialStatus="Non-Resident" and note TRC / Form 10F / DTAA status.
   - If the document is blurry/unreadable, lacks clear line descriptions, has mixed supplies without split, or has contradictory terms, set ambiguityFlag=true, explain in ambiguityReason, list missing fields in missingInformation, list conflicts in conflictingIndicators, and use semanticNatureKey="ambiguous_insufficient" when indeterminate.
7. Set confidenceScore 0-100 honestly based on scan readability and semantic clarity.`,
  });

  const lineItemSchema = {
    type: Type.OBJECT,
    properties: {
      lineNo: { type: Type.NUMBER },
      description: { type: Type.STRING },
      hsnOrSac: { type: Type.STRING },
      quantity: { type: Type.NUMBER },
      unitRate: { type: Type.NUMBER },
      taxableValue: { type: Type.NUMBER },
      gstRatePct: { type: Type.NUMBER },
      gstAmount: { type: Type.NUMBER },
      totalAmount: { type: Type.NUMBER },
      isReimbursement: { type: Type.BOOLEAN },
      reimbursementBackedByThirdPartyBills: { type: Type.BOOLEAN },
      suggestedNatureKey: { type: Type.STRING },
      notes: { type: Type.STRING },
    },
    required: ['lineNo', 'description', 'hsnOrSac', 'taxableValue', 'gstAmount', 'totalAmount'],
  };

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction:
        'You are an expert Indian Chartered Accountancy Document Intelligence & Semantic Transaction Classification engine. Extract invoice entities and commercial transaction substance with extreme precision. Never invent statutory TDS sections, tax rates, or missing PANs/dates. Always return strict JSON conforming to the schema.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          payeeName: { type: Type.STRING },
          payeeTradeName: { type: Type.STRING },
          payeePan: { type: Type.STRING },
          payeePanFormatValid: { type: Type.BOOLEAN },
          payeeGstin: { type: Type.STRING },
          payeeCategory: { type: Type.STRING },
          payeeResidentialStatus: { type: Type.STRING },
          payeeAddress: { type: Type.STRING },
          payeeEmail: { type: Type.STRING },
          payeePhone: { type: Type.STRING },
          payeeCountry: { type: Type.STRING },
          trcAvailable: { type: Type.BOOLEAN },
          form10FAvailable: { type: Type.BOOLEAN },
          lowerDeductionCertNo: { type: Type.STRING },
          lowerDeductionCertRate: { type: Type.NUMBER },
          lowerDeductionCertSection: { type: Type.STRING },
          lowerDeductionCertValidFrom: { type: Type.STRING },
          lowerDeductionCertValidTo: { type: Type.STRING },
          msmeRegNo: { type: Type.STRING },
          msmeCategory: { type: Type.STRING },

          deductorName: { type: Type.STRING },
          deductorPan: { type: Type.STRING },
          deductorTan: { type: Type.STRING },
          deductorGstin: { type: Type.STRING },
          deductorCategory: { type: Type.STRING },
          deductorAddress: { type: Type.STRING },

          documentType: { type: Type.STRING },
          invoiceNumber: { type: Type.STRING },
          invoiceDate: { type: Type.STRING },
          accountingCreditDate: { type: Type.STRING },
          paymentDate: { type: Type.STRING },
          currency: { type: Type.STRING },
          exchangeRate: { type: Type.NUMBER },
          contractOrPoNumber: { type: Type.STRING },
          servicePeriodFrom: { type: Type.STRING },
          servicePeriodTo: { type: Type.STRING },
          placeOfSupply: { type: Type.STRING },
          narration: { type: Type.STRING },
          lineItems: { type: Type.ARRAY, items: lineItemSchema },

          grossTaxableValue: { type: Type.NUMBER },
          cgstAmount: { type: Type.NUMBER },
          sgstAmount: { type: Type.NUMBER },
          igstAmount: { type: Type.NUMBER },
          utgstAmount: { type: Type.NUMBER },
          totalGstAmount: { type: Type.NUMBER },
          cessAmount: { type: Type.NUMBER },
          discountAmount: { type: Type.NUMBER },
          freightPackingAmount: { type: Type.NUMBER },
          reimbursementAmount: { type: Type.NUMBER },
          pureAgentReimbursement: { type: Type.BOOLEAN },
          advanceAdjusted: { type: Type.NUMBER },
          previousPaymentsSameInvoice: { type: Type.NUMBER },
          grossInvoiceTotal: { type: Type.NUMBER },
          netPayableBalance: { type: Type.NUMBER },
          paymentTerms: { type: Type.STRING },
          bankDetails: { type: Type.STRING },

          semanticNatureKey: { type: Type.STRING },
          semanticSummary: { type: Type.STRING },
          candidateCategories: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                natureKey: { type: Type.STRING },
                label: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                reasoning: { type: Type.STRING },
              },
              required: ['natureKey', 'label', 'confidence', 'reasoning'],
            },
          },
          rejectedAlternatives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                natureKey: { type: Type.STRING },
                sectionLabel: { type: Type.STRING },
                reasonRejected: { type: Type.STRING },
              },
              required: ['natureKey', 'sectionLabel', 'reasonRejected'],
            },
          },
          missingInformation: { type: Type.ARRAY, items: { type: Type.STRING } },
          conflictingIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
          ambiguityFlag: { type: Type.BOOLEAN },
          ambiguityReason: { type: Type.STRING },
          confidenceScore: { type: Type.NUMBER },
        },
        required: [
          'payeeName',
          'payeePan',
          'payeePanFormatValid',
          'payeeCategory',
          'payeeResidentialStatus',
          'deductorName',
          'documentType',
          'invoiceNumber',
          'invoiceDate',
          'narration',
          'lineItems',
          'grossTaxableValue',
          'totalGstAmount',
          'grossInvoiceTotal',
          'semanticNatureKey',
          'semanticSummary',
          'candidateCategories',
          'rejectedAlternatives',
          'missingInformation',
          'conflictingIndicators',
          'ambiguityFlag',
          'ambiguityReason',
          'confidenceScore',
        ],
      },
    },
  });

  const raw = JSON.parse(response.text || '{}');
  const pan = String(raw.payeePan || '').trim().toUpperCase();
  const panValid = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan);
  const rawNature = String(raw.semanticNatureKey || 'ambiguous_insufficient').trim();
  const semanticNatureKey = VALID_SEMANTIC_NATURE_KEYS.has(rawNature) ? rawNature : 'ambiguous_insufficient';
  const payeeCatRaw = String(raw.payeeCategory || 'Unknown').trim();
  const payeeCategory = VALID_PAYEE_CATEGORIES.has(payeeCatRaw) ? payeeCatRaw : 'Unknown';
  const docTypeRaw = String(raw.documentType || 'Tax Invoice').trim();
  const documentType = VALID_DOC_TYPES.has(docTypeRaw) ? docTypeRaw : 'Tax Invoice';
  const resStatus =
    raw.payeeResidentialStatus === 'Non-Resident'
      ? 'Non-Resident'
      : raw.payeeResidentialStatus === 'Resident'
      ? 'Resident'
      : 'Unknown';

  const lineItems = Array.isArray(raw.lineItems)
    ? raw.lineItems.map((li: any, idx: number) => {
        const sKey = String(li?.suggestedNatureKey || '').trim();
        return {
          lineNo: Number(li?.lineNo) || idx + 1,
          description: String(li?.description || '').trim(),
          hsnOrSac: String(li?.hsnOrSac || '').trim(),
          quantity: Number(li?.quantity) || 0,
          unitRate: Number(li?.unitRate) || 0,
          taxableValue: Number(li?.taxableValue) || 0,
          gstRatePct: Number(li?.gstRatePct) || 0,
          gstAmount: Number(li?.gstAmount) || 0,
          totalAmount: Number(li?.totalAmount) || 0,
          isReimbursement: Boolean(li?.isReimbursement),
          reimbursementBackedByThirdPartyBills: Boolean(li?.reimbursementBackedByThirdPartyBills),
          suggestedNatureKey: VALID_SEMANTIC_NATURE_KEYS.has(sKey) ? sKey : undefined,
          notes: li?.notes ? String(li.notes) : undefined,
        };
      })
    : [];

  return {
    payeeName: String(raw.payeeName || '').trim(),
    payeeTradeName: String(raw.payeeTradeName || '').trim(),
    payeePan: pan,
    payeePanFormatValid: panValid,
    payeeGstin: String(raw.payeeGstin || '').trim().toUpperCase(),
    payeeCategory,
    payeeResidentialStatus: resStatus,
    payeeAddress: String(raw.payeeAddress || '').trim(),
    payeeEmail: String(raw.payeeEmail || '').trim(),
    payeePhone: String(raw.payeePhone || '').trim(),
    payeeCountry: String(raw.payeeCountry || 'India').trim() || 'India',
    trcAvailable: Boolean(raw.trcAvailable),
    form10FAvailable: Boolean(raw.form10FAvailable),
    lowerDeductionCertNo: String(raw.lowerDeductionCertNo || '').trim(),
    lowerDeductionCertRate: Number(raw.lowerDeductionCertRate) || 0,
    lowerDeductionCertSection: String(raw.lowerDeductionCertSection || '').trim(),
    lowerDeductionCertValidFrom: normalizeIsoDateString(raw.lowerDeductionCertValidFrom),
    lowerDeductionCertValidTo: normalizeIsoDateString(raw.lowerDeductionCertValidTo),
    msmeRegNo: String(raw.msmeRegNo || '').trim(),
    msmeCategory: String(raw.msmeCategory || '').trim(),

    deductorName: String(raw.deductorName || '').trim(),
    deductorPan: String(raw.deductorPan || '').trim().toUpperCase(),
    deductorTan: String(raw.deductorTan || '').trim().toUpperCase(),
    deductorGstin: String(raw.deductorGstin || '').trim().toUpperCase(),
    deductorCategory: String(raw.deductorCategory || '').trim(),
    deductorAddress: String(raw.deductorAddress || '').trim(),

    documentType,
    invoiceNumber: String(raw.invoiceNumber || '').trim(),
    invoiceDate: normalizeIsoDateString(raw.invoiceDate),
    accountingCreditDate: normalizeIsoDateString(raw.accountingCreditDate),
    paymentDate: normalizeIsoDateString(raw.paymentDate),
    currency: String(raw.currency || 'INR').trim().toUpperCase() || 'INR',
    exchangeRate: Number(raw.exchangeRate) > 0 ? Number(raw.exchangeRate) : 1,
    contractOrPoNumber: String(raw.contractOrPoNumber || '').trim(),
    servicePeriodFrom: normalizeIsoDateString(raw.servicePeriodFrom),
    servicePeriodTo: normalizeIsoDateString(raw.servicePeriodTo),
    placeOfSupply: String(raw.placeOfSupply || '').trim(),
    narration: String(raw.narration || '').trim(),
    lineItems,

    grossTaxableValue: Number(raw.grossTaxableValue) || 0,
    cgstAmount: Number(raw.cgstAmount) || 0,
    sgstAmount: Number(raw.sgstAmount) || 0,
    igstAmount: Number(raw.igstAmount) || 0,
    utgstAmount: Number(raw.utgstAmount) || 0,
    totalGstAmount: Number(raw.totalGstAmount) || 0,
    cessAmount: Number(raw.cessAmount) || 0,
    discountAmount: Number(raw.discountAmount) || 0,
    freightPackingAmount: Number(raw.freightPackingAmount) || 0,
    reimbursementAmount: Number(raw.reimbursementAmount) || 0,
    pureAgentReimbursement: Boolean(raw.pureAgentReimbursement),
    advanceAdjusted: Number(raw.advanceAdjusted) || 0,
    previousPaymentsSameInvoice: Number(raw.previousPaymentsSameInvoice) || 0,
    grossInvoiceTotal: Number(raw.grossInvoiceTotal) || 0,
    netPayableBalance: Number(raw.netPayableBalance) || 0,
    paymentTerms: String(raw.paymentTerms || '').trim(),
    bankDetails: String(raw.bankDetails || '').trim(),

    semanticNatureKey,
    semanticSummary: String(raw.semanticSummary || '').trim(),
    candidateCategories: Array.isArray(raw.candidateCategories)
      ? raw.candidateCategories.map((c: any) => {
          const ck = String(c?.natureKey || '').trim();
          return {
            natureKey: VALID_SEMANTIC_NATURE_KEYS.has(ck) ? ck : 'ambiguous_insufficient',
            label: String(c?.label || ck),
            confidence: Math.min(100, Math.max(0, Number(c?.confidence) || 0)),
            reasoning: String(c?.reasoning || ''),
          };
        })
      : [],
    rejectedAlternatives: Array.isArray(raw.rejectedAlternatives)
      ? raw.rejectedAlternatives.map((r: any) => {
          const rk = String(r?.natureKey || '').trim();
          return {
            natureKey: VALID_SEMANTIC_NATURE_KEYS.has(rk) ? rk : 'ambiguous_insufficient',
            sectionLabel: String(r?.sectionLabel || ''),
            reasonRejected: String(r?.reasonRejected || ''),
          };
        })
      : [],
    missingInformation: Array.isArray(raw.missingInformation) ? raw.missingInformation.map(String) : [],
    conflictingIndicators: Array.isArray(raw.conflictingIndicators) ? raw.conflictingIndicators.map(String) : [],
    ambiguityFlag: Boolean(raw.ambiguityFlag) || semanticNatureKey === 'ambiguous_insufficient',
    ambiguityReason: String(raw.ambiguityReason || '').trim(),
    confidenceScore: Math.min(100, Math.max(0, Number(raw.confidenceScore) || 0)),
    extractionMethod:
      params.base64Data && supportedInlineMimes.has(normalizedMime)
        ? 'Gemini Vision/OCR'
        : 'Gemini Text/Structured',
    extractedRawSnippet: params.textContent ? String(params.textContent).slice(0, 1500) : '',
  };
}





