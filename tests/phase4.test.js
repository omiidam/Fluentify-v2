'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-phase4-test-'));
process.env.FLUENTIFY_DB = path.join(tmpDir, 'test.db');
process.env.RAG_ENABLED = '0';
process.env.RAG_AUTO_INGEST = '0';
process.env.AGENT_ENABLED = '0';
delete process.env.AI_BASE_URL;

const { db } = require('../server/db');
const auth = require('../server/auth');
const intelligence = require('../server/intelligence');

function createUser(id, name) {
  db.prepare(`INSERT OR REPLACE INTO users(id, username, email, name, age, audience, status, email_verified, password_hash)
    VALUES (?,?,?,?,?,?, 'active', 1, ?)`).run(id, id, id + '@test.local', name, 25, 'adult', 'x');
  db.prepare(`INSERT OR REPLACE INTO subscriptions(user_id, plan, status, updated_at) VALUES (?,?, 'active', ?)`)
    .run(id, 'free', new Date().toISOString());
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

function putSync(userId, collection, key, value) {
  const now = new Date().toISOString();
  const row = db.prepare(`SELECT revision FROM sync_records WHERE user_id = ? AND collection = ? AND record_id = ?`).get(userId, collection, key);
  const rev = row ? Number(row.revision) + 1 : 1;
  const data = JSON.stringify({ value: JSON.stringify(value) });
  db.prepare(`INSERT INTO sync_records(user_id, collection, record_id, data, client_updated_at, updated_at, revision, deleted)
    VALUES (?,?,?,?,?,?,?,0)
    ON CONFLICT(user_id, collection, record_id) DO UPDATE SET
      data = excluded.data, client_updated_at = excluded.client_updated_at,
      updated_at = excluded.updated_at, revision = excluded.revision, deleted = 0`)
    .run(userId, collection, key, data, now, now, rev);
}

test('P4.1 intelligence analysis handles insufficient data safely', () => {
  const user = createUser('u_p4_1', 'P4 One');
  const summary = intelligence.engine.runAnalysis(user.id);
  assert.ok(summary);
  assert.equal(summary.insufficient_data, true);
  assert.deepEqual(summary.weaknesses, []);
  const latest = intelligence.engine.latestSummary(user.id);
  assert.ok(latest);
});

test('P4.2 memory CRUD and cross-user isolation', () => {
  const a = createUser('u_p4_a', 'User A');
  const b = createUser('u_p4_b', 'User B');
  const item = intelligence.memory.set(a.id, 'preference', 'pace', 'slow', 'user', 0.9);
  assert.equal(item.value, 'slow');
  assert.equal(intelligence.memory.get(a.id, 'preference', 'pace').value, 'slow');
  assert.equal(intelligence.memory.get(b.id, 'preference', 'pace'), null);
  assert.equal(intelligence.memory.list(b.id).length, 0);
  intelligence.memory.set(b.id, 'preference', 'pace', 'fast', 'user', 1);
  assert.equal(intelligence.memory.get(a.id, 'preference', 'pace').value, 'slow');
  assert.equal(intelligence.memory.remove(b.id, 'preference', 'pace').deleted, true);
  assert.equal(intelligence.memory.get(b.id, 'preference', 'pace'), null);
  assert.equal(intelligence.memory.get(a.id, 'preference', 'pace').value, 'slow');
});

test('P4.3 memory delete by id is user scoped', () => {
  const a = createUser('u_p4_c', 'User C');
  const b = createUser('u_p4_d', 'User D');
  const item = intelligence.memory.set(a.id, 'context', 'note', 'hello', 'user', 1);
  assert.equal(intelligence.memory.removeById(b.id, item.id).deleted, false);
  assert.equal(intelligence.memory.get(a.id, 'context', 'note').value, 'hello');
  assert.equal(intelligence.memory.removeById(a.id, item.id).deleted, true);
});

test('P4.4 proactive events dedupe and frequency limits', () => {
  const user = createUser('u_p4_e', 'User E');
  const summary = { weekly_minutes: 0, tracked_days: 5, review_items: 0, weaknesses: [], trends: [], optimization: { changes: [] }, completed_levels: 1 };
  const first = intelligence.proactive.generateEvents(user.id, summary);
  const second = intelligence.proactive.generateEvents(user.id, summary);
  assert.ok(first.length > 0);
  assert.equal(second.length, 0);
  const prefs = intelligence.proactive.getPreferences(user.id);
  assert.equal(prefs.max_per_week >= 0, true);
  // frequency cap
  intelligence.proactive.setPreferences(user.id, { max_per_week: 1 });
  const delivered = intelligence.proactive.deliverPending(user.id, new Date());
  assert.ok(delivered.length <= 1);
  const delivered2 = intelligence.proactive.deliverPending(user.id, new Date());
  assert.equal(delivered2.length, 0);
});

test('P4.5 quiet hours use timezone offset', () => {
  const prefs = { quiet_hours_start: '22:00', quiet_hours_end: '08:00', timezone: 'UTC' };
  const utcNight = new Date('2026-01-01T23:30:00.000Z');
  assert.equal(intelligence.proactive.inQuietHours(prefs, utcNight), true);
  const tehranPrefs = { quiet_hours_start: '22:00', quiet_hours_end: '08:00', timezone: 'Asia/Tehran' };
  // 23:30 UTC = 03:00 Tehran next day, inside quiet hours
  assert.equal(intelligence.proactive.inQuietHours(tehranPrefs, utcNight), true);
  const invalid = { quiet_hours_start: '22:00', quiet_hours_end: '08:00', timezone: 'Not/AZone' };
  assert.equal(intelligence.util.isValidTimezone(invalid.timezone), false);
  // invalid timezone falls back to UTC without throwing
  assert.doesNotThrow(() => intelligence.proactive.inQuietHours(invalid, utcNight));
});

test('P4.6 timezone preference persists and updates', () => {
  const user = createUser('u_p4_f', 'User F');
  const prefs = intelligence.proactive.setPreferences(user.id, { timezone: 'Europe/London', quiet_hours_start: '23:00', quiet_hours_end: '07:00' });
  assert.equal(prefs.timezone, 'Europe/London');
  assert.equal(prefs.quiet_hours_start, '23:00');
  const again = intelligence.proactive.getPreferences(user.id);
  assert.equal(again.timezone, 'Europe/London');
  // invalid timezone is ignored
  const bad = intelligence.proactive.setPreferences(user.id, { timezone: 'Mars/Olympus' });
  assert.equal(bad.timezone, 'Europe/London');
});

test('P4.7 exercise question history records and isolates users', () => {
  const a = createUser('u_p4_g', 'User G');
  const b = createUser('u_p4_h', 'User H');
  intelligence.exercise.record(a.id, { exercise_id: 'ex1', question_id: 'q1', topic: 'relative clauses', skill: 'grammar', submitted_answer: 'wrong', correct: false, difficulty: 'B1' });
  intelligence.exercise.record(a.id, { exercise_id: 'ex1', question_id: 'q2', topic: 'relative clauses', skill: 'grammar', submitted_answer: 'right', correct: true, difficulty: 'B1' });
  intelligence.exercise.record(b.id, { exercise_id: 'ex2', question_id: 'q3', topic: 'plurals', skill: 'grammar', submitted_answer: 'wrong', correct: false, difficulty: 'A1' });
  const aItems = intelligence.exercise.list(a.id);
  const bItems = intelligence.exercise.list(b.id);
  assert.equal(aItems.length, 2);
  assert.equal(bItems.length, 1);
  assert.equal(aItems.every((r) => r.correct !== undefined), true);
  assert.equal(JSON.stringify(aItems).includes('plurals'), false);
});

test('P4.8 repeated mistake detection requires threshold', () => {
  const user = createUser('u_p4_i', 'User I');
  for (let i = 0; i < 3; i++) {
    intelligence.exercise.record(user.id, { exercise_id: 'ex', question_id: 'q' + i, topic: 'articles', skill: 'grammar', submitted_answer: 'a', correct: false, difficulty: 'A2' });
  }
  const results = intelligence.exercise.list(user.id);
  const w = intelligence.exercise.analyzeWeaknesses(results, intelligence.config.thresholds());
  assert.ok(w.supported.length >= 1);
  assert.ok(w.supported.some((x) => x.skill.includes('grammar')));
  // single incorrect should not create supported weakness
  const user2 = createUser('u_p4_j', 'User J');
  intelligence.exercise.record(user2.id, { exercise_id: 'ex', question_id: 'q1', topic: 'articles', skill: 'grammar', submitted_answer: 'a', correct: false, difficulty: 'A2' });
  const w2 = intelligence.exercise.analyzeWeaknesses(intelligence.exercise.list(user2.id), intelligence.config.thresholds());
  assert.equal(w2.supported.length, 0);
});

test('P4.9 exercise history feeds intelligence weaknesses', () => {
  const user = createUser('u_p4_k', 'User K');
  for (let i = 0; i < 4; i++) {
    intelligence.exercise.record(user.id, { exercise_id: 'ex', question_id: 'q' + i, topic: 'tenses', skill: 'grammar', submitted_answer: 'x', correct: false, difficulty: 'B1' });
  }
  putSync(user.id, 'progress', 'fluentify.time.v1', { total: 1000, days: {} });
  const summary = intelligence.engine.runAnalysis(user.id);
  assert.ok(summary.weaknesses.some((w) => String(w.skill).includes('grammar')));
});

test('P4.10 vocabulary recognition vs usage detection', () => {
  const user = createUser('u_p4_l', 'User L');
  for (let i = 0; i < 4; i++) {
    intelligence.exercise.record(user.id, { exercise_id: 'e', question_id: 'r' + i, topic: 'vocab', skill: 'vocabulary_recognition', submitted_answer: 'x', correct: true, difficulty: 'A2' });
    intelligence.exercise.record(user.id, { exercise_id: 'e', question_id: 'u' + i, topic: 'vocab', skill: 'vocabulary_usage', submitted_answer: 'x', correct: false, difficulty: 'A2' });
  }
  const w = intelligence.exercise.analyzeWeaknesses(intelligence.exercise.list(user.id), intelligence.config.thresholds());
  assert.ok(w.supported.some((x) => x.skill.includes('contextual usage')));
});

test('P4.11 notification preferences defaults and retry fields', () => {
  const user = createUser('u_p4_m', 'User M');
  const prefs = intelligence.proactive.getPreferences(user.id);
  assert.equal(prefs.timezone, 'UTC');
  assert.equal(prefs.enabled, true);
  const db = require('../server/db').db;
  const cols = db.prepare('PRAGMA table_info(proactive_events)').all().map((c) => c.name);
  for (const c of ['delivery_attempts', 'last_attempt_at', 'last_error', 'next_retry_at']) assert.ok(cols.includes(c));
  const tcols = db.prepare('PRAGMA table_info(notification_preferences)').all().map((c) => c.name);
  assert.ok(tcols.includes('timezone'));
});

test('P4.12 notification provider interface lists in_app', () => {
  assert.ok(intelligence.notifications.listProviders().includes('in_app'));
  const r = intelligence.notifications.deliver('u', { id: 'e' }, 'in_app');
  assert.equal(r.delivered, true);
  const r2 = intelligence.notifications.deliver('u', { id: 'e' }, 'missing');
  assert.equal(r2.delivered, true); // falls back to in_app
});

test('P4.13 exercise answers API records and lists', async () => {
  // smoke via module + db only
  const user = createUser('u_p4_n', 'User N');
  intelligence.exercise.recordMany(user.id, [
    { exercise_id: 'ex', question_id: 'q1', topic: 'x', skill: 'grammar', submitted_answer: 'a', correct: false },
  ]);
  assert.equal(intelligence.exercise.list(user.id).length, 1);
});

// cleanup
process.on('exit', () => {
  try { db.close(); } catch (e) {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
});