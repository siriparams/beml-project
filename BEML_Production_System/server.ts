import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  hashPassword,
  issueSessionToken,
  requireAuth,
  verifyPassword,
  verifyPlaintextConstantTime,
  verifySessionToken,
  type AuthenticatedRequest,
} from './src/server/auth.ts';
import { BACKUPS_DIR, getDb, seedDemoTransactions } from './src/server/db.ts';
import type { ShortfallStatus } from './src/types.ts';
import { calculateProductionMetrics, deriveRecordStatus } from './src/utils/calculations.ts';


const IS_PROD = process.env.NODE_ENV === 'production';
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0
  ? cliPort
  : IS_PROD
  ? Number(process.env.PORT) || 3000
  : 3000;

function parsePositiveInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function parseNonNegativeNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function safeJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      }
    } catch {
      return [];
    }
  }
  return [];
}

function hydrateProductionRecord(row: Record<string, unknown>) {
  const analysisId = row.sa_id as number | null;
  return {
    id: row.id,
    production_date: row.production_date,
    line_id: row.line_id,
    line_code: row.line_code,
    line_name: row.line_name,
    machine_id: row.machine_id,
    machine_code: row.machine_code,
    machine_name: row.machine_name,
    product_id: row.product_id,
    model_code: row.model_code,
    product_name: row.product_name,
    part_number: row.part_number,
    shift_id: row.shift_id,
    shift_code: row.shift_code,
    shift_name: row.shift_name,
    operator_name: row.operator_name,
    target_qty: row.target_qty,
    actual_qty: row.actual_qty,
    rejected_qty: row.rejected_qty,
    good_qty: row.good_qty,
    shortfall_qty: row.shortfall_qty,
    achievement_pct: row.achievement_pct,
    rejection_rate_pct: row.rejection_rate_pct,
    start_time: row.start_time,
    end_time: row.end_time,
    downtime_minutes: row.downtime_minutes,
    downtime_reason: row.downtime_reason,
    remarks: row.remarks,
    status: row.status,
    is_demo: row.is_demo,
    created_at: row.created_at,
    updated_at: row.updated_at,
    shortfall_analysis: analysisId
      ? {
          id: analysisId,
          production_record_id: row.id,
          primary_reason_id: row.sa_primary_reason_id,
          primary_reason_name: row.sa_primary_reason_name,
          contributing_reasons: safeJsonArray(row.sa_contributing_reasons_json),
          downtime_duration_minutes: row.sa_downtime_duration_minutes,
          estimated_production_loss: row.sa_estimated_production_loss,
          affected_machine_id: row.sa_affected_machine_id,
          affected_machine_name: row.sa_affected_machine_name,
          affected_shift_id: row.sa_affected_shift_id,
          affected_shift_name: row.sa_affected_shift_name,
          corrective_action: row.sa_corrective_action || '',
          preventive_action: row.sa_preventive_action || '',
          responsible_department_id: row.sa_responsible_department_id,
          responsible_department_name: row.sa_responsible_department_name,
          responsible_person: row.sa_responsible_person || '',
          expected_resolution_date: row.sa_expected_resolution_date || '',
          operator_remarks: row.sa_operator_remarks || '',
          resolution_status: row.sa_resolution_status || row.status,
          updated_at: row.sa_updated_at,
        }
      : null,
  };
}

const PRODUCTION_SELECT_SQL = `
  SELECT
    pr.*,
    pl.line_code, pl.line_name,
    m.machine_code, m.machine_name,
    p.model_code, p.product_name,
    s.shift_code, s.shift_name,
    sa.id AS sa_id,
    sa.primary_reason_id AS sa_primary_reason_id,
    sr.reason_name AS sa_primary_reason_name,
    sa.contributing_reasons_json AS sa_contributing_reasons_json,
    sa.downtime_duration_minutes AS sa_downtime_duration_minutes,
    sa.estimated_production_loss AS sa_estimated_production_loss,
    sa.affected_machine_id AS sa_affected_machine_id,
    am.machine_name AS sa_affected_machine_name,
    sa.affected_shift_id AS sa_affected_shift_id,
    ash.shift_name AS sa_affected_shift_name,
    sa.corrective_action AS sa_corrective_action,
    sa.preventive_action AS sa_preventive_action,
    sa.responsible_department_id AS sa_responsible_department_id,
    d.dept_name AS sa_responsible_department_name,
    sa.responsible_person AS sa_responsible_person,
    sa.expected_resolution_date AS sa_expected_resolution_date,
    sa.operator_remarks AS sa_operator_remarks,
    sa.resolution_status AS sa_resolution_status,
    sa.updated_at AS sa_updated_at
  FROM production_records pr
  JOIN production_lines pl ON pl.id = pr.line_id
  LEFT JOIN machines m ON m.id = pr.machine_id
  JOIN products p ON p.id = pr.product_id
  JOIN shifts s ON s.id = pr.shift_id
  LEFT JOIN production_shortfall_analysis sa ON sa.production_record_id = pr.id
  LEFT JOIN shortfall_reasons sr ON sr.id = sa.primary_reason_id
  LEFT JOIN machines am ON am.id = sa.affected_machine_id
  LEFT JOIN shifts ash ON ash.id = sa.affected_shift_id
  LEFT JOIN departments d ON d.id = sa.responsible_department_id
`;

async function startServer(): Promise<void> {
  const db = getDb();
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  // Health & Database Connection Status
  app.get('/api/health', (_req, res) => {
    try {
      const check = db.prepare('SELECT 1 AS ok').get() as { ok: number };
      const lineCount = (db.prepare('SELECT COUNT(*) as c FROM production_lines').get() as { c: number }).c;
      res.json({
        status: 'online',
        database: check?.ok === 1 ? 'connected' : 'error',
        engine: 'SQLite (Local Offline Relational DB)',
        total_lines: lineCount,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(500).json({ status: 'degraded', database: 'disconnected' });
    }
  });

  // Lightweight in-memory throttling for local/LAN login attempts.
  // A successful login clears the caller's failure counter.
  const loginAttempts = new Map<string, { count: number; firstAt: number; blockedUntil: number }>();
  const LOGIN_WINDOW_MS = 10 * 60 * 1000;
  const LOGIN_MAX_ATTEMPTS = 8;
  const LOGIN_BLOCK_MS = 10 *  60 * 1000;

  function loginBlocked(key: string): boolean {
    const now = Date.now();
    const current = loginAttempts.get(key);
    if (!current) return false;
    if (current.blockedUntil > now) return true;
    if (now - current.firstAt > LOGIN_WINDOW_MS) loginAttempts.delete(key);
    return false;
  }

  function recordLoginFailure(key: string): void {
    const now = Date.now();
    const current = loginAttempts.get(key);
    const next = !current || now - current.firstAt > LOGIN_WINDOW_MS
      ? { count: 1, firstAt: now, blockedUntil: 0 }
      : { ...current, count: current.count + 1 };
    if (next.count >= LOGIN_MAX_ATTEMPTS) next.blockedUntil = now + LOGIN_BLOCK_MS;
    loginAttempts.set(key, next);
  }

  function clearLoginFailures(key: string): void {
    loginAttempts.delete(key);
  }

  // --- AUTHENTICATION & LOCAL ACCESS ---
  app.get('/api/auth/status', (req, res) => {
    const envPasscode = (process.env.BEML_ADMIN_PASSCODE || '').trim();
    const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const sessionUser = token ? verifySessionToken(token) : null;

    res.json({
      needsSetup: !envPasscode && userCount === 0,
      authenticated: Boolean(sessionUser),
      envPasscodeConfigured: Boolean(envPasscode),
      user: sessionUser,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const envPasscode = (process.env.BEML_ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(409).json({ error: 'Administrator passcode is already configured via server environment.' });
      return;
    }
    const existingCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    if (existingCount > 0) {
      res.status(409).json({ error: 'Local administrator account has already been initialized.' });
      return;
    }

    const username = String(req.body?.username || 'dgm.production').trim().toLowerCase();
    const fullName = String(req.body?.full_name || 'DGM — Production (Mysore Complex)').trim();
    const password = String(req.body?.password || '');

    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3–40 characters (letters, numbers, dot, underscore, hyphen).' });
      return;
    }
    if (password.length < 12) {
      res.status(400).json({ error: 'Password must be at least 12 characters long.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    try {
      const insert = db.prepare(
        `INSERT INTO users (username, full_name, role, password_hash, password_salt) VALUES (?, ?, ?, ?, ?)`
      );
      const info = insert.run(username, fullName || 'Plant Administrator', 'Plant Administrator', hash, salt);
      const user = {
        id: Number(info.lastInsertRowid),
        username,
        full_name: fullName || 'Plant Administrator',
        role: 'Plant Administrator',
      };
      const token = issueSessionToken(user);
      res.status(201).json({ token, user });
    } catch {
      res.status(409).json({ error: 'Administrator account already exists.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const attemptKey = String(req.ip || req.socket.remoteAddress || 'local');
    if (loginBlocked(attemptKey)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Wait 10 minutes and try again.' });
      return;
    }
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const envPasscode = (process.env.BEML_ADMIN_PASSCODE || '').trim();

    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    if (envPasscode) {
      if (verifyPlaintextConstantTime(password, envPasscode)) {
        const user = {
          id: 1,
          username: username || 'dgm.production',
          full_name: 'DGM — Production (Mysore Complex)',
          role: 'Plant Administrator',
        };
        clearLoginFailures(attemptKey);
        res.json({ token: issueSessionToken(user), user });
        return;
      }
      recordLoginFailure(attemptKey);
      res.status(401).json({ error: 'Invalid local access passcode.' });
      return;
    }

    const row = db
      .prepare('SELECT id, username, full_name, role, password_hash, password_salt FROM users WHERE username = ?')
      .get(username || 'dgm.production') as
      | {
          id: number;
          username: string;
          full_name: string;
          role: string;
          password_hash: string;
          password_salt: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash, row.password_salt)) {
      recordLoginFailure(attemptKey);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const user = {
      id: row.id,
      username: row.username,
      full_name: row.full_name,
      role: row.role,
    };
    clearLoginFailures(attemptKey);
    res.json({ token: issueSessionToken(user), user });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // --- PROTECTED API ROUTES ---
  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/auth/')) {
      next();
      return;
    }
    requireAuth(req as AuthenticatedRequest, res, next);
  });

  // Master Data
  app.get('/api/master-data', (_req, res) => {
    const settingsRows = db
      .prepare('SELECT setting_key, setting_value FROM application_settings')
      .all() as Array<{ setting_key: string; setting_value: string }>;
    const settings: Record<string, string> = {};
    for (const s of settingsRows) settings[s.setting_key] = s.setting_value;

    res.json({
      lines: db.prepare('SELECT * FROM production_lines ORDER BY line_code').all(),
      machines: db.prepare('SELECT * FROM machines ORDER BY line_id, machine_code').all(),
      products: db.prepare('SELECT * FROM products ORDER BY category, model_code').all(),
      shifts: db.prepare('SELECT * FROM shifts ORDER BY id').all(),
      departments: db.prepare('SELECT * FROM departments ORDER BY dept_code').all(),
      shortfall_reasons: db.prepare('SELECT * FROM shortfall_reasons ORDER BY id').all(),
      rollout_plan: db.prepare('SELECT * FROM rollout_plan_items ORDER BY id').all(),
      body_stock: db.prepare('SELECT * FROM body_stock_status ORDER BY id').all(),
      settings,
    });
  });

  // Main Consolidated Dashboard Analytics (No double-counting)
  app.get('/api/dashboard', (req, res) => {
    const lineId = parsePositiveInt(req.query.line_id);
    const shiftId = parsePositiveInt(req.query.shift_id);
    const dateFrom = typeof req.query.date_from === 'string' && req.query.date_from ? req.query.date_from : null;
    const dateTo = typeof req.query.date_to === 'string' && req.query.date_to ? req.query.date_to : null;

    const whereClauses: string[] = [];
    const params: unknown[] = [];
    if (lineId) {
      whereClauses.push('pr.line_id = ?');
      params.push(lineId);
    }
    if (shiftId) {
      whereClauses.push('pr.shift_id = ?');
      params.push(shiftId);
    }
    if (dateFrom) {
      whereClauses.push('pr.production_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      whereClauses.push('pr.production_date <= ?');
      params.push(dateTo);
    }
    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const records = (
      db
        .prepare(`${PRODUCTION_SELECT_SQL} ${whereSql} ORDER BY pr.production_date DESC, pr.id DESC`)
        .all(...params) as Record<string, unknown>[]
    ).map(hydrateProductionRecord);

    const allLines = db
      .prepare('SELECT * FROM production_lines WHERE is_active = 1 ORDER BY line_code')
      .all() as Array<{ id: number; line_code: string; line_name: string; description: string }>;
    const allShifts = db
      .prepare('SELECT * FROM shifts ORDER BY id')
      .all() as Array<{ id: number; shift_code: string; shift_name: string }>;

    let totalTarget = 0;
    let totalActual = 0;
    let totalShortfall = 0;
    let totalRejected = 0;
    let totalGood = 0;
    let totalDowntime = 0;
    let demoCount = 0;
    let pendingReasonCount = 0;

    for (const r of records) {
      const target = Number(r.target_qty);
      const actual = Number(r.actual_qty);
      const rejected = Number(r.rejected_qty);
      totalTarget += target;
      totalActual += actual;
      totalShortfall += Math.max(target - actual, 0);
      totalRejected += rejected;
      totalGood += Math.max(actual - rejected, 0);
      totalDowntime += Number(r.downtime_minutes || 0);
      if (Number(r.is_demo) === 1) demoCount++;
      if (r.status === 'Reason Pending') pendingReasonCount++;
    }

    const achievementPct = totalTarget > 0 ? Number(((totalActual / totalTarget) * 100).toFixed(2)) : 0;
    const rejectionRatePct = totalActual > 0 ? Number(((totalRejected / totalActual) * 100).toFixed(2)) : 0;
    // Production Efficiency = Good Quality Yield adjusted by Target Achievement (capped 0..100+ factually)
    const qualityRatio = totalActual > 0 ? totalGood / totalActual : 0;
    const productionEfficiencyPct =
      totalTarget > 0 ? Number(((totalActual / totalTarget) * qualityRatio * 100).toFixed(2)) : 0;

    // Line-wise overview without double-counting
    const lineOverview = allLines.map((line) => {
      const lineRecords = records.filter((r) => Number(r.line_id) === line.id);
      const t = lineRecords.reduce((s, r) => s + Number(r.target_qty), 0);
      const a = lineRecords.reduce((s, r) => s + Number(r.actual_qty), 0);
      const sf = lineRecords.reduce((s, r) => s + Math.max(Number(r.target_qty) - Number(r.actual_qty), 0), 0);
      const rej = lineRecords.reduce((s, r) => s + Number(r.rejected_qty), 0);
      const good = Math.max(a - rej, 0);
      const dt = lineRecords.reduce((s, r) => s + Number(r.downtime_minutes || 0), 0);
      const ach = t > 0 ? Number(((a / t) * 100).toFixed(2)) : 0;
      const rejRate = a > 0 ? Number(((rej / a) * 100).toFixed(2)) : 0;

      const distinctProducts = Array.from(
        new Set(lineRecords.map((r) => String(r.model_code || r.part_number)))
      );
      const hasPending = lineRecords.some((r) => r.status === 'Reason Pending');
      const hasUnresolvedShortfall = lineRecords.some(
        (r) => Number(r.actual_qty) < Number(r.target_qty) && r.status !== 'Resolved'
      );

      let status: ShortfallStatus = 'Target Achieved';
      if (lineRecords.length === 0) {
        status = 'Target Achieved';
      } else if (hasPending) {
        status = 'Reason Pending';
      } else if (a < t || hasUnresolvedShortfall) {
        status = 'Target Not Achieved';
      }

      return {
        line_id: line.id,
        line_code: line.line_code,
        line_name: line.line_name,
        products_label: distinctProducts.length > 0 ? distinctProducts.join(', ') : line.description,
        target_qty: t,
        actual_qty: a,
        shortfall_qty: sf,
        achievement_pct: ach,
        downtime_minutes: dt,
        rejected_qty: rej,
        good_qty: good,
        rejection_rate_pct: rejRate,
        record_count: lineRecords.length,
        latest_remark: lineRecords[0] ? String(lineRecords[0].remarks || '') : 'No production entries in period',
        status,
      };
    });

    const linesBelowTarget = lineOverview.filter((l) => l.record_count > 0 && l.actual_qty < l.target_qty).length;

    // Daily trend (chronological)
    const dailyMap = new Map<
      string,
      { date: string; target_qty: number; actual_qty: number; shortfall_qty: number; rejected_qty: number }
    >();
    for (const r of records) {
      const date = String(r.production_date);
      const existing = dailyMap.get(date) || {
        date,
        target_qty: 0,
        actual_qty: 0,
        shortfall_qty: 0,
        rejected_qty: 0,
      };
      existing.target_qty += Number(r.target_qty);
      existing.actual_qty += Number(r.actual_qty);
      existing.shortfall_qty += Math.max(Number(r.target_qty) - Number(r.actual_qty), 0);
      existing.rejected_qty += Number(r.rejected_qty);
      dailyMap.set(date, existing);
    }
    const dailyTrend = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        ...d,
        achievement_pct: d.target_qty > 0 ? Number(((d.actual_qty / d.target_qty) * 100).toFixed(2)) : 0,
      }));

    // Shift-wise comparison
    const shiftComparison = allShifts.map((s) => {
      const sRecs = records.filter((r) => Number(r.shift_id) === s.id);
      const t = sRecs.reduce((sum, r) => sum + Number(r.target_qty), 0);
      const a = sRecs.reduce((sum, r) => sum + Number(r.actual_qty), 0);
      const sf = sRecs.reduce((sum, r) => sum + Math.max(Number(r.target_qty) - Number(r.actual_qty), 0), 0);
      const dt = sRecs.reduce((sum, r) => sum + Number(r.downtime_minutes || 0), 0);
      return {
        shift_id: s.id,
        shift_code: s.shift_code,
        shift_name: s.shift_name,
        target_qty: t,
        actual_qty: a,
        shortfall_qty: sf,
        downtime_minutes: dt,
        achievement_pct: t > 0 ? Number(((a / t) * 100).toFixed(2)) : 0,
      };
    });

    // Downtime by category (from downtime_records table respecting same filters)
    const dtWhere: string[] = [];
    const dtParams: unknown[] = [];
    if (lineId) {
      dtWhere.push('dr.line_id = ?');
      dtParams.push(lineId);
    }
    if (shiftId) {
      dtWhere.push('dr.shift_id = ?');
      dtParams.push(shiftId);
    }
    if (dateFrom) {
      dtWhere.push('dr.production_date >= ?');
      dtParams.push(dateFrom);
    }
    if (dateTo) {
      dtWhere.push('dr.production_date <= ?');
      dtParams.push(dateTo);
    }
    const dtWhereSql = dtWhere.length > 0 ? `WHERE ${dtWhere.join(' AND ')}` : '';
    const downtimeByCategory = db
      .prepare(
        `SELECT downtime_category AS category, SUM(total_minutes) AS total_minutes, COUNT(*) AS incidents
         FROM downtime_records dr ${dtWhereSql}
         GROUP BY downtime_category ORDER BY total_minutes DESC`
      )
      .all(...dtParams);

    const downtimeByLine = lineOverview.map((l) => ({
      line_code: l.line_code,
      line_name: l.line_name,
      total_minutes: l.downtime_minutes,
    }));

    const rejectionByLine = lineOverview.map((l) => ({
      line_code: l.line_code,
      line_name: l.line_name,
      good_qty: l.good_qty,
      rejected_qty: l.rejected_qty,
      rejection_rate_pct: l.rejection_rate_pct,
    }));

    // Shortfall by primary reason
    const reasonMap = new Map<string, { reason_name: string; count: number; total_shortfall_units: number }>();
    for (const r of records) {
      if (Number(r.actual_qty) < Number(r.target_qty)) {
        const reasonName =
          r.shortfall_analysis?.primary_reason_name
            ? String(r.shortfall_analysis.primary_reason_name)
            : 'Reason Pending';
        const cur = reasonMap.get(reasonName) || { reason_name: reasonName, count: 0, total_shortfall_units: 0 };
        cur.count += 1;
        cur.total_shortfall_units += Number(r.shortfall_qty);
        reasonMap.set(reasonName, cur);
      }
    }
    const shortfallByReason = Array.from(reasonMap.values()).sort(
      (a, b) => b.total_shortfall_units - a.total_shortfall_units
    );

    const recentShortfalls = records.filter((r) => Number(r.actual_qty) < Number(r.target_qty)).slice(0, 12);

    res.json({
      kpis: {
        total_target: totalTarget,
        total_actual: totalActual,
        total_shortfall: totalShortfall,
        achievement_pct: achievementPct,
        total_rejected: totalRejected,
        total_good: totalGood,
        rejection_rate_pct: rejectionRatePct,
        total_downtime_minutes: totalDowntime,
        production_efficiency_pct: productionEfficiencyPct,
        lines_below_target: linesBelowTarget,
        total_lines: allLines.length,
        total_records: records.length,
        demo_records_count: demoCount,
        pending_reason_count: pendingReasonCount,
      },
      line_overview: lineOverview,
      daily_trend: dailyTrend,
      shift_comparison: shiftComparison,
      downtime_by_line: downtimeByLine,
      downtime_by_category: downtimeByCategory,
      rejection_by_line: rejectionByLine,
      shortfall_by_reason: shortfallByReason,
      recent_shortfalls: recentShortfalls,
    });
  });

  // Production Records CRUD
  app.get('/api/production-records', (req, res) => {
    const whereClauses: string[] = [];
    const params: unknown[] = [];

    const lineId = parsePositiveInt(req.query.line_id);
    const productId = parsePositiveInt(req.query.product_id);
    const shiftId = parsePositiveInt(req.query.shift_id);
    const reasonId = parsePositiveInt(req.query.reason_id);
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
    const dateFrom = typeof req.query.date_from === 'string' && req.query.date_from ? req.query.date_from : null;
    const dateTo = typeof req.query.date_to === 'string' && req.query.date_to ? req.query.date_to : null;
    const search = typeof req.query.search === 'string' && req.query.search.trim() ? req.query.search.trim() : null;
    const shortfallOnly = req.query.shortfall_only === 'true';

    if (lineId) {
      whereClauses.push('pr.line_id = ?');
      params.push(lineId);
    }
    if (productId) {
      whereClauses.push('pr.product_id = ?');
      params.push(productId);
    }
    if (shiftId) {
      whereClauses.push('pr.shift_id = ?');
      params.push(shiftId);
    }
    if (reasonId) {
      whereClauses.push('sa.primary_reason_id = ?');
      params.push(reasonId);
    }
    if (status) {
      whereClauses.push('pr.status = ?');
      params.push(status);
    }
    if (dateFrom) {
      whereClauses.push('pr.production_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      whereClauses.push('pr.production_date <= ?');
      params.push(dateTo);
    }
    if (shortfallOnly) {
      whereClauses.push('pr.actual_qty < pr.target_qty');
    }
    if (search) {
      whereClauses.push(
        `(pr.part_number LIKE ? OR p.model_code LIKE ? OR p.product_name LIKE ? OR pr.operator_name LIKE ? OR pr.remarks LIKE ? OR pl.line_name LIKE ? OR sa.operator_remarks LIKE ?)`
      );
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`${PRODUCTION_SELECT_SQL} ${whereSql} ORDER BY pr.production_date DESC, pr.id DESC`)
      .all(...params) as Record<string, unknown>[];

    res.json(rows.map(hydrateProductionRecord));
  });

  app.post('/api/production-records', (req, res) => {
    const body = req.body || {};
    const productionDate = String(body.production_date || '').trim();
    const lineId = parsePositiveInt(body.line_id);
    const machineId = parsePositiveInt(body.machine_id);
    const productId = parsePositiveInt(body.product_id);
    const shiftId = parsePositiveInt(body.shift_id);
    const operatorName = String(body.operator_name || '').trim();
    const targetQty = Number(body.target_qty);
    const actualQty = Number(body.actual_qty);
    const rejectedQty = Number(body.rejected_qty ?? 0);
    const downtimeMinutes = Number(body.downtime_minutes ?? 0);
    const startTime = String(body.start_time || '06:00').trim();
    const endTime = String(body.end_time || '14:00').trim();
    const downtimeReason = String(body.downtime_reason || '').trim();
    const remarks = String(body.remarks || '').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate)) {
      res.status(400).json({ error: 'Valid production date (YYYY-MM-DD) is required.' });
      return;
    }
    if (!lineId || !productId || !shiftId) {
      res.status(400).json({ error: 'Production line, product/component, and shift are required.' });
      return;
    }
    if (!operatorName) {
      res.status(400).json({ error: 'Operator / supervisor name is required.' });
      return;
    }
    if (!Number.isFinite(targetQty) || targetQty <= 0) {
      res.status(400).json({ error: 'Planned production target must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(actualQty) || actualQty < 0) {
      res.status(400).json({ error: 'Actual production quantity cannot be negative.' });
      return;
    }
    if (!Number.isFinite(rejectedQty) || rejectedQty < 0) {
      res.status(400).json({ error: 'Rejected quantity cannot be negative.' });
      return;
    }
    if (rejectedQty > actualQty) {
      res.status(400).json({ error: 'Rejected quantity cannot exceed actual production quantity.' });
      return;
    }
    if (!Number.isFinite(downtimeMinutes) || downtimeMinutes < 0) {
      res.status(400).json({ error: 'Downtime minutes cannot be negative.' });
      return;
    }

    const productRow = db.prepare('SELECT part_number FROM products WHERE id = ?').get(productId) as
      | { part_number: string }
      | undefined;
    if (!productRow) {
      res.status(400).json({ error: 'Selected product/component does not exist.' });
      return;
    }
    const partNumber = String(body.part_number || productRow.part_number).trim();

    const metrics = calculateProductionMetrics(targetQty, actualQty, rejectedQty);
    const sa = body.shortfall_analysis || null;
    const primaryReasonId = sa ? parsePositiveInt(sa.primary_reason_id) : null;
    const operatorRemarks = sa ? String(sa.operator_remarks || '').trim() : '';
    const hasReasonAndRemark = Boolean(primaryReasonId && operatorRemarks.length >= 5);

    if (metrics.isBelowTarget && !hasReasonAndRemark && !body.allow_reason_pending) {
      res.status(400).json({
        error:
          'Actual production is below target. Please select a Primary Reason and enter detailed Operator Remarks before saving.',
      });
      return;
    }

    const finalStatus = deriveRecordStatus(
      targetQty,
      actualQty,
      hasReasonAndRemark,
      sa?.resolution_status as ShortfallStatus | undefined
    );

    try {
      const createdId = db.transaction(() => {
        const insertProd = db.prepare(`
          INSERT INTO production_records (
            production_date, line_id, machine_id, product_id, part_number, shift_id,
            operator_name, target_qty, actual_qty, rejected_qty, good_qty, shortfall_qty,
            achievement_pct, rejection_rate_pct, start_time, end_time, downtime_minutes,
            downtime_reason, remarks, status, is_demo
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
        `);
        const info = insertProd.run(
          productionDate,
          lineId,
          machineId,
          productId,
          partNumber,
          shiftId,
          operatorName,
          targetQty,
          actualQty,
          rejectedQty,
          metrics.goodQty,
          metrics.shortfallQty,
          metrics.achievementPct,
          metrics.rejectionRatePct,
          startTime,
          endTime,
          Math.round(downtimeMinutes),
          downtimeReason,
          remarks,
          finalStatus
        );
        const recId = Number(info.lastInsertRowid);

        if (metrics.isBelowTarget) {
          const contributing = safeJsonArray(sa?.contributing_reasons);
          const saDowntime = parseNonNegativeNumber(sa?.downtime_duration_minutes);
          const estLoss = parseNonNegativeNumber(sa?.estimated_production_loss);
          const affectedMachineId = parsePositiveInt(sa?.affected_machine_id) ?? machineId;
          const affectedShiftId = parsePositiveInt(sa?.affected_shift_id) ?? shiftId;
          const respDeptId = parsePositiveInt(sa?.responsible_department_id);

          db.prepare(`
            INSERT INTO production_shortfall_analysis (
              production_record_id, primary_reason_id, contributing_reasons_json,
              downtime_duration_minutes, estimated_production_loss, affected_machine_id,
              affected_shift_id, corrective_action, preventive_action,
              responsible_department_id, responsible_person, expected_resolution_date,
              operator_remarks, resolution_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            recId,
            primaryReasonId,
            JSON.stringify(contributing),
            saDowntime !== null ? Math.round(saDowntime) : null,
            estLoss,
            affectedMachineId,
            affectedShiftId,
            String(sa?.corrective_action || '').trim(),
            String(sa?.preventive_action || '').trim(),
            respDeptId,
            String(sa?.responsible_person || '').trim(),
            String(sa?.expected_resolution_date || '').trim(),
            operatorRemarks,
            finalStatus
          );
        }

        // Also sync downtime log if explicit downtime > 0 and reason provided
        if (downtimeMinutes > 0 && downtimeReason) {
          db.prepare(`
            INSERT INTO downtime_records (
              production_record_id, production_date, line_id, machine_id, shift_id,
              start_time, end_time, total_minutes, downtime_category, detailed_reason,
              maintenance_action, estimated_unit_loss, resolution_status, is_demo
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
          `).run(
            recId,
            productionDate,
            lineId,
            machineId,
            shiftId,
            startTime,
            endTime,
            Math.round(downtimeMinutes),
            'Production Logged Downtime',
            downtimeReason,
            String(sa?.corrective_action || '').trim(),
            parseNonNegativeNumber(sa?.estimated_production_loss),
            finalStatus === 'Resolved' ? 'Resolved' : 'Open'
          );
        }

        return recId;
      })();

      const created = db
        .prepare(`${PRODUCTION_SELECT_SQL} WHERE pr.id = ?`)
        .get(createdId) as Record<string, unknown>;
      res.status(201).json(hydrateProductionRecord(created));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE constraint failed')) {
        res.status(409).json({
          error:
            'A production record already exists for this Date, Production Line, Shift, and Product. Please edit the existing record instead of creating a duplicate.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to save production record.' });
    }
  });

  app.put('/api/production-records/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid production record ID.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM production_records WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Production record not found.' });
      return;
    }

    const body = req.body || {};
    const productionDate = String(body.production_date || existing.production_date).trim();
    const lineId = parsePositiveInt(body.line_id) ?? Number(existing.line_id);
    const machineId = body.machine_id === null ? null : parsePositiveInt(body.machine_id);
    const productId = parsePositiveInt(body.product_id) ?? Number(existing.product_id);
    const shiftId = parsePositiveInt(body.shift_id) ?? Number(existing.shift_id);
    const operatorName = String(body.operator_name || existing.operator_name).trim();
    const targetQty = Number(body.target_qty);
    const actualQty = Number(body.actual_qty);
    const rejectedQty = Number(body.rejected_qty ?? 0);
    const downtimeMinutes = Number(body.downtime_minutes ?? 0);
    const startTime = String(body.start_time || existing.start_time).trim();
    const endTime = String(body.end_time || existing.end_time).trim();
    const downtimeReason = String(body.downtime_reason ?? '').trim();
    const remarks = String(body.remarks ?? '').trim();

    if (!Number.isFinite(targetQty) || targetQty <= 0) {
      res.status(400).json({ error: 'Planned production target must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(actualQty) || actualQty < 0) {
      res.status(400).json({ error: 'Actual production quantity cannot be negative.' });
      return;
    }
    if (!Number.isFinite(rejectedQty) || rejectedQty < 0 || rejectedQty > actualQty) {
      res.status(400).json({ error: 'Rejected quantity must be between 0 and actual production.' });
      return;
    }
    if (!Number.isFinite(downtimeMinutes) || downtimeMinutes < 0) {
      res.status(400).json({ error: 'Downtime minutes cannot be negative.' });
      return;
    }

    const productRow = db.prepare('SELECT part_number FROM products WHERE id = ?').get(productId) as
      | { part_number: string }
      | undefined;
    const partNumber = String(body.part_number || productRow?.part_number || existing.part_number).trim();

    const metrics = calculateProductionMetrics(targetQty, actualQty, rejectedQty);
    const sa = body.shortfall_analysis || null;
    const primaryReasonId = sa ? parsePositiveInt(sa.primary_reason_id) : null;
    const operatorRemarks = sa ? String(sa.operator_remarks || '').trim() : '';
    const hasReasonAndRemark = Boolean(primaryReasonId && operatorRemarks.length >= 5);

    if (metrics.isBelowTarget && !hasReasonAndRemark && !body.allow_reason_pending) {
      res.status(400).json({
        error:
          'Actual production is below target. Please record a Primary Reason and detailed Operator Remarks.',
      });
      return;
    }

    const finalStatus = deriveRecordStatus(
      targetQty,
      actualQty,
      hasReasonAndRemark,
      sa?.resolution_status as ShortfallStatus | undefined
    );

    try {
      db.transaction(() => {
        db.prepare(`
          UPDATE production_records SET
            production_date = ?, line_id = ?, machine_id = ?, product_id = ?, part_number = ?,
            shift_id = ?, operator_name = ?, target_qty = ?, actual_qty = ?, rejected_qty = ?,
            good_qty = ?, shortfall_qty = ?, achievement_pct = ?, rejection_rate_pct = ?,
            start_time = ?, end_time = ?, downtime_minutes = ?, downtime_reason = ?,
            remarks = ?, status = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(
          productionDate,
          lineId,
          machineId,
          productId,
          partNumber,
          shiftId,
          operatorName,
          targetQty,
          actualQty,
          rejectedQty,
          metrics.goodQty,
          metrics.shortfallQty,
          metrics.achievementPct,
          metrics.rejectionRatePct,
          startTime,
          endTime,
          Math.round(downtimeMinutes),
          downtimeReason,
          remarks,
          finalStatus,
          id
        );

        if (metrics.isBelowTarget) {
          const contributing = safeJsonArray(sa?.contributing_reasons);
          const saDowntime = parseNonNegativeNumber(sa?.downtime_duration_minutes);
          const estLoss = parseNonNegativeNumber(sa?.estimated_production_loss);
          const affectedMachineId = parsePositiveInt(sa?.affected_machine_id) ?? machineId;
          const affectedShiftId = parsePositiveInt(sa?.affected_shift_id) ?? shiftId;
          const respDeptId = parsePositiveInt(sa?.responsible_department_id);

          const existingSa = db
            .prepare('SELECT id FROM production_shortfall_analysis WHERE production_record_id = ?')
            .get(id);

          if (existingSa) {
            db.prepare(`
              UPDATE production_shortfall_analysis SET
                primary_reason_id = ?, contributing_reasons_json = ?, downtime_duration_minutes = ?,
                estimated_production_loss = ?, affected_machine_id = ?, affected_shift_id = ?,
                corrective_action = ?, preventive_action = ?, responsible_department_id = ?,
                responsible_person = ?, expected_resolution_date = ?, operator_remarks = ?,
                resolution_status = ?, updated_at = datetime('now')
              WHERE production_record_id = ?
            `).run(
              primaryReasonId,
              JSON.stringify(contributing),
              saDowntime !== null ? Math.round(saDowntime) : null,
              estLoss,
              affectedMachineId,
              affectedShiftId,
              String(sa?.corrective_action || '').trim(),
              String(sa?.preventive_action || '').trim(),
              respDeptId,
              String(sa?.responsible_person || '').trim(),
              String(sa?.expected_resolution_date || '').trim(),
              operatorRemarks,
              finalStatus,
              id
            );
          } else {
            db.prepare(`
              INSERT INTO production_shortfall_analysis (
                production_record_id, primary_reason_id, contributing_reasons_json,
                downtime_duration_minutes, estimated_production_loss, affected_machine_id,
                affected_shift_id, corrective_action, preventive_action,
                responsible_department_id, responsible_person, expected_resolution_date,
                operator_remarks, resolution_status
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              id,
              primaryReasonId,
              JSON.stringify(contributing),
              saDowntime !== null ? Math.round(saDowntime) : null,
              estLoss,
              affectedMachineId,
              affectedShiftId,
              String(sa?.corrective_action || '').trim(),
              String(sa?.preventive_action || '').trim(),
              respDeptId,
              String(sa?.responsible_person || '').trim(),
              String(sa?.expected_resolution_date || '').trim(),
              operatorRemarks,
              finalStatus
            );
          }
        } else {
          db.prepare('DELETE FROM production_shortfall_analysis WHERE production_record_id = ?').run(id);
        }
      })();

      const updated = db
        .prepare(`${PRODUCTION_SELECT_SQL} WHERE pr.id = ?`)
        .get(id) as Record<string, unknown>;
      res.json(hydrateProductionRecord(updated));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE constraint failed')) {
        res.status(409).json({
          error: 'Another production record already exists for that Date, Line, Shift, and Product.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to update production record.' });
    }
  });

  app.delete('/api/production-records/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid record ID.' });
      return;
    }
    const info = db.prepare('DELETE FROM production_records WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Production record not found.' });
      return;
    }
    res.json({ ok: true, deletedId: id });
  });

  // Dedicated Shortfall Analysis Update Route
  app.put('/api/shortfalls/:recordId', (req, res) => {
    const recordId = parsePositiveInt(req.params.recordId);
    if (!recordId) {
      res.status(400).json({ error: 'Invalid production record ID.' });
      return;
    }

    const record = db
      .prepare('SELECT id, target_qty, actual_qty, machine_id, shift_id FROM production_records WHERE id = ?')
      .get(recordId) as
      | { id: number; target_qty: number; actual_qty: number; machine_id: number | null; shift_id: number }
      | undefined;

    if (!record) {
      res.status(404).json({ error: 'Production record not found.' });
      return;
    }
    if (record.actual_qty >= record.target_qty) {
      res.status(400).json({ error: 'This record achieved its target and does not require shortfall analysis.' });
      return;
    }

    const body = req.body || {};
    const primaryReasonId = parsePositiveInt(body.primary_reason_id);
    const operatorRemarks = String(body.operator_remarks || '').trim();
    const hasReasonAndRemark = Boolean(primaryReasonId && operatorRemarks.length >= 5);

    if (!hasReasonAndRemark) {
      res.status(400).json({
        error: 'Both a Primary Reason and detailed Operator Remarks (at least 5 characters) are mandatory.',
      });
      return;
    }

    const finalStatus = deriveRecordStatus(
      record.target_qty,
      record.actual_qty,
      true,
      body.resolution_status as ShortfallStatus | undefined
    );

    const contributing = safeJsonArray(body.contributing_reasons);
    const downtimeDuration = parseNonNegativeNumber(body.downtime_duration_minutes);
    const estLoss = parseNonNegativeNumber(body.estimated_production_loss);
    const affectedMachineId = parsePositiveInt(body.affected_machine_id) ?? record.machine_id;
    const affectedShiftId = parsePositiveInt(body.affected_shift_id) ?? record.shift_id;
    const respDeptId = parsePositiveInt(body.responsible_department_id);

    db.transaction(() => {
      const exists = db
        .prepare('SELECT id FROM production_shortfall_analysis WHERE production_record_id = ?')
        .get(recordId);

      if (exists) {
        db.prepare(`
          UPDATE production_shortfall_analysis SET
            primary_reason_id = ?, contributing_reasons_json = ?, downtime_duration_minutes = ?,
            estimated_production_loss = ?, affected_machine_id = ?, affected_shift_id = ?,
            corrective_action = ?, preventive_action = ?, responsible_department_id = ?,
            responsible_person = ?, expected_resolution_date = ?, operator_remarks = ?,
            resolution_status = ?, updated_at = datetime('now')
          WHERE production_record_id = ?
        `).run(
          primaryReasonId,
          JSON.stringify(contributing),
          downtimeDuration !== null ? Math.round(downtimeDuration) : null,
          estLoss,
          affectedMachineId,
          affectedShiftId,
          String(body.corrective_action || '').trim(),
          String(body.preventive_action || '').trim(),
          respDeptId,
          String(body.responsible_person || '').trim(),
          String(body.expected_resolution_date || '').trim(),
          operatorRemarks,
          finalStatus,
          recordId
        );
      } else {
        db.prepare(`
          INSERT INTO production_shortfall_analysis (
            production_record_id, primary_reason_id, contributing_reasons_json,
            downtime_duration_minutes, estimated_production_loss, affected_machine_id,
            affected_shift_id, corrective_action, preventive_action,
            responsible_department_id, responsible_person, expected_resolution_date,
            operator_remarks, resolution_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          recordId,
          primaryReasonId,
          JSON.stringify(contributing),
          downtimeDuration !== null ? Math.round(downtimeDuration) : null,
          estLoss,
          affectedMachineId,
          affectedShiftId,
          String(body.corrective_action || '').trim(),
          String(body.preventive_action || '').trim(),
          respDeptId,
          String(body.responsible_person || '').trim(),
          String(body.expected_resolution_date || '').trim(),
          operatorRemarks,
          finalStatus
        );
      }

      db.prepare(`UPDATE production_records SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        finalStatus,
        recordId
      );
    })();

    const updated = db
      .prepare(`${PRODUCTION_SELECT_SQL} WHERE pr.id = ?`)
      .get(recordId) as Record<string, unknown>;
    res.json(hydrateProductionRecord(updated));
  });

  // Downtime Management CRUD
  app.get('/api/downtime', (req, res) => {
    const where: string[] = [];
    const params: unknown[] = [];
    const lineId = parsePositiveInt(req.query.line_id);
    const dateFrom = typeof req.query.date_from === 'string' && req.query.date_from ? req.query.date_from : null;
    const dateTo = typeof req.query.date_to === 'string' && req.query.date_to ? req.query.date_to : null;

    if (lineId) {
      where.push('dr.line_id = ?');
      params.push(lineId);
    }
    if (dateFrom) {
      where.push('dr.production_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      where.push('dr.production_date <= ?');
      params.push(dateTo);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db
      .prepare(`
        SELECT dr.*, pl.line_code, pl.line_name, m.machine_code, m.machine_name, s.shift_name
        FROM downtime_records dr
        JOIN production_lines pl ON pl.id = dr.line_id
        LEFT JOIN machines m ON m.id = dr.machine_id
        JOIN shifts s ON s.id = dr.shift_id
        ${whereSql}
        ORDER BY dr.production_date DESC, dr.id DESC
      `)
      .all(...params);
    res.json(rows);
  });

  app.post('/api/downtime', (req, res) => {
    const b = req.body || {};
    const productionDate = String(b.production_date || '').trim();
    const lineId = parsePositiveInt(b.line_id);
    const machineId = parsePositiveInt(b.machine_id);
    const shiftId = parsePositiveInt(b.shift_id);
    const startTime = String(b.start_time || '').trim();
    const endTime = String(b.end_time || '').trim();
    const totalMinutes = Number(b.total_minutes);
    const category = String(b.downtime_category || '').trim();
    const detailedReason = String(b.detailed_reason || '').trim();
    const maintenanceAction = String(b.maintenance_action || '').trim();
    const estLoss = parseNonNegativeNumber(b.estimated_unit_loss);
    const resolutionStatus = String(b.resolution_status || 'Open').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate) || !lineId || !shiftId) {
      res.status(400).json({ error: 'Date, Production Line, and Shift are required.' });
      return;
    }
    if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) {
      res.status(400).json({ error: 'Total downtime minutes must be greater than zero.' });
      return;
    }
    if (!category || !detailedReason) {
      res.status(400).json({ error: 'Downtime category and detailed reason are required.' });
      return;
    }

    const info = db
      .prepare(`
        INSERT INTO downtime_records (
          production_date, line_id, machine_id, shift_id, start_time, end_time,
          total_minutes, downtime_category, detailed_reason, maintenance_action,
          estimated_unit_loss, resolution_status, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `)
      .run(
        productionDate,
        lineId,
        machineId,
        shiftId,
        startTime || '08:00',
        endTime || '09:00',
        Math.round(totalMinutes),
        category,
        detailedReason,
        maintenanceAction,
        estLoss,
        resolutionStatus
      );

    const created = db
      .prepare(`
        SELECT dr.*, pl.line_code, pl.line_name, m.machine_code, m.machine_name, s.shift_name
        FROM downtime_records dr
        JOIN production_lines pl ON pl.id = dr.line_id
        LEFT JOIN machines m ON m.id = dr.machine_id
        JOIN shifts s ON s.id = dr.shift_id
        WHERE dr.id = ?
      `)
      .get(info.lastInsertRowid);
    res.status(201).json(created);
  });

  app.put('/api/downtime/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid downtime ID.' });
      return;
    }
    const b = req.body || {};
    const totalMinutes = Number(b.total_minutes);
    if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) {
      res.status(400).json({ error: 'Total downtime minutes must be greater than zero.' });
      return;
    }

    const info = db
      .prepare(`
        UPDATE downtime_records SET
          production_date = ?, line_id = ?, machine_id = ?, shift_id = ?,
          start_time = ?, end_time = ?, total_minutes = ?, downtime_category = ?,
          detailed_reason = ?, maintenance_action = ?, estimated_unit_loss = ?,
          resolution_status = ?, updated_at = datetime('now')
        WHERE id = ?
      `)
      .run(
        String(b.production_date || '').trim(),
        parsePositiveInt(b.line_id),
        parsePositiveInt(b.machine_id),
        parsePositiveInt(b.shift_id),
        String(b.start_time || '08:00').trim(),
        String(b.end_time || '09:00').trim(),
        Math.round(totalMinutes),
        String(b.downtime_category || '').trim(),
        String(b.detailed_reason || '').trim(),
        String(b.maintenance_action || '').trim(),
        parseNonNegativeNumber(b.estimated_unit_loss),
        String(b.resolution_status || 'Open').trim(),
        id
      );

    if (info.changes === 0) {
      res.status(404).json({ error: 'Downtime record not found.' });
      return;
    }
    res.json({ ok: true, id });
  });

  app.delete('/api/downtime/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid downtime ID.' });
      return;
    }
    const info = db.prepare('DELETE FROM downtime_records WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Downtime record not found.' });
      return;
    }
    res.json({ ok: true, deletedId: id });
  });

  // Quality & Rejection Management CRUD
  app.get('/api/quality', (req, res) => {
    const where: string[] = [];
    const params: unknown[] = [];
    const lineId = parsePositiveInt(req.query.line_id);
    const dateFrom = typeof req.query.date_from === 'string' && req.query.date_from ? req.query.date_from : null;
    const dateTo = typeof req.query.date_to === 'string' && req.query.date_to ? req.query.date_to : null;

    if (lineId) {
      where.push('qr.line_id = ?');
      params.push(lineId);
    }
    if (dateFrom) {
      where.push('qr.inspection_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      where.push('qr.inspection_date <= ?');
      params.push(dateTo);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db
      .prepare(`
        SELECT qr.*, pl.line_code, pl.line_name, p.model_code, p.product_name, p.part_number, s.shift_name
        FROM quality_records qr
        JOIN production_lines pl ON pl.id = qr.line_id
        JOIN products p ON p.id = qr.product_id
        JOIN shifts s ON s.id = qr.shift_id
        ${whereSql}
        ORDER BY qr.inspection_date DESC, qr.id DESC
      `)
      .all(...params) as Array<Record<string, unknown>>;

    const enriched = rows.map((r) => {
      const tot = Number(r.total_production || 0);
      const rej = Number(r.rejected_qty || 0);
      return {
        ...r,
        rejection_rate_pct: tot > 0 ? Number(((rej / tot) * 100).toFixed(2)) : 0,
      };
    });
    res.json(enriched);
  });

  app.post('/api/quality', (req, res) => {
    const b = req.body || {};
    const inspectionDate = String(b.inspection_date || '').trim();
    const lineId = parsePositiveInt(b.line_id);
    const productId = parsePositiveInt(b.product_id);
    const shiftId = parsePositiveInt(b.shift_id);
    const totalProd = Number(b.total_production);
    const rejectedQty = Number(b.rejected_qty ?? 0);
    const reworkQty = Number(b.rework_qty ?? 0);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(inspectionDate) || !lineId || !productId || !shiftId) {
      res.status(400).json({ error: 'Inspection date, production line, product, and shift are required.' });
      return;
    }
    if (!Number.isFinite(totalProd) || totalProd < 0) {
      res.status(400).json({ error: 'Total production cannot be negative.' });
      return;
    }
    if (!Number.isFinite(rejectedQty) || rejectedQty < 0 || rejectedQty > totalProd) {
      res.status(400).json({ error: 'Rejected quantity cannot be negative or exceed total production.' });
      return;
    }
    if (!Number.isFinite(reworkQty) || reworkQty < 0) {
      res.status(400).json({ error: 'Rework quantity cannot be negative.' });
      return;
    }

    const acceptedQty = Math.max(totalProd - rejectedQty, 0);
    const info = db
      .prepare(`
        INSERT INTO quality_records (
          inspection_date, line_id, product_id, shift_id, total_production,
          accepted_qty, rejected_qty, rework_qty, rejection_reason,
          inspection_remarks, inspector_name, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `)
      .run(
        inspectionDate,
        lineId,
        productId,
        shiftId,
        totalProd,
        acceptedQty,
        rejectedQty,
        reworkQty,
        String(b.rejection_reason || '').trim(),
        String(b.inspection_remarks || '').trim(),
        String(b.inspector_name || 'QA Inspector').trim()
      );

    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  });

  app.delete('/api/quality/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid quality record ID.' });
      return;
    }
    const info = db.prepare('DELETE FROM quality_records WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Quality record not found.' });
      return;
    }
    res.json({ ok: true, deletedId: id });
  });

  // --- DATABASE BACKUP & RESTORE ---
  function createSnapshotPayload() {
    const tables = [
      'production_lines',
      'machines',
      'products',
      'shifts',
      'departments',
      'shortfall_reasons',
      'production_records',
      'production_shortfall_analysis',
      'corrective_actions',
      'downtime_records',
      'quality_records',
      'application_settings',
      'rollout_plan_items',
      'body_stock_status',
    ];
    const data: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};
    for (const table of tables) {
      const rows = db.prepare(`SELECT * FROM ${table}`).all();
      data[table] = rows;
      counts[table] = rows.length;
    }
    return {
      format: 'BEML_PRODUCTION_BACKUP_V1',
      created_at: new Date().toISOString(),
      counts,
      data,
    };
  }

  app.get('/api/backups', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM backup_history ORDER BY created_at DESC, id DESC LIMIT 50')
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        filename: r.filename,
        folder_label: r.folder_label,
        record_counts: (() => {
          try {
            return JSON.parse(String(r.record_counts_json || '{}'));
          } catch {
            return {};
          }
        })(),
        file_size_bytes: r.file_size_bytes,
        status: r.status,
        created_at: r.created_at,
      }))
    );
  });

  app.post('/api/backups/create', (req, res) => {
    const folderLabel = String(req.body?.folder_label || 'backups/').trim().slice(0, 120);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `beml_backup_${stamp}.json`;
    const targetPath = path.resolve(BACKUPS_DIR, filename);

    if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid backup destination.' });
      return;
    }

    const snapshot = createSnapshotPayload();
    const jsonString = JSON.stringify(snapshot, null, 2);
    fs.writeFileSync(targetPath, jsonString, 'utf8');
    const size = Buffer.byteLength(jsonString, 'utf8');

    const info = db
      .prepare(
        `INSERT INTO backup_history (filename, folder_label, record_counts_json, file_size_bytes, status) VALUES (?, ?, ?, ?, 'Completed')`
      )
      .run(filename, folderLabel, JSON.stringify(snapshot.counts), size);

    res.status(201).json({
      id: Number(info.lastInsertRowid),
      filename,
      folder_label: folderLabel,
      record_counts: snapshot.counts,
      file_size_bytes: size,
      status: 'Completed',
      created_at: snapshot.created_at,
      snapshot,
    });
  });

  app.get('/api/backups/download/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.json$/.test(filename)) {
      res.status(400).json({ error: 'Invalid backup filename.' });
      return;
    }
    const targetPath = path.resolve(BACKUPS_DIR, filename);
    if (!targetPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Backup file not found.' });
      return;
    }
    res.download(targetPath, filename);
  });

  app.post('/api/backups/restore', (req, res) => {
    const { filename, snapshotPayload, confirmOverwrite } = req.body || {};
    if (!confirmOverwrite) {
      res.status(400).json({ error: 'Explicit overwrite confirmation is required before restoring.' });
      return;
    }

    let parsed: { format?: string; data?: Record<string, Array<Record<string, unknown>>> };
    if (filename) {
      const safeName = String(filename);
      if (!/^[a-zA-Z0-9_-]+\.json$/.test(safeName)) {
        res.status(400).json({ error: 'Invalid backup filename.' });
        return;
      }
      const targetPath = path.resolve(BACKUPS_DIR, safeName);
      if (!targetPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(targetPath)) {
        res.status(404).json({ error: 'Selected backup file not found.' });
        return;
      }
      parsed = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    } else if (snapshotPayload && typeof snapshotPayload === 'object') {
      parsed = snapshotPayload;
    } else {
      res.status(400).json({ error: 'Provide an existing backup filename or upload a valid BEML backup JSON file.' });
      return;
    }

    if (parsed.format !== 'BEML_PRODUCTION_BACKUP_V1' || !parsed.data) {
      res.status(400).json({ error: 'Unrecognized backup file format.' });
      return;
    }

    // Create automatic safety backup prior to overwrite
    const preStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safetyFile = `beml_pre_restore_safety_${preStamp}.json`;
    const safetyPath = path.resolve(BACKUPS_DIR, safetyFile);
    if (safetyPath.startsWith(BACKUPS_DIR + path.sep)) {
      const preSnap = createSnapshotPayload();
      const preStr = JSON.stringify(preSnap, null, 2);
      fs.writeFileSync(safetyPath, preStr, 'utf8');
      db.prepare(
        `INSERT INTO backup_history (filename, folder_label, record_counts_json, file_size_bytes, status) VALUES (?, ?, ?, ?, 'Pre-Restore Safety')`
      ).run(safetyFile, 'backups/ (Auto Safety)', JSON.stringify(preSnap.counts), Buffer.byteLength(preStr, 'utf8'));
    }

    const restoreTx = db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      const d = parsed.data!;

      const restoreTable = (table: string, cols: string[]) => {
        const rows = Array.isArray(d[table]) ? d[table] : [];
        db.prepare(`DELETE FROM ${table}`).run();
        if (rows.length === 0) return;
        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`);
        for (const r of rows) {
          stmt.run(...cols.map((c) => (r[c] === undefined ? null : r[c])));
        }
      };

      restoreTable('production_lines', ['id', 'line_code', 'line_name', 'complex_name', 'sbu_name', 'description', 'is_active', 'created_at']);
      restoreTable('machines', ['id', 'line_id', 'machine_code', 'machine_name', 'equipment_type', 'is_active', 'created_at']);
      restoreTable('products', ['id', 'part_number', 'model_code', 'product_name', 'category', 'specification', 'default_line_id', 'unit_value_cr', 'created_at']);
      restoreTable('shifts', ['id', 'shift_code', 'shift_name', 'start_time', 'end_time']);
      restoreTable('departments', ['id', 'dept_code', 'dept_name', 'head_title']);
      restoreTable('shortfall_reasons', ['id', 'reason_code', 'reason_name', 'category_group']);
      restoreTable('production_records', [
        'id', 'production_date', 'line_id', 'machine_id', 'product_id', 'part_number', 'shift_id',
        'operator_name', 'target_qty', 'actual_qty', 'rejected_qty', 'good_qty', 'shortfall_qty',
        'achievement_pct', 'rejection_rate_pct', 'start_time', 'end_time', 'downtime_minutes',
        'downtime_reason', 'remarks', 'status', 'is_demo', 'created_at', 'updated_at',
      ]);
      restoreTable('production_shortfall_analysis', [
        'id', 'production_record_id', 'primary_reason_id', 'contributing_reasons_json',
        'downtime_duration_minutes', 'estimated_production_loss', 'affected_machine_id',
        'affected_shift_id', 'corrective_action', 'preventive_action', 'responsible_department_id',
        'responsible_person', 'expected_resolution_date', 'operator_remarks', 'resolution_status',
        'created_at', 'updated_at',
      ]);
      restoreTable('downtime_records', [
        'id', 'production_record_id', 'production_date', 'line_id', 'machine_id', 'shift_id',
        'start_time', 'end_time', 'total_minutes', 'downtime_category', 'detailed_reason',
        'maintenance_action', 'estimated_unit_loss', 'resolution_status', 'is_demo', 'created_at', 'updated_at',
      ]);
      restoreTable('quality_records', [
        'id', 'production_record_id', 'inspection_date', 'line_id', 'product_id', 'shift_id',
        'total_production', 'accepted_qty', 'rejected_qty', 'rework_qty', 'rejection_reason',
        'inspection_remarks', 'inspector_name', 'is_demo', 'created_at', 'updated_at',
      ]);
      restoreTable('application_settings', ['setting_key', 'setting_value', 'updated_at']);
      db.pragma('foreign_keys = ON');
    });

    try {
      restoreTx();
      res.json({
        ok: true,
        message: 'Database restored cleanly. An automatic pre-restore safety snapshot was saved first.',
        safetyFile,
      });
    } catch {
      res.status(500).json({ error: 'Restore failed due to invalid data integrity.' });
    }
  });

  // Settings & Master Data Maintenance
  app.put('/api/settings', (req, res) => {
    const allowedKeys = [
      'plant_name',
      'complex_name',
      'sbu_name',
      'rollout_ref',
      'default_shift_id',
      'backup_folder_label',
      'target_warning_threshold_pct',
      'require_preventive_action',
    ];
    const body = req.body || {};
    const upsert = db.prepare(`
      INSERT INTO application_settings (setting_key, setting_value, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')
    `);
    db.transaction(() => {
      for (const key of allowedKeys) {
        if (body[key] !== undefined) {
          upsert.run(key, String(body[key]).trim());
        }
      }
    })();
    res.json({ ok: true });
  });

  app.post('/api/master-data/lines', (req, res) => {
    const lineCode = String(req.body?.line_code || '').trim().toUpperCase();
    const lineName = String(req.body?.line_name || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!lineCode || !lineName) {
      res.status(400).json({ error: 'Line code and line name are required.' });
      return;
    }
    try {
      const info = db
        .prepare(`INSERT INTO production_lines (line_code, line_name, description) VALUES (?, ?, ?)`)
        .run(lineCode, lineName, description);
      res.status(201).json({ id: Number(info.lastInsertRowid), line_code: lineCode, line_name: lineName });
    } catch {
      res.status(409).json({ error: 'A production line with that code already exists.' });
    }
  });

  // Demo Data Management
  app.delete('/api/demo-data', (_req, res) => {
    const counts = db.transaction(() => {
      const p = db.prepare('DELETE FROM production_records WHERE is_demo = 1').run().changes;
      const d = db.prepare('DELETE FROM downtime_records WHERE is_demo = 1').run().changes;
      const q = db.prepare('DELETE FROM quality_records WHERE is_demo = 1').run().changes;
      return { production_removed: p, downtime_removed: d, quality_removed: q };
    })();
    res.json({ ok: true, ...counts });
  });

  app.post('/api/demo-data/seed', (_req, res) => {
    const inserted = seedDemoTransactions(db);
    res.json({ ok: true, inserted });
  });

  // Frontend Hosting (Vite dev middleware or static dist build)
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BEML Production Line Monitoring System running on http://localhost:${PORT}`);
    console.log(`LAN access: http://<SERVER-LAN-IP>:${PORT} (allow this port through Windows Firewall only on the private factory network)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BEML server:', err);
  process.exit(1);
});
