import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  History,
  Landmark,
  Lock,
  Plus,
  Printer,
  Settings,
  ShieldCheck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  ChallanPaymentStatus,
  OfficialPortalUrlConfig,
  QuarterKey,
  UnifiedChallanModule,
  UnifiedChallanRecord,
} from '../../types';
import {
  QK,
  ayOf,
  fmtD,
  getAllSectionsForRegime,
  getDualActSectionCodes,
  money,
  todayISO,
} from '../../utils/tds';
import {
  hasSuiteFeaturePermission,
  isAdminUser,
  isSuperAdminUser,
} from '../../utils/accessGovernanceEngine';
import { getServerVaultDownloadUrl, uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import {
  GST_PMT06_RETURN_TYPES,
  IT_280_MAJOR_HEADS,
  IT_280_MINOR_HEADS,
  TDS_281_MAJOR_HEADS,
  TDS_281_MINOR_HEADS,
  computeUnifiedChallanTotal,
  exportChallanRegisterExcel,
  exportChallanRegisterPdf,
  getDefaultPortalKeyForModule,
  getEffectivePortalConfigs,
  initiateOfficialPortalPayment,
  moduleToSuiteId,
  prepareOrUpdateUnifiedChallan,
  recordOfficialPaymentOutcome,
  reviewUnifiedChallan,
  updateOfficialPortalConfigs,
} from '../../utils/challanPaymentEngine';
import { useUiFeedback } from '../UiFeedback';

export interface IntegratedChallanPrefill {
  code?: string;
  clientName?: string;
  fy?: string;
  quarter?: QuarterKey;
  taxPeriod?: string;
  pan?: string;
  tan?: string;
  gstin?: string;
  section?: string;
  minorHead?: string;
  majorHead?: string;
  taxAmount?: number;
  surcharge?: number;
  cess?: number;
  interest?: number;
  fee234eOrLateFee?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  remarks?: string;
}

interface Props {
  state: AppState;
  currentUser?: AppUser | null;
  suiteContext: 'incometax' | 'tds' | 'gst' | 'all';
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  prefill?: IntegratedChallanPrefill | null;
  activeClientCode?: string;
  activeFy?: string;
}

const CONTEXT_TO_MODULE: Record<'incometax' | 'tds' | 'gst', UnifiedChallanModule> = {
  incometax: 'Income Tax (Challan 280)',
  tds: 'TDS / TCS (Challan 281)',
  gst: 'GST (PMT-06)',
};

const STATUS_BADGE: Record<ChallanPaymentStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-300',
  Prepared: 'bg-blue-50 text-blue-800 border-blue-200',
  'Awaiting Payment': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'Payment Initiated': 'bg-amber-50 text-amber-800 border-amber-300',
  'Paid – Verified': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Payment Pending Confirmation': 'bg-orange-50 text-orange-800 border-orange-200',
  Failed: 'bg-rose-50 text-rose-800 border-rose-200',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
  'Requires Manual Verification': 'bg-purple-50 text-purple-800 border-purple-200',
};

export const IntegratedChallanPaymentCenter: React.FC<Props> = ({
  state,
  currentUser,
  suiteContext,
  onMutateState,
  prefill,
  activeClientCode,
  activeFy,
}) => {
  const feedback = useUiFeedback();
  const isAdmin = isAdminUser(currentUser) || isSuperAdminUser(currentUser);
  const defaultModule: UnifiedChallanModule =
    suiteContext === 'all' ? 'TDS / TCS (Challan 281)' : CONTEXT_TO_MODULE[suiteContext];

  const [selectedModule, setSelectedModule] = useState<UnifiedChallanModule>(defaultModule);
  const effectiveModule = suiteContext === 'all' ? selectedModule : CONTEXT_TO_MODULE[suiteContext];
  const suiteId = moduleToSuiteId(effectiveModule);

  const canPrepare = hasSuiteFeaturePermission(currentUser, suiteId, 'prepareChallan') || isAdmin;
  const canReview = hasSuiteFeaturePermission(currentUser, suiteId, 'reviewChallan') || isAdmin;
  const canAuthorize = hasSuiteFeaturePermission(currentUser, suiteId, 'authorizePayment');
  const canViewReceipts = hasSuiteFeaturePermission(currentUser, suiteId, 'viewPaymentReceipts') || isAdmin;
  const canExport = hasSuiteFeaturePermission(currentUser, suiteId, 'exportPaymentReports') || isAdmin;

  const [viewTab, setViewTab] = useState<'register' | 'audit'>('register');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ChallanPaymentStatus>('ALL');
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [handoffChallan, setHandoffChallan] = useState<{ challan: UnifiedChallanRecord; url: string } | null>(null);
  const [outcomeTarget, setOutcomeTarget] = useState<UnifiedChallanRecord | null>(null);
  const [showPortalAdmin, setShowPortalAdmin] = useState(false);

  // Builder fields
  const resolvedDefaultCode =
    prefill?.code || activeClientCode || state.ui.client || (state.clients || [])[0]?.code || state.deductors[0]?.code || 'GENERAL';
  const [bCode, setBCode] = useState(resolvedDefaultCode);
  const [bFy, setBFy] = useState(prefill?.fy || activeFy || state.ui.fy || '2026-27');
  const [bQuarter, setBQuarter] = useState<QuarterKey>(prefill?.quarter || state.ui.qtab || 'Q1');
  const [bTaxPeriod, setBTaxPeriod] = useState(prefill?.taxPeriod || 'Monthly');
  const [bPan, setBPan] = useState(prefill?.pan || '');
  const [bTan, setBTan] = useState(prefill?.tan || '');
  const [bGstin, setBGstin] = useState(prefill?.gstin || '');
  const [bMajorHead, setBMajorHead] = useState(prefill?.majorHead || '0021');
  const [bMinorHead, setBMinorHead] = useState(
    prefill?.minorHead || (effectiveModule === 'Income Tax (Challan 280)' ? '300' : '200')
  );
  const [bSection, setBSection] = useState(prefill?.section || '194C');
  const [bGstReturnType, setBGstReturnType] = useState<string>(GST_PMT06_RETURN_TYPES[0]);
  const [bPaymentMode, setBPaymentMode] = useState<UnifiedChallanRecord['paymentMode']>('e-Pay Tax Portal');
  const [bTaxAmt, setBTaxAmt] = useState(String(prefill?.taxAmount || 0));
  const [bSurcharge, setBSurcharge] = useState(String(prefill?.surcharge || 0));
  const [bCess, setBCess] = useState(String(prefill?.cess || 0));
  const [bInterest, setBInterest] = useState(String(prefill?.interest || 0));
  const [bFee234e, setBFee234e] = useState(String(prefill?.fee234eOrLateFee || 0));
  const [bPenalty, setBPenalty] = useState('0');
  const [bOther, setBOther] = useState('0');
  const [bIgst, setBIgst] = useState(String(prefill?.igst || 0));
  const [bCgst, setBCgst] = useState(String(prefill?.cgst || 0));
  const [bSgst, setBSgst] = useState(String(prefill?.sgst || 0));
  const [bRemarks, setBRemarks] = useState(prefill?.remarks || '');

  // Outcome modal fields
  const [oStatus, setOStatus] = useState<
    'Paid – Verified' | 'Payment Pending Confirmation' | 'Failed' | 'Cancelled' | 'Requires Manual Verification'
  >('Paid – Verified');
  const [oCin, setOCin] = useState('');
  const [oCrn, setOCrn] = useState('');
  const [oCpin, setOCpin] = useState('');
  const [oBsr, setOBsr] = useState('');
  const [oSerial, setOSerial] = useState('');
  const [oBankRef, setOBankRef] = useState('');
  const [oBankName, setOBankName] = useState('');
  const [oPayDate, setOPayDate] = useState(todayISO());
  const [oPortal, setOPortal] = useState('');
  const [oReceiptName, setOReceiptName] = useState('');
  const [oReceiptVaultId, setOReceiptVaultId] = useState('');
  const [oRemarks, setORemarks] = useState('');
  const [oAckDup, setOAckDup] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // Admin portal config drafts
  const portals = useMemo(() => getEffectivePortalConfigs(state), [state]);
  const [portalDrafts, setPortalDrafts] = useState<Record<string, string>>({});

  const sectionOptions = useMemo(() => getAllSectionsForRegime(false), []);

  const clientOptions = useMemo(() => {
    const map = new Map<string, { code: string; name: string; pan?: string; tan?: string; gstin?: string }>();
    for (const c of state.clients || []) {
      map.set(c.code, { code: c.code, name: c.name, pan: c.pan, tan: c.tan, gstin: c.gstin });
    }
    for (const d of state.deductors || []) {
      const prev = map.get(d.code);
      map.set(d.code, {
        code: d.code,
        name: prev?.name || d.name,
        pan: prev?.pan || d.pan,
        tan: prev?.tan || d.tan,
        gstin: prev?.gstin,
      });
    }
    return Array.from(map.values());
  }, [state.clients, state.deductors]);

  const moduleChallans = useMemo(() => {
    return (state.unifiedChallans || []).filter((c) => {
      if (suiteContext !== 'all' && c.module !== effectiveModule) return false;
      if (activeClientCode && c.code !== activeClientCode) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      return true;
    });
  }, [state.unifiedChallans, suiteContext, effectiveModule, activeClientCode, statusFilter]);

  const moduleAuditLogs = useMemo(() => {
    return (state.challanAuditLogs || []).filter((a) => {
      if (suiteContext !== 'all' && a.module !== effectiveModule && a.challanId !== 'PORTAL_CONFIG') return false;
      if (activeClientCode && a.code !== activeClientCode && a.code !== 'SYSTEM') return false;
      return true;
    });
  }, [state.challanAuditLogs, suiteContext, effectiveModule, activeClientCode]);

  const kpis = useMemo(() => {
    let verifiedTotal = 0;
    let verifiedCount = 0;
    let initiatedCount = 0;
    let pendingCount = 0;
    for (const c of moduleChallans) {
      if (c.status === 'Paid – Verified') {
        verifiedTotal += c.totalAmount;
        verifiedCount += 1;
      } else if (c.status === 'Payment Initiated') {
        initiatedCount += 1;
      } else if (c.status === 'Draft' || c.status === 'Prepared' || c.status === 'Awaiting Payment' || c.status === 'Payment Pending Confirmation') {
        pendingCount += 1;
      }
    }
    return { total: moduleChallans.length, verifiedTotal, verifiedCount, initiatedCount, pendingCount };
  }, [moduleChallans]);

  const applyClientAutoFill = (code: string) => {
    setBCode(code);
    const cl = clientOptions.find((x) => x.code === code);
    if (cl) {
      if (cl.pan) setBPan(cl.pan);
      if (cl.tan) setBTan(cl.tan);
      if (cl.gstin) setBGstin(cl.gstin);
    }
  };

  const openNewBuilder = (useContextPrefill = false) => {
    if (!canPrepare) {
      feedback.notify('Permission Denied', 'error', 'Your role does not allow preparing tax challans.');
      return;
    }
    setEditingId(undefined);
    const targetCode = (useContextPrefill && prefill?.code) || activeClientCode || state.ui.client || clientOptions[0]?.code || 'GENERAL';
    const cl = clientOptions.find((x) => x.code === targetCode);
    setBCode(targetCode);
    setBFy((useContextPrefill && prefill?.fy) || activeFy || state.ui.fy || '2026-27');
    setBQuarter((useContextPrefill && prefill?.quarter) || state.ui.qtab || 'Q1');
    setBTaxPeriod((useContextPrefill && prefill?.taxPeriod) || 'Monthly');
    setBPan((useContextPrefill && prefill?.pan) || cl?.pan || '');
    setBTan((useContextPrefill && prefill?.tan) || cl?.tan || '');
    setBGstin((useContextPrefill && prefill?.gstin) || cl?.gstin || '');
    setBMajorHead((useContextPrefill && prefill?.majorHead) || '0021');
    setBMinorHead(
      (useContextPrefill && prefill?.minorHead) ||
        (effectiveModule === 'Income Tax (Challan 280)' ? '300' : '200')
    );
    setBSection((useContextPrefill && prefill?.section) || '194C');
    setBTaxAmt(String((useContextPrefill && prefill?.taxAmount) || 0));
    setBSurcharge(String((useContextPrefill && prefill?.surcharge) || 0));
    setBCess(String((useContextPrefill && prefill?.cess) || 0));
    setBInterest(String((useContextPrefill && prefill?.interest) || 0));
    setBFee234e(String((useContextPrefill && prefill?.fee234eOrLateFee) || 0));
    setBPenalty('0');
    setBOther('0');
    setBIgst(String((useContextPrefill && prefill?.igst) || 0));
    setBCgst(String((useContextPrefill && prefill?.cgst) || 0));
    setBSgst(String((useContextPrefill && prefill?.sgst) || 0));
    setBRemarks((useContextPrefill && prefill?.remarks) || '');
    setShowBuilder(true);
  };

  const liveBuilderTotal = useMemo(() => {
    return computeUnifiedChallanTotal({
      module: effectiveModule,
      taxAmount: Number(bTaxAmt) || 0,
      surcharge: Number(bSurcharge) || 0,
      cess: Number(bCess) || 0,
      interest: Number(bInterest) || 0,
      fee234eOrLateFee: Number(bFee234e) || 0,
      penalty: Number(bPenalty) || 0,
      otherAmount: Number(bOther) || 0,
      igst: Number(bIgst) || 0,
      cgst: Number(bCgst) || 0,
      sgst: Number(bSgst) || 0,
    });
  }, [effectiveModule, bTaxAmt, bSurcharge, bCess, bInterest, bFee234e, bPenalty, bOther, bIgst, bCgst, bSgst]);

  const handleSaveChallan = (targetStatus: 'Draft' | 'Prepared') => {
    if (!onMutateState) return;
    const cl = clientOptions.find((x) => x.code === bCode);
    const dual = getDualActSectionCodes(bSection);
    let err = '';
    onMutateState((prev) => {
      const res = prepareOrUpdateUnifiedChallan(prev, currentUser, {
        id: editingId,
        code: bCode,
        clientName: cl?.name || bCode,
        module: effectiveModule,
        fy: bFy,
        ay: ayOf(bFy),
        quarter: effectiveModule === 'TDS / TCS (Challan 281)' ? bQuarter : undefined,
        taxPeriod: effectiveModule === 'GST (PMT-06)' ? bTaxPeriod : undefined,
        pan: bPan.trim().toUpperCase() || undefined,
        tan: bTan.trim().toUpperCase() || undefined,
        gstin: bGstin.trim().toUpperCase() || undefined,
        majorHead: bMajorHead,
        minorHead: bMinorHead,
        paymentType:
          effectiveModule === 'Income Tax (Challan 280)'
            ? IT_280_MINOR_HEADS.find((m) => m.code === bMinorHead)?.label || 'Self-Assessment Tax'
            : effectiveModule === 'GST (PMT-06)'
            ? bGstReturnType
            : 'Regular TDS/TCS',
        section: effectiveModule === 'TDS / TCS (Challan 281)' ? bSection : undefined,
        natureOfPayment:
          effectiveModule === 'TDS / TCS (Challan 281)' ? `${dual.sec1961} / ${dual.sec2025}` : undefined,
        gstReturnType: effectiveModule === 'GST (PMT-06)' ? bGstReturnType : undefined,
        taxAmount: Number(bTaxAmt) || 0,
        surcharge: Number(bSurcharge) || 0,
        cess: Number(bCess) || 0,
        interest: Number(bInterest) || 0,
        fee234eOrLateFee: Number(bFee234e) || 0,
        penalty: Number(bPenalty) || 0,
        otherAmount: Number(bOther) || 0,
        cgst: Number(bCgst) || 0,
        sgst: Number(bSgst) || 0,
        igst: Number(bIgst) || 0,
        status: targetStatus,
        paymentMode: bPaymentMode,
        remarks: bRemarks.trim(),
        targetStatus,
      });
      err = res.error || '';
      return res.nextState;
    });
    if (err) {
      feedback.notify('Challan Validation Failed', 'error', err);
      return;
    }
    setShowBuilder(false);
    feedback.notify('Challan Saved', 'success', `${effectiveModule} challan saved as ${targetStatus}.`);
  };

  const handleReview = (ch: UnifiedChallanRecord) => {
    if (!onMutateState) return;
    let err = '';
    onMutateState((prev) => {
      const res = reviewUnifiedChallan(prev, currentUser, ch.id);
      err = res.error || '';
      return res.nextState;
    });
    if (err) {
      feedback.notify('Review Blocked', 'error', err);
      return;
    }
    feedback.notify('Reviewed & Approved for Payment', 'success', `${ch.challanType} moved to Awaiting Payment.`);
  };

  const handleInitiatePortalHandoff = (
    ch: UnifiedChallanRecord,
    portalKey?: OfficialPortalUrlConfig['key']
  ) => {
    if (!onMutateState) return;
    let err = '';
    let portalUrl = '';
    onMutateState((prev) => {
      const res = initiateOfficialPortalPayment(prev, currentUser, ch.id, portalKey);
      err = res.error || '';
      portalUrl = res.portalUrl || '';
      return res.nextState;
    });
    if (err) {
      feedback.notify('Authorization Blocked', 'error', err);
      return;
    }
    if (portalUrl) {
      setHandoffChallan({ challan: { ...ch, status: 'Payment Initiated', portalUrl }, url: portalUrl });
      feedback.notify(
        'Portal Handoff Ready',
        'info',
        'Status marked "Payment Initiated". Complete payment directly on the official portal and record CIN/CPIN receipt afterward.'
      );
    }
  };

  const openOutcomeModal = (ch: UnifiedChallanRecord) => {
    setOutcomeTarget(ch);
    setOStatus('Paid – Verified');
    setOCin(ch.cin || '');
    setOCrn(ch.crn || '');
    setOCpin(ch.cpin || '');
    setOBsr(ch.bsrCode || '');
    setOSerial(ch.challanSerialNo || '');
    setOBankRef(ch.bankRefNo || '');
    setOBankName(ch.bankName || '');
    setOPayDate(ch.paymentDate || todayISO());
    setOPortal(ch.sourcePortal || ch.portalName);
    setOReceiptName(ch.receiptFileName || '');
    setOReceiptVaultId(ch.receiptVaultFileId || '');
    setORemarks(ch.remarks || '');
    setOAckDup(false);
  };

  const handleUploadReceipt = async (file: File | null) => {
    if (!file || !outcomeTarget) return;
    setUploadingReceipt(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await uploadFileToServerVault({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        bytes: buf,
        suite:
          outcomeTarget.module === 'Income Tax (Challan 280)'
            ? 'Income Tax'
            : outcomeTarget.module === 'GST (PMT-06)'
            ? 'GST'
            : 'TDS',
        clientCode: outcomeTarget.code,
        fy: outcomeTarget.fy,
        remarks: `${outcomeTarget.challanType} Official Payment Receipt`,
      });
      setOReceiptName(file.name);
      const vaultFileId = res.ok && res.meta ? res.meta.fileId : undefined;
      if (vaultFileId) {
        setOReceiptVaultId(vaultFileId);
        feedback.notify('Receipt Uploaded', 'success', `${file.name} saved to Server Vault & Central Repo.`);
      } else {
        feedback.notify('Receipt Filename Attached', 'info', `${file.name} attached locally.`);
      }
      const suiteOrigin =
        outcomeTarget.module === 'Income Tax (Challan 280)'
          ? 'incometax'
          : outcomeTarget.module === 'GST (PMT-06)'
          ? 'gst'
          : 'tds';
      onMutateState?.((prev) =>
        registerRecognizedUploadIntoState(prev, {
          fileName: file.name,
          mimeType: file.type || 'application/pdf',
          bytes: buf,
          serverFileId: vaultFileId,
          originSuiteId: suiteOrigin,
          sourceUploader: `${outcomeTarget.challanType} Official Payment Receipt`,
          clientCodeHint: outcomeTarget.code && outcomeTarget.code !== 'GENERAL' ? outcomeTarget.code : undefined,
          fyHint: outcomeTarget.fy,
          actorName: currentUser?.name,
          actorUserId: currentUser?.id,
          remarks: `${outcomeTarget.challanType} Official Payment Receipt`,
        }).nextState
      );
    } catch (err: any) {
      feedback.notify('Upload Failed', 'error', err?.message || 'Unable to read receipt file.');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSaveOutcome = (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcomeTarget || !onMutateState) return;
    let err = '';
    onMutateState((prev) => {
      const res = recordOfficialPaymentOutcome(prev, currentUser, {
        challanId: outcomeTarget.id,
        outcomeStatus: oStatus,
        cin: oCin,
        crn: oCrn,
        cpin: oCpin,
        bsrCode: oBsr,
        challanSerialNo: oSerial,
        bankRefNo: oBankRef,
        bankName: oBankName,
        paymentDate: oPayDate,
        sourcePortal: oPortal,
        receiptFileName: oReceiptName || undefined,
        receiptVaultFileId: oReceiptVaultId || undefined,
        remarks: oRemarks,
        acknowledgeDuplicateWarning: oAckDup,
      });
      err = res.error || '';
      return res.nextState;
    });
    if (err) {
      feedback.notify('Verification Blocked', 'error', err);
      return;
    }
    setOutcomeTarget(null);
    feedback.notify(
      oStatus === 'Paid – Verified' ? 'Payment Verified & Reconciled' : 'Status Updated',
      'success',
      oStatus === 'Paid – Verified'
        ? 'Official receipt archived in Client Repository and reconciled to ledger.'
        : `Challan status updated to ${oStatus} (not posted as paid).`
    );
  };

  const handleSavePortalUrls = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onMutateState) return;
    const updates = portals.map((p) => ({
      key: p.key,
      url: portalDrafts[p.key] ?? p.url,
    }));
    let err = '';
    onMutateState((prev) => {
      const res = updateOfficialPortalConfigs(prev, currentUser, updates);
      err = res.error || '';
      return res.nextState;
    });
    if (err) {
      feedback.notify('Invalid Portal Configuration', 'error', err);
      return;
    }
    setShowPortalAdmin(false);
    feedback.notify('Portal URLs Updated', 'success', 'HTTPS official departmental URLs saved.');
  };

  return (
    <div className="space-y-4">
      {/* Top Security & Handoff Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Landmark className="w-5 h-5" />
            <span>Integrated Challan &amp; Official Portal Payment Centre · {effectiveModule}</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Single shared compliance payment engine. Guided handoff opens official govt portals; login, OTP, CAPTCHA, DSC &amp; bank confirmation happen directly on the government site.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                const map: Record<string, string> = {};
                portals.forEach((p) => (map[p.key] = p.url));
                setPortalDrafts(map);
                setShowPortalAdmin(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Admin Portal URLs</span>
            </button>
          )}
          {canExport && (
            <>
              <button
                type="button"
                onClick={() => {
                  exportChallanRegisterExcel(moduleChallans);
                  feedback.notify('Excel Exported', 'success', 'Challan Payment Register downloaded (.xlsx).');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  exportChallanRegisterPdf(moduleChallans);
                  feedback.notify('PDF Exported', 'success', 'Challan Payment Register downloaded (.pdf).');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
            </>
          )}
          {prefill && (prefill.taxAmount || prefill.igst || prefill.cgst || prefill.sgst) ? (
            <button
              type="button"
              disabled={!canPrepare}
              onClick={() => openNewBuilder(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Create From Liability ({money((prefill.taxAmount || 0) + (prefill.interest || 0) + (prefill.igst || 0) + (prefill.cgst || 0) + (prefill.sgst || 0))})</span>
            </button>
          ) : null}
          <button
            type="button"
            disabled={!canPrepare}
            onClick={() => openNewBuilder(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Prepare {effectiveModule === 'GST (PMT-06)' ? 'PMT-06' : effectiveModule === 'Income Tax (Challan 280)' ? 'Challan 280' : 'Challan 281'}</span>
          </button>
        </div>
      </div>

      {/* Zero-Secret Compliance Guard Notice */}
      <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            Strict Security: No banking PINs, portal passwords, OTPs, or card details are stored. Only{' '}
            <strong>Paid – Verified</strong> challans with CIN/CPIN &amp; receipt counterfoil reconcile into returns &amp; cash ledgers.
          </span>
        </div>
        {!canAuthorize && (
          <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
            <Lock className="w-3.5 h-3.5" /> Payment Authorization restricted
          </span>
        )}
      </div>

      {/* Suite selector when embedded globally */}
      {suiteContext === 'all' && (
        <div className="flex flex-wrap gap-2">
          {(['Income Tax (Challan 280)', 'TDS / TCS (Challan 281)', 'GST (PMT-06)'] as UnifiedChallanModule[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setSelectedModule(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                effectiveModule === m
                  ? 'bg-[#0f2145] text-white border-[#0f2145]'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-slate-500">Challans in Register</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{kpis.total}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Paid – Verified (Reconciled)</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
            {kpis.verifiedCount} · {money(kpis.verifiedTotal)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-amber-700 dark:text-amber-400">Payment Initiated (Awaiting Receipt)</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">{kpis.initiatedCount}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-slate-500">Draft / Prepared / Pending</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{kpis.pendingCount}</div>
        </div>
      </div>

      {/* Tabs + Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewTab('register')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
              viewTab === 'register'
                ? 'bg-[#0f2145] text-white border-[#0f2145]'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            Challan Payment Queue ({moduleChallans.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
              viewTab === 'audit'
                ? 'bg-[#0f2145] text-white border-[#0f2145]'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Immutable Audit Trail ({moduleAuditLogs.length})</span>
          </button>
        </div>

        {viewTab === 'register' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="ALL">All Lifecycle Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Prepared">Prepared</option>
            <option value="Awaiting Payment">Awaiting Payment</option>
            <option value="Payment Initiated">Payment Initiated</option>
            <option value="Paid – Verified">Paid – Verified</option>
            <option value="Payment Pending Confirmation">Payment Pending Confirmation</option>
            <option value="Requires Manual Verification">Requires Manual Verification</option>
            <option value="Failed">Failed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        )}
      </div>

      {/* Guided Handoff Card (when initiated) */}
      {handoffChallan && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="font-bold text-amber-950 dark:text-amber-200">
                Guided Official Portal Payment Handoff · {handoffChallan.challan.challanType} ({money(handoffChallan.challan.totalAmount)})
              </h4>
              <p className="text-amber-900 dark:text-amber-300 mt-0.5">
                Status is now <strong>Payment Initiated</strong> (not counted as paid yet). Open the official portal link below, verify Tax Heads/Identifier, complete OTP/CAPTCHA/DSC &amp; bank payment on the official site, then click <strong>Record CIN / Receipt</strong>.
              </p>
            </div>
            <button type="button" onClick={() => setHandoffChallan(null)} className="cursor-pointer">
              <X className="w-4 h-4 text-amber-800" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a
              href={handoffChallan.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Proceed to Official Department Portal</span>
            </a>
            <button
              type="button"
              onClick={() => {
                const summary = `${handoffChallan.challan.challanType} | Client: ${handoffChallan.challan.code} | ID: ${handoffChallan.challan.pan || handoffChallan.challan.tan || handoffChallan.challan.gstin || ''} | Head: ${handoffChallan.challan.majorHead}/${handoffChallan.challan.minorHead} | Amount: ${handoffChallan.challan.totalAmount}`;
                navigator.clipboard?.writeText(summary);
                feedback.notify('Copied', 'success', 'Challan particulars copied for official portal entry.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400 bg-white text-amber-950 font-semibold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Challan Particulars</span>
            </button>
            <button
              type="button"
              onClick={() => openOutcomeModal(handoffChallan.challan)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Record CIN / CPIN &amp; Receipt</span>
            </button>
          </div>
        </div>
      )}

      {/* REGISTER VIEW */}
      {viewTab === 'register' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Client &amp; Identifier</th>
                <th className="py-2.5 px-3 font-semibold">Tax Heads / Period</th>
                <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                <th className="py-2.5 px-3 font-semibold">Status &amp; Verification</th>
                <th className="py-2.5 px-3 font-semibold">CIN / CPIN / Receipt</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {moduleChallans.map((ch) => (
                <tr key={ch.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{ch.clientName} ({ch.code})</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {ch.challanType} · {ch.pan || ch.tan || ch.gstin || 'No ID'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-[11px]">
                    <div className="font-mono font-semibold">
                      {ch.module === 'GST (PMT-06)'
                        ? `IGST ${money(ch.igst)} · CGST ${money(ch.cgst)} · SGST ${money(ch.sgst)}`
                        : `Major ${ch.majorHead} / Minor ${ch.minorHead}${ch.section ? ` · u/s ${ch.section}` : ''}`}
                    </div>
                    <div className="text-slate-500">
                      FY {ch.fy} {ch.quarter || ch.taxPeriod || ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                    {money(ch.totalAmount)}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${STATUS_BADGE[ch.status]}`}>
                      {ch.status}
                    </span>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {ch.reconciledToSuite ? 'Reconciled to Suite Ledger' : 'Not yet posted to ledger'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    <div>{ch.cin || ch.cpin || ch.challanSerialNo || '—'}</div>
                    <div className="text-slate-500">{ch.paymentDate ? fmtD(ch.paymentDate) : 'Pending deposit'}</div>
                    {canViewReceipts && ch.receiptVaultFileId && (
                      <a
                        href={getServerVaultDownloadUrl(ch.receiptVaultFileId, true)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0f2145] dark:text-[#f5d061] underline"
                      >
                        Receipt PDF
                      </a>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex flex-wrap justify-end items-center gap-1">
                      {(ch.status === 'Draft' || ch.status === 'Prepared') && canReview && (
                        <button
                          type="button"
                          onClick={() => handleReview(ch)}
                          className="px-2 py-1 rounded border border-indigo-300 bg-indigo-50 text-indigo-900 text-[11px] font-semibold cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {ch.status !== 'Paid – Verified' && ch.status !== 'Cancelled' && (
                        <button
                          type="button"
                          disabled={!canAuthorize}
                          title={!canAuthorize ? 'Requires authorizePayment permission' : 'Open Official Government Portal'}
                          onClick={() => handleInitiatePortalHandoff(ch)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] disabled:opacity-40 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open Dept Portal</span>
                        </button>
                      )}
                      {ch.status !== 'Paid – Verified' && (
                        <button
                          type="button"
                          onClick={() => openOutcomeModal(ch)}
                          className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-900 text-[11px] font-semibold cursor-pointer"
                        >
                          Record Receipt
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {moduleChallans.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No {effectiveModule} challans prepared yet. Click &ldquo;Prepare Challan&rdquo; above to create one and proceed to official portal payment.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* AUDIT TRAIL VIEW */}
      {viewTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 px-3">Timestamp</th>
                <th className="py-2 px-3">Actor &amp; Role</th>
                <th className="py-2 px-3">Action</th>
                <th className="py-2 px-3">Status Transition</th>
                <th className="py-2 px-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {moduleAuditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 px-3 font-mono text-[11px]">{a.timestamp.replace('T', ' ').slice(0, 19)}</td>
                  <td className="py-2 px-3">{a.actorName} ({a.actorRole})</td>
                  <td className="py-2 px-3 font-mono text-[11px]">{a.action}</td>
                  <td className="py-2 px-3 text-[11px]">
                    {a.fromStatus ? `${a.fromStatus} -> ${a.toStatus || ''}` : a.toStatus || '—'}
                  </td>
                  <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{a.details}</td>
                </tr>
              ))}
              {moduleAuditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No challan or portal payment audit events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PREPARE CHALLAN BUILDER MODAL */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Prepare {effectiveModule}
              </h4>
              <button type="button" onClick={() => setShowBuilder(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Client</label>
                <select
                  value={bCode}
                  onChange={(e) => applyClientAutoFill(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {clientOptions.map((cl) => (
                    <option key={cl.code} value={cl.code}>
                      {cl.code} — {cl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Financial Year</label>
                <input
                  type="text"
                  value={bFy}
                  onChange={(e) => setBFy(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              {effectiveModule === 'TDS / TCS (Challan 281)' ? (
                <div>
                  <label className="block font-semibold mb-1">Quarter</label>
                  <select
                    value={bQuarter}
                    onChange={(e) => setBQuarter(e.target.value as QuarterKey)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {QK.map((q) => (
                      <option key={q} value={q}>{q}</option>
                    ))}
                  </select>
                </div>
              ) : effectiveModule === 'GST (PMT-06)' ? (
                <div>
                  <label className="block font-semibold mb-1">Tax Period</label>
                  <input
                    type="text"
                    value={bTaxPeriod}
                    onChange={(e) => setBTaxPeriod(e.target.value)}
                    placeholder="Apr 2026"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ) : (
                <div>
                  <label className="block font-semibold mb-1">Assessment Year</label>
                  <input
                    type="text"
                    readOnly
                    value={ayOf(bFy)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              )}
            </div>

            {effectiveModule === 'Income Tax (Challan 280)' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Assessee PAN *</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={bPan}
                    onChange={(e) => setBPan(e.target.value.toUpperCase())}
                    placeholder="AAAAA9999A"
                    className="w-full px-2.5 py-1.5 font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Major Head</label>
                  <select
                    value={bMajorHead}
                    onChange={(e) => setBMajorHead(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {IT_280_MAJOR_HEADS.map((h) => (
                      <option key={h.code} value={h.code}>{h.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Minor Head</label>
                  <select
                    value={bMinorHead}
                    onChange={(e) => setBMinorHead(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {IT_280_MINOR_HEADS.map((h) => (
                      <option key={h.code} value={h.code}>{h.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {effectiveModule === 'TDS / TCS (Challan 281)' && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Deductor TAN *</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={bTan}
                    onChange={(e) => setBTan(e.target.value.toUpperCase())}
                    placeholder="DELM12345E"
                    className="w-full px-2.5 py-1.5 font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Major Head</label>
                  <select
                    value={bMajorHead}
                    onChange={(e) => setBMajorHead(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {TDS_281_MAJOR_HEADS.map((h) => (
                      <option key={h.code} value={h.code}>{h.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Minor Head</label>
                  <select
                    value={bMinorHead}
                    onChange={(e) => setBMinorHead(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {TDS_281_MINOR_HEADS.map((h) => (
                      <option key={h.code} value={h.code}>{h.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Section</label>
                  <select
                    value={bSection}
                    onChange={(e) => setBSection(e.target.value)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {sectionOptions.map((s) => (
                      <option key={s.code} value={s.code}>{s.code} — {s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {effectiveModule === 'GST (PMT-06)' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">GSTIN *</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={bGstin}
                    onChange={(e) => setBGstin(e.target.value.toUpperCase())}
                    placeholder="27AAAAA0000A1Z5"
                    className="w-full px-2.5 py-1.5 font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Reason / Return Type</label>
                  <select
                    value={bGstReturnType}
                    onChange={(e) => setBGstReturnType(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {GST_PMT06_RETURN_TYPES.map((rt) => (
                      <option key={rt} value={rt}>{rt}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {effectiveModule === 'GST (PMT-06)' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">IGST (INR)</label>
                  <input type="number" min="0" value={bIgst} onChange={(e) => setBIgst(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">CGST (INR)</label>
                  <input type="number" min="0" value={bCgst} onChange={(e) => setBCgst(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">SGST (INR)</label>
                  <input type="number" min="0" value={bSgst} onChange={(e) => setBSgst(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Interest (Sec 50)</label>
                  <input type="number" min="0" value={bInterest} onChange={(e) => setBInterest(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Late Fee (Sec 47)</label>
                  <input type="number" min="0" value={bFee234e} onChange={(e) => setBFee234e(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cess / Penalty</label>
                  <input type="number" min="0" value={bOther} onChange={(e) => setBOther(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Basic Tax (INR)</label>
                  <input type="number" min="0" value={bTaxAmt} onChange={(e) => setBTaxAmt(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Surcharge</label>
                  <input type="number" min="0" value={bSurcharge} onChange={(e) => setBSurcharge(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Education Cess (4%)</label>
                  <input type="number" min="0" value={bCess} onChange={(e) => setBCess(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Interest</label>
                  <input type="number" min="0" value={bInterest} onChange={(e) => setBInterest(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Fee u/s 234E / 234F</label>
                  <input type="number" min="0" value={bFee234e} onChange={(e) => setBFee234e(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Penalty</label>
                  <input type="number" min="0" value={bPenalty} onChange={(e) => setBPenalty(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Others</label>
                  <input type="number" min="0" value={bOther} onChange={(e) => setBOther(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Mode</label>
                  <select value={bPaymentMode} onChange={(e) => setBPaymentMode(e.target.value as UnifiedChallanRecord['paymentMode'])} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="e-Pay Tax Portal">e-Pay Tax Portal</option>
                    <option value="Net Banking">Net Banking</option>
                    <option value="NEFT/RTGS">NEFT/RTGS</option>
                    <option value="UPI">UPI</option>
                    <option value="Over the Counter">Over the Counter</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Total Challan Payable</span>
              <span className="text-base font-bold font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061]">
                {money(liveBuilderTotal)}
              </span>
            </div>

            <div>
              <label className="block font-semibold mb-1">Remarks / Narration</label>
              <input
                type="text"
                value={bRemarks}
                onChange={(e) => setBRemarks(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setShowBuilder(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={() => handleSaveChallan('Draft')} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer">
                Save Draft
              </button>
              <button type="button" onClick={() => handleSaveChallan('Prepared')} className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer">
                Validate &amp; Mark Prepared
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RECORD OFFICIAL PORTAL OUTCOME & RECEIPT MODAL */}
      {outcomeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Record Official Portal Payment Result · {outcomeTarget.challanType} ({money(outcomeTarget.totalAmount)})
              </h4>
              <button type="button" onClick={() => setOutcomeTarget(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOutcome} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Verified Outcome Status</label>
                <select
                  value={oStatus}
                  onChange={(e) => setOStatus(e.target.value as typeof oStatus)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Paid – Verified">Paid – Verified (Official CIN/CPIN Confirmed)</option>
                  <option value="Payment Pending Confirmation">Payment Pending Confirmation (Not Paid)</option>
                  <option value="Requires Manual Verification">Requires Manual Verification</option>
                  <option value="Failed">Failed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">CIN / CRN (e-Pay Tax)</label>
                  <input type="text" value={oCin} onChange={(e) => setOCin(e.target.value.toUpperCase())} placeholder="26052600123456" className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">CPIN (GST PMT-06)</label>
                  <input type="text" value={oCpin} onChange={(e) => setOCpin(e.target.value.toUpperCase())} placeholder="26052700012345" className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">BSR Code (7 digits)</label>
                  <input type="text" maxLength={7} value={oBsr} onChange={(e) => setOBsr(e.target.value)} placeholder="0510002" className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Challan Serial No (5 digits)</label>
                  <input type="text" maxLength={10} value={oSerial} onChange={(e) => setOSerial(e.target.value)} placeholder="00123" className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Deposit / Payment Date</label>
                  <input type="date" value={oPayDate} onChange={(e) => setOPayDate(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Bank Name / Bank Ref</label>
                  <input type="text" value={oBankName} onChange={(e) => setOBankName(e.target.value)} placeholder="HDFC / SBI Ref" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Attach Official Counterfoil / Receipt PDF (Archives to Client Vault)</label>
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <span className="truncate">{uploadingReceipt ? 'Uploading...' : oReceiptName || 'Upload Challan Counterfoil / Receipt...'}</span>
                  <Upload className="w-3.5 h-3.5" />
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => handleUploadReceipt(e.target.files?.[0] || null)} />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setOutcomeTarget(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer">
                  Save &amp; {oStatus === 'Paid – Verified' ? 'Reconcile Payment' : 'Update Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN OFFICIAL PORTAL URL CONFIGURATION MODAL */}
      {showPortalAdmin && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-xl p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Admin Official Departmental Payment Portal URLs (HTTPS Only)
              </h4>
              <button type="button" onClick={() => setShowPortalAdmin(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePortalUrls} className="space-y-3">
              {portals.map((p) => (
                <div key={p.key}>
                  <label className="block font-semibold mb-1">{p.label}</label>
                  <input
                    type="url"
                    required
                    value={portalDrafts[p.key] ?? p.url}
                    onChange={(e) => setPortalDrafts((prev) => ({ ...prev, [p.key]: e.target.value }))}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <p className="text-[11px] text-slate-500 mt-0.5">{p.description}</p>
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setShowPortalAdmin(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer">
                  Save HTTPS Portal URLs
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
