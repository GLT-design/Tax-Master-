import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import {
  AppState,
  ProformaCategoryCode,
  ProformaEntryRecord,
  ProformaRowItem,
} from '../types';
import {
  PROFORMA_CATALOG,
  PROFORMA_CATEGORIES,
  ProformaTemplateSpec,
  resolveProformaTemplateVersion,
} from '../data/proformaCatalog';
import {
  ActFramework,
  COMPLIANCE_TRANSACTION_NATURES,
  ComplianceTransactionNature,
  STATUTORY_ACT_DATE_LOOKUP_TABLE,
  STATUTORY_ENTITY_TYPES,
  statutoryApplicabilityEngine,
} from '../utils/statutory';
import { StatutoryActId } from '../utils/statutoryTaxEngine';
import { fmtD, money, todayISO, uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  History,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { SuiteKpiCard } from './ExecutiveDashboardKit';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { getAuraCardProps } from '../utils/aura3d';

interface ProformaLibraryWorkspaceProps {
  state: AppState;
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onSaveProforma: (record: ProformaEntryRecord) => void;
  onDeleteProforma: (id: string) => void;
}

type ActCatalogFilter = 'AUTO_APPLICABLE' | 'ACT_1961' | 'ACT_2025' | 'ALL';

export const ProformaLibraryWorkspace: React.FC<ProformaLibraryWorkspaceProps> = ({
  state,
  activeTab,
  onChangeTab,
  onSaveProforma,
  onDeleteProforma,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const { ui, clients = [], deductors = [] } = state;
  const savedRecords = state.proformaRecords || [];

  const activeClientCode = ui.client || clients[0]?.code || deductors[0]?.code || 'GENERAL';
  const activeClientObj =
    clients.find((c) => c.code === activeClientCode) ||
    deductors.find((d) => d.code === activeClientCode);
  const activeClientName = activeClientObj?.name || activeClientCode;
  const activeEntityType =
    (activeClientObj as any)?.constitution ||
    (activeClientObj as any)?.category ||
    'Private Limited Company';

  const yearMode = ui.yearMode || 'fy';

  // Centralized Statutory Applicability Engine interactive inputs
  const [useTxDateOverride, setUseTxDateOverride] = useState(false);
  const [evalTxDate, setEvalTxDate] = useState<string>(() =>
    yearMode === 'ty' || parseInt((ui.fy || '2025-26').slice(0, 4), 10) >= 2026
      ? '2026-04-15'
      : '2026-03-20'
  );
  const [evalEntityType, setEvalEntityType] = useState<string>(activeEntityType);
  const [evalNature, setEvalNature] = useState<ComplianceTransactionNature>(
    'Original Return / Regular Computation'
  );
  const [showEvaluator, setShowEvaluator] = useState<boolean>(true);
  const [showVersionDiff, setShowVersionDiff] = useState<boolean>(false);

  // Sync entity selector when user switches client
  useEffect(() => {
    setEvalEntityType(activeEntityType);
  }, [activeClientCode, activeEntityType]);

  // Sync default transaction evaluation date when global FY/TY mode toggles (unless user locked custom date)
  useEffect(() => {
    if (!useTxDateOverride) {
      const is25 = yearMode === 'ty' || parseInt((ui.fy || '2025-26').slice(0, 4), 10) >= 2026;
      setEvalTxDate(is25 ? '2026-04-15' : '2026-03-20');
    }
  }, [ui.fy, ui.ty, yearMode, useTxDateOverride]);

  const applicability = useMemo(
    () =>
      statutoryApplicabilityEngine.evaluate({
        date: useTxDateOverride ? evalTxDate : undefined,
        fy: ui.fy,
        ty: ui.ty,
        yearMode,
        entityType: evalEntityType,
        natureOfTransaction: evalNature,
      }),
    [ui.fy, ui.ty, yearMode, useTxDateOverride, evalTxDate, evalEntityType, evalNature]
  );

  // Version & Catalog filters — dynamically re-syncs to active FY/TY applicability when global selector changes
  const [actFilter, setActFilter] = useState<ActCatalogFilter>('AUTO_APPLICABLE');
  const [selectedCat, setSelectedCat] = useState<ProformaCategoryCode | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(PROFORMA_CATALOG[0].templateId);
  const [manualVersionOverride, setManualVersionOverride] = useState<StatutoryActId | null>(null);

  useEffect(() => {
    setManualVersionOverride(null);
    setActFilter((prev) => (prev === 'ALL' ? 'ALL' : 'AUTO_APPLICABLE'));
  }, [ui.fy, ui.ty, yearMode]);

  // Reset manual override whenever evaluated governing act or template switches
  useEffect(() => {
    setManualVersionOverride(null);
  }, [applicability.governingAct, selectedTemplateId]);

  const effectiveActFramework: ActFramework = useMemo(() => {
    if (manualVersionOverride === 'ACT_2025') return ActFramework.ACT_2025;
    if (manualVersionOverride === 'ACT_1961') return ActFramework.ACT_1961;
    if (actFilter === 'ACT_2025') return ActFramework.ACT_2025;
    if (actFilter === 'ACT_1961') return ActFramework.ACT_1961;
    return applicability.actFramework;
  }, [manualVersionOverride, actFilter, applicability.actFramework]);

  const effectiveActForView: StatutoryActId =
    effectiveActFramework === ActFramework.ACT_2025 ? 'ACT_2025' : 'ACT_1961';

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PROFORMA_CATALOG.filter((item) => {
      if (selectedCat !== 'ALL' && item.category !== selectedCat) return false;

      if (actFilter === 'ACT_1961') {
        if (item.actScope === 'ACT_2025_ONLY') return false;
      } else if (actFilter === 'ACT_2025') {
        if (item.actScope === 'ACT_1961_ONLY') return false;
      } else if (actFilter === 'AUTO_APPLICABLE') {
        if (applicability.actFramework === ActFramework.ACT_1961 && item.actScope === 'ACT_2025_ONLY') {
          return false;
        }
        if (applicability.actFramework === ActFramework.ACT_2025 && item.actScope === 'ACT_1961_ONLY') {
          return false;
        }
      }

      if (!q) return true;
      const resolved = resolveProformaTemplateVersion(item, effectiveActForView);
      return [
        item.templateId,
        item.templateName,
        item.categoryName,
        item.applicableRules,
        resolved.versionTag,
        resolved.applicableRules,
        ...resolved.linkedSchedules,
        ...resolved.statutoryCitations,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [selectedCat, searchQuery, actFilter, applicability.actFramework, effectiveActForView]);

  const activeSpec: ProformaTemplateSpec = useMemo(
    () =>
      filteredCatalog.find((p) => p.templateId === selectedTemplateId) ||
      filteredCatalog[0] ||
      PROFORMA_CATALOG.find((p) => p.templateId === selectedTemplateId) ||
      PROFORMA_CATALOG[0],
    [selectedTemplateId, filteredCatalog]
  );

  const activeResolvedVersion = useMemo(
    () => resolveProformaTemplateVersion(activeSpec, effectiveActForView),
    [activeSpec, effectiveActForView]
  );

  const normalizeApplicableAct = (
    targetAct: StatutoryActId,
    record?: Partial<ProformaEntryRecord>
  ): '1961' | '2025' => {
    if (record?.applicableAct === ActFramework.ACT_2025) return ActFramework.ACT_2025;
    if (record?.applicableAct === ActFramework.ACT_1961) return ActFramework.ACT_1961;
    if (record?.actVersion === '2025_ACT' || record?.governingAct === 'ACT_2025') {
      return ActFramework.ACT_2025;
    }
    if (record?.actVersion === '1961_ACT' || record?.governingAct === 'ACT_1961') {
      return ActFramework.ACT_1961;
    }
    return targetAct === 'ACT_2025' ? ActFramework.ACT_2025 : ActFramework.ACT_1961;
  };

  const buildDraftFromSpec = (
    spec: ProformaTemplateSpec,
    targetAct: StatutoryActId,
    existing?: ProformaEntryRecord
  ): ProformaEntryRecord => {
    if (existing) {
      const cloned: ProformaEntryRecord = JSON.parse(JSON.stringify(existing));
      cloned.applicableAct = normalizeApplicableAct(targetAct, cloned);
      return cloned;
    }
    const version = resolveProformaTemplateVersion(spec, targetAct);
    const revGoverningAct =
      spec.governingAct === 'ACT_1961' || spec.governingAct === 'ACT_2025'
        ? version.versionKey === 'CROSS_STATUTE'
          ? targetAct
          : version.versionKey
        : spec.governingAct;
    const applicableAct: '1961' | '2025' =
      version.actVersion === '2025_ACT' || revGoverningAct === 'ACT_2025' || targetAct === 'ACT_2025'
        ? ActFramework.ACT_2025
        : ActFramework.ACT_1961;

    return {
      id: `prf-${uid()}`,
      templateId: spec.templateId,
      templateName: spec.templateName,
      category: spec.category,
      code: activeClientCode,
      clientName: activeClientName,
      entityType: evalEntityType || activeEntityType,
      fy: ui.fy,
      ay: applicability.yearLabel,
      ty: ui.ty || 'N/A',
      governingAct: revGoverningAct,
      applicableAct,
      actVersion: version.actVersion,
      versionTag: version.versionTag,
      applicableRules: version.applicableRules,
      classification: spec.classification,
      revisionNo: 1,
      status: 'Draft',
      preparedBy: state.appUsers?.[0]?.name || 'CA Article / Staff',
      checkedBy: 'Audit Manager',
      approvedBy: state.signer?.name || 'Signing Partner',
      supportingDocRef: '',
      rows: version.defaultRows.map((r) => ({ ...r, id: `prow-${uid()}` })),
      notes: '',
      updatedAt: todayISO(),
      revisionHistory: [
        {
          rev: 1,
          timestamp: new Date().toISOString(),
          actor: state.appUsers?.[0]?.name || 'Principal Partner',
          summary: `Initialized ${spec.templateId} (${version.versionTag} · Act ${applicableAct})`,
        },
      ],
    };
  };

  const [draft, setDraft] = useState<ProformaEntryRecord>(() => {
    const match = savedRecords.find(
      (r) =>
        r.templateId === activeSpec.templateId &&
        r.code === activeClientCode &&
        r.fy === ui.fy &&
        (r.applicableAct
          ? r.applicableAct === effectiveActFramework || activeResolvedVersion.actVersion === 'UNIFIED'
          : !r.actVersion ||
            r.actVersion === 'UNIFIED' ||
            r.actVersion === activeResolvedVersion.actVersion)
    );
    return buildDraftFromSpec(activeSpec, effectiveActForView, match);
  });

  useEffect(() => {
    const match = savedRecords.find(
      (r) =>
        r.templateId === activeSpec.templateId &&
        r.code === activeClientCode &&
        r.fy === ui.fy &&
        (r.applicableAct
          ? r.applicableAct === effectiveActFramework || activeResolvedVersion.actVersion === 'UNIFIED'
          : !r.actVersion ||
            r.actVersion === 'UNIFIED' ||
            r.actVersion === activeResolvedVersion.actVersion)
    );
    setDraft(buildDraftFromSpec(activeSpec, effectiveActForView, match));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeSpec.templateId,
    activeClientCode,
    ui.fy,
    ui.ty,
    yearMode,
    effectiveActForView,
    effectiveActFramework,
    activeResolvedVersion.actVersion,
  ]);

  const handleLoadVersionFresh = (versionAct: StatutoryActId) => {
    setManualVersionOverride(versionAct);
    const ver = resolveProformaTemplateVersion(activeSpec, versionAct);
    setDraft(buildDraftFromSpec(activeSpec, versionAct));
    notify('Template Version Loaded', 'info', `${activeSpec.templateId} switched to ${ver.versionTag}`);
  };

  const totals = useMemo(() => {
    const cyTotal = draft.rows.reduce((s, r) => s + (Number(r.cyAmount) || 0), 0);
    const pyTotal = draft.rows.reduce((s, r) => s + (Number(r.pyAmount) || 0), 0);
    const variance = cyTotal - pyTotal;
    const variancePct = pyTotal !== 0 ? (variance / Math.abs(pyTotal)) * 100 : 0;
    const emptyParticulars = draft.rows.filter((r) => !r.particulars.trim()).length;
    return {
      cyTotal,
      pyTotal,
      variance,
      variancePct,
      isValid: draft.rows.length > 0 && emptyParticulars === 0,
      emptyParticulars,
    };
  }, [draft.rows]);

  const handleRowChange = (id: string, patch: Partial<ProformaRowItem>) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const handleAddRow = () => {
    setDraft((prev) => ({
      ...prev,
      rows: [
        ...prev.rows,
        {
          id: `prow-${uid()}`,
          slNo: prev.rows.length + 1,
          particulars: '',
          scheduleRef: `Sch-${prev.rows.length + 1}`,
          cyAmount: 0,
          pyAmount: 0,
          taxActRef:
            effectiveActForView === 'ACT_2025' ? 'IT Act 2025' : 'IT Act 1961',
          remarks: '',
        },
      ],
    }));
  };

  const handleDeleteRow = (id: string) => {
    setDraft((prev) => {
      const next = prev.rows
        .filter((r) => r.id !== id)
        .map((r, i) => ({ ...r, slNo: i + 1 }));
      return { ...prev, rows: next };
    });
  };

  const handleSaveWorkingPaper = (nextStatus?: ProformaEntryRecord['status']) => {
    if (!totals.isValid) {
      notify('Validation Error', 'warning', 'Fill particulars for every line item before saving.');
      return;
    }
    const statusToSave = nextStatus || draft.status;
    const existsInState = savedRecords.some((r) => r.id === draft.id);
    const nextRev = existsInState ? draft.revisionNo + 1 : draft.revisionNo;
    const resolvedApplicableAct: '1961' | '2025' =
      draft.applicableAct ||
      (activeResolvedVersion.actVersion === '2025_ACT' || effectiveActFramework === ActFramework.ACT_2025
        ? ActFramework.ACT_2025
        : ActFramework.ACT_1961);
    const updated: ProformaEntryRecord = {
      ...draft,
      applicableAct: resolvedApplicableAct,
      versionTag: draft.versionTag || activeResolvedVersion.versionTag,
      actVersion: draft.actVersion || activeResolvedVersion.actVersion,
      status: statusToSave,
      revisionNo: nextRev,
      updatedAt: todayISO(),
      revisionHistory: [
        {
          rev: nextRev,
          timestamp: new Date().toISOString(),
          actor: state.appUsers?.[0]?.name || 'Principal Partner',
          summary: `Saved Rev ${nextRev} (${statusToSave} · ${draft.versionTag || activeResolvedVersion.versionTag} · Act ${resolvedApplicableAct}) · CY ${money(totals.cyTotal)}`,
        },
        ...(draft.revisionHistory || []),
      ].slice(0, 20),
    };
    setDraft(updated);
    onSaveProforma(updated);
    notify(
      `Proforma ${updated.templateId} Saved`,
      'success',
      `${updated.versionTag || activeResolvedVersion.versionTag} · Status: ${statusToSave} · Rev #${nextRev}`
    );
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const metaRows = [
      ['Firm / Practice', state.firm.name || 'Chartered Accountants'],
      ['Proforma ID & Title', `${draft.templateId} — ${draft.templateName}`],
      ['Template Version Tag', draft.versionTag || activeResolvedVersion.versionTag],
      ['Client & Entity Type', `${draft.clientName} (${draft.code}) · ${draft.entityType}`],
      ['Period & Statutory Regime', `${applicability.yearLabel} · ${applicability.actTitle}`],
      ['Applicable Rules', draft.applicableRules],
      ['Prepared / Checked / Approved', `${draft.preparedBy} / ${draft.checkedBy} / ${draft.approvedBy}`],
      ['Status & Revision', `${draft.status} · Rev #${draft.revisionNo} · Ref: ${draft.supportingDocRef || '—'}`],
      [],
      ['Sl.', 'Particulars', 'Schedule Ref', 'Current Period (₹)', 'Previous Period (₹)', 'Variance (₹)', 'Tax Act / Law Ref', 'Audit Remarks'],
      ...draft.rows.map((r) => [
        r.slNo,
        r.particulars,
        r.scheduleRef,
        r.cyAmount,
        r.pyAmount,
        (Number(r.cyAmount) || 0) - (Number(r.pyAmount) || 0),
        r.taxActRef || '',
        r.remarks || '',
      ]),
      ['', 'TOTAL / SUMMARY', '', totals.cyTotal, totals.pyTotal, totals.variance, '', ''],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(metaRows), draft.templateId);
    XLSX.writeFile(
      wb,
      `${draft.templateId}_${activeResolvedVersion.actVersion}_${draft.code}_FY_${draft.fy}.xlsx`
    );
    notify(
      'Excel Proforma Exported',
      'success',
      `${draft.templateId}_${activeResolvedVersion.actVersion}_${draft.code}.xlsx`
    );
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(9, 19, 38);
    doc.rect(0, 0, 210, 24, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, 24, 210, 1.2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`${state.firm.name || 'Practice Suite'} — Statutory Proforma Schedule`, 12, 11);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `${draft.templateId} (${draft.versionTag || activeResolvedVersion.versionTag}) · ${draft.templateName}`,
      12,
      18
    );

    doc.setTextColor(20, 30, 50);
    doc.setFontSize(9);
    let y = 33;
    doc.text(`Client: ${draft.clientName} (${draft.code})   |   Period: ${applicability.yearLabel}`, 12, y);
    y += 5;
    doc.text(
      `Governing Law: ${activeResolvedVersion.actLabel}   |   Status: ${draft.status} (Rev #${draft.revisionNo})`,
      12,
      y
    );
    y += 7;

    doc.setFillColor(240, 243, 248);
    doc.rect(12, y, 186, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.text('#', 14, y + 5);
    doc.text('Particulars', 22, y + 5);
    doc.text('Sch Ref', 105, y + 5);
    doc.text('CY (Rs.)', 135, y + 5);
    doc.text('PY (Rs.)', 165, y + 5);
    y += 10;

    doc.setFont('helvetica', 'normal');
    draft.rows.forEach((r) => {
      if (y > 265) {
        doc.addPage();
        y = 18;
      }
      doc.text(String(r.slNo), 14, y);
      doc.text((r.particulars || '').slice(0, 44), 22, y);
      doc.text((r.scheduleRef || '').slice(0, 14), 105, y);
      doc.text(Number(r.cyAmount || 0).toLocaleString('en-IN'), 135, y);
      doc.text(Number(r.pyAmount || 0).toLocaleString('en-IN'), 165, y);
      y += 6;
    });

    y += 3;
    doc.setFont('helvetica', 'bold');
    doc.line(12, y, 198, y);
    y += 6;
    doc.text('TOTAL / SUMMARY', 22, y);
    doc.text(totals.cyTotal.toLocaleString('en-IN'), 135, y);
    doc.text(totals.pyTotal.toLocaleString('en-IN'), 165, y);

    y += 12;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Prepared By: ${draft.preparedBy}   |   Checked By: ${draft.checkedBy}   |   Approved By: ${draft.approvedBy}`,
      12,
      y
    );
    doc.save(`${draft.templateId}_${activeResolvedVersion.actVersion}_${draft.code}_FY_${draft.fy}.pdf`);
    notify('PDF Proforma Downloaded', 'success');
  };

  return (
    <div className="space-y-4 aura-stage">
      {/* Top Dual-Act Governing Header */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs"
      >
        <div className="aura-card-content">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#881337] dark:text-rose-300">
            <Scale className="w-4 h-4 shrink-0 text-[#9f1239] dark:text-rose-400" />
            <span>Versioned Statutory Proforma Library · 1961-Act &amp; 2025-Act</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
            Active Framework:{' '}
            <strong
              className={`font-mono ${
                applicability.frameworkFlag === '2025-Act'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-[#881337] dark:text-rose-300'
              }`}
            >
              {applicability.frameworkFlag}
            </strong>{' '}
            · <strong className="text-slate-900 dark:text-slate-100">{applicability.actTitle}</strong> ·{' '}
            <span className="font-mono text-slate-700 dark:text-slate-300">{applicability.yearLabel}</span> ·{' '}
            {PROFORMA_CATALOG.length} Master Templates
          </p>
        </div>
        <div className="aura-card-content flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowEvaluator((v) => !v)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold cursor-pointer border whitespace-nowrap ${
              showEvaluator
                ? 'bg-[#fff1f2] dark:bg-rose-950/40 border-[#fecdd3] dark:border-rose-800 text-[#881337] dark:text-rose-300'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
            }`}
          >
            Applicability Engine
          </button>
        </div>
      </div>

      {/* Standardized Sub-Tab Strip */}
      <SuiteSubTabStrip
        ariaLabel="Proforma Library Modules"
        activeId={activeTab === 'dashboard' ? 'catalog' : activeTab}
        onSelect={onChangeTab}
        items={[
          { id: 'catalog', label: 'Catalog & Version Editor' },
          { id: 'saved', label: `Saved Working Papers (${savedRecords.length})` },
        ]}
      />

      {/* Proforma Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <SuiteKpiCard
          label="Master Templates"
          value={PROFORMA_CATALOG.length}
          sublabel={`${PROFORMA_CATEGORIES.length} Statutory Categories (A–M)`}
          tone="navy"
          icon={<ClipboardCheck className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Act-Filtered Catalog"
          value={filteredCatalog.length}
          sublabel={`Active: ${applicability.frameworkFlag}`}
          tone="burgundy"
          icon={<Scale className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Saved Working Papers"
          value={savedRecords.length}
          sublabel="Versioned & client-linked"
          tone="default"
          icon={<FileSpreadsheet className="w-4 h-4" />}
          onClick={() => onChangeTab('saved')}
        />
        <SuiteKpiCard
          label="Partner Approved"
          value={savedRecords.filter((r) => r.status === 'Approved').length}
          sublabel="ICAI SQC-1 archive ready"
          tone="emerald"
          icon={<ShieldCheck className="w-4 h-4" />}
          onClick={() => onChangeTab('saved')}
        />
      </div>

      {/* Centralized Statutory Applicability Engine Interactive Evaluator */}
      {showEvaluator && (
        <div
          {...getAuraCardProps(1.8, -2, 1.002)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs shadow-xs"
        >
          <div className="aura-card-content flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Centralized Statutory Applicability Engine (Date Lookup &amp; Rules Resolver)
              </h3>
              <p className="text-[11px] text-slate-500">
                Evaluates transaction date, entity constitution, and nature of transaction to return the governing 1961-Act or 2025-Act framework.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={useTxDateOverride}
                onChange={(e) => setUseTxDateOverride(e.target.checked)}
                className="rounded border-slate-300 text-[#881337] focus:ring-[#9f1239]"
              />
              <span>Evaluate Specific Transaction Date</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#881337]" />
                Transaction Date {useTxDateOverride ? '(Lookup Active)' : '(Derived from FY/TY Selector)'}
              </span>
              <input
                type="date"
                value={evalTxDate}
                disabled={!useTxDateOverride}
                onChange={(e) => setEvalTxDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-mono text-slate-900 disabled:opacity-55"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Entity Type / Constitution</span>
              <select
                value={
                  STATUTORY_ENTITY_TYPES.includes(evalEntityType as any)
                    ? evalEntityType
                    : STATUTORY_ENTITY_TYPES[0]
                }
                onChange={(e) => setEvalEntityType(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-semibold text-slate-900"
              >
                {STATUTORY_ENTITY_TYPES.map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">Nature of Transaction</span>
              <select
                value={evalNature}
                onChange={(e) => setEvalNature(e.target.value as ComplianceTransactionNature)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-semibold text-slate-900"
              >
                {COMPLIANCE_TRANSACTION_NATURES.map((nat) => (
                  <option key={nat} value={nat}>
                    {nat}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Engine Decision Output & Lookup Table Band */}
          <div
            className={`rounded-lg border p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
              applicability.frameworkFlag === '2025-Act'
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-[#fff1f2]/50 border-[#fecdd3]'
            }`}
          >
            <div className="space-y-1 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span
                  className={`px-2 py-0.5 rounded font-mono text-[11px] border ${
                    applicability.frameworkFlag === '2025-Act'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-[#881337] text-white border-[#881337]'
                  }`}
                >
                  {applicability.frameworkFlag}
                </span>
                <span className="text-slate-900">{applicability.actTitle}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-slate-700 font-mono">{applicability.yearLabel}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-slate-600 font-mono text-[11px]">
                  Lookup Band: {applicability.lookupBand.effectiveFrom} to {applicability.lookupBand.effectiveTo}
                </span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed">
                <strong>Provisions:</strong> {applicability.sectionMappingSummary} — {applicability.legalBasis}
              </p>
              {applicability.complianceFlags.length > 0 && (
                <p className="text-[11px] text-slate-600">
                  <strong>Compliance Check:</strong> {applicability.complianceFlags.join(' · ')}
                </p>
              )}
              {applicability.periodMismatchWarning && (
                <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5 pt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{applicability.periodMismatchWarning}</span>
                </p>
              )}
            </div>
            <div className="text-[11px] text-slate-600 shrink-0 lg:text-right space-y-0.5">
              <div className="font-bold text-slate-800">Applicable Return / Audit Forms</div>
              <div className="font-mono text-[10.5px]">{applicability.applicableForms.join(' · ')}</div>
            </div>
          </div>

          {/* Statutory Transaction Date Lookup Reference Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
            {STATUTORY_ACT_DATE_LOOKUP_TABLE.map((band) => {
              const activeBand = applicability.lookupBand.bandId === band.bandId;
              return (
                <div
                  key={band.bandId}
                  className={`p-2 rounded-lg border text-[10.5px] ${
                    activeBand
                      ? band.frameworkFlag === '2025-Act'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                        : 'bg-[#fff1f2] border-[#fda4af] text-[#881337]'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-bold">
                    <span className="font-mono">{band.frameworkFlag}</span>
                    {activeBand && <span className="text-[10px] font-black">ACTIVE</span>}
                  </div>
                  <div className="font-mono text-[10px] mt-0.5">
                    {band.effectiveFrom} → {band.effectiveTo}
                  </div>
                  <div className="truncate mt-0.5 font-medium">{band.periodLabel}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'saved' ? (
        <div
          {...getAuraCardProps(1.8, -2, 1.002)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
        >
          <div className="aura-card-content px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Saved Client Proforma Working Papers
              </h3>
              <p className="text-[11px] text-slate-500">
                Audit-signed proformas with revision history and explicit 1961-Act / 2025-Act template version tags.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Template &amp; Version</th>
                  <th className="py-2.5 px-3">Client &amp; Period</th>
                  <th className="py-2.5 px-3">Act Tag</th>
                  <th className="py-2.5 px-3 text-right">CY Total</th>
                  <th className="py-2.5 px-3 text-center">Sign-Off Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {savedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No saved proforma working papers yet. Open Catalog &amp; Version Editor to prepare &amp; save any schedule.
                    </td>
                  </tr>
                ) : (
                  savedRecords.map((rec) => {
                    const sumCy = rec.rows.reduce((s, r) => s + (Number(r.cyAmount) || 0), 0);
                    const recAct =
                      rec.applicableAct === ActFramework.ACT_2025 ||
                      rec.actVersion === '2025_ACT' ||
                      rec.governingAct === 'ACT_2025'
                        ? ActFramework.ACT_2025
                        : ActFramework.ACT_1961;
                    const recActTag =
                      rec.actVersion === 'UNIFIED' ? `${recAct}-Act (Unified)` : `${recAct}-Act`;
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">
                            {rec.templateId} — {rec.templateName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {rec.versionTag || rec.governingAct} · Rev #{rec.revisionNo} · Updated {fmtD(rec.updatedAt)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold">
                            {rec.clientName} ({rec.code})
                          </div>
                          <div className="text-[11px] text-slate-500">{rec.ay}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block font-mono text-[10.5px] font-bold px-2 py-0.5 rounded border ${
                              recAct === ActFramework.ACT_2025
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-[#fff1f2] text-[#881337] border-[#fecdd3]'
                            }`}
                          >
                            {recActTag}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                          {money(sumCy)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`text-[11px] font-bold ${
                              rec.status === 'Approved'
                                ? 'text-emerald-700'
                                : rec.status === 'Checked'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {rec.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTemplateId(rec.templateId);
                              if (rec.governingAct === 'ACT_1961' || rec.governingAct === 'ACT_2025') {
                                setManualVersionOverride(rec.governingAct);
                              } else if (recAct === ActFramework.ACT_2025) {
                                setManualVersionOverride('ACT_2025');
                              } else {
                                setManualVersionOverride('ACT_1961');
                              }
                              setDraft({
                                ...JSON.parse(JSON.stringify(rec)),
                                applicableAct: recAct,
                              });
                              onChangeTab('catalog');
                            }}
                            className="text-xs font-bold text-[#881337] hover:underline cursor-pointer"
                          >
                            Load in Editor
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirmAction({
                                title: 'Delete Working Paper?',
                                message: `Remove saved proforma ${rec.templateId} (${rec.code})?`,
                                danger: true,
                                confirmLabel: 'Delete',
                              });
                              if (ok) onDeleteProforma(rec.id);
                            }}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Act Version Filter Bar & Category Filters A-M */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search proforma ID, section, clause, rule, or schedule..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-900"
                />
              </div>

              {/* Version Filter Control: Auto-Applicable (Synced to FY/TY Selector) vs 1961-Act vs 2025-Act vs All */}
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px]">
                <button
                  type="button"
                  onClick={() => setActFilter('AUTO_APPLICABLE')}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap transition ${
                    actFilter === 'AUTO_APPLICABLE'
                      ? applicability.frameworkFlag === '2025-Act'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#881337] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Auto ({applicability.frameworkFlag})
                </button>
                <button
                  type="button"
                  onClick={() => setActFilter('ACT_1961')}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap transition ${
                    actFilter === 'ACT_1961'
                      ? 'bg-[#881337] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1961-Act
                </button>
                <button
                  type="button"
                  onClick={() => setActFilter('ACT_2025')}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap transition ${
                    actFilter === 'ACT_2025'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  2025-Act
                </button>
                <button
                  type="button"
                  onClick={() => setActFilter('ALL')}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap transition ${
                    actFilter === 'ALL'
                      ? 'bg-white text-slate-900 border border-slate-300'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({PROFORMA_CATALOG.length})
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSelectedCat('ALL')}
                className={`px-2.5 py-1 rounded-md font-bold border cursor-pointer whitespace-nowrap ${
                  selectedCat === 'ALL'
                    ? 'bg-[#881337] text-white border-[#881337]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All (A–M)
              </button>
              {PROFORMA_CATEGORIES.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setSelectedCat(c.code)}
                  className={`px-2.5 py-1 rounded-md font-bold border cursor-pointer whitespace-nowrap ${
                    selectedCat === c.code
                      ? 'bg-[#881337] text-white border-[#881337]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {c.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left Versioned Template List */}
            <div className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                <span>Statutory Proformas ({filteredCatalog.length})</span>
                <span
                  className={`font-mono font-bold px-1.5 py-0.5 rounded border text-[10px] ${
                    effectiveActFramework === ActFramework.ACT_2025
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-[#fff1f2] text-[#881337] border-[#fecdd3]'
                  }`}
                >
                  {effectiveActFramework === ActFramework.ACT_2025 ? '2025-Act' : '1961-Act'}
                </span>
              </div>
              {filteredCatalog.map((tpl) => {
                const isSelected = tpl.templateId === activeSpec.templateId;
                const resolvedTpl = resolveProformaTemplateVersion(tpl, effectiveActForView);
                const tplActBadge =
                  resolvedTpl.actVersion === '2025_ACT'
                    ? '2025-Act'
                    : resolvedTpl.actVersion === '1961_ACT'
                    ? '1961-Act'
                    : 'Unified';
                const hasSaved = savedRecords.some(
                  (r) =>
                    r.templateId === tpl.templateId &&
                    r.code === activeClientCode &&
                    r.fy === ui.fy &&
                    (r.applicableAct
                      ? r.applicableAct === effectiveActFramework || resolvedTpl.actVersion === 'UNIFIED'
                      : !r.actVersion || r.actVersion === 'UNIFIED' || r.actVersion === resolvedTpl.actVersion)
                );
                return (
                  <button
                    key={tpl.templateId}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.templateId)}
                    className={`w-full text-left p-3 rounded-lg border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#fff1f2]/60 text-slate-900 border-[#881337]'
                        : 'bg-slate-50/70 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="font-mono font-bold text-slate-900">
                        {tpl.templateId} · Cat {tpl.category}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-mono font-bold px-1.5 py-0.5 rounded border text-[10px] ${
                            tplActBadge === '2025-Act'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : tplActBadge === '1961-Act'
                              ? 'bg-[#fff1f2] text-[#881337] border-[#fecdd3]'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {tplActBadge}
                        </span>
                        <span className={`font-semibold ${hasSaved ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {hasSaved ? 'Saved' : tpl.classification}
                        </span>
                      </div>
                    </div>
                    <div className="text-xs font-bold mt-1 leading-snug text-slate-900">{tpl.templateName}</div>
                    <div className="text-[10.5px] mt-1 font-mono text-slate-600 truncate">
                      {resolvedTpl.versionTag}
                      {tpl.actScope === 'DUAL_VERSIONED' ? ' · Dual-Versioned (1961 / 2025)' : ''}
                    </div>
                    <div className="text-[10.5px] mt-0.5 truncate text-slate-500">
                      {resolvedTpl.applicableRules}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Interactive Working Paper Editor */}
            <div className="xl:col-span-8 space-y-4">
              {/* Metadata Header Card & Explicit 1961-Act vs 2025-Act Switcher */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-mono font-bold text-slate-900">
                        {activeSpec.templateId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-mono font-bold px-2 py-0.5 rounded border text-[10.5px] ${
                          activeResolvedVersion.actVersion === '2025_ACT'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : activeResolvedVersion.actVersion === '1961_ACT'
                            ? 'bg-[#fff1f2] text-[#881337] border-[#fecdd3]'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {activeResolvedVersion.actVersion === '2025_ACT'
                          ? '2025-Act'
                          : activeResolvedVersion.actVersion === '1961_ACT'
                          ? '1961-Act'
                          : 'Unified Standard'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold">{activeSpec.classification}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Rev #{draft.revisionNo} ({draft.status})
                      </span>
                    </div>
                    <h2 className="text-base font-black text-slate-900 leading-snug">
                      {activeSpec.templateName}
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-semibold flex items-center gap-1 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPdf}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-semibold flex items-center gap-1 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-[#881337]" /> PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-semibold flex items-center gap-1 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                  </div>
                </div>

                {/* Versioned Act Selector Strip for Dual-Versioned Proformas */}
                {activeSpec.actScope === 'DUAL_VERSIONED' && activeSpec.versions && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-600 mr-1">
                        Template Version:
                      </span>
                      <button
                        type="button"
                        onClick={() => handleLoadVersionFresh('ACT_1961')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer whitespace-nowrap ${
                          activeResolvedVersion.versionKey === 'ACT_1961'
                            ? 'bg-[#881337] text-white border-[#881337]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        1961-Act · {activeSpec.versions.ACT_1961?.versionTag || 'Rules 1962'}
                        {applicability.governingAct === 'ACT_1961' ? ' (Auto)' : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadVersionFresh('ACT_2025')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer whitespace-nowrap ${
                          activeResolvedVersion.versionKey === 'ACT_2025'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        2025-Act · {activeSpec.versions.ACT_2025?.versionTag || 'Rules 2026'}
                        {applicability.governingAct === 'ACT_2025' ? ' (Auto)' : ''}
                      </button>
                      {manualVersionOverride && (
                        <button
                          type="button"
                          onClick={() => handleLoadVersionFresh(applicability.governingAct)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-slate-600 hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Reset to Auto ({applicability.frameworkFlag})
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowVersionDiff((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 text-[11px] font-bold text-[#881337] hover:bg-[#fff1f2] cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>{showVersionDiff ? 'Hide 1961 vs 2025 Diff' : 'Compare 1961-Act vs 2025-Act'}</span>
                    </button>
                  </div>
                )}

                {!activeResolvedVersion.isExactStatutoryMatch && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Note: This proforma is exclusive to <strong>{activeResolvedVersion.actLabel}</strong>, whereas the active period evaluates to{' '}
                      <strong>{applicability.actTitle} ({applicability.frameworkFlag})</strong>.
                    </span>
                  </div>
                )}

                {/* Side-by-Side 1961-Act vs 2025-Act Comparison Drawer */}
                {showVersionDiff && activeSpec.versions?.ACT_1961 && activeSpec.versions?.ACT_2025 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                    <div className="space-y-1.5">
                      <div className="font-bold text-[#881337]">
                        1961-Act Version · {activeSpec.versions.ACT_1961.versionTag}
                      </div>
                      <div className="text-slate-600">
                        <strong>Window:</strong> {activeSpec.versions.ACT_1961.effectiveWindow}
                      </div>
                      <div className="text-slate-600">
                        <strong>Sections:</strong> {activeSpec.versions.ACT_1961.statutoryCitations.join(' · ')}
                      </div>
                      <div className="text-slate-600">
                        <strong>Rule:</strong> {activeSpec.versions.ACT_1961.calculationRules}
                      </div>
                    </div>
                    <div className="space-y-1.5 md:border-l md:border-slate-200 md:pl-3">
                      <div className="font-bold text-emerald-700">
                        2025-Act Version · {activeSpec.versions.ACT_2025.versionTag}
                      </div>
                      <div className="text-slate-600">
                        <strong>Window:</strong> {activeSpec.versions.ACT_2025.effectiveWindow}
                      </div>
                      <div className="text-slate-600">
                        <strong>Clauses:</strong> {activeSpec.versions.ACT_2025.statutoryCitations.join(' · ')}
                      </div>
                      <div className="text-slate-600">
                        <strong>Rule:</strong> {activeSpec.versions.ACT_2025.calculationRules}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                  <div>
                    <strong className="text-slate-500">Governing Statute Version:</strong>{' '}
                    {activeResolvedVersion.actLabel} ({activeResolvedVersion.effectiveWindow})
                  </div>
                  <div>
                    <strong className="text-slate-500">Entity Types:</strong> {activeSpec.entityTypes.join(', ')}
                  </div>
                  <div>
                    <strong className="text-slate-500">Applicable Law &amp; Rules:</strong>{' '}
                    {activeResolvedVersion.applicableRules}
                  </div>
                  <div>
                    <strong className="text-slate-500">Statutory Citations:</strong>{' '}
                    {activeResolvedVersion.statutoryCitations.join(' · ')}
                  </div>
                  <div>
                    <strong className="text-slate-500">Calculation Rule:</strong>{' '}
                    {activeResolvedVersion.calculationRules}
                  </div>
                  <div>
                    <strong className="text-slate-500">Validation Control:</strong>{' '}
                    {activeResolvedVersion.validationRules}
                  </div>
                  <div className="md:col-span-2">
                    <strong className="text-slate-500">Linked Schedules:</strong>{' '}
                    {activeResolvedVersion.linkedSchedules.join(' · ')}
                  </div>
                </div>
              </div>

              {/* Editable Schedule Grid */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-slate-900">
                    Working Paper Schedule — {activeClientName} ({activeClientCode}) · {applicability.yearLabel} ·{' '}
                    <span className="font-mono text-[#881337]">{draft.versionTag || activeResolvedVersion.versionTag}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="px-3 py-1 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Line Item
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                      <tr>
                        <th className="p-2.5 w-10">#</th>
                        <th className="p-2.5 min-w-[210px]">Particulars *</th>
                        <th className="p-2.5 w-24">Sch Ref</th>
                        <th className="p-2.5 text-right w-32">Current Year (₹)</th>
                        <th className="p-2.5 text-right w-32">Prev Year (₹)</th>
                        <th className="p-2.5 text-right w-28">Variance</th>
                        <th className="p-2.5 w-32">Act / Sec Ref</th>
                        <th className="p-2.5 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {draft.rows.map((row) => {
                        const diffVal = (Number(row.cyAmount) || 0) - (Number(row.pyAmount) || 0);
                        return (
                          <tr key={row.id}>
                            <td className="p-2 text-center font-mono text-slate-500">{row.slNo}</td>
                            <td className="p-2">
                              <input
                                value={row.particulars}
                                onChange={(e) => handleRowChange(row.id, { particulars: e.target.value })}
                                placeholder="Schedule line particulars..."
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-slate-900"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                value={row.scheduleRef}
                                onChange={(e) => handleRowChange(row.id, { scheduleRef: e.target.value })}
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono text-[11px]"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                value={row.cyAmount}
                                onChange={(e) =>
                                  handleRowChange(row.id, { cyAmount: Number(e.target.value) || 0 })
                                }
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right font-mono tabular-nums"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                value={row.pyAmount}
                                onChange={(e) =>
                                  handleRowChange(row.id, { pyAmount: Number(e.target.value) || 0 })
                                }
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-right font-mono tabular-nums"
                              />
                            </td>
                            <td
                              className={`p-2 text-right font-mono tabular-nums font-semibold ${
                                diffVal >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {diffVal >= 0 ? '+' : ''}
                              {diffVal.toLocaleString('en-IN')}
                            </td>
                            <td className="p-2">
                              <input
                                value={row.taxActRef || ''}
                                onChange={(e) => handleRowChange(row.id, { taxActRef: e.target.value })}
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono text-[11px]"
                              />
                            </td>
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row.id)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200">
                      <tr>
                        <td colSpan={3} className="p-2.5 text-right uppercase text-[11px]">
                          Schedule Totals / Summary
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums text-[#881337]">
                          {money(totals.cyTotal)}
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums">{money(totals.pyTotal)}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums">
                          {totals.variance >= 0 ? '+' : ''}
                          {totals.variance.toLocaleString('en-IN')} ({totals.variancePct.toFixed(1)}%)
                        </td>
                        <td colSpan={2} className="p-2.5 text-[11px]">
                          {totals.isValid ? (
                            <span className="text-emerald-700 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Validated
                            </span>
                          ) : (
                            <span className="text-rose-600">{totals.emptyParticulars} blank row(s)</span>
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Sign-Off, Document Reference & Save Workflow */}
                <div className="p-4 border-t border-slate-200 space-y-3 text-xs bg-slate-50/70">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">Prepared By</span>
                      <input
                        value={draft.preparedBy}
                        onChange={(e) => setDraft({ ...draft, preparedBy: e.target.value })}
                        className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">Checked / Reviewed By</span>
                      <input
                        value={draft.checkedBy}
                        onChange={(e) => setDraft({ ...draft, checkedBy: e.target.value })}
                        className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">Partner Approved By</span>
                      <input
                        value={draft.approvedBy}
                        onChange={(e) => setDraft({ ...draft, approvedBy: e.target.value })}
                        className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">Supporting Doc / UDIN Ref</span>
                      <input
                        value={draft.supportingDocRef}
                        onChange={(e) => setDraft({ ...draft, supportingDocRef: e.target.value })}
                        placeholder="e.g. Vault Ref / UDIN"
                        className="px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <History className="w-3.5 h-3.5" />
                      <span>{draft.revisionHistory?.[0]?.summary || 'Ready to save draft'}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveWorkingPaper('Draft')}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5" /> Save Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveWorkingPaper('Checked')}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" /> Mark Checked
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveWorkingPaper('Approved')}
                        className="px-3.5 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> Partner Approve
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
