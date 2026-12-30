'use strict';

/* Daily chat allowance. One row per caller per Tehran day:
   5 messages for free accounts, 25 for Premium. Signed-in learners are
   counted by user id across devices; guests are counted by their install id
   (X-Fluentify-Device), with the IP as a last resort. */

const crypto = require('crypto');
const { db } = require('./db');
const auth = require('./auth');

const TZ_MIN = 210;                 // GMT+03:30; Iran has no DST
const FREE_DAILY = 5;
const PREMIUM_DAILY = 25;
const KEEP_DAYS = 30;

function dayKey(date = new Date()) {
  const local = new Date(date.getTime() + TZ_MIN * 60 * 1000);
  return local.getUTCFullYear() + '-' +
    String(local.getUTCMonth() + 1).padStart(2, '0') + '-' +
    String(local.getUTCDate()).padStart(2, '0');
}

/* Next 00:00 in Tehran, as an ISO timestamp for the reset countdown. */
function resetAt(date = new Date()) {
  const local = new Date(date.getTime() + TZ_MIN * 60 * 1000);
  const next = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(),
    local.getUTCDate() + 1, 0, 0, 0, 0);
  return new Date(next - TZ_MIN * 60 * 1000).toISOString();
}

function isPremium(user) {
  if (!user) return false;
  const sub = db.prepare('SELECT plan, status FROM subscriptions WHERE user_id = ?').get(user.id);
  return !!sub && sub.plan !== 'free' &&
    (sub.status === 'active' || sub.status === 'trialing');
}

function allowanceFor(user) {
  return isPremium(user) ? PREMIUM_DAILY : FREE_DAILY;
}

function subjectFor(req, user) {
  if (user && user.id) return 'user:' + user.id;
  const headers = (req && req.headers) || {};
  const device = String(headers['x-fluentify-device'] || '').trim().slice(0, 80);
  if (device) return 'device:' + device;
  const ip = String(headers['x-forwarded-for'] || (req && req.socket && req.socket.remoteAddress) || '')
    .split(',')[0].trim();
  const hash = crypto.createHash('sha256').update(ip || 'unknown').digest('hex').slice(0, 24);
  return 'ip:' + hash;
}

function shape(allowance, used, day, now) {
  const left = Math.max(0, allowance - used);
  return {
    allowance,
    daily_allowance: allowance,
    used,
    left,
    remaining: left,
    daily_remaining: left,
    bought: 0,
    exhausted: left <= 0,
    reset_at: resetAt(now),
    day,
  };
}

function usedOn(subject, day) {
  const row = db.prepare('SELECT used FROM chat_usage WHERE subject = ? AND day = ?')
    .get(subject, day);
  return row ? Number(row.used) || 0 : 0;
}

function quotaFor(req, user, now = new Date()) {
  const day = dayKey(now);
  const allowance = allowanceFor(user);
  const subject = subjectFor(req, user);
  return shape(allowance, usedOn(subject, day), day, now);
}

const consumeTx = db.transaction((subject, day, allowance, nowIso) => {
  const used = usedOn(subject, day);
  if (used >= allowance) return false;
  db.prepare(`INSERT INTO chat_usage(subject, day, used, updated_at)
    VALUES (?,?,1,?)
    ON CONFLICT(subject, day) DO UPDATE SET
      used = chat_usage.used + 1,
      updated_at = excluded.updated_at`).run(subject, day, nowIso);
  return true;
});

/* Count one message before the reply is generated. Returns allowed=false
   when the daily allowance is already spent; the returned chat is always the
   current counter so the client can show the true number. */
function consume(req, user, now = new Date()) {
  const day = dayKey(now);
  const allowance = allowanceFor(user);
  const subject = subjectFor(req, user);
  const allowed = consumeTx(subject, day, allowance, auth.iso(now));
  return { allowed, chat: shape(allowance, usedOn(subject, day), day, now) };
}

function prune() {
  try {
    const cutoff = dayKey(new Date(Date.now() - KEEP_DAYS * 86400000));
    db.prepare('DELETE FROM chat_usage WHERE day < ?').run(cutoff);
  } catch (e) { /* best effort */ }
}
prune();

module.exports = {
  FREE_DAILY, PREMIUM_DAILY, dayKey, resetAt,
  isPremium, allowanceFor, subjectFor, quotaFor, consume, prune,
};
