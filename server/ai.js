'use strict';

/* One AI gateway for the whole app.

   The address, the model and the key live in SQLite and are set in the admin
   panel. The browser and the APK never see the key: every learner's chat is
   sent from this server to the gateway. When the gateway is off, slow or
   failing, the local tutor answers instead. */

const OpenAI = require('openai');
const { db } = require('./db');

const DEFAULT_SYSTEM = [
  'You are Fluentify, a friendly English tutor for Persian speakers.',
  'Answer in simple English. Add a short Persian translation when it helps.',
  'Keep answers under 120 words. Correct mistakes gently and give one example.',
].join(' ');

/* The gateway is shared by every learner. Keep the prompt plus the newest
   message inside 4000 input tokens and ask for at most 2000 output tokens. */
const DEFAULT_INPUT_TOKENS = 4000;
const DEFAULT_OUTPUT_TOKENS = 2000;

function estimateTokens(text) {
  return Math.ceil(String(text || '').length / 4);
}

/* Trim a message list to the input budget. The system prompt is kept first
   (cut if it alone is too large), then the newest turns are kept and older
   history is dropped. The newest user message is always present. */
function fitMessages(messages, budget) {
  const list = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === 'system' || m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({ role: m.role, content: String(m.content == null ? '' : m.content) }));
  const maxChars = Math.max(400, (Number(budget) || DEFAULT_INPUT_TOKENS) * 4);
  const system = list.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n').trim();
  const dialog = list.filter((m) => m.role !== 'system');

  let remaining = maxChars;
  let sysText = '';
  if (system) {
    /* Leave at least half of the budget for the conversation when the system
       prompt is oversized, and keep a very short prompt whole. */
    const limit = Math.min(system.length, Math.max(200, Math.floor(maxChars * 0.5)));
    sysText = system.slice(0, limit);
    remaining -= sysText.length;
  }

  const kept = [];
  for (let i = dialog.length - 1; i >= 0; i -= 1) {
    const item = dialog[i];
    let content = item.content;
    if (content.length > remaining) content = content.slice(0, Math.max(0, remaining));
    if (!content && kept.length) break;
    kept.unshift({ role: item.role, content });
    remaining -= content.length;
    if (remaining <= 0) break;
  }

  const out = [];
  if (sysText) out.push({ role: 'system', content: sysText });
  out.push(...kept);
  return out;
}

/* A deployment can set the gateway in the environment (or in the local .env
   file loaded by config.js) instead of the admin panel. Environment settings
   win when all three values are present, so the deployment keeps its router
   even if an old gateway is still enabled in the admin panel. */
function envSettings() {
  const base = String(process.env.ARVAN_AI_ENDPOINT || process.env.AI_BASE_URL ||
    process.env.OPENAI_BASE_URL || '').trim();
  const key = String(process.env.ARVAN_AI_API_KEY || process.env.AI_API_KEY ||
    process.env.OPENAI_API_KEY || '').trim();
  const model = String(process.env.ARVAN_AI_MODEL || process.env.AI_MODEL ||
    process.env.OPENAI_MODEL || '').trim();
  if (!base || !key || !model) return null;
  const out = { enabled: 1, base_url: base, model: model, api_key: key };
  const timeout = Number(process.env.AI_TIMEOUT_MS);
  if (Number.isFinite(timeout) && timeout >= 1000) {
    out.timeout_ms = Math.min(120000, Math.round(timeout));
  }
  return out;
}

function settings() {
  const row = db.prepare('SELECT * FROM ai_settings WHERE id = 1').get();
  const defaults = row || {
    enabled: 0, base_url: '', model: '', api_key: '', temperature: 0.7,
    // 12 s default: a normal gateway answer lands in 1-4 s. The old 30 s
    // default made learners stare at a spinner before the local tutor
    // fallback. Admins can still raise it in the AI tab (max 120 s).
    input_tokens: DEFAULT_INPUT_TOKENS, max_tokens: DEFAULT_OUTPUT_TOKENS,
    timeout_ms: 12000, system_prompt: '', extra_headers: '{}',
  };
  const env = envSettings();
  if (env) return Object.assign({}, defaults, env);
  return defaults;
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

/* One request to the gateway through the OpenAI Node.js SDK. Resolves to
   {reply, model, usage, ms}; throws an Error with a safe message on a network
   or API failure. */
async function complete(messages, options = {}) {
  const cfg = options.cfg || settings();
  if (!configured(cfg)) {
    throw new Error('The AI gateway is not configured. Set the URL and the model in the admin panel.');
  }
  const url = endpoint(cfg.base_url);
  const baseURL = String(cfg.base_url || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
  const timeout = Number(cfg.timeout_ms) || 30000;
  const fitted = fitMessages(messages, Number(cfg.input_tokens) || DEFAULT_INPUT_TOKENS);
  const started = Date.now();

  let extra = {};
  try {
    extra = JSON.parse(cfg.extra_headers || '{}');
  } catch (e) {
    extra = {};
  }
  const defaultHeaders = {};
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && value !== null) defaultHeaders[key] = String(value);
  }

  const client = new OpenAI({
    baseURL: baseURL,
    apiKey: cfg.api_key || 'unused',
    timeout: timeout,
    maxRetries: 0,
    defaultHeaders: defaultHeaders,
  });

  try {
    const data = await client.chat.completions.create({
      model: cfg.model,
      messages: fitted,
      temperature: Number(cfg.temperature),
      max_tokens: Math.min(32000, options.maxTokens || Number(cfg.max_tokens) || DEFAULT_OUTPUT_TOKENS),
      stream: false,
    });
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
  } catch (err) {
    if (err instanceof OpenAI.APIError && err.status) {
      throw new Error(`The AI gateway answered ${err.status}: ${err.message}`);
    }
    const reason = (err && err.cause && (err.cause.code || err.cause.message)) || err.message;
    throw new Error(`Could not reach the AI gateway at ${url} (${reason}).`);
  }
}

async function chat(message) {
  const cfg = settings();
  return complete([
    { role: 'system', content: cfg.system_prompt || DEFAULT_SYSTEM },
    { role: 'user', content: String(message) },
  ], { cfg });
}

module.exports = {
  settings, configured, endpoint, complete, chat, fitMessages, estimateTokens,
  DEFAULT_SYSTEM, DEFAULT_INPUT_TOKENS, DEFAULT_OUTPUT_TOKENS,
};
