import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, FilterX } from 'lucide-react';
import type { DowntimeRecord, MasterData, ProductionRecord, QualityRecord } from '../types';
import { exportRowsToExcel, exportRowsToPdf, type ExportColumn } from '../utils/exporters';

type ReportType =
  | 'shortfall_analysis'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'line_wise'
  | 'shift_wise'
  | 'target_vs_actual'
  | 'reason_wise'
  | 'downtime'
  | 'quality';

interface ReportsViewProps {
  records: ProductionRecord[];
  downtimeRecords: DowntimeRecord[];
  qualityRecords: QualityRecord[];
  masterData: MasterData;
}

const REPORT_CATALOG: Array<{ id: ReportType; title: string; subtitle: string }> = [
  {
    id: 'shortfall_analysis',
    title: 'PRODUCTION TARGET NOT ACHIEVED – REASON ANALYSIS REPORT',
    subtitle: 'Dedicated management audit of every below-target run, primary reason, remarks, and accountability',
  },
  {
    id: 'daily',
    title: 'Daily Production Report',
    subtitle: 'Day-by-day consolidated target, actual, shortfall, and achievement summary',
  },
  {
    id: 'weekly',
    title: 'Weekly Production Report',
    subtitle: 'ISO week aggregated production output and shortfall tracking',
  },
  {
    id: 'monthly',
    title: 'Monthly Production Report',
    subtitle: 'Monthly production performance aligned with BEML rollout schedule',
  },
  {
    id: 'line_wise',
    title: 'Line-Wise Production Report',
    subtitle: 'Consolidated performance per Mysore Complex production line',
  },
  {
    id: 'shift_wise',
    title: 'Shift-Wise Production Report',
    subtitle: 'Shift A / B / C / General comparison of output, shortfalls, and downtime',
  },
  {
    id: 'target_vs_actual',
    title: 'Target vs Actual Production Report',
    subtitle: 'Detailed record-level target variance and rejection breakdown',
  },
  {
    id: 'reason_wise',
    title: 'Reason-Wise Shortfall Report',
    subtitle: 'Incidents and missed production units grouped by recorded primary reason',
  },
  {
    id: 'downtime',
    title: 'Machine & Line Downtime Report',
    subtitle: 'Recorded equipment stoppages, categories, durations, and maintenance actions',
  },
  {
    id: 'quality',
    title: 'Quality & Rejection Report',
    subtitle: 'Inspected output, accepted good quantity, rejections, rework, and rejection rate (%)',
  },
];

function getWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const start = new Date(d.getFullYear(), 0, 1);
  const diffDays = Math.floor((d.getTime() - start.getTime()) / 86400000);
  const week = Math.ceil((diffDays + start.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  records,
  downtimeRecords,
  qualityRecords,
  masterData,
}) => {
  const [reportType, setReportType] = useState<ReportType>('shortfall_analysis');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [lineId, setLineId] = useState('');
  const [productId, setProductId] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const filteredProd = useMemo(
    () =>
      records.filter((r) => {
        if (dateFrom && r.production_date < dateFrom) return false;
        if (dateTo && r.production_date > dateTo) return false;
        if (lineId && String(r.line_id) !== lineId) return false;
        if (productId && String(r.product_id) !== productId) return false;
        if (shiftId && String(r.shift_id) !== shiftId) return false;
        if (reasonId && String(r.shortfall_analysis?.primary_reason_id || '') !== reasonId)
          return false;
        if (statusFilter && r.status !== statusFilter) return false;
        return true;
      }),
    [records, dateFrom, dateTo, lineId, productId, shiftId, reasonId, statusFilter]
  );

  const filteredDowntime = useMemo(
    () =>
      downtimeRecords.filter((r) => {
        if (dateFrom && r.production_date < dateFrom) return false;
        if (dateTo && r.production_date > dateTo) return false;
        if (lineId && String(r.line_id) !== lineId) return false;
        if (shiftId && String(r.shift_id) !== shiftId) return false;
        return true;
      }),
    [downtimeRecords, dateFrom, dateTo, lineId, shiftId]
  );

  const filteredQuality = useMemo(
    () =>
      qualityRecords.filter((r) => {
        if (dateFrom && r.inspection_date < dateFrom) return false;
        if (dateTo && r.inspection_date > dateTo) return false;
        if (lineId && String(r.line_id) !== lineId) return false;
        if (productId && String(r.product_id) !== productId) return false;
        if (shiftId && String(r.shift_id) !== shiftId) return false;
        return true;
      }),
    [qualityRecords, dateFrom, dateTo, lineId, productId, shiftId]
  );

  const reportMeta = REPORT_CATALOG.find((c) => c.id === reportType)!;

  const { columns, rows } = useMemo<{
    columns: ExportColumn[];
    rows: Array<Record<string, string | number>>;
  }>(() => {
    if (reportType === 'shortfall_analysis') {
      const below = filteredProd.filter((r) => r.actual_qty < r.target_qty);
      return {
        columns: [
          { header: 'Date', key: 'date' },
          { header: 'Line', key: 'line' },
          { header: 'Shift', key: 'shift' },
          { header: 'Target', key: 'target' },
          { header: 'Actual', key: 'actual' },
          { header: 'Shortfall', key: 'shortfall' },
          { header: 'Ach. %', key: 'ach' },
          { header: 'Primary Reason', key: 'reason' },
          { header: 'Detailed Remarks', key: 'remarks' },
          { header: 'Downtime (m)', key: 'downtime' },
          { header: 'Corrective Action', key: 'corrective' },
          { header: 'Responsible Dept.', key: 'dept' },
          { header: 'Resolution Status', key: 'status' },
        ],
        rows: below.map((r) => ({
          date: r.production_date,
          line: `${r.line_code} (${r.model_code})`,
          shift: r.shift_code || '',
          target: r.target_qty,
          actual: r.actual_qty,
          shortfall: r.shortfall_qty,
          ach: `${r.achievement_pct.toFixed(1)}%`,
          reason: r.shortfall_analysis?.primary_reason_name || 'Reason Pending',
          remarks: r.shortfall_analysis?.operator_remarks || r.remarks || 'Pending',
          downtime:
            r.shortfall_analysis?.downtime_duration_minutes ?? r.downtime_minutes ?? 0,
          corrective: r.shortfall_analysis?.corrective_action || 'Not yet recorded',
          dept: r.shortfall_analysis?.responsible_department_name || 'Unassigned',
          status: r.status,
        })),
      };
    }

    if (reportType === 'daily' || reportType === 'weekly' || reportType === 'monthly') {
      const grouped = new Map<
        string,
        { period: string; records: number; target: number; actual: number; shortfall: number; rejected: number; downtime: number }
      >();
      for (const r of filteredProd) {
        const key =
          reportType === 'daily'
            ? r.production_date
            : reportType === 'weekly'
            ? getWeekKey(r.production_date)
            : r.production_date.slice(0, 7);
        const cur = grouped.get(key) || {
          period: key,
          records: 0,
          target: 0,
          actual: 0,
          shortfall: 0,
          rejected: 0,
          downtime: 0,
        };
        cur.records += 1;
        cur.target += r.target_qty;
        cur.actual += r.actual_qty;
        cur.shortfall += r.shortfall_qty;
        cur.rejected += r.rejected_qty;
        cur.downtime += r.downtime_minutes;
        grouped.set(key, cur);
      }
      const list = Array.from(grouped.values()).sort((a, b) => b.period.localeCompare(a.period));
      return {
        columns: [
          { header: reportType === 'daily' ? 'Date' : reportType === 'weekly' ? 'Week' : 'Month', key: 'period' },
          { header: 'Entries', key: 'records' },
          { header: 'Target Qty', key: 'target' },
          { header: 'Actual Qty', key: 'actual' },
          { header: 'Shortfall', key: 'shortfall' },
          { header: 'Achievement %', key: 'ach' },
          { header: 'Rejected Qty', key: 'rejected' },
          { header: 'Downtime (min)', key: 'downtime' },
        ],
        rows: list.map((g) => ({
          period: g.period,
          records: g.records,
          target: g.target,
          actual: g.actual,
          shortfall: g.shortfall,
          ach: g.target > 0 ? `${((g.actual / g.target) * 100).toFixed(1)}%` : '0.0%',
          rejected: g.rejected,
          downtime: g.downtime,
        })),
      };
    }

    if (reportType === 'line_wise') {
      const grouped = new Map<
        string,
        { line: string; entries: number; target: number; actual: number; shortfall: number; rejected: number; downtime: number }
      >();
      for (const r of filteredProd) {
        const key = `${r.line_code} — ${r.line_name}`;
        const cur = grouped.get(key) || {
          line: key,
          entries: 0,
          target: 0,
          actual: 0,
          shortfall: 0,
          rejected: 0,
          downtime: 0,
        };
        cur.entries += 1;
        cur.target += r.target_qty;
        cur.actual += r.actual_qty;
        cur.shortfall += r.shortfall_qty;
        cur.rejected += r.rejected_qty;
        cur.downtime += r.downtime_minutes;
        grouped.set(key, cur);
      }
      return {
        columns: [
          { header: 'Production Line', key: 'line' },
          { header: 'Shifts Logged', key: 'entries' },
          { header: 'Target', key: 'target' },
          { header: 'Actual', key: 'actual' },
          { header: 'Shortfall', key: 'shortfall' },
          { header: 'Ach. %', key: 'ach' },
          { header: 'Rejected', key: 'rejected' },
          { header: 'Downtime (m)', key: 'downtime' },
        ],
        rows: Array.from(grouped.values()).map((g) => ({
          line: g.line,
          entries: g.entries,
          target: g.target,
          actual: g.actual,
          shortfall: g.shortfall,
          ach: g.target > 0 ? `${((g.actual / g.target) * 100).toFixed(1)}%` : '0.0%',
          rejected: g.rejected,
          downtime: g.downtime,
        })),
      };
    }

    if (reportType === 'shift_wise') {
      const grouped = new Map<
        string,
        { shift: string; entries: number; target: number; actual: number; shortfall: number; downtime: number }
      >();
      for (const r of filteredProd) {
        const key = r.shift_name || r.shift_code || 'Shift';
        const cur = grouped.get(key) || {
          shift: key,
          entries: 0,
          target: 0,
          actual: 0,
          shortfall: 0,
          downtime: 0,
        };
        cur.entries += 1;
        cur.target += r.target_qty;
        cur.actual += r.actual_qty;
        cur.shortfall += r.shortfall_qty;
        cur.downtime += r.downtime_minutes;
        grouped.set(key, cur);
      }
      return {
        columns: [
          { header: 'Shift', key: 'shift' },
          { header: 'Entries', key: 'entries' },
          { header: 'Target', key: 'target' },
          { header: 'Actual', key: 'actual' },
          { header: 'Shortfall', key: 'shortfall' },
          { header: 'Ach. %', key: 'ach' },
          { header: 'Downtime (m)', key: 'downtime' },
        ],
        rows: Array.from(grouped.values()).map((g) => ({
          shift: g.shift,
          entries: g.entries,
          target: g.target,
          actual: g.actual,
          shortfall: g.shortfall,
          ach: g.target > 0 ? `${((g.actual / g.target) * 100).toFixed(1)}%` : '0.0%',
          downtime: g.downtime,
        })),
      };
    }

    if (reportType === 'reason_wise') {
      const below = filteredProd.filter((r) => r.actual_qty < r.target_qty);
      const grouped = new Map<
        string,
        { reason: string; incidents: number; shortfall: number; downtime: number }
      >();
      for (const r of below) {
        const key = r.shortfall_analysis?.primary_reason_name || 'Reason Pending';
        const cur = grouped.get(key) || { reason: key, incidents: 0, shortfall: 0, downtime: 0 };
        cur.incidents += 1;
        cur.shortfall += r.shortfall_qty;
        cur.downtime += r.shortfall_analysis?.downtime_duration_minutes ?? r.downtime_minutes ?? 0;
        grouped.set(key, cur);
      }
      const list = Array.from(grouped.values()).sort((a, b) => b.shortfall - a.shortfall);
      const totalSf = list.reduce((s, x) => s + x.shortfall, 0);
      return {
        columns: [
          { header: 'Primary Shortfall Reason', key: 'reason' },
          { header: 'Incidents', key: 'incidents' },
          { header: 'Total Shortfall Units', key: 'shortfall' },
          { header: 'Share of Shortfall %', key: 'share' },
          { header: 'Recorded Downtime (m)', key: 'downtime' },
        ],
        rows: list.map((g) => ({
          reason: g.reason,
          incidents: g.incidents,
          shortfall: g.shortfall,
          share: totalSf > 0 ? `${((g.shortfall / totalSf) * 100).toFixed(1)}%` : '0.0%',
          downtime: g.downtime,
        })),
      };
    }

    if (reportType === 'downtime') {
      return {
        columns: [
          { header: 'Date', key: 'date' },
          { header: 'Line', key: 'line' },
          { header: 'Machine', key: 'machine' },
          { header: 'Shift', key: 'shift' },
          { header: 'Time Window', key: 'window' },
          { header: 'Minutes', key: 'minutes' },
          { header: 'Category', key: 'category' },
          { header: 'Detailed Reason', key: 'reason' },
          { header: 'Maintenance Action', key: 'action' },
          { header: 'Status', key: 'status' },
        ],
        rows: filteredDowntime.map((d) => ({
          date: d.production_date,
          line: d.line_code || '',
          machine: d.machine_name || 'Line-wide',
          shift: d.shift_name || '',
          window: `${d.start_time}-${d.end_time}`,
          minutes: d.total_minutes,
          category: d.downtime_category,
          reason: d.detailed_reason,
          action: d.maintenance_action || '—',
          status: d.resolution_status,
        })),
      };
    }

    if (reportType === 'quality') {
      return {
        columns: [
          { header: 'Date', key: 'date' },
          { header: 'Line', key: 'line' },
          { header: 'Model / Part No.', key: 'product' },
          { header: 'Shift', key: 'shift' },
          { header: 'Total Prod.', key: 'total' },
          { header: 'Accepted (Good)', key: 'accepted' },
          { header: 'Rejected', key: 'rejected' },
          { header: 'Rework', key: 'rework' },
          { header: 'Rej. Rate %', key: 'rate' },
          { header: 'Rejection Reason', key: 'reason' },
        ],
        rows: filteredQuality.map((q) => ({
          date: q.inspection_date,
          line: q.line_code || '',
          product: `${q.model_code} (${q.part_number})`,
          shift: q.shift_name || '',
          total: q.total_production,
          accepted: q.accepted_qty,
          rejected: q.rejected_qty,
          rework: q.rework_qty,
          rate: `${q.rejection_rate_pct.toFixed(2)}%`,
          reason: q.rejection_reason || '—',
        })),
      };
    }

    // Target vs Actual Report
    return {
      columns: [
        { header: 'Date', key: 'date' },
        { header: 'Line', key: 'line' },
        { header: 'Model', key: 'model' },
        { header: 'Part No.', key: 'part' },
        { header: 'Shift', key: 'shift' },
        { header: 'Target', key: 'target' },
        { header: 'Actual', key: 'actual' },
        { header: 'Shortfall', key: 'shortfall' },
        { header: 'Ach. %', key: 'ach' },
        { header: 'Good Qty', key: 'good' },
        { header: 'Rejected', key: 'rejected' },
        { header: 'Status', key: 'status' },
      ],
      rows: filteredProd.map((r) => ({
        date: r.production_date,
        line: r.line_code || '',
        model: r.model_code || '',
        part: r.part_number,
        shift: r.shift_code || '',
        target: r.target_qty,
        actual: r.actual_qty,
        shortfall: r.shortfall_qty,
        ach: `${r.achievement_pct.toFixed(1)}%`,
        good: r.good_qty,
        rejected: r.rejected_qty,
        status: r.status,
      })),
    };
  }, [reportType, filteredProd, filteredDowntime, filteredQuality]);

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setLineId('');
    setProductId('');
    setShiftId('');
    setReasonId('');
    setStatusFilter('');
  };

  const safeFileSlug = reportType === 'shortfall_analysis'
    ? 'BEML_Production_Target_Not_Achieved_Reason_Analysis'
    : `BEML_${reportType}_report`;

  return (
    <div className="space-y-5">
      {/* Report Selector & Filter Panel */}
      <div className="p-5 rounded-lg bg-[#0c1a36] border border-[#1a315a] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[280px]">
            <label className="block text-xs text-slate-400 mb-1">Select Management Report</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="w-full max-w-xl px-3.5 py-2.5 rounded bg-[#071124] border border-[#2a4a82] text-white text-sm font-semibold focus:outline-none focus:ring-1 focus:ring-sky-400"
            >
              {REPORT_CATALOG.map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(reportMeta.title, `${safeFileSlug}.xlsx`, columns, rows)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToPdf(
                  reportMeta.title,
                  `Rows: ${rows.length}${dateFrom || dateTo ? ` | Range: ${dateFrom || 'Start'} to ${dateTo || 'Latest'}` : ''}`,
                  `${safeFileSlug}.pdf`,
                  columns,
                  rows
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>Export PDF (.pdf)</span>
            </button>
          </div>
        </div>

        {/* All 6 Required Filters */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-3 border-t border-[#182e57]">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Date From"
            className="px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Date To"
            className="px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          />
          <select
            value={lineId}
            onChange={(e) => setLineId(e.target.value)}
            className="px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          >
            <option value="">All Lines</option>
            {masterData.lines.map((l) => (
              <option key={l.id} value={String(l.id)}>
                {l.line_code}
              </option>
            ))}
          </select>
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          >
            <option value="">All Products</option>
            {masterData.products.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.model_code}
              </option>
            ))}
          </select>
          <select
            value={shiftId}
            onChange={(e) => setShiftId(e.target.value)}
            className="px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          >
            <option value="">All Shifts</option>
            {masterData.shifts.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.shift_code}
              </option>
            ))}
          </select>
          <select
            value={reasonId}
            onChange={(e) => setReasonId(e.target.value)}
            className="px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
          >
            <option value="">All Shortfall Reasons</option>
            {masterData.shortfall_reasons.map((r) => (
              <option key={r.id} value={String(r.id)}>
                {r.reason_name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1.5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 rounded bg-[#071124] border border-[#223d6e] text-slate-100 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="Target Achieved">Target Achieved</option>
              <option value="Target Not Achieved">Target Not Achieved</option>
              <option value="Reason Pending">Reason Pending</option>
              <option value="Under Investigation">Under Investigation</option>
              <option value="Corrective Action in Progress">Corrective Action</option>
              <option value="Resolved">Resolved</option>
            </select>
            <button
              type="button"
              onClick={clearFilters}
              title="Reset Filters"
              className="p-2 rounded bg-[#142952] hover:bg-[#1d396e] text-slate-200 cursor-pointer"
            >
              <FilterX className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Rendered Report Preview Table */}
      <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0c234d]">{reportMeta.title}</h3>
            <p className="text-xs text-slate-600 mt-0.5">{reportMeta.subtitle}</p>
          </div>
          <span className="text-xs font-mono-num text-slate-600">{rows.length} row(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0c234d] text-white">
                {columns.map((c) => (
                  <th key={c.key} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-10 text-center text-slate-500">
                    No matching records for this report and filter selection.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className="py-2.5 px-3 align-top max-w-[260px] break-words tabular-nums"
                      >
                        {String(row[c.key] ?? '')}
                      </td>
                    ))}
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
