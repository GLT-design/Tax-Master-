import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CopyCheck,
  Database,
  Edit3,
  History,
  Plus,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  GovernanceMasterCategory,
  GovernanceMasterRecord,
  GovernanceMasterVersionEntry,
} from '../../types';
import { isAdminUser } from '../../utils/accessGovernanceEngine';
import { MASTER_SECTION_DATABASE, uid } from '../../utils/tds';
import { CENTRAL_REPO_SUBFOLDERS } from '../../utils/documentRepositoryEngine';
import { EnterpriseColumn, EnterpriseDataTable } from '../shared/EnterpriseDataTable';

export const ALL_GOVERNANCE_MASTER_CATEGORIES: Array<{
  category: GovernanceMasterCategory;
  group: 'Core Entities' | 'Financial & Ledger' | 'Tax & Compliance' | 'Operations & Comms';
  description: string;
}> = [
  { category: 'Client Master Reference', group: 'Core Entities', description: 'Canonical client codes, PAN/TAN/GSTIN 1:1 link & constitution classifications.' },
  { category: 'Employee Master', group: 'Core Entities', description: 'Client payroll employees synced with 24Q, EPF, ESI & PT registers.' },
  { category: 'Staff and User Master', group: 'Core Entities', description: 'CA Partners, Managers, Team Leaders & Articles with RBAC & client scope.' },
  { category: 'Deductor Master', group: 'Core Entities', description: 'TDS/TCS deductor TAN profiles linked 1:1 with Client Master.' },
  { category: 'GST Registration Master', group: 'Core Entities', description: 'Multi-state GSTINs, composition/regular statuses & branch mapping.' },
  { category: 'PAN/TAN Master', group: 'Core Entities', description: 'Verified PAN & TAN directory across deductees, vendors & clients.' },
  { category: 'Bank Master', group: 'Financial & Ledger', description: 'IFSC/bank master directory & masked refund/payment accounts.' },
  { category: 'Branch Master', group: 'Financial & Ledger', description: 'Practice office branches & client multi-state business units.' },
  { category: 'Vendor Master', group: 'Financial & Ledger', description: 'TDS deductee/vendor master with MSME 43B(h) & 194C/194J defaults.' },
  { category: 'Customer Master', group: 'Financial & Ledger', description: 'GST B2B/Export customer master with place-of-supply defaults.' },
  { category: 'Ledger Master', group: 'Financial & Ledger', description: 'Statutory ledger chart of accounts across Entity frameworks.' },
  { category: 'Account Group Master', group: 'Financial & Ledger', description: 'Schedule III, LLP, Partnership & Trust account head groupings.' },
  { category: 'Tax Section Master', group: 'Tax & Compliance', description: 'Income-tax Act 1961 & Act 2025 (Sec 392/393) TDS/TCS rates & thresholds.' },
  { category: 'Statutory Form Master', group: 'Tax & Compliance', description: 'Official return & statement schemas: Forms 138/140/144/143, 24Q–27EQ, Form 168 (Sec 510/Rule 245) & 26AS.' },
  { category: 'Financial Year / Tax Year Master', group: 'Tax & Compliance', description: 'FY/AY (Act 1961) & unified Tax Year (Act 2025, TY 2026-27+) calendar mapping.' },
  { category: 'Compliance Calendar', group: 'Tax & Compliance', description: 'Statutory due dates, CBDT/CBIC extensions & notification tracking.' },
  { category: 'Document Category Master', group: 'Operations & Comms', description: '18 statutory subfolders + Admin custom repository folders.' },
  { category: 'Email and Communication Templates', group: 'Operations & Comms', description: 'Approval-gated client follow-up, missing doc & SLA notice templates.' },
  { category: 'Workflow Master', group: 'Operations & Comms', description: '14-stage assignment lifecycle, SLA escalation L1–L4 & Partner gates.' },
  { category: 'Reporting Master', group: 'Operations & Comms', description: 'Comparative Schedule III, LLP, Partnership, Trust & MIS export templates.' },
];

export function buildDerivedBaselineMasterRecords(
  state: AppState,
  category: GovernanceMasterCategory
): GovernanceMasterRecord[] {
  const now = new Date().toISOString();
  const baseMeta = (subLabel: string, code: string, name: string, taxOrStatutoryCode?: string): GovernanceMasterRecord => ({
    id: `derived-${category}-${code}`,
    category,
    code,
    name,
    subLabel,
    taxOrStatutoryCode,
    status: 'Active',
    approvedBy: 'System Baseline',
    approvedAt: now,
    version: 1,
    versionHistory: [
      {
        version: 1,
        changedBy: 'System Baseline',
        changedAt: now,
        action: 'Created',
        note: 'Derived live from synced TaxMaster state',
      },
    ],
    updatedBy: 'System Sync',
    updatedAt: now,
  });

  switch (category) {
    case 'Client Master Reference':
      return (state.clients || []).slice(0, 60).map((c) =>
        baseMeta(`${c.constitutionSubtype || c.constitution} · ${c.lifecycleStatus || 'Active'}`, c.code, c.name, c.pan)
      );
    case 'Employee Master':
      return (state.payrollEmployees || []).slice(0, 60).map((e) =>
        baseMeta(`${e.department || 'Staff'} · Client ${e.code}`, e.empCode || e.id, e.fullName, e.pan)
      );
    case 'Staff and User Master':
      return (state.appUsers || []).map((u) =>
        baseMeta(`${u.designation || u.role} · ${u.roleCategory || u.role}`, u.username || u.id, u.name, u.email)
      );
    case 'Deductor Master':
      return (state.deductors || []).map((d) =>
        baseMeta(`${d.short || d.code} · ${d.email || d.address || 'Deductor'}`, d.code, d.name, d.tan)
      );
    case 'GST Registration Master':
      return (state.gstRegistrations || []).map((g) =>
        baseMeta(`${g.registrationType} · ${g.stateName}`, g.gstin, g.legalName, g.stateCode)
      );
    case 'PAN/TAN Master':
      return (state.clients || []).map((c) =>
        baseMeta(`Client ${c.code}`, c.pan || c.code, c.name, c.tan)
      );
    case 'Bank Master':
      return (state.bankAccounts || []).map((b) =>
        baseMeta(`${b.accountType} · ${b.code}`, b.ifscCode || b.id, b.bankName, b.accountNumber ? `****${b.accountNumber.slice(-4)}` : '')
      );
    case 'Branch Master':
      return (state.gstBranches || []).map((br) =>
        baseMeta(`State ${br.stateCode} · Client ${br.code}`, br.id, br.branchName, br.gstin)
      );
    case 'Vendor Master':
      return (state.msmeEntries || []).map((m) =>
        baseMeta(`${m.enterpriseType} MSME · Client ${m.code}`, m.udyamNo || m.id, m.vendorName, 'Sec 43B(h)')
      );
    case 'Customer Master':
      return (state.gstParties || []).map((p) =>
        baseMeta(`${p.partyType} · ${p.stateName}`, p.gstin || p.id, p.legalName, p.pan)
      );
    case 'Ledger Master':
      return (state.ledgerAccounts || []).slice(0, 60).map((l) =>
        baseMeta(`Group ${l.groupId} · ${l.nature}`, l.id, l.name, l.nature)
      );
    case 'Account Group Master':
      return (state.accountGroups || []).map((g) =>
        baseMeta(`${g.nature} · ${g.scheduleIIIHead}`, g.code || g.id, g.name, g.scheduleIIIHead)
      );
    case 'Tax Section Master':
      return MASTER_SECTION_DATABASE.slice(0, 40).map((s) =>
        baseMeta(`Rate ${s.defaultRate}% · Threshold ${s.threshold || 'Statutory'}`, s.oldCode, s.paymentNature, s.newCode)
      );
    case 'Statutory Form Master':
      return [
        baseMeta('Income-tax Act, 2025 (TY 2026-27+) · Salary TDS Statement', 'FORM-138', 'Form 138 (Quarterly Salary TDS Statement)', 'Act 2025'),
        baseMeta('Income-tax Act, 2025 (TY 2026-27+) · Non-Salary Resident TDS', 'FORM-140', 'Form 140 (Quarterly Domestic Non-Salary TDS)', 'Act 2025'),
        baseMeta('Income-tax Act, 2025 (TY 2026-27+) · Non-Resident Payments TDS', 'FORM-144', 'Form 144 (Quarterly Non-Resident TDS Statement)', 'Act 2025'),
        baseMeta('Income-tax Act, 2025 (TY 2026-27+) · TCS Return', 'FORM-143', 'Form 143 (Quarterly Tax Collected at Source Statement)', 'Act 2025'),
        baseMeta('Income-tax Act, 2025 (TY 2026-27+) · Annual Information Statement', 'FORM-168', 'Form 168 (Annual Information Statement · Sec 510 & Rule 245)', 'Sec 510 / Rule 245'),
        baseMeta('Legacy Act, 1961 (≤ AY 2026-27) · Quarterly TDS/TCS', '24Q-26Q-27Q-27EQ', 'Forms 24Q, 26Q, 27Q & 27EQ (Legacy Periods)', 'Act 1961'),
        baseMeta('Legacy Act, 1961 (≤ AY 2026-27) · Annual Tax Credit', 'FORM-26AS', 'Form 26AS (Annual Tax Statement)', 'Sec 203AA / Rule 31AB'),
      ];
    case 'Financial Year / Tax Year Master':
      return [
        baseMeta('Income-tax Act, 2025 Regime · Effective 01-Apr-2026', 'TY-2026-27', 'Tax Year 2026-27 (Unified TY Regime)', 'Act 2025'),
        baseMeta('Income-tax Act, 1961 Regime · AY 2026-27', 'FY-2025-26', 'Financial Year 2025-26 / AY 2026-27', 'Act 1961'),
        baseMeta('Income-tax Act, 1961 Regime · AY 2025-26', 'FY-2024-25', 'Financial Year 2024-25 / AY 2025-26', 'Act 1961'),
      ];
    case 'Compliance Calendar':
      return (state.dueDateCalendar || []).slice(0, 60).map((d) =>
        baseMeta(`${d.suite} · ${d.quarterOrPeriod} · Due ${d.extendedDueDate || d.statutoryDueDate}`, d.id, `${d.returnType} (${d.fy})`, d.notificationRef || 'Statutory')
      );
    case 'Document Category Master':
      return CENTRAL_REPO_SUBFOLDERS.map((sf) =>
        baseMeta(`${sf.defaultSuite} · ${sf.hasFySubfolders ? 'FY Partitioned' : 'Permanent'}`, sf.code, sf.name, sf.fullLabel)
      );
    case 'Email and Communication Templates':
      return [
        baseMeta('Approval-Gated Client Reminder · Missing Documents', 'TPL-MISSING-DOC', 'Missing Statutory Records Follow-up Email', 'Partner Approval Required'),
        baseMeta('Approval-Gated Client Reminder · Return Sign-Off', 'TPL-FILING-SIGN', 'Draft Computation & Return Verification Request', 'Partner Approval Required'),
        baseMeta('Approval-Gated Client Reminder · Challan Deposit', 'TPL-CHALLAN-PAY', 'Tax Challan Payment Consent & Deposit Reminder', 'Partner Approval Required'),
      ];
    case 'Workflow Master':
      return [
        baseMeta('14-Status Assignment Lifecycle · Zero Untracked Work', 'WF-PM-14', 'AI Practice Manager 14-Stage Workflow & L1–L4 Escalations', 'P0–P3 SLA'),
        baseMeta('Approval Gate · Return Filing / Challan / DSC / Legal Reply', 'WF-GATE-01', 'Mandatory Human Partner/Admin Authorisation Gate', 'Zero Auto-Submit'),
      ];
    case 'Reporting Master':
      return [
        baseMeta('Companies Act 2013 · CY vs PY + SOCIE', 'RPT-SCH-III', 'Schedule III Company Financial Statements (5-Sheet Workbook)', 'Companies'),
        baseMeta('ICAI LLP Format · CY vs PY + Partner Capital/Current', 'RPT-LLP-FS', 'LLP Statement of Account & Solvency Pack', 'LLP'),
        baseMeta('Non-Corporate Format · Partner Capital & Form 3CD Ready', 'RPT-PARTNER-FS', 'Partnership / Proprietorship Financial Statements', 'Firm / Prop'),
        baseMeta('Trust / Society · Corpus, Receipts & Payments, Form 10B/10BB', 'RPT-TRUST-FS', 'Charitable Trust / Society Financial Statements', 'Sec 12AB'),
      ];
    default:
      return [];
  }
}

interface MasterDataGovernanceWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  onUpdateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const MasterDataGovernanceWorkspace: React.FC<MasterDataGovernanceWorkspaceProps> = ({
  state,
  currentUser,
  onUpdateState,
  onNotify,
}) => {
  const isAdmin = isAdminUser(currentUser);
  const actorName = currentUser?.name || 'Practice Operator';
  const [selectedCategory, setSelectedCategory] = useState<GovernanceMasterCategory>('Statutory Form Master');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showEditor, setShowEditor] = useState(false);
  const [editingRecord, setEditingRecord] = useState<GovernanceMasterRecord | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formSubLabel, setFormSubLabel] = useState('');
  const [formStatCode, setFormStatCode] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const storedRecords = useMemo(() => state.masterDataRecords || [], [state.masterDataRecords]);

  const countsByCategory = useMemo(() => {
    const map = new Map<GovernanceMasterCategory, number>();
    ALL_GOVERNANCE_MASTER_CATEGORIES.forEach((c) => {
      const custom = storedRecords.filter((r) => r.category === c.category);
      const derived = buildDerivedBaselineMasterRecords(state, c.category);
      const customCodes = new Set(custom.map((r) => r.code.toUpperCase()));
      const mergedCount = custom.length + derived.filter((d) => !customCodes.has(d.code.toUpperCase())).length;
      map.set(c.category, mergedCount);
    });
    return map;
  }, [storedRecords, state]);

  const activeCategoryMeta = useMemo(
    () =>
      ALL_GOVERNANCE_MASTER_CATEGORIES.find((c) => c.category === selectedCategory) ||
      ALL_GOVERNANCE_MASTER_CATEGORIES[0],
    [selectedCategory]
  );

  const tableRows = useMemo(() => {
    const custom = storedRecords.filter((r) => r.category === selectedCategory);
    const customCodes = new Set(custom.map((r) => r.code.toUpperCase()));
    const derived = buildDerivedBaselineMasterRecords(state, selectedCategory).filter(
      (d) => !customCodes.has(d.code.toUpperCase())
    );
    const merged = [...custom, ...derived];
    return merged.filter((r) => (statusFilter === 'ALL' ? true : r.status === statusFilter));
  }, [storedRecords, state, selectedCategory, statusFilter]);

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormCode('');
    setFormName('');
    setFormSubLabel('');
    setFormStatCode('');
    setFormNote('');
    setFormError('');
    setShowEditor(true);
  };

  const openEditModal = (rec: GovernanceMasterRecord) => {
    setEditingRecord(rec);
    setFormCode(rec.code);
    setFormName(rec.name);
    setFormSubLabel(rec.subLabel || '');
    setFormStatCode(rec.taxOrStatutoryCode || '');
    setFormNote('');
    setFormError('');
    setShowEditor(true);
  };

  const handleSaveRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = formCode.trim().toUpperCase();
    const cleanName = formName.trim();
    if (!cleanCode || !cleanName) {
      setFormError('Master Code and Display Name are mandatory.');
      return;
    }

    const dup = tableRows.find(
      (r) =>
        r.id !== editingRecord?.id &&
        (r.code.toUpperCase() === cleanCode || r.name.toLowerCase() === cleanName.toLowerCase())
    );
    if (dup) {
      setFormError(`Duplicate detected in ${selectedCategory}: ${dup.code} (${dup.name}).`);
      return;
    }

    const now = new Date().toISOString();
    const isStoredEdit = editingRecord && !editingRecord.id.startsWith('derived-');

    const nextEntry: GovernanceMasterRecord = {
      id: isStoredEdit && editingRecord ? editingRecord.id : `gm-${uid()}`,
      category: selectedCategory,
      code: cleanCode,
      name: cleanName,
      subLabel: formSubLabel.trim(),
      taxOrStatutoryCode: formStatCode.trim(),
      status: isAdmin ? 'Active' : 'Pending Approval',
      approvedBy: isAdmin ? actorName : editingRecord?.approvedBy,
      approvedAt: isAdmin ? now : editingRecord?.approvedAt,
      version: editingRecord ? editingRecord.version + 1 : 1,
      versionHistory: [
        {
          version: editingRecord ? editingRecord.version + 1 : 1,
          changedBy: actorName,
          changedAt: now,
          action: editingRecord ? ('Updated' as const) : ('Created' as const),
          note: formNote.trim() || (isAdmin ? 'Approved & published by Admin' : 'Submitted for Admin approval'),
        },
        ...(editingRecord?.versionHistory || []),
      ].slice(0, 40),
      updatedBy: actorName,
      updatedAt: now,
    };

    onUpdateState((prev) => {
      const list = prev.masterDataRecords || [];
      const exists = list.some((r) => r.id === nextEntry.id);
      return {
        ...prev,
        masterDataRecords: exists
          ? list.map((r) => (r.id === nextEntry.id ? nextEntry : r))
          : [nextEntry, ...list],
      };
    }, `${editingRecord ? 'Updated' : 'Created'} ${selectedCategory} record ${cleanCode}`);

    onNotify?.(
      `${cleanCode} (${cleanName}) saved to ${selectedCategory} (v${nextEntry.version}).`,
      'success'
    );
    setShowEditor(false);
  };

  const handleToggleStatus = (rec: GovernanceMasterRecord, action: 'Approved' | 'Deactivated' | 'Restored') => {
    if (!isAdmin) {
      onNotify?.('Only Practice Admin / Partner can approve, deactivate, or restore governance masters.', 'warning');
      return;
    }
    const now = new Date().toISOString();
    const nextStatus: GovernanceMasterRecord['status'] =
      action === 'Deactivated' ? 'Inactive' : 'Active';
    const nextVer = rec.version + 1;
    const histEntry: GovernanceMasterVersionEntry = {
      version: nextVer,
      changedBy: actorName,
      changedAt: now,
      action,
      note: `${action} by ${actorName}`,
    };

    const updated: GovernanceMasterRecord = {
      ...rec,
      id: rec.id.startsWith('derived-') ? `gm-${uid()}` : rec.id,
      status: nextStatus,
      approvedBy: action === 'Approved' ? actorName : rec.approvedBy,
      approvedAt: action === 'Approved' ? now : rec.approvedAt,
      version: nextVer,
      versionHistory: [histEntry, ...(rec.versionHistory || [])].slice(0, 40),
      updatedBy: actorName,
      updatedAt: now,
    };

    onUpdateState((prev) => {
      const list = prev.masterDataRecords || [];
      const exists = list.some((r) => r.id === updated.id || (r.category === updated.category && r.code === updated.code));
      return {
        ...prev,
        masterDataRecords: exists
          ? list.map((r) => (r.id === updated.id || (r.category === updated.category && r.code === updated.code) ? updated : r))
          : [updated, ...list],
      };
    }, `${action} ${rec.category}: ${rec.code}`);

    onNotify?.(`${rec.code} marked ${nextStatus} (v${nextVer}).`, 'success');
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const items: any[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.records) ? parsed.records : [];
      if (items.length === 0) {
        onNotify?.('No array records found inside uploaded JSON.', 'warning');
        return;
      }
      const existingCodes = new Set(tableRows.map((r) => r.code.toUpperCase()));
      const now = new Date().toISOString();
      const toAdd: GovernanceMasterRecord[] = [];
      let skipped = 0;

      for (const item of items) {
        const code = String(item.code || item.id || '').trim().toUpperCase();
        const name = String(item.name || item.title || '').trim();
        if (!code || !name || existingCodes.has(code)) {
          skipped += 1;
          continue;
        }
        existingCodes.add(code);
        toAdd.push({
          id: `gm-${uid()}`,
          category: selectedCategory,
          code,
          name,
          subLabel: String(item.subLabel || item.description || ''),
          taxOrStatutoryCode: String(item.taxOrStatutoryCode || ''),
          status: isAdmin ? 'Active' : 'Pending Approval',
          approvedBy: isAdmin ? actorName : undefined,
          approvedAt: isAdmin ? now : undefined,
          version: 1,
          versionHistory: [
            {
              version: 1,
              changedBy: actorName,
              changedAt: now,
              action: 'Imported',
              note: `Imported from ${file.name}`,
            },
          ],
          updatedBy: actorName,
          updatedAt: now,
        });
      }

      if (toAdd.length > 0) {
        onUpdateState((prev) => ({
          ...prev,
          masterDataRecords: [...toAdd, ...(prev.masterDataRecords || [])],
        }), `Imported ${toAdd.length} record(s) into ${selectedCategory}`);
      }
      onNotify?.(
        `Imported ${toAdd.length} record(s) into ${selectedCategory}${skipped > 0 ? ` (${skipped} duplicate/invalid skipped)` : ''}.`,
        'success'
      );
    } catch (err: any) {
      onNotify?.(`Import failed: ${err?.message || 'Invalid JSON'}`, 'error');
    }
  };

  const columns: EnterpriseColumn<GovernanceMasterRecord>[] = [
    {
      key: 'code',
      label: 'Master Code',
      sortable: true,
      sortValue: (r) => r.code,
      exportValue: (r) => r.code,
      render: (r) => (
        <span className="font-mono font-bold text-[#0f2145]">{r.code}</span>
      ),
    },
    {
      key: 'name',
      label: 'Master Name & Description',
      sortable: true,
      sortValue: (r) => r.name,
      exportValue: (r) => r.name,
      render: (r) => (
        <div>
          <div className="font-bold text-slate-900">{r.name}</div>
          {r.subLabel && <div className="text-[11px] text-slate-500">{r.subLabel}</div>}
        </div>
      ),
    },
    {
      key: 'taxOrStatutoryCode',
      label: 'Statutory / Ref',
      sortable: true,
      sortValue: (r) => r.taxOrStatutoryCode || '',
      exportValue: (r) => r.taxOrStatutoryCode || '',
      render: (r) => (
        <span className="font-mono text-[11px] text-slate-600">{r.taxOrStatutoryCode || '—'}</span>
      ),
    },
    {
      key: 'status',
      label: 'Governance Status',
      sortable: true,
      sortValue: (r) => r.status,
      exportValue: (r) => r.status,
      render: (r) => (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold text-[10.5px] ${
            r.status === 'Active'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : r.status === 'Pending Approval'
              ? 'bg-amber-50 text-amber-800 border border-amber-300'
              : 'bg-slate-100 text-slate-600 border border-slate-300'
          }`}
        >
          {r.status}
        </span>
      ),
    },
    {
      key: 'version',
      label: 'Version',
      sortable: true,
      align: 'center',
      sortValue: (r) => r.version,
      exportValue: (r) => `v${r.version}`,
      render: (r) => <span className="font-mono font-bold text-slate-700">v{r.version}</span>,
    },
    {
      key: 'actions',
      label: 'Governance Actions',
      render: (r) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => openEditModal(r)}
            className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            title="Edit master record (creates version)"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          {isAdmin && r.status === 'Pending Approval' && (
            <button
              type="button"
              onClick={() => handleToggleStatus(r, 'Approved')}
              className="p-1.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
              title="Approve master record"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
          )}
          {isAdmin && r.status !== 'Inactive' && (
            <button
              type="button"
              onClick={() => handleToggleStatus(r, 'Deactivated')}
              className="p-1.5 rounded border border-rose-200 hover:bg-rose-50 text-rose-700 cursor-pointer"
              title="Deactivate (never hard deletes)"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
          {isAdmin && r.status === 'Inactive' && (
            <button
              type="button"
              onClick={() => handleToggleStatus(r, 'Restored')}
              className="p-1.5 rounded border border-sky-200 hover:bg-sky-50 text-sky-700 cursor-pointer"
              title="Restore active master"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const pendingApprovalCount = useMemo(
    () => storedRecords.filter((r) => r.status === 'Pending Approval').length,
    [storedRecords]
  );

  return (
    <div className="space-y-4">
      {/* Masthead */}
      <div className="p-4 rounded-xl bg-white border border-[#DCE3EC] flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0f2145] text-[#d4af37] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-[#0f2145]">
                CENTRALIZED MASTER DATA GOVERNANCE (20 REGISTERS)
              </h2>
              {pendingApprovalCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10.5px] font-bold">
                  {pendingApprovalCount} Pending Approval
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Single governance register across all 20 practice masters with Duplicate Guard, Admin Approval &amp; Immutable Version History
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0f2145] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportJsonFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={openCreateModal}
            className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#173061] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>Add Master Record</span>
          </button>
        </div>
      </div>

      {/* Left 20-Master Navigation + Right Data Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 xl:col-span-3 rounded-xl bg-white border border-[#DCE3EC] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0f2145]">
              20 Governance Masters
            </span>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="px-2 py-1 rounded border border-slate-300 text-[10.5px] font-semibold bg-white"
            >
              <option value="ALL">All Groups</option>
              <option value="Core Entities">Core Entities</option>
              <option value="Financial & Ledger">Financial &amp; Ledger</option>
              <option value="Tax & Compliance">Tax &amp; Compliance</option>
              <option value="Operations & Comms">Operations &amp; Comms</option>
            </select>
          </div>

          <div className="space-y-1 max-h-[540px] overflow-y-auto pr-1">
            {ALL_GOVERNANCE_MASTER_CATEGORIES.filter(
              (c) => groupFilter === 'ALL' || c.group === groupFilter
            ).map((item, idx) => {
              const active = selectedCategory === item.category;
              const cnt = countsByCategory.get(item.category) || 0;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => setSelectedCategory(item.category)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0f2145] text-white font-bold'
                      : 'text-slate-700 hover:bg-slate-100 font-medium'
                  }`}
                >
                  <span className="truncate">
                    <span className={`font-mono mr-1.5 text-[10px] ${active ? 'text-[#d4af37]' : 'text-slate-400'}`}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {item.category}
                  </span>
                  <span className={`font-mono text-[10.5px] shrink-0 ${active ? 'text-[#d4af37]' : 'text-slate-500'}`}>
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 space-y-3">
          <div className="p-3.5 rounded-xl bg-white border border-[#DCE3EC] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#d4af37]" />
                <h3 className="text-sm font-bold text-[#0f2145]">{activeCategoryMeta.category}</h3>
                <span className="text-[10.5px] font-mono text-slate-500">· {activeCategoryMeta.group}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">{activeCategoryMeta.description}</p>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <CopyCheck className="w-3.5 h-3.5 text-emerald-700" />
              <span className="font-semibold text-emerald-800">Duplicate &amp; Audit Guard Active</span>
            </div>
          </div>

          <EnterpriseDataTable
            rows={tableRows}
            columns={columns}
            rowKey={(r) => r.id}
            searchPlaceholder={`Search ${selectedCategory}...`}
            searchText={(r) => `${r.code} ${r.name} ${r.subLabel || ''} ${r.taxOrStatutoryCode || ''}`}
            exportFileName={`TaxMaster_${selectedCategory.replace(/[^A-Za-z0-9]+/g, '_')}`}
            toolbarExtras={
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Pending Approval">Pending Approval</option>
                <option value="Inactive">Inactive</option>
              </select>
            }
            renderExpandedRow={(r) => (
              <div className="space-y-2 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold text-[#0f2145]">
                  <History className="w-3.5 h-3.5 text-[#d4af37]" />
                  <span>Immutable Version History ({(r.versionHistory || []).length})</span>
                </div>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded bg-white">
                  {(r.versionHistory || []).map((v, idx) => (
                    <div key={`${r.id}-v-${idx}`} className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#0f2145]">v{v.version}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="font-semibold">{v.action}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-600">{v.note}</span>
                      </div>
                      <span className="font-mono text-slate-500">
                        {v.changedBy} · {v.changedAt.slice(0, 19).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          />
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRecord}
            className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-xs"
          >
            <div className="bg-[#0f2145] text-white px-4 py-3 flex items-center justify-between border-b border-[#d4af37]/40">
              <div className="font-bold">
                {editingRecord ? `Edit ${selectedCategory} (${editingRecord.code})` : `Add ${selectedCategory}`}
              </div>
              <button type="button" onClick={() => setShowEditor(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {formError && (
                <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Master Code *</label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                    placeholder="e.g., FORM-168"
                    className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Statutory / Ref Code</label>
                  <input
                    type="text"
                    value={formStatCode}
                    onChange={(e) => setFormStatCode(e.target.value)}
                    placeholder="e.g., Sec 510 / Rule 245"
                    className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Display Name / Title *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Canonical master entry name"
                  className="w-full px-3 py-1.5 rounded border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Description / Sub-classification</label>
                <input
                  type="text"
                  value={formSubLabel}
                  onChange={(e) => setFormSubLabel(e.target.value)}
                  placeholder="Applicability, threshold, or governance details"
                  className="w-full px-3 py-1.5 rounded border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Audit Change Note</label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Reason for creation / modification"
                  className="w-full px-3 py-1.5 rounded border border-slate-300"
                />
              </div>

              {!isAdmin && (
                <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900">
                  Submitted changes enter <strong>Pending Approval</strong> until verified by Practice Admin.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="px-3 py-1.5 rounded border border-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  {editingRecord ? 'Save New Version' : 'Create Master Record'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
