'use strict';

/* One AI gateway for the whole app.

   The address, the model and the key live in SQLite and are set in the admin
   panel. The browser and the APK never see the key: every learner's chat is
   sent from this server to the gateway. When the gateway is off, slow or
   failing, the local tutor answers instead. */

const { db } = require('./db');

const DEFAULT_SYSTEM = [
  'You are Fluentify, a friendly English tutor for Persian speakers.',
  'Answer in simple English. Add a short Persian translation when it helps.',
  'Keep answers under 120 words. Correct mistakes gently and give one example.',
].join(' ');

function settings() {
  const row = db.prepare('SELECT * FROM ai_settings WHERE id = 1').get();
  return row || {
    enabled: 0, base_url: '', model: '', api_key: '', temperature: 0.7,
    // 12 s default: a normal gateway answer lands in 1-4 s. The old 30 s
    // default made learners stare at a spinner before the local tutor
    // fallback. Admins can still raise it in the AI tab (max 120 s).
    max_tokens: 512, timeout_ms: 12000, system_prompt: '', extra_headers: '{}',
  };
}

/* Accepts a base such as https://api.openai.com/v1, a full
   .../chat/completions URL, or a gateway root. */
function endpoint(base) {
  const value = String(base || '').trim().replace(/\/+$/, '');
  if (!value) return '';
  if (/\/chat\/completions$/i.test(value)) return value;
  return `${value}/chat/completions`;
}

function headers(cfg) {
  const out = { 'Content-Type': 'application/json' };
  let extra = {};
  try {
    extra = JSON.parse(cfg.extra_headers || '{}');
  } catch (e) {
    extra = {};
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && value !== null) out[key] = String(value);
  }
  const hasAuth = Object.keys(out).some((key) => {
    const name = key.toLowerCase();
    return name === 'authorization' || name === 'api-key' || name === 'x-api-key';
  });
  if (cfg.api_key && !hasAuth) out.Authorization = `Bearer ${cfg.api_key}`;
  return out;
}

function configured(cfg = settings()) {
  return !!(cfg.enabled && cfg.base_url && cfg.model);
}

/* One request to the gateway. Resolves to {reply, model, usage, ms}; throws an
   Error with a safe message on a network or API failure. */
async function complete(messages, options = {}) {
  const cfg = options.cfg || settings();
  if (!configured(cfg)) {
    throw new Error('The AI gateway is not configured. Set the URL and the model in the admin panel.');
  }
  const url = endpoint(cfg.base_url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(cfg.timeout_ms) || 30000);
  const started = Date.now();
  try {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: headers(cfg),
        body: JSON.stringify({
          model: cfg.model,
          messages,
          temperature: Number(cfg.temperature),
          max_tokens: options.maxTokens || Number(cfg.max_tokens) || 512,
          stream: false,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      const reason = (err && err.cause && (err.cause.code || err.cause.message)) || err.message;
      throw new Error(`Could not reach the AI gateway at ${url} (${reason}).`);
    }
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch (e) {
      data = null;
    }
    if (!response.ok) {
      const detail = (data && (data.error?.message || data.message)) || text.slice(0, 200) || response.statusText;
      throw new Error(`The AI gateway answered ${response.status}: ${detail}`);
    }
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) {
      throw new Error('The AI gateway sent no answer.');
    }
    return {
      reply: reply.trim(),
      model: data.model || cfg.model,
      usage: data.usage || null,
      ms: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function chat(message) {
  const cfg = settings();
  return complete([
    { role: 'system', content: cfg.system_prompt || DEFAULT_SYSTEM },
    { role: 'user', content: String(message) },
  ], { cfg });
}

module.exports = { settings, configured, endpoint, complete, chat, DEFAULT_SYSTEM };
