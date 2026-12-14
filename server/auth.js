'use strict';

/* Passwords, tokens and sessions. The server is the only place a password is
   checked. Access tokens are opaque random strings; only their SHA-256 hash is
   stored, so a copied database does not hand out sessions. */

const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const config = require('./config');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

/* Async form of the same check, with the same parameters (scrypt,
   64-byte key, hex salt). It runs on libuv's thread pool, so a login no
   longer blocks every other request for ~50 ms. The synchronous form
   stays for seed/first-run use only. */
async function hashPasswordAsync(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scrypt(String(password), salt, 64)).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

async function verifyPasswordAsync(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored || '').split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const test = await scrypt(String(password), salt, 64);
    const known = Buffer.from(hash, 'hex');
    return known.length === test.length && crypto.timingSafeEqual(known, test);
  } catch (e) {
    return false;
  }
}

function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored || '').split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const test = crypto.scryptSync(String(password), salt, 64);
    const known = Buffer.from(hash, 'hex');
    return known.length === test.length && crypto.timingSafeEqual(known, test);
  } catch (e) {
    return false;
  }
}

const token = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const digest = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');
const newId = (prefix) => `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
const iso = (date = new Date()) => date.toISOString();
const plus = (seconds) => iso(new Date(Date.now() + seconds * 1000));

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id, username: row.username, name: row.name, email: row.email,
    age: row.age, audience: row.audience, status: row.status,
    email_verified: !!row.email_verified, created_at: row.created_at,
  };
}

/* Create the row that a bearer token points at. */
function issue(db, { userId = null, adminId = null, device = {}, ip = '' }) {
  const access = token(32);
  const refresh = token(48);
  const id = newId('s');
  db.prepare(`INSERT INTO sessions
    (id, user_id, admin_id, access_hash, refresh_hash, device_id, device_label,
     platform, ip, user_agent, expires_at, refresh_expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, userId, adminId, digest(access), digest(refresh),
    String(device.id || '').slice(0, 64), String(device.label || '').slice(0, 80),
    String(device.platform || 'web').slice(0, 20), String(ip || '').slice(0, 64),
    String(device.user_agent || '').slice(0, 300),
    plus(config.ACCESS_TTL), plus(config.REFRESH_TTL));
  return { id, access, refresh, expiresIn: config.ACCESS_TTL };
}

function userForAccess(db, access) {
  if (!access) return null;
  const row = db.prepare(`SELECT s.id AS session_id, s.expires_at, s.revoked_at, u.*
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.access_hash = ?`).get(digest(access));
  if (!row || row.revoked_at) return null;
  if (row.expires_at < iso()) return null;
  if (row.status && (row.status === 'disabled' || row.status === 'deleted')) return null;
  return row;
}

function adminForAccess(db, access) {
  if (!access) return null;
  const row = db.prepare(`SELECT s.id AS session_id, s.expires_at, s.revoked_at, a.*
    FROM sessions s JOIN admins a ON a.id = s.admin_id
    WHERE s.access_hash = ?`).get(digest(access));
  if (!row || row.revoked_at || row.expires_at < iso()) return null;
  if (row.status && row.status !== 'active') return null;
  return row;
}

function rotate(db, refreshToken, ip = '') {
  const row = db.prepare('SELECT * FROM sessions WHERE refresh_hash = ?').get(digest(refreshToken || ''));
  if (!row || row.revoked_at) return null;
  if (row.refresh_expires_at < iso()) return null;
  const access = token(32);
  const refresh = token(48);
  db.prepare(`UPDATE sessions SET access_hash=?, refresh_hash=?, expires_at=?,
    refresh_expires_at=?, last_seen_at=?, ip=? WHERE id=?`).run(
    digest(access), digest(refresh), plus(config.ACCESS_TTL),
    plus(config.REFRESH_TTL), iso(), String(ip || '').slice(0, 64), row.id);
  return { session: row, access, refresh, expiresIn: config.ACCESS_TTL };
}

function revoke(db, refreshToken) {
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE refresh_hash = ?')
    .run(iso(), digest(refreshToken || ''));
}

function revokeAllForUser(db, userId) {
  const info = db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(iso(), userId);
  return info.changes;
}

function devices(db, userId, currentSessionId) {
  return db.prepare(`SELECT id, device_label, platform, ip, created_at, last_seen_at
    FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC`)
    .all(userId)
    .map((row) => ({ ...row, current: row.id === currentSessionId }));
}

module.exports = {
  hashPassword, hashPasswordAsync, verifyPassword, verifyPasswordAsync, token, digest, newId, iso, plus, publicUser,
  issue, userForAccess, adminForAccess, rotate, revoke, revokeAllForUser, devices,
};
