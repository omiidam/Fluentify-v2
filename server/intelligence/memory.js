'use strict';

const { db } = require('../db');
const auth = require('../auth');
const U = require('./util');

function now() { return auth.iso(); }
function id(p) { return auth.newId(p); }

function list(userId, category) {
  const uid = String(userId || '');
  const rows = category
    ? db.prepare('SELECT * FROM learner_memory WHERE user_id = ? AND category = ? ORDER BY updated_at DESC').all(uid, category)
    : db.prepare('SELECT * FROM learner_memory WHERE user_id = ? ORDER BY category, updated_at DESC').all(uid);
  return rows.map((r) => ({
    id: r.id, category: r.category, key: r.key, value: U.safeJson(r.value_json, null),
    source: r.source, confidence: r.confidence, created_at: r.created_at, updated_at: r.updated_at,
  }));
}

function get(userId, category, key) {
  const row = db.prepare('SELECT * FROM learner_memory WHERE user_id = ? AND category = ? AND key = ?')
    .get(String(userId || ''), category, key);
  if (!row) return null;
  return { id: row.id, category: row.category, key: row.key, value: U.safeJson(row.value_json, null), source: row.source, confidence: row.confidence, created_at: row.created_at, updated_at: row.updated_at };
}

function set(userId, category, key, value, source, confidence) {
  const uid = String(userId || '');
  const cat = String(category || 'context').slice(0, 40);
  const k = String(key || '').slice(0, 120);
  if (!k) throw new Error('key required');
  const t = now();
  const existing = db.prepare('SELECT id FROM learner_memory WHERE user_id = ? AND category = ? AND key = ?').get(uid, cat, k);
  if (existing) {
    db.prepare(`UPDATE learner_memory SET value_json = ?, source = ?, confidence = ?, updated_at = ? WHERE id = ?`)
      .run(JSON.stringify(value === undefined ? null : value), String(source || 'user').slice(0, 40), Number.isFinite(Number(confidence)) ? Number(confidence) : 1, t, existing.id);
    return get(userId, cat, k);
  }
  const newId = id('lm');
  db.prepare(`INSERT INTO learner_memory(id, user_id, category, key, value_json, source, confidence, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(newId, uid, cat, k, JSON.stringify(value === undefined ? null : value), String(source || 'user').slice(0, 40), Number.isFinite(Number(confidence)) ? Number(confidence) : 1, t, t);
  return get(userId, cat, k);
}

function remove(userId, category, key) {
  const info = db.prepare('DELETE FROM learner_memory WHERE user_id = ? AND category = ? AND key = ?')
    .run(String(userId || ''), category, key);
  return { deleted: info.changes > 0 };
}

function removeById(userId, id) {
  const info = db.prepare('DELETE FROM learner_memory WHERE user_id = ? AND id = ?').run(String(userId || ''), id);
  return { deleted: info.changes > 0 };
}

module.exports = { list, get, set, remove, removeById };