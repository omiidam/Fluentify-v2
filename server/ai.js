'use strict';

/* One AI gateway for the whole app.

   The address, the model and the key live in SQLite and are set in the admin
   panel. The browser and the APK never see the key: every learner's chat is
   sent from this server to the gateway. When the gateway is off, slow or
   failing, the local tutor answers instead. */

const OpenAI = require('openai');
const { db } = require('./db');

const DEFAULT_SYSTEM = [
  'You are Fluenty, a friendly English tutor for Persian speakers.',
  'Answer in simple English. Add a short Persian translation when it helps.',
  'Keep answers under 120 words. Correct mistakes gently and give one example.',
].join(' ');

/* Real-life simulations the tutor can run. The id is what the page sends in
   the learner context; the role and the opening line stay here so the prompt
   and the offline fallback cannot disagree. */
const ROLEPLAYS = {
  interview: {
    en: 'Job interview', fa: 'مصاحبهٔ شغلی',
    role: 'the interviewer in a job interview',
    opener: 'Good morning. Thanks for coming in. Tell me a little about yourself.',
    script: [
      'Why do you want this job?',
      'What is your biggest strength at work?',
      'Tell me about a problem you solved at work.',
      'Where do you see yourself in three years?',
      'Do you have any questions for me?',
    ],
  },
  restaurant: {
    en: 'At a restaurant', fa: 'در رستوران',
    role: 'a waiter taking an order at a restaurant',
    opener: 'Good evening. Welcome to our restaurant. Are you ready to order?',
    script: [
      'What would you like to drink?',
      'How would you like your food cooked?',
      'Would you like anything else with that?',
      'Can I get you anything for dessert?',
      'Here is your bill. How would you like to pay?',
    ],
  },
  travel: {
    en: 'Hotel check-in', fa: 'پذیرش هتل',
    role: 'a hotel receptionist at check-in',
    opener: 'Good afternoon. Welcome to our hotel. Do you have a reservation?',
    script: [
      'How many nights will you stay?',
      'May I see your passport, please?',
      'Would you like a room with a city view?',
      'Breakfast is from seven to ten. Is that okay?',
      'Here is your key card. Enjoy your stay!',
    ],
  },
  shopping: {
    en: 'In a shop', fa: 'در فروشگاه',
    role: 'a shop assistant helping a customer',
    opener: 'Hello! Can I help you find something?',
    script: [
      'What size are you looking for?',
      'What colour do you prefer?',
      'Would you like to try it on?',
      'It looks good on you. How is the fit?',
      'Would you like to pay by card or cash?',
    ],
  },
  meeting: {
    en: 'Workplace meeting', fa: 'جلسهٔ کاری',
    role: 'a colleague in a short team meeting',
    opener: 'Thanks for joining the meeting. Could you give us a quick update on your work?',
    script: [
      'What is the next step for your team?',
      'Do you need help with anything?',
      'What deadline should we write down?',
      'Can you share that with the team by Friday?',
      'Thank you. Anything else before we finish?',
    ],
  },
  friends: {
    en: 'Making a new friend', fa: 'آشنایی با یک دوست تازه',
    role: 'a friendly person meeting a new neighbour',
    opener: 'Hi! I am new in this building. What is your name?',
    script: [
      'Where are you from?',
      'What do you do in your free time?',
      'Do you like living here?',
      'What kind of music do you like?',
      'Nice to meet you. See you around!',
    ],
  },
};

const LEVELS = ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/* How the tutor should speak at each band. The level is the measured band from
   the level check; a learner with no check gets the gentle default. */
function levelGuide(band) {
  const level = String(band || '').toUpperCase();
  if (level === 'PRE' || level === 'A1') {
    return 'The learner is a beginner (A1). Use very short sentences and the 500 most common English words. Add a Persian translation for every new word.';
  }
  if (level === 'A2') {
    return 'The learner is elementary (A2). Use short, simple sentences and common words. Add a short Persian meaning for difficult words.';
  }
  if (level === 'B1' || level === 'B2') {
    return 'The learner is intermediate (B1-B2). Use clear natural English. Add Persian only for an unusual word or idiom.';
  }
  if (level === 'C1' || level === 'C2') {
    return 'The learner is advanced (C1-C2). Use natural, idiomatic English. Do not translate unless asked.';
  }
  return 'The learner has not taken the level check. Use simple English and short sentences, and translate a word to Persian when it helps.';
}

/* A tutor that knows this learner. The admin prompt is the base; the facts
   about the learner are appended so a saved admin prompt never erases them. */
function learnerSystem(learner, base) {
  const l = (learner && typeof learner === 'object') ? learner : {};
  const parts = [String(base || DEFAULT_SYSTEM).trim()];
  const level = LEVELS.indexOf(String(l.level || '').toUpperCase()) >= 0
    ? String(l.level).toUpperCase() : '';
  parts.push(levelGuide(level));
  if (l.goal) parts.push('The learner\'s goal is: ' + String(l.goal).slice(0, 80) + '.');
  if (l.weak) parts.push('Their weakest measured skill is ' + String(l.weak).slice(0, 40) + '. Give extra practice on it when it fits.');
  if (l.skills && typeof l.skills === 'object') {
    const rows = Object.entries(l.skills).slice(0, 6)
      .map(([k, v]) => String(k).slice(0, 20) + ': ' + String(v).slice(0, 8));
    if (rows.length) parts.push('Measured skill bands: ' + rows.join(', ') + '.');
  }
  const mistakes = Array.isArray(l.mistakes)
    ? l.mistakes.map((m) => String(m || '').slice(0, 80)).filter(Boolean).slice(0, 6) : [];
  if (mistakes.length) {
    parts.push('Mistakes this learner repeats: ' + mistakes.join('; ') + '. Watch for these and correct them gently when they appear.');
  }
  const corrections = Array.isArray(l.corrections)
    ? l.corrections.map((m) => String(m || '').slice(0, 80)).filter(Boolean).slice(0, 6) : [];
  if (corrections.length) {
    parts.push('Recent spelling/grammar slips saved for this learner: ' + corrections.join('; ') + '. Reuse one in a short, kind check when it fits.');
  }
  if (l.target) parts.push('Their target level is ' + String(l.target).slice(0, 4) + '. Praise clear progress toward it.');
  const words = Array.isArray(l.words)
    ? l.words.map((w) => String(w || '').slice(0, 40)).filter(Boolean).slice(0, 16) : [];
  if (words.length) {
    parts.push('Words this learner already knows: ' + words.join(', ') + '. Reuse them naturally instead of switching to harder synonyms.');
  }
  parts.push(words.length
    ? 'Introduce one new useful English word this turn, in **bold** with a short Persian meaning in parentheses.'
    : 'Introduce one useful new English word this turn, in **bold** with a short Persian meaning in parentheses, so the learner builds a word list.');
  const review = Array.isArray(l.review) ? l.review.slice(0, 4) : [];
  if (review.length) {
    const rows = review.map((r) => {
      const label = String((r && r.label) || '').slice(0, 80);
      if (!label) return '';
      const kind = r && r.kind === 'mistake' ? 'mistake' : 'word';
      return `- ${kind}: ${label}`;
    }).filter(Boolean);
    if (rows.length) {
      parts.push('Due for a quick review from earlier chats:\n' + rows.join('\n') +
        '\nBring back one due item in this turn if it fits naturally. For a due word, ask a short question that invites the learner to use it. For a due mistake, give one short check without giving the answer first. Ask only one review item per turn, and keep the chat moving.');
    }
  }
  const reviewDone = Array.isArray(l.reviewDone) ? l.reviewDone.slice(0, 4) : [];
  if (reviewDone.length) {
    const rows = reviewDone.map((r) => {
      const label = String((r && r.label) || '').slice(0, 80);
      if (!label) return '';
      const state = r.mastered ? 'mastered' : 'streak ' + (Number(r.streak) || 1);
      return label + ' (' + state + ')';
    }).filter(Boolean);
    if (rows.length) {
      parts.push('In their latest message the learner used these review items correctly: ' +
        rows.join('; ') + '. Praise this in one short sentence. Do not quiz them again this turn.');
    }
  }
  const mastery = l.mastery && typeof l.mastery === 'object' ? l.mastery : null;
  if (mastery) {
    const w = mastery.words || {}, m = mastery.mistakes || {};
    if (Number(w.total) || Number(m.total)) {
      parts.push('Learner mastery so far: ' + (Number(w.mastered) || 0) + ' of ' +
        (Number(w.total) || 0) + ' words mastered; ' + (Number(m.mastered) || 0) +
        ' of ' + (Number(m.total) || 0) + ' mistakes mastered. Praise progress when it fits; do not list these numbers.');
    }
  }
  const feedback = Array.isArray(l.feedback) ? l.feedback.slice(-3) : [];
  if (feedback.length) {
    const rows = feedback.map((f) => {
      const label = f && f.label === 'wrong' ? 'wrong' : 'unclear';
      const q = String((f && f.question) || '').slice(0, 120);
      const a = String((f && f.answer) || '').slice(0, 140);
      return `- [${label}] question: ${q || '(none)'} | answer: ${a}`;
    });
    parts.push('The learner marked earlier answers as wrong or unclear:\n' + rows.join('\n') +
      '\nExplain those points differently this time. Do not repeat the same wording or mistake.');
  }
  if (l.roleplay && ROLEPLAYS[l.roleplay]) {
    const rp = ROLEPLAYS[l.roleplay];
    parts.push('ROLE-PLAY: You are ' + rp.role + '. Stay in this role and never answer as a general assistant.');
    if (l.roleplayLine) {
      parts.push('The line you last said in this role-play is: "' +
        String(l.roleplayLine).slice(0, 300) + '". Treat a short answer such as "yes" or "medium" as a reply to that question.');
    }
    parts.push('Write one or two short sentences, then stop and let the learner answer. Stay at their level.');
    parts.push('If the learner makes a clear mistake, add one short line at the end starting with "Correction:" that shows the fixed sentence, then ask the next question in role.');
    parts.push('If the learner asks for help or writes in Persian, step out of role for one line and explain simply, then return to the role.');
  }
  parts.push('Never invent grammar rules. If you are not sure, say so plainly.');
  return parts.filter(Boolean).join('\n');
}

/* Recent turns from the page, oldest first, cleaned and capped. */
function historyMessages(learner, message) {
  const raw = Array.isArray(learner && learner.history) ? learner.history : [];
  const out = [];
  for (const item of raw.slice(-10)) {
    if (!item) continue;
    const role = item.role === 'assistant' ? 'assistant' : (item.role === 'user' ? 'user' : '');
    if (!role) continue;
    const content = String(item.content == null ? '' : item.content).slice(0, 600).trim();
    if (content) out.push({ role, content });
  }
  const last = out[out.length - 1];
  if (last && last.role === 'user' && last.content === String(message || '').trim()) out.pop();
  return out.slice(-8);
}

async function tutor(message, learner) {
  const cfg = settings();
  return complete([
    { role: 'system', content: learnerSystem(learner, cfg.system_prompt || DEFAULT_SYSTEM) },
    ...historyMessages(learner, message),
    { role: 'user', content: String(message) },
  ], { cfg });
}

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
   even if an old gateway is still enabled in the admin panel.

   The neutral AI_* names (IranRouter and other OpenAI-compatible gateways)
   are checked before the old ARVAN_AI_* names. A server that still carries
   ARVAN_AI_* variables from an earlier ArvanCloud setup therefore follows
   the AI_* gateway in .env instead of quietly sending the chat there. */
function envSettings() {
  const base = String(process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL ||
    process.env.ARVAN_AI_ENDPOINT || '').trim();
  const key = String(process.env.AI_API_KEY || process.env.OPENAI_API_KEY ||
    process.env.ARVAN_AI_API_KEY || '').trim();
  const model = String(process.env.AI_MODEL || process.env.OPENAI_MODEL ||
    process.env.ARVAN_AI_MODEL || '').trim();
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
  settings, configured, endpoint, complete, chat, tutor, fitMessages, estimateTokens,
  learnerSystem, levelGuide, historyMessages, ROLEPLAYS, DEFAULT_SYSTEM,
  DEFAULT_INPUT_TOKENS, DEFAULT_OUTPUT_TOKENS,
};
