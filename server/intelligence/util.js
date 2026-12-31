'use strict';

/* Shared deterministic helpers for Phase 4 intelligence modules. */

const LEVELS = ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const RANK = Object.fromEntries(LEVELS.map((level, index) => [level, index]));

function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function localDateKey(date, offsetMinutes = 0) {
  const d = date instanceof Date ? new Date(date.getTime()) : new Date(date);
  if (!Number.isFinite(d.getTime())) return '';
  const local = new Date(d.getTime() + (Number(offsetMinutes) || 0) * 60000);
  return local.toISOString().slice(0, 10);
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

function parseDay(value) {
  const key = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = new Date(key + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) ? date : null;
}

function daysBetween(fromDay, toDay) {
  const a = parseDay(fromDay);
  const b = parseDay(toDay);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampText(value, max = 240) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

function normalizeLevel(value) {
  const text = String(value || '').trim().toUpperCase().replace(/-/g, '').replace(/\s+/g, '');
  if (text === 'PRE' || text === 'PREA1') return 'PRE';
  return RANK[text] !== undefined ? text : null;
}

function nextLevel(level) {
  const norm = normalizeLevel(level);
  if (!norm) return null;
  const index = RANK[norm];
  return index < LEVELS.length - 1 ? LEVELS[index + 1] : null;
}

function previousLevel(level) {
  const norm = normalizeLevel(level);
  if (!norm) return null;
  const index = RANK[norm];
  return index > 0 ? LEVELS[index - 1] : null;
}

function isoWeekKey(date) {
  const d = date instanceof Date ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())) : new Date();
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function safeJson(value, fallback) {
  if (value && typeof value === 'object') return value;
  if (value == null || value === '') return fallback;
  try { return JSON.parse(value); } catch (e) { return fallback; }
}

function isValidTimezone(tz) {
  const value = String(tz || '').trim();
  if (!value) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch (e) { return false; }
}

function timezoneOffsetMinutes(tz, date) {
  const value = isValidTimezone(tz) ? tz : 'UTC';
  const d = date instanceof Date ? date : new Date(date || Date.now());
  if (!Number.isFinite(d.getTime())) return 0;
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: value, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    });
    const parts = dtf.formatToParts(d);
    const get = (type) => parts.find((p) => p.type === type)?.value || '0';
    const asUtc = Date.UTC(
      Number(get('year')), Number(get('month')) - 1, Number(get('day')),
      Number(get('hour')), Number(get('minute')), Number(get('second'))
    );
    return Math.round((asUtc - d.getTime()) / 60000);
  } catch (e) { return 0; }
}

module.exports = {
  LEVELS, RANK, dayKey, localDateKey, addDays, parseDay, daysBetween, num,
  clampText, normalizeLevel, nextLevel, previousLevel, isoWeekKey, safeJson,
  isValidTimezone, timezoneOffsetMinutes,
};
