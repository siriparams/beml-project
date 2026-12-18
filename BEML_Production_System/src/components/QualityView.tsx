import React, { useState } from 'react';
import { Plus, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api/client';
import type { MasterData, QualityRecord } from '../types';

interface QualityViewProps {
  records: QualityRecord[];
  masterData: MasterData;
  onChanged: () => void;
}

export const QualityView: React.FC<QualityViewProps> = ({ records, masterData, onChanged }) => {
  const [inspectionDate, setInspectionDate] = useState(new Date().toISOString().slice(0, 10));
  const [lineId, setLineId] = useState(String(masterData.lines[0]?.id || '1'));
  const [productId, setProductId] = useState(String(masterData.products[0]?.id || '1'));
  const [shiftId, setShiftId] = useState(String(masterData.shifts[0]?.id || '1'));
  const [totalProduction, setTotalProduction] = useState('20');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [reworkQty, setReworkQty] = useState('0');
  const [rejectionReason, setRejectionReason] = useState('');
  const [inspectionRemarks, setInspectionRemarks] = useState('');
  const [inspectorName, setInspectorName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const tot = Math.max(0, Number(totalProduction) || 0);
  const rej = Math.max(0, Number(rejectedQty) || 0);
  const accepted = Math.max(tot - rej, 0);
  const rejRate = tot > 0 ? (rej / tot) * 100 : 0;

  const sumTotal = records.reduce((s, r) => s + r.total_production, 0);
  const sumAccepted = records.reduce((s, r) => s + r.accepted_qty, 0);
  const sumRejected = records.reduce((s, r) => s + r.rejected_qty, 0);
  const sumRework = records.reduce((s, r) => s + r.rework_qty, 0);
  const overallRejRate = sumTotal > 0 ? (sumRejected / sumTotal) * 100 : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const totalNum = Number(totalProduction);
    const rejNum = Number(rejectedQty);
    const rwNum = Number(reworkQty);

    if (!Number.isFinite(totalNum) || totalNum < 0) {
      setError('Total production cannot be negative.');
      return;
    }
    if (!Number.isFinite(rejNum) || rejNum < 0 || rejNum > totalNum) {
      setError('Rejected quantity cannot be negative or exceed total production.');
      return;
    }
    if (!Number.isFinite(rwNum) || rwNum < 0) {
      setError('Rework quantity cannot be negative.');
      return;
    }

    setSaving(true);
    try {
      await api.createQualityRecord({
        inspection_date: inspectionDate,
        line_id: Number(lineId),
        product_id: Number(productId),
        shift_id: Number(shiftId),
        total_production: totalNum,
        rejected_qty: rejNum,
        rework_qty: rwNum,
        rejection_reason: rejectionReason.trim(),
        inspection_remarks: inspectionRemarks.trim(),
        inspector_name: inspectorName.trim() || 'QA Inspector',
      });
      setRejectionReason('');
      setInspectionRemarks('');
      setSuccess('Quality inspection record saved.');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save quality record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteQualityRecord(id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete record.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Quality KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Total Inspected</p>
          <p className="text-2xl font-bold font-mono-num text-white mt-1">{sumTotal}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Accepted (Good Qty)</p>
          <p className="text-2xl font-bold font-mono-num text-emerald-400 mt-1">{sumAccepted}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Total Rejected</p>
          <p className="text-2xl font-bold font-mono-num text-rose-400 mt-1">{sumRejected}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Rework Quantity</p>
          <p className="text-2xl font-bold font-mono-num text-amber-300 mt-1">{sumRework}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Overall Rejection Rate</p>
          <p className="text-2xl font-bold font-mono-num text-sky-300 mt-1">
            {overallRejRate.toFixed(2)}%
          </p>
        </div>
      </div>

      {/* Quality Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-lg bg-white text-slate-900 border border-slate-200 p-6 space-y-4"
      >
        <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">
          Record Quality Inspection & Rejection Check
        </h3>

        {error && (
          <div className="p-3 rounded bg-rose-50 border border-rose-300 text-rose-800 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="p-3 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Inspection Date *</label>
            <input
              type="date"
              value={inspectionDate}
              onChange={(e) => setInspectionDate(e.target.value)}
              required
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Production Line *</label>
            <select
              value={lineId}
              onChange={(e) => setLineId(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            >
              {masterData.lines.map((l) => (
                <option key={l.id} value={String(l.id)}>
                  {l.line_code} — {l.line_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product / Component *</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            >
              {masterData.products.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.model_code} — {p.part_number}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Shift *</label>
            <select
              value={shiftId}
              onChange={(e) => setShiftId(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            >
              {masterData.shifts.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.shift_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Total Production *</label>
            <input
              type="number"
              min={0}
              step="any"
              value={totalProduction}
              onChange={(e) => setTotalProduction(e.target.value)}
              required
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Rejected Quantity *</label>
            <input
              type="number"
              min={0}
              max={tot}
              step="any"
              value={rejectedQty}
              onChange={(e) => setRejectedQty(e.target.value)}
              required
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Rework Quantity</label>
            <input
              type="number"
              min={0}
              step="any"
              value={reworkQty}
              onChange={(e) => setReworkQty(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">QA Inspector Name</label>
            <input
              type="text"
              value={inspectorName}
              onChange={(e) => setInspectorName(e.target.value)}
              placeholder="e.g. QA Engineer"
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Rejection Reason</label>
            <input
              type="text"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g., Ultrasonic weld porosity / Dimensional tolerance"
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Quality Inspection Remarks</label>
            <input
              type="text"
              value={inspectionRemarks}
              onChange={(e) => setInspectionRemarks(e.target.value)}
              placeholder="Detailed QA remarks"
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 text-xs">
          <div className="flex items-center gap-6 font-mono-num">
            <span>
              Good / Accepted Qty: <strong className="text-emerald-700">{accepted}</strong>
            </span>
            <span>
              Calculated Rejection Rate: <strong className="text-rose-700">{rejRate.toFixed(2)}%</strong>
            </span>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#0c234d] hover:bg-[#163675] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Quality Record'}</span>
          </button>
        </div>
      </form>

      {/* Quality Inspection Log */}
      <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
          Quality & Rejection Register ({records.length} entries)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0c234d] text-white">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Line / Product</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Accepted</th>
                <th className="py-2.5 px-3 text-right">Rejected</th>
                <th className="py-2.5 px-3 text-right">Rework</th>
                <th className="py-2.5 px-3 text-right">Rej. Rate</th>
                <th className="py-2.5 px-3">Rejection Reason & Remarks</th>
                <th className="py-2.5 px-3 text-right">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No quality records logged yet.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">{r.inspection_date}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">
                        {r.line_code} · {r.model_code}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-500">{r.part_number}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{r.total_production}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-semibold">
                      {r.accepted_qty}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-rose-700 font-semibold">
                      {r.rejected_qty}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{r.rework_qty}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {r.rejection_rate_pct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 max-w-[260px]">
                      <div className="font-medium text-slate-900">{r.rejection_reason || '—'}</div>
                      <div className="text-[11px] text-slate-500">{r.inspection_remarks}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        className="p-1.5 rounded hover:bg-rose-100 text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
