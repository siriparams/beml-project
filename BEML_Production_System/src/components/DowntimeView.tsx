import React, { useMemo, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { Plus, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api/client';
import type { DowntimeRecord, MasterData, ResolutionStatus } from '../types';
import { formatMinutesAsHours } from '../utils/calculations';
import { StatusLabel } from './StatusText';

interface DowntimeViewProps {
  records: DowntimeRecord[];
  masterData: MasterData;
  onChanged: () => void;
}

const CATEGORIES = [
  'Machine Breakdown',
  'Machine Maintenance',
  'Power Failure',
  'Tooling / Equipment',
  'Setup / Changeover',
  'Material Wait',
  'Process / Rework',
  'Other',
];

export const DowntimeView: React.FC<DowntimeViewProps> = ({ records, masterData, onChanged }) => {
  const [productionDate, setProductionDate] = useState(new Date().toISOString().slice(0, 10));
  const [lineId, setLineId] = useState(String(masterData.lines[0]?.id || '1'));
  const [machineId, setMachineId] = useState('');
  const [shiftId, setShiftId] = useState(String(masterData.shifts[0]?.id || '1'));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [totalMinutes, setTotalMinutes] = useState('60');
  const [category, setCategory] = useState('Machine Breakdown');
  const [detailedReason, setDetailedReason] = useState('');
  const [maintenanceAction, setMaintenanceAction] = useState('');
  const [estUnitLoss, setEstUnitLoss] = useState('');
  const [resolutionStatus, setResolutionStatus] = useState<ResolutionStatus>('Open');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const lineMachines = useMemo(
    () => masterData.machines.filter((m) => String(m.line_id) === lineId),
    [masterData.machines, lineId]
  );

  const totalMinutesSum = records.reduce((s, r) => s + r.total_minutes, 0);

  const byMachine = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of records) {
      const key = r.machine_code ? `${r.machine_code} (${r.line_code})` : `${r.line_code} General`;
      map.set(key, (map.get(key) || 0) + r.total_minutes);
    }
    return Array.from(map.entries())
      .map(([label, minutes]) => ({ label, minutes }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 8);
  }, [records]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of records) {
      map.set(r.downtime_category, (map.get(r.downtime_category) || 0) + r.total_minutes);
    }
    return Array.from(map.entries())
      .map(([label, minutes]) => ({ label, minutes }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [records]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const mins = Number(totalMinutes);
    if (!Number.isFinite(mins) || mins <= 0) {
      setError('Total downtime minutes must be greater than zero.');
      return;
    }
    if (!detailedReason.trim()) {
      setError('Detailed downtime reason is required.');
      return;
    }

    setSaving(true);
    try {
      await api.createDowntimeRecord({
        production_date: productionDate,
        line_id: Number(lineId),
        machine_id: machineId ? Number(machineId) : null,
        shift_id: Number(shiftId),
        start_time: startTime,
        end_time: endTime,
        total_minutes: mins,
        downtime_category: category,
        detailed_reason: detailedReason.trim(),
        maintenance_action: maintenanceAction.trim(),
        estimated_unit_loss: estUnitLoss !== '' ? Number(estUnitLoss) : null,
        resolution_status: resolutionStatus,
      });
      setDetailedReason('');
      setMaintenanceAction('');
      setEstUnitLoss('');
      setSuccess('Downtime record logged successfully.');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log downtime record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteDowntimeRecord(id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete record.');
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI & Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 p-5 rounded-lg bg-[#0c1a36] border border-[#1a315a] flex flex-col justify-between">
          <div>
            <p className="text-xs text-slate-400">Cumulative Recorded Downtime</p>
            <p className="text-3xl font-bold font-mono-num text-amber-300 mt-1">
              {formatMinutesAsHours(totalMinutesSum)}
            </p>
            <p className="text-xs text-slate-400 mt-1 font-mono-num">
              {totalMinutesSum.toLocaleString()} minutes across {records.length} incident(s)
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-[#182e57] space-y-2 text-xs">
            <p className="font-semibold text-white">Top Breakdown Categories</p>
            {byCategory.slice(0, 4).map((c) => (
              <div key={c.label} className="flex items-center justify-between text-slate-300">
                <span className="truncate">{c.label}</span>
                <span className="font-mono-num text-amber-300">{c.minutes} min</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 p-5 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <h3 className="text-sm font-semibold text-white mb-1">Machine-Wise Downtime (Minutes)</h3>
          <p className="text-xs text-slate-400 mb-3">Stations contributing highest stoppage duration</p>
          <div className="h-52">
            <Bar
              data={{
                labels: byMachine.map((m) => m.label),
                datasets: [
                  {
                    label: 'Downtime (min)',
                    data: byMachine.map((m) => m.minutes),
                    backgroundColor: '#f59e0b',
                    borderRadius: 3,
                  },
                ],
              }}
              options={{
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                  x: { beginAtZero: true, ticks: { color: '#cbd5e1', font: { size: 10 } }, grid: { color: 'rgba(148,163,184,0.14)' } },
                  y: { ticks: { color: '#cbd5e1', font: { size: 10 } }, grid: { display: false } },
                },
              }}
            />
          </div>
        </div>
      </div>

      {/* Add Downtime Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-lg bg-white text-slate-900 border border-slate-200 p-6 space-y-4"
      >
        <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">
          Log Machine / Line Downtime Incident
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
            <input
              type="date"
              value={productionDate}
              onChange={(e) => setProductionDate(e.target.value)}
              required
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Production Line *</label>
            <select
              value={lineId}
              onChange={(e) => {
                setLineId(e.target.value);
                setMachineId('');
              }}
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Machine / Station</label>
            <select
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            >
              <option value="">General Line Stoppage</option>
              {lineMachines.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.machine_code} — {m.machine_name}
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Total Minutes *</label>
            <input
              type="number"
              min={1}
              value={totalMinutes}
              onChange={(e) => setTotalMinutes(e.target.value)}
              required
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Downtime Category *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Detailed Reason *</label>
            <input
              type="text"
              value={detailedReason}
              onChange={(e) => setDetailedReason(e.target.value)}
              required
              placeholder="Factual description of stoppage cause"
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Maintenance Action</label>
            <input
              type="text"
              value={maintenanceAction}
              onChange={(e) => setMaintenanceAction(e.target.value)}
              placeholder="Repair / troubleshooting done"
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Resolution Status</label>
            <select
              value={resolutionStatus}
              onChange={(e) => setResolutionStatus(e.target.value as ResolutionStatus)}
              className="w-full px-3 py-2 rounded border border-slate-300 text-sm"
            >
              <option value="Open">Open</option>
              <option value="Under Investigation">Under Investigation</option>
              <option value="Corrective Action in Progress">Corrective Action in Progress</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-600">Associated Production Loss (units, optional):</label>
            <input
              type="number"
              min={0}
              step="any"
              value={estUnitLoss}
              onChange={(e) => setEstUnitLoss(e.target.value)}
              className="w-24 px-2.5 py-1.5 rounded border border-slate-300 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#0c234d] hover:bg-[#163675] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Logging...' : 'Add Downtime Record'}</span>
          </button>
        </div>
      </form>

      {/* Downtime Log Table */}
      <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
          Downtime Register ({records.length} entries)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0c234d] text-white">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Line / Machine</th>
                <th className="py-2.5 px-3">Window</th>
                <th className="py-2.5 px-3 text-right">Minutes</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Detailed Reason</th>
                <th className="py-2.5 px-3">Maintenance Action</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No downtime records logged yet.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">{r.production_date}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{r.line_code}</div>
                      <div className="text-[11px] text-slate-500">{r.machine_name || 'Line-wide'}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                      {r.start_time}–{r.end_time}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold text-amber-700">
                      {r.total_minutes}
                    </td>
                    <td className="py-2.5 px-3 font-medium">{r.downtime_category}</td>
                    <td className="py-2.5 px-3 max-w-[220px]">{r.detailed_reason}</td>
                    <td className="py-2.5 px-3 max-w-[200px] text-slate-600">{r.maintenance_action || '—'}</td>
                    <td className="py-2.5 px-3">
                      <StatusLabel status={r.resolution_status} lightSurface />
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
