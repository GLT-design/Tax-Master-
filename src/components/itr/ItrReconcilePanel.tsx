import React, { useState } from 'react';
import { CanonicalItrReturnRecord, FieldProvenanceSource } from '../../types';
import { resolveReconciliationItem } from '../../utils/itrPrefillPipeline';
import { CheckCircle2, AlertTriangle } from 'lucide-react';

interface ItrReconcilePanelProps {
  record: CanonicalItrReturnRecord;
  actor: string;
  onUpdateRecord: (next: CanonicalItrReturnRecord, msg?: string) => void;
}

export const ItrReconcilePanel: React.FC<ItrReconcilePanelProps> = ({
  record,
  actor,
  onUpdateRecord,
}) => {
  const [draftReasons, setDraftReasons] = useState<Record<string, string>>({});
  const [draftSources, setDraftSources] = useState<Record<string, FieldProvenanceSource>>({});
  const [draftCustomVals, setDraftCustomVals] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState('');

  const items = record.reconciliationItems || [];
  const unresolvedCount = items.filter((i) => i.varianceAmount > 0 && !i.resolutionReason).length;

  const handleResolve = (itemId: string) => {
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    const src = draftSources[itemId] || item.selectedSource || 'ais';
    const rawVal =
      draftCustomVals[itemId] !== undefined
        ? Number(draftCustomVals[itemId])
        : src === 'portal_prefill'
        ? item.prefillValue
        : src === 'ais'
        ? item.aisValue
        : src === 'form_26as'
        ? item.form26AsValue
        : item.booksValue;

    const reason = draftReasons[itemId] || '';
    const res = resolveReconciliationItem({
      record,
      itemId,
      selectedSource: src,
      resolvedValue: rawVal,
      reason,
      actor,
    });
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setErrorMsg('');
    onUpdateRecord(res.nextRecord, `Resolved reconciliation on ${item.label} (${src})`);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-[#0f2145] dark:text-slate-100">
            Reconciliation: Prefill vs AIS vs Form 26AS vs Books
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {items.length} comparative lines · {unresolvedCount} pending resolution(s) · Mandatory reason logged to audit trail
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="py-2 px-3">Head / Item</th>
              <th className="py-2 px-3 text-right">Prefill</th>
              <th className="py-2 px-3 text-right">AIS</th>
              <th className="py-2 px-3 text-right">26AS</th>
              <th className="py-2 px-3 text-right">Books</th>
              <th className="py-2 px-3 text-right">Variance</th>
              <th className="py-2 px-3">Likely Cause &amp; Reviewer Resolution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {items.map((item) => {
              const selectedSrc = draftSources[item.id] || item.selectedSource || 'ais';
              return (
                <tr key={item.id} className="align-top">
                  <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                    <div>{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.category}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    ₹ {Number(item.prefillValue || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    ₹ {Number(item.aisValue || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    ₹ {Number(item.form26AsValue || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    ₹ {Number(item.booksValue || 0).toLocaleString('en-IN')}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                      item.varianceAmount > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    ₹ {item.varianceAmount.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 space-y-2 min-w-[300px]">
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">{item.likelyCause}</div>
                    {item.resolutionReason ? (
                      <div className="text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          Resolved ({item.selectedSource} = ₹ {Number(item.resolvedValue || 0).toLocaleString('en-IN')}): {item.resolutionReason}
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          value={selectedSrc}
                          onChange={(e) =>
                            setDraftSources((p) => ({
                              ...p,
                              [item.id]: e.target.value as FieldProvenanceSource,
                            }))
                          }
                          className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white dark:bg-slate-800"
                        >
                          <option value="portal_prefill">Stand: Prefill</option>
                          <option value="ais">Stand: AIS</option>
                          <option value="form_26as">Stand: Form 26AS</option>
                          <option value="books">Stand: Books</option>
                        </select>
                        <input
                          type="text"
                          value={draftReasons[item.id] || ''}
                          onChange={(e) =>
                            setDraftReasons((p) => ({ ...p, [item.id]: e.target.value }))
                          }
                          placeholder="Mandatory resolution reason..."
                          className="flex-1 min-w-[140px] border border-slate-300 rounded px-2 py-1 text-[11px] bg-white dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => handleResolve(item.id)}
                          className="px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-bold hover:bg-[#162d59] cursor-pointer whitespace-nowrap"
                        >
                          Accept Value
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
