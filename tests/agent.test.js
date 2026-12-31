'use strict';

/* Phase 3 Agent tests. Uses a temporary SQLite database and a local
   OpenAI-compatible mock server to exercise the existing gateway chain
   (IranRouter URL is primary, ArvanCloud URL is secondary) without real keys. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-agent-test-'));
process.env.FLUENTIFY_DB = path.join(tmpDir, 'test.db');
process.env.RAG_ENABLED = '0';
process.env.RAG_AUTO_INGEST = '0';
process.env.AGENT_ENABLED = '1';
process.env.AGENT_MAX_TOOL_ROUNDS = '4';
process.env.AGENT_CONFIRM_TTL_MS = '60000';
delete process.env.AI_BASE_URL;

const express = require('express');
const cookieParser = require('cookie-parser');
const { db } = require('../server/db');
const auth = require('../server/auth');
const ai = require('../server/ai');
const chatQuota = require('../server/chat-quota');
const agent = require('../server/agent');
const content = require('../server/content');
const api = require('../server/api');

const { registry, executor, capabilities, confirm } = agent;

let mockServer = null;
let mockPort = 0;
let appServer = null;
let appPort = 0;
const mock = { primary: null, secondary: null, log: [] };

function completion(message, finish) {
  return {
    id: 'chatcmpl-mock',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: 'mock-model',
    choices: [{ index: 0, message: Object.assign({ role: 'assistant', content: null }, message), finish_reason: finish || 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}
function contentReply(text) {
  return { status: 200, body: completion({ content: text }, 'stop') };
}
function toolCallsReply(calls) {
  return {
    status: 200,
    body: completion({
      content: null,
      tool_calls: calls.map((c, i) => ({
        id: c.id || ('call_' + (i + 1)), type: 'function',
        function: { name: c.name, arguments: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments || {}) },
      })),
    }, 'tool_calls'),
  };
}
function errorReply(status) {
  return { status: status || 503, body: { error: { message: 'mock provider unavailable', type: 'server_error' } } };
}
function defaultHandler() { return contentReply('Mock answer.'); }

function resetMock() {
  mock.primary = null;
  mock.secondary = null;
  mock.log = [];
}

function lastUserMessage(messages) {
  for (let i = (messages || []).length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') return String(messages[i].content || '');
  }
  return '';
}
function toolMessages(messages) {
  return (messages || []).filter((m) => m.role === 'tool');
}

before(async () => {
  mockServer = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch (e) { body = {}; }
      const provider = /arvancloud/i.test(req.url || '') ? 'secondary' : 'primary';
      mock.log.push({ provider, path: req.url, body });
      const fn = (provider === 'secondary' ? mock.secondary : mock.primary) || defaultHandler;
      let out;
      try { out = fn(body, provider); } catch (e) { out = errorReply(500); }
      const status = out && out.status ? out.status : 200;
      const payload = out && out.body ? out.body : (out || {});
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    });
  });
  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  mockPort = mockServer.address().port;
  process.env.AI_BASE_URL = `http://127.0.0.1:${mockPort}/iranrouter/v1`;
  process.env.AI_MODEL = 'test-primary-model';
  process.env.AI_API_KEY = 'test-primary-key';
  process.env.AI_TIMEOUT_MS = '4000';
  process.env.ARVAN_AI_ENDPOINT = `http://127.0.0.1:${mockPort}/arvancloud/v1`;
  process.env.ARVAN_AI_MODEL = 'test-secondary-model';
  process.env.ARVAN_AI_API_KEY = 'test-secondary-key';

  seedFixtures();

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api/v1', api.router);
  app.use((req, res, next) => content.handle(req, res, next));
  appServer = http.createServer(app);
  await new Promise((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  appPort = appServer.address().port;
});

after(async () => {
  if (appServer) await new Promise((resolve) => appServer.close(resolve));
  if (mockServer) await new Promise((resolve) => mockServer.close(resolve));
  try { db.close(); } catch (e) { /* already closed */ }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { /* best effort */ }
});

const fixtures = {};

function createTestUser(id, name, audience, plan, age) {
  db.prepare(`INSERT OR REPLACE INTO users(id, username, email, name, age, audience, status, email_verified, password_hash)
    VALUES (?,?,?,?,?,?, 'active', 1, ?)`)
    .run(id, id, id + '@test.local', name, age, audience, 'not-a-real-password-hash');
  db.prepare(`INSERT INTO subscriptions(user_id, plan, status, updated_at)
    VALUES (?,?, 'active', ?)
    ON CONFLICT(user_id) DO UPDATE SET plan = excluded.plan, status = 'active', updated_at = excluded.updated_at`)
    .run(id, plan, new Date().toISOString());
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

function seedFixtures() {
  fixtures.userA = createTestUser('u_agent_a', 'Alice Agent', 'adult', 'premium', 25);
  fixtures.userB = createTestUser('u_agent_b', 'Bob Other', 'adult', 'free', 31);
  fixtures.userKid = createTestUser('u_agent_kid', 'Kid Learner', 'kids', 'free', 9);
  fixtures.tokenA = auth.issue(db, { userId: fixtures.userA.id, device: { id: 'dev-a' }, ip: '127.0.0.1' }).access;
  fixtures.tokenB = auth.issue(db, { userId: fixtures.userB.id, device: { id: 'dev-b' }, ip: '127.0.0.1' }).access;
  fixtures.tokenKid = auth.issue(db, { userId: fixtures.userKid.id, device: { id: 'dev-k' }, ip: '127.0.0.1' }).access;
  fixtures.today = chatQuota.dayKey();
  fixtures.yesterday = chatQuota.dayKey(new Date(Date.now() - 86400000));

  const plan = { v: 2, title: 'Personalized Study Plan', level: 'B1', source: 'ai',
    sections: [{ id: 'gpanel', title: 'گرامر' }, { id: 'vpanel', title: 'واژگان' }, { id: 'pathpanel', title: 'مسیر یادگیری' }] };
  db.prepare(`INSERT OR REPLACE INTO assessment_sittings
    (id, user_id, result_at, overall, status, result_json, study_plan_json, completed_at)
    VALUES ('as_agent_a', ?, ?, 'B1', 'done', ?, ?, ?)`)
    .run(fixtures.userA.id, '2026-01-02T10:00:00.000Z',
      JSON.stringify({ overall: 'B1', skills: { grammar: { band: 'B1' } } }),
      JSON.stringify(plan), '2026-01-02T10:05:00.000Z');

  putSync(fixtures.userA.id, 'settings', 'fluentify.home.goal.v1', { minutes: 10 });
  putSync(fixtures.userA.id, 'progress', 'fluentify.path.v1', { levels: { A1: { passed: true, lessons: { l1: { done: true }, l2: { done: true }, l3: { done: false } } } } });
  putSync(fixtures.userA.id, 'progress', 'fluentify.time.v1', { total: 3600, days: { [fixtures.today]: 600, [fixtures.yesterday]: 1200 } });
  putSync(fixtures.userA.id, 'progress', 'fluentify.review', [{ word: 'apple' }, { word: 'book' }]);
  putSync(fixtures.userA.id, 'progress', 'fluentify.studyplan.v1', plan);
  putSync(fixtures.userA.id, 'assessment', 'fluentify.level.v2.result', { overall: 'B1', at: '2026-01-02T10:00:00.000Z' });

  putSync(fixtures.userB.id, 'settings', 'fluentify.home.goal.v1', { minutes: 60 });
  putSync(fixtures.userB.id, 'progress', 'fluentify.time.v1', { total: 120, days: { [fixtures.today]: 60 } });
  putSync(fixtures.userB.id, 'progress', 'fluentify.review', [{ word: 'secretword' }]);
}

function ctxFor(user, requestId) {
  return { user, requestId: requestId || 'test-request', deviceId: 'test-device' };
}

async function execTool(name, args, user, requestId) {
  return executor.executeTool(name, args, ctxFor(user || null, requestId || 'test-tool'));
}

async function getChat(message, token) {
  const headers = { 'X-Fluentify-Device': 'dev-a' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(`http://127.0.0.1:${appPort}/api/chat?message=` + encodeURIComponent(message), { headers });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  return { res, data };
}

async function postConfirm(id, decision, token) {
  const res = await fetch(`http://127.0.0.1:${appPort}/api/v1/agent/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'X-Fluentify-Device': 'dev-a' },
    body: JSON.stringify({ id, decision }),
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  return { res, data };
}

function goalRow(userId) {
  const row = db.prepare(`SELECT data, revision FROM sync_records WHERE user_id = ? AND collection = 'settings' AND record_id = 'fluentify.home.goal.v1'`).get(userId);
  if (!row) return null;
  const decoded = JSON.parse(row.data);
  const inner = JSON.parse(decoded.value);
  return { minutes: inner.minutes, revision: row.revision };
}

function resetGoalA(minutes = 10) {
  putSync(fixtures.userA.id, 'settings', 'fluentify.home.goal.v1', { minutes });
}

/* ------------------------------------------------------------ A. Router */

test('A1: primary stays IranRouter and secondary is not called when primary answers', async () => {
  resetMock();
  const out = await ai.complete([{ role: 'user', content: 'hello' }]);
  assert.equal(out.reply, 'Mock answer.');
  assert.equal(out.provider, 'iranrouter');
  assert.equal(out.fallback_used, false);
  assert.equal(mock.log.length, 1);
  assert.equal(mock.log[0].provider, 'primary');
  assert.equal(out.attempts.length, 1);
  assert.equal(out.attempts[0].ok, true);
});

test('A2: IranRouter failure falls back to ArvanCloud and reports the fallback', async () => {
  resetMock();
  mock.primary = () => errorReply(503);
  mock.secondary = () => contentReply('Fallback answer.');
  const out = await ai.complete([
    { role: 'system', content: 'system' },
    { role: 'user', content: 'hello' },
  ]);
  assert.equal(out.reply, 'Fallback answer.');
  assert.equal(out.provider, 'arvancloud');
  assert.equal(out.fallback_used, true);
  assert.deepEqual(mock.log.map((r) => r.provider), ['primary', 'secondary']);
  assert.ok(out.attempts.some((a) => a.provider === 'iranrouter' && a.ok === false));
  assert.ok(out.attempts.some((a) => a.provider === 'arvancloud' && a.ok === true));
});

test('A3: provider capability registry matches the verified live probes and preserves tool fields', async () => {
  const ir = capabilities.forConfig({ base_url: 'https://iranrouter.com/v1', model: 'm1' });
  const ar = capabilities.forConfig({ base_url: 'https://api.arvancloudai.ir/v1', model: 'm2' });
  assert.equal(ir.id, 'iranrouter');
  assert.equal(ir.supports_tools, true);
  assert.equal(ar.id, 'arvancloud');
  assert.equal(ar.supports_tools, true);
  assert.equal(ar.supports_tool_results, true);

  const normalized = ai.normalizeToolCalls([
    { id: 'call_x', type: 'function', function: { name: 'get_user_level', arguments: { a: 1 } } },
    { id: 'bad', function: { name: '' } },
  ]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].function.arguments, '{"a":1}');

  const fitted = ai.fitMessages([
    { role: 'system', content: 'S' },
    { role: 'user', content: 'earlier' },
    { role: 'assistant', content: '', tool_calls: normalized },
    { role: 'tool', tool_call_id: 'call_x', name: 'get_user_level', content: '{"level":"B1"}' },
    { role: 'user', content: 'newest' },
  ], 4000);
  const toolRow = fitted.find((m) => m.role === 'tool');
  const assistantRow = fitted.find((m) => m.role === 'assistant' && m.tool_calls);
  assert.ok(toolRow && toolRow.tool_call_id === 'call_x');
  assert.ok(assistantRow && assistantRow.tool_calls[0].function.name === 'get_user_level');
  assert.equal(fitted[fitted.length - 1].content, 'newest');
});

test('A4: unsupported tool capability skips that provider and returns a controlled error', async () => {
  resetMock();
  capabilities.setCapability('arvancloud', { supports_tools: false });
  try {
    mock.primary = () => errorReply(503);
    let error = null;
    try {
      await ai.complete([{ role: 'user', content: 'test' }], {
        tools: [{ type: 'function', function: { name: 'get_user_level', description: 'd', parameters: { type: 'object', properties: {} } } }],
        tool_choice: 'auto',
      });
    } catch (e) { error = e; }
    assert.ok(error, 'expected an error');
    assert.equal(error.code, 'provider_tools_unsupported');
    assert.equal(mock.log.filter((r) => r.provider === 'secondary').length, 0);
  } finally {
    capabilities.setCapability('arvancloud', { supports_tools: true });
  }
});

/* ------------------------------------------------- B. Selection / tools */

test('B1: intent detection routes user data to tools and keeps general/app questions on RAG/chat', () => {
  const progress = agent.detectIntent('How many lessons have I completed?');
  assert.equal(progress.useAgent, true);
  assert.ok(progress.kinds.includes('progress'));
  const where = agent.detectIntent('Where is Vocabulary?');
  assert.equal(where.useAgent, false);
  assert.equal(where.needsRag, true);
  const meaning = agent.detectIntent('What does Vocabulary mean?');
  assert.equal(meaning.useAgent, false);
  const sub = agent.detectIntent('What is my subscription status?');
  assert.ok(sub.kinds.includes('subscription'));
  const plan = agent.detectIntent('Show my study plan.');
  assert.ok(plan.kinds.includes('plan'));
  const write = agent.detectIntent('Change my daily learning goal to 30 minutes.');
  assert.ok(write.kinds.includes('write'));
  const nav = agent.detectIntent('Open the vocabulary section');
  assert.ok(nav.kinds.includes('navigation'));
  const search = agent.detectIntent('Find a story about travel');
  assert.ok(search.kinds.includes('search'));
  const fa = agent.detectIntent('پیشرفت من چطوره؟ چند درس خوندم؟');
  assert.equal(fa.useAgent, true);
});

test('B2: tool schemas enforce validation, authorization, and write classification', async () => {
  assert.equal(registry.TOOLS.length, 24);
  const writeTool = registry.getTool('update_study_goal');
  assert.equal(writeTool.access, 'write');
  assert.equal(writeTool.requiresConfirmation, true);
  assert.equal(writeTool.requiresAuth, true);
  assert.equal(registry.getTool('get_user_profile').access, 'read');
  assert.equal(registry.getTool('navigate_to_page').access, 'read');

  const guest = await execTool('get_user_profile', {}, null);
  assert.equal(guest.ok, false);
  assert.equal(guest.result.error.code, 'auth_required');

  const unknown = await execTool('run_sql', { sql: 'SELECT * FROM users' }, fixtures.userA);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.result.error.code, 'unknown_tool');

  const invalid = await execTool('update_study_goal', { minutes: 7 }, fixtures.userA);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.result.error.code, 'invalid_arguments');

  const injectionArg = await execTool('get_user_profile', { user_id: fixtures.userB.id }, fixtures.userA);
  assert.equal(injectionArg.ok, false);
  assert.equal(injectionArg.result.error.code, 'invalid_arguments');

  const extra = await execTool('get_learning_progress', { user_id: fixtures.userB.id }, fixtures.userA);
  assert.equal(extra.ok, false);
  assert.equal(extra.result.error.code, 'invalid_arguments');

  const kidWrite = await execTool('update_study_goal', { minutes: 15 }, fixtures.userKid);
  assert.equal(kidWrite.ok, false);
  assert.equal(kidWrite.result.error.code, 'unsupported_for_audience');
});

test('B3: read tools return actual scoped data and reject user isolation leaks', async () => {
  const profileA = await execTool('get_user_profile', {}, fixtures.userA);
  const profileB = await execTool('get_user_profile', {}, fixtures.userB);
  assert.equal(profileA.ok, true);
  assert.equal(profileA.result.display_name, 'Alice Agent');
  assert.equal(profileB.result.display_name, 'Bob Other');
  assert.equal(profileA.result.user_id, fixtures.userA.id);
  assert.equal(profileA.result.preferences.daily_goal_minutes, 10);
  assert.equal(profileB.result.preferences.daily_goal_minutes, 60);
  assert.equal(JSON.stringify(profileA.result).includes('Bob Other'), false);
  assert.equal(JSON.stringify(profileB.result).includes('Alice Agent'), false);

  const levelA = await execTool('get_user_level', {}, fixtures.userA);
  const levelB = await execTool('get_user_level', {}, fixtures.userB);
  assert.equal(levelA.result.recorded, true);
  assert.equal(levelA.result.level, 'B1');
  assert.equal(levelA.result.assessment_id, 'as_agent_a');
  assert.equal(levelB.result.recorded, false);
  assert.equal(levelB.result.level, null);

  const progressA = await execTool('get_learning_progress', {}, fixtures.userA);
  const progressB = await execTool('get_learning_progress', {}, fixtures.userB);
  assert.equal(progressA.ok, true);
  assert.equal(progressA.result.completed_lessons, 2);
  assert.equal(progressA.result.completed_levels, 1);
  assert.equal(progressA.result.review.saved_items, 2);
  assert.equal(progressA.result.level.level, 'B1');
  assert.equal(progressB.result.completed_lessons, null);
  assert.equal(progressB.result.level, null);
  assert.equal(JSON.stringify(progressA.result).includes('secretword'), false);
  assert.equal(JSON.stringify(progressB.result).includes('apple'), false);

  const subA = await execTool('get_subscription_status', {}, fixtures.userA);
  const subB = await execTool('get_subscription_status', {}, fixtures.userB);
  assert.equal(subA.result.plan, 'premium');
  assert.equal(subA.result.active, true);
  assert.equal(subB.result.plan, 'free');
  assert.equal(subB.result.active, false);
  assert.equal(subA.result.billing_details_stored, false);

  const planA = await execTool('get_study_plan', {}, fixtures.userA);
  assert.equal(planA.result.available, true);
  assert.equal(planA.result.plan.title, 'Personalized Study Plan');
  assert.equal(planA.result.plan.sections.length, 3);
  assert.equal(planA.result.daily_goal_minutes, 10);

  const today = await execTool('get_today_tasks', {}, fixtures.userA);
  assert.equal(today.result.available, true);
  assert.equal(today.result.tasks.length, 3);
  assert.equal(today.result.tasks[0].activity_name, 'گرامر');
  assert.equal(today.result.tasks[0].completion_status, 'not_tracked_per_task');
  assert.equal(today.result.tasks[0].planned_duration_minutes, null);

  const weekly = await execTool('get_weekly_progress', {}, fixtures.userA);
  assert.equal(weekly.result.available, true);
  assert.equal(weekly.result.weekly_seconds, 1800);
  assert.equal(weekly.result.active_days_this_week, 2);
  const noTasksB = await execTool('get_today_tasks', {}, fixtures.userB);
  assert.equal(noTasksB.result.available, false);
});

test('B4: content tools reuse existing gated content, support search/get, and reject unsupported or injected requests', async () => {
  const premiumSearch = await execTool('search_learning_content', { query: 'travel', category: 'vocabulary' }, fixtures.userA);
  const freeSearch = await execTool('search_learning_content', { query: 'travel', category: 'vocabulary' }, fixtures.userB);
  assert.equal(premiumSearch.ok, true);
  assert.equal(freeSearch.ok, true);
  assert.ok(premiumSearch.result.results.length >= 1);
  const premiumHit = premiumSearch.result.results[0];
  assert.equal(premiumHit.locked, false);
  const freeHit = freeSearch.result.results[0];
  assert.equal(freeHit.locked, true);

  const premiumGet = await execTool('get_learning_content', { category: 'vocabulary', id: premiumHit.id }, fixtures.userA);
  const freeGet = await execTool('get_learning_content', { category: 'vocabulary', id: freeHit.id }, fixtures.userB);
  assert.equal(premiumGet.ok, true);
  assert.equal(premiumGet.result.locked, false);
  assert.ok(premiumGet.result.words.length > 0);
  assert.equal(freeGet.ok, true);
  assert.equal(freeGet.result.locked, true);
  assert.equal(freeGet.result.words.length, 0);

  const grammar = await execTool('search_learning_content', { query: 'past', category: 'grammar' }, fixtures.userA);
  assert.equal(grammar.ok, true);
  assert.ok(grammar.result.results.length > 0);
  const grammarGet = await execTool('get_learning_content', { category: 'grammar', id: grammar.result.results[0].id }, fixtures.userA);
  assert.equal(grammarGet.ok, true);
  assert.equal(grammarGet.result.locked, false);

  const writing = await execTool('search_learning_content', { query: 'essay', category: 'writing' }, fixtures.userA);
  assert.equal(writing.ok, true);
  assert.equal(writing.result.supported, false);
  assert.deepEqual(writing.result.results, []);

  const badCat = await execTool('search_learning_content', { query: 'x', category: 'madeup' }, fixtures.userA);
  assert.equal(badCat.ok, false);
  assert.equal(badCat.result.error.code, 'unsupported_category');

  const notFound = await execTool('get_learning_content', { category: 'vocabulary', id: "nope'; DROP TABLE users;--" }, fixtures.userA);
  assert.equal(notFound.ok, false);
  assert.equal(notFound.result.error.code, 'not_found');
  const stillThere = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  assert.ok(stillThere.n >= 3);
});

test('B5: navigation uses only approved panels, respects Kids mode, and never opens arbitrary URLs', async () => {
  const adult = await execTool('navigate_to_page', { destination: 'vpanel' }, fixtures.userA);
  assert.equal(adult.ok, true);
  assert.equal(adult.result.panel, 'vpanel');
  assert.equal(adult.result.navigation_performed, false);
  assert.equal(adult.action.type, 'navigate');
  assert.equal(adult.action.panel, 'vpanel');

  const byName = await execTool('navigate_to_page', { destination: 'grammar' }, fixtures.userA);
  assert.equal(byName.ok, true);
  assert.equal(byName.result.panel, 'gpanel');

  const kidBlocked = await execTool('navigate_to_page', { destination: 'gpanel' }, fixtures.userKid);
  assert.equal(kidBlocked.ok, false);
  assert.equal(kidBlocked.result.error.code, 'route_not_allowed_for_audience');

  const kidOk = await execTool('navigate_to_page', { destination: 'kpanel' }, fixtures.userKid);
  assert.equal(kidOk.ok, true);
  assert.equal(kidOk.result.panel, 'kpanel');

  for (const bad of ['https://evil.example/login', 'javascript:alert(1)', '../admin', 'unknownpanel']) {
    const r = await execTool('navigate_to_page', { destination: bad }, fixtures.userA);
    assert.equal(r.ok, false, 'rejected ' + bad);
    assert.equal(r.result.error.code, 'unknown_destination');
  }
});

test('B6: available features apply audience, subscription, and implementation status', async () => {
  const premium = await execTool('get_available_features', {}, fixtures.userA);
  const free = await execTool('get_available_features', {}, fixtures.userB);
  const kid = await execTool('get_available_features', {}, fixtures.userKid);
  assert.equal(premium.ok, true);
  assert.equal(premium.result.audience, 'adult');
  assert.equal(premium.result.premium, true);
  assert.equal(free.result.premium, false);
  assert.equal(kid.result.audience, 'kids');
  const premiumFeature = premium.result.features.find((f) => f.key === 'chatbot');
  assert.ok(premiumFeature);
  assert.equal(premiumFeature.implementation_status, 'IMPLEMENTED');
  const subscriptions = premium.result.features.find((f) => f.key === 'subscriptions');
  assert.equal(subscriptions.implementation_status, 'PARTIALLY_IMPLEMENTED');
});

/* ------------------------------------------------------ C. Confirmations */

test('C1: update goal creates a pending confirmation and does not change data', async () => {
  resetGoalA(10);
  const out = await execTool('update_study_goal', { minutes: 30 }, fixtures.userA, 'req-c1');
  assert.equal(out.ok, true);
  assert.equal(out.status, 'confirmation_required');
  assert.equal(out.result.confirmation_required, true);
  assert.equal(out.action.type, 'confirm');
  assert.ok(out.action.id);
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
  const reuse = await execTool('update_study_goal', { minutes: 30 }, fixtures.userA, 'req-c1b');
  assert.equal(reuse.action.id, out.action.id);
  const count = db.prepare(`SELECT COUNT(*) AS n FROM agent_confirmations WHERE user_id = ? AND status = 'pending'`).get(fixtures.userA.id).n;
  assert.equal(count, 1);
});

test('C2: approval writes, verifies, returns apply_goal, and cannot execute twice', async () => {
  resetGoalA(10);
  const pending = await execTool('update_study_goal', { minutes: 30 }, fixtures.userA, 'req-c2');
  const id = pending.action.id;
  const approved = confirm.resolveConfirmation(fixtures.userA, id, 'approve', { requestId: 'req-c2', deviceId: 'dev-a' });
  assert.equal(approved.status, 'executed');
  assert.equal(approved.result.updated, true);
  assert.equal(approved.result.verified, true);
  assert.equal(approved.result.minutes, 30);
  assert.equal(goalRow(fixtures.userA.id).minutes, 30);
  assert.deepEqual(approved.actions, [{ type: 'apply_goal', key: 'fluentify.home.goal.v1', minutes: 30 }]);
  const revisionAfter = goalRow(fixtures.userA.id).revision;
  let second = null;
  try { confirm.resolveConfirmation(fixtures.userA, id, 'approve', { requestId: 'req-c2' }); } catch (e) { second = e; }
  assert.ok(second);
  assert.equal(second.code, 'confirmation_already_resolved');
  assert.equal(goalRow(fixtures.userA.id).minutes, 30);
  assert.equal(goalRow(fixtures.userA.id).revision, revisionAfter);
  const row = db.prepare('SELECT status, result_json FROM agent_confirmations WHERE id = ?').get(id);
  assert.equal(row.status, 'executed');
  assert.ok(row.result_json.includes('"verified":true'));
});

test('C3: cancel leaves the goal unchanged', async () => {
  resetGoalA(10);
  const pending = await execTool('update_study_goal', { minutes: 60 }, fixtures.userA, 'req-c3');
  const canceled = confirm.resolveConfirmation(fixtures.userA, pending.action.id, 'cancel', { requestId: 'req-c3' });
  assert.equal(canceled.status, 'canceled');
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
  assert.equal(db.prepare('SELECT status FROM agent_confirmations WHERE id = ?').get(pending.action.id).status, 'canceled');
});

test('C4: confirmations are bound to the authenticated user, exact arguments, and expiry', async () => {
  resetGoalA(10);
  const pending = await execTool('update_study_goal', { minutes: 15 }, fixtures.userA, 'req-c4');
  const id = pending.action.id;
  let cross = null;
  try { confirm.resolveConfirmation(fixtures.userB, id, 'approve', { requestId: 'req-c4' }); } catch (e) { cross = e; }
  assert.ok(cross);
  assert.equal(cross.code, 'confirmation_not_found');
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
  assert.equal(db.prepare('SELECT status FROM agent_confirmations WHERE id = ?').get(id).status, 'pending');

  db.prepare('UPDATE agent_confirmations SET args_json = ? WHERE id = ?').run(JSON.stringify({ minutes: 60 }), id);
  let tampered = null;
  try { confirm.resolveConfirmation(fixtures.userA, id, 'approve', { requestId: 'req-c4' }); } catch (e) { tampered = e; }
  assert.ok(tampered);
  assert.equal(tampered.code, 'confirmation_invalid');
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
  db.prepare(`UPDATE agent_confirmations SET status = 'canceled' WHERE id = ?`).run(id);

  const expiring = await execTool('update_study_goal', { minutes: 30 }, fixtures.userA, 'req-c4b');
  db.prepare('UPDATE agent_confirmations SET expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', expiring.action.id);
  const typed = agent.handleConfirmationMessage({ message: 'yes', user: fixtures.userA, requestId: 'req-c4b' });
  assert.ok(typed);
  assert.equal(typed.meta.confirmation, 'expired');
  let expired = null;
  try { confirm.resolveConfirmation(fixtures.userA, expiring.action.id, 'approve', { requestId: 'req-c4b' }); } catch (e) { expired = e; }
  assert.ok(expired);
  assert.equal(expired.code, 'confirmation_expired');
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
});

test('C5: typed yes/no messages resolve the pending confirmation through chat', async () => {
  resetGoalA(10);
  const pending = await execTool('update_study_goal', { minutes: 5 }, fixtures.userA, 'req-c5');
  assert.equal(confirm.parseYesNo('بله'), 'approve');
  assert.equal(confirm.parseYesNo('No.'), 'cancel');
  assert.equal(confirm.parseYesNo('maybe later'), null);
  const handled = agent.handleConfirmationMessage({ message: 'yes', user: fixtures.userA, requestId: 'req-c5' });
  assert.equal(handled.meta.confirmation, 'executed');
  assert.equal(goalRow(fixtures.userA.id).minutes, 5);
  assert.equal(handled.actions[0].type, 'apply_goal');
  const canceled = agent.handleConfirmationMessage({ message: 'no', user: fixtures.userA, requestId: 'req-c5' });
  assert.equal(canceled, null);
});

/* ------------------------------------------------------- D. Orchestrator */

test('D1: orchestrator calls progress tool, keeps tool message format, and returns real data', async () => {
  resetMock();
  let sawSecondRequest = false;
  mock.primary = (body) => {
    const tools = toolMessages(body.messages);
    if (!tools.length) {
      assert.equal(lastUserMessage(body.messages), 'How many lessons have I completed?');
      assert.ok(Array.isArray(body.tools) && body.tools.length === 24);
      return toolCallsReply([{ id: 'call_prog_1', name: 'get_learning_progress', arguments: {} }]);
    }
    sawSecondRequest = true;
    assert.equal(tools.length, 1);
    assert.equal(tools[0].tool_call_id, 'call_prog_1');
    assert.ok(String(tools[0].content).includes('"completed_lessons":2'));
    const assistant = body.messages.find((m) => m.role === 'assistant' && m.tool_calls);
    assert.ok(assistant && assistant.tool_calls[0].id === 'call_prog_1');
    return contentReply('You completed 2 lessons in the learning path.');
  };
  const out = await agent.run({
    message: 'How many lessons have I completed?', learner: { history: [] },
    user: fixtures.userA, requestId: 'req-d1', deviceId: 'dev-a',
  });
  assert.ok(out);
  assert.equal(sawSecondRequest, true);
  assert.equal(out.reply, 'You completed 2 lessons in the learning path.');
  assert.equal(out.meta.rounds, 2);
  assert.equal(out.meta.provider, 'iranrouter');
  assert.equal(out.meta.tool_calls, 1);
  assert.deepEqual(out.actions, []);
  assert.equal(mock.log.length, 2);
  assert.equal(mock.log[0].provider, 'primary');
});

test('D2: orchestrator supports multiple tool calls in one round with correct ids', async () => {
  resetMock();
  mock.primary = (body) => {
    const tools = toolMessages(body.messages);
    if (!tools.length) {
      return toolCallsReply([
        { id: 'call_multi_1', name: 'get_user_level', arguments: {} },
        { id: 'call_multi_2', name: 'get_subscription_status', arguments: {} },
      ]);
    }
    assert.equal(tools.length, 2);
    const ids = tools.map((t) => t.tool_call_id).sort();
    assert.deepEqual(ids, ['call_multi_1', 'call_multi_2']);
    assert.ok(tools.some((t) => t.content.includes('"level":"B1"')));
    assert.ok(tools.some((t) => t.content.includes('"plan":"premium"')));
    return contentReply('You are B1 and on Premium.');
  };
  const out = await agent.run({ message: 'Show my level and subscription status', learner: {}, user: fixtures.userA, requestId: 'req-d2' });
  assert.ok(out);
  assert.equal(out.meta.tool_calls, 2);
  assert.equal(out.reply, 'You are B1 and on Premium.');
});

test('D3: provider fallback preserves tool context and does not execute the tool twice', async () => {
  resetMock();
  const requestId = 'req-d3-fallback';
  mock.primary = (body) => {
    const tools = toolMessages(body.messages);
    if (!tools.length) return toolCallsReply([{ id: 'call_fb_1', name: 'get_learning_progress', arguments: {} }]);
    return errorReply(503);
  };
  mock.secondary = (body) => {
    const tools = toolMessages(body.messages);
    assert.equal(tools.length, 1);
    assert.equal(tools[0].tool_call_id, 'call_fb_1');
    assert.ok(String(tools[0].content).includes('"completed_lessons":2'));
    const assistant = body.messages.find((m) => m.role === 'assistant' && m.tool_calls);
    assert.ok(assistant);
    return contentReply('Fallback answer with your real progress.');
  };
  const out = await agent.run({ message: 'How many lessons have I completed?', learner: {}, user: fixtures.userA, requestId });
  assert.ok(out);
  assert.equal(out.meta.provider, 'arvancloud');
  assert.equal(out.meta.fallback_used, true);
  assert.equal(out.reply, 'Fallback answer with your real progress.');
  assert.deepEqual(mock.log.map((r) => r.provider), ['primary', 'primary', 'secondary']);
  const logs = db.prepare(`SELECT COUNT(*) AS n FROM agent_tool_logs WHERE request_id = ? AND tool_name = 'get_learning_progress' AND status = 'ok'`).get(requestId).n;
  assert.equal(logs, 1);
});

test('D4: write request asks for confirmation and a provider failure cancels the pending operation without writing', async () => {
  resetGoalA(10);
  resetMock();
  mock.primary = (body) => {
    const tools = toolMessages(body.messages);
    if (!tools.length) return toolCallsReply([{ id: 'call_write_1', name: 'update_study_goal', arguments: { minutes: 30 } }]);
    return errorReply(503);
  };
  mock.secondary = () => errorReply(503);
  let error = null;
  try {
    await agent.run({ message: 'Change my daily learning goal to 30 minutes.', learner: {}, user: fixtures.userA, requestId: 'req-d4' });
  } catch (e) { error = e; }
  assert.ok(error);
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
  const pending = db.prepare(`SELECT status FROM agent_confirmations WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`).get(fixtures.userA.id);
  assert.ok(pending);
  assert.equal(pending.status, 'canceled');
});

test('D5: successful tool round limit returns a controlled message', async () => {
  resetMock();
  const oldRounds = process.env.AGENT_MAX_TOOL_ROUNDS;
  process.env.AGENT_MAX_TOOL_ROUNDS = '2';
  let n = 0;
  try {
    mock.primary = () => {
      n += 1;
      return toolCallsReply([{ id: 'call_loop_' + n, name: 'get_user_level', arguments: {} }]);
    };
    const out = await agent.run({ message: 'What is my level?', learner: {}, user: fixtures.userA, requestId: 'req-d5' });
    assert.ok(out);
    assert.equal(out.meta.rounds, 2);
    assert.ok(/allowed steps/.test(out.reply));
    const row = db.prepare(`SELECT status, error_code FROM agent_tool_logs WHERE request_id = 'req-d5' ORDER BY id DESC LIMIT 1`).get();
    assert.ok(row);
  } finally {
    process.env.AGENT_MAX_TOOL_ROUNDS = oldRounds || '4';
  }
});

/* ------------------------------------------------------------- E. HTTP/UI */

test('E1: HTTP chat runs the Agent, returns confirm action, and confirm endpoint executes once', async () => {
  resetGoalA(10);
  resetMock();
  mock.primary = (body) => {
    const tools = toolMessages(body.messages);
    if (!tools.length) {
      assert.equal(lastUserMessage(body.messages), 'Change my daily learning goal to 30 minutes.');
      return toolCallsReply([{ id: 'call_http_1', name: 'update_study_goal', arguments: { minutes: 30 } }]);
    }
    assert.ok(String(tools[0].content).includes('confirmation_required'));
    return contentReply('Would you like me to change your daily learning goal to 30 minutes?');
  };
  const first = await getChat('Change my daily learning goal to 30 minutes.', fixtures.tokenA);
  assert.equal(first.res.status, 200);
  assert.equal(first.data.ai.agent.used, true);
  assert.equal(first.data.actions.length, 1);
  assert.equal(first.data.actions[0].type, 'confirm');
  assert.ok(first.data.actions[0].id);
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
  const confirmId = first.data.actions[0].id;

  const approved = await postConfirm(confirmId, 'approve', fixtures.tokenA);
  assert.equal(approved.res.status, 200);
  assert.equal(approved.data.ok, true);
  assert.equal(approved.data.data.status, 'executed');
  assert.equal(goalRow(fixtures.userA.id).minutes, 30);
  assert.equal(approved.data.data.actions[0].type, 'apply_goal');

  const again = await postConfirm(confirmId, 'approve', fixtures.tokenA);
  assert.equal(again.res.status, 409);
  assert.equal(again.data.ok, false);
  assert.equal(goalRow(fixtures.userA.id).minutes, 30);

  const otherUser = await postConfirm(confirmId, 'approve', fixtures.tokenB);
  assert.equal(otherUser.res.status, 404);
});

test('E2: knowledge questions stay on the existing RAG/chat path without tool calls', async () => {
  resetGoalA(10);
  resetMock();
  const before = mock.log.length;
  const out = await getChat('Where is Vocabulary?', fixtures.tokenA);
  assert.equal(out.res.status, 200);
  assert.equal(typeof out.data.reply, 'string');
  assert.equal(out.data.actions, undefined);
  assert.equal(out.data.ai.agent, undefined);
  assert.equal(mock.log.length, before);
  assert.equal(ragQuestionLooksApp(), true);
});

function ragQuestionLooksApp() {
  return require('../server/rag').looksLikeAppQuestion('Where is Vocabulary?');
}

test('E3: unauthenticated tool write requests cannot execute and agent_tool_logs stores no raw args', async () => {
  resetGoalA(10);
  resetMock();
  const guest = await getChat('Change my daily learning goal to 30 minutes.', null);
  assert.equal(guest.res.status, 200);
  assert.equal(guest.data.actions === undefined || guest.data.actions.length === 0, true);
  assert.equal(goalRow(fixtures.userA.id).minutes, 10);
  const pendingGuest = db.prepare(`SELECT COUNT(*) AS n FROM agent_confirmations WHERE tool_name = 'update_study_goal' AND status = 'pending'`).get().n;
  assert.equal(pendingGuest, 0);
  const logs = db.prepare('SELECT * FROM agent_tool_logs WHERE tool_name = ? ORDER BY id DESC LIMIT 5').all('update_study_goal');
  for (const row of logs) {
    const text = JSON.stringify(row);
    assert.equal(text.includes('test-primary-key'), false);
    assert.equal(text.includes('u_agent_a'), false);
    assert.equal(text.includes('30 minutes'), false);
  }
});

/* ------------------------------------------------------------ F. Database */

test('F1: additive Agent tables exist and foreign keys are enabled', async () => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('agent_confirmations','agent_tool_logs')").all().map((r) => r.name).sort();
  assert.deepEqual(tables, ['agent_confirmations', 'agent_tool_logs']);
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  const version = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v;
  assert.ok(version >= 3);
  db.prepare(`INSERT INTO agent_tool_logs(request_id,user_hash,tool_name,category,status) VALUES ('fk-test','u','get_user_level','profile','ok')`).run();
  const missingUser = db.prepare(`SELECT COUNT(*) AS n FROM agent_confirmations WHERE user_id = 'no_such_user'`).get().n;
  assert.equal(missingUser, 0);
  const bad = db.prepare(`INSERT INTO agent_confirmations(id,user_id,tool_name,args_json,args_hash,summary,expires_at) VALUES ('badfk','no_such_user','update_study_goal','{}','h','s','2030-01-01T00:00:00.000Z')`);
  assert.throws(() => bad.run());
});
