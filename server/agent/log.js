'use strict';

/* Structured Agent logs. No API keys, tokens, passwords, raw prompts, or full
   conversations are logged. Tool arguments are represented by a short hash. */
const crypto = require('crypto');

function logAgent(event, fields = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(fields || {})) {
    if (value === undefined || value === null) continue;
    if (['api_key', 'authorization', 'token', 'password', 'cookie', 'args', 'messages', 'prompt'].includes(key)) continue;
    if (typeof value === 'string') safe[key] = value.slice(0, 400);
    else if (typeof value === 'number' || typeof value === 'boolean') safe[key] = value;
    else safe[key] = String(value).slice(0, 200);
  }
  try {
    console.log('[agent]', JSON.stringify(Object.assign({ ts: new Date().toISOString() }, safe)));
  } catch (e) { /* logging must never break a request */ }
}

function hashValue(value) {
  return crypto.createHash('sha256').update(String(value == null ? '' : value)).digest('hex').slice(0, 16);
}

function userHash(user) {
  return user && user.id ? hashValue('user:' + user.id) : '';
}

module.exports = { logAgent, hashValue, userHash };
