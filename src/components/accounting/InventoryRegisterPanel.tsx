import React, { useMemo, useState } from 'react';
import { AppState, InventoryStockItem } from '../../types';
import { money, uid } from '../../utils/tds';
import { useUiFeedback } from '../UiFeedback';
import { Boxes, Info, Plus, Trash2 } from 'lucide-react';

interface InventoryRegisterPanelProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  currentUser: string;
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

export const InventoryRegisterPanel: React.FC<InventoryRegisterPanelProps> = ({
  state,
  activeClient,
  activeFy,
  currentUser,
  onMutateState,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const completionMeta = useMemo(
    () =>
      (state.accountingCompletionMetas || []).find(
        (m) => m.code === activeClient && m.fy === activeFy
      ),
    [state.accountingCompletionMetas, activeClient, activeFy]
  );

  const inventoryEnabled = Boolean(
    completionMeta?.enableInventory ||
      completionMeta?.entityBusinessNature === 'Trading / Retail' ||
      completionMeta?.entityBusinessNature === 'Manufacturing'
  );

  const clientItems = useMemo(
    () =>
      (state.inventoryStockItems || []).filter(
        (it) => (!activeClient || it.code === activeClient) && it.fy === activeFy
      ),
    [state.inventoryStockItems, activeClient, activeFy]
  );

  const [form, setForm] = useState({
    itemCode: '',
    itemName: '',
    hsnCode: '',
    unit: 'PCS',
    openingQty: '0',
    openingRate: '0',
    inwardQty: '0',
    inwardValue: '0',
    outwardQty: '0',
    outwardValue: '0',
    valuationMethod: 'FIFO' as InventoryStockItem['valuationMethod'],
  });

  const handleEnableInventoryOptIn = () => {
    onMutateState((prev) => {
      const existing = (prev.accountingCompletionMetas || []).find(
        (m) => m.code === activeClient && m.fy === activeFy
      );
      const updated = existing
        ? { ...existing, enableInventory: true, updatedAt: new Date().toISOString() }
        : {
            id: `acm-${activeClient}-${activeFy}`,
            code: activeClient,
            fy: activeFy,
            clientSetupComplete: true,
            entityBusinessNature: 'Trading / Retail' as const,
            enableInventory: true,
            fiscalYearStart: `${activeFy.slice(0, 4)}-04-01`,
            fiscalYearEnd: `20${activeFy.slice(5, 7)}-03-31`,
            preparerStaff: currentUser,
            signoffStatus: 'In Progress' as const,
            updatedAt: new Date().toISOString(),
          };
      return {
        ...prev,
        accountingCompletionMetas: [
          updated,
          ...(prev.accountingCompletionMetas || []).filter(
            (m) => !(m.code === activeClient && m.fy === activeFy)
          ),
        ],
      };
    }, `Enabled Inventory Stock Register for ${activeClient}`);
    notify('Inventory Accounting Enabled', 'success', `Client ${activeClient} opted into Stock Register.`);
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.itemName.trim()) {
      notify('Enter Stock Item Name', 'warning');
      return;
    }
    const openingQty = Number(form.openingQty || 0);
    const openingRate = Number(form.openingRate || 0);
    const openingValue = Number((openingQty * openingRate).toFixed(2));
    const inwardQty = Number(form.inwardQty || 0);
    const inwardValue = Number(form.inwardValue || 0);
    const outwardQty = Number(form.outwardQty || 0);
    const outwardValue = Number(form.outwardValue || 0);
    const closingQty = Number((openingQty + inwardQty - outwardQty).toFixed(3));
    const totalPoolQty = openingQty + inwardQty;
    const totalPoolValue = openingValue + inwardValue;
    const avgRate = totalPoolQty > 0 ? totalPoolValue / totalPoolQty : openingRate;
    const closingValue = Number(Math.max(0, closingQty * avgRate).toFixed(2));

    const item: InventoryStockItem = {
      id: `inv-${uid()}`,
      code: activeClient,
      fy: activeFy,
      itemCode: form.itemCode.trim() || `SKU-${uid().slice(-4).toUpperCase()}`,
      itemName: form.itemName.trim(),
      hsnCode: form.hsnCode.trim() || undefined,
      unit: form.unit.trim() || 'PCS',
      openingQty,
      openingRate,
      openingValue,
      inwardQty,
      inwardValue,
      outwardQty,
      outwardValue,
      closingQty,
      closingValue,
      valuationMethod: form.valuationMethod,
      updatedAt: new Date().toISOString(),
    };

    onMutateState(
      (prev) => ({
        ...prev,
        inventoryStockItems: [item, ...(prev.inventoryStockItems || [])],
      }),
      `Added Inventory item "${item.itemName}" for ${activeClient}`
    );
    notify('Stock Item Added', 'success', `${item.itemName} · Closing Qty ${item.closingQty} (${money(item.closingValue)})`);
    setForm({
      itemCode: '',
      itemName: '',
      hsnCode: '',
      unit: 'PCS',
      openingQty: '0',
      openingRate: '0',
      inwardQty: '0',
      inwardValue: '0',
      outwardQty: '0',
      outwardValue: '0',
      valuationMethod: 'FIFO',
    });
  };

  const handleDeleteItem = async (item: InventoryStockItem) => {
    const ok = await confirmAction({
      title: 'Delete Inventory Stock Item?',
      message: `Remove "${item.itemName}" (${item.itemCode}) from FY ${activeFy} stock register?`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    onMutateState(
      (prev) => ({
        ...prev,
        inventoryStockItems: (prev.inventoryStockItems || []).filter((i) => i.id !== item.id),
      }),
      `Removed inventory item ${item.itemName}`
    );
    notify('Stock Item Removed', 'info');
  };

  const totalClosingVal = clientItems.reduce((s, i) => s + (i.closingValue || 0), 0);

  if (!inventoryEnabled) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Conditional Inventory Accounting Disabled for Service / Professional Client
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Client <strong>{activeClient}</strong> is configured as{' '}
              <strong>{completionMeta?.entityBusinessNature || 'Service / Professional'}</strong>. Per CA accounting standards, inventory stock registers are only activated for Trading, Manufacturing, or opt-in goods entities so service books stay clutter-free.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={handleEnableInventoryOptIn}
                className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] cursor-pointer whitespace-nowrap shrink-0"
              >
                Enable Inventory Stock Register for This Client
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Boxes className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
            AS-2 / ICDS-II Inventory Stock Register &amp; Closing Stock Valuation ({activeClient} · FY {activeFy})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Tracks Opening + Inward - Outward quantities, HSN codes, and FIFO / Weighted Average closing stock value.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-mono tabular-nums font-bold text-emerald-800 dark:text-emerald-300">
          Closing Stock Value: {money(totalClosingVal)}
        </div>
      </div>

      {/* Add Stock Item Form */}
      <form
        onSubmit={handleAddItem}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
      >
        <div className="font-bold text-slate-700 dark:text-slate-200">Add / Record Stock Item</div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
          <input
            placeholder="Item Code / SKU"
            value={form.itemCode}
            onChange={(e) => setForm({ ...form, itemCode: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <input
            placeholder="Item Description *"
            value={form.itemName}
            onChange={(e) => setForm({ ...form, itemName: e.target.value })}
            className="md:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <input
            placeholder="HSN Code"
            value={form.hsnCode}
            onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <input
            placeholder="Unit (PCS/KG)"
            value={form.unit}
            onChange={(e) => setForm({ ...form, unit: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <select
            value={form.valuationMethod}
            onChange={(e) => setForm({ ...form, valuationMethod: e.target.value as InventoryStockItem['valuationMethod'] })}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="FIFO">FIFO</option>
            <option value="Weighted Average">Weighted Average</option>
            <option value="Specific Identification">Specific Identification</option>
          </select>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-7 gap-2.5 items-end">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Opening Qty</span>
            <input
              type="number"
              step="0.01"
              value={form.openingQty}
              onChange={(e) => setForm({ ...form, openingQty: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Opening Rate (₹)</span>
            <input
              type="number"
              step="0.01"
              value={form.openingRate}
              onChange={(e) => setForm({ ...form, openingRate: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Inward Qty</span>
            <input
              type="number"
              step="0.01"
              value={form.inwardQty}
              onChange={(e) => setForm({ ...form, inwardQty: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Inward Value (₹)</span>
            <input
              type="number"
              step="0.01"
              value={form.inwardValue}
              onChange={(e) => setForm({ ...form, inwardValue: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Outward Qty</span>
            <input
              type="number"
              step="0.01"
              value={form.outwardQty}
              onChange={(e) => setForm({ ...form, outwardQty: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Outward Value (₹)</span>
            <input
              type="number"
              step="0.01"
              value={form.outwardValue}
              onChange={(e) => setForm({ ...form, outwardValue: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
            />
          </label>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold inline-flex items-center justify-center gap-1 hover:bg-[#091326] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Add Stock Item
          </button>
        </div>
      </form>

      {/* Stock Register Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400">
              <th className="p-2.5">Code / HSN</th>
              <th className="p-2.5">Item Name</th>
              <th className="p-2.5">Method</th>
              <th className="p-2.5 text-right">Opening Qty</th>
              <th className="p-2.5 text-right">Inward Qty</th>
              <th className="p-2.5 text-right">Outward Qty</th>
              <th className="p-2.5 text-right">Closing Qty</th>
              <th className="p-2.5 text-right">Closing Value (₹)</th>
              <th className="p-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {clientItems.map((it) => (
              <tr key={it.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="p-2.5 font-mono text-[11px]">
                  {it.itemCode} {it.hsnCode ? `· ${it.hsnCode}` : ''}
                </td>
                <td className="p-2.5 font-semibold">{it.itemName}</td>
                <td className="p-2.5 text-slate-500">{it.valuationMethod}</td>
                <td className="p-2.5 text-right font-mono tabular-nums">
                  {it.openingQty} {it.unit}
                </td>
                <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{it.inwardQty}
                </td>
                <td className="p-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                  -{it.outwardQty}
                </td>
                <td className="p-2.5 text-right font-mono tabular-nums font-bold">
                  {it.closingQty} {it.unit}
                </td>
                <td className="p-2.5 text-right font-mono tabular-nums font-bold">
                  {money(it.closingValue)}
                </td>
                <td className="p-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(it)}
                    className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer"
                    aria-label="Delete item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {clientItems.length === 0 && (
              <tr>
                <td colSpan={9} className="p-6 text-center text-slate-500">
                  No stock items added yet for {activeClient} (FY {activeFy}).
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
