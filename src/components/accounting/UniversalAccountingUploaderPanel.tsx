import React, { useMemo, useState } from 'react';
import {
  AppState,
  BankAccountRecord,
  BankImportStagingBatch,
  InvoiceVoucherProposal,
  LedgerAccount,
} from '../../types';
import { fmtD, money, todayISO, uid } from '../../utils/tds';
import {
  applyBankStatementUploadMode,
  approveAndPostInvoiceProposal,
  extractBankStatementFromPdfStages,
  generateInvoiceVoucherProposalFromUpload,
  parseBankStatementBufferUnified,
} from '../../utils/enterpriseAccountingEngine';
import { extractPdfViaPdfjs } from '../../utils/documentSemanticMapper';
import { decodeUploadedTextBuffer } from '../../utils/xmlFinancialEngine';
import { parseErpFileUnified, commitErpPayloadAtomic } from '../../utils/erpUnifiedUploader';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { archiveSuiteFileToVault, unpackSuiteFiles, UploadQueueRow } from '../../utils/suiteUploadKit';
import { SmartSuiteDropzone } from '../shared/SmartSuiteDropzone';
import { useUiFeedback } from '../UiFeedback';
import { CheckCircle2, FileText, Lock, X } from 'lucide-react';

interface UniversalAccountingUploaderPanelProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  currentUser: string;
  ledgers: LedgerAccount[];
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNavigateTab: (tab: string) => void;
}

type UploadCategoryTarget = 'Auto-Detect / Invoice' | 'Bank Statement' | 'Purchase Invoice' | 'Sales Invoice' | 'Tally / Zoho / SAP / TB';

export const UniversalAccountingUploaderPanel: React.FC<UniversalAccountingUploaderPanelProps> = ({
  state,
  activeClient,
  activeFy,
  currentUser,
  ledgers,
  onMutateState,
  onNavigateTab,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const [targetKind, setTargetKind] = useState<UploadCategoryTarget>('Auto-Detect / Invoice');
  const [uploadMode, setUploadMode] = useState<'New' | 'Replace Existing' | 'Merge'>('New');
  const [busy, setBusy] = useState(false);
  const [queueRows, setQueueRows] = useState<UploadQueueRow[]>([]);
  const [pendingUnlock, setPendingUnlock] = useState<{ file: File; error?: string } | null>(null);
  const [pdfPwd, setPdfPwd] = useState('');

  const clientProposals = useMemo(
    () =>
      (state.invoiceVoucherProposals || []).filter(
        (p) => (!activeClient || p.code === activeClient) && p.fy === activeFy
      ),
    [state.invoiceVoucherProposals, activeClient, activeFy]
  );

  const clientBanks = useMemo(
    () => (state.bankAccounts || []).filter((b) => !activeClient || b.code === activeClient),
    [state.bankAccounts, activeClient]
  );

  const ensureBankAccount = (hintName?: string): { bank: BankAccountRecord; created: boolean } => {
    if (clientBanks[0]) return { bank: clientBanks[0], created: false };
    const created: BankAccountRecord = {
      id: `bnk-${uid()}`,
      code: activeClient,
      accountHolderName: activeClient,
      bankName: hintName || 'Primary Operating Bank',
      bankCategory: 'Private Sector',
      branchName: 'Main Branch',
      accountNumber: `AC-${activeClient}-01`,
      accountType: 'Current',
      ifscCode: '',
      openingBalance: 0,
      openingBalanceDate: `${activeFy.slice(0, 4)}-04-01`,
      active: true,
    };
    return { bank: created, created: true };
  };

  const processSingleFile = async (file: File, password?: string) => {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const { bank: targetBank, created: bankAutoCreated } = ensureBankAccount(file.name.replace(/\.[^.]+$/, ''));

    // Register every file into Centralized Client Master & Document Repository
    const vaultRes = await archiveSuiteFileToVault({
      item: {
        originalFileName: file.name,
        extension: ext,
        sizeBytes: file.size,
        mimeType: file.type || 'application/octet-stream',
        bytes,
        file,
        sha256Hash: `${file.name}-${file.size}-${Date.now()}`,
      },
      suite: 'Accounting',
      clientCode: activeClient,
      fy: activeFy,
    });

    let registeredDocId = vaultRes.meta?.fileId;
    onMutateState((prev) => {
      const reg = registerRecognizedUploadIntoState(prev, {
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        bytes,
        sha256Hash: `${file.name}-${file.size}`,
        serverFileId: vaultRes.meta?.fileId,
        originSuiteId: 'accounting',
        sourceUploader: 'Universal Accounting Uploader',
        clientCodeHint: activeClient,
        fyHint: activeFy,
        actorName: currentUser,
        remarks: `Accounting Upload (${targetKind})`,
      });
      registeredDocId = reg.record.id;
      return reg.nextState;
    });

    // 1. ERP / Tally / Zoho / SAP / TB branch
    if (
      targetKind === 'Tally / Zoho / SAP / TB' ||
      ext === 'xml' ||
      ext === 'json' ||
      /tally|zoho|sap|trial|tb/i.test(file.name)
    ) {
      const parsedErp = await parseErpFileUnified({
        file,
        clientCodeHint: activeClient,
        fyHint: activeFy,
      });
      if (parsedErp.ledgers.length > 0 || parsedErp.vouchers.length > 0 || parsedErp.groups.length > 0) {
        onMutateState(
          (prev) =>
            commitErpPayloadAtomic(prev, {
              parsed: parsedErp,
              preferredClientCode: activeClient,
              actor: currentUser,
            }).nextState,
          `Imported ${parsedErp.ledgers.length} ledgers & ${parsedErp.vouchers.length} vouchers from ${file.name}`
        );
        return `Imported ${parsedErp.ledgers.length} ledgers, ${parsedErp.vouchers.length} vouchers`;
      }
    }

    // 2. Bank statement branch (or OFX/MT940/CSV/Excel/PDF bank statement)
    const isBankFormat =
      targetKind === 'Bank Statement' ||
      ['ofx', 'qfx', 'mt940', 'sta', '940', 'csv', 'tsv', 'xlsx', 'xls', 'xlsm', 'ods'].includes(ext);

    if (isBankFormat && targetKind !== 'Purchase Invoice' && targetKind !== 'Sales Invoice') {
      const batchId = `bat-uau-${uid()}`;
      const clientRules = (state.clientLedgerMappingRules || []).filter((r) => r.code === activeClient);
      const parsed = parseBankStatementBufferUnified({
        buffer: buf,
        fileName: file.name,
        clientCode: activeClient,
        fy: activeFy,
        bankAccountId: targetBank.id,
        batchId,
        existingLines: state.bankStatementLines || [],
        clientRules,
      });
      if (parsed.lines.length > 0) {
        const modeRes = applyBankStatementUploadMode({
          mode: uploadMode,
          newLines: parsed.lines,
          existingLines: state.bankStatementLines || [],
          bankAccountId: targetBank.id,
          fy: activeFy,
          clientCode: activeClient,
        });
        const batch: BankImportStagingBatch = {
          id: batchId,
          timestamp: new Date().toISOString(),
          code: activeClient,
          fy: activeFy,
          bankAccountId: targetBank.id,
          fileName: file.name,
          sourceMethod: parsed.sourceMethod,
          uploadMode,
          totalLines: modeRes.addedCount,
          duplicatesDetected: modeRes.skippedDuplicateCount,
          status: 'Staged for Review',
          notes: `Universal Uploader staged ${modeRes.addedCount} bank row(s)`,
        };
        onMutateState(
          (prev) => ({
            ...prev,
            bankStatementLines: modeRes.mergedAllLines,
            bankImportBatches: [batch, ...(prev.bankImportBatches || [])],
            bankUploadMetas: [{ ...parsed.metadata, uploadMode, uploadedBy: currentUser }, ...(prev.bankUploadMetas || [])],
            bankAccounts: bankAutoCreated ? [targetBank, ...(prev.bankAccounts || [])] : prev.bankAccounts,
          }),
          `Uploaded ${modeRes.addedCount} bank statement lines via Universal Accounting Uploader`
        );
        return `Bank Statement: ${modeRes.addedCount} rows staged (${uploadMode})`;
      }
    }

    // 3. PDF path (Bank Statement or Invoice PDF via PDF.js native extraction)
    if (ext === 'pdf') {
      if (targetKind === 'Bank Statement' || /statement|passbook|bank/i.test(file.name)) {
        const pdfRes = await extractBankStatementFromPdfStages({
          buffer: buf,
          fileName: file.name,
          clientCode: activeClient,
          fy: activeFy,
          bankAccountId: targetBank.id,
          batchId: `bat-pdf-${uid()}`,
          existingLines: state.bankStatementLines || [],
          clientRules: (state.clientLedgerMappingRules || []).filter((r) => r.code === activeClient),
          password,
        });
        if (pdfRes.status === 'password_required' || pdfRes.status === 'incorrect_password') {
          setPendingUnlock({ file, error: pdfRes.errorMessage });
          return 'Password required to unlock PDF';
        }
        if (pdfRes.status === 'ok' && pdfRes.lines.length > 0) {
          const modeRes = applyBankStatementUploadMode({
            mode: uploadMode,
            newLines: pdfRes.lines,
            existingLines: state.bankStatementLines || [],
            bankAccountId: targetBank.id,
            fy: activeFy,
            clientCode: activeClient,
          });
          onMutateState((prev) => ({
            ...prev,
            bankStatementLines: modeRes.mergedAllLines,
            bankUploadMetas: pdfRes.metadata ? [{ ...pdfRes.metadata, uploadMode }, ...(prev.bankUploadMetas || [])] : prev.bankUploadMetas,
            bankAccounts: bankAutoCreated ? [targetBank, ...(prev.bankAccounts || [])] : prev.bankAccounts,
          }));
          setPendingUnlock(null);
          setPdfPwd('');
          return `PDF Bank Statement: ${modeRes.addedCount} lines extracted (${pdfRes.stageUsed})`;
        }
      }

      const rawPdf = await extractPdfViaPdfjs(buf, password);
      if (rawPdf.passwordRequired) {
        setPendingUnlock({ file, error: rawPdf.errorMessage });
        return 'Password required to unlock PDF';
      }
      const proposal = generateInvoiceVoucherProposalFromUpload({
        clientCode: activeClient,
        fy: activeFy,
        sourceDocId: registeredDocId,
        sourceFileName: file.name,
        rawText: rawPdf.text,
        invoiceCategory: targetKind === 'Sales Invoice' ? 'Sales Invoice' : 'Purchase Bill',
        ledgers,
      });
      onMutateState(
        (prev) => ({
          ...prev,
          invoiceVoucherProposals: [proposal, ...(prev.invoiceVoucherProposals || [])],
        }),
        `Generated Invoice Voucher Proposal ${proposal.invoiceNo} for ${proposal.partyName}`
      );
      return `Invoice Proposal: ${proposal.partyName} · ${money(proposal.totalAmount)} (Pending CA Approval)`;
    }

    // 4. Text / Invoice document
    const rawTxt = decodeUploadedTextBuffer(buf);
    const proposal = generateInvoiceVoucherProposalFromUpload({
      clientCode: activeClient,
      fy: activeFy,
      sourceDocId: registeredDocId,
      sourceFileName: file.name,
      rawText: rawTxt,
      invoiceCategory: targetKind === 'Sales Invoice' ? 'Sales Invoice' : 'Purchase Bill',
      ledgers,
    });
    onMutateState(
      (prev) => ({
        ...prev,
        invoiceVoucherProposals: [proposal, ...(prev.invoiceVoucherProposals || [])],
      }),
      `Generated Invoice Voucher Proposal ${proposal.invoiceNo}`
    );
    return `Invoice Proposal staged: ${proposal.invoiceNo} (${money(proposal.totalAmount)})`;
  };

  const handleFiles = async (files: FileList | File[] | null) => {
    const raw = files ? Array.from(files) : [];
    if (raw.length === 0) return;

    const { items } = await unpackSuiteFiles(raw, {
      allowedExtensions: [
        'pdf', 'xlsx', 'xls', 'xlsm', 'ods', 'csv', 'tsv', 'txt',
        'ofx', 'qfx', 'mt940', 'sta', '940', 'xml', 'json',
        'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff',
      ],
      unpackZip: true,
    });
    if (items.length === 0) return;

    const initialQ: UploadQueueRow[] = items.map((it, idx) => ({
      id: `uau-${Date.now()}-${idx}`,
      fileName: it.originalFileName,
      sizeBytes: it.sizeBytes,
      stage: 'queued',
      stageLabel: 'Queued',
    }));
    setQueueRows(initialQ);
    setBusy(true);
    try {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const qId = initialQ[i].id;
        setQueueRows((prev) => prev.map((r) => (r.id === qId ? { ...r, stage: 'parsing', stageLabel: 'Processing...' } : r)));
        const detail = await processSingleFile(it.file);
        setQueueRows((prev) =>
          prev.map((r) => (r.id === qId ? { ...r, stage: 'done', stageLabel: 'Processed', detail } : r))
        );
      }
      notify('Universal Uploader Completed', 'success', `Processed ${items.length} file(s) using shared engine.`);
    } catch (err: any) {
      notify('Upload Error', 'error', err?.message || 'Processing failed');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveInvoiceProposal = async (proposal: InvoiceVoucherProposal) => {
    const ok = await confirmAction({
      title: `Approve & Post ${proposal.invoiceCategory} (${proposal.invoiceNo})?`,
      message: `Party: ${proposal.partyName} · Taxable: ${money(proposal.taxableValue)} · Total: ${money(proposal.totalAmount)}${
        proposal.tdsApplicable ? ` · TDS ${proposal.tdsSection}: ${money(proposal.tdsAmount)}` : ''
      }.`,
      confirmLabel: 'Approve & Post Voucher',
    });
    if (!ok) return;

    const res = approveAndPostInvoiceProposal({ proposal, reviewerName: currentUser });
    if (!res.ok || !res.voucher || !res.updatedProposal) {
      notify('Cannot Post Invoice Proposal', 'error', res.error || 'Unbalanced invoice proposal');
      return;
    }
    onMutateState(
      (prev) => ({
        ...prev,
        accountingVouchers: [res.voucher!, ...(prev.accountingVouchers || [])],
        invoiceVoucherProposals: (prev.invoiceVoucherProposals || []).map((p) =>
          p.id === proposal.id ? res.updatedProposal! : p
        ),
      }),
      `Approved & posted ${proposal.invoiceCategory} ${proposal.invoiceNo} (${money(proposal.totalAmount)})`
    );
    notify('Invoice Voucher Posted', 'success', `${res.voucher.voucherNo} · ${money(res.voucher.totalDebit)}`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Universal Accounting Uploader &amp; Document-to-Voucher Hub
          </h3>
          <p className="text-xs text-slate-500">
            Unified engine for Bank Statements, Purchase/Sales Invoices (GST + TDS + Asset classification), Trial Balance, and Tally/Zoho/SAP files.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={targetKind}
            onChange={(e) => setTargetKind(e.target.value as UploadCategoryTarget)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
          >
            <option value="Auto-Detect / Invoice">Auto-Detect (Invoice / Bank / ERP)</option>
            <option value="Bank Statement">Bank Statement (PDF/Excel/OFX/MT940)</option>
            <option value="Purchase Invoice">Purchase / Expense Bill (Invoice → JV)</option>
            <option value="Sales Invoice">Sales Invoice (Invoice → Sales Voucher)</option>
            <option value="Tally / Zoho / SAP / TB">Tally XML / Zoho / SAP / Trial Balance</option>
          </select>
          <select
            value={uploadMode}
            onChange={(e) => setUploadMode(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
          >
            <option value="New">Mode: New Upload</option>
            <option value="Replace Existing">Mode: Replace Existing</option>
            <option value="Merge">Mode: Merge Statements</option>
          </select>
        </div>
      </div>

      {pendingUnlock && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-400 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
              <Lock className="w-4 h-4" /> Password Required: {pendingUnlock.file.name}
            </span>
            <button type="button" onClick={() => setPendingUnlock(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-slate-500">{pendingUnlock.error || 'Enter password to unlock protected PDF in memory.'}</p>
          <div className="flex gap-2">
            <input
              type="password"
              value={pdfPwd}
              onChange={(e) => setPdfPwd(e.target.value)}
              placeholder="PDF Password..."
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 w-60"
            />
            <button
              type="button"
              onClick={() => void processSingleFile(pendingUnlock.file, pdfPwd)}
              className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer"
            >
              Unlock &amp; Extract
            </button>
          </div>
        </div>
      )}

      <SmartSuiteDropzone
        title="Drop Bank Statements, Vendor Invoices, Trial Balances, Tally XML, or ZIP Archives"
        description="Automatically archives files into the Client Document Repository, identifies GST/TDS/Capital Asset nature on invoices, and preserves raw statement narrations."
        accept=".pdf,.xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt,.ofx,.qfx,.mt940,.sta,.940,.xml,.json,.png,.jpg,.jpeg,.webp,.zip"
        multiple
        busy={busy}
        buttonLabel="Upload Accounting Documents"
        scopeContext={`Client: ${activeClient} · Target: ${targetKind} · FY ${activeFy}`}
        supportedLabel="PDF · XLSX/XLS/XLSM/ODS · CSV/TSV/TXT · OFX/MT940 · Tally XML/Zoho JSON · ZIP"
        onFilesSelected={(files) => handleFiles(files)}
        queueRows={queueRows}
        onClearQueue={() => setQueueRows([])}
      />

      {/* Part 5.2: Invoice-to-Accounting Mapping Queue */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              Automatic Document-to-Voucher Proposals ({clientProposals.length})
            </h4>
            <p className="text-[11px] text-slate-500">
              Extracts Supplier, GSTIN, Invoice No, Taxable Value, GST, Asset/Expense Nature &amp; TDS section. Requires explicit CA approval before posting.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('vouchers')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            View Posted Vouchers
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                <th className="p-2.5">Invoice &amp; File</th>
                <th className="p-2.5">Party &amp; GSTIN</th>
                <th className="p-2.5">Nature &amp; Head</th>
                <th className="p-2.5 text-right">Taxable</th>
                <th className="p-2.5 text-right">GST</th>
                <th className="p-2.5 text-right">TDS</th>
                <th className="p-2.5 text-right">Total</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5 text-right">Approval</th>
              </tr>
            </thead>
            <tbody>
              {clientProposals.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="p-2.5">
                    <div className="font-semibold">{p.invoiceNo}</div>
                    <div className="text-[11px] text-slate-500">{fmtD(p.invoiceDate)} · {p.sourceFileName}</div>
                  </td>
                  <td className="p-2.5">
                    <div className="font-medium">{p.partyName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{p.partyGstin || p.partyPan || 'Unregistered'}</div>
                  </td>
                  <td className="p-2.5">
                    <div>{p.assetOrExpenseNature}</div>
                    <div className="text-[11px] text-slate-500">{p.suggestedHeadLedgerName}</div>
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{money(p.taxableValue)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{money(p.cgstAmount + p.sgstAmount + p.igstAmount)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">
                    {p.tdsApplicable ? `${money(p.tdsAmount)} (${p.tdsSection})` : '—'}
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums font-bold">{money(p.totalAmount)}</td>
                  <td className="p-2.5 font-semibold">
                    <span className={p.approvalStatus === 'Approved & Posted' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {p.approvalStatus}
                    </span>
                  </td>
                  <td className="p-2.5 text-right whitespace-nowrap">
                    {p.approvalStatus === 'Pending Approval' && (
                      <button
                        type="button"
                        onClick={() => void handleApproveInvoiceProposal(p)}
                        className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Post
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {clientProposals.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-500">
                    Upload a Purchase Bill or Sales Invoice above to extract GST, TDS, and Party lines into a ready-for-approval voucher proposal.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
