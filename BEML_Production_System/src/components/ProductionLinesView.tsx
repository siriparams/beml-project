import React, { useState } from 'react';
import { Factory, Layers, ClipboardList } from 'lucide-react';
import type { DashboardSummary, MasterData, ProductionRecord } from '../types';
import { formatMinutesAsHours } from '../utils/calculations';
import { StatusLabel } from './StatusText';

interface ProductionLinesViewProps {
  summary: DashboardSummary | null;
  masterData: MasterData;
  records: ProductionRecord[];
  onSelectLineForDashboard: (lineId: string) => void;
}

export const ProductionLinesView: React.FC<ProductionLinesViewProps> = ({
  summary,
  masterData,
  records,
  onSelectLineForDashboard,
}) => {
  const [activeTab, setActiveTab] = useState<'lines' | 'rollout'>('lines');
  const [selectedLineId, setSelectedLineId] = useState<string>('ALL');

  const lines = summary?.line_overview || [];
  const filteredLines =
    selectedLineId === 'ALL' ? lines : lines.filter((l) => String(l.line_id) === selectedLineId);

  const selectedRecords =
    selectedLineId === 'ALL'
      ? records
      : records.filter((r) => String(r.line_id) === selectedLineId);

  const dumpersPlan = masterData.rollout_plan.filter((r) => r.category === 'DUMPERS');
  const sprinklersPlan = masterData.rollout_plan.filter((r) => r.category === 'WATER SPRINKLERS');

  const sumPlan = (items: typeof masterData.rollout_plan) =>
    items.reduce(
      (acc, i) => ({
        fgiStart: acc.fgiStart + i.fgi_start_fy,
        prodSep: acc.prodSep + i.produced_upto_sep,
        soldSep: acc.soldSep + i.sold_conv_upto_sep,
        fgiSep: acc.fgiSep + i.fgi_sep_end,
        planFy: acc.planFy + i.prodn_plan_fy,
        octPlan: acc.octPlan + i.oct_plan,
        octCum: acc.octCum + i.oct_cum,
        novPlan: acc.novPlan + i.nov_plan,
        novCum: acc.novCum + i.nov_cum,
        decPlan: acc.decPlan + i.dec_plan,
        decCum: acc.decCum + i.dec_cum,
      }),
      {
        fgiStart: 0,
        prodSep: 0,
        soldSep: 0,
        fgiSep: 0,
        planFy: 0,
        octPlan: 0,
        octCum: 0,
        novPlan: 0,
        novCum: 0,
        decPlan: 0,
        decCum: 0,
      }
    );

  const dumperSub = sumPlan(dumpersPlan);
  const sprinklerSub = sumPlan(sprinklersPlan);
  const grandTotal = sumPlan(masterData.rollout_plan);

  return (
    <div className="space-y-6">
      {/* Sub-Navigation & Line Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 rounded-lg bg-[#0c1a36] border border-[#1a315a]">
          <button
            type="button"
            onClick={() => setActiveTab('lines')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'lines'
                ? 'bg-[#2563eb] text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Factory className="w-3.5 h-3.5" />
            <span>Production Lines Overview ({lines.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rollout')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'rollout'
                ? 'bg-[#2563eb] text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Roll Out Plan (PPP /GC-110) & Body Stock</span>
          </button>
        </div>

        {activeTab === 'lines' && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400">View Line:</label>
            <select
              value={selectedLineId}
              onChange={(e) => setSelectedLineId(e.target.value)}
              className="px-3 py-2 rounded bg-[#0c1a36] border border-[#223d6e] text-xs text-white focus:outline-none focus:ring-1 focus:ring-sky-400"
            >
              <option value="ALL">All Lines (Consolidated)</option>
              {masterData.lines.map((l) => (
                <option key={l.id} value={String(l.id)}>
                  {l.line_code} — {l.line_name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {activeTab === 'lines' ? (
        <>
          {/* Per-Line Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredLines.map((line) => {
              const machines = masterData.machines.filter((m) => m.line_id === line.line_id);
              return (
                <div
                  key={line.line_id}
                  className="p-5 rounded-lg bg-[#0c1a36] border border-[#1a315a] flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs text-sky-300 font-mono-num">
                        {line.line_code} · {machines.length} Stations/Equipment
                      </div>
                      <h3 className="text-base font-bold text-white mt-0.5">{line.line_name}</h3>
                      <p className="text-xs text-slate-400 mt-1">{line.products_label}</p>
                    </div>
                    <StatusLabel status={line.status} />
                  </div>

                  {/* Key Line Figures */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 py-3 border-y border-[#172c54] text-center">
                    <div>
                      <p className="text-[11px] text-slate-400">Target</p>
                      <p className="text-sm font-bold font-mono-num text-white mt-0.5">
                        {line.target_qty}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Actual</p>
                      <p className="text-sm font-bold font-mono-num text-sky-300 mt-0.5">
                        {line.actual_qty}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Shortfall</p>
                      <p
                        className={`text-sm font-bold font-mono-num mt-0.5 ${
                          line.shortfall_qty > 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {line.shortfall_qty}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Ach. %</p>
                      <p className="text-sm font-bold font-mono-num text-white mt-0.5">
                        {line.achievement_pct.toFixed(1)}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Downtime</p>
                      <p className="text-sm font-bold font-mono-num text-amber-300 mt-0.5">
                        {formatMinutesAsHours(line.downtime_minutes)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Rejected</p>
                      <p className="text-sm font-bold font-mono-num text-rose-300 mt-0.5">
                        {line.rejected_qty}
                      </p>
                    </div>
                  </div>

                  {/* Achievement Progress Bar */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-400">Latest Remark</span>
                      <button
                        type="button"
                        onClick={() => onSelectLineForDashboard(String(line.line_id))}
                        className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                      >
                        Filter Main Dashboard →
                      </button>
                    </div>
                    <p className="text-xs text-slate-300 truncate">{line.latest_remark}</p>
                    <div className="w-full h-2 rounded bg-[#071124] mt-3 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          line.achievement_pct >= 100
                            ? 'bg-emerald-500'
                            : line.achievement_pct >= 85
                            ? 'bg-sky-400'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(line.achievement_pct, 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Line Shift Records Table */}
          <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Line Production Log ({selectedRecords.length} records — Consolidated without double-counting)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0c234d] text-white">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Line</th>
                    <th className="py-2.5 px-4">Product / Part No.</th>
                    <th className="py-2.5 px-4">Shift</th>
                    <th className="py-2.5 px-3 text-right">Target</th>
                    <th className="py-2.5 px-3 text-right">Actual</th>
                    <th className="py-2.5 px-3 text-right">Shortfall</th>
                    <th className="py-2.5 px-3 text-right">Downtime</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedRecords.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-500">
                        No production records logged for this line yet.
                      </td>
                    </tr>
                  ) : (
                    selectedRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{r.production_date}</td>
                        <td className="py-2.5 px-4 font-medium">{r.line_code}</td>
                        <td className="py-2.5 px-4">
                          {r.model_code} <span className="text-slate-400">·</span>{' '}
                          <span className="font-mono-num text-slate-600">{r.part_number}</span>
                        </td>
                        <td className="py-2.5 px-4">{r.shift_code}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{r.target_qty}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{r.actual_qty}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-rose-700">
                          {r.shortfall_qty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{r.downtime_minutes}m</td>
                        <td className="py-2.5 px-4">
                          <StatusLabel status={r.status} lightSurface />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Official BEML Roll Out Plan — Oct, Nov, Dec 2026 (REF: PPP /GC-110) */
        <div className="space-y-6">
          <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-[#0c234d] text-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">ROLL OUT PLAN — Oct, Nov, Dec 2026</h3>
                <p className="text-xs text-sky-200 mt-0.5">
                  REF: PPP /GC-110 · Date: 01.10.2026 · Head Mysore Complex · Prod. Head SBU Mining-MC
                </p>
              </div>
              <div className="text-right text-xs font-mono-num">
                <div>FGI Value (01.04.2026): <span className="font-bold text-sky-300">₹ 102.6 Cr</span></div>
                <div>Prodn Plan 2026-27 (Rev-2) Value: <span className="font-bold text-emerald-300">₹ 387.8 Cr</span></div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 border-b border-slate-300">
                    <th className="py-2.5 px-3 font-semibold">SL</th>
                    <th className="py-2.5 px-3 font-semibold">Model & Technical Specification</th>
                    <th className="py-2.5 px-2 text-right font-semibold">FGI 1.4.26</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Prod upto Sep 26</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Sold/CONV Sep 26</th>
                    <th className="py-2.5 px-2 text-right font-semibold">FGI 30.09.26</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Plan 26-27 (Rev-2)</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Oct Plan</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Oct Cum</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Nov Plan</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Nov Cum</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Dec Plan</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Dec Cum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr className="bg-slate-200/80 font-bold text-[#0c234d]">
                    <td colSpan={13} className="py-2 px-3">DUMPERS</td>
                  </tr>
                  {dumpersPlan.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num text-slate-600">{row.sl_no}</td>
                      <td className="py-2 px-3">
                        <span className="font-semibold text-slate-900">{row.model_code}</span>
                        <span className="text-slate-500"> — {row.description}</span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.fgi_start_fy || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.produced_upto_sep || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.sold_conv_upto_sep || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.fgi_sep_end || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num font-semibold text-[#0c234d]">{row.prodn_plan_fy || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.oct_plan || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.oct_cum || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.nov_plan || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.nov_cum || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.dec_plan || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.dec_cum || '—'}</td>
                    </tr>
                  ))}
                  <tr className="bg-sky-50 font-bold text-slate-900">
                    <td colSpan={2} className="py-2 px-3">Sub Total — Dumpers</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.fgiStart}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.prodSep}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.soldSep}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.fgiSep}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.planFy}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.octPlan}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.octCum}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.novPlan}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.novCum}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.decPlan}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{dumperSub.decCum}</td>
                  </tr>

                  <tr className="bg-slate-200/80 font-bold text-[#0c234d]">
                    <td colSpan={13} className="py-2 px-3">WATER SPRINKLERS</td>
                  </tr>
                  {sprinklersPlan.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num text-slate-600">{row.sl_no}</td>
                      <td className="py-2 px-3">
                        <span className="font-semibold text-slate-900">{row.model_code}</span>
                        <span className="text-slate-500"> — {row.description}</span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.fgi_start_fy || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.produced_upto_sep || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.sold_conv_upto_sep || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.fgi_sep_end || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num font-semibold text-[#0c234d]">{row.prodn_plan_fy || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.oct_plan || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.oct_cum || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.nov_plan || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.nov_cum || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.dec_plan || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{row.dec_cum || '—'}</td>
                    </tr>
                  ))}
                  <tr className="bg-sky-50 font-bold text-slate-900">
                    <td colSpan={2} className="py-2 px-3">Sub Total — Water Sprinklers</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.fgiStart}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.prodSep}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.soldSep}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.fgiSep}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.planFy}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.octPlan}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.octCum}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.novPlan}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.novCum}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.decPlan}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{sprinklerSub.decCum}</td>
                  </tr>

                  <tr className="bg-[#0c234d] text-white font-bold">
                    <td colSpan={2} className="py-2.5 px-3">Total — Truck Mining (SBU Mining-MC)</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.fgiStart}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.prodSep}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.soldSep}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.fgiSep}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.planFy}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.octPlan}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.octCum}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.novPlan}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.novCum}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.decPlan}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num">{grandTotal.decCum}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Body Stock Status & Planning Notes from PDF */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#0c234d]" />
                <h3 className="text-sm font-bold text-slate-900">Body Stock Status (Section 3 — PPP /GC-110)</h3>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="py-2 px-4">Model</th>
                    <th className="py-2 px-4">Body Type</th>
                    <th className="py-2 px-4">Part Number</th>
                    <th className="py-2 px-3 text-right">Struck (CUM)</th>
                    <th className="py-2 px-3 text-right">Heap (CUM)</th>
                    <th className="py-2 px-3 text-right">Stock</th>
                    <th className="py-2 px-4">Status Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {masterData.body_stock.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold">{b.model_code}</td>
                      <td className="py-2.5 px-4">{b.body_type}</td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-700">{b.part_number}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{b.struck_cum}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{b.heap_cum}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#0c234d]">{b.stock_qty}</td>
                      <td className="py-2.5 px-4 text-slate-600">{b.status_notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-5 p-5 rounded-lg bg-[#0c1a36] border border-[#1a315a] text-xs space-y-3">
              <h3 className="text-sm font-bold text-white">Official Planning Notes (REF: PPP /GC-110)</h3>
              <ol className="space-y-2.5 text-slate-300 list-decimal list-inside leading-relaxed">
                <li>
                  One number DD1 NCL Scope equipment converted to DD1 PCCL scope equipment to meet sale plan of 34 nos.
                </li>
                <li>
                  EEE Div should plan 1 no BS-IV Engine in Oct 2026, since DW282 with AR Eng (BS-IV) &amp; All Trans is planned for Oct 2026.
                </li>
                <li>
                  02 number BH60M equipment converted to DW50.
                </li>
              </ol>
              <div className="pt-4 mt-4 border-t border-[#1a315a] grid grid-cols-2 gap-3 text-[11px] text-slate-400">
                <div>Signatories: DGM-Planning · DGM-Production</div>
                <div>Approval: Prod. Head SBU Mining-MC · Head Mysore Complex</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
