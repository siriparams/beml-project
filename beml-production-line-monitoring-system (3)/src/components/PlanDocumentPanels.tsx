import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Eye,
  Download,
  FileText,
  FileSpreadsheet,
  Search,
  RotateCcw,
  Save,
  TrendingUp,
  BadgeCheck,
  Calendar,
  X,
} from 'lucide-react';
import { api, getAuthToken } from '../api/client';
import type {
  MasterData,
  ProductionDeclarationRecord,
  ProductionDeclarationStatus,
  SalePlanRecord,
  SalePlanStatus,
} from '../types';
import { exportRowsToExcel, exportRowsToPdf } from '../utils/exporters';
import {
  buildAttachmentPreview,
  InlineAttachmentPreview,
  type AttachmentPreviewData,
} from './InlineAttachmentPreview';

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatMonthLabel(ym: string): string {
  const parts = ym.split('-');
  if (parts.length !== 2) return ym;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(d.getTime())) return ym;
  return d.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
}

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

const CURRENT_YEAR = new Date().getFullYear();
const BASE_YEAR_OPTIONS = Array.from({ length: 16 }, (_, i) => String(CURRENT_YEAR - 6 + i));

function getYearOptions(selectedYear?: string): string[] {
  if (selectedYear && !BASE_YEAR_OPTIONS.includes(selectedYear)) {
    return [...BASE_YEAR_OPTIONS, selectedYear].sort();
  }
  return BASE_YEAR_OPTIONS;
}

interface MonthYearSelectProps {
  monthValue: string;
  yearValue: string;
  onMonthChange: (month: string) => void;
  onYearChange: (year: string) => void;
  allowAll?: boolean;
  monthAriaLabel?: string;
  yearAriaLabel?: string;
}

const MonthYearSelect: React.FC<MonthYearSelectProps> = ({
  monthValue,
  yearValue,
  onMonthChange,
  onYearChange,
  allowAll = false,
  monthAriaLabel = 'Month',
  yearAriaLabel = 'Year',
}) => {
  const yearOptions = getYearOptions(yearValue);
  return (
    <div className="flex items-center gap-1.5 w-full">
      <select
        value={monthValue}
        onChange={(e) => onMonthChange(e.target.value)}
        aria-label={monthAriaLabel}
        className="flex-1 min-w-0 px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white font-medium cursor-pointer focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
      >
        {allowAll && <option value="">All Months</option>}
        {MONTH_OPTIONS.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
      <select
        value={yearValue}
        onChange={(e) => onYearChange(e.target.value)}
        aria-label={yearAriaLabel}
        className="w-[82px] shrink-0 px-2 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white font-mono-num font-medium cursor-pointer focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400"
      >
        {allowAll && <option value="">All Years</option>}
        {yearOptions.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
};

interface DateFilterPickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

const DateFilterPicker: React.FC<DateFilterPickerProps> = ({
  value,
  onChange,
  placeholder = 'All Dates',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const openPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    try {
      if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function') {
        (el as HTMLInputElement & { showPicker: () => void }).showPicker();
      }
    } catch {
      // Native click on the input handles fallback browsers.
    }
  };

  return (
    <div className="relative flex items-center w-full rounded bg-[#071124] border border-[#223d6e] focus-within:border-sky-400 focus-within:ring-1 focus-within:ring-sky-400">
      <div className="relative flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 text-left text-xs">
        <span className={value ? 'text-white font-mono-num font-medium truncate' : 'text-slate-300 truncate'}>
          {value || placeholder}
        </span>
        <Calendar className="w-3.5 h-3.5 text-sky-300 shrink-0" />
        <input
          ref={inputRef}
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onClick={openPicker}
          aria-label="Filter by Date"
          className="dark-picker absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          title="Clear Date filter"
          aria-label="Clear Date filter"
          className="relative z-10 pr-2.5 pl-1 py-2 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

function sanitizeDecimal(v: string): string {
  const cleaned = v.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length <= 2 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function downloadAuthenticatedFile(url: string, fallbackName: string): Promise<void> {
  const token = getAuthToken();
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Download failed.');
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

// ============================================================
// SALE PLAN PANEL
// ============================================================
interface SalePlanPanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
  onCountChange?: (count: number) => void;
}

const SALE_STATUSES: SalePlanStatus[] = ['Planned', 'In Progress', 'Dispatched', 'Completed', 'Delayed'];

export const SalePlanPanel: React.FC<SalePlanPanelProps> = ({ onNotify, onCountChange }) => {
  const defaultMonth = new Date().toISOString().slice(0, 7);

  const [records, setRecords] = useState<SalePlanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [planMonth, setPlanMonth] = useState(defaultMonth);
  const [modelName, setModelName] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [orderRefNo, setOrderRefNo] = useState('');
  const [plannedQty, setPlannedQty] = useState('');
  const [actualSoldQty, setActualSoldQty] = useState('0');
  const [targetDispatchDate, setTargetDispatchDate] = useState('');
  const [status, setStatus] = useState<SalePlanStatus>('Planned');
  const [remarks, setRemarks] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = useState(false);

  // Filters (default to current Month & Year so selectors visibly show them)
  const [filterYear, setFilterYear] = useState(defaultMonth.slice(0, 4));
  const [filterMonthNum, setFilterMonthNum] = useState(defaultMonth.slice(5, 7));
  const [filterModel, setFilterModel] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');

  // Preview & delete modal
  const [preview, setPreview] = useState<AttachmentPreviewData | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SalePlanRecord | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const exactMonth = filterYear && filterMonthNum ? `${filterYear}-${filterMonthNum}` : undefined;
      const rows = await api.getSalePlans({
        month: exactMonth,
        model_name: filterModel.trim() || undefined,
        status: filterStatus || undefined,
        search: search.trim() || undefined,
      });
      const filtered = rows.filter((r) => {
        if (exactMonth) return true;
        if (filterYear && !r.plan_month.startsWith(`${filterYear}-`)) return false;
        if (filterMonthNum && !r.plan_month.endsWith(`-${filterMonthNum}`)) return false;
        return true;
      });
      setRecords(filtered);
      if (exactMonth || filterYear || filterMonthNum || filterModel.trim() || filterStatus || search.trim()) {
        const all = await api.getSalePlans({});
        onCountChange?.(all.length);
      } else {
        onCountChange?.(filtered.length);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load sale plans.');
    } finally {
      setLoading(false);
    }
  }, [filterYear, filterMonthNum, filterModel, filterStatus, search, onNotify, onCountChange]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadRecords(), 150);
    return () => window.clearTimeout(t);
  }, [loadRecords]);

  const resetForm = () => {
    setEditingId(null);
    setPlanMonth(defaultMonth);
    setModelName('');
    setCustomerName('');
    setOrderRefNo('');
    setPlannedQty('');
    setActualSoldQty('0');
    setTargetDispatchDate('');
    setStatus('Planned');
    setRemarks('');
    setSelectedFile(null);
    setRemoveExistingFile(false);
    const el = document.getElementById('sale-plan-file-input') as HTMLInputElement | null;
    if (el) el.value = '';
  };

  const handleFileChange = async (file: File | null) => {
    setSelectedFile(file);
    setRemoveExistingFile(false);
    if (!file) return;
    try {
      const built = await buildAttachmentPreview(file, {
        fileName: file.name,
        fileSize: file.size,
        title: modelName.trim() || 'Sale Plan Preview',
        subtitle: `${formatMonthLabel(planMonth)} · ${formatBytes(file.size)} · Unsaved preview`,
      });
      setPreview(built);
      window.setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch {
      onNotify('error', 'Selected file could not be previewed, but you can still save it.');
    }
  };

  const handleOpenSaved = async (rec: SalePlanRecord) => {
    if (!rec.file_name) return;
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/sale-plans/${rec.id}/download?inline=1`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to open attached document.');
      const blob = await res.blob();
      const built = await buildAttachmentPreview(blob, {
        fileName: rec.file_name,
        fileSize: rec.file_size_bytes,
        title: `${rec.model_name} Sale Plan`,
        subtitle: `${formatMonthLabel(rec.plan_month)}${rec.order_ref_no ? ` · Ref: ${rec.order_ref_no}` : ''} · ${formatBytes(rec.file_size_bytes)}`,
        onDownload: () => {
          void downloadAuthenticatedFile(`/api/sale-plans/${rec.id}/download`, rec.file_name).catch((err) =>
            onNotify('error', err instanceof Error ? err.message : 'Download failed.')
          );
        },
      });
      setPreview(built);
      window.setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to open document.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planMonth || !modelName.trim() || plannedQty === '') {
      onNotify('error', 'Month, Model, and Planned Sale Qty are required.');
      return;
    }
    setSaving(true);
    try {
      const fileToSave = selectedFile;
      const base64 = fileToSave ? await fileToBase64(fileToSave) : undefined;
      const payload = {
        plan_month: planMonth,
        model_name: modelName.trim(),
        customer_name: customerName.trim(),
        order_ref_no: orderRefNo.trim(),
        planned_qty: Number(plannedQty) || 0,
        actual_sold_qty: Number(actualSoldQty) || 0,
        target_dispatch_date: targetDispatchDate,
        status,
        remarks: remarks.trim(),
        file_name: fileToSave?.name,
        mime_type: fileToSave?.type || 'application/octet-stream',
        file_base64: base64,
        remove_file: removeExistingFile,
      };
      const saved = editingId
        ? await api.updateSalePlan(editingId, payload)
        : await api.createSalePlan(payload);

      onNotify('success', editingId ? 'Sale plan updated.' : `Sale plan saved for ${formatMonthLabel(planMonth)}.`);
      const [savedY, savedM] = planMonth.split('-');
      if (filterYear && filterYear !== savedY) setFilterYear(savedY);
      if (filterMonthNum && filterMonthNum !== savedM) setFilterMonthNum(savedM);
      resetForm();
      await loadRecords();
      if (fileToSave && saved.file_name) {
        const built = await buildAttachmentPreview(fileToSave, {
          fileName: saved.file_name,
          fileSize: saved.file_size_bytes || fileToSave.size,
          title: `${saved.model_name} Sale Plan`,
          subtitle: `${formatMonthLabel(saved.plan_month)} · Saved locally`,
          onDownload: () => {
            void downloadAuthenticatedFile(`/api/sale-plans/${saved.id}/download`, saved.file_name);
          },
        });
        setPreview(built);
        window.setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save sale plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (r: SalePlanRecord) => {
    setEditingId(r.id);
    setPlanMonth(r.plan_month);
    setModelName(r.model_name);
    setCustomerName(r.customer_name || '');
    setOrderRefNo(r.order_ref_no || '');
    setPlannedQty(String(r.planned_qty));
    setActualSoldQty(String(r.actual_sold_qty));
    setTargetDispatchDate(r.target_dispatch_date || '');
    setStatus(r.status);
    setRemarks(r.remarks || '');
    setSelectedFile(null);
    setRemoveExistingFile(false);
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await api.deleteSalePlan(confirmDelete.id);
      if (editingId === confirmDelete.id) resetForm();
      setConfirmDelete(null);
      setPreview(null);
      await loadRecords();
      onNotify('success', 'Sale plan deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete sale plan.');
    }
  };

  const stats = useMemo(() => {
    const planned = records.reduce((s, r) => s + r.planned_qty, 0);
    const sold = records.reduce((s, r) => s + r.actual_sold_qty, 0);
    const pending = Math.max(planned - sold, 0);
    const pct = planned > 0 ? ((sold / planned) * 100).toFixed(1) : '0.0';
    return { planned, sold, pending, pct };
  }, [records]);

  const exportCols = [
    { header: 'Month', key: 'month' },
    { header: 'Model', key: 'model' },
    { header: 'Customer / Division', key: 'customer' },
    { header: 'Order / Ref No.', key: 'ref_no' },
    { header: 'Planned Sale Qty', key: 'planned_qty' },
    { header: 'Actual Sold Qty', key: 'actual_sold_qty' },
    { header: 'Pending Balance', key: 'pending_qty' },
    { header: 'Dispatch Date', key: 'dispatch_date' },
    { header: 'Status', key: 'status' },
    { header: 'Remarks', key: 'remarks' },
  ];

  const exportData = records.map((r) => ({
    month: formatMonthLabel(r.plan_month),
    model: r.model_name,
    customer: r.customer_name || '—',
    ref_no: r.order_ref_no || '—',
    planned_qty: r.planned_qty,
    actual_sold_qty: r.actual_sold_qty,
    pending_qty: Math.max(r.planned_qty - r.actual_sold_qty, 0),
    dispatch_date: r.target_dispatch_date || '—',
    status: r.status,
    remarks: r.remarks || '—',
  }));

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Total Planned Sale Qty</p>
          <p className="text-2xl font-bold font-mono-num text-white mt-1">{stats.planned}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Dispatched / Sold</p>
          <p className="text-2xl font-bold font-mono-num text-sky-400 mt-1">{stats.sold}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Pending Balance</p>
          <p className="text-2xl font-bold font-mono-num text-rose-400 mt-1">{stats.pending}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Sale Plan Achievement</p>
          <p className="text-2xl font-bold font-mono-num text-emerald-400 mt-1">{stats.pct}%</p>
        </div>
      </div>

      {/* Add / Edit Sale Plan Form */}
      <form onSubmit={handleSubmit} className="p-5 rounded-lg bg-[#0c1a36] border border-[#1a315a] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-sky-400" />
              <span>{editingId ? `Edit Sale Plan #${editingId}` : 'Add Sale Plan Entry'}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Store monthly model-wise sales targets, dispatch status, and supporting documents for retrieval anytime.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs text-white cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Month &amp; Year *</label>
            <MonthYearSelect
              monthValue={planMonth.slice(5, 7)}
              yearValue={planMonth.slice(0, 4)}
              onMonthChange={(m) => setPlanMonth(`${planMonth.slice(0, 4) || defaultMonth.slice(0, 4)}-${m}`)}
              onYearChange={(y) => setPlanMonth(`${y}-${planMonth.slice(5, 7) || defaultMonth.slice(5, 7)}`)}
              monthAriaLabel="Sale plan Month"
              yearAriaLabel="Sale plan Year"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Model *</label>
            <input
              type="text"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              required
              placeholder="Enter model name"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Customer / Division</label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g., Coal India / Defence"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Order / Ref. No.</label>
            <input
              type="text"
              value={orderRefNo}
              onChange={(e) => setOrderRefNo(e.target.value)}
              placeholder="e.g., SO-2026-045"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Planned Sale Qty *</label>
            <input
              type="text"
              inputMode="decimal"
              value={plannedQty}
              onChange={(e) => setPlannedQty(sanitizeDecimal(e.target.value))}
              required
              placeholder="Enter quantity"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Actual Sold / Dispatched Qty</label>
            <input
              type="text"
              inputMode="decimal"
              value={actualSoldQty}
              onChange={(e) => setActualSoldQty(sanitizeDecimal(e.target.value))}
              placeholder="0"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Target Dispatch Date</label>
            <input
              type="date"
              value={targetDispatchDate}
              onChange={(e) => setTargetDispatchDate(e.target.value)}
              className="dark-picker w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as SalePlanStatus)}
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white"
            >
              {SALE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs text-slate-300 mb-1">Attach Sale Plan File (Optional, max 10 MB)</label>
            <input
              id="sale-plan-file-input"
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,.txt,.json,.png,.jpg,.jpeg"
              onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
              className="w-full px-3 py-1.5 rounded bg-[#071124] border border-[#223d6e] text-xs text-slate-200 file:mr-3 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-[#2563eb] file:text-white file:text-xs file:font-medium hover:file:bg-[#1d4ed8]"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs text-slate-300 mb-1">Remarks</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Enter delivery priority or remarks"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {editingId ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : editingId ? 'Update' : 'Save Plan'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-2.5 py-2 rounded bg-slate-700 hover:bg-slate-600 text-white text-xs cursor-pointer"
                title="Reset"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Retrieval Filters & Exports */}
      <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Retrieve sale plans by model, customer, order ref, or remarks..."
              className="w-full pl-9 pr-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportRowsToExcel('Sale Plan', 'BEML_Sale_Plan.xlsx', exportCols, exportData)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToPdf('SALE PLAN REGISTER', `Entries: ${records.length}`, 'BEML_Sale_Plan.pdf', exportCols, exportData)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label className="block text-[11px] text-slate-300 mb-1">Filter by Month &amp; Year</label>
            <MonthYearSelect
              monthValue={filterMonthNum}
              yearValue={filterYear}
              onMonthChange={setFilterMonthNum}
              onYearChange={setFilterYear}
              allowAll
              monthAriaLabel="Filter sale plans by Month"
              yearAriaLabel="Filter sale plans by Year"
            />
          </div>
          <div className="lg:col-span-5">
            <label className="block text-[11px] text-slate-300 mb-1">Filter by Model</label>
            <input
              type="text"
              value={filterModel}
              onChange={(e) => setFilterModel(e.target.value)}
              placeholder="Filter by model name..."
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-slate-100 placeholder-slate-500"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="block text-[11px] text-slate-300 mb-1">Filter by Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-slate-100"
            >
              <option value="">All Statuses</option>
              {SALE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Saved Sale Plans Table + Inline Document Viewer */}
      <div ref={previewRef} className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 bg-[#0c234d] text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">Saved Sale Plans ({records.length})</h3>
            <p className="text-xs text-sky-200 mt-0.5">Stored permanently in your local database for retrieval anytime.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-b border-slate-300">
                <th className="py-2.5 px-4 font-semibold">Month &amp; Year</th>
                <th className="py-2.5 px-3 font-semibold">Model</th>
                <th className="py-2.5 px-3 font-semibold">Customer / Ref</th>
                <th className="py-2.5 px-3 font-semibold text-right">Planned</th>
                <th className="py-2.5 px-3 font-semibold text-right">Sold</th>
                <th className="py-2.5 px-3 font-semibold text-right">Balance</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">File</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Loading sale plans...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No sale plan entries saved yet. Use the form above to add one.
                  </td>
                </tr>
              ) : (
                records.map((r) => {
                  const balance = Math.max(r.planned_qty - r.actual_sold_qty, 0);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-[#0c234d] whitespace-nowrap">
                        {formatMonthLabel(r.plan_month)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{r.model_name}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div>{r.customer_name || '—'}</div>
                        {r.order_ref_no && (
                          <div className="text-[11px] font-mono-num text-slate-400">{r.order_ref_no}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{r.planned_qty}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-semibold">
                        {r.actual_sold_qty}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-rose-600 font-semibold">
                        {balance}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-700">{r.status}</td>
                      <td className="py-2.5 px-3">
                        {r.file_name ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenSaved(r)}
                            className="inline-flex items-center gap-1 text-sky-700 hover:underline cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate max-w-[140px]">{r.file_name}</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {r.file_name && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleOpenSaved(r)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadAuthenticatedFile(`/api/sale-plans/${r.id}/download`, r.file_name)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0c234d] hover:bg-[#143570] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEdit(r)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[11px] font-semibold cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(r)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {preview && <InlineAttachmentPreview preview={preview} onClose={() => setPreview(null)} />}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg max-w-sm w-full p-6 space-y-4 shadow-xl">
            <h4 className="text-base font-bold">Delete Sale Plan?</h4>
            <p className="text-xs text-slate-600">
              Permanently remove the sale plan for <strong>{confirmDelete.model_name}</strong> ({formatMonthLabel(confirmDelete.plan_month)})?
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
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// PRODUCTION DECLARATION PANEL
// ============================================================
interface ProductionDeclarationPanelProps {
  masterData: MasterData;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onCountChange?: (count: number) => void;
}

const DECL_STATUSES: ProductionDeclarationStatus[] = ['Declared', 'Under Verification', 'Approved', 'Hold'];

export const ProductionDeclarationPanel: React.FC<ProductionDeclarationPanelProps> = ({
  masterData,
  onNotify,
  onCountChange,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultShiftId = String(masterData.settings.default_shift_id || masterData.shifts[0]?.id || '1');

  const [records, setRecords] = useState<ProductionDeclarationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [declDate, setDeclDate] = useState(todayStr);
  const [declMonth, setDeclMonth] = useState(todayStr.slice(0, 7));
  const [declNo, setDeclNo] = useState('');
  const [modelName, setModelName] = useState('');
  const [shiftId, setShiftId] = useState(defaultShiftId);
  const [stageName, setStageName] = useState('');
  const [declaredQty, setDeclaredQty] = useState('');
  const [declaredBy, setDeclaredBy] = useState('');
  const [verifiedBy, setVerifiedBy] = useState('');
  const [status, setStatus] = useState<ProductionDeclarationStatus>('Declared');
  const [remarks, setRemarks] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = useState(false);

  // Filters (default to current Month & Year so selectors visibly show them)
  const [filterYear, setFilterYear] = useState(todayStr.slice(0, 4));
  const [filterMonthNum, setFilterMonthNum] = useState(todayStr.slice(5, 7));
  const [filterDate, setFilterDate] = useState('');
  const [filterModel, setFilterModel] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');

  // Preview & delete modal
  const [preview, setPreview] = useState<AttachmentPreviewData | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProductionDeclarationRecord | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const exactMonth = filterYear && filterMonthNum ? `${filterYear}-${filterMonthNum}` : undefined;
      const rows = await api.getProductionDeclarations({
        month: exactMonth,
        date: filterDate || undefined,
        model_name: filterModel.trim() || undefined,
        status: filterStatus || undefined,
        search: search.trim() || undefined,
      });
      const filtered = rows.filter((r) => {
        if (exactMonth) return true;
        if (filterYear && !r.declaration_month.startsWith(`${filterYear}-`)) return false;
        if (filterMonthNum && !r.declaration_month.endsWith(`-${filterMonthNum}`)) return false;
        return true;
      });
      setRecords(filtered);
      if (exactMonth || filterYear || filterMonthNum || filterDate || filterModel.trim() || filterStatus || search.trim()) {
        const all = await api.getProductionDeclarations({});
        onCountChange?.(all.length);
      } else {
        onCountChange?.(filtered.length);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load production declarations.');
    } finally {
      setLoading(false);
    }
  }, [filterYear, filterMonthNum, filterDate, filterModel, filterStatus, search, onNotify, onCountChange]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadRecords(), 150);
    return () => window.clearTimeout(t);
  }, [loadRecords]);

  const resetForm = () => {
    setEditingId(null);
    setDeclDate(todayStr);
    setDeclMonth(todayStr.slice(0, 7));
    setDeclNo('');
    setModelName('');
    setShiftId(defaultShiftId);
    setStageName('');
    setDeclaredQty('');
    setDeclaredBy('');
    setVerifiedBy('');
    setStatus('Declared');
    setRemarks('');
    setSelectedFile(null);
    setRemoveExistingFile(false);
    const el = document.getElementById('prod-decl-file-input') as HTMLInputElement | null;
    if (el) el.value = '';
  };

  const handleFileChange = async (file: File | null) => {
    setSelectedFile(file);
    setRemoveExistingFile(false);
    if (!file) return;
    try {
      const built = await buildAttachmentPreview(file, {
        fileName: file.name,
        fileSize: file.size,
        title: modelName.trim() || 'Declaration Document Preview',
        subtitle: `${declDate} · ${formatBytes(file.size)} · Unsaved preview`,
      });
      setPreview(built);
      window.setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch {
      onNotify('error', 'Selected file could not be previewed, but you can still save it.');
    }
  };

  const handleOpenSaved = async (rec: ProductionDeclarationRecord) => {
    if (!rec.file_name) return;
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/production-declarations/${rec.id}/download?inline=1`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to open attached document.');
      const blob = await res.blob();
      const built = await buildAttachmentPreview(blob, {
        fileName: rec.file_name,
        fileSize: rec.file_size_bytes,
        title: `${rec.model_name} Declaration`,
        subtitle: `${rec.declaration_date}${rec.declaration_no ? ` · No: ${rec.declaration_no}` : ''} · ${formatBytes(rec.file_size_bytes)}`,
        onDownload: () => {
          void downloadAuthenticatedFile(`/api/production-declarations/${rec.id}/download`, rec.file_name).catch((err) =>
            onNotify('error', err instanceof Error ? err.message : 'Download failed.')
          );
        },
      });
      setPreview(built);
      window.setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to open document.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declDate || !modelName.trim() || declaredQty === '') {
      onNotify('error', 'Declaration Date, Model, and Declared Qty are required.');
      return;
    }
    setSaving(true);
    try {
      const fileToSave = selectedFile;
      const base64 = fileToSave ? await fileToBase64(fileToSave) : undefined;
      const payload = {
        declaration_month: declMonth || declDate.slice(0, 7),
        declaration_date: declDate,
        declaration_no: declNo.trim(),
        model_name: modelName.trim(),
        shift_id: shiftId ? Number(shiftId) : null,
        stage_name: stageName.trim(),
        declared_qty: Number(declaredQty) || 0,
        declared_by: declaredBy.trim(),
        verified_by: verifiedBy.trim(),
        status,
        remarks: remarks.trim(),
        file_name: fileToSave?.name,
        mime_type: fileToSave?.type || 'application/octet-stream',
        file_base64: base64,
        remove_file: removeExistingFile,
      };
      const saved = editingId
        ? await api.updateProductionDeclaration(editingId, payload)
        : await api.createProductionDeclaration(payload);

      onNotify('success', editingId ? 'Production declaration updated.' : `Production declaration logged for ${declDate}.`);
      const targetYm = declMonth || declDate.slice(0, 7);
      const [savedY, savedM] = targetYm.split('-');
      if (filterYear && filterYear !== savedY) setFilterYear(savedY);
      if (filterMonthNum && filterMonthNum !== savedM) setFilterMonthNum(savedM);
      resetForm();
      await loadRecords();
      if (fileToSave && saved.file_name) {
        const built = await buildAttachmentPreview(fileToSave, {
          fileName: saved.file_name,
          fileSize: saved.file_size_bytes || fileToSave.size,
          title: `${saved.model_name} Declaration`,
          subtitle: `${saved.declaration_date} · Saved locally`,
          onDownload: () => {
            void downloadAuthenticatedFile(`/api/production-declarations/${saved.id}/download`, saved.file_name);
          },
        });
        setPreview(built);
        window.setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save production declaration.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (r: ProductionDeclarationRecord) => {
    setEditingId(r.id);
    setDeclDate(r.declaration_date);
    setDeclMonth(r.declaration_month);
    setDeclNo(r.declaration_no || '');
    setModelName(r.model_name);
    setShiftId(r.shift_id ? String(r.shift_id) : defaultShiftId);
    setStageName(r.stage_name || '');
    setDeclaredQty(String(r.declared_qty));
    setDeclaredBy(r.declared_by || '');
    setVerifiedBy(r.verified_by || '');
    setStatus(r.status);
    setRemarks(r.remarks || '');
    setSelectedFile(null);
    setRemoveExistingFile(false);
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await api.deleteProductionDeclaration(confirmDelete.id);
      if (editingId === confirmDelete.id) resetForm();
      setConfirmDelete(null);
      setPreview(null);
      await loadRecords();
      onNotify('success', 'Production declaration deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete declaration.');
    }
  };

  const stats = useMemo(() => {
    const totalQty = records.reduce((s, r) => s + r.declared_qty, 0);
    const approvedQty = records
      .filter((r) => r.status === 'Approved')
      .reduce((s, r) => s + r.declared_qty, 0);
    const pendingCount = records.filter(
      (r) => r.status === 'Declared' || r.status === 'Under Verification'
    ).length;
    return { count: records.length, totalQty, approvedQty, pendingCount };
  }, [records]);

  const exportCols = [
    { header: 'Date', key: 'date' },
    { header: 'Month', key: 'month' },
    { header: 'Declaration / Serial No.', key: 'decl_no' },
    { header: 'Model', key: 'model' },
    { header: 'Shift', key: 'shift' },
    { header: 'Stage / Section', key: 'stage' },
    { header: 'Declared Qty', key: 'qty' },
    { header: 'Declared By', key: 'declared_by' },
    { header: 'Verified By', key: 'verified_by' },
    { header: 'Status', key: 'status' },
    { header: 'Remarks', key: 'remarks' },
  ];

  const exportData = records.map((r) => ({
    date: r.declaration_date,
    month: formatMonthLabel(r.declaration_month),
    decl_no: r.declaration_no || '—',
    model: r.model_name,
    shift: r.shift_name || r.shift_code || '—',
    stage: r.stage_name || '—',
    qty: r.declared_qty,
    declared_by: r.declared_by || '—',
    verified_by: r.verified_by || '—',
    status: r.status,
    remarks: r.remarks || '—',
  }));

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Total Declarations</p>
          <p className="text-2xl font-bold font-mono-num text-white mt-1">{stats.count}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Total Declared Qty</p>
          <p className="text-2xl font-bold font-mono-num text-sky-400 mt-1">{stats.totalQty}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Approved Qty</p>
          <p className="text-2xl font-bold font-mono-num text-emerald-400 mt-1">{stats.approvedQty}</p>
        </div>
        <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <p className="text-xs text-slate-400">Pending Verification</p>
          <p className="text-2xl font-bold font-mono-num text-amber-400 mt-1">{stats.pendingCount}</p>
        </div>
      </div>

      {/* Add / Edit Production Declaration Form */}
      <form onSubmit={handleSubmit} className="p-5 rounded-lg bg-[#0c1a36] border border-[#1a315a] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <BadgeCheck className="w-4 h-4 text-emerald-400" />
              <span>{editingId ? `Edit Production Declaration #${editingId}` : 'Add Production Declaration'}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Record finished unit declarations, serial numbers, approvals, and supporting sign-off documents offline.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs text-white cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Declaration Date *</label>
            <input
              type="date"
              value={declDate}
              onChange={(e) => {
                setDeclDate(e.target.value);
                if (e.target.value.length >= 7) setDeclMonth(e.target.value.slice(0, 7));
              }}
              required
              className="dark-picker w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Declaration / Serial No.</label>
            <input
              type="text"
              value={declNo}
              onChange={(e) => setDeclNo(e.target.value)}
              placeholder="e.g., PD-2026-001"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Model *</label>
            <input
              type="text"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              required
              placeholder="Enter model name"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Shift</label>
            <select
              value={shiftId}
              onChange={(e) => setShiftId(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white"
            >
              {masterData.shifts.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.shift_name} ({s.start_time}–{s.end_time})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Stage / Section</label>
            <input
              type="text"
              value={stageName}
              onChange={(e) => setStageName(e.target.value)}
              placeholder="e.g., Final Assembly"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Declared Qty *</label>
            <input
              type="text"
              inputMode="decimal"
              value={declaredQty}
              onChange={(e) => setDeclaredQty(sanitizeDecimal(e.target.value))}
              required
              placeholder="Enter qty"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Declared By</label>
            <input
              type="text"
              value={declaredBy}
              onChange={(e) => setDeclaredBy(e.target.value)}
              placeholder="Supervisor name"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Verified / Approved By</label>
            <input
              type="text"
              value={verifiedBy}
              onChange={(e) => setVerifiedBy(e.target.value)}
              placeholder="QA / Manager name"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ProductionDeclarationStatus)}
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white"
            >
              {DECL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs text-slate-300 mb-1">Attach Declaration File (Optional, max 10 MB)</label>
            <input
              id="prod-decl-file-input"
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,.txt,.json,.png,.jpg,.jpeg"
              onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
              className="w-full px-3 py-1.5 rounded bg-[#071124] border border-[#223d6e] text-xs text-slate-200 file:mr-3 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-[#2563eb] file:text-white file:text-xs file:font-medium hover:file:bg-[#1d4ed8]"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs text-slate-300 mb-1">Remarks / Inspection Notes</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Enter clearance notes or remarks"
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-white placeholder-slate-500"
            />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {editingId ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : editingId ? 'Update' : 'Declare'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-2.5 py-2 rounded bg-slate-700 hover:bg-slate-600 text-white text-xs cursor-pointer"
                title="Reset"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Retrieval Filters & Exports */}
      <div className="p-4 rounded-lg bg-[#0c1a36] border border-[#1a315a] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Retrieve declarations by model, serial no., stage, supervisor, or remarks..."
              className="w-full pl-9 pr-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel('Production Declarations', 'BEML_Production_Declarations.xlsx', exportCols, exportData)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToPdf(
                  'PRODUCTION DECLARATION REGISTER',
                  `Entries: ${records.length}`,
                  'BEML_Production_Declarations.pdf',
                  exportCols,
                  exportData
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label className="block text-[11px] text-slate-300 mb-1">Filter by Month &amp; Year</label>
            <MonthYearSelect
              monthValue={filterMonthNum}
              yearValue={filterYear}
              onMonthChange={setFilterMonthNum}
              onYearChange={setFilterYear}
              allowAll
              monthAriaLabel="Filter declarations by Month"
              yearAriaLabel="Filter declarations by Year"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] text-slate-300 mb-1">Filter by Date</label>
            <DateFilterPicker
              value={filterDate}
              onChange={setFilterDate}
              placeholder="All Dates"
            />
          </div>
          <div className="lg:col-span-4">
            <label className="block text-[11px] text-slate-300 mb-1">Filter by Model</label>
            <input
              type="text"
              value={filterModel}
              onChange={(e) => setFilterModel(e.target.value)}
              placeholder="Filter by model name..."
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-slate-100 placeholder-slate-500"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] text-slate-300 mb-1">Filter by Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#071124] border border-[#223d6e] text-xs text-slate-100"
            >
              <option value="">All Statuses</option>
              {DECL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Saved Declarations Table + Inline Document Viewer */}
      <div ref={previewRef} className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 bg-[#0c234d] text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">Saved Production Declarations ({records.length})</h3>
            <p className="text-xs text-sky-200 mt-0.5">Stored permanently in your local database for retrieval anytime.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-b border-slate-300">
                <th className="py-2.5 px-4 font-semibold">Date / Month &amp; Year</th>
                <th className="py-2.5 px-3 font-semibold">Decl. / Serial No.</th>
                <th className="py-2.5 px-3 font-semibold">Model</th>
                <th className="py-2.5 px-3 font-semibold">Stage / Shift</th>
                <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                <th className="py-2.5 px-3 font-semibold">Declared / Verified</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">File</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Loading production declarations...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No production declarations recorded yet. Use the form above to add one.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-mono-num font-medium text-[#0c234d]">{r.declaration_date}</div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        {formatMonthLabel(r.declaration_month)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">{r.declaration_no || '—'}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{r.model_name}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{r.stage_name || '—'}</div>
                      <div className="text-[11px] text-slate-400">{r.shift_name || r.shift_code || ''}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#0c234d]">
                      {r.declared_qty}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{r.declared_by || '—'}</div>
                      {r.verified_by && <div className="text-[11px] text-emerald-700">✓ {r.verified_by}</div>}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-700">{r.status}</td>
                    <td className="py-2.5 px-3">
                      {r.file_name ? (
                        <button
                          type="button"
                          onClick={() => void handleOpenSaved(r)}
                          className="inline-flex items-center gap-1 text-sky-700 hover:underline cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[140px]">{r.file_name}</span>
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {r.file_name && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleOpenSaved(r)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadAuthenticatedFile(`/api/production-declarations/${r.id}/download`, r.file_name)
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0c234d] hover:bg-[#143570] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleEdit(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[11px] font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {preview && <InlineAttachmentPreview preview={preview} onClose={() => setPreview(null)} />}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg max-w-sm w-full p-6 space-y-4 shadow-xl">
            <h4 className="text-base font-bold">Delete Production Declaration?</h4>
            <p className="text-xs text-slate-600">
              Permanently remove the declaration for <strong>{confirmDelete.model_name}</strong> ({confirmDelete.declaration_date})?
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
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
