'use strict';

const { db } = require('../db');
const { logAgent, hashValue, userHash } = require('./log');

function writeToolLog(entry = {}) {
  const user = entry.user || null;
  const duration = Math.max(0, Math.round(Number(entry.duration_ms) || 0));
  const argsHash = entry.args_hash || '';
  try {
    db.prepare(`INSERT INTO agent_tool_logs
      (request_id, user_hash, tool_name, category, status, error_code, duration_ms, args_hash, result_chars)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
      String(entry.request_id || '').slice(0, 80), userHash(user), String(entry.tool || '').slice(0, 80),
      String(entry.category || '').slice(0, 40), String(entry.status || '').slice(0, 40),
      String(entry.error_code || '').slice(0, 60), duration, argsHash,
      Math.max(0, Number(entry.result_chars) || 0),
    );
  } catch (e) { /* audit table failures must not break a tool result */ }
  logAgent('tool', {
    request_id: entry.request_id || '', user: userHash(user) || undefined, tool: entry.tool,
    category: entry.category, status: entry.status, error_code: entry.error_code || undefined,
    duration_ms: duration, args_hash: argsHash || undefined, result_chars: Number(entry.result_chars) || 0,
  });
}

function argsHashOf(name, args) {
  let text = '';
  try { text = JSON.stringify(args && typeof args === 'object' ? args : {}); } catch (e) { text = '{}'; }
  return hashValue(String(name || '') + ':' + text);
}

module.exports = { writeToolLog, argsHashOf };
