'use strict';

/* Publish the newest Android release from release.json into the releases
   table. The GitHub workflow writes this file after it builds, signs and
   uploads the APK, so a plain `git pull origin main` brings the new app
   version and download link to the server. */

const fs = require('fs');
const path = require('path');
const config = require('./config');
const { db } = require('./db');

const file = path.join(config.ROOT, 'release.json');
let lastSignature = '';

function fingerprint() {
  try {
    const stat = fs.statSync(file);
    return stat.mtimeMs + ':' + stat.size;
  } catch (e) {
    return '';
  }
}

function publishFromMetadata(force = false) {
  const signature = fingerprint();
  if (!signature) {
    lastSignature = '';
    return null;
  }
  if (!force && signature === lastSignature) return null;
  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
  if (!meta || !String(meta.version_name || '').trim()) return null;
  const code = Math.max(0, Math.trunc(Number(meta.version_code) || 0));
  if (!code) return null;
  const platform = meta.platform === 'web' ? 'web' : 'android';
  const channel = ['development', 'beta', 'stable'].includes(meta.channel)
    ? meta.channel : 'stable';
  const policy = ['optional', 'recommended', 'required'].includes(meta.update_policy)
    ? meta.update_policy : 'recommended';
  const versionName = String(meta.version_name).trim().slice(0, 40);
  const minimum = String(meta.minimum_version || '1.0.0').slice(0, 40);
  const downloadUrl = String(meta.download_url || '').slice(0, 500);
  const sha256 = String(meta.sha256 || '').slice(0, 128);
  const fileSize = meta.file_size ? Number(meta.file_size) || null : null;
  const notesEn = String(meta.notes_en || '').slice(0, 2000);
  const notesFa = String(meta.notes_fa || '').slice(0, 2000);
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM releases WHERE platform = ? AND version_code = ?')
    .get(platform, code);
  let id;
  if (existing) {
    id = existing.id;
    db.prepare(`UPDATE releases SET channel = ?, version_name = ?, minimum_version = ?,
      update_policy = ?, notes_en = ?, notes_fa = ?, status = 'published',
      download_url = ?, file_size = ?, sha256 = ?, released_at = COALESCE(released_at, ?)
      WHERE id = ?`).run(channel, versionName, minimum, policy, notesEn, notesFa,
      downloadUrl, fileSize, sha256, now, id);
  } else {
    id = `rel_${platform}_${code}`;
    db.prepare(`INSERT OR REPLACE INTO releases(id, platform, channel, version_name,
      version_code, minimum_version, update_policy, notes_en, notes_fa, status,
      download_url, file_size, sha256, released_at)
      VALUES (?,?,?,?,?,?,?,?,?, 'published', ?,?,?,?)`).run(
      id, platform, channel, versionName, code, minimum, policy,
      notesEn, notesFa, downloadUrl, fileSize, sha256, now);
  }
  lastSignature = signature;
  return {
    id, platform, version_name: versionName, version_code: code,
    download_url: downloadUrl,
  };
}

module.exports = { publishFromMetadata };
