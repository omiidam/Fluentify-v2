'use strict';

/* Single execution path for model-requested tools: validate arguments,
   authorize against the authenticated context, run with a timeout, and log
   only safe metadata. Read tools return data; write tools return a pending
   confirmation until the user explicitly approves it. */

const { getTool, validateArgs } = require('./registry');
const { createOrReusePending } = require('../confirm');
const { writeToolLog, argsHashOf } = require('../tool-log');
const { logAgent } = require('../log');

const ROUND_LIMIT = 8;

function toolTimeoutMs() {
  const n = Number(process.env.AGENT_TOOL_TIMEOUT_MS);
  if (Number.isFinite(n) && n >= 100 && n <= 60000) return Math.round(n);
  return 5000;
}

function safeMessage(code, err) {
  const known = new Set(['invalid_arguments', 'unknown_tool', 'auth_required', 'unsupported_for_audience',
    'not_found', 'unsupported_category', 'unknown_destination', 'route_not_allowed_for_audience', 'tool_timeout']);
  if (known.has(code) && err && err.message) return String(err.message).slice(0, 240);
  return 'The operation could not be completed.';
}

function withTimeout(promise, ms, code) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const e = new Error('The operation timed out.');
      e.code = code || 'tool_timeout';
      reject(e);
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
    Promise.resolve(promise).then((value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }, (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}

function parseRawArgs(rawArgs) {
  if (rawArgs == null || rawArgs === '') return { ok: true, args: {} };
  if (typeof rawArgs === 'string') {
    try {
      const parsed = JSON.parse(rawArgs);
      return { ok: true, args: parsed };
    } catch (e) {
      return { ok: false, error: 'Tool arguments are not valid JSON.' };
    }
  }
  if (typeof rawArgs === 'object' && !Array.isArray(rawArgs)) return { ok: true, args: rawArgs };
  return { ok: false, error: 'Tool arguments must be a JSON object.' };
}

async function executeTool(name, rawArgs, ctx = {}) {
  const started = Date.now();
  const requestId = ctx.requestId || '';
  const user = ctx.user || null;
  const toolName = String(name || '').slice(0, 80);
  const tool = getTool(toolName);
  const baseLog = { request_id: requestId, user, tool: toolName, category: tool ? tool.category : 'unknown' };

  if (!tool) {
    writeToolLog(Object.assign({}, baseLog, { status: 'error', error_code: 'unknown_tool', duration_ms: Date.now() - started }));
    return {
      ok: false, status: 'error',
      result: { ok: false, error: { code: 'unknown_tool', message: 'That operation is not supported.' } },
    };
  }

  const parsed = parseRawArgs(rawArgs);
  if (!parsed.ok) {
    writeToolLog(Object.assign({}, baseLog, { status: 'rejected', error_code: 'invalid_arguments', duration_ms: Date.now() - started }));
    return {
      ok: false, status: 'rejected',
      result: { ok: false, error: { code: 'invalid_arguments', message: parsed.error } },
    };
  }
  const args = parsed.args;
  const checked = validateArgs(tool, args);
  if (!checked.ok) {
    writeToolLog(Object.assign({}, baseLog, {
      status: 'rejected', error_code: 'invalid_arguments', duration_ms: Date.now() - started,
      args_hash: argsHashOf(toolName, args),
    }));
    return {
      ok: false, status: 'rejected',
      result: { ok: false, error: { code: 'invalid_arguments', message: checked.error } },
    };
  }

  if (tool.requiresAuth && !user) {
    writeToolLog(Object.assign({}, baseLog, {
      status: 'unauthorized', error_code: 'auth_required', duration_ms: Date.now() - started,
      args_hash: argsHashOf(toolName, checked.args),
    }));
    return {
      ok: false, status: 'unauthorized',
      result: { ok: false, error: { code: 'auth_required', message: 'Please sign in to access your Fluentify account.' } },
    };
  }
  if (Array.isArray(tool.audience) && tool.audience.length) {
    const audience = user && user.audience === 'kids' ? 'kids' : 'adult';
    if (!tool.audience.includes(audience)) {
      const message = audience === 'kids'
        ? 'This operation is not available in the Kids experience.'
        : 'This operation is only available for Kids accounts.';
      writeToolLog(Object.assign({}, baseLog, {
        status: 'rejected', error_code: 'unsupported_for_audience', duration_ms: Date.now() - started,
        args_hash: argsHashOf(toolName, checked.args),
      }));
      return {
        ok: false, status: 'rejected',
        result: { ok: false, error: { code: 'unsupported_for_audience', message } },
      };
    }
  }

  const argsHash = argsHashOf(toolName, checked.args);

  if (tool.requiresConfirmation) {
    try {
      const summary = typeof tool.summary === 'function' ? tool.summary(checked.args) : 'Confirm this change.';
      const pending = createOrReusePending(user, tool, checked.args, summary, ctx);
      writeToolLog(Object.assign({}, baseLog, {
        status: 'confirmation_required', error_code: '', duration_ms: Date.now() - started,
        args_hash: argsHash, result_chars: JSON.stringify(pending.summary || '').length,
      }));
      return {
        ok: true, status: 'confirmation_required',
        result: {
          ok: true, status: 'confirmation_required', confirmation_required: true,
          summary: pending.summary, expires_at: pending.expires_at,
          message: 'Nothing has been changed yet. The user must explicitly confirm or cancel this exact change.',
        },
        action: { type: 'confirm', id: pending.id, summary: pending.summary, expires_at: pending.expires_at },
      };
    } catch (e) {
      const code = e && e.code === 'auth_required' ? 'auth_required' : 'confirmation_failed';
      writeToolLog(Object.assign({}, baseLog, { status: 'error', error_code: code, duration_ms: Date.now() - started, args_hash: argsHash }));
      return {
        ok: false, status: 'error',
        result: { ok: false, error: { code, message: code === 'auth_required' ? 'Please sign in to confirm this change.' : 'The confirmation could not be created.' } },
      };
    }
  }

  try {
    const result = await withTimeout(
      Promise.resolve().then(() => tool.handler(checked.args, ctx)),
      toolTimeoutMs(), 'tool_timeout',
    );
    const action = result && typeof result === 'object' && result.action ? result.action : null;
    writeToolLog(Object.assign({}, baseLog, {
      status: 'ok', error_code: '', duration_ms: Date.now() - started,
      args_hash: argsHash, result_chars: JSON.stringify(result == null ? null : result).length,
    }));
    return { ok: true, status: 'ok', result: result == null ? {} : result, action };
  } catch (e) {
    const code = e && typeof e.code === 'string' && e.code !== 'SQLITE_ERROR' && e.code !== 'SQLITE_CONSTRAINT'
      ? e.code : (e && e.code === 'tool_timeout' ? 'tool_timeout' : 'tool_failed');
    const message = safeMessage(code, e);
    writeToolLog(Object.assign({}, baseLog, {
      status: 'error', error_code: code, duration_ms: Date.now() - started,
      args_hash: argsHash, result_chars: 0,
    }));
    logAgent('tool_error', { request_id: requestId, tool: toolName, category: tool.category, error_code: code });
    return {
      ok: false, status: 'error',
      result: { ok: false, error: { code, message } },
    };
  }
}

module.exports = { executeTool, withTimeout, toolTimeoutMs, parseRawArgs, ROUND_LIMIT };
