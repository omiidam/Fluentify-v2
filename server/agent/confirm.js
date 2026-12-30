'use strict';

/* Database-backed confirmation for Agent write tools. A confirmation binds
   to the authenticated user, exact tool, exact arguments, and an expiry time.
   Approving consumes the pending row inside the same transaction that runs
   the write and verifies its result, preventing duplicate execution. */

const crypto = require('crypto');
const { db } = require('../db');
const auth = require('../auth');
const { getTool, validateArgs } = require('./tools/registry');
const { writeToolLog, argsHashOf } = require('./tool-log');
const { logAgent } = require('./log');

function err(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function ttlMs() {
  const n = Number(process.env.AGENT_CONFIRM_TTL_MS);
  if (Number.isFinite(n) && n >= 30000 && n <= 24 * 60 * 60 * 1000) return Math.round(n);
  return 10 * 60 * 1000;
}

function stableStringify(value) {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

function canonicalArgs(args) {
  const value = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  return stableStringify(value);
}

function signatureHash(toolName, args) {
  return crypto.createHash('sha256').update(String(toolName || '') + '|' + canonicalArgs(args)).digest('hex');
}

function isExpired(row, nowMs = Date.now()) {
  const at = Date.parse(row && row.expires_at ? row.expires_at : '');
  return !Number.isFinite(at) || at <= nowMs;
}

function createOrReusePending(user, tool, args, summary, ctx = {}) {
  if (!user || !user.id) throw err('auth_required', 'Please sign in to confirm this change.');
  const nowIso = auth.iso();
  const argsJson = canonicalArgs(args);
  const sig = signatureHash(tool.name, args);
  const tx = db.transaction(() => {
    const rows = db.prepare(`SELECT * FROM agent_confirmations
      WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC, id DESC`).all(user.id);
    for (const row of rows) {
      if (isExpired(row)) {
        db.prepare(`UPDATE agent_confirmations SET status = 'expired', resolved_at = ?
          WHERE id = ? AND status = 'pending'`).run(nowIso, row.id);
        continue;
      }
      if (row.tool_name === tool.name && row.args_hash === sig) return row;
      db.prepare(`UPDATE agent_confirmations SET status = 'canceled', resolved_at = ?
        WHERE id = ? AND status = 'pending'`).run(nowIso, row.id);
    }
    const id = auth.newId('cf');
    const expires = new Date(Date.now() + ttlMs()).toISOString();
    db.prepare(`INSERT INTO agent_confirmations
      (id, user_id, device_id, tool_name, args_json, args_hash, summary, status, created_at, expires_at)
      VALUES (?,?,?,?,?,?,?, 'pending', ?, ?)`)
      .run(id, user.id, String(ctx.deviceId || '').slice(0, 80), tool.name, argsJson, sig,
        String(summary || '').slice(0, 300), nowIso, expires);
    return db.prepare('SELECT * FROM agent_confirmations WHERE id = ?').get(id);
  });
  return tx();
}

function latestPendingRow(userId) {
  if (!userId) return { row: null, expired: false };
  const row = db.prepare(`SELECT * FROM agent_confirmations
    WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC, id DESC LIMIT 1`).get(userId);
  if (!row) return { row: null, expired: false };
  if (isExpired(row)) {
    db.prepare(`UPDATE agent_confirmations SET status = 'expired', resolved_at = ?
      WHERE id = ? AND status = 'pending'`).run(auth.iso(), row.id);
    return { row: null, expired: true };
  }
  return { row, expired: false };
}

function pendingForUser(userId) {
  const info = latestPendingRow(userId);
  return info.row || null;
}

function cancelRow(userId, row) {
  const nowIso = auth.iso();
  const changed = db.prepare(`UPDATE agent_confirmations SET status = 'canceled', resolved_at = ?
    WHERE id = ? AND user_id = ? AND status = 'pending'`).run(nowIso, row.id, userId);
  return changed.changes === 1;
}

function approveRow(user, row, ctx = {}) {
  const tool = getTool(row.tool_name);
  if (!tool || !tool.requiresConfirmation) {
    throw err('confirmation_invalid', 'This pending operation is not supported.');
  }
  if (tool.requiresAuth && !user) throw err('auth_required', 'Please sign in to confirm this change.');
  if (tool.audience && Array.isArray(tool.audience)) {
    const audience = user && user.audience === 'kids' ? 'kids' : 'adult';
    if (!tool.audience.includes(audience)) throw err('unsupported_for_audience', 'This operation is not available for this account type.');
  }
  let args;
  try { args = JSON.parse(row.args_json || '{}'); } catch (e) { throw err('confirmation_invalid', 'The pending operation is invalid.'); }
  const checked = validateArgs(tool, args);
  if (!checked.ok) throw err('confirmation_invalid', 'The pending operation arguments are invalid.');
  const expected = signatureHash(row.tool_name, checked.args);
  if (expected !== row.args_hash) throw err('confirmation_invalid', 'The pending operation could not be verified.');
  const started = Date.now();
  const argsHash = argsHashOf(row.tool_name, checked.args);

  let result;
  try {
    const tx = db.transaction(() => {
      const claimed = db.prepare(`UPDATE agent_confirmations SET status = 'executed', resolved_at = ?
        WHERE id = ? AND user_id = ? AND status = 'pending'`).run(auth.iso(), row.id, user.id);
      if (claimed.changes !== 1) throw err('confirmation_already_resolved', 'This confirmation was already handled.');
      const out = tool.handler(checked.args, Object.assign({}, ctx, { user }));
      if (!out || out.ok === false) throw err('tool_failed', 'The operation could not be completed.');
      db.prepare('UPDATE agent_confirmations SET result_json = ? WHERE id = ?')
        .run(JSON.stringify(out), row.id);
      return out;
    });
    result = tx();
  } catch (e) {
    const code = e && typeof e.code === 'string' && e.code !== 'SQLITE_ERROR' ? e.code : 'tool_failed';
    if (code !== 'confirmation_already_resolved') {
      try {
        db.prepare(`UPDATE agent_confirmations SET status = 'failed', resolved_at = ?
          WHERE id = ? AND user_id = ? AND status = 'pending'`).run(auth.iso(), row.id, user.id);
      } catch (ignored) { /* best effort */ }
    }
    writeToolLog({
      request_id: ctx.requestId || '', user, tool: row.tool_name, category: tool.category,
      status: 'error', error_code: code, duration_ms: Date.now() - started,
      args_hash: argsHash, result_chars: 0,
    });
    logAgent('confirmation', { request_id: ctx.requestId || '', tool: row.tool_name, status: 'failed', error_code: code });
    throw err(code, code === 'confirmation_already_resolved'
      ? 'This confirmation was already handled.'
      : 'The change could not be completed. Nothing was changed.');
  }

  const actions = [];
  if (typeof tool.resultAction === 'function') {
    const action = tool.resultAction(result);
    if (action) actions.push(action);
  }
  const reply = row.tool_name === 'update_study_goal' && result && result.updated
    ? `Done — your daily learning goal is now ${result.minutes} minutes. / هدف یادگیری روزانه شما به ${result.minutes} دقیقه تغییر کرد.`
    : 'Done. The change was saved and verified. / انجام شد و تغییر با موفقیت ذخیره شد.';
  writeToolLog({
    request_id: ctx.requestId || '', user, tool: row.tool_name, category: tool.category,
    status: 'executed', error_code: '', duration_ms: Date.now() - started,
    args_hash: argsHash, result_chars: JSON.stringify(result || {}).length,
  });
  logAgent('confirmation', {
    request_id: ctx.requestId || '', tool: row.tool_name, category: tool.category,
    status: 'executed', duration_ms: Date.now() - started,
  });
  return { status: 'executed', result, actions, reply };
}

function resolveConfirmation(user, id, decision, ctx = {}) {
  if (!user || !user.id) throw err('auth_required', 'Please sign in to confirm this change.');
  const row = db.prepare('SELECT * FROM agent_confirmations WHERE id = ? AND user_id = ?').get(String(id || ''), user.id);
  if (!row) throw err('confirmation_not_found', 'That confirmation was not found for this account.');
  const choice = String(decision || '').toLowerCase();
  if (choice !== 'approve' && choice !== 'yes' && choice !== 'cancel' && choice !== 'no') {
    throw err('invalid_decision', 'Decision must be approve or cancel.');
  }
  const nowIso = auth.iso();
  if (row.status === 'expired' || (row.status === 'pending' && isExpired(row))) {
    if (row.status === 'pending') {
      db.prepare(`UPDATE agent_confirmations SET status = 'expired', resolved_at = ?
        WHERE id = ? AND status = 'pending'`).run(nowIso, row.id);
    }
    throw err('confirmation_expired', 'That confirmation has expired. Please ask again to make the change.');
  }
  if (row.status !== 'pending') {
    throw err('confirmation_already_resolved', row.status === 'executed'
      ? 'That change was already completed.'
      : 'That confirmation is no longer pending.');
  }
  if (choice === 'cancel' || choice === 'no') {
    if (!cancelRow(user.id, row)) throw err('confirmation_already_resolved', 'That confirmation is no longer pending.');
    const reply = row.tool_name === 'update_study_goal'
      ? 'Canceled — your daily learning goal was not changed. / لغو شد؛ هدف روزانه تغییر نکرد.'
      : 'Canceled — nothing was changed. / لغو شد؛ تغییری انجام نشد.';
    logAgent('confirmation', { request_id: ctx.requestId || '', tool: row.tool_name, status: 'canceled' });
    return { status: 'canceled', actions: [], reply };
  }
  return approveRow(user, row, ctx);
}

function resolveLatestForUser(user, decision, ctx = {}) {
  if (!user || !user.id) return null;
  const latest = latestPendingRow(user.id);
  if (latest.expired) {
    return {
      status: 'expired',
      actions: [],
      reply: 'That confirmation has expired. Please ask me again to make the change. / مهلت تأیید تمام شد؛ لطفاً دوباره درخواست را بگویید.',
    };
  }
  if (!latest.row) return null;
  try {
    return resolveConfirmation(user, latest.row.id, decision, ctx);
  } catch (e) {
    if (e && e.code === 'confirmation_expired') {
      return { status: 'expired', actions: [], reply: 'That confirmation has expired. Please ask me again to make the change. / مهلت تأیید تمام شد؛ لطفاً دوباره درخواست را بگویید.' };
    }
    if (e && e.code === 'confirmation_already_resolved') {
      return { status: 'already_resolved', actions: [], reply: 'That confirmation was already handled. / این تأیید قبلاً بررسی شده است.' };
    }
    throw e;
  }
}

function cancelPendingById(userId, id, ctx = {}) {
  if (!userId || !id) return false;
  const changed = db.prepare(`UPDATE agent_confirmations SET status = 'canceled', resolved_at = ?
    WHERE id = ? AND user_id = ? AND status = 'pending'`).run(auth.iso(), String(id), userId);
  if (changed.changes === 1) {
    logAgent('confirmation', { request_id: ctx.requestId || '', id: String(id).slice(0, 40), status: 'canceled' });
    return true;
  }
  return false;
}

function parseYesNo(message) {
  const text = String(message == null ? '' : message).trim().toLowerCase()
    .replace(/[\u200c\u200f\u200e]/g, '').replace(/[.!؟?،,]+$/g, '').trim();
  if (!text || text.length > 32) return null;
  if (/^(yes|yeah|yep|ok|okay|sure|confirm|approved?|go ahead|please do|do it|بله|آره|اره|باشه|تایید|تأیید|اوکی|انجام بده|موافقم)$/.test(text)) return 'approve';
  if (/^(no|nope|cancel|stop|don'?t|do not|انصراف|نه|خیر|لغو|لغو کن|انجام نده)$/.test(text)) return 'cancel';
  return null;
}

module.exports = {
  ttlMs, canonicalArgs, signatureHash, createOrReusePending, latestPendingRow,
  pendingForUser, resolveConfirmation, resolveLatestForUser, parseYesNo, isExpired,
  cancelPendingById,
};
