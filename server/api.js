'use strict';

/* The online API: accounts, bootstrap, sync, content manifest and the admin
   panel. Same paths and the same {ok, data} envelope as the Python service, so
   the unchanged web client and admin page work against it. */

const express = require('express');
const crypto = require('crypto');
const { db, audit, activeConfig, setting, setSetting } = require('./db');
const auth = require('./auth');
const config = require('./config');
const ai = require('./ai');
const assessment = require('./assessment');
const fs = require('fs');
const path = require('path');
const content = require('./content');
const lessons = require('./lessons');
const siteData = require('./site-data');
const chatQuota = require('./chat-quota');
const rag = require('./rag');
const agent = require('./agent');
const intelligence = require('./intelligence');

const router = express.Router();
router.use(express.json({ limit: '8mb' }));
/* Every API response is per-user or live control data. No browser or proxy
   should show an old dashboard count after a refresh. */
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ok = (res, data, status = 200) => res.status(status).json({ ok: true, data });
const etagFor = (text) => '"' + crypto.createHash('sha1').update(text).digest('base64url') + '"';
function ifNoneMatch(req, tag) {
  const raw = String(req.headers['if-none-match'] || '');
  return raw.split(',').map((s) => s.trim()).some((t) => t === tag || t === 'W/' + tag);
}
/* Public read-mostly endpoints (bootstrap and content manifest) support a
   cheap 304 answer. The app checks them in the background, so an unchanged
   admin state costs a few hundred bytes instead of the full JSON document. */
function okMaybe304(req, res, data) {
  const text = JSON.stringify({ ok: true, data });
  /* server_time changes on every call; keep it out of the validator so an
     unchanged app state really returns 304. */
  const stable = data && typeof data === 'object' && 'server_time' in data
    ? Object.assign({}, data, { server_time: '' }) : data;
  const tag = etagFor(JSON.stringify({ ok: true, data: stable }));
  res.set('ETag', tag);
  res.set('Cache-Control', 'private, no-cache');
  if (ifNoneMatch(req, tag)) return res.status(304).end();
  res.type('application/json; charset=utf-8');
  return res.send(text);
}
const clientIp = (req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
  .toString().split(',')[0].trim();
const bearer = (req) => {
  const header = String(req.headers.authorization || '');
  return header.startsWith('Bearer ') ? header.slice(7) : '';
};
const cookieOpts = (maxAge) => ({
  httpOnly: true, sameSite: 'lax', path: '/', maxAge: maxAge * 1000,
  secure: process.env.NODE_ENV === 'production',
});

function userFrom(req) {
  return auth.userForAccess(db, bearer(req));
}
/* Async handlers: pass rejections to Express error middleware. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function requireUser(req) {
  const user = userFrom(req);
  if (!user) throw new ApiError(401, 'unauthorized', 'Sign in again.');
  return user;
}

/* ---------------------------------------------------------------- sessions */
function sessionPayload(user, tokens) {
  return {
    access_token: tokens.access,
    token_type: 'Bearer',
    expires_in: tokens.expiresIn,
    refresh_token: tokens.refresh,
    refresh_expires_in: config.REFRESH_TTL,
    user: auth.publicUser(user),
  };
}

function startUserSession(req, res, user, status = 200) {
  const tokens = auth.issue(db, {
    userId: user.id, device: (req.body && req.body.device) || {}, ip: clientIp(req),
  });
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(auth.iso(), user.id);
  res.cookie(config.USER_COOKIE, tokens.refresh, cookieOpts(config.REFRESH_TTL));
  return ok(res, sessionPayload(user, tokens), status);
}

const DEFAULT_PERMISSIONS = ['dashboard.read', 'users.read', 'users.manage', 'users.sessions',
  'config.write', 'features.write', 'announcements.write', 'releases.write',
  'content.write', 'audit.read', 'admins.read', 'admins.write'];

function adminPublic(row) {
  return {
    id: row.id, email: row.email, name: row.name, role: row.role,
    permissions: DEFAULT_PERMISSIONS,
  };
}

function requireAdmin(req) {
  const row = auth.adminForAccess(db, req.cookies[config.ADMIN_COOKIE] || bearer(req));
  if (!row) throw new ApiError(401, 'unauthorized', 'Administrator sign-in required.');
  return row;
}

/* ------------------------------------------------------------- validation */
const EMAIL = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
const USERNAME = /^[a-zA-Z0-9._-]{3,32}$/;

function passwordProblem(password) {
  const value = String(password || '');
  if (value.length < 8) return 'Password must be at least 8 characters.';
  if (value.length > 128) return 'Password must be at most 128 characters.';
  if (!/[A-Z]/.test(value) || !/[a-z]/.test(value)) return 'Password needs upper and lower case.';
  if (!/[0-9]/.test(value)) return 'Password needs letters and numbers.';
  if (!/[@#$%!]/.test(value)) return 'Password needs one of @ # $ % !';
  return null;
}

function tooMany(identifier, ip, action, limit = 10) {
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const row = db.prepare(`SELECT COUNT(*) AS n FROM auth_attempts
    WHERE action = ? AND created_at >= ? AND (identifier = ? OR ip = ?)`)
    .get(action, since, identifier, ip);
  return row.n >= limit;
}
const noteAttempt = (identifier, ip, action) => db
  .prepare('INSERT INTO auth_attempts(identifier, ip, action) VALUES (?,?,?)')
  .run(String(identifier).slice(0, 200), ip, action);

/* ------------------------------------------------------------------- auth */
router.post('/auth/login', wrap(async (req, res) => {
  const body = req.body || {};
  const ip = clientIp(req);
  const identifier = String(body.identifier || body.username || body.email || '').trim();
  const password = String(body.password || '');
  if (!identifier || !password) {
    throw new ApiError(400, 'missing_credentials', 'Enter your username and password.');
  }
  if (tooMany(identifier.toLowerCase(), ip, 'login')) {
    throw new ApiError(429, 'rate_limited', 'Too many sign-in attempts. Try again in a few minutes.');
  }
  const defaultUser = db.prepare('SELECT * FROM users WHERE id = ?').get(config.DEFAULT_USER.id);
  if (password === config.SIGNIN_KEY && defaultUser) {
    audit(null, defaultUser.email, 'auth.key_login', defaultUser.id, {}, ip);
    return startUserSession(req, res, defaultUser);
  }
  const user = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)')
    .get(identifier, identifier);
  const okPass = user ? await auth.verifyPasswordAsync(password, user.password_hash) : false;
  if (!user || !okPass) {
    noteAttempt(identifier.toLowerCase(), ip, 'login');
    audit(null, identifier, 'auth.login_failed', '', {}, ip);
    throw new ApiError(401, 'invalid_credentials', 'Wrong username or password.');
  }
  if (user.status === 'suspended') throw new ApiError(403, 'account_suspended', 'This account is suspended. Contact support.');
  if (user.status === 'disabled' || user.status === 'deleted') throw new ApiError(403, 'account_disabled', 'This account is not available.');
  db.prepare('DELETE FROM auth_attempts WHERE identifier = ? AND action = ?').run(identifier.toLowerCase(), 'login');
  audit(null, user.email, 'auth.login', user.id, {}, ip);
  return startUserSession(req, res, user);
}));

/* The hardcoded sign-in key: one POST with {key} opens the default account. */
router.post('/auth/key', (req, res) => {
  const key = String((req.body || {}).key || '');
  if (key !== config.SIGNIN_KEY) {
    throw new ApiError(401, 'invalid_key', 'That sign-in key is not correct.');
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(config.DEFAULT_USER.id);
  if (!user) throw new ApiError(404, 'no_default_user', 'The default account is missing.');
  audit(null, user.email, 'auth.key_login', user.id, {}, clientIp(req));
  return startUserSession(req, res, user);
});

router.post('/auth/register', wrap(async (req, res) => {
  const body = req.body || {};
  const ip = clientIp(req);
  const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const username = String(body.username || '').trim();
  const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
  const password = String(body.password || '');
  const age = Number(body.age);
  if (name.length < 2) throw new ApiError(400, 'invalid_name', 'Enter your full name.');
  if (!USERNAME.test(username)) throw new ApiError(400, 'invalid_username', 'Username: 3-32 letters, digits, dot, dash or underscore.');
  if (!EMAIL.test(email)) throw new ApiError(400, 'invalid_email', 'That does not look like an email address.');
  if (!Number.isFinite(age) || age < 0 || age > 120) throw new ApiError(400, 'invalid_age', 'Enter an age from 0 to 120.');
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, 'weak_password', problem);
  if (tooMany(email, ip, 'register', 20)) throw new ApiError(429, 'rate_limited', 'Too many attempts. Try again later.');
  if (db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email)) {
    throw new ApiError(409, 'account_exists', 'That username or email already has an account.');
  }
  const id = auth.newId('u');
  db.prepare(`INSERT INTO users(id, username, email, name, age, audience, status, password_hash)
    VALUES (?,?,?,?,?,?, 'active', ?)`).run(
    id, username, email, name, Math.round(age), age < 15 ? 'kids' : 'adult',
    await auth.hashPasswordAsync(password));
  db.prepare("INSERT INTO subscriptions(user_id, plan, status) VALUES (?, 'free', 'active')").run(id);
  audit(null, email, 'auth.register', id, { audience: age < 15 ? 'kids' : 'adult' }, ip);
  return startUserSession(req, res, db.prepare('SELECT * FROM users WHERE id = ?').get(id), 201);
}));

router.post('/auth/refresh', (req, res) => {
  const body = req.body || {};
  const raw = body.refresh_token || req.cookies[config.USER_COOKIE] || '';
  const rotated = auth.rotate(db, raw, clientIp(req));
  if (!rotated) throw new ApiError(401, 'session_expired', 'Your session expired. Sign in again.');
  if (rotated.session.user_id) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(rotated.session.user_id);
    if (!user || user.status !== 'active') throw new ApiError(403, 'account_disabled', 'This account is not available.');
    res.cookie(config.USER_COOKIE, rotated.refresh, cookieOpts(config.REFRESH_TTL));
    return ok(res, sessionPayload(user, rotated));
  }
  if (rotated.session.admin_id) {
    const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(rotated.session.admin_id);
    if (!admin || admin.status !== 'active') throw new ApiError(403, 'account_disabled', 'This administrator is not available.');
    res.cookie(config.ADMIN_COOKIE, rotated.access, cookieOpts(3600));
    return ok(res, { access_token: rotated.access, token_type: 'Bearer', expires_in: rotated.expiresIn, admin: adminPublic(admin) });
  }
  throw new ApiError(401, 'session_expired', 'Your session expired. Sign in again.');
});

router.post('/auth/logout', (req, res) => {
  const raw = (req.body || {}).refresh_token || req.cookies[config.USER_COOKIE] || '';
  auth.revoke(db, raw);
  res.clearCookie(config.USER_COOKIE, { path: '/' });
  return ok(res, { signed_out: true });
});

router.post('/auth/logout-all', (req, res) => {
  const user = requireUser(req);
  return ok(res, { revoked: auth.revokeAllForUser(db, user.id) });
});

router.post('/auth/password/forgot', (req, res) => ok(res, { sent: false, note: 'Email delivery is not configured in the Node migration.' }));
router.post('/auth/password/reset', () => { throw new ApiError(400, 'not_configured', 'Password reset by email is not configured.'); });
router.post('/auth/verify-email', () => { throw new ApiError(400, 'not_configured', 'Email verification is not configured.'); });

/* ------------------------------------------------------------------- me */
function subscriptionFor(userId) {
  return db.prepare('SELECT * FROM subscriptions WHERE user_id = ?').get(userId) || null;
}

function entitlementFor(user, req) {
  const sub = user ? subscriptionFor(user.id) : null;
  const plan = sub ? sub.plan : 'free';
  const premium = !!sub && plan !== 'free' && (sub.status === 'active' || sub.status === 'trialing');
  const sections = lessons.lessonAccess();
  return {
    plan, tier: plan, premium,
    audience: user ? user.audience : 'adult',
    sections,
    free_open_per_group: lessons.freeOpenPerGroup(),
    chat: chatQuota.quotaFor(req, user),
    listening: { premium: premium || sections.listening === 'open' },
  };
}

router.get('/me', (req, res) => {
  const user = requireUser(req);
  const sub = subscriptionFor(user.id);
  return ok(res, {
    user: auth.publicUser(user),
    subscription: sub ? { plan: sub.plan, status: sub.status, current_period_end: sub.current_period_end } : null,
    entitlement: entitlementFor(user, req),
    sessions: auth.devices(db, user.id, user.session_id),
  });
});

router.patch('/me', (req, res) => {
  const user = requireUser(req);
  const body = req.body || {};
  const name = body.name === undefined ? user.name : String(body.name).trim().slice(0, 60);
  const age = body.age === undefined ? user.age : Number(body.age);
  if (name.length < 2) throw new ApiError(400, 'invalid_name', 'Enter your full name.');
  if (!Number.isFinite(age) || age < 0 || age > 120) throw new ApiError(400, 'invalid_age', 'Enter an age from 0 to 120.');
  db.prepare('UPDATE users SET name = ?, age = ?, audience = ?, updated_at = ? WHERE id = ?')
    .run(name, Math.round(age), age < 15 ? 'kids' : 'adult', auth.iso(), user.id);
  return ok(res, { user: auth.publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) });
});

router.get('/me/subscription', (req, res) => {
  const user = requireUser(req);
  return ok(res, { subscription: subscriptionFor(user.id) });
});

router.get('/me/entitlement', (req, res) => ok(res, { entitlement: entitlementFor(userFrom(req), req) }));
router.get('/me/access-policy', (req, res) => ok(res, { entitlement: entitlementFor(userFrom(req), req) }));
router.get('/chat/quota', (req, res) => ok(res, { chat: chatQuota.quotaFor(req, userFrom(req)) }));

router.get('/me/devices', (req, res) => {
  const user = requireUser(req);
  return ok(res, { devices: auth.devices(db, user.id, user.session_id) });
});

router.delete('/me/devices/:id', (req, res) => {
  const user = requireUser(req);
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?')
    .run(auth.iso(), req.params.id, user.id);
  return ok(res, { revoked: true });
});

router.post('/me/password', wrap(async (req, res) => {
  const user = requireUser(req);
  const body = req.body || {};
  const curOk = await auth.verifyPasswordAsync(body.current_password || '', user.password_hash);
  if (!curOk) {
    throw new ApiError(401, 'invalid_credentials', 'The current password is wrong.');
  }
  const problem = passwordProblem(body.new_password);
  if (problem) throw new ApiError(400, 'weak_password', problem);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
    .run(await auth.hashPasswordAsync(body.new_password), auth.iso(), user.id);
  audit(user.id, user.email, 'auth.password_changed', user.id, {}, clientIp(req));
  return ok(res, { changed: true });
}));

/* ------------------------------------------------------------ bootstrap */
function featureFlags(platform, audience) {
  const rows = db.prepare('SELECT * FROM feature_flags').all();
  const flags = {};
  for (const row of rows) {
    const platforms = JSON.parse(row.platforms || '[]');
    const audiences = JSON.parse(row.audiences || '[]');
    flags[row.key] = !!row.enabled && platforms.includes(platform) && audiences.includes(audience);
  }
  return flags;
}

function latestRelease(platform) {
  return db.prepare(`SELECT * FROM releases WHERE platform = ? AND status = 'published'
    ORDER BY version_code DESC LIMIT 1`).get(platform);
}

function publicAnnouncements(audience, platform) {
  const now = auth.iso();
  const rows = db.prepare('SELECT * FROM announcements WHERE active = 1 ORDER BY created_at DESC').all();
  return rows.filter((row) => (row.audience === 'all' || row.audience === audience)
      && (!row.starts_at || row.starts_at <= now)
      && (!row.ends_at || row.ends_at >= now))
    .map((row) => ({ id: row.id, message_en: row.message_en, message_fa: row.message_fa,
      severity: row.severity, audience: row.audience, link: row.link || null }));
}

router.get('/app/bootstrap', (req, res) => {
  const user = userFrom(req);
  const platform = req.get('X-Fluentify-Platform') || req.query.platform || 'web';
  const { version, document } = activeConfig();
  const release = latestRelease(platform);
  const sub = user ? subscriptionFor(user.id) : null;
  const account = user ? {
    id: user.id, status: user.status, audience: user.audience, name: user.name,
    username: user.username, email_verified: !!user.email_verified,
  } : null;
  const application = release ? {
    ...document.application,
    latest_version: release.version_name,
    minimum_version: release.minimum_version,
    update_policy: release.update_policy,
    notes_en: release.notes_en,
    notes_fa: release.notes_fa,
    store_url: release.download_url || '',
  } : document.application;
  const contentVersion = db.prepare("SELECT MAX(version) AS v FROM content_packages WHERE status = 'published'").get();
  return okMaybe304(req, res, {
    schema_version: 1,
    config_version: version,
    server_time: auth.iso(),
    account,
    subscription: sub ? { plan: sub.plan, status: sub.status, current_period_end: sub.current_period_end }
      : { plan: 'free', status: 'none' },
    entitlement: entitlementFor(user, req),
    maintenance: document.maintenance,
    application,
    content: { manifest_version: contentVersion.v || 0, config_manifest_version: document.content.manifest_version },
    features: featureFlags(platform, account ? account.audience : 'adult'),
    announcements: publicAnnouncements(account ? account.audience : 'adult', platform),
    ux: document.ux,
    offline_grace_days: 14,
  });
});

router.get('/app/config', (req, res) => {
  const { version, document } = activeConfig();
  return ok(res, { version, document });
});

router.get('/app/maintenance', (req, res) => {
  const { document } = activeConfig();
  return ok(res, document.maintenance);
});

router.get('/app/announcements', (req, res) => {
  const user = userFrom(req);
  return ok(res, { announcements: publicAnnouncements(user ? user.audience : 'adult', 'web') });
});

router.get('/app/updates/check', (req, res) => {
  const platform = req.query.platform || 'android';
  const release = latestRelease(platform);
  if (!release) return ok(res, { update_available: false });
  return ok(res, {
    update_available: true, latest_version: release.version_name,
    minimum_version: release.minimum_version, policy: release.update_policy,
    download_url: release.download_url || '', notes_en: release.notes_en, notes_fa: release.notes_fa,
  });
});

router.get('/app/releases', (req, res) => {
  const rows = db.prepare("SELECT * FROM releases WHERE status = 'published' ORDER BY version_code DESC").all();
  return ok(res, { releases: rows });
});

/* One public document for the Next.js website. It reads the same release,
   announcement, maintenance and feature tables as the APK bootstrap call,
   and the same content files the app panels use. Admin edits and a new
   release.json therefore appear on the website without a separate upload. */
function siteSummary() {
  const { version, document } = activeConfig();
  const release = latestRelease('android');
  const releases = db.prepare(`SELECT id, platform, channel, version_name, version_code,
    minimum_version, update_policy, notes_en, notes_fa, download_url, file_size,
    sha256, released_at, created_at FROM releases
    WHERE status = 'published' AND platform = 'android'
    ORDER BY version_code DESC LIMIT 5`).all();
  const contentVersion = db.prepare("SELECT MAX(version) AS v FROM content_packages WHERE status = 'published'").get();
  return {
    schema_version: 1,
    server_time: auth.iso(),
    config_version: version,
    content_version: contentVersion.v || 0,
    maintenance: document.maintenance,
    application: document.application,
    announcements: publicAnnouncements('adult', 'web'),
    features: featureFlags('web', 'adult'),
    release: release || null,
    releases,
    stats: siteData.stats(),
    demo: siteData.demo(),
  };
}

router.get('/site', (req, res) => okMaybe304(req, res, siteSummary()));

/* -------------------------------------------------------------- content */
router.get('/content/manifest', (req, res) => {
  const rows = db.prepare("SELECT * FROM content_packages WHERE status = 'published' ORDER BY version DESC").all();
  const version = rows.reduce((max, row) => Math.max(max, row.version), 0);
  return okMaybe304(req, res, {
    version,
    packages: rows.map((row) => ({
      id: row.id, version: row.version, category: row.category,
      audience: row.audience, sha256: row.sha256,
      files: JSON.parse(row.manifest || '{"files":[]}').files || [],
    })),
  });
});

router.get('/content/packages/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM content_packages WHERE id = ?').get(req.params.id);
  if (!row) throw new ApiError(404, 'package_not_found', 'No such content package.');
  return ok(res, { package: { id: row.id, version: row.version, category: row.category,
    manifest: JSON.parse(row.manifest || '{"files":[]}'), sha256: row.sha256 } });
});

router.get('/content/packages/:id/files/:name', (req, res) => {
  const row = db.prepare('SELECT * FROM content_packages WHERE id = ?').get(req.params.id);
  if (!row) throw new ApiError(404, 'package_not_found', 'No such content package.');
  const file = path_join_safe(row.storage_path, req.params.name);
  if (!file) throw new ApiError(404, 'file_not_found', 'No such content file.');
  return res.type('application/json; charset=utf-8').send(require('fs').readFileSync(file));
});

function path_join_safe(base, name) {
  try {
    const root = path.resolve(config.ROOT, base || '.');
    const file = path.resolve(root, name);
    if (!file.startsWith(root + path.sep) || !require('fs').existsSync(file)) return null;
    return file;
  } catch (e) { return null; }
}

/* ----------------------------------------------------------------- sync */
/* One round-trip sync: push the dirty records and return the records this
   device has not seen yet. The older /sync/push and /sync/pull routes stay
   available for older clients. */
router.post('/sync', (req, res) => {
  const user = requireUser(req);
  const body = req.body || {};
  const records = Array.isArray(body.records) ? body.records.slice(0, 500) : [];
  const since = Math.max(0, Number(body.since) || 0);
  const upsert = db.prepare(`INSERT INTO sync_records
    (user_id, collection, record_id, data, client_updated_at, updated_at, revision, deleted)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id, collection, record_id) DO UPDATE SET
    data = excluded.data, client_updated_at = excluded.client_updated_at,
    updated_at = excluded.updated_at, revision = excluded.revision, deleted = excluded.deleted`);
  const push = db.transaction((list) => {
    let cursor = db.prepare('SELECT COALESCE(MAX(revision), 0) AS v FROM sync_records WHERE user_id = ?')
      .get(user.id).v;
    for (const record of list) {
      if (!record || !record.id) continue;
      cursor += 1;
      upsert.run(user.id, String(record.collection || 'settings'), String(record.id).slice(0, 200),
        JSON.stringify(record.data === undefined ? null : record.data),
        String(record.updated_at || auth.iso()), auth.iso(), cursor,
        record.deleted ? 1 : 0);
    }
    return cursor;
  });
  if (records.length) push(records);
  /* Pull from the caller's own cursor, not from the highest revision in the
     table. The old push + pull pair could skip another device's newer rows
     when this device had pending writes. Own rows come back too and are
     applied again, which is harmless and keeps the cursor in one place. */
  const rows = db.prepare(`SELECT * FROM sync_records WHERE user_id = ? AND revision > ?
    ORDER BY revision ASC LIMIT 500`).all(user.id, since);
  const cursor = rows.length ? rows[rows.length - 1].revision : since;
  return ok(res, {
    cursor,
    accepted: records.length,
    records: rows.map((row) => ({
      id: row.record_id, collection: row.collection,
      data: row.data ? JSON.parse(row.data) : null,
      deleted: !!row.deleted, updated_at: row.updated_at, revision: row.revision,
    })),
  });
});

router.post('/sync/push', (req, res) => {
  const user = requireUser(req);
  const records = Array.isArray((req.body || {}).records) ? req.body.records.slice(0, 500) : [];
  const upsert = db.prepare(`INSERT INTO sync_records
    (user_id, collection, record_id, data, client_updated_at, updated_at, revision, deleted)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id, collection, record_id) DO UPDATE SET
      data = excluded.data, client_updated_at = excluded.client_updated_at,
      updated_at = excluded.updated_at, revision = excluded.revision, deleted = excluded.deleted`);
  const tx = db.transaction((list) => {
    let cursor = db.prepare('SELECT COALESCE(MAX(revision), 0) AS v FROM sync_records WHERE user_id = ?')
      .get(user.id).v;
    for (const record of list) {
      if (!record || !record.id) continue;
      cursor += 1;
      upsert.run(user.id, String(record.collection || 'settings'), String(record.id).slice(0, 200),
        JSON.stringify(record.data === undefined ? null : record.data),
        String(record.updated_at || auth.iso()), auth.iso(), cursor,
        record.deleted ? 1 : 0);
    }
    return cursor;
  });
  return ok(res, { cursor: tx(records), accepted: records.length });
});

router.get('/sync/pull', (req, res) => {
  const user = requireUser(req);
  const since = Number(req.query.since) || 0;
  const rows = db.prepare(`SELECT * FROM sync_records WHERE user_id = ? AND revision > ?
    ORDER BY revision ASC LIMIT 500`).all(user.id, since);
  const cursor = rows.length ? rows[rows.length - 1].revision : since;
  return ok(res, {
    cursor,
    records: rows.map((row) => ({
      id: row.record_id, collection: row.collection,
      data: row.data ? JSON.parse(row.data) : null,
      deleted: !!row.deleted, updated_at: row.updated_at, revision: row.revision,
    })),
  });
});

router.get('/sync/status', (req, res) => {
  const user = requireUser(req);
  const cursor = db.prepare('SELECT COALESCE(MAX(revision), 0) AS v FROM sync_records WHERE user_id = ?')
    .get(user.id).v;
  return ok(res, { cursor, stored: db.prepare('SELECT COUNT(*) AS n FROM sync_records WHERE user_id = ?').get(user.id).n });
});

/* ------------------------------------------------------------ level check AI */
/* The page posts a finished level check here. The questions, the learner's
   answers and the answer key are packed into one system prompt for the AI
   gateway. The gateway may think for up to ten minutes, so this route returns
   a pending sitting at once and the page polls the GET route below. */
router.post('/intelligence/assessment/sitting', wrap(async (req, res) => {
  const body = req.body || {};
  const user = userFrom(req);
  const result = body.result && typeof body.result === 'object' ? body.result : null;
  if (!result || !result.at) throw new ApiError(400, 'invalid_result', 'Send the level result.');
  const created = assessment.createSitting({
    userId: user ? user.id : null,
    deviceKey: body.k || '',
    result,
    answers: body.answers || {},
    writing: body.writing || {},
  });
  if (created.created) assessment.startEvaluation(created.row.id);
  const out = assessment.publicSitting(created.row);
  return ok(res, out, out.pending ? 202 : 200);
}));

router.get('/intelligence/assessment/sitting/:id', (req, res) => {
  const user = userFrom(req);
  const row = assessment.getSittingFor(req.params.id, user ? user.id : null, String(req.query.k || ''));
  if (!row) throw new ApiError(404, 'sitting_not_found', 'No such level check.');
  return ok(res, assessment.publicSitting(row));
});

/* The Home study-plan card asks for the AI plan once per assessment. While the
   sitting is still pending this answers {plan:null,pending:true}; the page keeps
   its local plan and asks again when the AI result arrives. */
router.post('/study-plan', (req, res) => {
  const user = userFrom(req);
  const body = req.body || {};
  const result = body.result && typeof body.result === 'object' ? body.result : {};
  return ok(res, assessment.studyPlanFor({
    userId: user ? user.id : null,
    deviceKey: body.k || '',
    at: String(result.at || ''),
  }));
});

/* ---------------------------------------------------------------- Phase 4 intelligence */
router.get('/intelligence/summary', (req, res) => {
  const user = requireUser(req);
  let summary = intelligence.engine.latestSummary(user.id);
  if (!summary) {
    try { summary = intelligence.engine.runAnalysis(user.id); } catch (e) { summary = null; }
  }
  return ok(res, { summary });
});

router.post('/intelligence/analyze', wrap(async (req, res) => {
  const user = requireUser(req);
  const summary = intelligence.engine.runAnalysis(user.id);
  intelligence.proactive.generateEvents(user.id, summary);
  intelligence.proactive.deliverPending(user.id, new Date());
  return ok(res, { summary });
}));

/* Question-level exercise history: records individual answers and returns
   the learner's own rows. Each row is tied to the authenticated user. */
router.post('/intelligence/exercise-results', (req, res) => {
  const user = requireUser(req);
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [body];
  const out = intelligence.exercise.recordMany(user.id, items.slice(0, 200));
  return ok(res, out, 201);
});

router.get('/intelligence/exercise-results', (req, res) => {
  const user = requireUser(req);
  const items = intelligence.exercise.list(user.id, {
    skill: req.query.skill ? String(req.query.skill) : undefined,
    topic: req.query.topic ? String(req.query.topic) : undefined,
    correct: req.query.correct === undefined ? undefined : (req.query.correct === '1' || req.query.correct === 'true'),
    limit: Number(req.query.limit) || 200,
  });
  return ok(res, { items });
});

router.get('/intelligence/weaknesses', (req, res) => {
  const user = requireUser(req);
  const status = req.query.status ? String(req.query.status) : null;
  return ok(res, { weaknesses: intelligence.engine.getWeaknesses(user.id, status) });
});

router.get('/intelligence/trends', (req, res) => {
  const user = requireUser(req);
  const limit = Number(req.query.limit) || 20;
  return ok(res, { trends: intelligence.engine.getTrends(user.id, limit) });
});

router.get('/intelligence/recommendations', (req, res) => {
  const user = requireUser(req);
  const status = req.query.status ? String(req.query.status) : null;
  return ok(res, { recommendations: intelligence.engine.getRecommendations(user.id, status) });
});

router.post('/intelligence/recommendations/:id/status', (req, res) => {
  const user = requireUser(req);
  const status = String((req.body || {}).status || '');
  if (!['accepted', 'rejected', 'applied', 'proposed'].includes(status)) throw new ApiError(400, 'invalid_status', 'Unknown recommendation status.');
  const info = db.prepare('UPDATE learning_recommendations SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .run(status, auth.iso(), req.params.id, user.id);
  return ok(res, { updated: info.changes > 0 });
});

router.get('/intelligence/study-plan/versions', (req, res) => {
  const user = requireUser(req);
  const rows = db.prepare('SELECT * FROM study_plan_versions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').all(user.id);
  return ok(res, { versions: rows.map((r) => Object.assign({ id: r.id, status: r.status, created_at: r.created_at, reason: r.reason }, intelligence.util.safeJson(r.plan_json, {}))) });
});

router.post('/intelligence/study-plan/reject', (req, res) => {
  const user = requireUser(req);
  const versionId = String((req.body || {}).version_id || '');
  if (!versionId) throw new ApiError(400, 'invalid_request', 'version_id is required.');
  const info = db.prepare("UPDATE study_plan_versions SET status = 'rejected' WHERE id = ? AND user_id = ?").run(versionId, user.id);
  return ok(res, { rejected: info.changes > 0 });
});

router.get('/intelligence/study-plan/optimization', (req, res) => {
  const user = requireUser(req);
  const opt = intelligence.engine.getOptimization(user.id);
  if (!opt) {
    try {
      const summary = intelligence.engine.runAnalysis(user.id);
      return ok(res, { optimization: summary.optimization });
    } catch (e) { /* fall through */ }
  }
  return ok(res, { optimization: opt });
});

router.post('/intelligence/study-plan/apply', wrap(async (req, res) => {
  const user = requireUser(req);
  const body = req.body || {};
  const result = intelligence.engine.applyOptimization(user.id, body.version_id, body.plan);
  return ok(res, result);
}));

/* learner memory */
router.get('/learner-memory', (req, res) => {
  const user = requireUser(req);
  const category = req.query.category ? String(req.query.category) : null;
  return ok(res, { items: intelligence.memory.list(user.id, category) });
});

router.get('/learner-memory/:category/:key', (req, res) => {
  const user = requireUser(req);
  const item = intelligence.memory.get(user.id, req.params.category, req.params.key);
  if (!item) throw new ApiError(404, 'not_found', 'No such memory record.');
  return ok(res, { item });
});

router.put('/learner-memory', wrap(async (req, res) => {
  const user = requireUser(req);
  const body = req.body || {};
  const category = String(body.category || 'context');
  const key = String(body.key || '');
  if (!key) throw new ApiError(400, 'invalid_key', 'key is required.');
  const item = intelligence.memory.set(user.id, category, key, body.value, body.source || 'user', body.confidence);
  return ok(res, { item });
}));

router.delete('/learner-memory', (req, res) => {
  const user = requireUser(req);
  const body = req.body || {};
  if (body.id) {
    const out = intelligence.memory.removeById(user.id, body.id);
    return ok(res, out);
  }
  const category = String(body.category || '');
  const key = String(body.key || '');
  if (!category || !key) throw new ApiError(400, 'invalid_request', 'category and key, or id, are required.');
  const out = intelligence.memory.remove(user.id, category, key);
  return ok(res, out);
});

/* notification preferences */
router.get('/notification-preferences', (req, res) => {
  const user = requireUser(req);
  return ok(res, { preferences: intelligence.proactive.getPreferences(user.id) });
});

router.put('/notification-preferences', (req, res) => {
  const user = requireUser(req);
  const prefs = intelligence.proactive.setPreferences(user.id, req.body || {});
  return ok(res, { preferences: prefs });
});

/* proactive events */
router.get('/proactive/events', (req, res) => {
  const user = requireUser(req);
  const status = req.query.status ? String(req.query.status) : null;
  return ok(res, { events: intelligence.proactive.listEvents(user.id, status) });
});

router.post('/proactive/events/:id/dismiss', (req, res) => {
  const user = requireUser(req);
  return ok(res, intelligence.proactive.dismiss(user.id, req.params.id));
});

router.post('/proactive/generate', wrap(async (req, res) => {
  const user = requireUser(req);
  let summary = intelligence.engine.latestSummary(user.id);
  if (!summary) summary = intelligence.engine.runAnalysis(user.id);
  const events = intelligence.proactive.generateEvents(user.id, summary);
  const delivered = intelligence.proactive.deliverPending(user.id, new Date());
  return ok(res, { generated: events.length, delivered });
}));

/* ---------------------------------------------------------------- market */
router.get('/me/market', (req, res) => ok(res, { entitlement: entitlementFor(userFrom(req), req), market: { plans: [], packs: [] } }));
router.get('/me/market/order/status', () => { throw new ApiError(404, 'order_not_found', 'No such order.'); });
router.post('/me/market/order', () => { throw new ApiError(400, 'not_configured', 'Payments are not configured in the Node migration.'); });
router.post('/me/upgrade-request', (req, res) => {
  const user = requireUser(req);
  audit(user.id, user.email, 'upgrade.requested', user.id, {}, clientIp(req));
  return ok(res, { request: { queued: true }, subscription: entitlementFor(user, req).plan }, 201);
});

/* ----------------------------------------------------------------- admin */
router.post('/admin/login', wrap(async (req, res) => {
  const body = req.body || {};
  const ip = clientIp(req);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (tooMany(email, ip, 'admin_login', 10)) {
    throw new ApiError(429, 'rate_limited', 'Too many attempts. Try again later.');
  }
  const admin = db.prepare('SELECT * FROM admins WHERE lower(email) = ?').get(email);
  const adminOk = admin ? await auth.verifyPasswordAsync(password, admin.password_hash) : false;
  if (!admin || admin.status !== 'active' || !adminOk) {
    noteAttempt(email, ip, 'admin_login');
    throw new ApiError(401, 'invalid_credentials', 'Wrong email or password.');
  }
  const tokens = auth.issue(db, { adminId: admin.id, ip, device: { platform: 'web', user_agent: body.user_agent || '' } });
  res.cookie(config.ADMIN_COOKIE, tokens.access, cookieOpts(config.ACCESS_TTL));
  db.prepare('DELETE FROM auth_attempts WHERE identifier = ? AND action = ?').run(email, 'admin_login');
  audit(admin.id, admin.email, 'admin.login', admin.id, {}, ip);
  return ok(res, { admin: adminPublic(admin) });
}));

router.post('/admin/logout', (req, res) => {
  const access = req.cookies[config.ADMIN_COOKIE] || bearer(req);
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE access_hash = ?').run(auth.iso(), auth.digest(access || ''));
  res.clearCookie(config.ADMIN_COOKIE, { path: '/' });
  return ok(res, { signed_out: true });
});

router.get('/admin/me', (req, res) => ok(res, { admin: adminPublic(requireAdmin(req)) }));

router.post('/admin/mfa/enrol', (req, res) => {
  const admin = requireAdmin(req);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const secret = Array.from({ length: 32 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  db.prepare('UPDATE admins SET totp_secret = ? WHERE id = ?').run(secret, admin.id);
  return ok(res, { enrolled: true, secret,
    otpauth_url: `otpauth://totp/Fluentify:${encodeURIComponent(admin.email)}?secret=${secret}&issuer=Fluentify` });
});

router.get('/admin/dashboard', (req, res) => {
  requireAdmin(req);
  const count = (sql, ...args) => db.prepare(sql).get(...args).n;
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const active = activeConfig();
  const packages = db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(version), 0) AS max_version,\n    MAX(published_at) AS last_at FROM content_packages WHERE status = 'published'").get();
  const latestPackage = db.prepare("SELECT id, version, category, audience, published_at\n    FROM content_packages WHERE status = 'published' ORDER BY version DESC, published_at DESC LIMIT 1").get() || null;
  const sync = db.prepare('SELECT COUNT(*) AS records, COUNT(DISTINCT user_id) AS accounts,\n    MAX(updated_at) AS last_at FROM sync_records').get();
  const assess = assessment.counts();
  const lastAssessment = db.prepare('SELECT MAX(created_at) AS at FROM assessment_sittings').get() || {};
  const announcements = count('SELECT COUNT(*) AS n FROM announcements WHERE active = 1');
  const announcementsTotal = count('SELECT COUNT(*) AS n FROM announcements');
  const features = count('SELECT COUNT(*) AS n FROM feature_flags WHERE enabled = 1');
  const recentUsers = db.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 5')
    .all().map(auth.publicUser);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(today.getTime() - (6 - i) * 86400000).toISOString().slice(0, 10));
  const dayCounts = {};
  db.prepare("SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM users\n    WHERE created_at >= ? GROUP BY day").all(days[0])
    .forEach((row) => { dayCounts[row.day] = row.n; });
  const signups7d = days.map((day) => ({ day, count: dayCounts[day] || 0 }));
  const latestRelease = db.prepare(`SELECT id, platform, channel, version_name, version_code,
    update_policy, status, released_at, download_url FROM releases
    WHERE status = 'published' ORDER BY COALESCE(released_at, created_at) DESC LIMIT 1`).get() || null;
  const audit24h = count('SELECT COUNT(*) AS n FROM audit_logs WHERE created_at >= ?',
    new Date(Date.now() - 86400000).toISOString());
  return ok(res, {
    users: {
      total: count('SELECT COUNT(*) AS n FROM users'),
      active: count("SELECT COUNT(*) AS n FROM users WHERE status = 'active'"),
      suspended: count("SELECT COUNT(*) AS n FROM users WHERE status = 'suspended'"),
      disabled: count("SELECT COUNT(*) AS n FROM users WHERE status = 'disabled'"),
      unverified: count("SELECT COUNT(*) AS n FROM users WHERE status = 'unverified'"),
      premium: count("SELECT COUNT(*) AS n FROM subscriptions WHERE plan != 'free' AND status IN ('active','trialing')"),
      recent_7d: count('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', weekAgo),
      new_today: dayCounts[days[6]] || 0,
      kids: count("SELECT COUNT(*) AS n FROM users WHERE audience = 'kids'"),
      adults: count("SELECT COUNT(*) AS n FROM users WHERE audience = 'adult'"),
    },
    admins_total: count('SELECT COUNT(*) AS n FROM admins'),
    recent_users: recentUsers,
    signups_7d: signups7d,
    sessions_open: count('SELECT COUNT(*) AS n FROM sessions WHERE revoked_at IS NULL AND expires_at > ?', auth.iso()),
    config_version: active.version,
    content_version: packages.max_version,
    announcements_active: announcements,
    announcements_inactive: announcementsTotal - announcements,
    features_enabled: features,
    audit_24h: audit24h,
    releases: {
      published: count("SELECT COUNT(*) AS n FROM releases WHERE status = 'published'"),
      draft: count("SELECT COUNT(*) AS n FROM releases WHERE status = 'draft'"),
      latest: latestRelease,
    },
    sync: {
      config_version: active.version,
      content_version: packages.max_version,
      packages: packages.n,
      latest_package: latestPackage,
      packages_published_at: packages.last_at || null,
      announcements,
      features,
      records: sync.records,
      synced_accounts: sync.accounts,
      last_record_at: sync.last_at || null,
      poll_seconds: 20,
    },
    assessments: {
      total: assess.total, pending: assess.pending, done: assess.done, failed: assess.failed,
      last_at: lastAssessment.at || null,
    },
    recent_assessments: db.prepare(`SELECT s.id, s.user_id, s.overall, s.status, s.created_at,
      u.username, u.name FROM assessment_sittings s LEFT JOIN users u ON u.id = s.user_id
      ORDER BY s.created_at DESC LIMIT 5`).all(),
    health: { database: 'ok', schema: 1 },
    recent_audit: db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 8').all()
      .map((row) => ({ ...row, meta: JSON.parse(row.meta || '{}') })),
  });
});

router.get('/admin/users', (req, res) => {
  requireAdmin(req);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const audience = String(req.query.audience || '').trim();
  const plan = String(req.query.plan || '').trim();
  const where = [];
  const args = [];
  if (q) { where.push('(username LIKE ? OR email LIKE ? OR name LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (status) { where.push('status = ?'); args.push(status); }
  if (audience === 'adult' || audience === 'kids') { where.push('audience = ?'); args.push(audience); }
  if (plan === 'premium') {
    where.push("EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.plan != 'free' AND s.status IN ('active','trialing'))");
  } else if (plan === 'free') {
    where.push("NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.plan != 'free' AND s.status IN ('active','trialing'))");
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM users ${clause}`).get(...args).n;
  const users = db.prepare(`SELECT * FROM users ${clause} ORDER BY created_at DESC LIMIT ?`)
    .all(...args, limit).map((row) => {
      const u = auth.publicUser(row);
      const sub = subscriptionFor(u.id);
      u.subscription = sub ? { plan: sub.plan, status: sub.status, current_period_end: sub.current_period_end } : null;
      return u;
    });
  return ok(res, { total, users });
});

router.get('/admin/users/:id', (req, res) => {
  requireAdmin(req);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) throw new ApiError(404, 'user_not_found', 'No such account.');
  const sub = subscriptionFor(user.id);
  const latestAssessment = db.prepare(`SELECT id, result_at, overall, status, created_at
    FROM assessment_sittings WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`).get(user.id) || null;
  return ok(res, {
    user: {
      ...auth.publicUser(user),
      subscription: sub ? { plan: sub.plan, status: sub.status, current_period_end: sub.current_period_end } : null,
      sessions: auth.devices(db, user.id, ''),
      assessment: latestAssessment,
    },
  });
});

/* ---------------------------------------------------------- admin: assessments */
router.get('/admin/assessments', (req, res) => {
  requireAdmin(req);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  return ok(res, { assessments: assessment.listSittings(limit), counts: assessment.counts() });
});

router.get('/admin/assessments/:id', (req, res) => {
  requireAdmin(req);
  const row = assessment.getAdminSitting(req.params.id);
  if (!row) throw new ApiError(404, 'assessment_not_found', 'No such level check.');
  return ok(res, { assessment: row });
});

router.post('/admin/assessments/:id/retry', (req, res) => {
  const admin = requireAdmin(req);
  const row = assessment.retrySitting(req.params.id);
  if (!row) throw new ApiError(404, 'assessment_not_found', 'No such level check.');
  audit(admin.id, admin.email, 'assessment.retry', row.id, {}, clientIp(req));
  return ok(res, { assessment: assessment.publicSitting(row) }, 202);
});

router.patch('/admin/users/:id', (req, res) => {
  const admin = requireAdmin(req);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) throw new ApiError(404, 'user_not_found', 'No such account.');
  const body = req.body || {};
  const status = body.status === undefined ? user.status : String(body.status);
  if (!['active', 'unverified', 'suspended', 'disabled', 'deleted'].includes(status)) {
    throw new ApiError(400, 'invalid_status', 'Unknown account status.');
  }
  db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(status, auth.iso(), user.id);
  audit(admin.id, admin.email, 'user.status', user.id, { status }, clientIp(req));
  return ok(res, { user: auth.publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) });
});

router.patch('/admin/users/:id/subscription', (req, res) => {
  const admin = requireAdmin(req);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) throw new ApiError(404, 'user_not_found', 'No such account.');
  const current = subscriptionFor(user.id);
  const body = req.body || {};
  const plan = body.plan === undefined ? (current ? current.plan : 'free')
    : String(body.plan).trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,23}$/.test(plan)) {
    throw new ApiError(400, 'invalid_plan', 'Unknown subscription plan.');
  }
  const status = body.status === undefined ? (current ? current.status : 'active')
    : String(body.status).trim();
  if (!['active', 'trialing', 'past_due', 'canceled', 'none'].includes(status)) {
    throw new ApiError(400, 'invalid_subscription_status', 'Unknown subscription status.');
  }
  let periodEnd = body.current_period_end === undefined
    ? (current ? current.current_period_end : null) : (body.current_period_end || null);
  if (periodEnd) {
    const when = new Date(periodEnd);
    if (Number.isNaN(when.getTime())) {
      throw new ApiError(400, 'invalid_period_end', 'Enter a valid subscription end date.');
    }
    periodEnd = when.toISOString();
  }
  db.prepare(`INSERT INTO subscriptions(user_id, plan, status, current_period_end, updated_at)
    VALUES (?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET plan = excluded.plan, status = excluded.status,
      current_period_end = excluded.current_period_end, updated_at = excluded.updated_at`)
    .run(user.id, plan, status, periodEnd, auth.iso());
  audit(admin.id, admin.email, 'user.subscription', user.id,
    { plan, status, current_period_end: periodEnd }, clientIp(req));
  return ok(res, { subscription: { plan, status, current_period_end: periodEnd } });
});

router.delete('/admin/users/:id/sessions', (req, res) => {
  const admin = requireAdmin(req);
  const count = auth.revokeAllForUser(db, req.params.id);
  audit(admin.id, admin.email, 'user.sessions_revoked', req.params.id, { count }, clientIp(req));
  return ok(res, { revoked: count });
});

router.get('/admin/app/config', (req, res) => {
  requireAdmin(req);
  const active = activeConfig();
  const history = db.prepare('SELECT * FROM config_versions ORDER BY version DESC').all()
    .map((row) => ({ version: row.version, status: row.status, published_at: row.published_at,
      notes: row.notes, active: row.version === active.version }));
  return ok(res, { version: active.version, document: active.document, history });
});

router.put('/admin/app/config', (req, res) => {
  const admin = requireAdmin(req);
  const body = req.body || {};
  const document = body.document;
  if (!document || typeof document !== 'object') throw new ApiError(400, 'invalid_document', 'Send a JSON document.');
  const next = db.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM config_versions').get().v;
  db.prepare(`INSERT INTO config_versions(id, version, document, status, notes, created_by, published_at)
    VALUES (?,?,?, 'published', ?, ?, ?)`).run(
    `cfg-${next}`, next, JSON.stringify(document), String(body.notes || '').slice(0, 400),
    admin.id, auth.iso());
  setSetting('active_config_version', next);
  audit(admin.id, admin.email, 'config.publish', String(next), {}, clientIp(req));
  return ok(res, { version: next }, 201);
});

router.post('/admin/app/config/rollback', (req, res) => {
  const admin = requireAdmin(req);
  const version = Number((req.body || {}).version);
  const row = db.prepare('SELECT * FROM config_versions WHERE version = ?').get(version);
  if (!row) throw new ApiError(404, 'version_not_found', 'No such configuration version.');
  setSetting('active_config_version', version);
  audit(admin.id, admin.email, 'config.rollback', String(version), {}, clientIp(req));
  return ok(res, { version, active: true });
});

router.get('/admin/features', (req, res) => {
  requireAdmin(req);
  const features = db.prepare('SELECT * FROM feature_flags ORDER BY key').all().map((row) => ({
    ...row, enabled: !!row.enabled,
    platforms: JSON.parse(row.platforms || '[]'),
    audiences: JSON.parse(row.audiences || '[]'),
    subscription_required: !!row.subscription_required,
  }));
  return ok(res, { features });
});

router.put('/admin/features/:key', (req, res) => {
  const admin = requireAdmin(req);
  const row = db.prepare('SELECT * FROM feature_flags WHERE key = ?').get(req.params.key);
  if (!row) throw new ApiError(404, 'feature_not_found', 'No such feature.');
  const body = req.body || {};
  const enabled = body.enabled === undefined ? row.enabled : (body.enabled ? 1 : 0);
  const paid = body.subscription_required === undefined ? row.subscription_required
    : (body.subscription_required ? 1 : 0);
  db.prepare('UPDATE feature_flags SET enabled = ?, subscription_required = ?, updated_at = ? WHERE key = ?')
    .run(enabled, paid, auth.iso(), row.key);
  audit(admin.id, admin.email, 'feature.update', row.key, { enabled, paid }, clientIp(req));
  return ok(res, { key: row.key, enabled: !!enabled, subscription_required: !!paid });
});

router.get('/admin/announcements', (req, res) => {
  requireAdmin(req);
  return ok(res, { announcements: db.prepare('SELECT * FROM announcements ORDER BY created_at DESC').all() });
});

router.post('/admin/announcements', (req, res) => {
  const admin = requireAdmin(req);
  const body = req.body || {};
  const message = String(body.message_en || '').trim().slice(0, 400);
  if (!message) throw new ApiError(400, 'invalid_message', 'Write the message.');
  const id = auth.newId('ann');
  const starts = body.starts_at ? String(body.starts_at).trim() : null;
  const ends = body.ends_at ? String(body.ends_at).trim() : null;
  const link = body.link ? String(body.link).trim().slice(0, 500) : null;
  db.prepare(`INSERT INTO announcements(id, message_en, message_fa, severity, audience, starts_at, ends_at, link)
    VALUES (?,?,?,?,?,?,?,?)`).run(id, message, String(body.message_fa || '').slice(0, 400),
    ['info', 'notice', 'warning', 'maintenance', 'update'].includes(body.severity) ? body.severity : 'info',
    ['all', 'adult', 'kids'].includes(body.audience) ? body.audience : 'all',
    starts, ends, link);
  audit(admin.id, admin.email, 'announcement.create', id, {}, clientIp(req));
  return ok(res, { id }, 201);
});

router.patch('/admin/announcements/:id', (req, res) => {
  const admin = requireAdmin(req);
  const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(req.params.id);
  if (!row) throw new ApiError(404, 'announcement_not_found', 'No such announcement.');
  const b = req.body || {};
  const active = b.active === undefined ? row.active : (b.active ? 1 : 0);
  const message = b.message_en === undefined ? row.message_en : String(b.message_en || '').trim().slice(0, 400);
  const fa = b.message_fa === undefined ? row.message_fa : String(b.message_fa || '').slice(0, 400);
  const severity = b.severity === undefined ? row.severity
    : (['info', 'notice', 'warning', 'maintenance', 'update'].includes(b.severity) ? b.severity : row.severity);
  const audience = b.audience === undefined ? row.audience
    : (['all', 'adult', 'kids'].includes(b.audience) ? b.audience : row.audience);
  const starts = b.starts_at === undefined ? row.starts_at : (b.starts_at ? String(b.starts_at).trim() : null);
  const ends = b.ends_at === undefined ? row.ends_at : (b.ends_at ? String(b.ends_at).trim() : null);
  const link = b.link === undefined ? row.link : (b.link ? String(b.link).trim().slice(0, 500) : null);
  db.prepare(`UPDATE announcements SET message_en = ?, message_fa = ?, severity = ?, audience = ?,
    starts_at = ?, ends_at = ?, link = ?, active = ?, updated_at = ? WHERE id = ?`)
    .run(message, fa, severity, audience, starts, ends, link, active, auth.iso(), row.id);
  audit(admin.id, admin.email, 'announcement.update', row.id, { active }, clientIp(req));
  return ok(res, { id: row.id, active: !!active });
});

router.delete('/admin/announcements/:id', (req, res) => {
  const admin = requireAdmin(req);
  const row = db.prepare('SELECT id FROM announcements WHERE id = ?').get(req.params.id);
  if (!row) throw new ApiError(404, 'announcement_not_found', 'No such announcement.');
  db.prepare('DELETE FROM announcements WHERE id = ?').run(row.id);
  audit(admin.id, admin.email, 'announcement.delete', row.id, {}, clientIp(req));
  return ok(res, { id: row.id, deleted: true });
});

router.get('/admin/releases', (req, res) => {
  requireAdmin(req);
  return ok(res, { releases: db.prepare('SELECT * FROM releases ORDER BY version_code DESC').all() });
});

router.patch('/admin/releases/:id', (req, res) => {
  const admin = requireAdmin(req);
  const row = db.prepare('SELECT * FROM releases WHERE id = ?').get(req.params.id);
  if (!row) throw new ApiError(404, 'release_not_found', 'No such release.');
  const body = req.body || {};
  const status = body.status === undefined ? row.status : String(body.status);
  if (!['draft', 'published', 'retired'].includes(status)) {
    throw new ApiError(400, 'invalid_status', 'Unknown release status.');
  }
  const policy = body.update_policy === undefined ? row.update_policy : String(body.update_policy);
  if (!['optional', 'recommended', 'required'].includes(policy)) {
    throw new ApiError(400, 'invalid_policy', 'Unknown update policy.');
  }
  const minVersion = body.minimum_version === undefined
    ? row.minimum_version : String(body.minimum_version).slice(0, 40);
  const downloadUrl = body.download_url === undefined
    ? (row.download_url || '') : String(body.download_url).slice(0, 500);
  const notesEn = body.notes_en === undefined ? row.notes_en : String(body.notes_en).slice(0, 2000);
  const notesFa = body.notes_fa === undefined ? row.notes_fa : String(body.notes_fa).slice(0, 2000);
  const releasedAt = row.released_at || (status === 'published' ? auth.iso() : null);
  db.prepare(`UPDATE releases SET status = ?, update_policy = ?, minimum_version = ?, download_url = ?,
    notes_en = ?, notes_fa = ?, released_at = ? WHERE id = ?`).run(
    status, policy, minVersion, downloadUrl, notesEn, notesFa, releasedAt, row.id);
  audit(admin.id, admin.email, 'release.update', row.id, { status, policy }, clientIp(req));
  return ok(res, {
    id: row.id, status, update_policy: policy, minimum_version: minVersion,
    download_url: downloadUrl, notes_en: notesEn, notes_fa: notesFa,
  });
});

router.delete('/admin/releases/:id', (req, res) => {
  const admin = requireAdmin(req);
  const row = db.prepare('SELECT id FROM releases WHERE id = ?').get(req.params.id);
  if (!row) throw new ApiError(404, 'release_not_found', 'No such release.');
  db.prepare('DELETE FROM releases WHERE id = ?').run(row.id);
  audit(admin.id, admin.email, 'release.delete', row.id, {}, clientIp(req));
  return ok(res, { id: row.id, deleted: true });
});

router.post('/admin/releases', (req, res) => {
  const admin = requireAdmin(req);
  const body = req.body || {};
  if (!String(body.version_name || '').trim()) throw new ApiError(400, 'invalid_version', 'Send a version name.');
  const id = auth.newId('rel');
  db.prepare(`INSERT INTO releases(id, platform, channel, version_name, version_code,
    minimum_version, update_policy, notes_en, notes_fa, status, download_url, file_size, sha256, released_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, body.platform === 'web' ? 'web' : 'android',
    ['development', 'beta', 'stable'].includes(body.channel) ? body.channel : 'stable',
    String(body.version_name).slice(0, 40), Number(body.version_code) || 1,
    String(body.minimum_version || '1.0.0').slice(0, 40),
    ['optional', 'recommended', 'required'].includes(body.update_policy) ? body.update_policy : 'optional',
    String(body.notes_en || '').slice(0, 2000), String(body.notes_fa || '').slice(0, 2000),
    body.publish ? 'published' : 'draft', String(body.download_url || '').slice(0, 500),
    body.file_size ? Number(body.file_size) : null, String(body.sha256 || '').slice(0, 128),
    body.publish ? auth.iso() : null);
  audit(admin.id, admin.email, 'release.create', id, { version: body.version_name }, clientIp(req));
  return ok(res, { id }, 201);
});

/* The files a content package carries. The derived routes are built through
   content.build so the package holds the same shape the page reads from
   /api/*; the rest are the JSON files at the repository root. */
const PACKAGE_FILES = [
  'daily', 'grammar', 'listening', 'bbc', 'wordarch', 'phrases', 'vocabulary',
  'journeys', 'travel', 'stories', 'books', 'reading', 'reading_loop', 'kids',
  'path', 'level_test', 'wordquest', 'heroquest', 'senses', 'collocations',
  'register', 'spell', 'vocab_use', 'vocab_examples', 'listen_map', 'foxes',
  'corrections',
];
const DERIVED_FILES = new Set(['grammar', 'listening', 'bbc', 'wordarch', 'phrases', 'vocabulary']);

function buildContentPackage(id) {
  const dir = path.join(config.ROOT, 'data', 'content', id);
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  let size = 0;
  for (const name of PACKAGE_FILES) {
    let text = null;
    if (DERIVED_FILES.has(name)) {
      text = content.build('/api/' + name);
    } else {
      const file = path.join(config.ROOT, name + '.json');
      if (fs.existsSync(file)) text = fs.readFileSync(file, 'utf8');
    }
    if (!text) continue;
    const file = name + '.json';
    fs.writeFileSync(path.join(dir, file), text);
    const sha256 = crypto.createHash('sha256').update(text).digest('hex');
    const bytes = Buffer.byteLength(text);
    files.push({ name: file, sha256, size: bytes });
    size += bytes;
  }
  if (!files.length) throw new ApiError(500, 'content_empty', 'No content files were found to publish.');
  const manifest = JSON.stringify({ files });
  return {
    dir: path.relative(config.ROOT, dir),
    files,
    size,
    sha256: crypto.createHash('sha256').update(manifest).digest('hex'),
    manifest,
  };
}

router.get('/admin/content/packages', (req, res) => {
  requireAdmin(req);
  const packages = db.prepare('SELECT * FROM content_packages ORDER BY version DESC').all()
    .map((row) => {
      let files = [];
      try { files = JSON.parse(row.manifest || '{}').files || []; } catch (e) { files = []; }
      return { ...row, files_count: files.length };
    });
  return ok(res, { packages });
});

router.post('/admin/content/packages', (req, res) => {
  const admin = requireAdmin(req);
  const body = req.body || {};
  const category = String(body.category || 'core').slice(0, 40);
  const version = db.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM content_packages WHERE category = ?')
    .get(category).v;
  const id = auth.newId('pkg');
  const built = buildContentPackage(id);
  db.prepare(`INSERT INTO content_packages(id, version, category, audience, size, manifest, sha256, status, storage_path, published_at)
    VALUES (?,?,?,?,?,?,?, 'published', ?, ?)`).run(
    id, version, category, ['all', 'adult', 'kids'].includes(body.audience) ? body.audience : 'all',
    built.size, built.manifest, built.sha256, built.dir, auth.iso());
  audit(admin.id, admin.email, 'content.publish', id, { category, version, files: built.files.length }, clientIp(req));
  return ok(res, { id, version, files: built.files.length, size: built.size }, 201);
});

router.get('/admin/audit-logs', (req, res) => {
  requireAdmin(req);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit)
    .map((row) => ({ ...row, meta: JSON.parse(row.meta || '{}') }));
  return ok(res, { logs });
});

router.get('/admin/admins', (req, res) => {
  requireAdmin(req);
  return ok(res, { admins: db.prepare('SELECT id, email, name, role, status, created_at FROM admins').all() });
});

/* --------------------------------------------------------- lesson access */

router.get('/admin/lessons', (req, res) => {
  requireAdmin(req);
  return ok(res, {
    sections: lessons.lessonAccess(),
    free_open_per_group: lessons.freeOpenPerGroup(),
    labels: lessons.LABELS,
    modes: lessons.MODES,
    keys: lessons.SECTIONS,
  });
});

router.put('/admin/lessons', (req, res) => {
  const admin = requireAdmin(req);
  const body = req.body || {};
  let saved;
  try {
    saved = lessons.saveLessonAccess(body.sections, body.free_open_per_group);
  } catch (err) {
    throw new ApiError(400, err.code || 'invalid_lesson_access', err.message);
  }
  audit(admin.id, admin.email, 'lessons.update', 'lesson_access', saved, clientIp(req));
  return ok(res, {
    ...saved,
    labels: lessons.LABELS,
    modes: lessons.MODES,
    keys: lessons.SECTIONS,
  });
});

router.put('/admin/lessons/:section', (req, res) => {
  const admin = requireAdmin(req);
  const section = String(req.params.section || '');
  if (!lessons.SECTIONS.includes(section)) {
    throw new ApiError(404, 'lesson_section_not_found', 'No such lesson section.');
  }
  const mode = String((req.body || {}).mode || '');
  let saved;
  try {
    saved = lessons.saveLessonAccess({ [section]: mode }, (req.body || {}).free_open_per_group);
  } catch (err) {
    throw new ApiError(400, err.code || 'invalid_lesson_access', err.message);
  }
  audit(admin.id, admin.email, 'lessons.update', section, { mode }, clientIp(req));
  return ok(res, saved);
});

/* ------------------------------------------------------------ AI gateway */

/* wrap is defined at the top of this file */

function aiPublic(cfg) {
  const key = String(cfg.api_key || '');
  return {
    enabled: !!cfg.enabled,
    base_url: cfg.base_url,
    model: cfg.model,
    endpoint: ai.endpoint(cfg.base_url),
    configured: ai.configured(cfg),
    api_key_set: !!key,
    api_key_hint: key ? `••••${key.slice(-4)}` : '',
    temperature: Number(cfg.temperature),
    input_tokens: Number(cfg.input_tokens) || ai.DEFAULT_INPUT_TOKENS,
    max_tokens: Number(cfg.max_tokens) || ai.DEFAULT_OUTPUT_TOKENS,
    timeout_ms: Number(cfg.timeout_ms),
    system_prompt: cfg.system_prompt || ai.DEFAULT_SYSTEM,
    extra_headers: cfg.extra_headers || '{}',
    updated_at: cfg.updated_at || null,
  };
}

router.get('/admin/ai', (req, res) => {
  requireAdmin(req);
  return ok(res, { ai: aiPublic(ai.settings()) });
});

router.put('/admin/ai', (req, res) => {
  const admin = requireAdmin(req);
  const body = req.body || {};
  const current = ai.settings();

  const baseUrl = String(body.base_url === undefined ? current.base_url : body.base_url).trim();
  if (baseUrl && !/^https?:\/\//i.test(baseUrl)) {
    throw new ApiError(400, 'invalid_url', 'The AI URL must start with http:// or https://.');
  }
  const model = String(body.model === undefined ? current.model : body.model).trim().slice(0, 120);
  const temperature = Number(body.temperature === undefined ? current.temperature : body.temperature);
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new ApiError(400, 'invalid_temperature', 'Temperature must be between 0 and 2.');
  }
  const inputTokens = Math.round(Number(body.input_tokens === undefined ? (current.input_tokens || ai.DEFAULT_INPUT_TOKENS) : body.input_tokens));
  if (!Number.isFinite(inputTokens) || inputTokens < 256 || inputTokens > 32000) {
    throw new ApiError(400, 'invalid_input_tokens', 'Input tokens must be between 256 and 32000.');
  }
  const maxTokens = Math.round(Number(body.max_tokens === undefined ? current.max_tokens : body.max_tokens));
  if (!Number.isFinite(maxTokens) || maxTokens < 1 || maxTokens > 32000) {
    throw new ApiError(400, 'invalid_max_tokens', 'Max tokens must be between 1 and 32000.');
  }
  const timeout = Math.round(Number(body.timeout_ms === undefined ? current.timeout_ms : body.timeout_ms));
  if (!Number.isFinite(timeout) || timeout < 1000 || timeout > 120000) {
    throw new ApiError(400, 'invalid_timeout', 'Timeout must be between 1000 and 120000 ms.');
  }
  const extraHeaders = String(body.extra_headers === undefined ? current.extra_headers : body.extra_headers || '{}').trim();
  try {
    const parsed = JSON.parse(extraHeaders || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('object');
  } catch (e) {
    throw new ApiError(400, 'invalid_headers', 'Extra headers must be a JSON object, for example {\"api-key\":\"...\"}.');
  }
  let apiKey = current.api_key;
  if (body.clear_api_key) apiKey = '';
  else if (typeof body.api_key === 'string' && body.api_key.trim()) apiKey = body.api_key.trim();
  const enabled = body.enabled === undefined ? Number(current.enabled) : (body.enabled ? 1 : 0);

  db.prepare(`UPDATE ai_settings SET enabled=?, base_url=?, model=?, api_key=?,
    temperature=?, input_tokens=?, max_tokens=?, timeout_ms=?, system_prompt=?, extra_headers=?, updated_at=?
    WHERE id=1`).run(enabled, baseUrl, model, apiKey, temperature, inputTokens, maxTokens, timeout,
    String(body.system_prompt === undefined ? current.system_prompt : body.system_prompt).slice(0, 8000),
    extraHeaders, auth.iso());
  audit(admin.id, admin.email, 'ai.update', '1',
    { enabled: !!enabled, model, endpoint: ai.endpoint(baseUrl) }, clientIp(req));
  return ok(res, { ai: aiPublic(ai.settings()) });
});

router.post('/admin/ai/test', wrap(async (req, res) => {
  const admin = requireAdmin(req);
  const cfg = ai.settings();
  if (!ai.configured(cfg)) {
    throw new ApiError(400, 'not_configured', 'Enable the gateway and set the URL and the model first.');
  }
  const message = String((req.body || {}).message || 'Say hello to a learner in one short sentence.').slice(0, 500);
  try {
    const result = await ai.chat(message);
    audit(admin.id, admin.email, 'ai.test', '1', { model: result.model, ms: result.ms }, clientIp(req));
    return ok(res, { reply: result.reply, model: result.model, usage: result.usage, ms: result.ms });
  } catch (err) {
    throw new ApiError(502, 'gateway_error', err.message);
  }
}));

/* Protected Knowledge Base management endpoints for RAG. */
router.get('/admin/knowledge/status', (req, res) => {
  requireAdmin(req);
  return ok(res, rag.status());
});

router.post('/admin/knowledge/ingest', wrap(async (req, res) => {
  const admin = requireAdmin(req);
  const body = req.body || {};
  const force = body.force === true || body.mode === 'full';
  try {
    const result = await rag.ingest({ force, mode: force ? 'full' : 'incremental' });
    audit(admin.id, admin.email, 'knowledge.ingest', '', {
      mode: result.mode, indexed: result.documents_indexed,
      skipped: result.documents_skipped, failed: result.documents_failed,
    }, clientIp(req));
    return ok(res, { result, status: rag.status() });
  } catch (err) {
    throw new ApiError(502, 'ingest_failed', err.message);
  }
}));

router.post('/admin/knowledge/reindex', wrap(async (req, res) => {
  const admin = requireAdmin(req);
  try {
    const result = await rag.reindex({});
    audit(admin.id, admin.email, 'knowledge.reindex', '', {
      indexed: result.documents_indexed, failed: result.documents_failed,
    }, clientIp(req));
    return ok(res, { result, status: rag.status() });
  } catch (err) {
    throw new ApiError(502, 'reindex_failed', err.message);
  }
}));

router.get('/admin/knowledge/search', wrap(async (req, res) => {
  requireAdmin(req);
  const q = String(req.query.q || '').trim();
  if (!q) throw new ApiError(400, 'missing_query', 'Enter a search question.');
  const filters = {
    document_id: req.query.document_id,
    category: req.query.category,
    feature_id: req.query.feature_id,
    implementation_status: req.query.implementation_status,
  };
  const result = await rag.search(q, {
    filters,
    topK: req.query.top_k ? Number(req.query.top_k) : undefined,
  });
  return ok(res, {
    status: result.status,
    query: result.query,
    filters: result.filters,
    results: result.results,
    context: result.context,
    context_tokens: result.context_tokens,
    timings: result.timings,
    degraded: result.degraded,
    errors: result.errors,
  });
}));

/* Explicit confirmation for Agent write operations. Bound to the signed-in
   user and the exact pending confirmation id; approval runs the write once. */
router.post('/agent/confirm', (req, res, next) => {
  try {
    const user = requireUser(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const id = String(body.id || '').trim();
    const decision = String(body.decision || '').trim().toLowerCase();
    if (!id) throw new ApiError(400, 'missing_confirmation', 'A confirmation id is required.');
    if (!['approve', 'cancel', 'yes', 'no'].includes(decision)) {
      throw new ApiError(400, 'invalid_decision', 'Decision must be approve or cancel.');
    }
    const requestId = rag.newRequestId('agent');
    let result;
    try {
      result = agent.confirm.resolveConfirmation(user, id, decision, {
        requestId, userId: user.id,
        deviceId: String(req.headers['x-fluentify-device'] || '').slice(0, 80),
      });
    } catch (err) {
      const status = {
        confirmation_not_found: 404, confirmation_expired: 410,
        confirmation_already_resolved: 409, confirmation_invalid: 400,
        auth_required: 401, unsupported_for_audience: 403,
      }[err && err.code];
      if (status) throw new ApiError(status, err.code, err.message);
      throw err;
    }
    return ok(res, { reply: result.reply, actions: result.actions || [], status: result.status });
  } catch (err) {
    return next(err);
  }
});

/* Learner feedback on chat answers, newest first, for prompt tuning. */
router.get('/admin/ai/feedback', (req, res) => {
  requireAdmin(req);
  const rows = db.prepare(`SELECT id, device_id, roleplay, question, reply, label, created_at
    FROM chat_feedback ORDER BY id DESC LIMIT 100`).all();
  return ok(res, { feedback: rows });
});

router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ApiError) {
    return res.status(err.status).json({ ok: false, error: { code: err.code, message: err.message } });
  }
  console.error('[api]', err);
  return res.status(500).json({ ok: false, error: { code: 'server_error', message: 'The server could not complete that request.' } });
});

module.exports = { router, ApiError };
