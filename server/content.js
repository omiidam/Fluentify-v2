'use strict';

/* The content API the page has always read from /api/*. It reads the same JSON
   files the Python server read, and builds the three derived shapes
   (vocabulary groups, grammar topics, listening levels) the panels expect. */

const fs = require('fs');
const path = require('path');
const config = require('./config');
const tutor = require('./tutor');
const ai = require('./ai');
const { db } = require('./db');
const auth = require('./auth');
const lessons = require('./lessons');
const chatQuota = require('./chat-quota');
const rag = require('./rag');

const crypto = require('crypto');

/* Parsed JSON is cached for the life of the process. The files only change
   at deploy time, so a restart is the invalidation path (one process;
   a second process would hold its own copy). */
const cache = new Map();
function doc(name) {
  if (!cache.has(name)) {
    cache.set(name, JSON.parse(fs.readFileSync(path.join(config.ROOT, name), 'utf8')));
  }
  return cache.get(name);
}

/* Route responses are built once and kept as text. Gated routes include the
   tier and the current access policy in the key, so a free response is never
   served to a premium account or the other way round. */
const routeCache = new Map();
function routeText(key, build) {
  let hit = routeCache.get(key);
  if (!hit) {
    const body = build();
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    hit = {
      text,
      etag: `"${crypto.createHash('sha256').update(text).digest('hex').slice(0, 32)}"`,
    };
    routeCache.set(key, hit);
  }
  return hit;
}
const raw = (name) => fs.readFileSync(path.join(config.ROOT, name), 'utf8');

/* Listening: the Travel topic is the only free topic in limited mode. */
const FREE_LISTEN_TOPICS = new Set(['travel']);

/* ------------------------------------------------------------ access gate */

function chatUser(req) {
  const rawHeader = String(req.headers.authorization || '');
  const bearer = rawHeader.replace(/^Bearer\s+/i, '').trim();
  const token = bearer || String(req.headers['x-fluentify-access'] || '').trim();
  if (!token) return null;
  try {
    return auth.userForAccess(db, token);
  } catch (e) {
    return null;
  }
}

function premiumFor(req) {
  return chatQuota.isPremium(chatUser(req));
}

function buildGate(req) {
  const sections = lessons.lessonAccess();
  return {
    premium: premiumFor(req),
    sections,
    free: lessons.freeOpenPerGroup(),
  };
}

function openPlan(gate, section) {
  const mode = (gate && gate.sections && gate.sections[section]) || 'limited';
  if (!gate) return { all: true, none: false, n: 0 };
  if (gate.premium || mode === 'open') return { all: true, none: false, n: 0 };
  if (mode === 'premium') return { all: false, none: true, n: 0 };
  return { all: false, none: false, n: lessons.freeForSection(section, gate.free) };
}

function gateKey(gate) {
  if (!gate) return '';
  if (gate.premium) return 'premium';
  return JSON.stringify(gate.sections) + ':' + gate.free;
}

/* --------------------------------------------------------------- routes */

function vocabulary(gate) {
  const domains = doc('glossary.json').domains || {};
  const groups = Array.isArray(domains._groups) && domains._groups.length
    ? domains._groups
    : [{ id: 'all', en: 'All domains', fa: 'همه دامنه‌ها',
         domains: Object.keys(domains).filter((id) => id !== '_groups') }];
  const plan = openPlan(gate, 'vocabulary');
  /* The free allowance is the first N domains in the whole catalog, not the
     first N of every group. */
  let seen = 0;
  return groups.map((group) => {
    const items = (group.domains || []).filter((id) => domains[id]).map((id) => {
      const index = seen;
      seen += 1;
      const d = domains[id];
      const locked = !plan.all && (plan.none || index >= plan.n);
      const base = {
        title_en: d.list_label.en, title_fa: d.list_label.fa,
        query_en: d.keywords.en[0], query_fa: d.keywords.fa[0],
        count: d.words.length, level: d.level || 'A1', id,
      };
      if (locked) return { ...base, locked: true };
      return { ...base, locked: false, words: d.words };
    });
    return { en: group.en, fa: group.fa, items };
  }).filter((group) => group.items.length);
}

/* Vocabulary, split into chunks. The index carries one row per domain and no
   word list; a theme chunk carries the words of one domain only. The list
   route (/api/vocabulary) stays whole for the content package and old
   callers, while the panel reads index + one theme at a time. A locked
   domain never ships its words in either shape. */
function vocabGroups(gate) {
  const domains = doc('glossary.json').domains || {};
  const groups = Array.isArray(domains._groups) && domains._groups.length
    ? domains._groups
    : [{ id: 'all', en: 'All domains', fa: 'همه دامنه‌ها',
         domains: Object.keys(domains).filter((id) => id !== '_groups') }];
  const plan = openPlan(gate, 'vocabulary');
  const seen = { n: 0 };
  const rows = [];
  const list = groups.map((group) => {
    const items = (group.domains || []).filter((id) => domains[id]).map((id) => {
      const index = seen.n;
      seen.n += 1;
      const d = domains[id];
      const locked = !plan.all && (plan.none || index >= plan.n);
      const row = { id, domain: d, locked };
      rows.push(row);
      return { row, d, locked, index };
    });
    return { group, items };
  });
  return { list, rows };
}

function vocabularyIndex(gate) {
  const { list } = vocabGroups(gate);
  return list.map(({ group, items }) => ({
    en: group.en, fa: group.fa,
    items: items.map(({ row, d, locked }) => ({
      title_en: d.list_label.en, title_fa: d.list_label.fa,
      query_en: d.keywords.en[0], query_fa: d.keywords.fa[0],
      count: d.words.length, level: d.level || 'A1', id: row.id,
      locked,
    })),
  }));
}

function vocabularyTheme(gate, id) {
  const domainId = String(id || '').trim();
  if (!domainId) return { id: '', locked: true, words: [] };
  const { rows } = vocabGroups(gate);
  const hit = rows.find((row) => row.id === domainId);
  if (!hit) return { id: domainId, locked: true, words: [] };
  if (hit.locked) return { id: domainId, locked: true, words: [], count: hit.domain.words.length };
  return { id: domainId, locked: false, words: hit.domain.words, count: hit.domain.words.length };
}

/* The chip X on the shelf is derived from glossary.json; the route keeps the
   same shape the page has always read. */
function vocabularySearch(gate, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { hits: [], total: 0 };
  const terms = q.split(/\s+/).filter(Boolean);
  const fold = (s) => String(s == null ? '' : s).toLowerCase()
    .replace(/[\u064a\u0649]/g, '\u06cc').replace(/\u0643/g, '\u06a9')
    .replace(/[\u200c\u064b-\u0652]/g, '');
  const { list } = vocabGroups(gate);
  const hits = [];
  let total = 0;
  for (const { items } of list) {
    for (const { row, d, locked } of items) {
      if (locked) continue;
      const title = fold((d.list_label.en || '') + ' ' + (d.list_label.fa || ''));
      for (const pair of d.words || []) {
        if (!Array.isArray(pair) || !pair[0]) continue;
        const en = fold(pair[0]);
        const fa = fold(pair[1] == null ? '' : pair[1]);
        const hay = en + ' ' + fa + ' ' + title;
        if (!terms.every((t) => hay.includes(t))) continue;
        total += 1;
        if (hits.length < 120) {
          hits.push({ dom: row.id, title_en: d.list_label.en, title_fa: d.list_label.fa,
            level: d.level || 'A1', pair: [pair[0], pair[1] == null ? '' : pair[1]] });
        }
      }
    }
  }
  return { hits, total };
}

/* The learning path is split by level: the shelf gets the level rows with a
   light course skeleton (units, lesson ids/skills/titles), and the full
   course (explanations, practice, exam) is fetched only when a learner opens
   that level. */
function pathIndex() {
  const doc0 = doc('path.json');
  const courses = {};
  for (const [id, c] of Object.entries(doc0.courses || {})) {
    courses[id] = {
      title: c.title || {}, blurb: c.blurb || {},
      units: (c.units || []).map((u) => ({
        id: u.id, title: u.title || {}, goal: u.goal || {},
        lessons: (u.lessons || []).map((l) => ({ id: l.id, skill: l.skill || '', title: l.title || {} })),
      })),
      exam: {},
    };
  }
  return { version: doc0.version || 1, levels: doc0.levels || [], courses };
}

function pathLevel(id) {
  const doc0 = doc('path.json');
  const key = String(id || '').trim();
  const c = key && doc0.courses ? doc0.courses[key] : null;
  if (!c) return { id: key, course: null };
  return { id: key, course: c };
}

function phrases() {
  const topics = doc('phrases.json').topics || {};
  return Object.entries(topics).map(([id, t]) => ({
    id, title_en: t.title.en, title_fa: t.title.fa,
    query: t.keywords.en[0], count: t.phrases.length, level: t.level || 'A1',
  }));
}

function grammar(gate) {
  const topics = doc('grammar.json').topics || {};
  const plan = openPlan(gate, 'grammar');
  const seen = {};
  return Object.entries(topics).map(([id, t]) => {
    const level = t.level || '';
    const index = seen[level] || 0;
    seen[level] = index + 1;
    const locked = !plan.all && (plan.none || index >= plan.n);
    const base = {
      id,
      title_en: t.title.en, title_fa: t.title.fa,
      query_en: t.keywords.en[0], query_fa: t.keywords.fa[0],
      practice_en: `${t.keywords.en[0]} exercises`,
      practice_fa: `تمرین ${t.keywords.fa[0]}`,
      exam_en: `${t.keywords.en[0]} exam`,
      exam_fa: `آزمون ${t.keywords.fa[0]}`,
      practice_n: (t.practice || []).length,
      exam_n: (t.exam || []).length,
      level,
      gid: t.gid || '',
      minutes: t.minutes || 3,
    };
    if (locked) {
      return { ...base, unlocked: false, locked: true };
    }
    return {
      ...base,
      unlocked: true,
      locked: false,
      structure: t.structure || [], explain: t.explain || [],
      pattern: t.pattern || null,
      function: t.function || [], examples: t.examples || [],
      tip: t.tip || {}, practice: t.practice || [], exam: t.exam || [],
      contrast: t.contrast || {},
      mistakes: t.mistakes || [],
    };
  });
}

function listening() {
  const levels = doc('listening.json').levels || [];
  return levels.map((lv) => ({
    id: lv.id, title_en: lv.title.en, title_fa: lv.title.fa,
    blurb_en: lv.blurb.en, blurb_fa: lv.blurb.fa, sentences: lv.sentences,
  }));
}

function listenRows(gate) {
  const base = doc('listen_map.json');
  const map = {
    ...base,
    conversations: (base.conversations || []).map((row) => ({ ...row })),
  };
  const plan = openPlan(gate, 'listening');
  for (const row of map.conversations) {
    const topic = row.topic || '';
    /* Limited listening keeps only the Travel topic open. Every other topic
       and conversation is Premium for a free account. */
    const locked = !plan.all && (plan.none || !FREE_LISTEN_TOPICS.has(topic));
    if (locked) row.locked = true;
    else delete row.locked;
  }
  return map;
}

function listenMap(gate) {
  return listenRows(gate);
}

function daily(gate) {
  const base = doc('daily.json');
  if (!gate) return base;
  const plan = openPlan(gate, 'listening');
  if (plan.all) return base;
  const map = listenRows(gate);
  const locked = new Set((map.conversations || [])
    .filter((row) => row && row.locked).map((row) => row.id));
  return {
    ...base,
    conversations: (base.conversations || []).filter((conv) => !locked.has(conv.id)),
  };
}

function bbc(gate) {
  const base = doc('bbc_6min.json');
  const plan = openPlan(gate, 'bbc');
  const episodes = (base.episodes || []).map((ep, index) => {
    const copy = { ...ep };
    delete copy.transcript;
    const locked = !plan.all && (plan.none || index >= plan.n);
    if (locked) {
      copy.locked = true;
      delete copy.audio;
    } else {
      delete copy.locked;
    }
    return copy;
  });
  return { ...base, episodes, count: episodes.length };
}

/* Reading: limited mode keeps the first strategy open and withholds the
   lesson and passages of every other strategy. The loop passages follow the
   same open set, so a locked strategy cannot be read through reading_loop. */
function lockedReadingStrategy(s) {
  return {
    id: s.id, icon: s.icon, level: s.level,
    title: s.title, blurb: s.blurb, minutes: s.minutes,
    counts: s.counts, locked: true,
  };
}

function reading(gate) {
  const base = doc('reading.json');
  const plan = openPlan(gate, 'reading');
  const strategies = (base.strategies || []).map((s, index) => {
    const locked = !plan.all && (plan.none || index >= plan.n);
    if (locked) return lockedReadingStrategy(s);
    if (!s.locked) return s;
    const copy = { ...s };
    delete copy.locked;
    return copy;
  });
  return { ...base, strategies };
}

/* Books: limited mode keeps the first lesson of each book open. Locked
   lessons keep only their tile metadata and counts, never words, examples,
   exercises or exam content. */
function lockedBookLesson(lesson) {
  return {
    n: lesson.n,
    title: lesson.title,
    title_fa: lesson.title_fa,
    section: lesson.section,
    chapter: lesson.chapter,
    counts: {
      words: (lesson.words || []).length,
      examples: (lesson.examples || []).length,
      exercises: (lesson.exercises || []).length,
      exam: (lesson.exam || []).length,
    },
    locked: true,
  };
}

function books(gate) {
  const base = doc('books.json');
  const plan = openPlan(gate, 'books');
  const list = (base.books || []).map((book) => {
    const lessons = (book.lessons || []).map((lesson, index) => {
      const locked = !plan.all && (plan.none || index >= plan.n);
      if (locked) return lockedBookLesson(lesson);
      if (!lesson.locked) return lesson;
      const copy = { ...lesson };
      delete copy.locked;
      return copy;
    });
    return { ...book, lessons };
  });
  return { ...base, books: list };
}

function readingLoop(gate) {
  const base = doc('reading_loop.json');
  const plan = openPlan(gate, 'reading');
  if (plan.all) return base;
  const openIds = new Set();
  (doc('reading.json').strategies || []).forEach((s, index) => {
    if (!plan.none && index < plan.n) openIds.add(s.id);
  });
  const passages = {};
  Object.entries(base.passages || {}).forEach(([id, entry]) => {
    if (openIds.has(id)) passages[id] = entry;
  });
  return { ...base, passages };
}

function wordArch() {
  const words = doc('word_arch.json').words || {};
  const bands = {};
  for (const entry of Object.values(words)) {
    const level = entry.level || 'A1';
    (bands[level] = bands[level] || []).push(entry);
  }
  for (const items of Object.values(bands)) {
    items.sort((a, b) => String(a.en).toLowerCase().localeCompare(String(b.en).toLowerCase()));
  }
  return bands;
}

/* Every /api/* route the page uses, in the order the original checked them. */
const ROUTES = [
  ['/api/wordarch', wordArch],
  ['/api/vocabulary', vocabulary],
  ['/api/phrases', phrases],
  ['/api/grammar', grammar],
  ['/api/listening', listening],
  ['/api/bbc', bbc],
  ['/api/senses', () => doc('senses.json')],
  ['/api/collocations', () => doc('collocations.json')],
  ['/api/register', () => doc('register.json')],
  ['/api/stt', () => doc('stt.json')],
  ['/api/spell', () => doc('spell.json')],
  ['/api/books', books],
  ['/api/reading_loop', readingLoop],
  ['/api/reading', reading],
  ['/api/stories', () => doc('stories.json')],
  ['/api/level_test', () => doc('level_test.json')],
  ['/api/path', () => doc('path.json')],
  ['/api/vocab_use', () => doc('vocab_use.json')],
  ['/api/vocab_examples', () => doc('vocab_examples.json')],
  ['/api/travel', () => doc('travel.json')],
  ['/api/journeys', () => doc('journeys.json')],
  ['/api/listen_map', listenMap],
  ['/api/daily', daily],
  ['/api/kids', () => doc('kids.json')],
  ['/api/wordquest', () => doc('wordquest.json')],
  ['/api/heroquest', () => doc('heroquest.json')],
  ['/api/foxes', () => doc('foxes.json')],
  ['/api/emojis', () => ({ emojis: [] })],
];

const GATED = new Set(['/api/vocabulary', '/api/grammar', '/api/bbc', '/api/listen_map', '/api/daily', '/api/reading', '/api/reading_loop', '/api/books']);

/* On-demand word details. The vocab panel no longer loads the 1.2 MB examples
   file, the 0.5 MB senses file or the whole knowledge file when a section
   opens. It asks for one word at a time instead. */
const DETAIL_FILES = {
  vocab_examples: 'vocab_examples.json',
  senses: 'senses.json',
  vocab_use: 'vocab_use.json',
  collocations: 'collocations.json',
};
function wordDetail(name, word) {
  const file = DETAIL_FILES[name];
  if (!file) return null;
  const doc0 = doc(file);
  const map = (doc0 && doc0.words) ? doc0.words : doc0;
  if (!map || typeof map !== 'object') return { words: {}, word };
  const lower = String(word || '').trim().toLowerCase();
  let rec = map[lower];
  if (rec === undefined) {
    const key = Object.keys(map).find((k) => k.toLowerCase() === lower);
    if (key !== undefined) rec = map[key];
  }
  return { words: rec === undefined ? {} : { [lower]: rec }, word: lower };
}

/* Say journeys are split by topic: the shelf gets the index, and one
   journey's stages are fetched only when the learner opens it. */
function journeysView(id) {
  const doc0 = doc('journeys.json');
  const journeys = Array.isArray(doc0.journeys) ? doc0.journeys : [];
  if (!id) {
    return {
      _meta: doc0._meta || {},
      journeys: journeys.map((j) => ({
        id: j.id,
        title_en: j.title_en,
        title_fa: j.title_fa,
        art: j.art,
        icon: j.icon,
        stats: j.stats || null,
        stage_count: (j.stages || []).length,
      })),
    };
  }
  const one = journeys.find((j) => j.id === id) || null;
  return { _meta: doc0._meta || {}, journeys: one ? [one] : [] };
}

async function handle(req, res) {
  const pathname = req.path;
  if (pathname === '/api/word_detail') {
    const name = String(req.query.name || '');
    const word = String(req.query.word || '').trim().toLowerCase();
    if (!DETAIL_FILES[name]) {
      return res.status(400).json({ error: { code: 'bad_detail', message: 'No such word detail.' } });
    }
    if (!word) return res.json({ words: {}, word: '' });
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
    return res.json(wordDetail(name, word));
  }
  if (pathname === '/api/journeys') {
    const id = String(req.query.id || '').trim();
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
    return res.json(journeysView(id));
  }
  if (pathname === '/api/path') {
    const id = String(req.query.id || '').trim();
    const body = id ? pathLevel(id) : pathIndex();
    const text = JSON.stringify(body);
    const etag = `"${crypto.createHash('sha256').update(text).digest('hex').slice(0, 32)}"`;
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
    res.set('ETag', etag);
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
    return res.type('application/json; charset=utf-8').send(text);
  }
  if (pathname === '/api/vocabulary_index' || pathname === '/api/vocabulary_theme'
      || pathname === '/api/vocabulary_search') {
    const gate = buildGate(req);
    let body;
    if (pathname === '/api/vocabulary_index') body = vocabularyIndex(gate);
    else if (pathname === '/api/vocabulary_theme') body = vocabularyTheme(gate, req.query.id);
    else body = vocabularySearch(gate, req.query.q);
    const text = JSON.stringify(body);
    res.set('Cache-Control', 'private, no-store');
    res.set('Vary', 'Authorization');
    return res.type('application/json; charset=utf-8').send(text);
  }
  if (pathname.startsWith('/api/chat')) {
    let user = null;
    try {
      const message = String(req.query.message || '').slice(0, 2000);
      user = chatUser(req);
      if (!message.trim()) {
        return res.json({ reply: '', chat: chatQuota.quotaFor(req, user) });
      }
      const counted = chatQuota.consume(req, user);
      if (!counted.allowed) {
        return res.status(429).json({
          reply: '',
          chat: counted.chat,
          error: {
            code: 'chat_quota_exhausted',
            message: 'Your daily chat allowance is finished.',
          },
          ai: { source: 'local' },
        });
      }
      /* The page sends the learner context: level, goal, target, repeated
         mistakes, recent turns, known words, feedback and the active
         role-play line. It is optional and only shapes the prompt. */
      let learner = null;
      if (req.query.ctx) {
        try {
          const raw = String(Array.isArray(req.query.ctx) ? req.query.ctx[0] : req.query.ctx);
          if (raw.length <= 16000) learner = JSON.parse(raw);
        } catch (e) { learner = null; }
      }
      /* Phase 3 Agent: confirmations and tool-backed user requests go through
         the Agent orchestrator. General chat and Knowledge Base questions stay
         on the existing tutor/RAG path below. */
      const ragRequestId = rag.newRequestId('chat');
      const deviceId = String(req.headers['x-fluentify-device'] || '').slice(0, 80);
      const agent = require('./agent');
      if (user) {
        const confirmed = agent.handleConfirmationMessage({ message, user, requestId: ragRequestId, deviceId, req });
        if (confirmed) {
          return res.json({
            reply: confirmed.reply,
            chat: counted.chat,
            actions: confirmed.actions || [],
            ai: {
              source: 'gateway',
              rag: { status: 'skipped', results: 0, context_tokens: 0, degraded: false, request_id: ragRequestId },
              agent: confirmed.meta,
            },
          });
        }
      }
      try {
        const agentOut = await agent.run({ message, learner, user, req, requestId: ragRequestId, deviceId });
        if (agentOut && agentOut.reply) {
          return res.json({
            reply: agentOut.reply,
            chat: counted.chat,
            actions: agentOut.actions || [],
            ai: {
              source: 'gateway',
              rag: agentOut.ragInfo || { status: 'skipped', results: 0, context_tokens: 0, degraded: false, request_id: ragRequestId },
              agent: agentOut.meta,
            },
          });
        }
      } catch (agentErr) {
        console.error('[agent]', agentErr && agentErr.message ? agentErr.message : String(agentErr));
      }
      /* Application questions use the verified Knowledge Base context. General
         English questions keep the existing chat path with no extra cost. */
      const appQuestion = rag.looksLikeAppQuestion(message);
      let ragResult = null;
      let ragInfo = { status: appQuestion ? 'insufficient' : 'skipped', results: 0, context_tokens: 0, degraded: false };
      if (appQuestion) {
        try {
          ragResult = await rag.retrieve(message, { requestId: ragRequestId });
          ragInfo = {
            status: ragResult.status,
            results: (ragResult.results || []).length,
            context_tokens: ragResult.context_tokens || 0,
            degraded: !!ragResult.degraded,
            request_id: ragRequestId,
          };
        } catch (err) {
          console.error('[rag]', err.message);
          ragResult = { status: 'unavailable', context: '', results: [], errors: [err.message], timings: {} };
          ragInfo = { status: 'unavailable', results: 0, context_tokens: 0, degraded: true, request_id: ragRequestId };
        }
      }
      const hasContext = !!(ragResult && ragResult.status === 'ok' && ragResult.context);
      let reply = '';
      let source = 'local';
      if (appQuestion && !hasContext) {
        /* Explicit insufficient-context fallback: never present an ungrounded
           application answer as verified. */
        reply = rag.fallbackReply(ragResult ? ragResult.status : 'insufficient');
      } else {
        /* One gateway for every learner. The key is on this server only. A slow
           or broken gateway falls back to the local tutor, never to an error. */
        try {
          if (ai.configured()) {
            const answer = await ai.tutor(message, learner, { rag: ragResult, appQuestion });
            reply = answer.reply;
            source = 'gateway';
          }
        } catch (err) {
          console.error('[ai]', err.message);
        }
        if (!reply) {
          try {
            reply = tutor.reply(message, learner);
          } catch (err) {
            console.error('[tutor]', err);
            reply = 'I could not read the lesson data just now. Ask me again in a moment.';
          }
        }
        if (!reply) reply = 'Ask me for a word, a sentence, or a grammar point.';
      }
      return res.json({
        reply,
        chat: counted.chat,
        ai: { source, rag: ragInfo },
      });
    } catch (err) {
      console.error('[chat]', err);
      return res.json({
        reply: 'Ask me for a word, a sentence, or a grammar point.',
        chat: chatQuota.quotaFor(req, user),
        ai: { source: 'local' },
      });
    }
  }
  const gate = buildGate(req);
  for (const [prefix, build] of ROUTES) {
    if (pathname === prefix || pathname.startsWith(prefix + '?')) {
      try {
        const gated = GATED.has(prefix);
        const key = prefix + '|' + (gated ? gateKey(gate) : '');
        const { text, etag } = routeText(key, () => build(gated ? gate : null));
        /* Public, versioned-by-content caching: a repeat visit revalidates
           with If-None-Match and gets a 304 instead of megabytes. Gated
           responses depend on the caller's tier, so they stay private. */
        res.set('Cache-Control', gated
          ? 'private, no-store'
          : 'public, max-age=300, stale-while-revalidate=86400');
        if (gated) res.set('Vary', 'Authorization');
        res.set('ETag', etag);
        if (req.headers['if-none-match'] === etag) return res.status(304).end();
        return res.type('application/json; charset=utf-8').send(text);
      } catch (err) {
        res.status(500).json({ error: { code: 'content_unavailable', message: `Could not read ${prefix}.` } });
      }
      return;
    }
  }
  res.status(404).json({ error: { code: 'not_found', message: 'No such content route.' } });
}

/* The same text a route serves, for the admin content package. Derived routes
   (grammar, listening, bbc, wordarch, phrases, vocabulary) must be packaged in
   their derived shape, because that is what the page reads. The package is
   always the full copy; access is enforced again when the app reads it online. */
function build(prefix) {
  const hit = ROUTES.find(([route]) => route === prefix);
  if (!hit) return null;
  return routeText(prefix + '|full', () => hit[1](null)).text;
}

/* POST /api/chat/feedback: "wrong" or "unclear" from the learner. The row
   stays on the server for prompt tuning (admin: GET /api/v1/admin/ai/feedback)
   and the page also keeps its own copy for the next prompt. */
async function feedback(req, res) {
  const body = req.body || {};
  const label = body.label === 'wrong' || body.label === 'unclear' ? body.label : '';
  if (!label) {
    return res.status(400).json({ ok: false, error: { code: 'bad_feedback', message: 'Choose wrong or unclear.' } });
  }
  const device = String(req.headers['x-fluentify-device'] || '').slice(0, 80);
  const roleplay = String(body.roleplay || '').slice(0, 40);
  const question = String(body.question || '').slice(0, 400);
  const reply = String(body.reply || '').slice(0, 600);
  try {
    db.prepare(`INSERT INTO chat_feedback(device_id, roleplay, question, reply, label)
      VALUES (?,?,?,?,?)`).run(device, roleplay, question, reply, label);
  } catch (e) {
    console.error('[feedback]', e.message);
    return res.status(500).json({ ok: false, error: { code: 'server_error', message: 'Could not save feedback.' } });
  }
  return res.json({ ok: true });
}

/* ------------------------------------------------------------------ Phase 3
   Read-only content helpers used by the Agent tool layer. They reuse the
   same builders and Free/Premium gate as the HTTP content routes and never
   return locked payload content. */

function toolGate(user) {
  return {
    premium: !!chatQuota.isPremium(user),
    sections: lessons.lessonAccess(),
    free: lessons.freeOpenPerGroup(),
  };
}

function toolFold(value) {
  return String(value == null ? '' : value).toLowerCase()
    .replace(/[\u064a\u0649]/g, '\u06cc').replace(/\u0643/g, '\u06a9')
    .replace(/[\u200c\u064b-\u0652]/g, '');
}

function toolError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function toolTitle(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.en || value.fa || '';
}

function toolHay() {
  return Array.prototype.map.call(arguments, (x) => toolFold(x)).join(' ');
}

function toolMatches(terms, hay) {
  return terms.length > 0 && terms.every((term) => hay.includes(term));
}

function toolKidsFlat() {
  const rawKids = doc('kids.json');
  const out = [];
  for (const [category, value] of Object.entries(rawKids || {})) {
    if (!Array.isArray(value)) continue;
    value.forEach((item, index) => {
      if (!item || typeof item !== 'object') return;
      const id = String(item.id || item.key || (category + '_' + index));
      out.push({ id, category, item });
    });
  }
  return out;
}

function toolNormalizeCategory(raw) {
  const c = String(raw || '').trim().toLowerCase();
  const aliases = {
    vocab: 'vocabulary', words: 'vocabulary', vocabularies: 'vocabulary',
    listen: 'listening', listenings: 'listening',
    story: 'stories', book: 'books', phrase: 'phrases',
    read: 'reading', grammars: 'grammar',
  };
  return aliases[c] || c;
}

const TOOL_CATEGORIES = new Set(['vocabulary', 'grammar', 'reading', 'listening', 'stories', 'books', 'phrases', 'bbc']);
const TOOL_UNSUPPORTED = {
  writing: 'Writing has no standalone content library; it is generated in the Writing panel.',
  speaking: 'Speaking has no standalone content library; it is practised in the Speaking and role-play panels.',
  exercises: 'Exercises are attached to lessons and grammar topics, not a separate searchable library. Search grammar, vocabulary, reading, listening, books, stories, phrases, or BBC instead.',
};

function toolSearch(rawQuery, rawCategory, gate, user) {
  const category = toolNormalizeCategory(rawCategory || 'all');
  const query = String(rawQuery || '').trim();
  if (!query) throw toolError('invalid_arguments', 'Provide a search query.');
  if (TOOL_UNSUPPORTED[category]) {
    return { category, query, supported: false, reason: TOOL_UNSUPPORTED[category], results: [] };
  }
  if (category !== 'all' && !TOOL_CATEGORIES.has(category)) {
    throw toolError('unsupported_category', 'Supported categories: vocabulary, grammar, reading, listening, stories, books, phrases, bbc.');
  }
  const terms = toolFold(query).split(/\s+/).filter(Boolean).slice(0, 8);

  if (user && user.audience === 'kids') {
    const results = [];
    for (const entry of toolKidsFlat()) {
      if (category !== 'all' && entry.category !== category && entry.category !== category.replace(/s$/, '')) continue;
      const item = entry.item;
      const hay = toolHay(item.title, item.title_en, item.title_fa, item.word, item.en, item.fa,
        item.sentence, item.sentence_en, item.sentence_fa, item.topic, item.id, entry.id);
      if (!toolMatches(terms, hay)) continue;
      results.push({
        id: entry.id, category: entry.category, title: toolTitle(item.title) || item.title_en || item.word || item.en || entry.id,
        title_fa: item.title_fa || item.fa || '', preview: String(item.blurb || item.translation || item.fa || '').slice(0, 120),
      });
      if (results.length >= 5) break;
    }
    return { category, query, supported: true, audience: 'kids', results };
  }

  const results = [];
  const push = (item) => { if (results.length < 5) results.push(item); };
  const want = (name) => category === 'all' || category === name;

  if (want('vocabulary')) {
    for (const { items } of vocabGroups(gate).list) {
      for (const { row, d, locked } of items) {
        if (results.length >= 5 || category !== 'vocabulary' && results.length >= 5) break;
        let matchedWord = null;
        if (!locked && Array.isArray(d.words)) {
          const wordTerm = terms.find((t) => t.length >= 2);
          if (wordTerm) {
            const hit = d.words.find((pair) => Array.isArray(pair) &&
              toolHay(pair[0], pair[1]).includes(wordTerm));
            if (hit) matchedWord = { en: hit[0], fa: hit[1] == null ? '' : hit[1] };
          }
        }
        const hay = toolHay(d.list_label && d.list_label.en, d.list_label && d.list_label.fa, row.id,
          matchedWord ? matchedWord.en : '', matchedWord ? matchedWord.fa : '');
        if (!toolMatches(terms, hay)) continue;
        push({ category: 'vocabulary', id: row.id, title_en: toolTitle(d.list_label), title_fa: (d.list_label && d.list_label.fa) || '',
          level: d.level || 'A1', count: (d.words || []).length, locked, matched_word: matchedWord });
      }
      if (results.length >= 5) break;
    }
  }

  if (category === 'all' || category === 'grammar') {
    for (const t of grammar(gate)) {
      if (results.length >= 5) break;
      const hay = toolHay(t.id, t.title_en, t.title_fa, t.query_en, t.query_fa);
      if (!toolMatches(terms, hay)) continue;
      push({ category: 'grammar', id: t.id, title_en: t.title_en, title_fa: t.title_fa,
        level: t.level, minutes: t.minutes, locked: t.locked, practice_n: t.practice_n, exam_n: t.exam_n });
    }
  }

  if (category === 'all' || category === 'reading') {
    for (const s of reading(gate).strategies || []) {
      if (results.length >= 5) break;
      const hay = toolHay(s.id, toolTitle(s.title), s.blurb && s.blurb.en, s.blurb && s.blurb.fa);
      if (!toolMatches(terms, hay)) continue;
      push({ category: 'reading', id: s.id, title_en: (s.title && s.title.en) || '', title_fa: (s.title && s.title.fa) || '',
        level: s.level, minutes: s.minutes, locked: !!s.locked });
    }
  }

  if (category === 'all' || category === 'listening') {
    for (const row of listenRows(gate).conversations || []) {
      if (results.length >= 5) break;
      const hay = toolHay(row.id, row.title_en, row.title_fa, row.topic);
      if (!toolMatches(terms, hay)) continue;
      push({ category: 'listening', id: row.id, title_en: row.title_en || '', title_fa: row.title_fa || '',
        topic: row.topic || '', locked: !!row.locked });
    }
  }

  if (category === 'all' || category === 'bbc') {
    for (const ep of bbc(gate).episodes || []) {
      if (results.length >= 5) break;
      const hay = toolHay(ep.id, ep.title, ep.blurb, ep.level, ep.series);
      if (!toolMatches(terms, hay)) continue;
      push({ category: 'bbc', id: ep.id, title: ep.title || '', level: ep.level || '',
        duration: ep.duration || '', locked: !!ep.locked });
    }
  }

  if (category === 'all' || category === 'stories') {
    const stories = doc('stories.json').stories || [];
    for (const s of stories) {
      if (results.length >= 5) break;
      const hay = toolHay(s.id, toolTitle(s.title), s.blurb && s.blurb.en, s.blurb && s.blurb.fa, s.level);
      if (!toolMatches(terms, hay)) continue;
      push({ category: 'stories', id: s.id, title_en: (s.title && s.title.en) || '', title_fa: (s.title && s.title.fa) || '',
        level: s.level || '', words: s.words || 0, minutes: s.minutes || 0, locked: false });
    }
  }

  if (category === 'all' || category === 'books') {
    for (const book of books(gate).books || []) {
      if (results.length >= 5) break;
      for (const lesson of book.lessons || []) {
        if (results.length >= 5) break;
        const hay = toolHay(book.id, book.title, book.title_fa, lesson.n, lesson.title, lesson.title_fa);
        if (!toolMatches(terms, hay)) continue;
        push({ category: 'books', id: book.id + ':' + lesson.n, book_id: book.id, book_title: book.title || '',
          lesson_number: lesson.n, title_en: lesson.title || '', title_fa: lesson.title_fa || '', locked: !!lesson.locked });
      }
    }
  }

  if (category === 'all' || category === 'phrases') {
    const topics = doc('phrases.json').topics || {};
    for (const [id, t] of Object.entries(topics)) {
      if (results.length >= 5) break;
      const hay = toolHay(id, t.title && t.title.en, t.title && t.title.fa);
      if (!toolMatches(terms, hay)) continue;
      push({ category: 'phrases', id, title_en: (t.title && t.title.en) || '', title_fa: (t.title && t.title.fa) || '',
        level: t.level || 'A1', count: (t.phrases || []).length, locked: false });
    }
  }

  return { category, query, supported: true, results };
}

function toolGet(rawCategory, rawId, gate, user) {
  const category = toolNormalizeCategory(rawCategory);
  const id = String(rawId || '').trim();
  if (!category) throw toolError('invalid_arguments', 'Provide a content category.');
  if (!id) throw toolError('invalid_arguments', 'Provide a content id from search_learning_content.');
  if (TOOL_UNSUPPORTED[category]) {
    return { category, id, supported: false, reason: TOOL_UNSUPPORTED[category] };
  }
  if (!TOOL_CATEGORIES.has(category)) {
    throw toolError('unsupported_category', 'Supported categories: vocabulary, grammar, reading, listening, stories, books, phrases, bbc.');
  }

  if (user && user.audience === 'kids') {
    const hit = toolKidsFlat().find((entry) => entry.id === id) ||
      toolKidsFlat().find((entry) => entry.category === category && entry.id === id);
    if (!hit) throw toolError('not_found', 'No matching Kids item was found.');
    return { category: hit.category, id: hit.id, supported: true, audience: 'kids', item: hit.item };
  }

  if (category === 'vocabulary') {
    const { rows } = vocabGroups(gate);
    const hit = rows.find((row) => row.id === id);
    if (!hit) throw toolError('not_found', 'No vocabulary topic with that id was found.');
    const theme = vocabularyTheme(gate, id);
    return { category, id, title_en: toolTitle(hit.domain.list_label), title_fa: (hit.domain.list_label && hit.domain.list_label.fa) || '',
      level: hit.domain.level || 'A1', locked: !!hit.locked, count: (hit.domain.words || []).length, words: theme.words || [] };
  }

  if (category === 'grammar') {
    const topic = grammar(gate).find((t) => t.id === id);
    if (!topic) throw toolError('not_found', 'No grammar topic with that id was found.');
    if (topic.locked) return { category, id, title_en: topic.title_en, title_fa: topic.title_fa, level: topic.level, locked: true, practice_n: topic.practice_n, exam_n: topic.exam_n };
    const out = Object.assign({ category }, topic);
    out.practice = (out.practice || []).slice(0, 3);
    out.exam = (out.exam || []).slice(0, 4);
    return out;
  }

  if (category === 'reading') {
    const strategy = (reading(gate).strategies || []).find((s) => s.id === id);
    if (!strategy) throw toolError('not_found', 'No reading strategy with that id was found.');
    if (strategy.locked) return { category, id, title: strategy.title, level: strategy.level, minutes: strategy.minutes, counts: strategy.counts, locked: true };
    const loop = readingLoop(gate);
    const out = { category, locked: false, strategy, loop: (loop.passages && loop.passages[id]) || null };
    if (out.loop && out.loop.passages) out.loop = Object.assign({}, out.loop, { passages: out.loop.passages.slice(0, 2) });
    return out;
  }

  if (category === 'listening') {
    const row = (listenRows(gate).conversations || []).find((r) => r.id === id);
    if (!row) {
      const level = listening().find((lv) => lv.id === id);
      if (!level) throw toolError('not_found', 'No listening item with that id was found.');
      return { category, id, title_en: level.title_en, title_fa: level.title_fa, blurb_en: level.blurb_en, blurb_fa: level.blurb_fa,
        sentences: (level.sentences || []).slice(0, 6), locked: false };
    }
    if (row.locked) return { category, id, title_en: row.title_en, title_fa: row.title_fa, topic: row.topic, locked: true };
    return Object.assign({ category, locked: false }, row);
  }

  if (category === 'bbc') {
    const ep = (bbc(gate).episodes || []).find((e) => e.id === id);
    if (!ep) throw toolError('not_found', 'No BBC episode with that id was found.');
    if (ep.locked) return { category, id, title: ep.title, level: ep.level, duration: ep.duration, locked: true };
    return Object.assign({ category, locked: false }, ep);
  }

  if (category === 'stories') {
    const story = (doc('stories.json').stories || []).find((s) => s.id === id);
    if (!story) throw toolError('not_found', 'No story with that id was found.');
    return { category, locked: false, id: story.id, title: story.title, level: story.level, blurb: story.blurb,
      words: story.words, minutes: story.minutes, text: story.text, chapters: story.chapters, vocab: story.vocab, expressions: story.expressions };
  }

  if (category === 'books') {
    const parts = id.split(':');
    const bookId = parts[0];
    const book = (books(gate).books || []).find((b) => b.id === bookId);
    if (!book) throw toolError('not_found', 'No book with that id was found.');
    if (parts.length > 1) {
      const n = Number(parts[1]);
      const lesson = (book.lessons || []).find((l) => Number(l.n) === n);
      if (!lesson) throw toolError('not_found', 'No lesson with that number was found.');
      if (lesson.locked) return { category, id, book_id: book.id, title: book.title, lesson_number: lesson.n, lesson_title: lesson.title, locked: true, counts: lesson.counts };
      return { category, id, book_id: book.id, book_title: book.title, locked: false, lesson };
    }
    return { category, id: book.id, title: book.title, title_fa: book.title_fa, author: book.author,
      locked: (book.lessons || []).every((l) => l.locked),
      lessons: (book.lessons || []).map((l) => l.locked
        ? { n: l.n, title: l.title, title_fa: l.title_fa, locked: true, counts: l.counts }
        : { n: l.n, title: l.title, title_fa: l.title_fa, locked: false, words_n: (l.words || []).length }) };
  }

  if (category === 'phrases') {
    const topics = doc('phrases.json').topics || {};
    const t = topics[id];
    if (!t) throw toolError('not_found', 'No phrase topic with that id was found.');
    return { category, id, title_en: (t.title && t.title.en) || '', title_fa: (t.title && t.title.fa) || '',
      level: t.level || 'A1', locked: false, phrases: t.phrases || [] };
  }

  throw toolError('unsupported_category', 'Unsupported content category.');
}

module.exports = { handle, raw, doc, build, ROUTES, feedback, toolGate, toolSearch, toolGet };
