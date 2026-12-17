import React, { useState } from 'react';
import {
  CanonicalItrFormId,
  CanonicalItrReturnRecord,
  GapRegisterItem,
  UploadedOfficialSchemaPack,
} from '../../types';
import {
  CanonicalComputedTaxSummary,
  evaluateReturnValidationRules,
  getValidationCoverageReport,
} from '../../utils/cbdtValidationRules';
import { computeSha256Hex } from '../../utils/itrPrefillPipeline';
import { mergeGapRegister } from '../../utils/statutoryGapRegister';
import { AlertTriangle, CheckCircle2, ShieldAlert, Upload, X } from 'lucide-react';

interface ItrGapAndRulesModalProps {
  open: boolean;
  initialTab?: 'rules' | 'gaps' | 'audit';
  record: CanonicalItrReturnRecord;
  computed: CanonicalComputedTaxSummary;
  gapRegister?: GapRegisterItem[];
  uploadedSchemas?: Record<string, UploadedOfficialSchemaPack>;
  onClose: () => void;
  onUploadSchemaPack: (pack: UploadedOfficialSchemaPack) => void;
  onRegisterUploadedFile?: (payload: {
    fileName: string;
    mimeType?: string;
    bytes: Uint8Array;
    sha256Hash?: string;
    sourceUploader: string;
  }) => void;
}

export const ItrGapAndRulesModal: React.FC<ItrGapAndRulesModalProps> = ({
  open,
  initialTab = 'rules',
  record,
  computed,
  gapRegister,
  uploadedSchemas,
  onClose,
  onUploadSchemaPack,
  onRegisterUploadedFile,
}) => {
  const [tab, setTab] = useState<'rules' | 'gaps' | 'audit'>(initialTab);
  const [catFilter, setCatFilter] = useState<'ALL' | 'A' | 'B' | 'D'>('ALL');
  const [schemaForm, setSchemaForm] = useState<CanonicalItrFormId>(record.formType);
  const [schemaUploadError, setSchemaUploadError] = useState('');

  if (!open) return null;

  const evalResult = evaluateReturnValidationRules(record, computed);
  const coverage = getValidationCoverageReport(record.formType);
  const mergedGaps = mergeGapRegister(gapRegister);

  const visibleFindings =
    catFilter === 'ALL'
      ? evalResult.findings
      : evalResult.findings.filter((f) => f.category === catFilter);

  const handleSchemaUpload = async (file: File) => {
    setSchemaUploadError('');
    try {
      const buf = await file.arrayBuffer();
      const sha = await computeSha256Hex(buf);
      const parsed = JSON.parse(new TextDecoder().decode(buf));
      const defs = Object.keys(parsed.definitions || parsed.$defs || {}).length;
      const topProps = Object.keys(parsed.properties || {}).length;
      const pack: UploadedOfficialSchemaPack = {
        id: `${schemaForm}|${record.ay}`,
        formType: schemaForm,
        ay: record.ay,
        schemaVersion: String(parsed.version || parsed.SchemaVer || 'Uploaded-CBDT'),
        fileName: file.name,
        sha256: sha,
        uploadedAt: new Date().toISOString(),
        topLevelSectionCount: topProps,
        definitionCount: defs,
        schemaJson: parsed,
      };
      onUploadSchemaPack(pack);
      onRegisterUploadedFile?.({
        fileName: file.name,
        mimeType: file.type || 'application/json',
        bytes: new Uint8Array(buf),
        sha256Hash: sha,
        sourceUploader: `ITR Official Schema Upload (${schemaForm})`,
      });
    } catch (e: any) {
      setSchemaUploadError(e?.message || 'Uploaded file is not a valid Draft-04 JSON Schema.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-5xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-[#0f2145] dark:text-slate-100">
              Validation Rules, Gap Register &amp; Official Schema Repository ({record.formType})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Category A blocks JSON download · Category B warns 139(9) defect · Category D warns disallowance
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit text-xs">
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${tab === 'rules' ? 'bg-white dark:bg-slate-900 text-[#0f2145] dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'}`}
          >
            Validation Rules &amp; Coverage ({evalResult.findings.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('gaps')}
            className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${tab === 'gaps' ? 'bg-white dark:bg-slate-900 text-[#0f2145] dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'}`}
          >
            Gap Register &amp; Official Schema Upload ({mergedGaps.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${tab === 'audit' ? 'bg-white dark:bg-slate-900 text-[#0f2145] dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'}`}
          >
            Prefill Override Audit ({record.fieldOverrideAudit.length})
          </button>
        </div>

        {tab === 'rules' && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-1">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                CBDT Validation Coverage Report — {record.formType} ({coverage.validationPdfPages} PDF pages)
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                <span>Cataloged Rules: {coverage.totalCatalogedRules}</span>
                <span className="mx-1.5">·</span>
                <span>Offline Executable: {coverage.offlineExecutableCount} (Cat A: {coverage.categoryACount}, Cat B: {coverage.categoryBCount}, Cat D: {coverage.categoryDCount})</span>
                <span className="mx-1.5">·</span>
                <span>Portal-Only Gaps: {coverage.portalOnlyGapCount}</span>
              </div>
              <div className="text-[11px] text-slate-500">{coverage.coverageNote}</div>
            </div>

            <div className="flex items-center gap-1.5">
              {(['ALL', 'A', 'B', 'D'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                    catFilter === cat
                      ? 'bg-[#881337] text-white border-[#881337]'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {cat === 'ALL' ? 'All Triggered' : `Category ${cat}`}
                </button>
              ))}
            </div>

            {visibleFindings.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-emerald-200 bg-emerald-50/40 text-emerald-900 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>Zero triggered rule violations in this category.</span>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {visibleFindings.map((f) => (
                  <div key={f.ruleId} className="p-3 flex items-start justify-between gap-3 bg-white dark:bg-slate-900">
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        <span className={f.category === 'A' ? 'text-rose-700' : f.category === 'B' ? 'text-amber-700' : 'text-slate-700'}>
                          [Category {f.category}]
                        </span>{' '}
                        {f.ruleId} · {f.schedule} — {f.scenario}
                      </div>
                      <div className="text-slate-700 dark:text-slate-300">{f.message}</div>
                      <div className="text-[11px] text-slate-500">
                        {f.consequence} · Source: {f.sourcePage}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'gaps' && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  Attach Official CBDT Draft-04 JSON Schema Pack
                </div>
                <div className="text-[11px] text-slate-500">
                  Upload any official CBDT .json schema file (e.g., ITR-6 66 sections / 295 $defs) to switch validation from Baseline to Official Schema.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={schemaForm}
                  onChange={(e) => setSchemaForm(e.target.value as CanonicalItrFormId)}
                  className="border border-slate-300 rounded px-2 py-1.5 text-xs bg-white dark:bg-slate-800"
                >
                  {(['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6', 'ITR-7', 'ITR-U'] as CanonicalItrFormId[]).map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Schema JSON</span>
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleSchemaUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            {schemaUploadError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>{schemaUploadError}</span>
              </div>
            )}

            {uploadedSchemas && Object.values(uploadedSchemas).length > 0 && (
              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-1">
                <div className="font-bold text-emerald-900">Loaded Official Schema Packs:</div>
                {Object.values(uploadedSchemas).map((p) => (
                  <div key={p.id} className="text-[11px] font-mono text-emerald-800">
                    {p.formType} AY {p.ay} ({p.schemaVersion}) · {p.fileName} · {p.topLevelSectionCount} root props / {p.definitionCount} $defs · SHA {p.sha256.slice(0, 12)}
                  </div>
                ))}
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {mergedGaps.map((g) => (
                <div key={g.id} className="p-3 space-y-1 bg-white dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {g.id} · {g.title}
                    </div>
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        g.status === 'USER_VERIFIED'
                          ? 'text-emerald-700'
                          : g.status === 'PROVISIONAL'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {g.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    Scope: {g.formScope} · {g.whyItMatters}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Safe Behaviour: {g.currentSafeBehavior}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-2 text-xs">
            {record.fieldOverrideAudit.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-slate-200 text-slate-500">
                No manual edits or portal prefill overrides recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {record.fieldOverrideAudit.map((a) => (
                  <div key={a.id} className="p-2.5 flex flex-wrap justify-between gap-2 bg-white dark:bg-slate-900">
                    <div>
                      <span className="font-mono font-bold text-slate-800">{a.path}</span>:{' '}
                      <span className="text-slate-500">{String(a.previousValue)}</span> →{' '}
                      <span className="font-semibold text-[#881337]">{String(a.newValue)}</span>{' '}
                      <span className="text-slate-600">({a.reason})</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {a.actor} · {new Date(a.timestamp).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
