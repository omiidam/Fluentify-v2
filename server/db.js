'use strict';

/* SQLite3 storage: schema, migrations and seed data.
   One synchronous connection (better-sqlite3) keeps the handlers simple and
   SQLite's WAL mode lets the admin panel read while a learner syncs. */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');
const auth = require('./auth');
const webhooks = require('./webhooks');

fs.mkdirSync(path.dirname(config.DB_PATH), { recursive: true });
const db = new Database(config.DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  age INTEGER,
  audience TEXT NOT NULL DEFAULT 'adult' CHECK (audience IN ('adult','kids')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','unverified','suspended','disabled','deleted')),
  email_verified INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  totp_secret TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  admin_id TEXT REFERENCES admins(id) ON DELETE CASCADE,
  access_hash TEXT NOT NULL UNIQUE,
  refresh_hash TEXT NOT NULL UNIQUE,
  device_id TEXT,
  device_label TEXT,
  platform TEXT,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  refresh_expires_at TEXT NOT NULL,
  revoked_at TEXT,
  CHECK (user_id IS NOT NULL OR admin_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_sessions_admin ON sessions(admin_id, revoked_at);
CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','trialing','past_due','canceled','none')),
  current_period_end TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS config_versions (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL UNIQUE,
  document TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  notes TEXT,
  created_by TEXT REFERENCES admins(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT
);
CREATE TABLE IF NOT EXISTS feature_flags (
  key TEXT PRIMARY KEY,
  description TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 0,
  platforms TEXT NOT NULL DEFAULT '["web","android"]',
  audiences TEXT NOT NULL DEFAULT '["adult","kids"]',
  min_version TEXT,
  rollout_percent INTEGER NOT NULL DEFAULT 100,
  subscription_required INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  message_en TEXT NOT NULL,
  message_fa TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','notice','warning','maintenance','update')),
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all','adult','kids')),
  active INTEGER NOT NULL DEFAULT 1,
  starts_at TEXT,
  ends_at TEXT,
  link TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS releases (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'android' CHECK (platform IN ('android','web')),
  channel TEXT NOT NULL DEFAULT 'stable' CHECK (channel IN ('development','beta','stable')),
  version_name TEXT NOT NULL,
  version_code INTEGER NOT NULL DEFAULT 1,
  minimum_version TEXT NOT NULL DEFAULT '1.0.0',
  update_policy TEXT NOT NULL DEFAULT 'optional' CHECK (update_policy IN ('optional','recommended','required')),
  notes_en TEXT NOT NULL DEFAULT '',
  notes_fa TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  download_url TEXT,
  file_size INTEGER,
  sha256 TEXT,
  released_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS content_packages (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  category TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all',
  size INTEGER NOT NULL DEFAULT 0,
  manifest TEXT NOT NULL DEFAULT '{"files":[]}',
  sha256 TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published',
  storage_path TEXT NOT NULL DEFAULT '',
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (category, version)
);
CREATE TABLE IF NOT EXISTS sync_records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  data TEXT,
  client_updated_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00Z',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revision INTEGER NOT NULL DEFAULT 1,
  deleted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, collection, record_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_rev ON sync_records(user_id, revision);
CREATE TABLE IF NOT EXISTS assessment_sittings (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  device_key TEXT NOT NULL DEFAULT '',
  result_at TEXT NOT NULL DEFAULT '',
  overall TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  result_json TEXT NOT NULL DEFAULT '{}',
  answers_json TEXT NOT NULL DEFAULT '{}',
  writing_json TEXT NOT NULL DEFAULT '{}',
  evaluation_json TEXT,
  study_plan_json TEXT,
  model TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_assessment_created ON assessment_sittings(created_at);
CREATE INDEX IF NOT EXISTS idx_assessment_lookup ON assessment_sittings(device_key, result_at);
CREATE INDEX IF NOT EXISTS idx_assessment_user ON assessment_sittings(user_id, result_at);
CREATE TABLE IF NOT EXISTS ai_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  base_url TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  api_key TEXT NOT NULL DEFAULT '',
  temperature REAL NOT NULL DEFAULT 0.7,
  input_tokens INTEGER NOT NULL DEFAULT 4000,
  max_tokens INTEGER NOT NULL DEFAULT 2000,
  timeout_ms INTEGER NOT NULL DEFAULT 30000,
  system_prompt TEXT NOT NULL DEFAULT '',
  extra_headers TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS chat_usage (
  subject TEXT NOT NULL,
  day TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (subject, day)
);
CREATE INDEX IF NOT EXISTS idx_chat_usage_day ON chat_usage(day);
CREATE TABLE IF NOT EXISTS chat_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL DEFAULT '',
  roleplay TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL DEFAULT '',
  reply TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_feedback_created ON chat_feedback(created_at);
CREATE TABLE IF NOT EXISTS knowledge_collections (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  embedding_model TEXT NOT NULL DEFAULT '',
  embedding_dimensions INTEGER NOT NULL DEFAULT 0,
  manifest_version TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'empty',
  last_ingested_at TEXT,
  last_error TEXT NOT NULL DEFAULT '',
  stats TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS knowledge_documents (
  document_id TEXT PRIMARY KEY,
  source_file TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '',
  last_updated TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'indexed',
  error TEXT NOT NULL DEFAULT '',
  indexed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT NOT NULL REFERENCES knowledge_documents(document_id) ON DELETE CASCADE,
  chunk_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  feature_id TEXT NOT NULL DEFAULT '',
  implementation_status TEXT,
  source_file TEXT NOT NULL DEFAULT '',
  section_title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  version TEXT NOT NULL DEFAULT '',
  last_updated TEXT NOT NULL DEFAULT '',
  metadata TEXT NOT NULL DEFAULT '{}',
  content_hash TEXT NOT NULL,
  embedding_model TEXT NOT NULL DEFAULT '',
  embedding BLOB,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (document_id, chunk_id)
);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_document ON knowledge_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_category ON knowledge_chunks(category);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_status ON knowledge_chunks(implementation_status);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_feature ON knowledge_chunks(feature_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_model ON knowledge_chunks(embedding_model);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_hash ON knowledge_chunks(content_hash);
CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
  chunk_rowid UNINDEXED,
  title,
  section_title,
  content,
  feature_id,
  category,
  status,
  tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TABLE IF NOT EXISTS agent_confirmations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL DEFAULT '',
  tool_name TEXT NOT NULL,
  args_json TEXT NOT NULL,
  args_hash TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','executed','canceled','expired','failed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  resolved_at TEXT,
  result_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_agent_confirmations_user ON agent_confirmations(user_id, status, created_at);
CREATE TABLE IF NOT EXISTS agent_tool_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL DEFAULT '',
  user_hash TEXT NOT NULL DEFAULT '',
  tool_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  error_code TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  args_hash TEXT NOT NULL DEFAULT '',
  result_chars INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_agent_tool_logs_created ON agent_tool_logs(created_at);
CREATE TABLE IF NOT EXISTS auth_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  identifier TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT,
  actor_email TEXT,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
-- Performance indexes (additive, verified with EXPLAIN QUERY PLAN):
-- rate-limit count over auth_attempts, admin user list ordering, and the
-- open-session dashboard count were full table scans before these.
CREATE INDEX IF NOT EXISTS idx_auth_attempts_action_created ON auth_attempts(action, created_at);
CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_open ON sessions(revoked_at, expires_at);
`;

const DEFAULT_CONFIG = {
  schema_version: 1,
  maintenance: { enabled: false, message_en: '', message_fa: '', starts_at: null, ends_at: null, platforms: ['web', 'android'] },
  application: { minimum_version: '1.0.0', latest_version: '1.0.0', update_policy: 'optional', store_url: '', notes_en: '', notes_fa: '' },
  content: { manifest_version: 0 },
  ux: { announcements: true, show_sync_status: true },
};

const DEFAULT_FLAGS = [
  ['chatbot', 'Conversational tutor', 1, '["web","android"]', '["adult","kids"]', 0],
  ['vocabulary', 'Vocabulary panels', 1, '["web","android"]', '["adult","kids"]', 0],
  ['listening', 'Listening and BBC catalog', 1, '["web","android"]', '["adult","kids"]', 0],
  ['reading', 'Reading and stories', 1, '["web","android"]', '["adult","kids"]', 0],
  ['assessments', 'Level check and exams', 1, '["web","android"]', '["adult","kids"]', 0],
  ['kids_games', 'Kids games and Hero Quest', 1, '["web","android"]', '["kids"]', 0],
  ['sync', 'Progress synchronisation', 1, '["web","android"]', '["adult","kids"]', 0],
  ['subscriptions', 'Paid entitlement surfaces', 1, '["web","android"]', '["adult"]', 1],
];

const PHASE4_SCHEMA = `
CREATE TABLE IF NOT EXISTS learner_intelligence_summaries (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level TEXT,
  summary_json TEXT NOT NULL DEFAULT '{}',
  computed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS learning_weaknesses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  area TEXT NOT NULL,
  skill TEXT NOT NULL DEFAULT '',
  evidence_count INTEGER NOT NULL DEFAULT 0,
  distinct_days INTEGER NOT NULL DEFAULT 0,
  confidence TEXT NOT NULL DEFAULT 'low',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved','dismissed')),
  reason TEXT NOT NULL DEFAULT '',
  evidence_json TEXT NOT NULL DEFAULT '[]',
  first_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_learning_weaknesses_user ON learning_weaknesses(user_id, status);
CREATE TABLE IF NOT EXISTS performance_trends (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metric TEXT NOT NULL,
  period TEXT NOT NULL,
  value REAL NOT NULL DEFAULT 0,
  delta REAL,
  direction TEXT NOT NULL DEFAULT 'flat',
  computed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_performance_trends_user ON performance_trends(user_id, metric, period);
CREATE TABLE IF NOT EXISTS learning_recommendations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recommendation_type TEXT NOT NULL,
  content_json TEXT NOT NULL DEFAULT '{}',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','accepted','rejected','applied')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_learning_recommendations_user ON learning_recommendations(user_id, status, created_at);
CREATE TABLE IF NOT EXISTS study_plan_versions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_json TEXT NOT NULL DEFAULT '{}',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('current','proposed','superseded','applied','rejected')),
  parent_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_study_plan_versions_user ON study_plan_versions(user_id, status, created_at);
CREATE TABLE IF NOT EXISTS learner_memory (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL DEFAULT 'null',
  source TEXT NOT NULL DEFAULT 'user',
  confidence REAL NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, category, key)
);
CREATE INDEX IF NOT EXISTS idx_learner_memory_user ON learner_memory(user_id, category);
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  quiet_hours_start TEXT NOT NULL DEFAULT '22:00',
  quiet_hours_end TEXT NOT NULL DEFAULT '08:00',
  max_per_week INTEGER NOT NULL DEFAULT 2,
  cooldown_hours INTEGER NOT NULL DEFAULT 24,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS proactive_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','dismissed','expired')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  delivered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_proactive_events_user ON proactive_events(user_id, status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_proactive_events_dedupe ON proactive_events(user_id, dedupe_key);
CREATE TABLE IF NOT EXISTS analysis_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  run_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT,
  duration_ms INTEGER,
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_analysis_runs_user ON analysis_runs(user_id, started_at);
`;

const PHASE4_1_SCHEMA = `
CREATE TABLE IF NOT EXISTS exercise_question_results (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL DEFAULT '',
  question_id TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  skill TEXT NOT NULL DEFAULT '',
  submitted_answer TEXT NOT NULL DEFAULT '',
  correct INTEGER NOT NULL DEFAULT 0,
  difficulty TEXT NOT NULL DEFAULT '',
  evaluation_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exercise_results_user ON exercise_question_results(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_exercise_results_skill ON exercise_question_results(user_id, skill, topic);
CREATE INDEX IF NOT EXISTS idx_exercise_results_question ON exercise_question_results(user_id, exercise_id, question_id);
`;

function migrate() {
  db.exec(SCHEMA);
  try { db.exec(PHASE4_SCHEMA); } catch (e) { console.error('[migrate phase4]', e.message); }
  try { db.exec(PHASE4_1_SCHEMA); } catch (e) { console.error('[migrate phase4.1]', e.message); }
  // Additive column migrations for databases created before Phase 4.1.
  try {
    const cols = db.prepare('PRAGMA table_info(notification_preferences)').all().map((c) => c.name);
    if (!cols.includes('timezone')) db.exec("ALTER TABLE notification_preferences ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC'");
  } catch (e) { console.error('[migrate phase4.1 tz]', e.message); }
  try {
    const cols = db.prepare('PRAGMA table_info(proactive_events)').all().map((c) => c.name);
    if (!cols.includes('delivery_attempts')) db.exec('ALTER TABLE proactive_events ADD COLUMN delivery_attempts INTEGER NOT NULL DEFAULT 0');
    if (!cols.includes('last_attempt_at')) db.exec('ALTER TABLE proactive_events ADD COLUMN last_attempt_at TEXT');
    if (!cols.includes('last_error')) db.exec('ALTER TABLE proactive_events ADD COLUMN last_error TEXT NOT NULL DEFAULT \'\'');
    if (!cols.includes('next_retry_at')) db.exec('ALTER TABLE proactive_events ADD COLUMN next_retry_at TEXT');
  } catch (e) { console.error('[migrate phase4.1 retry]', e.message); }
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version) VALUES (1)').run();
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version) VALUES (2)').run();
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version) VALUES (3)').run();
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version) VALUES (4)').run();
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version) VALUES (5)').run();
  /* Additive migration for older databases: add the input-token budget and
     move the old 512-token output default to the new 2000-token setting. */
  try {
    const cols = db.prepare('PRAGMA table_info(ai_settings)').all().map((c) => c.name);
    if (!cols.includes('input_tokens')) {
      db.exec('ALTER TABLE ai_settings ADD COLUMN input_tokens INTEGER NOT NULL DEFAULT 4000');
    }
    db.prepare('UPDATE ai_settings SET max_tokens = 2000 WHERE max_tokens = 512').run();
  } catch (e) {
    console.error('[migrate]', e.message);
  }
  try {
    const cols = db.prepare('PRAGMA table_info(announcements)').all().map((c) => c.name);
    if (!cols.includes('link')) {
      db.exec('ALTER TABLE announcements ADD COLUMN link TEXT');
    }
  } catch (e) {
    console.error('[migrate]', e.message);
  }
  seed();
  startRetention();
}

/* Retention: auth_attempts older than 30 days and audit_logs older than
   AUDIT_RETENTION_DAYS (default 365) are deleted in small batches so a
   cleanup never holds the single writer long. Runs once at startup and
   then daily. Set AUDIT_RETENTION_DAYS=0 to keep audit logs forever. */
function cleanupBatch(table, days, batch) {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  const info = db.prepare(`DELETE FROM ${table} WHERE rowid IN
    (SELECT rowid FROM ${table} WHERE created_at < ? LIMIT ?)`).run(cutoff, batch);
  return info.changes;
}
function runRetention() {
  try {
    let n = cleanupBatch('auth_attempts', 30, 1000);
    while (n === 1000) n = cleanupBatch('auth_attempts', 30, 1000);
    const days = Number(process.env.AUDIT_RETENTION_DAYS || 365);
    if (days > 0) {
      n = cleanupBatch('audit_logs', days, 1000);
      while (n === 1000) n = cleanupBatch('audit_logs', days, 1000);
    }
  } catch (e) {
    console.error('[retention]', e.message);
  }
}
let retentionTimer = null;
function startRetention() {
  runRetention();
  if (retentionTimer) return;
  retentionTimer = setInterval(runRetention, 24 * 60 * 60 * 1000);
  if (retentionTimer.unref) retentionTimer.unref();
}

function seed() {
  db.prepare('INSERT OR IGNORE INTO ai_settings(id) VALUES (1)').run();
  if (!db.prepare("SELECT value FROM settings WHERE key='active_config_version'").get()) {
    db.prepare(`INSERT INTO config_versions(id, version, document, status, published_at)
      VALUES (?, 1, ?, 'published', ?)`).run('cfg-1', JSON.stringify(DEFAULT_CONFIG), auth.iso());
    db.prepare("INSERT INTO settings(key, value) VALUES ('active_config_version','1')").run();
  }
  const flag = db.prepare(`INSERT OR IGNORE INTO feature_flags
    (key, description, enabled, platforms, audiences, subscription_required)
    VALUES (?,?,?,?,?,?)`);
  for (const [key, description, enabled, platforms, audiences, paid] of DEFAULT_FLAGS) {
    flag.run(key, description, enabled, platforms, audiences, paid);
  }
  const user = config.DEFAULT_USER;
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(user.id)) {
    db.prepare(`INSERT INTO users(id, username, email, name, age, audience, status,
      email_verified, password_hash) VALUES (?,?,?,?,?,?, 'active', 1, ?)`).run(
      user.id, user.username, user.email, user.name, user.age, 'adult',
      auth.hashPassword(user.password));
  }
  db.prepare(`INSERT OR IGNORE INTO subscriptions(user_id, plan, status) VALUES (?,?,'active')`)
    .run(user.id, user.plan);
  const admin = config.DEFAULT_ADMIN;
  if (!db.prepare('SELECT id FROM admins WHERE id = ?').get(admin.id)) {
    db.prepare(`INSERT INTO admins(id, email, name, password_hash, role)
      VALUES (?,?,?,?,?)`).run(admin.id, admin.email, admin.name,
      auth.hashPassword(admin.password), admin.role);
  }
}

function audit(actorId, actorEmail, action, target = '', meta = {}, ip = '') {
  const info = db.prepare(`INSERT INTO audit_logs(actor_id, actor_email, action, target, meta, ip)
    VALUES (?,?,?,?,?,?)`).run(actorId || null, actorEmail || null, action,
    String(target || '').slice(0, 200), JSON.stringify(meta || {}).slice(0, 4000),
    String(ip || '').slice(0, 64));
  webhooks.publishAudit({
    action, actorId, actorEmail, target, meta, createdAt: auth.iso(),
  });
  return info;
}

function activeConfig() {
  const row = db.prepare('SELECT * FROM config_versions WHERE version = ?')
    .get(Number(db.prepare("SELECT value FROM settings WHERE key='active_config_version'").get().value));
  return { version: row.version, document: JSON.parse(row.document) };
}

function setting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  db.prepare(`INSERT INTO settings(key, value, updated_at) VALUES (?,?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`)
    .run(key, String(value), auth.iso());
}

migrate();

module.exports = { db, migrate, audit, activeConfig, setting, setSetting, DEFAULT_CONFIG };
