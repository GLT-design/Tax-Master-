import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import {
  DocumentExtractedCellMeta,
  DocumentExtractedTable,
} from '../types';
import { uid } from './tds';

export interface InspectedExcelWorksheet {
  name: string;
  state: 'visible' | 'hidden' | 'veryHidden';
  totalRows: number;
  hiddenRowCount: number;
  hiddenColCount: number;
  formulaCount: number;
  mergedRanges: string[];
  headers: string[];
  rows: string[][];
  cellRefs: DocumentExtractedCellMeta[][];
  textLines: string[];
  headerRowIdx: number;
}

export interface InspectedExcelWorkbookResult {
  engine: 'ExcelJS' | 'SheetJS-OLE2';
  sheetNames: string[];
  worksheets: InspectedExcelWorksheet[];
  tables: DocumentExtractedTable[];
  combinedText: string;
  totalRowsAllSheets: number;
  totalFormulasCount: number;
  totalHiddenRowsCount: number;
  hiddenSheetsCount: number;
  formulasIdentified: Array<{
    sheetName: string;
    cellRef: string;
    formula: string;
    evaluatedValue: string;
  }>;
  warnings: string[];
}

function formatExcelCellValue(val: unknown): {
  display: string;
  formula?: string;
  evaluated?: string;
} {
  if (val === null || val === undefined) {
    return { display: '' };
  }
  if (val instanceof Date) {
    return { display: val.toISOString().slice(0, 10) };
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, any>;
    // ExcelJS formula cell: { formula: 'SUM(B2:B10)', result: 12345 } or { sharedFormula: ... }
    if (typeof obj.formula === 'string' || typeof obj.sharedFormula === 'string') {
      const formulaStr = obj.formula ? `=${obj.formula}` : `=[shared:${obj.sharedFormula}]`;
      const resVal = obj.result;
      const evaluated =
        resVal && typeof resVal === 'object' && 'error' in resVal
          ? String(resVal.error || '#ERR')
          : resVal instanceof Date
          ? resVal.toISOString().slice(0, 10)
          : resVal !== null && resVal !== undefined
          ? String(resVal).trim()
          : '';
      return {
        display: evaluated || formulaStr,
        formula: formulaStr,
        evaluated,
      };
    }
    // RichText array
    if (Array.isArray(obj.richText)) {
      const joined = obj.richText.map((r: any) => String(r?.text || '')).join('');
      return { display: joined.replace(/\s+/g, ' ').trim() };
    }
    // Hyperlink cell
    if (typeof obj.text === 'string') {
      return { display: obj.text.replace(/\s+/g, ' ').trim() };
    }
    if ('error' in obj) {
      return { display: String(obj.error || '#ERR') };
    }
    return { display: String(obj.result ?? obj.value ?? '').trim() };
  }
  return { display: String(val).replace(/\s+/g, ' ').trim() };
}

function findBestHeaderRowIndex(rows: string[][]): number {
  const limit = Math.min(rows.length, 30);
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < limit; i++) {
    const row = rows[i] || [];
    const nonEmpty = row.filter((c) => String(c || '').trim().length > 0);
    if (nonEmpty.length < 2) continue;
    const textCells = nonEmpty.filter((c) => /[A-Za-z]/.test(c) && c.length <= 64).length;
    const score = nonEmpty.length * 2 + textCells;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function columnNumberToLetter(colNum: number): string {
  let n = Math.max(1, colNum);
  let res = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    res = String.fromCharCode(65 + rem) + res;
    n = Math.floor((n - 1) / 26);
  }
  return res;
}

/**
 * Reads every worksheet of an Excel workbook (.xlsx / .xlsm via ExcelJS; legacy .xls via SheetJS fallback)
 * without row truncation, preserving exact sheet names, formulas, evaluated values, hidden rows/columns,
 * merged cells, and exact cell addresses (e.g. "Sheet1!B14").
 */
export async function inspectExcelWorkbookComprehensive(
  buffer: ArrayBuffer
): Promise<InspectedExcelWorkbookResult> {
  const bytes = new Uint8Array(buffer);
  const isOle2Legacy =
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (!isOle2Legacy) {
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer.slice(0));
      const worksheets: InspectedExcelWorksheet[] = [];
      const tables: DocumentExtractedTable[] = [];
      const textChunks: string[] = [];
      const formulasIdentified: InspectedExcelWorkbookResult['formulasIdentified'] = [];
      const warnings: string[] = [];
      let totalRowsAllSheets = 0;
      let totalFormulasCount = 0;
      let totalHiddenRowsCount = 0;
      let hiddenSheetsCount = 0;

      workbook.eachSheet((sheet) => {
        const sheetState: 'visible' | 'hidden' | 'veryHidden' =
          sheet.state === 'veryHidden'
            ? 'veryHidden'
            : sheet.state === 'hidden'
            ? 'hidden'
            : 'visible';
        if (sheetState !== 'visible') {
          hiddenSheetsCount += 1;
          warnings.push(`Worksheet "${sheet.name}" is marked "${sheetState}". Values inspected for audit transparency.`);
        }

        const mergedRanges = Array.isArray((sheet as any).model?.merges)
          ? ([...(sheet as any).model.merges] as string[])
          : [];

        let hiddenColCount = 0;
        const hiddenColsSet = new Set<number>();
        if (Array.isArray(sheet.columns)) {
          sheet.columns.forEach((col, cIdx) => {
            if (col?.hidden) {
              hiddenColCount += 1;
              hiddenColsSet.add(cIdx + 1);
            }
          });
        }

        const rawMatrix: string[][] = [];
        const rawCellMeta: DocumentExtractedCellMeta[][] = [];
        const textLines: string[] = [];
        let maxCol = Math.max(1, sheet.columnCount || sheet.actualColumnCount || 1);
        let sheetHiddenRows = 0;
        let sheetFormulas = 0;

        sheet.eachRow({ includeEmpty: false }, (row, rowNum) => {
          const isHiddenRow = Boolean(row.hidden);
          if (isHiddenRow) sheetHiddenRows += 1;
          const rowVals: string[] = [];
          const rowMeta: DocumentExtractedCellMeta[] = [];
          const rowMax = Math.max(maxCol, row.cellCount || 0);
          maxCol = rowMax;

          for (let c = 1; c <= rowMax; c++) {
            const cell = row.getCell(c);
            const isHiddenCol = hiddenColsSet.has(c) || Boolean(sheet.getColumn(c)?.hidden);
            const parsed = formatExcelCellValue(cell.value);
            if (parsed.formula) {
              sheetFormulas += 1;
              if (formulasIdentified.length < 1500) {
                formulasIdentified.push({
                  sheetName: sheet.name,
                  cellRef: cell.address || `${columnNumberToLetter(c)}${rowNum}`,
                  formula: parsed.formula,
                  evaluatedValue: parsed.evaluated || parsed.display,
                });
              }
            }
            rowVals.push(parsed.display);
            rowMeta.push({
              address: cell.address || `${columnNumberToLetter(c)}${rowNum}`,
              ...(parsed.formula ? { formula: parsed.formula } : {}),
              ...(parsed.evaluated !== undefined ? { evaluatedValue: parsed.evaluated } : {}),
              ...(isHiddenRow ? { isHiddenRow: true } : {}),
              ...(isHiddenCol ? { isHiddenCol: true } : {}),
              ...(cell.numFmt ? { numberFormat: String(cell.numFmt) } : {}),
            });
          }

          if (rowVals.some((v) => v.length > 0)) {
            rawMatrix.push(rowVals);
            rawCellMeta.push(rowMeta);
            const lineTxt = rowVals.filter(Boolean).join(' | ');
            if (lineTxt) {
              textLines.push(isHiddenRow ? `[HIDDEN ROW ${rowNum}] ${lineTxt}` : lineTxt);
            }
          }
        });

        totalRowsAllSheets += rawMatrix.length;
        totalFormulasCount += sheetFormulas;
        totalHiddenRowsCount += sheetHiddenRows;
        if (sheetHiddenRows > 0) {
          warnings.push(`Worksheet "${sheet.name}" contains ${sheetHiddenRows} hidden row(s); hidden values were extracted and flagged.`);
        }

        const headerIdx = findBestHeaderRowIndex(rawMatrix);
        const headers =
          rawMatrix.length > 0
            ? (rawMatrix[headerIdx] || []).map((h, i) => h || `Column ${i + 1}`)
            : [];
        const dataRows = rawMatrix.length > headerIdx + 1 ? rawMatrix.slice(headerIdx + 1) : [];
        const dataCellRefs = rawCellMeta.length > headerIdx + 1 ? rawCellMeta.slice(headerIdx + 1) : [];

        worksheets.push({
          name: sheet.name,
          state: sheetState,
          totalRows: rawMatrix.length,
          hiddenRowCount: sheetHiddenRows,
          hiddenColCount,
          formulaCount: sheetFormulas,
          mergedRanges,
          headers,
          rows: dataRows,
          cellRefs: dataCellRefs,
          textLines,
          headerRowIdx: headerIdx,
        });

        if (rawMatrix.length >= 1) {
          tables.push({
            id: `tbl-xlsx-${uid()}`,
            sheetOrSectionName: sheet.name,
            headers,
            rows: dataRows,
            totalRowCount: dataRows.length,
            hiddenRowCount: sheetHiddenRows,
            formulaCount: sheetFormulas,
            cellRefs: dataCellRefs,
          });
        }

        if (textLines.length > 0) {
          textChunks.push(
            `--- Sheet: ${sheet.name} (${sheetState}, ${rawMatrix.length} rows, ${sheetFormulas} formulas) ---\n${textLines.join('\n')}`
          );
        }
      });

      return {
        engine: 'ExcelJS',
        sheetNames: worksheets.map((w) => w.name),
        worksheets,
        tables,
        combinedText: textChunks.join('\n'),
        totalRowsAllSheets,
        totalFormulasCount,
        totalHiddenRowsCount,
        hiddenSheetsCount,
        formulasIdentified,
        warnings,
      };
    } catch {
      // Fall through to SheetJS parser if ExcelJS cannot open a malformed OOXML stream
    }
  }

  // Legacy OLE2 .xls or fallback via SheetJS (without truncating rows!)
  const wb = XLSX.read(buffer, { type: 'array', cellFormula: true, cellDates: true });
  const worksheets: InspectedExcelWorksheet[] = [];
  const tables: DocumentExtractedTable[] = [];
  const textChunks: string[] = [];
  const formulasIdentified: InspectedExcelWorkbookResult['formulasIdentified'] = [];
  const warnings: string[] = [];
  let totalRowsAllSheets = 0;
  let totalFormulasCount = 0;
  let totalHiddenRowsCount = 0;
  let hiddenSheetsCount = 0;

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const sheetMeta = wb.Workbook?.Sheets?.find((s) => s.name === sheetName);
    const hiddenFlag = Number(sheetMeta?.Hidden || 0);
    const sheetState: 'visible' | 'hidden' | 'veryHidden' =
      hiddenFlag === 2 ? 'veryHidden' : hiddenFlag === 1 ? 'hidden' : 'visible';
    if (sheetState !== 'visible') {
      hiddenSheetsCount += 1;
      warnings.push(`Worksheet "${sheetName}" is marked "${sheetState}".`);
    }

    const aoa = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });
    const rowsInfo = (sheet['!rows'] || []) as Array<{ hidden?: boolean } | undefined>;
    const colsInfo = (sheet['!cols'] || []) as Array<{ hidden?: boolean } | undefined>;
    const hiddenColCount = colsInfo.filter((c) => Boolean(c?.hidden)).length;
    const rawMatrix: string[][] = [];
    const rawCellMeta: DocumentExtractedCellMeta[][] = [];
    const textLines: string[] = [];
    let sheetHiddenRows = 0;
    let sheetFormulas = 0;

    aoa.forEach((rawRow, rIdx) => {
      if (!Array.isArray(rawRow)) return;
      const isHiddenRow = Boolean(rowsInfo[rIdx]?.hidden);
      if (isHiddenRow) sheetHiddenRows += 1;
      const rowVals: string[] = [];
      const rowMeta: DocumentExtractedCellMeta[] = [];

      rawRow.forEach((cellVal, cIdx) => {
        const addr = `${columnNumberToLetter(cIdx + 1)}${rIdx + 1}`;
        const cellObj = sheet[addr];
        const formula = cellObj?.f ? `=${cellObj.f}` : undefined;
        if (formula) {
          sheetFormulas += 1;
          if (formulasIdentified.length < 1500) {
            formulasIdentified.push({
              sheetName,
              cellRef: addr,
              formula,
              evaluatedValue: String(cellVal ?? '').trim(),
            });
          }
        }
        const display = cellVal instanceof Date ? cellVal.toISOString().slice(0, 10) : String(cellVal ?? '').replace(/\s+/g, ' ').trim();
        rowVals.push(display);
        rowMeta.push({
          address: addr,
          ...(formula ? { formula, evaluatedValue: display } : {}),
          ...(isHiddenRow ? { isHiddenRow: true } : {}),
          ...(colsInfo[cIdx]?.hidden ? { isHiddenCol: true } : {}),
        });
      });

      if (rowVals.some((v) => v.length > 0)) {
        rawMatrix.push(rowVals);
        rawCellMeta.push(rowMeta);
        const lineTxt = rowVals.filter(Boolean).join(' | ');
        if (lineTxt) textLines.push(isHiddenRow ? `[HIDDEN ROW ${rIdx + 1}] ${lineTxt}` : lineTxt);
      }
    });

    totalRowsAllSheets += rawMatrix.length;
    totalFormulasCount += sheetFormulas;
    totalHiddenRowsCount += sheetHiddenRows;
    if (sheetHiddenRows > 0) {
      warnings.push(`Worksheet "${sheetName}" contains ${sheetHiddenRows} hidden row(s).`);
    }

    const headerIdx = findBestHeaderRowIndex(rawMatrix);
    const headers =
      rawMatrix.length > 0
        ? (rawMatrix[headerIdx] || []).map((h, i) => h || `Column ${i + 1}`)
        : [];
    const dataRows = rawMatrix.length > headerIdx + 1 ? rawMatrix.slice(headerIdx + 1) : [];
    const dataCellRefs = rawCellMeta.length > headerIdx + 1 ? rawCellMeta.slice(headerIdx + 1) : [];

    worksheets.push({
      name: sheetName,
      state: sheetState,
      totalRows: rawMatrix.length,
      hiddenRowCount: sheetHiddenRows,
      hiddenColCount,
      formulaCount: sheetFormulas,
      mergedRanges: (sheet['!merges'] || []).map((m) => XLSX.utils.encode_range(m)),
      headers,
      rows: dataRows,
      cellRefs: dataCellRefs,
      textLines,
      headerRowIdx: headerIdx,
    });

    if (rawMatrix.length >= 1) {
      tables.push({
        id: `tbl-xls-${uid()}`,
        sheetOrSectionName: sheetName,
        headers,
        rows: dataRows,
        totalRowCount: dataRows.length,
        hiddenRowCount: sheetHiddenRows,
        formulaCount: sheetFormulas,
        cellRefs: dataCellRefs,
      });
    }

    if (textLines.length > 0) {
      textChunks.push(
        `--- Sheet: ${sheetName} (${sheetState}, ${rawMatrix.length} rows, ${sheetFormulas} formulas) ---\n${textLines.join('\n')}`
      );
    }
  }

  return {
    engine: 'SheetJS-OLE2',
    sheetNames: worksheets.map((w) => w.name),
    worksheets,
    tables,
    combinedText: textChunks.join('\n'),
    totalRowsAllSheets,
    totalFormulasCount,
    totalHiddenRowsCount,
    hiddenSheetsCount,
    formulasIdentified,
    warnings,
  };
}

/**
 * Security & DLP sanitizer (§14 & §16):
 * Never store plaintext passwords, OTPs, PINs, or session/bearer tokens inside persisted document text/snippets.
 */
export function scrubSensitiveCredentialsFromText(rawText: string): {
  sanitized: string;
  redactionsCount: number;
} {
  if (!rawText) return { sanitized: '', redactionsCount: 0 };
  let count = 0;
  let text = rawText;

  const patterns: Array<[RegExp, string]> = [
    [
      /(\b(?:portal\s*password|password|passcode|pin|secret\s*key|client\s*secret|api\s*key|auth\s*token|bearer)\b\s*[:=\-]\s*)([^\s\r\n,;]+)/gi,
      '$1[REDACTED-CREDENTIAL]',
    ],
    [
      /(\b(?:otp|one\s*time\s*password|verification\s*code)\b\s*(?:is|:|=|-)\s*)(\d{4,8})\b/gi,
      '$1[REDACTED-OTP]',
    ],
    [/(\bAuthorization\s*:\s*Bearer\s+)([A-Za-z0-9\-._~+/]+=*)/gi, '$1[REDACTED-TOKEN]'],
  ];

  for (const [re, replacement] of patterns) {
    text = text.replace(re, (...args) => {
      count += 1;
      const prefix = args[1] || '';
      if (replacement.includes('OTP')) return `${prefix}[REDACTED-OTP]`;
      if (replacement.includes('TOKEN')) return `${prefix}[REDACTED-TOKEN]`;
      return `${prefix}[REDACTED-CREDENTIAL]`;
    });
  }

  return { sanitized: text, redactionsCount: count };
}
