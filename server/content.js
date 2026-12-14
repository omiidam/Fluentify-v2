'use strict';

/* The content API the page has always read from /api/*. It reads the same JSON
   files the Python server read, and builds the three derived shapes
   (vocabulary groups, grammar topics, listening levels) the panels expect. */

const fs = require('fs');
const path = require('path');
const config = require('./config');
const tutor = require('./tutor');
const ai = require('./ai');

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

/* Route responses are built once and kept as text. vocabulary(), grammar()
   and friends rebuild derived shapes on every call; here they run on the
   first request for a route only. The text is the cache key for everyone:
   it carries no user data, so it is safe to serve to every learner and to
   mark public with an ETag. */
const routeCache = new Map();
function routeText(prefix, build) {
  let hit = routeCache.get(prefix);
  if (!hit) {
    const body = build();
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    hit = {
      text,
      etag: `"${crypto.createHash('sha256').update(text).digest('hex').slice(0, 32)}"`,
    };
    routeCache.set(prefix, hit);
  }
  return hit;
}
const raw = (name) => fs.readFileSync(path.join(config.ROOT, name), 'utf8');

function vocabulary() {
  const domains = doc('glossary.json').domains || {};
  const groups = Array.isArray(domains._groups) && domains._groups.length
    ? domains._groups
    : [{ id: 'all', en: 'All domains', fa: 'همه دامنه‌ها',
         domains: Object.keys(domains).filter((id) => id !== '_groups') }];
  return groups.map((group) => ({
    en: group.en, fa: group.fa,
    items: (group.domains || []).filter((id) => domains[id]).map((id) => {
      const d = domains[id];
      return {
        title_en: d.list_label.en, title_fa: d.list_label.fa,
        query_en: d.keywords.en[0], query_fa: d.keywords.fa[0],
        count: d.words.length, level: d.level || 'A1', id,
        words: d.words,
      };
    }),
  })).filter((group) => group.items.length);
}

function phrases() {
  const topics = doc('phrases.json').topics || {};
  return Object.entries(topics).map(([id, t]) => ({
    id, title_en: t.title.en, title_fa: t.title.fa,
    query: t.keywords.en[0], count: t.phrases.length, level: t.level || 'A1',
  }));
}

function grammar() {
  const topics = doc('grammar.json').topics || {};
  return Object.entries(topics).map(([id, t]) => ({
    id,
    title_en: t.title.en, title_fa: t.title.fa,
    query_en: t.keywords.en[0], query_fa: t.keywords.fa[0],
    practice_en: `${t.keywords.en[0]} exercises`,
    practice_fa: `تمرین ${t.keywords.fa[0]}`,
    exam_en: `${t.keywords.en[0]} exam`,
    exam_fa: `آزمون ${t.keywords.fa[0]}`,
    practice_n: (t.practice || []).length,
    exam_n: (t.exam || []).length,
    unlocked: true,
    level: t.level || '',
    structure: t.structure || [], explain: t.explain || [],
    function: t.function || [], examples: t.examples || [],
    tip: t.tip || {}, practice: t.practice || [], exam: t.exam || [],
    gid: t.gid || '', context: t.context || [], contrast: t.contrast || {},
    mistakes: t.mistakes || [], minutes: t.minutes || 3, scene: t.scene || null,
  }));
}

function listening() {
  const levels = doc('listening.json').levels || [];
  return levels.map((lv) => ({
    id: lv.id, title_en: lv.title.en, title_fa: lv.title.fa,
    blurb_en: lv.blurb.en, blurb_fa: lv.blurb.fa, sentences: lv.sentences,
  }));
}

function bbc() {
  const catalog = doc('bbc_6min.json');
  (catalog.episodes || []).forEach((ep) => { delete ep.transcript; });
  catalog.count = (catalog.episodes || []).length;
  return catalog;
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
  ['/api/books', () => doc('books.json')],
  ['/api/reading_loop', () => doc('reading_loop.json')],
  ['/api/reading', () => doc('reading.json')],
  ['/api/stories', () => doc('stories.json')],
  ['/api/level_test', () => doc('level_test.json')],
  ['/api/path', () => doc('path.json')],
  ['/api/vocab_use', () => doc('vocab_use.json')],
  ['/api/vocab_examples', () => doc('vocab_examples.json')],
  ['/api/travel', () => doc('travel.json')],
  ['/api/journeys', () => doc('journeys.json')],
  ['/api/listen_map', () => doc('listen_map.json')],
  ['/api/daily', () => doc('daily.json')],
  ['/api/kids', () => doc('kids.json')],
  ['/api/wordquest', () => doc('wordquest.json')],
  ['/api/heroquest', () => doc('heroquest.json')],
  ['/api/foxes', () => doc('foxes.json')],
  ['/api/emojis', () => ({ emojis: [] })],
];

async function handle(req, res) {
  const pathname = req.path;
  if (pathname.startsWith('/api/chat')) {
    const message = String(req.query.message || '');
    if (!message.trim()) {
      return res.json({ reply: '', chat: { allowance: 25, used: 0, left: 25 } });
    }
    /* One gateway for every learner. The key is on this server only. A slow
       or broken gateway falls back to the local tutor, never to an error. */
    let reply = '';
    let source = 'local';
    if (ai.configured()) {
      try {
        const answer = await ai.chat(message);
        reply = answer.reply;
        source = 'gateway';
      } catch (err) {
        console.error('[ai]', err.message);
      }
    }
    if (!reply) reply = tutor.reply(message);
    return res.json({
      reply,
      chat: { allowance: 25, used: 0, left: 25 },
      ai: { source },
    });
  }
  for (const [prefix, build] of ROUTES) {
    if (pathname === prefix || pathname.startsWith(prefix + '?')) {
      try {
        const { text, etag } = routeText(prefix, build);
        /* Public, versioned-by-content caching: a repeat visit revalidates
           with If-None-Match and gets a 304 instead of megabytes. */
        res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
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

module.exports = { handle, raw, doc };
