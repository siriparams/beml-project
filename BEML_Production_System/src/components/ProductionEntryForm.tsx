import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Save, RotateCcw, FileWarning } from 'lucide-react';
import { api } from '../api/client';
import type { MasterData, ProductionRecord, ShortfallStatus } from '../types';
import { buildFactualShortfallSummary, calculateProductionMetrics } from '../utils/calculations';

interface ProductionEntryFormProps {
  masterData: MasterData;
  editingRecord: ProductionRecord | null;
  onSaved: () => void;
  onCancelEdit: () => void;
}

export const ProductionEntryForm: React.FC<ProductionEntryFormProps> = ({
  masterData,
  editingRecord,
  onSaved,
  onCancelEdit,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  const [productionDate, setProductionDate] = useState(todayStr);
  const [lineId, setLineId] = useState<string>(String(masterData.lines[0]?.id || ''));
  const [machineId, setMachineId] = useState<string>('');
  const [productId, setProductId] = useState<string>(String(masterData.products[0]?.id || ''));
  const [partNumber, setPartNumber] = useState<string>(masterData.products[0]?.part_number || '');
  const [shiftId, setShiftId] = useState<string>(
    masterData.settings.default_shift_id || String(masterData.shifts[0]?.id || '1')
  );
  const [operatorName, setOperatorName] = useState('');
  const [targetQty, setTargetQty] = useState<string>('20');
  const [actualQty, setActualQty] = useState<string>('20');
  const [rejectedQty, setRejectedQty] = useState<string>('0');
  const [startTime, setStartTime] = useState('06:00');
  const [endTime, setEndTime] = useState('14:00');
  const [downtimeMinutes, setDowntimeMinutes] = useState<string>('0');
  const [downtimeReason, setDowntimeReason] = useState('');
  const [remarks, setRemarks] = useState('');

  // Mandatory Target Not Achieved Analysis fields
  const [primaryReasonId, setPrimaryReasonId] = useState<string>('');
  const [contributingReasons, setContributingReasons] = useState<string[]>([]);
  const [saDowntimeMinutes, setSaDowntimeMinutes] = useState<string>('');
  const [estimatedLoss, setEstimatedLoss] = useState<string>('');
  const [affectedMachineId, setAffectedMachineId] = useState<string>('');
  const [affectedShiftId, setAffectedShiftId] = useState<string>('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [preventiveAction, setPreventiveAction] = useState('');
  const [responsibleDeptId, setResponsibleDeptId] = useState<string>('');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [expectedResolutionDate, setExpectedResolutionDate] = useState('');
  const [operatorRemarks, setOperatorRemarks] = useState('');
  const [resolutionStatus, setResolutionStatus] = useState<ShortfallStatus>('Target Not Achieved');

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Populate form when editing
  useEffect(() => {
    if (editingRecord) {
      setProductionDate(editingRecord.production_date);
      setLineId(String(editingRecord.line_id));
      setMachineId(editingRecord.machine_id ? String(editingRecord.machine_id) : '');
      setProductId(String(editingRecord.product_id));
      setPartNumber(editingRecord.part_number);
      setShiftId(String(editingRecord.shift_id));
      setOperatorName(editingRecord.operator_name);
      setTargetQty(String(editingRecord.target_qty));
      setActualQty(String(editingRecord.actual_qty));
      setRejectedQty(String(editingRecord.rejected_qty));
      setStartTime(editingRecord.start_time || '06:00');
      setEndTime(editingRecord.end_time || '14:00');
      setDowntimeMinutes(String(editingRecord.downtime_minutes || 0));
      setDowntimeReason(editingRecord.downtime_reason || '');
      setRemarks(editingRecord.remarks || '');

      const sa = editingRecord.shortfall_analysis;
      setPrimaryReasonId(sa?.primary_reason_id ? String(sa.primary_reason_id) : '');
      setContributingReasons(sa?.contributing_reasons || []);
      setSaDowntimeMinutes(
        sa?.downtime_duration_minutes !== null && sa?.downtime_duration_minutes !== undefined
          ? String(sa.downtime_duration_minutes)
          : ''
      );
      setEstimatedLoss(
        sa?.estimated_production_loss !== null && sa?.estimated_production_loss !== undefined
          ? String(sa.estimated_production_loss)
          : ''
      );
      setAffectedMachineId(sa?.affected_machine_id ? String(sa.affected_machine_id) : '');
      setAffectedShiftId(sa?.affected_shift_id ? String(sa.affected_shift_id) : '');
      setCorrectiveAction(sa?.corrective_action || '');
      setPreventiveAction(sa?.preventive_action || '');
      setResponsibleDeptId(sa?.responsible_department_id ? String(sa.responsible_department_id) : '');
      setResponsiblePerson(sa?.responsible_person || '');
      setExpectedResolutionDate(sa?.expected_resolution_date || '');
      setOperatorRemarks(sa?.operator_remarks || '');
      setResolutionStatus(sa?.resolution_status || 'Target Not Achieved');
      setError('');
      setSuccessMsg('');
    }
  }, [editingRecord]);

  const filteredMachines = useMemo(
    () => masterData.machines.filter((m) => String(m.line_id) === lineId),
    [masterData.machines, lineId]
  );

  const filteredProducts = useMemo(() => {
    const lineProducts = masterData.products.filter((p) => String(p.default_line_id) === lineId);
    return lineProducts.length > 0 ? lineProducts : masterData.products;
  }, [masterData.products, lineId]);

  const handleLineChange = (newLineId: string) => {
    setLineId(newLineId);
    const matchingMachines = masterData.machines.filter((m) => String(m.line_id) === newLineId);
    setMachineId(matchingMachines[0] ? String(matchingMachines[0].id) : '');
    const matchingProducts = masterData.products.filter((p) => String(p.default_line_id) === newLineId);
    if (matchingProducts[0]) {
      setProductId(String(matchingProducts[0].id));
      setPartNumber(matchingProducts[0].part_number);
    }
  };

  const handleProductChange = (newProductId: string) => {
    setProductId(newProductId);
    const prod = masterData.products.find((p) => String(p.id) === newProductId);
    if (prod) setPartNumber(prod.part_number);
  };

  const handleShiftChange = (newShiftId: string) => {
    setShiftId(newShiftId);
    const shift = masterData.shifts.find((s) => String(s.id) === newShiftId);
    if (shift) {
      setStartTime(shift.start_time);
      setEndTime(shift.end_time);
    }
  };

  const toggleContributingReason = (reasonName: string) => {
    setContributingReasons((prev) =>
      prev.includes(reasonName) ? prev.filter((r) => r !== reasonName) : [...prev, reasonName]
    );
  };

  const tNum = Number(targetQty) || 0;
  const aNum = Number(actualQty) || 0;
  const rNum = Number(rejectedQty) || 0;
  const metrics = calculateProductionMetrics(tNum, aNum, rNum);
  const showShortfallSection = tNum > 0 && aNum < tNum;

  const selectedReasonObj = masterData.shortfall_reasons.find((r) => String(r.id) === primaryReasonId);
  const selectedDeptObj = masterData.departments.find((d) => String(d.id) === responsibleDeptId);

  const liveAnalysis = buildFactualShortfallSummary(
    {
      target_qty: tNum,
      actual_qty: aNum,
      shortfall_qty: metrics.shortfallQty,
      achievement_pct: metrics.achievementPct,
      downtime_minutes: Number(downtimeMinutes) || 0,
    },
    {
      primary_reason_name: selectedReasonObj?.reason_name || null,
      contributing_reasons: contributingReasons,
      downtime_duration_minutes: saDowntimeMinutes ? Number(saDowntimeMinutes) : null,
      operator_remarks: operatorRemarks,
      corrective_action: correctiveAction,
      preventive_action: preventiveAction,
      responsible_department_name: selectedDeptObj?.dept_name || null,
      responsible_person: responsiblePerson,
      expected_resolution_date: expectedResolutionDate,
      resolution_status: resolutionStatus,
    }
  );

  const resetForm = () => {
    setProductionDate(todayStr);
    setOperatorName('');
    setTargetQty('20');
    setActualQty('20');
    setRejectedQty('0');
    setDowntimeMinutes('0');
    setDowntimeReason('');
    setRemarks('');
    setPrimaryReasonId('');
    setContributingReasons([]);
    setSaDowntimeMinutes('');
    setEstimatedLoss('');
    setAffectedMachineId('');
    setAffectedShiftId('');
    setCorrectiveAction('');
    setPreventiveAction('');
    setResponsibleDeptId('');
    setResponsiblePerson('');
    setExpectedResolutionDate('');
    setOperatorRemarks('');
    setResolutionStatus('Target Not Achieved');
    setError('');
    if (editingRecord) onCancelEdit();
  };

  const handleSubmit = async (e: React.FormEvent, saveAsPending = false) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (tNum <= 0) {
      setError('Planned production target must be greater than zero.');
      return;
    }
    if (aNum < 0) {
      setError('Actual production quantity cannot be negative.');
      return;
    }
    if (rNum < 0 || rNum > aNum) {
      setError('Rejected quantity cannot be negative or exceed actual production.');
      return;
    }
    if (!operatorName.trim()) {
      setError('Please enter the operator or supervisor name.');
      return;
    }

    if (showShortfallSection && !saveAsPending) {
      if (!primaryReasonId) {
        setError(
          'STATUS: TARGET NOT ACHIEVED — Please select the Primary Reason for the shortfall before completing this entry.'
        );
        return;
      }
      if (operatorRemarks.trim().length < 5) {
        setError(
          'STATUS: TARGET NOT ACHIEVED — Please enter detailed operator remarks explaining why the target was not achieved.'
        );
        return;
      }
    }

    const payload = {
      production_date: productionDate,
      line_id: Number(lineId),
      machine_id: machineId ? Number(machineId) : null,
      product_id: Number(productId),
      part_number: partNumber.trim(),
      shift_id: Number(shiftId),
      operator_name: operatorName.trim(),
      target_qty: tNum,
      actual_qty: aNum,
      rejected_qty: rNum,
      start_time: startTime,
      end_time: endTime,
      downtime_minutes: Number(downtimeMinutes) || 0,
      downtime_reason: downtimeReason.trim(),
      remarks: remarks.trim(),
      allow_reason_pending: saveAsPending,
      shortfall_analysis: showShortfallSection
        ? {
            primary_reason_id: primaryReasonId ? Number(primaryReasonId) : null,
            contributing_reasons: contributingReasons,
            downtime_duration_minutes: saDowntimeMinutes !== '' ? Number(saDowntimeMinutes) : null,
            estimated_production_loss: estimatedLoss !== '' ? Number(estimatedLoss) : null,
            affected_machine_id: affectedMachineId ? Number(affectedMachineId) : machineId ? Number(machineId) : null,
            affected_shift_id: affectedShiftId ? Number(affectedShiftId) : Number(shiftId),
            corrective_action: correctiveAction.trim(),
            preventive_action: preventiveAction.trim(),
            responsible_department_id: responsibleDeptId ? Number(responsibleDeptId) : null,
            responsible_person: responsiblePerson.trim(),
            expected_resolution_date: expectedResolutionDate,
            operator_remarks: operatorRemarks.trim(),
            resolution_status: saveAsPending ? 'Reason Pending' : resolutionStatus,
          }
        : null,
    };

    setSaving(true);
    try {
      if (editingRecord) {
        await api.updateProductionRecord(editingRecord.id, payload);
        setSuccessMsg(`Production record #${editingRecord.id} updated successfully.`);
      } else {
        await api.createProductionRecord(payload);
        setSuccessMsg('Production record saved to local database and dashboard metrics updated.');
        resetForm();
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save production record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg bg-white text-slate-900 border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 bg-[#0c234d] text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">
              {editingRecord
                ? `Edit Production Record #${editingRecord.id} (${editingRecord.production_date})`
                : 'Daily Shift Production Data Entry'}
            </h2>
            <p className="text-xs text-sky-200 mt-0.5">
              Enter shift target and actual output. Below-target entries automatically trigger mandatory Shortfall Reason Analysis.
            </p>
          </div>
          {editingRecord && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={(e) => handleSubmit(e, false)} className="p-6 space-y-6">
          {error && (
            <div className="p-4 rounded bg-rose-50 border border-rose-300 text-rose-900 text-sm flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-4 rounded bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Core Production Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Production Date *</label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                required
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Production Line *</label>
              <select
                value={lineId}
                onChange={(e) => handleLineChange(e.target.value)}
                required
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {masterData.lines.map((l) => (
                  <option key={l.id} value={String(l.id)}>
                    {l.line_code} — {l.line_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Machine / Equipment</label>
              <select
                value={machineId}
                onChange={(e) => setMachineId(e.target.value)}
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                <option value="">Not machine-specific / Whole Line</option>
                {filteredMachines.map((m) => (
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
                onChange={(e) => handleShiftChange(e.target.value)}
                required
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {masterData.shifts.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.shift_name} ({s.start_time}–{s.end_time})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Product / Component Name (BEML Model) *
              </label>
              <select
                value={productId}
                onChange={(e) => handleProductChange(e.target.value)}
                required
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {filteredProducts.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.model_code} — {p.product_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Part Number *</label>
              <input
                type="text"
                value={partNumber}
                onChange={(e) => setPartNumber(e.target.value)}
                required
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Operator / Supervisor *
              </label>
              <input
                type="text"
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                required
                placeholder="e.g., R. Mahesh Kumar"
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>
          </div>

          {/* Quantities & Live Calculation Strip */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Planned Target *</label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={targetQty}
                  onChange={(e) => setTargetQty(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num font-bold focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Actual Produced *</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={actualQty}
                  onChange={(e) => setActualQty(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num font-bold focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rejected Qty</label>
                <input
                  type="number"
                  min={0}
                  max={aNum}
                  step="any"
                  value={rejectedQty}
                  onChange={(e) => setRejectedQty(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Downtime (min)</label>
                <input
                  type="number"
                  min={0}
                  value={downtimeMinutes}
                  onChange={(e) => setDowntimeMinutes(e.target.value)}
                  className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num"
                />
              </div>
            </div>

            {/* Real-time Computed Verification Metrics */}
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <span className="text-slate-500">Shortfall: </span>
                  <span
                    className={`font-mono-num font-bold ${
                      metrics.shortfallQty > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {metrics.shortfallQty} units
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Achievement: </span>
                  <span className="font-mono-num font-bold text-slate-900">
                    {metrics.achievementPct.toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Good Qty: </span>
                  <span className="font-mono-num font-bold text-slate-900">{metrics.goodQty}</span>
                </div>
                <div>
                  <span className="text-slate-500">Rejection Rate: </span>
                  <span className="font-mono-num font-bold text-slate-900">
                    {metrics.rejectionRatePct.toFixed(2)}%
                  </span>
                </div>
              </div>

              <div className="font-bold">
                {showShortfallSection ? (
                  <span className="text-rose-700 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>STATUS: TARGET NOT ACHIEVED</span>
                  </span>
                ) : (
                  <span className="text-emerald-700 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>STATUS: TARGET ACHIEVED</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* General Downtime & Remarks */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason for Downtime (if applicable)
              </label>
              <input
                type="text"
                value={downtimeReason}
                onChange={(e) => setDowntimeReason(e.target.value)}
                placeholder="Enter only observed downtime cause (do not assume)"
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Production Shift Remarks
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="General shift log notes"
                className="w-full px-3 py-2 rounded border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>
          </div>

          {/* AUTOMATIC MANDATORY SHORTFALL ANALYSIS SECTION */}
          {showShortfallSection && (
            <div className="rounded-lg border border-rose-300 bg-rose-50/40 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rose-200">
                <div className="flex items-center gap-2">
                  <FileWarning className="w-5 h-5 text-rose-700" />
                  <div>
                    <h3 className="text-sm font-bold text-rose-900">
                      STATUS: TARGET NOT ACHIEVED — Mandatory Shortfall Analysis
                    </h3>
                    <p className="text-xs text-rose-800">
                      Shortfall of {metrics.shortfallQty} unit(s) detected ({metrics.achievementPct.toFixed(1)}% achieved). Record the actual reason and operator remarks below.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Primary Reason for Shortfall *
                  </label>
                  <select
                    value={primaryReasonId}
                    onChange={(e) => setPrimaryReasonId(e.target.value)}
                    className="w-full px-3 py-2 rounded border border-rose-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                  >
                    <option value="">-- Select Actual Primary Reason --</option>
                    {masterData.shortfall_reasons.map((r) => (
                      <option key={r.id} value={String(r.id)}>
                        {r.reason_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Shortfall Resolution Status
                  </label>
                  <select
                    value={resolutionStatus}
                    onChange={(e) => setResolutionStatus(e.target.value as ShortfallStatus)}
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                  >
                    <option value="Target Not Achieved">Target Not Achieved</option>
                    <option value="Under Investigation">Under Investigation</option>
                    <option value="Corrective Action in Progress">Corrective Action in Progress</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Shortfall Downtime Duration (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={saDowntimeMinutes}
                    onChange={(e) => setSaDowntimeMinutes(e.target.value)}
                    placeholder="Enter actual minutes if applicable"
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num"
                  />
                </div>
              </div>

              {/* Contributing Reasons (Multiple Selection) */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-2">
                  Contributing Reasons (Optional — select any secondary factors)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {masterData.shortfall_reasons.map((r) => {
                    const checked = contributingReasons.includes(r.reason_name);
                    return (
                      <label
                        key={r.id}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#0c234d] text-white border-[#0c234d]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleContributingReason(r.reason_name)}
                          className="accent-sky-500"
                        />
                        <span className="truncate">{r.reason_name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Mandatory Operator Remarks */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Detailed Operator Remarks (Mandatory — enter factual shopfloor explanation) *
                </label>
                <textarea
                  rows={3}
                  value={operatorRemarks}
                  onChange={(e) => setOperatorRemarks(e.target.value)}
                  placeholder="Describe the exact event, stoppage, material shortage, or tooling issue observed during the shift..."
                  className="w-full px-3 py-2 rounded border border-rose-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {/* Additional Shortfall Accountability Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Estimated Production Loss (Units)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={estimatedLoss}
                    onChange={(e) => setEstimatedLoss(e.target.value)}
                    placeholder={`e.g. ${metrics.shortfallQty}`}
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Responsible Department
                  </label>
                  <select
                    value={responsibleDeptId}
                    onChange={(e) => setResponsibleDeptId(e.target.value)}
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm"
                  >
                    <option value="">-- Select Department --</option>
                    {masterData.departments.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.dept_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Responsible Person
                  </label>
                  <input
                    type="text"
                    value={responsiblePerson}
                    onChange={(e) => setResponsiblePerson(e.target.value)}
                    placeholder="Officer / Engineer name"
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expected Resolution Date
                  </label>
                  <input
                    type="date"
                    value={expectedResolutionDate}
                    onChange={(e) => setExpectedResolutionDate(e.target.value)}
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Affected Machine / Station
                  </label>
                  <select
                    value={affectedMachineId}
                    onChange={(e) => setAffectedMachineId(e.target.value)}
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm"
                  >
                    <option value="">Same as Production Entry</option>
                    {masterData.machines.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.machine_code} — {m.machine_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Affected Shift
                  </label>
                  <select
                    value={affectedShiftId}
                    onChange={(e) => setAffectedShiftId(e.target.value)}
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm"
                  >
                    <option value="">Same as Production Entry</option>
                    {masterData.shifts.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.shift_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Corrective Action Taken
                  </label>
                  <input
                    type="text"
                    value={correctiveAction}
                    onChange={(e) => setCorrectiveAction(e.target.value)}
                    placeholder="Immediate containment action taken"
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Preventive Action Proposed
                  </label>
                  <input
                    type="text"
                    value={preventiveAction}
                    onChange={(e) => setPreventiveAction(e.target.value)}
                    placeholder="Long-term recurrence prevention"
                    className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>

              {/* Live Factual Shortfall Analysis Preview (Strict Non-Fabrication Rule) */}
              <div className="p-4 rounded bg-[#0c1a36] text-slate-100 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-sky-300">
                    Factual Shortfall Summary (Generated Strictly From Recorded Entries)
                  </span>
                  {liveAnalysis.requiresInvestigation && (
                    <span className="text-amber-300 font-medium">Further Investigation Required</span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-slate-200">{liveAnalysis.summaryText}</p>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Form</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {showShortfallSection && (!primaryReasonId || operatorRemarks.trim().length < 5) && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={(e) => handleSubmit(e, true)}
                  className="px-4 py-2 rounded border border-amber-500 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer"
                >
                  Save as Reason Pending (Incomplete)
                </button>
              )}

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#0c234d] hover:bg-[#153570] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving
                    ? 'Saving...'
                    : editingRecord
                    ? 'Update Production Record'
                    : 'Save Production Record'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
