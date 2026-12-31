'use strict';

const { db } = require('../db');
const auth = require('../auth');
const U = require('./util');
const { thresholds } = require('./config');
const notifications = require('./notifications');

function now() { return auth.iso(); }
function id(p) { return auth.newId(p); }

function getPreferences(userId) {
  const row = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(String(userId || ''));
  if (!row) {
    const t = thresholds();
    return {
      enabled: true,
      quiet_hours_start: '22:00',
      quiet_hours_end: '08:00',
      max_per_week: t.proactiveDefaultMaxPerWeek,
      cooldown_hours: t.proactiveDefaultCooldownHours,
      timezone: 'UTC',
    };
  }
  return {
    enabled: !!row.enabled,
    quiet_hours_start: row.quiet_hours_start,
    quiet_hours_end: row.quiet_hours_end,
    max_per_week: row.max_per_week,
    cooldown_hours: row.cooldown_hours,
    timezone: U.isValidTimezone(row.timezone) ? row.timezone : 'UTC',
    updated_at: row.updated_at,
  };
}

function setPreferences(userId, patch) {
  const uid = String(userId || '');
  const cur = getPreferences(uid);
  const next = Object.assign({}, cur, patch || {});
  const enabled = next.enabled ? 1 : 0;
  const maxPerWeek = Math.max(0, Math.min(20, Number(next.max_per_week) || 0));
  const cooldown = Math.max(1, Math.min(168, Number(next.cooldown_hours) || 24));
  const qs = String(next.quiet_hours_start || '22:00').slice(0, 5);
  const qe = String(next.quiet_hours_end || '08:00').slice(0, 5);
  const timezone = U.isValidTimezone(next.timezone) ? next.timezone : (cur.timezone || 'UTC');
  const t = now();
  db.prepare(`INSERT INTO notification_preferences(user_id, enabled, quiet_hours_start, quiet_hours_end, max_per_week, cooldown_hours, timezone, updated_at)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled, quiet_hours_start=excluded.quiet_hours_start,
      quiet_hours_end=excluded.quiet_hours_end, max_per_week=excluded.max_per_week, cooldown_hours=excluded.cooldown_hours,
      timezone=excluded.timezone, updated_at=excluded.updated_at`)
    .run(uid, enabled, qs, qe, maxPerWeek, cooldown, timezone, t);
  return getPreferences(uid);
}

function inQuietHours(prefs, date) {
  const d = date instanceof Date ? date : new Date(date);
  const tz = U.isValidTimezone(prefs && prefs.timezone) ? prefs.timezone : 'UTC';
  const offset = U.timezoneOffsetMinutes(tz, d);
  const local = new Date(d.getTime() + offset * 60000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const [sh, sm] = String(prefs.quiet_hours_start || '22:00').split(':').map(Number);
  const [eh, em] = String(prefs.quiet_hours_end || '08:00').split(':').map(Number);
  const start = (sh || 0) * 60 + (sm || 0);
  const end = (eh || 0) * 60 + (em || 0);
  if (start === end) return false;
  if (start < end) return minutes >= start && minutes < end;
  return minutes >= start || minutes < end;
}

function countDeliveredSince(userId, sinceIso) {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM proactive_events WHERE user_id = ? AND status = 'delivered' AND created_at >= ?`).get(String(userId || ''), sinceIso);
  return row ? row.n : 0;
}

function lastDelivered(userId) {
  const row = db.prepare(`SELECT * FROM proactive_events WHERE user_id = ? AND status = 'delivered' ORDER BY created_at DESC LIMIT 1`).get(String(userId || ''));
  return row || null;
}

function generateEvents(userId, summary) {
  const uid = String(userId || '');
  const prefs = getPreferences(uid);
  if (!prefs.enabled) return [];
  const t = thresholds();
  const events = [];
  const add = (type, key, payload) => {
    const existing = db.prepare('SELECT id FROM proactive_events WHERE user_id = ? AND dedupe_key = ?').get(uid, key);
    if (existing) return;
    const eid = id('pe');
    db.prepare(`INSERT INTO proactive_events(id, user_id, event_type, dedupe_key, payload_json, status, created_at)
      VALUES (?,?,?,?,?, 'pending', ?)`).run(eid, uid, type, key, JSON.stringify(payload || {}), now());
    events.push({ id: eid, event_type: type, dedupe_key: key, payload: payload || {} });
  };
  const s = summary || {};
  const weaknesses = Array.isArray(s.weaknesses) ? s.weaknesses : [];
  // Inactivity
  if (s.weekly_minutes === 0 && (s.tracked_days || 0) > 0) {
    add('inactivity', 'inactivity|' + U.isoWeekKey(new Date()), { reason: 'No study time recorded this week.', suggestion: 'Resume your routine with a short session.' });
  }
  // Repeated difficulties
  for (const w of weaknesses) {
    if (w.confidence === 'high' || w.confidence === 'medium') {
      add('weakness', 'weakness|' + w.area + '|' + U.isoWeekKey(new Date()), { area: w.area, reason: w.reason, suggestion: `Add focused practice for ${w.area}.` });
    }
  }
  // Vocabulary due
  if ((s.review_items || 0) >= t.vocabularyDueMin) {
    add('vocabulary_review', 'vocab|' + U.isoWeekKey(new Date()), { count: s.review_items, suggestion: 'Review your saved vocabulary.' });
  }
  // Plan inconsistency
  if ((s.optimization && s.optimization.changes || []).some((c) => c.field === 'daily_minutes')) {
    add('plan_inconsistency', 'plan|' + U.isoWeekKey(new Date()), { suggestion: 'Your study plan may be too heavy for your current schedule.' });
  }
  // Milestone
  if ((s.completed_levels || 0) > 0) {
    add('milestone', 'milestone|' + (s.completed_levels || 0), { completed_levels: s.completed_levels, suggestion: 'Great progress! Consider the next level.' });
  }
  // Progress decline
  if ((s.trends || []).some((tr) => tr.metric === 'study_minutes' && tr.direction === 'down')) {
    add('decline', 'decline|' + U.isoWeekKey(new Date()), { suggestion: 'Your study time declined recently. A smaller schedule may help.' });
  }
  return events;
}

function deliverPending(userId, date) {
  const uid = String(userId || '');
  const prefs = getPreferences(uid);
  if (!prefs.enabled) return [];
  const at = date instanceof Date ? date : new Date(date || Date.now());
  if (inQuietHours(prefs, at)) return [];
  const weekStart = new Date(at.getTime() - 7 * 86400000).toISOString();
  if (countDeliveredSince(uid, weekStart) >= prefs.max_per_week) return [];
  const last = lastDelivered(uid);
  if (last && prefs.cooldown_hours) {
    const lastMs = Date.parse(last.created_at);
    if (Number.isFinite(lastMs) && at.getTime() - lastMs < prefs.cooldown_hours * 3600000) return [];
  }
  const rows = db.prepare(`SELECT * FROM proactive_events WHERE user_id = ? AND status = 'pending' ORDER BY created_at ASC`).all(uid);
  const delivered = [];
  const cap = Math.max(0, prefs.max_per_week - countDeliveredSince(uid, weekStart));
  for (const row of rows) {
    if (delivered.length >= cap) break;
    const event = { id: row.id, event_type: row.event_type, payload: U.safeJson(row.payload_json, {}) };
    const result = notifications.deliver(uid, event, 'in_app');
    const attempts = (Number(row.delivery_attempts) || 0) + 1;
    if (result.delivered) {
      db.prepare(`UPDATE proactive_events SET status='delivered', delivered_at=?, delivery_attempts=?, last_attempt_at=?, last_error='', next_retry_at=NULL WHERE id = ?`)
        .run(now(), attempts, now(), row.id);
      delivered.push(event);
    } else {
      const retryAt = new Date(Date.now() + 5 * 60000).toISOString();
      db.prepare(`UPDATE proactive_events SET delivery_attempts=?, last_attempt_at=?, last_error=?, next_retry_at=? WHERE id = ?`)
        .run(attempts, now(), String(result.error || 'delivery_failed').slice(0, 500), retryAt, row.id);
    }
  }
  return delivered;
}

function listEvents(userId, status) {
  const uid = String(userId || '');
  const rows = status
    ? db.prepare('SELECT * FROM proactive_events WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT 50').all(uid, status)
    : db.prepare('SELECT * FROM proactive_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(uid);
  return rows.map((r) => ({
    id: r.id, event_type: r.event_type, dedupe_key: r.dedupe_key,
    payload: U.safeJson(r.payload_json, {}), status: r.status, created_at: r.created_at, delivered_at: r.delivered_at,
  }));
}

function dismiss(userId, eventId) {
  const info = db.prepare(`UPDATE proactive_events SET status='dismissed' WHERE id = ? AND user_id = ?`).run(String(eventId || ''), String(userId || ''));
  return { dismissed: info.changes > 0 };
}

module.exports = { getPreferences, setPreferences, inQuietHours, generateEvents, deliverPending, listEvents, dismiss };