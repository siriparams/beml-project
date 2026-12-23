import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Save,
  RotateCcw,
  Pencil,
  Trash2,
  Search,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api/client';
import type { MasterData, ShiftAttendanceLog } from '../types';
import { exportRowsToExcel, exportRowsToPdf } from '../utils/exporters';

interface ShiftAttendanceSectionProps {
  masterData: MasterData;
  /** Optional synced date & shift from the Production Data Entry form */
  defaultDate?: string;
  defaultShiftId?: string;
  /** 'entry' shows entry form + recent logged table; 'history' shows full retrieval/filter table + edit form when opened */
  mode: 'entry' | 'history';
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

function sanitizeIntInput(val: string): string {
  return val.replace(/[^0-9]/g, '');
}

function formatMonthLabel(ym: string): string {
  const parts = ym.split('-');
  if (parts.length !== 2) return ym;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(d.getTime())) return ym;
  return d.toLocaleString('en-IN', { month: 'short', year: 'numeric' });
}

export const ShiftAttendanceSection: React.FC<ShiftAttendanceSectionProps> = ({
  masterData,
  defaultDate,
  defaultShiftId,
  mode,
  onNotify,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const fallbackShiftId = String(
    defaultShiftId || masterData.settings.default_shift_id || masterData.shifts[0]?.id || '1'
  );

  // Entry form state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showFormInHistory, setShowFormInHistory] = useState(false);
  const [attendanceDate, setAttendanceDate] = useState(defaultDate || todayStr);
  const [attendanceMonth, setAttendanceMonth] = useState((defaultDate || todayStr).slice(0, 7));
  const [shiftId, setShiftId] = useState(fallbackShiftId);
  const [totalOnRoll, setTotalOnRoll] = useState('');
  const [allottedCount, setAllottedCount] = useState('');
  const [presentCount, setPresentCount] = useState('');
  const [absentCount, setAbsentCount] = useState('');
  const [absentManual, setAbsentManual] = useState(false);
  const [discrepancies, setDiscrepancies] = useState('');

  // Stored records & retrieval filters
  const [logs, setLogs] = useState<ShiftAttendanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<ShiftAttendanceLog | null>(null);

  const [filterMonth, setFilterMonth] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterShiftId, setFilterShiftId] = useState('');
  const [search, setSearch] = useState('');

  // Keep synced with Production Data Entry date & shift when not editing an existing row
  useEffect(() => {
    if (mode === 'entry' && !editingId && defaultDate) {
      setAttendanceDate(defaultDate);
      setAttendanceMonth(defaultDate.slice(0, 7));
    }
  }, [defaultDate, mode, editingId]);

  useEffect(() => {
    if (mode === 'entry' && !editingId && defaultShiftId) {
      setShiftId(defaultShiftId);
    }
  }, [defaultShiftId, mode, editingId]);

  // Auto-calculate absent / not present = allotted - present unless manually overridden
  useEffect(() => {
    if (absentManual) return;
    if (allottedCount === '' && presentCount === '') {
      setAbsentCount('');
      return;
    }
    const a = Number(allottedCount) || 0;
    const p = Number(presentCount) || 0;
    setAbsentCount(String(Math.max(a - p, 0)));
  }, [allottedCount, presentCount, absentManual]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.getShiftAttendance({
        month: filterMonth || undefined,
        date: filterDate || undefined,
        shift_id: filterShiftId || undefined,
        search: search.trim() || undefined,
      });
      setLogs(rows);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load shift attendance logs.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [filterMonth, filterDate, filterShiftId, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLogs();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadLogs]);

  const resetForm = () => {
    const d = defaultDate || todayStr;
    setEditingId(null);
    setAttendanceDate(d);
    setAttendanceMonth(d.slice(0, 7));
    setShiftId(fallbackShiftId);
    setTotalOnRoll('');
    setAllottedCount('');
    setPresentCount('');
    setAbsentCount('');
    setAbsentManual(false);
    setDiscrepancies('');
    setError('');
    if (mode === 'history') setShowFormInHistory(false);
  };

  const handleEdit = (row: ShiftAttendanceLog) => {
    setEditingId(row.id);
    setAttendanceMonth(row.attendance_month);
    setAttendanceDate(row.attendance_date);
    setShiftId(String(row.shift_id));
    setTotalOnRoll(String(row.total_on_roll));
    setAllottedCount(String(row.allotted_count));
    setPresentCount(String(row.present_count));
    setAbsentCount(String(row.absent_count));
    setAbsentManual(true);
    setDiscrepancies(row.discrepancies || '');
    setError('');
    setSuccessMsg('');
    if (mode === 'history') setShowFormInHistory(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!attendanceMonth || !attendanceDate || !shiftId) {
      setError('Month, Day (Date), and Shift are required.');
      return;
    }
    if (totalOnRoll === '' || allottedCount === '' || presentCount === '') {
      setError('Please enter Total Employees on Roll, Allotted, and Present counts.');
      return;
    }

    const rollNum = Number(totalOnRoll);
    const allotNum = Number(allottedCount);
    const presNum = Number(presentCount);
    const absNum = absentCount === '' ? Math.max(allotNum - presNum, 0) : Number(absentCount);

    setSaving(true);
    try {
      const payload = {
        attendance_month: attendanceMonth,
        attendance_date: attendanceDate,
        shift_id: Number(shiftId),
        total_on_roll: rollNum,
        allotted_count: allotNum,
        present_count: presNum,
        absent_count: absNum,
        discrepancies: discrepancies.trim(),
      };
      if (editingId) {
        await api.updateShiftAttendance(editingId, payload);
        const msg = 'Shift attendance entry updated and saved.';
        setSuccessMsg(msg);
        onNotify?.('success', msg);
      } else {
        await api.createShiftAttendance(payload);
        const msg = `Shift attendance logged for ${attendanceDate}.`;
        setSuccessMsg(msg);
        onNotify?.('success', msg);
      }
      resetForm();
      await loadLogs();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save shift attendance entry.';
      setError(msg);
      onNotify?.('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!confirmDelete) return;
    try {
      await api.deleteShiftAttendance(confirmDelete.id);
      if (editingId === confirmDelete.id) resetForm();
      setConfirmDelete(null);
      await loadLogs();
      onNotify?.('success', 'Shift attendance log deleted.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to delete shift attendance log.';
      setError(msg);
      onNotify?.('error', msg);
    }
  };

  const totals = useMemo(() => {
    const roll = logs.reduce((s, r) => s + r.total_on_roll, 0);
    const allot = logs.reduce((s, r) => s + r.allotted_count, 0);
    const pres = logs.reduce((s, r) => s + r.present_count, 0);
    const abs = logs.reduce((s, r) => s + r.absent_count, 0);
    const pct = allot > 0 ? ((pres / allot) * 100).toFixed(1) : '0.0';
    return { roll, allot, pres, abs, pct };
  }, [logs]);

  const exportCols = [
    { header: 'Month', key: 'month' },
    { header: 'Day / Date', key: 'date' },
    { header: 'Shift', key: 'shift' },
    { header: 'Total on Roll', key: 'total_on_roll' },
    { header: 'Allotted', key: 'allotted_count' },
    { header: 'Present', key: 'present_count' },
    { header: 'Not Present', key: 'absent_count' },
    { header: 'Discrepancies', key: 'discrepancies' },
    { header: 'Logged By', key: 'logged_by' },
  ];

  const exportData = logs.map((r) => ({
    month: formatMonthLabel(r.attendance_month),
    date: r.attendance_date,
    shift: r.shift_name || r.shift_code || '',
    total_on_roll: r.total_on_roll,
    allotted_count: r.allotted_count,
    present_count: r.present_count,
    absent_count: r.absent_count,
    discrepancies: r.discrepancies || '—',
    logged_by: r.logged_by || '—',
  }));

  const shouldShowForm = mode === 'entry' || showFormInHistory;

  return (
    <div className="space-y-5">
      {shouldShowForm && (
        <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden shadow-sm">
          <div className="px-6 py-4 bg-[#0c234d] text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Users className="w-4 h-4 text-sky-300" />
              <div>
                <h3 className="text-sm font-bold">
                  {editingId
                    ? `Edit Shift Attendance Entry #${editingId}`
                    : 'Daily Shift Attendance & Manpower Log'}
                </h3>
                <p className="text-xs text-sky-200 mt-0.5">
                  Standard day-to-day entry stored persistently in your local database for retrieval anytime.
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs font-medium cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded bg-rose-50 border border-rose-300 text-rose-800 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Month *</label>
                <input
                  type="month"
                  value={attendanceMonth}
                  onChange={(e) => setAttendanceMonth(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Day / Date *</label>
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAttendanceDate(next);
                    if (next.length >= 7) setAttendanceMonth(next.slice(0, 7));
                  }}
                  required
                  className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shift *</label>
                <select
                  value={shiftId}
                  onChange={(e) => setShiftId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                >
                  {masterData.shifts.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.shift_name} ({s.start_time}–{s.end_time})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Total Employees in Roll *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={totalOnRoll}
                  onChange={(e) => setTotalOnRoll(sanitizeIntInput(e.target.value))}
                  required
                  placeholder="Enter count"
                  className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Employees Allotted *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={allottedCount}
                  onChange={(e) => setAllottedCount(sanitizeIntInput(e.target.value))}
                  required
                  placeholder="Enter count"
                  className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Present for the Shift *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={presentCount}
                  onChange={(e) => setPresentCount(sanitizeIntInput(e.target.value))}
                  required
                  placeholder="Enter count"
                  className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Not Present / Absent *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={absentCount}
                  onChange={(e) => {
                    setAbsentManual(true);
                    setAbsentCount(sanitizeIntInput(e.target.value));
                  }}
                  placeholder="Auto (Allotted - Present)"
                  className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Discrepancies
              </label>
              <textarea
                rows={2}
                value={discrepancies}
                onChange={(e) => setDiscrepancies(e.target.value)}
                placeholder="Enter any attendance mismatches, late reporting, unscheduled leave, or shift manpower discrepancies"
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#0c234d] hover:bg-[#153570] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving ? 'Logging...' : editingId ? 'Update Shift Attendance' : 'Log Shift Attendance'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Retrieval, Filter & KPI Summary */}
      {mode === 'history' && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
            <p className="text-xs text-slate-400">Logged Entries</p>
            <p className="text-2xl font-bold font-mono-num text-white mt-1">{logs.length}</p>
          </div>
          <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
            <p className="text-xs text-slate-400">Total Allotted (Filtered)</p>
            <p className="text-2xl font-bold font-mono-num text-sky-400 mt-1">{totals.allot}</p>
          </div>
          <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
            <p className="text-xs text-slate-400">Present ({totals.pct}%)</p>
            <p className="text-2xl font-bold font-mono-num text-emerald-400 mt-1">{totals.pres}</p>
          </div>
          <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
            <p className="text-xs text-slate-400">Not Present / Absent</p>
            <p className="text-2xl font-bold font-mono-num text-rose-400 mt-1">{totals.abs}</p>
          </div>
        </div>
      )}

      {/* Search & Retrieve Filter Bar */}
      <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search attendance logs by discrepancy, shift, date, or user..."
              className="w-full pl-9 pr-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs focus:outline-none focus:ring-1 focus:ring-sky-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'history' && !showFormInHistory && (
              <button
                type="button"
                onClick={() => setShowFormInHistory(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Add Attendance Entry</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel('Shift Attendance', 'BEML_Shift_Attendance.xlsx', exportCols, exportData)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToPdf(
                  'SHIFT ATTENDANCE & MANPOWER LOG',
                  `Filtered Entries: ${logs.length}`,
                  'BEML_Shift_Attendance.pdf',
                  exportCols,
                  exportData
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="month"
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            aria-label="Filter by Month"
            className="px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          />
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            aria-label="Filter by Day"
            className="px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          />
          <select
            value={filterShiftId}
            onChange={(e) => setFilterShiftId(e.target.value)}
            className="px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          >
            <option value="">All Shifts</option>
            {masterData.shifts.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.shift_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Saved Shift Attendance Table */}
      <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 bg-[#0c234d] text-white flex items-center justify-between">
          <h4 className="text-sm font-bold">Saved Shift Attendance Logs ({logs.length})</h4>
          <span className="text-[11px] text-sky-200">Stored offline — retrieve or edit anytime</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-b border-slate-300">
                <th className="py-2.5 px-4 font-semibold">Month</th>
                <th className="py-2.5 px-3 font-semibold">Day / Date</th>
                <th className="py-2.5 px-3 font-semibold">Shift</th>
                <th className="py-2.5 px-3 font-semibold text-right">On Roll</th>
                <th className="py-2.5 px-3 font-semibold text-right">Allotted</th>
                <th className="py-2.5 px-3 font-semibold text-right">Present</th>
                <th className="py-2.5 px-3 font-semibold text-right">Not Present</th>
                <th className="py-2.5 px-3 font-semibold">Discrepancies</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Loading shift attendance records...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No shift attendance entries found. Use the form above to log daily shift manpower.
                  </td>
                </tr>
              ) : (
                logs.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-[#0c234d] whitespace-nowrap">
                      {formatMonthLabel(r.attendance_month)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">{r.attendance_date}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{r.shift_name || r.shift_code}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{r.total_on_roll}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{r.allotted_count}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-700">
                      {r.present_count}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-rose-600">
                      {r.absent_count}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 max-w-xs">{r.discrepancies || '—'}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleEdit(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[11px] font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg max-w-sm w-full p-6 space-y-4 shadow-xl">
            <h4 className="text-base font-bold text-slate-900">Delete Attendance Entry?</h4>
            <p className="text-xs text-slate-600">
              This will permanently delete the shift attendance record for{' '}
              <strong>{confirmDelete.attendance_date}</strong> ({confirmDelete.shift_name || confirmDelete.shift_code}).
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="px-4 py-2 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete Entry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
