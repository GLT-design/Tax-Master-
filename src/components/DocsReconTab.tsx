import React, { useState, useMemo } from 'react';
import {
  AppState,
  ComplianceDocument,
  TdsReconRecord,
  NoticeRecord,
  QuarterKey,
  DocCategory,
  DocStatus,
  ReconStatus,
  NoticeType,
  NoticeStatus,
} from '../types';
import {
  DOC_CATEGORIES,
  DOC_STATUSES,
  RECON_STATUSES,
  NOTICE_TYPES,
  NOTICE_STATUSES,
  FORMS,
  QK,
  MASTER_SECTION_DATABASE,
  fmtD,
  todayISO,
  uid,
  okPan,
  is2025Act,
  diff,
} from '../utils/tds';
import { uploadFileToServerVault } from '../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../utils/documentRepositoryEngine';
import { useUiFeedback } from './UiFeedback';
import {
  FileText,
  Scale,
  Gavel,
  History,
  Plus,
  Search,
  Printer,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Copy,
  Check,
  Upload,
  RefreshCw,
  X,
  Mail,
} from 'lucide-react';

interface DocsReconTabProps {
  state: AppState;
  onAddDocument: (doc: ComplianceDocument) => void;
  onUpdateDocument: (doc: ComplianceDocument) => void;
  onDeleteDocument: (id: string) => void;
  onBulkCreateDocsChecklist: (docs: ComplianceDocument[]) => void;
  onAddRecon: (item: TdsReconRecord) => void;
  onUpdateRecon: (item: TdsReconRecord) => void;
  onDeleteRecon: (id: string) => void;
  onBulkPullRecon: (items: TdsReconRecord[]) => void;
  onAddNotice: (notice: NoticeRecord) => void;
  onUpdateNotice: (notice: NoticeRecord) => void;
  onDeleteNotice: (id: string) => void;
  onAddAuditNote: (summary: string) => void;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  onPrintTab: () => void;
}

type SubTab = 'documents' | 'recon' | 'notices' | 'audit';

export const DocsReconTab: React.FC<DocsReconTabProps> = ({
  state,
  onAddDocument,
  onUpdateDocument,
  onDeleteDocument,
  onBulkCreateDocsChecklist,
  onAddRecon,
  onUpdateRecon,
  onDeleteRecon,
  onBulkPullRecon,
  onAddNotice,
  onUpdateNotice,
  onDeleteNotice,
  onAddAuditNote,
  onMutateState,
  onPrintTab,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const { ui, deductors, records } = state;
  const documents = state.documents || [];
  const reconItems = state.reconItems || [];
  const notices = state.notices || [];
  const auditLogs = state.auditLogs || [];

  const is2025 = is2025Act(
    ui.yearMode === 'ty' ? ui.ty : ui.fy,
    ui.yearMode || 'fy'
  );
  const today = todayISO();

  const [subTab, setSubTab] = useState<SubTab>('documents');
  const [searchText, setSearchText] = useState('');
  const [quarterFilter, setQuarterFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Document Modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<ComplianceDocument | null>(null);

  // Recon Modal & Discrepancy Drafter
  const [reconModalOpen, setReconModalOpen] = useState(false);
  const [editingRecon, setEditingRecon] = useState<TdsReconRecord | null>(null);
  const [nudgeRecon, setNudgeRecon] = useState<TdsReconRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string>('');

  // Notice Modal
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<NoticeRecord | null>(null);

  // Manual Audit Note
  const [auditNoteText, setAuditNoteText] = useState('');

  const defaultClientCode = ui.client || deductors[0]?.code || '';

  const getDeductorName = (code: string) => {
    const d = deductors.find((x) => x.code === code);
    return d ? `${d.code} · ${d.name || d.short || d.tan}` : code || '—';
  };

  // Context-filtered slices strictly isolated to TDS/TCS Suite
  const fyDocs = useMemo(
    () =>
      documents.filter(
        (doc) =>
          (!doc.suite || doc.suite === 'TDS/TCS') &&
          doc.fy === ui.fy &&
          (!ui.client || doc.code === ui.client)
      ),
    [documents, ui.fy, ui.client]
  );

  const fyRecon = useMemo(
    () =>
      reconItems.filter(
        (item) =>
          item.fy === ui.fy &&
          (!ui.client || item.code === ui.client) &&
          !(item.actionTaken || '').includes('Pre-filled ITR') &&
          !(item.actionTaken || '').includes('AIS') &&
          !(item.actionTaken || '').includes('TIS')
      ),
    [reconItems, ui.fy, ui.client]
  );

  const fyNotices = useMemo(
    () =>
      notices.filter(
        (n) => n.fy === ui.fy && (!ui.client || n.code === ui.client)
      ),
    [notices, ui.fy, ui.client]
  );

  // KPI Metrics
  const verifiedDocsCount = fyDocs.filter(
    (d) => d.status === 'Verified' || d.status === 'Issued / Filed'
  ).length;
  const requiredDocsCount = fyDocs.filter((d) => d.status === 'Required').length;

  const totalBooksTds = fyRecon.reduce((s, r) => s + (Number(r.booksTds) || 0), 0);
  const totalTracesTds = fyRecon.reduce((s, r) => s + (Number(r.tracesTds) || 0), 0);
  const netReconVariance = totalBooksTds - totalTracesTds;
  const mismatchCount = fyRecon.filter((r) => r.status !== 'Matched').length;

  const openNotices = fyNotices.filter((n) => n.status !== 'Resolved');
  const openDemandTotal = openNotices.reduce(
    (s, n) => s + Math.max(0, (Number(n.demandAmount) || 0) - (Number(n.paidAmount) || 0)),
    0
  );

  // Applicable section options from central database according to active FY/TY regime
  const sectionOptions = useMemo(
    () =>
      MASTER_SECTION_DATABASE.map((m) => ({
        code: is2025 ? m.newCode : m.oldCode,
        nature: m.paymentNature,
        formKey: m.formKey,
      })),
    [is2025]
  );

  // Filtered Sub-Tab Rows
  const visibleDocs = fyDocs.filter((doc) => {
    if (quarterFilter !== 'all' && doc.q !== quarterFilter) return false;
    if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
    if (!searchText.trim()) return true;
    const q = searchText.toLowerCase();
    return [doc.code, doc.category, doc.title, doc.refNo, doc.form, doc.fileName || '', doc.remarks]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const visibleRecon = fyRecon.filter((item) => {
    if (quarterFilter !== 'all' && item.q !== quarterFilter) return false;
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (!searchText.trim()) return true;
    const q = searchText.toLowerCase();
    return [item.code, item.partyName, item.pan, item.section, item.invoiceRef, item.remarks]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const visibleNotices = fyNotices.filter((n) => {
    if (quarterFilter !== 'all' && n.q !== quarterFilter) return false;
    if (statusFilter !== 'all' && n.status !== statusFilter) return false;
    if (!searchText.trim()) return true;
    const q = searchText.toLowerCase();
    return [n.code, n.noticeType, n.dinOrRef, n.form, n.remarks]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const visibleAuditLogs = auditLogs.filter((log) => {
    if (ui.client && log.code && log.code !== ui.client) return false;
    if (!searchText.trim()) return true;
    return [log.module, log.code || '', log.summary]
      .join(' ')
      .toLowerCase()
      .includes(searchText.toLowerCase());
  });

  // -----------------------------------------------------------------------
  // Action: Auto-generate Quarterly Working Paper Checklist
  // -----------------------------------------------------------------------
  const handleGenerateQuarterlyChecklist = () => {
    if (!defaultClientCode) {
      notify('Please add or select a Deductor first.', 'warning');
      return;
    }
    const targetQ: QuarterKey =
      quarterFilter !== 'all' && quarterFilter !== 'Annual'
        ? (quarterFilter as QuarterKey)
        : ui.qtab || 'Q1';

    const templateDocs: Array<{
      category: DocCategory;
      title: string;
      form: string;
    }> = [
      { category: 'Challan 281 Counterfoil', title: `${targetQ} Challan 281 Tax Deposit Counterfoils`, form: 'All Forms' },
      { category: 'FVU & Conso File', title: `${targetQ} RPU Validated .FVU & .CSI Package`, form: '140 (26Q)' },
      { category: 'Form 27A Signed Receipt', title: `${targetQ} Signed Form 27A & Ack Slip`, form: '140 (26Q)' },
      { category: 'Form 26AS / AIS Extract', title: `${targetQ} TRACES Conso / Form 26AS Verification`, form: 'All Forms' },
      { category: 'Form 16 / 16A Batch', title: `${targetQ} Form 16A Deductee Certificates Issued`, form: '140 (26Q)' },
    ];

    const newItems: ComplianceDocument[] = [];
    templateDocs.forEach((tpl) => {
      const exists = documents.some(
        (d) =>
          d.code === defaultClientCode &&
          d.fy === ui.fy &&
          d.q === targetQ &&
          d.category === tpl.category
      );
      if (!exists) {
        newItems.push({
          id: uid(),
          code: defaultClientCode,
          fy: ui.fy,
          q: targetQ,
          form: tpl.form,
          category: tpl.category,
          title: tpl.title,
          refNo: '',
          docDate: today,
          status: 'Required',
          remarks: 'Auto-generated quarterly compliance checklist item',
          updatedAt: new Date().toISOString(),
        });
      }
    });

    if (newItems.length === 0) {
      notify(`All standard ${targetQ} documents already exist for ${defaultClientCode} (FY ${ui.fy}).`, 'info');
      return;
    }
    onBulkCreateDocsChecklist(newItems);
    notify(`Created ${newItems.length} checklist document(s).`, 'success');
  };

  // -----------------------------------------------------------------------
  // Action: Auto-pull Deductee Records from Filing Workspace into 26AS Recon
  // -----------------------------------------------------------------------
  const handlePullFromFilings = () => {
    const targetRecords = records.filter(
      (r) =>
        r.fy === ui.fy &&
        (!ui.client || r.code === ui.client) &&
        (quarterFilter === 'all' || r.q === quarterFilter)
    );

    const pulled: TdsReconRecord[] = [];
    targetRecords.forEach((rec) => {
      (rec.deductees || []).forEach((ded) => {
        const gross = Number(String(ded.amountPaid || '0').replace(/,/g, '')) || 0;
        const tds = Number(String(ded.tdsDeducted || '0').replace(/,/g, '')) || 0;
        if (!ded.name && !ded.pan && tds === 0) return;

        const alreadyExists = reconItems.some(
          (x) =>
            x.code === rec.code &&
            x.fy === rec.fy &&
            x.q === rec.q &&
            x.pan === (ded.pan || '').toUpperCase() &&
            x.section === ded.section &&
            x.partyName === ded.name
        );

        if (!alreadyExists) {
          pulled.push({
            id: uid(),
            code: rec.code,
            fy: rec.fy,
            q: rec.q,
            partyName: ded.name || 'Unnamed Deductee',
            pan: (ded.pan || '').toUpperCase(),
            section: ded.section || (is2025 ? '394C' : '194C'),
            invoiceRef: ded.challanMapping || rec.form,
            booksGross: gross,
            tracesGross: 0,
            booksTds: tds,
            tracesTds: 0,
            status: 'Missing in 26AS',
            actionTaken: 'Pulled from Filing Deductees — verify against TRACES Form 26AS',
            remarks: ded.remarks || '',
            updatedAt: new Date().toISOString(),
          });
        }
      });
    });

    if (pulled.length === 0) {
      notify('No new deductee entries found in Filing Records for the selected FY/Deductor/Quarter.', 'info');
      return;
    }
    onBulkPullRecon(pulled);
    notify(`Pulled ${pulled.length} deductee entry(s) into 26AS Reconciliation.`, 'success');
  };

  // Open Modals Helpers
  const openNewDocModal = () => {
    setEditingDoc({
      id: uid(),
      code: defaultClientCode,
      fy: ui.fy,
      q: ui.qtab || 'Q1',
      form: '140 (26Q)',
      category: 'Challan 281 Counterfoil',
      title: '',
      refNo: '',
      docDate: today,
      fileName: '',
      fileSize: '',
      status: 'Verified',
      remarks: '',
      updatedAt: new Date().toISOString(),
    });
    setDocModalOpen(true);
  };

  const openNewReconModal = () => {
    setEditingRecon({
      id: uid(),
      code: defaultClientCode,
      fy: ui.fy,
      q: ui.qtab || 'Q1',
      partyName: '',
      pan: '',
      section: is2025 ? '394C' : '194C',
      invoiceRef: '',
      booksGross: 0,
      tracesGross: 0,
      booksTds: 0,
      tracesTds: 0,
      status: 'Amount Difference',
      actionTaken: '',
      remarks: '',
      updatedAt: new Date().toISOString(),
    });
    setReconModalOpen(true);
  };

  const openNewNoticeModal = () => {
    setEditingNotice({
      id: uid(),
      code: defaultClientCode,
      fy: ui.fy,
      q: ui.qtab || 'Q1',
      form: '140 (26Q)',
      noticeType: 'Sec 200A Intimation (CPC-TDS)',
      dinOrRef: '',
      issueDate: today,
      dueDate: '',
      demandAmount: 0,
      paidAmount: 0,
      status: 'Open',
      responseDraft: '',
      remarks: '',
      updatedAt: new Date().toISOString(),
    });
    setNoticeModalOpen(true);
  };

  const buildNudgeDraft = (item: TdsReconRecord) => {
    const ded = deductors.find((x) => x.code === item.code);
    const variance = item.booksTds - item.tracesTds;
    return `SUBJECT: TDS Reconciliation Discrepancy (${item.fy} · ${item.q}) – ${ded?.name || item.code} (TAN: ${ded?.tan || 'N/A'})

Dear Sir/Madam,

During our quarterly TDS reconciliation between Books of Accounts and TRACES / Form 26AS for FY ${item.fy} (${item.q}), we observed the following variance:

• Deductee / Party Name : ${item.partyName}
• PAN                   : ${item.pan || 'Not Available (Check Sec 206AA)'}
• Applicable Section    : Sec ${item.section} (${is2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961'})
• Voucher / Ref No.     : ${item.invoiceRef || '—'}
• TDS per Books         : ₹ ${item.booksTds.toLocaleString('en-IN')} (Gross: ₹ ${item.booksGross.toLocaleString('en-IN')})
• TDS per TRACES/26AS   : ₹ ${item.tracesTds.toLocaleString('en-IN')} (Gross: ₹ ${item.tracesGross.toLocaleString('en-IN')})
• Net Variance          : ₹ ${variance.toLocaleString('en-IN')}
• Discrepancy Category  : ${item.status}

Recommended Statutory Action:
1. Verify Challan 281 BSR Code, Date, and OLTAS tagging status on TRACES.
2. If unconsumed challan or PAN/Section correction is required, file Correction Statement (C3/C4/C5) or check Rule 37BA carry-forward mapping.
${item.actionTaken ? `3. Notes: ${item.actionTaken}` : ''}

Kindly confirm and share updated Form 16A / Challan counterfoil before statutory closure.

Regards,
${state.firm.name || 'Tax Compliance Team'}`;
  };

  const generateNoticeReplyTemplate = (n: NoticeRecord) => {
    const ded = deductors.find((x) => x.code === n.code);
    const bal = Math.max(0, (n.demandAmount || 0) - (n.paidAmount || 0));
    if (n.noticeType.includes('234E')) {
      return `To, The Assessing Officer / CPC-TDS (Ghaziabad)
Ref: ${n.noticeType} | DIN/Ref: ${n.dinOrRef || 'N/A'} | TAN: ${ded?.tan || 'N/A'} | FY ${n.fy} (${n.q})
Subject: Submission regarding Late Filing Fee u/s 234E (${n.form})

Respected Sir/Madam,
With reference to Intimation Ref ${n.dinOrRef || '—'} raising demand of ₹ ${n.demandAmount.toLocaleString('en-IN')} u/s 234E for ${n.form} (${n.q}, FY ${n.fy}):
1. The statement has now been verified/regularized. Challan details for fee remittance of ₹ ${n.paidAmount.toLocaleString('en-IN')} (Balance: ₹ ${bal.toLocaleString('en-IN')}) are attached.
2. We request CPC-TDS to reprocess the correction statement and close the outstanding demand.

Thanking you,
For ${ded?.name || n.code} (${ded?.rpName || 'Authorized Signatory'})`;
    }
    return `To, CPC-TDS / Jurisdictional TDS Officer
Ref: ${n.noticeType} | DIN/Ref: ${n.dinOrRef || 'N/A'} | TAN: ${ded?.tan || 'N/A'} | FY ${n.fy} (${n.q})
Subject: Reconciliation & Justification Reply for Demand of ₹ ${n.demandAmount.toLocaleString('en-IN')}

Respected Sir/Madam,
1. We have downloaded the Justification Report from TRACES for ${n.form} (${n.q}, FY ${n.fy}).
2. Short deduction / unmapped challan discrepancies have been reconciled; Correction Statement (C3/C5) is being filed / already submitted to tag valid Challan 281 counterfoils.
3. Kindly grant time / reprocess the return and reduce demand to NIL.

Thanking you,
For ${ded?.name || n.code}`;
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1800);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#0f2145] shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
            <span>Document Vault (FY {ui.fy})</span>
            <FileText className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#0f2145] dark:text-[#f5d061] tabular-nums">
              {fyDocs.length}
            </span>
            <span className="text-[11px] text-slate-600">
              {verifiedDocsCount} verified · {requiredDocsCount} pending
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#d4af37] shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
            <span>26AS TDS Variance</span>
            <Scale className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-black tabular-nums ${
                netReconVariance === 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              ₹ {Math.abs(netReconVariance).toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] text-slate-600">
              {mismatchCount} mismatch{mismatchCount === 1 ? '' : 'es'}
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-rose-600 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
            <span>Open Notices / Demand</span>
            <Gavel className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-rose-700 tabular-nums">
              ₹ {openDemandTotal.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] text-slate-600">
              {openNotices.length} active notice{openNotices.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
            <span>Audit Trail Logs</span>
            <History className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 tabular-nums">
              {auditLogs.length}
            </span>
            <span className="text-[11px] text-slate-600">
              Regime: {is2025 ? 'IT Act 2025' : 'IT Act 1961'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Container Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Sub-Tab Header Bar */}
        <div className="p-3 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
            {(
              [
                { id: 'documents', label: 'Document Vault & Papers', count: fyDocs.length, icon: <FileText className="w-3.5 h-3.5" /> },
                { id: 'recon', label: 'Books vs 26AS Recon', count: fyRecon.length, icon: <Scale className="w-3.5 h-3.5" /> },
                { id: 'notices', label: 'Notices & Demands', count: openNotices.length, icon: <Gavel className="w-3.5 h-3.5" /> },
                { id: 'audit', label: 'Office Audit Trail', count: visibleAuditLogs.length, icon: <History className="w-3.5 h-3.5" /> },
              ] as const
            ).map((t) => {
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSubTab(t.id);
                    setStatusFilter('all');
                  }}
                  className={`min-h-[36px] w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#0f2145] text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0">{t.icon}</span>
                    <span className="truncate">{t.label}</span>
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] shrink-0 ${
                      active ? 'text-[#f5d061]' : 'text-slate-500'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            onClick={onPrintTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF Register</span>
          </button>
        </div>

        {/* Filter & Action Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative inline-flex items-center">
              <Search className="w-3.5 h-3.5 absolute left-2.5 text-slate-400" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search party, PAN, DIN, challan, title…"
                className="bg-slate-50 border border-slate-300 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none w-56 sm:w-64"
              />
            </div>

            {subTab !== 'audit' && (
              <>
                <select
                  value={quarterFilter}
                  onChange={(e) => setQuarterFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-800 cursor-pointer"
                >
                  <option value="all">All Quarters</option>
                  {QK.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                  {subTab !== 'recon' && <option value="Annual">Annual</option>}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-800 cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  {subTab === 'documents' &&
                    DOC_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  {subTab === 'recon' &&
                    RECON_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  {subTab === 'notices' &&
                    NOTICE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                </select>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'documents' && (
              <>
                <button
                  onClick={handleGenerateQuarterlyChecklist}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 font-bold transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>Auto-Create Quarterly Checklist</span>
                </button>
                <button
                  onClick={openNewDocModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Document</span>
                </button>
              </>
            )}

            {subTab === 'recon' && (
              <>
                <button
                  onClick={handlePullFromFilings}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 font-bold transition cursor-pointer"
                  title="Import deductee entries from Filing Workspace into 26AS Reconciliation"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-amber-700" />
                  <span>Pull from Filing Deductees</span>
                </button>
                <button
                  onClick={openNewReconModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Recon Entry</span>
                </button>
              </>
            )}

            {subTab === 'notices' && (
              <button
                onClick={openNewNoticeModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Notice / Demand</span>
              </button>
            )}
          </div>
        </div>

        {/* ================================================================
            SUB-TAB 1: DOCUMENT VAULT & WORKING PAPERS
            ================================================================ */}
        {subTab === 'documents' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Deductor</th>
                  <th className="py-2.5 px-3">Period &amp; Form</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Document Title &amp; File</th>
                  <th className="py-2.5 px-3">Ref / BSR / UDIN</th>
                  <th className="py-2.5 px-3 text-center">Date</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleDocs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      {getDeductorName(doc.code)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-bold text-slate-800">{doc.q}</span> ·{' '}
                      <span className="text-slate-600">{doc.form}</span>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[#0f2145] dark:text-[#f5d061]">
                      {doc.category}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">
                        {doc.title || doc.category}
                      </div>
                      {doc.fileName && (
                        <div className="text-[11px] text-slate-500 font-mono">
                          File: {doc.fileName} {doc.fileSize ? `(${doc.fileSize})` : ''}
                        </div>
                      )}
                      {doc.remarks && (
                        <div className="text-[11px] text-slate-500">{doc.remarks}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-800">
                      {doc.refNo || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                      {fmtD(doc.docDate) || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <select
                        value={doc.status}
                        onChange={(e) =>
                          onUpdateDocument({
                            ...doc,
                            status: e.target.value as DocStatus,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className={`text-[11px] font-bold rounded px-2 py-1 border cursor-pointer ${
                          doc.status === 'Verified' || doc.status === 'Issued / Filed'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : doc.status === 'Pending Review'
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-rose-50 text-rose-800 border-rose-300'
                        }`}
                      >
                        {DOC_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingDoc(doc);
                            setDocModalOpen(true);
                          }}
                          className="p-1 text-slate-600 hover:text-[#0f2145] hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                          title="Edit document record"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            void confirmAction({
                              title: 'Delete Document Entry?',
                              message: `Remove "${doc.title}" from Documents?`,
                              confirmLabel: 'Delete',
                              danger: true,
                            }).then((ok) => ok && onDeleteDocument(doc.id));
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                          title="Delete document"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {visibleDocs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      <p className="font-semibold text-slate-700">
                        No compliance documents recorded for FY {ui.fy}
                        {ui.client ? ` (${ui.client})` : ''}.
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Click "Auto-Create Quarterly Checklist" or "Add Document" to maintain Challan 281 counterfoils, Form 27A, FVU packages, Form 16/16A batches, and Form 3CD working papers.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ================================================================
            SUB-TAB 2: TDS BOOKS VS 26AS RECONCILIATION
            ================================================================ */}
        {subTab === 'recon' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Deductor &amp; Qtr</th>
                  <th className="py-2.5 px-3">Party / Deductee &amp; PAN</th>
                  <th className="py-2.5 px-3 text-center">Section</th>
                  <th className="py-2.5 px-3 text-right">Books Gross</th>
                  <th className="py-2.5 px-3 text-right">Books TDS</th>
                  <th className="py-2.5 px-3 text-right">26AS TDS</th>
                  <th className="py-2.5 px-3 text-right">Variance</th>
                  <th className="py-2.5 px-3 text-center">Recon Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleRecon.map((item) => {
                  const variance = item.booksTds - item.tracesTds;
                  const panOk = okPan(item.pan);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {getDeductorName(item.code)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.q} {item.invoiceRef ? `· ${item.invoiceRef}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {item.partyName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-600 flex items-center gap-1">
                          <span>{item.pan || 'PAN MISSING'}</span>
                          {item.pan && !panOk && (
                            <AlertTriangle className="w-3 h-3 text-rose-500" />
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">
                        Sec {item.section}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        ₹ {item.booksGross.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ₹ {item.booksTds.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                        ₹ {item.tracesTds.toLocaleString('en-IN')}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                          variance === 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        ₹ {variance.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            item.status === 'Matched'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'Timing Diff (Rule 37BA)'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setNudgeRecon(item)}
                            className="p-1 text-amber-700 hover:bg-amber-100 rounded cursor-pointer"
                            title="Draft formal TRACES / client discrepancy nudge"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingRecon(item);
                              setReconModalOpen(true);
                            }}
                            className="p-1 text-slate-600 hover:text-[#0f2145] hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                            title="Edit reconciliation item"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              void confirmAction({
                                title: 'Delete Reconciliation Entry?',
                                message: `Remove reconciliation item for ${item.partyName}?`,
                                confirmLabel: 'Delete',
                                danger: true,
                              }).then((ok) => ok && onDeleteRecon(item.id));
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {visibleRecon.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-500">
                      <p className="font-semibold text-slate-700">
                        No TDS Books vs 26AS reconciliation records for FY {ui.fy}.
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Use "Pull from Filing Deductees" to import entries already typed in your quarterly return workspace, or add entries manually.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ================================================================
            SUB-TAB 3: NOTICES, DEFAULTS & DEMAND REGISTER
            ================================================================ */}
        {subTab === 'notices' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Deductor &amp; Period</th>
                  <th className="py-2.5 px-3">Notice / Default Type</th>
                  <th className="py-2.5 px-3">DIN / Reference</th>
                  <th className="py-2.5 px-3 text-center">Reply Due</th>
                  <th className="py-2.5 px-3 text-right">Demand (₹)</th>
                  <th className="py-2.5 px-3 text-right">Balance Due (₹)</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleNotices.map((n) => {
                  const balance = Math.max(0, (n.demandAmount || 0) - (n.paidAmount || 0));
                  const daysLeft = n.dueDate ? diff(n.dueDate, today) : null;
                  const urgent = n.status !== 'Resolved' && daysLeft !== null && daysLeft <= 7;
                  return (
                    <tr key={n.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {getDeductorName(n.code)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {n.q} · {n.form}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#0f2145] dark:text-[#f5d061]">
                        {n.noticeType}
                        {n.remarks && (
                          <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                            {n.remarks}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-800">
                        <div>{n.dinOrRef || '—'}</div>
                        {n.issueDate && (
                          <div className="text-[10.5px] text-slate-500">
                            Issued: {fmtD(n.issueDate)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono">
                        <div className={urgent ? 'text-rose-700 font-bold' : 'text-slate-700'}>
                          {fmtD(n.dueDate) || '—'}
                        </div>
                        {urgent && daysLeft !== null && (
                          <div className="text-[10px] font-sans font-bold text-rose-600">
                            {daysLeft < 0 ? `${-daysLeft}d overdue` : `Due in ${daysLeft}d`}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ₹ {(n.demandAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                          balance > 0 && n.status !== 'Resolved'
                            ? 'text-rose-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        ₹ {balance.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            n.status === 'Resolved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : n.status === 'Open'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {n.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => {
                              setEditingNotice(n);
                              setNoticeModalOpen(true);
                            }}
                            className="p-1 text-slate-600 hover:text-[#0f2145] hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                            title="Edit notice / reply draft"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              void confirmAction({
                                title: 'Delete Notice Entry?',
                                message: `Remove notice "${n.noticeType}" (${n.dinOrRef || 'No Ref'})?`,
                                confirmLabel: 'Delete',
                                danger: true,
                              }).then((ok) => ok && onDeleteNotice(n.id));
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                            title="Delete notice"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {visibleNotices.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      <p className="font-semibold text-slate-700">
                        No open TRACES / Income Tax notices logged for FY {ui.fy}.
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Click "Log Notice / Demand" to track u/s 200A intimations, 234E demands, or 201(1)/(1A) defaults with built-in legal reply drafts.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ================================================================
            SUB-TAB 4: DAILY PRACTICE AUDIT TRAIL
            ================================================================ */}
        {subTab === 'audit' && (
          <div className="p-4 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!auditNoteText.trim()) return;
                onAddAuditNote(auditNoteText.trim());
                setAuditNoteText('');
              }}
              className="flex flex-wrap gap-2 items-center bg-slate-50 p-3 rounded-lg border border-slate-200"
            >
              <input
                type="text"
                value={auditNoteText}
                onChange={(e) => setAuditNoteText(e.target.value)}
                placeholder="Log daily handover note, partner sign-off, or client call update…"
                className="flex-1 min-w-[220px] bg-white border border-slate-300 rounded-md px-3 py-1.5 text-xs text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs cursor-pointer"
              >
                Add Work Log
              </button>
            </form>

            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">Date &amp; Time</th>
                    <th className="py-2 px-3">Module</th>
                    <th className="py-2 px-3">Deductor</th>
                    <th className="py-2 px-3">Activity Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visibleAuditLogs.slice(0, 100).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-semibold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">
                        {log.module}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {log.code || 'All'}
                      </td>
                      <td className="py-2 px-3 text-slate-900">{log.summary}</td>
                    </tr>
                  ))}
                  {visibleAuditLogs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        No activity logged yet. Saves across Filing, Documents, Reconciliation, and Notices appear here automatically.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================
          MODAL: ADD / EDIT DOCUMENT
          ================================================================ */}
      {docModalOpen && editingDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                Compliance Document Entry (FY {editingDoc.fy})
              </h3>
              <button
                onClick={() => setDocModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const exists = documents.some((d) => d.id === editingDoc.id);
                const payload = { ...editingDoc, updatedAt: new Date().toISOString() };
                if (exists) onUpdateDocument(payload);
                else onAddDocument(payload);
                setDocModalOpen(false);
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Deductor *</span>
                  <select
                    required
                    value={editingDoc.code}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, code: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-medium"
                  >
                    <option value="">Select Deductor</option>
                    {deductors.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} - {d.name || d.tan}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Quarter</span>
                  <select
                    value={editingDoc.q}
                    onChange={(e) =>
                      setEditingDoc({
                        ...editingDoc,
                        q: e.target.value as QuarterKey | 'Annual',
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  >
                    {QK.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                    <option value="Annual">Annual</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Form</span>
                  <select
                    value={editingDoc.form}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, form: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  >
                    <option value="All Forms">All Forms</option>
                    {FORMS.map((fm) => (
                      <option key={fm.f} value={fm.f}>
                        {fm.f}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Document Category *</span>
                  <select
                    value={editingDoc.category}
                    onChange={(e) =>
                      setEditingDoc({
                        ...editingDoc,
                        category: e.target.value as DocCategory,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-medium"
                  >
                    {DOC_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Status</span>
                  <select
                    value={editingDoc.status}
                    onChange={(e) =>
                      setEditingDoc({
                        ...editingDoc,
                        status: e.target.value as DocStatus,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold"
                  >
                    {DOC_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Document Title / Description *</span>
                  <input
                    type="text"
                    required
                    value={editingDoc.title}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, title: e.target.value })
                    }
                    placeholder="e.g. Q1 26Q Challan 281 Counterfoil & Form 27A"
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Document Date</span>
                  <input
                    type="date"
                    value={editingDoc.docDate}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, docDate: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>

                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Ref No / BSR / UDIN / Token No.</span>
                  <input
                    type="text"
                    value={editingDoc.refNo}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, refNo: e.target.value })
                    }
                    placeholder="e.g. BSR 0221456 / Token 8845120 / UDIN..."
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Attach File Reference</span>
                  <label className="flex items-center justify-center gap-1.5 border border-dashed border-slate-300 rounded p-2 bg-slate-50 hover:bg-slate-100 cursor-pointer text-[11px] font-semibold text-slate-700">
                    <Upload className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                    <span className="truncate">
                      {editingDoc.fileName || 'Select PDF / CSV / FVU'}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const kb = Math.max(1, Math.round(f.size / 1024));
                        let serverFileId: string | undefined;
                        let fileBytes: Uint8Array | undefined;
                        try {
                          fileBytes = new Uint8Array(await f.arrayBuffer());
                          const uploaded = await uploadFileToServerVault({
                            fileName: f.name,
                            mimeType: f.type || 'application/octet-stream',
                            bytes: fileBytes,
                            suite: editingDoc.suite || 'TDS/TCS',
                            clientCode: editingDoc.code || 'GENERAL',
                            fy: editingDoc.fy || ui.fy,
                            replaceFileId: editingDoc.serverFileId,
                          });
                          if (uploaded.ok) serverFileId = uploaded.meta?.fileId;
                        } catch {
                          // fallback cleanly if offline
                        }
                        onMutateState?.((prev) =>
                          registerRecognizedUploadIntoState(prev, {
                            fileName: f.name,
                            mimeType: f.type || 'application/octet-stream',
                            bytes: fileBytes,
                            fileSizeBytes: f.size,
                            serverFileId,
                            originSuiteId: 'tds',
                            sourceUploader: 'TDS Compliance Document Register',
                            clientCodeHint: editingDoc.code && editingDoc.code !== 'GENERAL' ? editingDoc.code : undefined,
                            fyHint: editingDoc.fy || ui.fy,
                            title: editingDoc.title || f.name,
                            remarks: editingDoc.remarks,
                          }).nextState
                        );
                        setEditingDoc((prevDoc) =>
                          prevDoc
                            ? {
                                ...prevDoc,
                                fileName: f.name,
                                fileSize: kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`,
                                title: prevDoc.title || f.name,
                                serverFileId: serverFileId ?? prevDoc.serverFileId,
                              }
                            : prevDoc
                        );
                      }}
                    />
                  </label>
                </label>

                <label className="sm:col-span-3 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Working Notes / Remarks</span>
                  <textarea
                    rows={2}
                    value={editingDoc.remarks}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, remarks: e.target.value })
                    }
                    placeholder="Storage folder path, verification notes, or client sign-off details"
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setDocModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                >
                  Save Document
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: ADD / EDIT 26AS RECONCILIATION
          ================================================================ */}
      {reconModalOpen && editingRecon && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                TDS Books vs 26AS Reconciliation ({is2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961'})
              </h3>
              <button
                onClick={() => setReconModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const exists = reconItems.some((x) => x.id === editingRecon.id);
                const payload = { ...editingRecon, updatedAt: new Date().toISOString() };
                if (exists) onUpdateRecon(payload);
                else onAddRecon(payload);
                setReconModalOpen(false);
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Deductor *</span>
                  <select
                    required
                    value={editingRecon.code}
                    onChange={(e) =>
                      setEditingRecon({ ...editingRecon, code: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  >
                    <option value="">Select Deductor</option>
                    {deductors.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} - {d.name || d.tan}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Quarter</span>
                  <select
                    value={editingRecon.q}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        q: e.target.value as QuarterKey,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  >
                    {QK.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Section ({is2025 ? '2025 Act' : '1961 Act'})</span>
                  <select
                    value={editingRecon.section}
                    onChange={(e) =>
                      setEditingRecon({ ...editingRecon, section: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono font-bold"
                  >
                    {sectionOptions.map((sec) => (
                      <option key={sec.code} value={sec.code}>
                        Sec {sec.code} – {sec.nature}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Party / Vendor / Deductee Name *</span>
                  <input
                    type="text"
                    required
                    value={editingRecon.partyName}
                    onChange={(e) =>
                      setEditingRecon({ ...editingRecon, partyName: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">PAN</span>
                  <input
                    type="text"
                    maxLength={10}
                    value={editingRecon.pan}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        pan: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="AAACB1234F"
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Books Gross (₹)</span>
                  <input
                    type="number"
                    value={editingRecon.booksGross}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        booksGross: Number(e.target.value) || 0,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Books TDS (₹)</span>
                  <input
                    type="number"
                    value={editingRecon.booksTds}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        booksTds: Number(e.target.value) || 0,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono font-bold"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">26AS / TRACES TDS (₹)</span>
                  <input
                    type="number"
                    value={editingRecon.tracesTds}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        tracesTds: Number(e.target.value) || 0,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono font-bold"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">26AS Gross (₹)</span>
                  <input
                    type="number"
                    value={editingRecon.tracesGross}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        tracesGross: Number(e.target.value) || 0,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Reconciliation Status</span>
                  <select
                    value={editingRecon.status}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        status: e.target.value as ReconStatus,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold"
                  >
                    {RECON_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Voucher / Challan Ref</span>
                  <input
                    type="text"
                    value={editingRecon.invoiceRef}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        invoiceRef: e.target.value,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="sm:col-span-3 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Action Taken / Follow-up Notes</span>
                  <input
                    type="text"
                    value={editingRecon.actionTaken}
                    onChange={(e) =>
                      setEditingRecon({
                        ...editingRecon,
                        actionTaken: e.target.value,
                      })
                    }
                    placeholder="e.g. File C3 correction statement / Follow up for Form 16A"
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setReconModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                >
                  Save Reconciliation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: DISCREPANCY NUDGE DRAFTER
          ================================================================ */}
      {nudgeRecon && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-t-4 border-t-[#d4af37] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                Formal Discrepancy &amp; Correction Nudge Draft
              </h3>
              <button
                onClick={() => setNudgeRecon(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <textarea
                readOnly
                rows={14}
                value={buildNudgeDraft(nudgeRecon)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-3 font-mono text-[11px] text-slate-900 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setNudgeRecon(null)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 font-medium cursor-pointer"
                >
                  Close
                </button>
                <button
                  onClick={() =>
                    handleCopyText(nudgeRecon.id, buildNudgeDraft(nudgeRecon))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                >
                  {copiedId === nudgeRecon.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#d4af37]" />
                      <span>Copy Email / Letter Text</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: ADD / EDIT NOTICE & REPLY DRAFT
          ================================================================ */}
      {noticeModalOpen && editingNotice && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                TRACES / Income Tax Notice &amp; Reply Register
              </h3>
              <button
                onClick={() => setNoticeModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const exists = notices.some((x) => x.id === editingNotice.id);
                const payload = { ...editingNotice, updatedAt: new Date().toISOString() };
                if (exists) onUpdateNotice(payload);
                else onAddNotice(payload);
                setNoticeModalOpen(false);
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Deductor *</span>
                  <select
                    required
                    value={editingNotice.code}
                    onChange={(e) =>
                      setEditingNotice({ ...editingNotice, code: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  >
                    <option value="">Select Deductor</option>
                    {deductors.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} - {d.name || d.tan}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Quarter</span>
                  <select
                    value={editingNotice.q}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        q: e.target.value as QuarterKey | 'Annual',
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  >
                    {QK.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                    <option value="Annual">Annual</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Form</span>
                  <select
                    value={editingNotice.form}
                    onChange={(e) =>
                      setEditingNotice({ ...editingNotice, form: e.target.value })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  >
                    {FORMS.map((fm) => (
                      <option key={fm.f} value={fm.f}>
                        {fm.f}
                      </option>
                    ))}
                    <option value="ITR / 3CD">ITR / 3CD</option>
                  </select>
                </label>

                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Notice / Default Category</span>
                  <select
                    value={editingNotice.noticeType}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        noticeType: e.target.value as NoticeType,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold"
                  >
                    {NOTICE_TYPES.map((nt) => (
                      <option key={nt} value={nt}>
                        {nt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Status</span>
                  <select
                    value={editingNotice.status}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        status: e.target.value as NoticeStatus,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold"
                  >
                    {NOTICE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">DIN / Communication Ref *</span>
                  <input
                    type="text"
                    required
                    value={editingNotice.dinOrRef}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        dinOrRef: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="e.g. CPC/200A/2026/1145"
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Issue Date</span>
                  <input
                    type="date"
                    value={editingNotice.issueDate}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        issueDate: e.target.value,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Reply Due Date</span>
                  <input
                    type="date"
                    value={editingNotice.dueDate}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        dueDate: e.target.value,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Demand Amount (₹)</span>
                  <input
                    type="number"
                    value={editingNotice.demandAmount}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        demandAmount: Number(e.target.value) || 0,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono font-bold"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Paid / Corrected (₹)</span>
                  <input
                    type="number"
                    value={editingNotice.paidAmount}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        paidAmount: Number(e.target.value) || 0,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Short Summary / Notes</span>
                  <input
                    type="text"
                    value={editingNotice.remarks}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        remarks: e.target.value,
                      })
                    }
                    className="bg-amber-50/50 border border-slate-300 rounded p-2"
                  />
                </label>

                <div className="sm:col-span-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">
                      Formal Reply / Justification Response Draft
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingNotice({
                            ...editingNotice,
                            responseDraft: generateNoticeReplyTemplate(editingNotice),
                          })
                        }
                        className="text-[11px] font-bold text-[#0f2145] hover:underline cursor-pointer"
                      >
                        Insert Legal Template
                      </button>
                      {editingNotice.responseDraft && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText('notice-draft', editingNotice.responseDraft)
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-950 cursor-pointer"
                        >
                          {copiedId === 'notice-draft' ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>Copy</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={6}
                    value={editingNotice.responseDraft}
                    onChange={(e) =>
                      setEditingNotice({
                        ...editingNotice,
                        responseDraft: e.target.value,
                      })
                    }
                    placeholder="Draft formal reply or click 'Insert Legal Template'..."
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2.5 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setNoticeModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                >
                  Save Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
