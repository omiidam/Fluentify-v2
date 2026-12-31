'use strict';

/* Phase 3 Agent Orchestrator. It classifies supported Agent intents, prepares
   context (including RAG when needed), sends requests only through the
   existing ai.complete gateway chain (IranRouter primary, ArvanCloud fallback),
   executes requested tools through the centralized executor, and returns the
   final answer plus structured frontend actions. General English and
   Knowledge Base questions that need no tool stay on the existing tutor/RAG
   chat path. */

const ai = require('../ai');
const rag = require('../rag');
const { toolDefinitions, getTool } = require('./tools/registry');
const { executeTool } = require('./tools/executor');
const { parseYesNo, resolveLatestForUser, cancelPendingById } = require('./confirm');
const { AGENT_SYSTEM, TOOL_RULES } = require('./prompt');
const { logAgent, userHash } = require('./log');

const MAX_ROUNDS_DEFAULT = 4;
const MAX_ROUNDS_LIMIT = 8;
const MAX_CALLS_PER_ROUND = 8;
const MAX_TOOL_RESULT_CHARS = 6000;

function enabled() {
  const raw = String(process.env.AGENT_ENABLED || '').trim().toLowerCase();
  return !(raw === '0' || raw === 'false' || raw === 'off' || raw === 'no');
}

function maxRounds() {
  const n = Number(process.env.AGENT_MAX_TOOL_ROUNDS);
  if (Number.isFinite(n) && n >= 1) return Math.min(MAX_ROUNDS_LIMIT, Math.floor(n));
  return MAX_ROUNDS_DEFAULT;
}

/* Deterministic intent hints. They decide whether the Agent path is needed;
   the model still chooses which tools to call and whether no tool is needed. */
function detectIntent(message) {
  const text = String(message || '').trim();
  const kinds = [];
  const add = (kind) => { if (!kinds.includes(kind)) kinds.push(kind); };
  if (!text) return { useAgent: false, kinds, needsRag: false };

  const changeGoal = /\b(change|set|update|adjust|increase|decrease|raise|lower|make)\b[^.!?]{0,80}\b(daily\s+)?(learning\s+)?goal\b/i.test(text)
    || /(هدف|گل)[^.!?]{0,60}(روزانه|یادگیری|مطالعه)/i.test(text)
    || /(تغییر|عوض|تنظیم|بذار|بگذار|قرار بده|زیاد کن|کم کن)[^.!?]{0,60}(هدف|روزانه)/i.test(text);
  if (changeGoal) add('write');

  const dataPatterns = [
    ['profile', /\b(my|mine)\b[^.!?]{0,40}\b(profile|account|username|age group|preferences?|settings?)\b/i,
      /(پروفایل|حساب کاربری|اطلاعات من|تنظیمات من)/i],
    ['level', /\b(my|current)\b[^.!?]{0,40}\b(english\s+)?level\b/i, /\b(my|what is my|show my)\b[^.!?]{0,40}\b(cefr|assessment result)\b/i,
      /(سطح من|سطح انگلیسی من|نتیجه.*(سطح|آزمون)|سطحم)/i],
    ['progress', /\bhow many\b[^.!?]{0,60}\b(lessons?|levels?|exercises?|words?)\b[^.!?]{0,40}\b(completed?|done|finished?|passed?|learned?)\b/i,
      /\b(how much|how many (hours|minutes))\b[^.!?]{0,60}\b(stud(y|ied)|learn(ed|ing)?|practi[cs]ed?)\b/i,
      /\b(my|show|tell me)\b[^.!?]{0,40}\b(learning\s+)?progress\b/i,
      /\bprogress\b[^.!?]{0,30}\b(report|summary|so far)\b/i,
      /(پیشرفت من|پیشرفتم|چند درس|چند ساعت.*(خوندم|مطالعه|یاد گرفتم)|چقدر.*(پیشرفت|یاد گرفتم))/i],
    ['today', /\b(today'?s?|daily)\b[^.!?]{0,40}\b(tasks?|activities|plan|schedule|to-?do)\b/i,
      /\bwhat should i (study|do|practi[cs]e) today\b/i,
      /(امروز|برنامه امروز|تسک|تکالیف امروز|امروز.*(چیکار|چه کار|چی بخونم|چی یاد))/i],
    ['weekly', /\bweekly\s+(learning\s+)?(progress|stats?|statistics|report|summary)\b/i,
      /\b(this week|last week|past week)\b[^.!?]{0,50}\b(progress|study|studied|learned|minutes|hours|stats?)\b/i,
      /(پیشرفت هفتگی|هفته.*(پیشرفت|مطالعه|یادگیری|ساعت))/i],
    ['plan', /\b(my|show|what is|what'?s|tell me about)\b[^.!?]{0,40}\b(study|learning)\s+plan\b/i,
      /\b(study plan|learning plan)\b/i,
      /(برنامه مطالعاتی|برنامه یادگیری|برنامه من|طرح مطالعه)/i],
    ['subscription', /\b(subscription|premium|membership|paid plan|plan status|current plan)\b/i,
      /(اشتراک|اشتراکم|پرمیوم|ویژه|پلن من|وضعیت اشتراک)/i],
  ];
  for (const [kind, ...regexes] of dataPatterns) {
    if (regexes.some((re) => re.test(text))) add(kind);
  }

  if (/\b(available features?|what features|what can i (use|do)|which features?|feature list|available sections?)\b/i.test(text)
      || /(قابلیت|ویژگی|چه بخش|چه کارهایی|چه امکاناتی)/i.test(text)) add('features');

  const search = /\b(search|find|look for|recommend|teach me|show me)\b[^.!?]{0,80}\b(words?|vocabulary|grammar|lessons?|stories?|story|books?|reading|listening|phrases?|bbc|content|topic|exercise)\b/i.test(text)
    || /\b(search|find|look for)\b[^.!?]{0,50}\b(content|library)\b/i.test(text)
    || /(پیدا کن|جستجو|جست‌وجو|بگرد|دنبال)[^.!?]{0,60}(کلمه|واژه|گرامر|داستان|کتاب|درس|مطلب|محتوا)/i.test(text);
  if (search) add('search');

  const navigate = /\b(open|go to|navigate to|take me to|bring me to)\b[^.!?]{0,60}\b(panel|page|section|screen|vocabulary|grammar|reading|listening|stories|books|account|settings|profile|level|path|review|today|home|practice|quiz|kids)\b/i.test(text)
    || /(باز کن|برو به|برو صفحه|ببر)[^.!?]{0,50}(صفحه|بخش|واژگان|گرامر|داستان|کتاب|حساب|تنظیمات|سطح|مسیر|امروز|خانه|تمرین)/i.test(text);
  if (navigate) add('navigation');

  const intelligencePatterns = /\b(weakness|weaknesses|improv(e|ing)|trend|recommend|focus this week|study consistently|progress this month|ready to move|next level|revise today|repeatedly struggle)\b/i.test(text)
    || /(weakness|weaknesses|بهبود|پیشرفت|تمرکز|ثبات|مرور|تکرار)/i.test(text);
  if (intelligencePatterns) add('intelligence');

  const useAgent = kinds.length > 0;
  /* Tool-backed answers use live data; Knowledge Base retrieval is reserved
     for the existing RAG path for application questions that need no tool. */
  const needsRag = useAgent ? false : rag.looksLikeAppQuestion(text);
  return { useAgent, kinds, needsRag };
}

function clampToolResult(result) {
  let text;
  try { text = JSON.stringify(result == null ? {} : result); } catch (e) { text = '{"ok":false}'; }
  if (text.length > MAX_TOOL_RESULT_CHARS) {
    text = JSON.stringify({ truncated: true, preview: text.slice(0, MAX_TOOL_RESULT_CHARS - 160) });
  }
  return text;
}

function actionKey(action) {
  if (!action || !action.type) return '';
  if (action.type === 'confirm') return 'confirm:' + String(action.id || '');
  if (action.type === 'navigate') return 'navigate:' + String(action.panel || '');
  if (action.type === 'apply_goal') return 'apply_goal:' + String(action.minutes || '');
  return action.type;
}

function addAction(actions, action) {
  if (!action || !action.type) return;
  const key = actionKey(action);
  if (actions.some((a) => actionKey(a) === key)) return;
  actions.push(action);
}

async function run({ message, learner, user, req, requestId, deviceId }) {
  if (!enabled()) return null;
  const info = detectIntent(message);
  if (!info.useAgent) return null;
  const cfgBase = ai.settings();
  if (!ai.configured(cfgBase)) return null;

  const started = Date.now();
  const ctx = { user: user || null, req, requestId: requestId || '', deviceId: deviceId || '' };
  const cfg = Object.assign({}, cfgBase, {
    input_tokens: Math.max(Number(cfgBase.input_tokens) || 4000, 8000),
  });

  let ragResult = null;
  let ragInfo = { status: 'skipped', results: 0, context_tokens: 0, degraded: false };
  if (info.needsRag) {
    try {
      ragResult = await rag.retrieve(message, { requestId: requestId || rag.newRequestId('agent') });
      ragInfo = {
        status: ragResult.status, results: (ragResult.results || []).length,
        context_tokens: ragResult.context_tokens || 0, degraded: !!ragResult.degraded,
      };
    } catch (err) {
      console.error('[rag]', err.message);
      ragResult = { status: 'unavailable', context: '', results: [] };
      ragInfo = { status: 'unavailable', results: 0, context_tokens: 0, degraded: true };
    }
  }

  let system = ai.learnerSystem(learner, cfgBase.system_prompt || ai.DEFAULT_SYSTEM);
  system += '\n\n' + AGENT_SYSTEM + '\n\n' + TOOL_RULES;
  if (info.kinds.includes('write')) {
    system += '\n\nThe user is asking for a change to a setting. Call update_study_goal. The tool will return confirmation_required and nothing will change until the user confirms. Ask a short clear confirmation question and do not say the change is done yet.';
  }
  if (ragResult && ragResult.status === 'ok' && ragResult.context) {
    system += '\n\n' + ai.RAG_GROUNDING + '\n\n<knowledge_context>\n' + ragResult.context + '\n</knowledge_context>';
  }

  const messages = [
    { role: 'system', content: system },
    ...ai.historyMessages(learner, message),
    { role: 'user', content: String(message) },
  ];
  const tools = toolDefinitions();
  const actions = [];
  const used = [];
  const seenCallIds = new Set();
  const readCache = new Map();
  let last = null;
  let final = '';
  let rounds = 0;
  const createdConfirmations = [];

  try {
    for (let round = 1; round <= maxRounds(); round += 1) {
      rounds = round;
      const result = await ai.complete(messages, {
        cfg, tools, tool_choice: 'auto',
        maxTokens: Math.min(2000, Number(cfgBase.max_tokens) || 2000),
      });
      last = result;
      const toolCalls = Array.isArray(result.tool_calls) ? result.tool_calls : [];
      if (!toolCalls.length) {
        final = String(result.reply || '').trim();
        break;
      }
      messages.push({ role: 'assistant', content: result.reply || '', tool_calls: toolCalls });
      let appended = 0;
      let batch = 0;
      for (const tc of toolCalls) {
        if (batch >= MAX_CALLS_PER_ROUND) break;
        const callId = String((tc && tc.id) || '');
        const name = String((tc && tc.function && tc.function.name) || '');
        const rawArgs = tc && tc.function ? tc.function.arguments : '{}';
        if (!callId || seenCallIds.has(callId)) continue;
        seenCallIds.add(callId);
        const tool = getTool(name);
        const cacheKey = name + '|' + String(rawArgs == null ? '' : rawArgs);
        let out;
        if (tool && tool.access === 'read' && readCache.has(cacheKey)) {
          out = readCache.get(cacheKey);
        } else {
          out = await executeTool(name, rawArgs, ctx);
          if (tool && tool.access === 'read') readCache.set(cacheKey, out);
        }
        used.push({ tool: name, status: out.status });
        if (out.action) {
          addAction(actions, out.action);
          if (out.action.type === 'confirm' && out.action.id) createdConfirmations.push(out.action.id);
        }
        messages.push({ role: 'tool', tool_call_id: callId, name, content: clampToolResult(out.result) });
        appended += 1;
        batch += 1;
      }
      if (!appended) {
        final = 'I could not continue because the same operation was repeated. Nothing else was changed. Please rephrase your request.';
        break;
      }
    }
  } catch (err) {
    /* Never leave an unseen pending confirmation after a failed model turn. */
    for (const id of createdConfirmations) {
      try { cancelPendingById(user && user.id, id, ctx); } catch (e) { /* best effort */ }
    }
    logAgent('request', {
      request_id: requestId || '', user: userHash(user) || undefined, status: 'error',
      error_code: (err && err.code) || 'provider_error', rounds, duration_ms: Date.now() - started,
      fallback_used: !!(last && last.fallback_used), tool_calls: used.length, rag_status: ragInfo.status,
    });
    throw err;
  }

  if (!final) {
    final = 'I could not finish that within the allowed steps. No further change was made. Please try a shorter request.';
    logAgent('request', {
      request_id: requestId || '', user: userHash(user) || undefined, status: 'max_tool_rounds',
      error_code: 'max_tool_rounds', rounds, duration_ms: Date.now() - started,
      provider: last && last.provider, fallback_used: !!(last && last.fallback_used),
      tool_calls: used.length, rag_status: ragInfo.status,
    });
  } else {
    logAgent('request', {
      request_id: requestId || '', user: userHash(user) || undefined, status: 'ok',
      provider: last && last.provider, provider_name: last && last.provider_name,
      fallback_used: !!(last && last.fallback_used), rounds, duration_ms: Date.now() - started,
      tool_calls: used.length, rag_status: ragInfo.status,
    });
  }

  return {
    reply: final,
    actions,
    meta: {
      used: true,
      rounds,
      provider: last ? last.provider : null,
      provider_name: last ? last.provider_name : null,
      fallback_used: !!(last && last.fallback_used),
      tool_calls: used.length,
      duration_ms: Date.now() - started,
      rag: ragInfo,
    },
    ragInfo,
  };
}

function handleConfirmationMessage({ message, user, requestId, deviceId, req }) {
  if (!user || !user.id) return null;
  const decision = parseYesNo(message);
  if (!decision) return null;
  const ctx = { user, requestId: requestId || '', deviceId: deviceId || '', req };
  const out = resolveLatestForUser(user, decision, ctx);
  if (!out) return null;
  logAgent('confirmation_message', {
    request_id: requestId || '', user: userHash(user), decision, status: out.status,
  });
  return {
    reply: out.reply,
    actions: out.actions || [],
    meta: { used: true, rounds: 0, provider: null, fallback_used: false, tool_calls: 0, confirmation: out.status },
  };
}

module.exports = { run, detectIntent, handleConfirmationMessage, enabled, maxRounds, clampToolResult, MAX_ROUNDS_LIMIT };
