/* Fluentify's mascot — the fox, cut from the one brand picture
   (brand/fox-source.png, via tools/build_brand.py). The header, the boot
   screen, the launcher icon and every message row show this same animal, and
   all of them keep the picture's transparent background: the face here
   because a full-length portrait at 26px is an orange smudge. */
const MASCOT =
  '<img class="mface" src="brand/fox-face.png" alt="" width="26" ' +
  'height="26" decoding="async">';
/* Fluenty's own mark for adult chat: the same AI sparkle as the Fluenty
   button in the toolbar, so the tutor has one face everywhere. Children keep
   the fox. */
const AI_MASCOT =
  '<svg class="aiface" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
  'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 3.2 13.9 7.1l3.9 1.9-3.9 1.9L12 14.8 10.1 10.9 6.2 9l3.9-1.9Z"/>' +
  '<path d="M18.4 14.2l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8Z"/>' +
  '<path d="M5.6 14.6l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6Z"/></svg>';
function botFace() {
  return (typeof Kids !== 'undefined' && Kids.on()) ? MASCOT : AI_MASCOT;
}

/* Reading a data file by name. The offline bundle defines this against its own
   data/*.json; the web build reads every section over /api instead, and the
   emoji picker is the one place that asks for a file by name. Without it here
   the picker never opened at all: the call threw, the module caught the throw,
   and the composer's emoji button hid itself rather than sit there dead. */
/* The APK keeps the last answer for every content file it has read. The next
   start paints from that copy at once and refreshes it in the background, so
   the learner does not wait on the network for a panel they already opened.
   Web keeps network-first: the server is the source and it is close. */
const ContentCache = (() => {
  const DB = 'fluentify.content.cache.v1';
  const STORE = 'files';
  let opening = null;
  function open() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('no indexedDB'));
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(STORE))
          database.createObjectStore(STORE, {keyPath: 'name'});
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('indexedDB failed'));
    });
    return opening;
  }
  async function get(name) {
    try {
      const database = await open();
      return await new Promise((resolve) => {
        const tx = database.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(name);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) { return null; }
  }
  async function put(name, text) {
    try {
      const database = await open();
      await new Promise((resolve) => {
        const tx = database.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({name, text, at: Date.now()});
        tx.oncomplete = resolve;
        tx.onerror = resolve;
      });
    } catch (e) { /* the cache is best effort */ }
  }
  return { get, put };
})();

const _json = {};
const authHeaders = () => {
  try {
    const tok = window.Cloud && Cloud.accessToken;
    return tok ? { Authorization: 'Bearer ' + tok } : {};
  } catch (e) { return {}; }
};
/* Question-level results for Phase 4 weakness detection. Every drill that
   checks an answer hands one record here; the batch goes to the server's
   exercise-results route. A signed-out or offline device drops the sample
   silently, so no drill ever waits for the network. */
const ExerciseResults = {
  record(input) {
    try {
      const items = (Array.isArray(input) ? input : [input]).filter(Boolean);
      if (!items.length) return;
      if (!window.Cloud || !Cloud.enabled || typeof Cloud.request !== 'function') return;
      if (!Cloud.profile && !Cloud.accessToken) return;
      Cloud.request('/intelligence/exercise-results', {
        method: 'POST',
        body: { items: items },
      }).catch(() => {});
    } catch (e) { /* never break a drill */ }
  },
};
window.ExerciseResults = ExerciseResults;
/* Client-side copy of the lesson policy. The server already gates each
   response, and this repeats the same rule for a verified content package or
   a stale cache, so a free account can never see a premium lesson. */
function lessonPlan(section) {
  const kids = !!(document.body && document.body.classList.contains('kids'));
  const prem = !!(window.Premium && Premium.isPremium && Premium.isPremium());
  const ent = (window.Premium && Premium.entitlement) ? Premium.entitlement() : null;
  const mode = (ent && ent.sections && ent.sections[section]) || 'limited';
  /* Reading limited mode always opens one strategy, and Books always opens
     the first lesson of each book; the shared N controls vocabulary,
     grammar and BBC. */
  const fixedOne = section === 'reading' || section === 'books';
  const rawN = fixedOne ? 1
    : (ent && ent.free_open_per_group != null ? Number(ent.free_open_per_group) : 2);
  const n = Number.isFinite(rawN) ? Math.max(0, Math.round(rawN)) : (fixedOne ? 1 : 2);
  if (kids || prem || mode === 'open') return { all: true, none: false, n };
  if (mode === 'premium') return { all: false, none: true, n: 0 };
  return { all: false, none: false, n };
}
function applyGrammarGate(list) {
  const plan = lessonPlan('grammar');
  /* First N lessons of each level are free; the rest are title shells. */
  const seen = {};
  return (list || []).map((t) => {
    const level = t.level || '';
    const index = seen[level] || 0;
    seen[level] = index + 1;
    const locked = !plan.all && (plan.none || index >= plan.n);
    if (!locked) {
      if (t.locked) { const copy = { ...t }; delete copy.locked; return copy; }
      return t;
    }
    return {
      id: t.id, title_en: t.title_en || '', title_fa: t.title_fa || '',
      query_en: t.query_en || '', query_fa: t.query_fa || '',
      practice_en: t.practice_en || '', practice_fa: t.practice_fa || '',
      exam_en: t.exam_en || '', exam_fa: t.exam_fa || '',
      practice_n: t.practice_n || 0, exam_n: t.exam_n || 0,
      unlocked: false, locked: true, level, gid: t.gid || '',
      minutes: t.minutes || 3,
    };
  });
}
function applyVocabGate(groups) {
  const plan = lessonPlan('vocabulary');
  /* The free allowance is the first N domains in the whole catalog, not the
     first N of every group. */
  let seen = 0;
  return (groups || []).map((group) => ({
    ...group,
    items: (group.items || []).map((item) => {
      const index = seen;
      seen += 1;
      const locked = !plan.all && (plan.none || index >= plan.n);
      if (locked) {
        const copy = { ...item, locked: true };
        delete copy.words;
        return copy;
      }
      const copy = { ...item };
      if (plan.all) delete copy.locked;
      return copy;
    }),
  }));
}
let lastReadingOpen = null;
function applyReadingGate(doc) {
  if (!doc || !Array.isArray(doc.strategies)) { lastReadingOpen = null; return doc; }
  const plan = lessonPlan('reading');
  const open = new Set();
  const strategies = doc.strategies.map((s, index) => {
    const locked = !plan.all && (plan.none || index >= plan.n);
    if (!locked) {
      open.add(s.id);
      if (!s.locked) return s;
      const copy = { ...s };
      delete copy.locked;
      return copy;
    }
    /* Same shell the server sends: card metadata only, no lesson or passage. */
    return {
      id: s.id, icon: s.icon, level: s.level,
      title: s.title, blurb: s.blurb, minutes: s.minutes,
      counts: s.counts, locked: true,
    };
  });
  lastReadingOpen = open;
  return { ...doc, strategies };
}
function applyReadingLoopGate(doc) {
  if (!doc || !doc.passages) return doc;
  const plan = lessonPlan('reading');
  if (plan.all) return doc;
  const passages = {};
  Object.keys(doc.passages).forEach((id) => {
    if (!plan.none && lastReadingOpen && lastReadingOpen.has(id)) {
      passages[id] = doc.passages[id];
    }
  });
  return { ...doc, passages };
}
function applyBooksGate(doc) {
  if (!doc || !Array.isArray(doc.books)) return doc;
  const plan = lessonPlan('books');
  const books = doc.books.map((book) => {
    const lessons = (book.lessons || []).map((lesson, index) => {
      const locked = !plan.all && (plan.none || index >= plan.n);
      if (locked) {
        const counts = lesson.counts || {
          words: (lesson.words || []).length,
          examples: (lesson.examples || []).length,
          exercises: (lesson.exercises || []).length,
          exam: (lesson.exam || []).length,
        };
        return {
          n: lesson.n, title: lesson.title, title_fa: lesson.title_fa,
          section: lesson.section, chapter: lesson.chapter,
          counts, locked: true,
        };
      }
      if (!lesson.locked) return lesson;
      const copy = { ...lesson };
      delete copy.locked;
      return copy;
    });
    return { ...book, lessons };
  });
  return { ...doc, books };
}
/* Public content files that rarely change are kept as text in IndexedDB. The
   next start parses the stored copy at once and refreshes it in the
   background, so the learner never waits on a large JSON parse over the
   network. Gated files (grammar, vocabulary, bbc, daily, listen_map, reading,
   reading_loop, books) are always asked from the server first; their stored
   copy is only an offline fallback. */
const STATIC_JSON = new Set(['kids', 'wordquest', 'heroquest', 'stories',
  'phrases', 'listening', 'travel', 'journeys', 'path',
  'foxes', 'level_test', 'spell', 'corrections']);
const _refreshing = new Set();
function refreshJSONInBackground(name) {
  if (_refreshing.has(name)) return;
  _refreshing.add(name);
  fetch('/api/' + name, { headers: authHeaders() }).then((r) => (r.ok ? r.text() : null)).then((text) => {
    if (!text) return;
    try { JSON.parse(text); ContentCache.put(name, text); } catch (e) { /* bad JSON is ignored */ }
  }).catch(() => {}).finally(() => { _refreshing.delete(name); });
}

/* Ask the service worker to keep pages the learner is likely to open next.
   It runs inside idle time: never during a tap, a scroll or a first paint.
   Without a controlling worker the same URLs warm the HTTP cache instead. */
const IdlePrefetch = (() => {
  const seen = new Set();
  let queue = [];
  let timer = 0;
  function run() {
    timer = 0;
    const urls = queue.filter((url) => !seen.has(url));
    queue = [];
    urls.forEach((url) => seen.add(url));
    if (!urls.length) return;
    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then((reg) => {
          const worker = navigator.serviceWorker.controller || (reg && reg.active);
          if (worker && worker.postMessage) {
            worker.postMessage({ type: 'prefetch', urls });
          } else {
            urls.forEach((url) => { try { fetch(url, { credentials: 'same-origin' }).catch(() => {}); } catch (e) {} });
          }
        }).catch(() => {});
      }
    } catch (e) { /* no service worker: nothing to prefetch */ }
  }
  function add(list) {
    const items = Array.isArray(list) ? list : [list];
    items.forEach((url) => { if (url && !seen.has(url) && queue.indexOf(url) < 0) queue.push(String(url)); });
    if (!queue.length || timer) return;
    if ('requestIdleCallback' in window) {
      timer = requestIdleCallback(run, { timeout: 4000 }) || 1;
    } else {
      timer = setTimeout(run, 1800);
    }
  }
  return { add };
})();

const loadJSON = (name) => (_json[name] ||= (async () => {
  /* A verified content package, if one has been downloaded, is the copy to
     read. It only ever contains fully hash-checked files, and the bundled or
     server copy remains the fallback. */
  try {
    if (window.Cloud && Cloud.enabled && Cloud.content) {
      const cached = await Cloud.content.cached(name);
      if (cached) return cached;
    }
  } catch (e) { /* fall through to the normal source */ }
  const base = String(name).split('?')[0];
  const staticFile = STATIC_JSON.has(base);
  if (staticFile) {
    const stored = await ContentCache.get(name);
    if (stored && stored.text) {
      refreshJSONInBackground(name);
      try { return JSON.parse(stored.text); } catch (e) { /* a bad copy is ignored */ }
    }
  }
  try {
    const r = await fetch('/api/' + name, { headers: authHeaders() });
    if (!r.ok) throw new Error(name + ' could not be read (HTTP ' + r.status + ')');
    const text = await r.text();
    if (staticFile) {
      try { JSON.parse(text); ContentCache.put(name, text); } catch (e) { /* ignore */ }
    }
    return JSON.parse(text);
  } catch (err) {
    /* Offline or a short outage: serve the stored copy when there is one. */
    const stored = await ContentCache.get(name);
    if (stored && stored.text) {
      try { return JSON.parse(stored.text); } catch (e) { /* fall through */ }
    }
    throw err;
  }
})());

/* The same read, shared while it is in the air.

   Phonetics and Listening are each drawn twice on start-up - once by the
   boot reader and once by the panel that owns them - and each caller fetched
   its own copy, so those two files crossed the wire twice per load for 52 KB
   of identical JSON. Only a request that is still in progress is shared: the
   entry is dropped as soon as it settles, so a panel opened later still
   re-reads its data the way it always did. */
/* The word files are per-tier: a guest copy must never serve a signed-in
   reader, or the other way round. Sign-in and sign-out drop these entries
   so the next read asks the server again under the new entitlement. */
const clearJsonCache = (names) => {
  (names || []).forEach((name) => {
    Object.keys(_json).forEach((key) => {
      if (key === name || key.indexOf(name + '?') === 0) delete _json[key];
    });
  });
};
/* Store data that was just read from the server, so the next loadJSON call
   reuses it instead of making a second request. */
const primeJSON = (name, data) => {
  _json[name] = Promise.resolve(data);
  if (STATIC_JSON.has(String(name).split('?')[0])) {
    try { ContentCache.put(name, JSON.stringify(data)); } catch (e) { /* best effort */ }
  }
};


/* ----------------------------------------------------------------------------
 * THE LOCAL TUTOR
 * The server's chat route asks the AI gateway and falls back to server/tutor.js.
 * In the APK, or whenever that server cannot be reached, fetch('/api/chat')
 * throws before any route runs. This is the same small tutor on the device: it
 * reads the compact glossary/grammar/phrase data bundled into the page, so a
 * message always gets an answer instead of the "is the server running?" error.
 * -------------------------------------------------------------------------- */
const LocalTutor = (() => {
  let data = window.FluentifyLocalChat || {};
  let dataPromise = null;
  function ensureData() {
    if (window.FluentifyLocalChat) {
      if (data !== window.FluentifyLocalChat) { data = window.FluentifyLocalChat; buildData(); }
      return Promise.resolve();
    }
    if (!dataPromise) {
      dataPromise = new Promise((resolve) => {
        const tag = document.createElement('script');
        tag.src = 'app/local-chat.js';
        tag.async = true;
        tag.onload = () => { data = window.FluentifyLocalChat || data; buildData(); resolve(); };
        tag.onerror = () => { dataPromise = null; resolve(); };
        document.head.appendChild(tag);
      });
    }
    return dataPromise;
  }
  const norm = (text) => String(text || '').toLowerCase()
    .replace(/[^a-z\u0600-\u06ff\s']/g, ' ').replace(/\s+/g, ' ').trim();
  const FA_RE = /[\u0600-\u06FF]/;
  const toPersianDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const fromPersianDigits = (s) => String(s || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const detectLang = (text) => (FA_RE.test(String(text || '')) ? 'fa' : 'en');
  function normalizeFa(text) {
    let t = fromPersianDigits(String(text || ''));
    t = t.replace(/\u200c/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
    t = t.replace(/[\u064b-\u0652\u0670]/g, '');
    return t.replace(/\s+/g, '').trim();
  }
  function normalizeEn(text) {
    return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}_\s']/gu, '').trim();
  }
  const normalizeWord = (text) => normalizeEn(normalizeFa(text));
  function isSubsequence(short, long) {
    let at = 0;
    for (const ch of short) {
      at = long.indexOf(ch, at);
      if (at === -1) return false;
      at += ch.length;
    }
    return true;
  }
  function editDistance(a, b) {
    if (a === b) return 0;
    if (a.length < b.length) [a, b] = [b, a];
    let previous = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const current = [i];
      for (let j = 1; j <= b.length; j += 1) {
        current.push(Math.min(previous[j] + 1, current[j - 1] + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
      }
      previous = current;
    }
    return previous[b.length];
  }
  const LEX_POS_FA = {noun: 'اسم', verb: 'فعل', adjective: 'صفت', adverb: 'قید'};
  const LEX_FORM_LABEL = {
    past: 'past', past_participle: 'past participle', '3rd_present': '3rd person',
    gerund: '-ing form', plural: 'plural', comparative: 'comparative',
    superlative: 'superlative', non_3rd_present: 'present',
  };
  const BRITISH_TO_AMERICAN = {
    petrol: 'gas', queue: 'line', lift: 'elevator', flat: 'apartment',
    biscuit: 'cookie', autumn: 'fall', fortnight: 'two weeks', chips: 'fries',
    crisps: 'chips', sweets: 'candy', rubbish: 'trash', timetable: 'schedule',
    holiday: 'vacation', film: 'movie', cinema: 'movie theater', jumper: 'sweater',
    nappy: 'diaper', pram: 'stroller', cooker: 'stove', tap: 'faucet',
    bin: 'trash can', wardrobe: 'closet', torch: 'flashlight', chemist: 'pharmacy',
    postcode: 'zip code', maths: 'math', lorry: 'truck', motorway: 'highway',
    pavement: 'sidewalk', trainers: 'sneakers', colour: 'color',
    favourite: 'favorite', centre: 'center', theatre: 'theater',
    organise: 'organize', realise: 'realize', travelling: 'traveling',
    cancelled: 'canceled', programme: 'program', practise: 'practice',
    licence: 'license', defence: 'defense',
  };
  const lexShardNames = (word) => {
    const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    if (w.length >= 3) return [w.slice(0, 3), w.slice(0, 2)];
    if (w.length === 2) return [w];
    if (w.length === 1) return [w + '_'];
    return [];
  };

  const DEFINITION_ASK_RE = /\b(?:define|definition of|meaning of|what does|what's the meaning|what is the meaning)\b/i;
  const LEX_SYNONYMS_RE = /\b(?:synonyms?|similar words?|other words? for|another word for|words? like)\b/i;
  const LEX_SYNONYMS_FA = ['مترادف', 'هم معنی', 'هم‌معنی', 'هممعنی'];
  const LEX_ANTONYMS_RE = /\b(?:antonyms?|opposite of|opposite to|opposites|contrary of)\b/i;
  const LEX_ANTONYMS_FA = ['متضاد', 'مخالف', 'برعکس'];
  const LEX_FORMS_RE = /\b(?:forms? of|inflections? of|verb forms? of)\b/i;
  const LEX_FORM_ASKS = [
    [/\bpast participle of\b/i, 'past_participle'],
    [/\bpast (?:simple|tense|form) of\b/i, 'past'],
    [/\b(?:plural|plural form) of\b/i, 'plural'],
    [/\b(?:ing form|-ing form|gerund) of\b/i, 'gerund'],
    [/\bcomparative of\b/i, 'comparative'],
    [/\bsuperlative of\b/i, 'superlative'],
    [/\bthird person(?: singular)?(?: form)? of\b/i, '3rd_present'],
  ];
  const LEX_CONTEXT_RE = /\b(?:in|inside|within)\s+(?:the\s+|a\s+|an\s+)?(.{2,50})$/i;
  const LEX_ALL_RE = /\b(?:all|every|each)\s+(?:the\s+|its\s+|of\s+the\s+)?(?:meanings?|senses?|uses?)\b/i;
  const LEX_ALL_FA = /(?:همه|تمام|کل)\s*[ی\u0654\u200c]*\s*(?:معنی|معانی|معنی\u200cها|کاربرد)/;
  const LEX_ALL_PATTERNS = [
    /(?:all|every|each)\s+(?:the\s+)?(?:meanings?|senses?)\s+(?:of|for)\s+(.+)/i,
    /(?:meanings?|senses?)\s+of\s+(.+?)\s+(?:all|every|together)/i,
    /(.+?)\s+(?:has|have)\s+(?:many|several|multiple)\s+meanings/i,
    /(?:همه|تمام|کل)\s*[ی\u0654\u200c]*\s*(?:معنی|معانی|معنی\u200cها)(?:ی|های|ه)?\s*(.+)/,
    /([A-Za-z][A-Za-z'\- ]{0,40}?)\s*(?:همه\s*)?(?:معنی|معانی)(?:ها|های|ش|یش|ی)?/,
  ];
  const LEX_SYN_PATTERNS = [
    /synonyms? (?:of|for)\s+(.+)/i,
    /(?:similar|other) words? (?:for|to)\s+(.+)/i,
    /another word for\s+(.+)/i,
    /words? like\s+(.+)/i,
    /(?:مترادف|هم‌?معنی)\s*(?:های|ها|ی|کلمه|واژه)?\s*(.+)/,
  ];
  const LEX_ANT_PATTERNS = [
    /antonyms? (?:of|for)\s+(.+)/i,
    /(?:opposites?|contrary) (?:of|to)\s+(.+)/i,
    /(?:متضاد|مخالف|برعکس)\s*(?:های|ها|ی|کلمه|واژه)?\s*(.+)/,
  ];
  const LEX_FORM_PATTERNS = {
    past: [/past (?:simple|tense|form) of\s+(.+)/i, /(?:ماضی|گذشته)\s*(.+)/],
    past_participle: [/past participle of\s+(.+)/i, /اسم مفعول\s*(.+)/],
    plural: [/plural of\s+(.+)/i, /جمع\s*(.+)/],
    gerund: [/(?:ing form|-ing form|gerund) of\s+(.+)/i],
    comparative: [/comparative of\s+(.+)/i],
    superlative: [/superlative of\s+(.+)/i],
    '3rd_present': [/third person(?: singular)?(?: form)? of\s+(.+)/i],
  };
  const LEX_EXAMPLE_PATTERNS = [
    /examples? (?:with|of|for|using)\s+(.+)/i,
    /sentences? (?:with|using)\s+(.+)/i,
    /(?:use|using) (.+?) in (?:a|the|one) sentence/i,
    /چند مثال با\s+(.+)/,
    /مثال(?:ی|های)? با\s+(.+)/,
  ];
  const LEX_TARGET_TRIM = /\s*(?:رو\s*)?(?:بگو|بگویید|بگین|بگید|چیه|چیست|چی|هست|را|کلمه|واژه|یعنی|چه)\s*$/u;
  const LEX_STOP = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'of', 'to',
    'for', 'with', 'from', 'by', 'as', 'is', 'are', 'was', 'were', 'be',
    'been', 'being', 'it', 'its', 'this', 'that', 'these', 'those', 'i',
    'you', 'he', 'she', 'we', 'they', 'my', 'your', 'his', 'her', 'our',
    'their', 'me', 'him', 'them', 'do', 'does', 'did', 'what', 'which',
    'mean', 'means', 'meaning', 'word', 'sentence', 'use', 'used', 'using',
    'say', 'said', 'tell', 'explain', 'please', 'can', 'could', 'would',
    'should', 'how', 'when', 'where', 'why', 'there', 'here', 'not',
  ]);
  const LOOKUP_ASK_RE = /\b(?:translate|define|definition of|meaning of|what does|means)\b/i;
  const LOOKUP_ASK_FA = ['معنی', 'ترجمه', 'به انگلیسی'];
  const EN_LOOKUP_PATTERNS = [
    /explain (?:the )?(?:word |meaning of )?(.+)/i,
    /\b(?:pronunciation|pronounce|how to pronounce)\s+(?:of\s+)?(.+)/i,
    /what is the (?:english|persian|farsi) (?:word|translation) for\s+(.+)/i,
    /how do (?:i|you) say\s+(.+?)\s+in\s+(?:english|persian|farsi)/i,
    /how (?:do|can) i say\s+(.+)/i,
    /how to say\s+(.+)/i,
    /what does\s+(.+?)\s+means?\b/i,
    /meaning of\s+(.+)/i,
    /define\s+(.+)/i,
    /translate\s+(.+?)(?:\s+(?:to|in)\s+(?:english|persian|farsi))?$/i,
    /what(?:'s| is| are)\s+(.+?)\s+in\s+(english|persian|farsi)\s*[?.!]*$/i,
    /(.+?)\s+in\s+(english|persian|farsi)\s*[?.!]*$/i,
  ];
  const FA_LOOKUP_PATTERNS = [
    /تلفظ\s+(.+)/,
    /معنی\s+(.+?)\s*(?:چیه|چیست|هست)/,
    /معنی\s+(.+)/,
    /(.+?)\s*یعنی\s*چه/,
    /(?:چطوری|چطور|چجوری)\s+(.+?)\s*بگم/,
    /(.+?)\s*رو\s*(?:بگو|بگویم|بگید|بگین)\s*[؟?.!]*$/,
    /ترجمه\s+(.+)/,
    /کلمه\s+(.+?)\s*(?:چیه|چیست)/,
    /(.+?)\s+به\s+(?:انگلیسی|فارسی)/,
    /به\s+(?:انگلیسی|فارسی)\s+(.+)/,
    /(.+?)\s*(?:چیه|چیست)$/,
  ];
  const LOOKUP_STOPWORDS = new Set([
    'it', 'this', 'that', 'is', 'are', 'mean', 'means', 'the', 'a', 'an',
    'what', 'which', 'word', 'translate', 'define',
    'این', 'اون', 'است', 'چیه', 'چیست', 'کلمه', 'معنی',
    'اسمت', 'نامت', 'اسم', 'تو', 'شما', 'من', 'خودت',
    'بگو', 'بگویم', 'بگم', 'بگید', 'بگین', 'بگویید',
  ]);

  /* The lexicon is fetched one shard at a time from lexicon/ (served by the
     server and packed in the APK), so the full 70,392-word dictionary is
     available offline without putting 18 MB into the page itself. */
  const Lexicon = (() => {
    const shards = new Map();
    const loading = new Map();
    let indexNames = null;
    let indexPromise = null;
    let faDoc = null;
    let faPromise = null;
    let formsDoc = null;
    let formsPromise = null;
    const fetchJSON = async (url) => {
      const res = await fetch(url, {credentials: 'same-origin'});
      if (!res.ok) throw new Error('missing ' + url);
      return res.json();
    };
    async function loadShard(name) {
      if (shards.has(name)) return shards.get(name);
      if (loading.has(name)) return loading.get(name);
      const job = fetchJSON('lexicon/' + name + '.json')
        .catch(() => null)
        .then((doc) => { shards.set(name, doc); loading.delete(name); return doc; });
      loading.set(name, job);
      return job;
    }
    async function loadForms() {
      if (formsDoc !== null) return formsDoc;
      if (!formsPromise) {
        formsPromise = fetchJSON('lexicon/_forms.json')
          .then((doc) => (doc && doc.f) || {})
          .catch(() => ({}));
      }
      try { formsDoc = await formsPromise; } catch (e) { formsDoc = {}; }
      return formsDoc;
    }
    async function loadFor(text) {
      if (indexNames === null) {
        if (!indexPromise) {
          indexPromise = fetchJSON('lexicon/_index.json')
            .then((doc) => new Set((doc && doc.names) || []))
            .catch(() => new Set());
        }
        try { indexNames = await indexPromise; } catch (e) { indexNames = new Set(); }
      }
      if (faDoc === null && FA_RE.test(String(text || ''))) {
        if (!faPromise) faPromise = fetchJSON('lexicon/_fa.json').catch(() => null);
        try { faDoc = await faPromise; } catch (e) { faDoc = null; }
      }
      let forms = {};
      try { forms = await loadForms(); } catch (e) { forms = {}; }
      const jobs = [];
      const queue = (word) => {
        for (const name of lexShardNames(word)) {
          if (indexNames.size && !indexNames.has(name)) continue;
          if (shards.has(name) || loading.has(name)) continue;
          jobs.push(loadShard(name));
        }
      };
      const words = String(text || '').match(/[A-Za-z][A-Za-z'’-]*/g) || [];
      for (const word of words) {
        queue(word);
        const base = forms[normalizeWord(word)];
        if (base) queue(base);
      }
      if (faDoc && faDoc.p) {
        const faWords = String(text || '').match(/[\u0600-\u06FF\u200c]+/g) || [];
        for (const token of faWords) {
          for (const head of (faDoc.p[normalizeFa(token)] || [])) queue(head);
        }
      }
      if (jobs.length) await Promise.all(jobs);
    }
    const shard = (name) => (shards.has(name) ? shards.get(name) : null);
    const persianIndex = () => ((faDoc && faDoc.p) || {});
    const formBase = (key) => ((formsDoc && formsDoc[key]) || '');
    return {loadFor, shard, persianIndex, formBase};
  })();

  function lexFind(word) {
    const key = normalizeWord(word);
    if (!key || !/^[a-z][a-z' -]*$/.test(key)) return null;
    for (const name of lexShardNames(key)) {
      const s = Lexicon.shard(name);
      if (s && s.w && Object.prototype.hasOwnProperty.call(s.w, key)) return {head: key, entry: s.w[key]};
    }
    for (const name of lexShardNames(key)) {
      const s = Lexicon.shard(name);
      if (!s || !s.f) continue;
      const base = s.f[key];
      if (base && s.w && Object.prototype.hasOwnProperty.call(s.w, base)) return {head: base, entry: s.w[base]};
    }
    const irregular = Lexicon.formBase(key);
    if (irregular) {
      for (const name of lexShardNames(irregular)) {
        const s = Lexicon.shard(name);
        if (s && s.w && Object.prototype.hasOwnProperty.call(s.w, irregular)) return {head: irregular, entry: s.w[irregular]};
      }
    }
    return null;
  }
  function lexNear(word, limit = 3) {
    const key = normalizeWord(word);
    if (key.length < 3) return [];
    const maxDist = key.length <= 5 ? 1 : 2;
    const found = [];
    for (const name of lexShardNames(key)) {
      const s = Lexicon.shard(name);
      if (!s || !s.w) continue;
      for (const candidate of Object.keys(s.w)) {
        if (Math.abs(candidate.length - key.length) > maxDist) continue;
        const dist = editDistance(key, candidate);
        if (!dist || dist > maxDist) continue;
        let shared = 0;
        while (shared < key.length && shared < candidate.length && key[shared] === candidate[shared]) shared += 1;
        found.push([dist, isSubsequence(key, candidate) ? 0 : 1, -shared, candidate]);
      }
    }
    found.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] ||
      (a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0));
    const out = [];
    for (const row of found) {
      if (!out.includes(row[3])) out.push(row[3]);
      if (out.length === limit) break;
    }
    return out;
  }
  const lexPersian = (word) => Lexicon.persianIndex()[normalizeFa(word)] || [];
  const lexPosText = (entry, lang) => {
    const pos = entry.p || [];
    if (!pos.length) return '';
    return lang === 'fa' ? pos.map((p) => LEX_POS_FA[p] || p).join('، ') : pos.join(', ');
  };
  const lexIpa = (entry) => {
    const ipa = entry.i || {};
    const us = ipa.us, uk = ipa.uk;
    if (us && uk && us !== uk) return ` /${us}/ (US) · /${uk}/ (UK)`;
    if (us || uk) return ` /${us || uk}/`;
    return '';
  };
  const lexSenseScore = (sense, tokens) => {
    const hay = [sense[1] || '', sense[3] || '', sense[2] || ''].join(' ');
    const words = hay.toLowerCase().match(/[a-z']{2,}/g) || [];
    let score = 0;
    for (const w of new Set(words)) if (tokens.has(w)) score += 1;
    return score;
  };
  function formatLexEntry(head, entry, asked, lang, context = null, contextText = '') {
    const senses = entry.s || [];
    let best = null;
    if (context && context.size) {
      const scored = senses.map((s, i) => [lexSenseScore(s, context), i])
        .sort((a, b) => (a[0] !== b[0] ? b[0] - a[0] : a[1] - b[1]));
      if (scored.length && scored[0][0] > 0) best = scored[0][1];
    }
    const askedNorm = normalizeWord(asked);
    const askedFa = FA_RE.test(String(asked || ''));
    const headOnly = askedNorm === head || askedFa;
    const label = headOnly ? `**${head}**` : `**${asked}** → **${head}**`;
    let line = `📖 ${label}${lexIpa(entry)}`;
    const posEn = lexPosText(entry, 'en');
    if (posEn) line += ` — ${posEn}`;
    if (senses.length > 1) line += ` · ${senses.length} meanings`;
    const lines = [line];
    const american = BRITISH_TO_AMERICAN[askedNorm] || BRITISH_TO_AMERICAN[String(head).toLowerCase()];
    if (american) lines.push(`   ↲ American English: **${american}**` + (askedFa ? ' (British English)' : ''));
    const faBits = [];
    if (askedFa && askedNorm !== head) faBits.push(asked);
    const posFa = lexPosText(entry, 'fa');
    if (posFa && lang === 'fa') faBits.push(posFa);
    if (senses.length > 1 && lang === 'fa') faBits.push(`${toPersianDigits(senses.length)} معنی`);
    if (faBits.length) lines.push(`   ↲ ${faBits.join(' · ')}`);
    const shownCount = Math.min(senses.length, Math.max(3, (best === null ? 0 : best) + 1));
    for (let i = 0; i < shownCount; i += 1) {
      const shown = i + 1;
      const sense = senses[i] || [];
      const definition = sense[1] || '';
      const meaning = sense[2] || '';
      const example = sense[3] || '';
      const mark = best !== null && i === best ? ' ★' : '';
      const num = lang === 'fa' ? toPersianDigits(shown) : String(shown);
      if (meaning && definition) {
        lines.push(`   ${num}. ${meaning}${mark}`);
        lines.push(`      ${definition}`);
      } else {
        lines.push(`   ${meaning ? num : shown}. ${meaning || definition}${mark}`);
      }
      if (example) lines.push(`      ▸ ${example}`);
    }
    if (context && best !== null) {
      const num = lang === 'fa' ? toPersianDigits(best + 1) : String(best + 1);
      lines.push(lang === 'fa'
        ? `   ↲ در جمله تو، معنی ${num} مناسب‌تر است.`
        : `   ↲ In your sentence, sense ${num} fits best.`);
    } else if (context) {
      const said = String(contextText || '').replace(/^[ .?!؟،]+|[ .?!؟،]+$/g, '');
      lines.push(lang === 'fa'
        ? `   ↲ برای «${said}» معنی‌ای ثبت نکرده‌ام — این‌ها معنی‌های موجودند.`
        : `   ↲ I have no sense recorded for “${said}” — these are the meanings I have.`);
    }
    return lines.join('\n');
  }
  function formatLexAll(head, entry, asked, lang) {
    const senses = entry.s || [];
    const askedNorm = normalizeWord(asked);
    const askedFa = FA_RE.test(String(asked || ''));
    const headOnly = askedNorm === head || askedFa;
    const label = headOnly ? `**${head}**` : `**${asked}** → **${head}**`;
    if (!senses.length) {
      return lang === 'fa' ? `📖 ${label} — معنی‌ای برای این واژه ثبت نشده است.`
        : `📖 ${label} — no meanings are recorded for this word.`;
    }
    const lead = lang === 'fa' ? `${toPersianDigits(senses.length)} معنی`
      : `${senses.length} meaning${senses.length > 1 ? 's' : ''}`;
    const lines = [`📖 ${label}${lexIpa(entry)} — ${lead}`];
    const posLine = lexPosText(entry, lang === 'fa' ? 'fa' : 'en');
    if (posLine) lines.push(`   ${posLine}`);
    let current = null;
    senses.forEach((raw, idx) => {
      const i = idx + 1;
      const sense = raw || [];
      const pos = sense[0] || '';
      const definition = sense[1] || '';
      const meaning = sense[2] || '';
      const example = sense[3] || '';
      if (pos !== current) {
        current = pos;
        lines.push('');
        lines.push(lang === 'fa' ? `  ▸ ${LEX_POS_FA[pos] || pos}` : `  ▸ ${pos}`);
      }
      const num = lang === 'fa' ? toPersianDigits(i) : String(i);
      if (meaning && definition) {
        lines.push(`   ${num}. ${meaning}`);
        lines.push(`      ${definition}`);
      } else {
        lines.push(`   ${i}. ${meaning || definition}`);
        if (!meaning) lines.push(lang === 'fa' ? '      (معنی فارسی ثبت نشده)' : '      (no Persian gloss recorded)');
      }
      if (example) lines.push(`      ▸ ${example}`);
    });
    return lines.join('\n');
  }
  function formatLexRelations(head, entry, lang, kind) {
    const groups = entry[kind] || {};
    const syn = kind === 'y';
    const title = lang === 'fa'
      ? `${syn ? '🔗 مترادف‌های' : '⚖️ متضادهای'} **${head}**`
      : `${syn ? '🔗 synonyms of' : '⚖️ opposites of'} **${head}**`;
    if (!Object.keys(groups).length) {
      return title + '\n' + (lang === 'fa'
        ? '   ↲ در واژه‌نامه ثبت نشده است.' : '   ↲ none are recorded in my dictionary.');
    }
    const lines = [title];
    for (const pos of Object.keys(groups)) {
      const words = groups[pos] || [];
      if (!words.length) continue;
      const label = lang === 'fa' ? (LEX_POS_FA[pos] || pos) : pos;
      lines.push(`   • (${label}) ${words.slice(0, 8).join(' · ')}`);
    }
    return lines.join('\n');
  }
  function formatLexExamples(head, entry, lang) {
    const examples = (entry.s || []).map((s) => s[3] || '').filter(Boolean);
    if (!examples.length) {
      return lang === 'fa' ? `🔎 برای **${head}** جمله‌ای ثبت نشده.`
        : `🔎 My dictionary records no example sentence for **${head}**.`;
    }
    const lines = [lang === 'fa' ? `📖 **${head}** — مثال‌ها` : `📖 **${head}** — examples`];
    for (const example of examples.slice(0, 2)) lines.push(`   ▸ ${example}`);
    return lines.join('\n');
  }
  function formatLexForms(head, entry, lang, only = null) {
    const forms = entry.f || [];
    if (only) {
      const hits = forms.filter((f) => f[1] === only).map((f) => f[0]);
      const label = LEX_FORM_LABEL[only] || only;
      if (hits.length) {
        return lang === 'fa' ? `🔤 **${head}** — ${label}: ${hits.join('، ')}`
          : `🔤 ${label} of **${head}** → ${hits.join(', ')}`;
      }
      return lang === 'fa' ? `🔤 برای **${head}** شکل «${label}» ثبت نشده.`
        : `🔤 My dictionary records no ${label} for **${head}**.`;
    }
    if (!forms.length) {
      return lang === 'fa' ? `🔤 برای **${head}** شکلی ثبت نشده.`
        : `🔤 My dictionary records no inflected forms for **${head}**.`;
    }
    const lines = [lang === 'fa' ? `🔤 صورت‌های **${head}**` : `🔤 forms of **${head}**`];
    for (const [name, ftype] of forms.slice(0, 8)) {
      const label = LEX_FORM_LABEL[ftype] || ftype || 'form';
      lines.push(`   • ${label}: ${name}`);
    }
    return lines.join('\n');
  }
  function extractLookupTarget(text, lang) {
    const patterns = lang === 'fa'
      ? FA_LOOKUP_PATTERNS.concat(EN_LOOKUP_PATTERNS)
      : EN_LOOKUP_PATTERNS.concat(FA_LOOKUP_PATTERNS);
    for (const p of patterns) {
      const m = String(text).match(p);
      if (!m) continue;
      const target = String(m[1] || '')
        .replace(/^[\s.?!؟،,;:"'«»()[\]]+|[\s.?!؟،,;:"'«»()[\]]+$/g, '').trim();
      if (target) return target;
    }
    return null;
  }
  function lexTarget(text, patterns) {
    for (const p of patterns) {
      const m = String(text).match(p);
      if (!m) continue;
      let target = String(m[1] || '')
        .replace(/^[ .?!؟،,;:"'«»()[\]]+|[ .?!؟،,;:"'«»()[\]]+$/g, '');
      for (let i = 0; i < 3; i += 1) {
        const trimmed = target.replace(LEX_TARGET_TRIM, '').trim();
        if (trimmed === target) break;
        target = trimmed;
      }
      if (target) return target;
    }
    return null;
  }
  function lexResolve(target) {
    if (!target) return null;
    const candidates = [target].concat(String(target).trim().split(/\s+/).reverse());
    for (const candidate of candidates) {
      const found = lexFind(candidate);
      if (found) return {asked: candidate, head: found.head, entry: found.entry};
    }
    return null;
  }
  const isDefinitionAsk = (text) => DEFINITION_ASK_RE.test(String(text || ''));
  const isLookupAsk = (text) => LOOKUP_ASK_RE.test(String(text || '').toLowerCase()) ||
    LOOKUP_ASK_FA.some((w) => String(text || '').includes(w));
  const isLookupStopword = (word) => LOOKUP_STOPWORDS.has(normalizeWord(word));
  function lexLookupReply(word, lang) {
    const found = lexFind(word);
    if (found) return formatLexEntry(found.head, found.entry, word, lang);
    if (detectLang(word) === 'fa') {
      const heads = lexPersian(word);
      if (heads.length) {
        const hit = lexFind(heads[0]);
        if (hit) return formatLexEntry(hit.head, hit.entry, word, lang);
      }
    }
    const close = lexNear(word);
    if (close.length) {
      const hit = lexFind(close[0]);
      if (hit) {
        const lead = lang === 'fa'
          ? `🤔 «${word}» را ندارم — منظورت **${hit.head}** بود؟`
          : `🤔 I don't have "${word}" — did you mean **${hit.head}**?`;
        return `${lead}\n${formatLexEntry(hit.head, hit.entry, hit.head, lang)}`;
      }
    }
    return null;
  }
  function handleLexicon(text, lang) {
    const raw = String(text || '');
    let target = lexTarget(raw, LEX_EXAMPLE_PATTERNS);
    if (target) {
      const resolved = lexResolve(target);
      if (resolved) return formatLexExamples(resolved.head, resolved.entry, lang);
    }
    if (LEX_ALL_RE.test(raw) || LEX_ALL_FA.test(raw)) {
      target = lexTarget(raw, LEX_ALL_PATTERNS);
      const resolved = lexResolve(target);
      if (resolved) return formatLexAll(resolved.head, resolved.entry, target, lang);
    }
    for (const [pattern, formType] of LEX_FORM_ASKS) {
      if (!pattern.test(raw)) continue;
      target = lexTarget(raw, LEX_FORM_PATTERNS[formType] || []);
      const resolved = lexResolve(target);
      if (!resolved) continue;
      return formatLexForms(resolved.head, resolved.entry, lang, formType);
    }
    if (LEX_FORMS_RE.test(raw) || raw.includes('صورت‌های')) {
      target = lexTarget(raw, [/forms? of\s+(.+)/i, /inflections? of\s+(.+)/i]);
      const resolved = lexResolve(target);
      if (resolved) return formatLexForms(resolved.head, resolved.entry, lang);
    }
    for (const [patterns, kind, marker, markerFa] of [
      [LEX_SYN_PATTERNS, 'y', LEX_SYNONYMS_RE, LEX_SYNONYMS_FA],
      [LEX_ANT_PATTERNS, 'a', LEX_ANTONYMS_RE, LEX_ANTONYMS_FA],
    ]) {
      const askedNow = marker.test(raw) || markerFa.some((w) => raw.includes(w));
      if (!askedNow) continue;
      target = lexTarget(raw, patterns);
      const resolved = lexResolve(target);
      if (resolved) return formatLexRelations(resolved.head, resolved.entry, lang, kind);
    }
    if (isLookupAsk(raw)) {
      const context = raw.match(LEX_CONTEXT_RE);
      target = extractLookupTarget(raw, lang);
      if (context && target && target.split(/\s+/).length === 1) {
        const found = lexFind(target);
        if (found && (found.entry.s || []).length > 1) {
          const tokens = new Set(((context[1] || '').toLowerCase().match(/[a-z']{2,}/g) || [])
            .filter((w) => !LEX_STOP.has(w) && w !== normalizeWord(target)));
          if (tokens.size) return formatLexEntry(found.head, found.entry, target, lang, tokens, context[1]);
        }
      }
    }
    return null;
  }

  const enIndex = new Map();
  const faIndex = new Map();
  const domains = new Map();
  const phraseById = new Map();
  let phraseList = [];
  let listenList = [];
  function buildData() {
    enIndex.clear();
    faIndex.clear();
    domains.clear();
    (data.w || []).forEach((row) => {
      if (!row || !row[0]) return;
      const en = String(row[0]);
      const fa = String(row[1] == null ? '' : row[1]);
      const group = row[2] ? String(row[2]) : 'Vocabulary';
      const domainId = row[3] ? String(row[3]) : '';
      const groupFa = row[4] ? String(row[4]) : '';
      const entry = {en, fa, group, domainId};
      const enKey = norm(en);
      if (enKey && !enIndex.has(enKey)) enIndex.set(enKey, entry);
      const faKey = norm(fa);
      if (faKey && !faIndex.has(faKey)) faIndex.set(faKey, entry);
      if (domainId) {
        let domain = domains.get(domainId);
        if (!domain) {
          domain = {id: domainId, title: group, fa: groupFa, words: []};
          domains.set(domainId, domain);
        }
        domain.words.push([en, fa]);
      }
    });
    phraseList = Array.isArray(data.p)
      ? data.p.map((row, i) => ({ ...(row || {}), id: (row && row.id) || String(i) }))
      : Object.entries(data.p || {}).map(([id, row]) => ({ ...(row || {}), id }));
    phraseById.clear();
    phraseList.forEach((row) => phraseById.set(row.id, row));
    listenList = Array.isArray(data.l) ? data.l : [];
  }
  buildData();
  const phrasePairs = (row) => {
    if (!row || !Array.isArray(row.p) || !row.p.length) return [];
    return Array.isArray(row.p[0]) ? row.p : [row.p];
  };
  function lookup(text, index) {
    const words = text.split(' ');
    for (let size = Math.min(3, words.length); size >= 1; size -= 1) {
      for (let start = 0; start + size <= words.length; start += 1) {
        const key = words.slice(start, start + size).join(' ');
        if (index.has(key)) return index.get(key);
      }
    }
    return null;
  }
  function glossaryTarget(target) {
    const key = norm(target);
    if (!key) return null;
    return enIndex.get(key) || faIndex.get(key) || null;
  }
  function glossaryReply(found, asked) {
    const askedFa = detectLang(asked) === 'fa' && norm(asked) === norm(found.fa);
    if (askedFa) return '"' + found.fa + '" is "' + found.en + '".\nExample: ' + exampleFor(found.en);
    return found.en + ' — ' + found.fa + '\nExample: ' + exampleFor(found.en) +
      '\nIt belongs to the "' + found.group + '" word group.';
  }
  function grammarRowFor(text) {
    const wanted = norm(text);
    if (!wanted) return null;
    let best = null;
    for (const row of (data.g || [])) {
      if (!row || !row.t) continue;
      const names = [row.t].concat(row.k || []).map(norm).filter(Boolean);
      if (names.some((name) => name === wanted)) return row;
      for (const name of names) {
        if (name.length >= 4 && wanted.includes(name) &&
            (!best || name.length > best.len)) best = {row, len: name.length};
      }
    }
    return best ? best.row : null;
  }
  function grammarAnswer(text) {
    const row = grammarRowFor(text);
    if (!row) return null;
    const structure = (row.s || []).slice(0, 3).map((line) => '• ' + line).join('\n');
    return row.t + (row.fa ? ' (' + row.fa + ')' : '') + '\n' + structure +
      (row.e ? '\nExample: ' + row.e : '') +
      '\nOpen the Grammar panel for the practice and the exam.';
  }
  function exampleFor(word) {
    return 'Use "' + word + '" in a short sentence of your own.';
  }
  function lookupReply(raw, lang) {
    const target = extractLookupTarget(raw, lang);
    if (!target || isLookupStopword(target)) return null;
    const targetFa = detectLang(target) === 'fa';
    const single = !/\s/.test(target.trim());
    const asksDefinition = isDefinitionAsk(raw) || raw.includes('معنی') ||
      /pronunc|pronounc|تلفظ/i.test(raw);
    if (asksDefinition && single && !targetFa) {
      const found = lexFind(target);
      if (found && (found.entry.s || []).length) return formatLexEntry(found.head, found.entry, target, lang);
    }
    const taught = glossaryTarget(target);
    if (taught) return glossaryReply(taught, target);
    return lexLookupReply(target, lang);
  }
  const TOPIC_STOP = new Set([
    'the', 'a', 'an', 'and', 'or', 'about', 'for', 'of', 'to', 'in', 'on',
    'at', 'with', 'me', 'my', 'please', 'tell', 'show', 'give', 'what', 'are',
    'is', 'some', 'learn', 'open', 'explain', 'more',
  ]);
  const singularTopic = (word) => {
    const w = String(word || '').toLowerCase();
    if (w.length > 3 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    return w;
  };
  const topicTokens = (text) => norm(text).split(' ')
    .filter((w) => w && w.length >= 2 && !TOPIC_STOP.has(w)).map(singularTopic);
  const cleanQuery = (raw, text) => text
    .replace(/^(?:please\s+)?(?:tell me about|show me|what about|explain|open)\s+/, '')
    .replace(/\s+please$/, '').trim();
  const DOMAIN_ROUTES = {
    'idioms and sayings': ['idioms_b2', 'idioms_c2'],
    idioms: ['idioms_b2', 'idioms_c2'],
    sayings: ['idioms_b2', 'idioms_c2'],
    colors: ['colors'],
    animals: ['animals'],
    numbers: ['numbers'],
    'body parts': ['body'],
    body: ['body'],
    directions: ['directions_words'],
    clothes: ['clothing'],
    jobs: ['jobs'],
    house: ['house'],
    school: ['school'],
    shopping: ['shopping_clothes'],
    feelings: ['emotions'],
    health: ['body_health'],
    money: ['bank_money'],
    sport: ['sports'],
    sports: ['sports'],
  };
  const PHRASE_ROUTES = {
    slang: 'informal_slang',
    restaurant: 'restaurant',
    'how are you': 'greetings_intro',
    'thank you': 'compliments_thanks',
    'good night': 'greetings_intro',
    'days of the week': 'daily_routine',
  };
  const LISTEN_RE = /\blisten(?:ing)?\b[\s\S]*\b(a1|a2|b1|b2|c1|c2)\b|\b(a1|a2|b1|b2|c1|c2)\b[\s\S]*\blisten(?:ing)?\b/;
  const TOPIC_LOOKUP_RE = /\b(?:meaning|mean|means|translate|define|definition|synonym|antonym|examples?|plural|past tense of|past participle|comparative of|superlative of|third person|gerund|pronunciation|pronounce|how do i say|how to say|in persian|in farsi|in english|word for)\b|\u0645\u0639\u0646\u06cc|\u062a\u0631\u062c\u0645\u0647|\u062a\u0644\u0641\u0638|\u06cc\u0639\u0646\u06cc|\u0686\u0637\u0648\u0631/;
  const isTopicLookup = (text) => TOPIC_LOOKUP_RE.test(String(text || ''));

  function domainReply(ids) {
    const sections = [];
    let total = 0;
    for (const id of ids || []) {
      const domain = domains.get(id);
      if (!domain || !domain.words.length) continue;
      const lines = [domain.title + (domain.fa ? ' (' + domain.fa + ')' : '')];
      domain.words.slice(0, 5).forEach((word) => {
        lines.push('• ' + word[0] + ' — ' + word[1]);
      });
      sections.push(lines.join('\n'));
      total += domain.words.length;
    }
    if (!sections.length) return null;
    return sections.join('\n\n') + '\n\nOpen the Vocabulary panel for all ' + total + ' words.';
  }

  function phraseReply(id) {
    const row = phraseById.get(id);
    if (!row || !row.t) return null;
    const pairs = phrasePairs(row);
    const lines = [row.t + (row.fa ? ' (' + row.fa + ')' : '')];
    pairs.slice(0, 3).forEach((pair) => {
      lines.push('• ' + pair[0] + ' — ' + pair[1]);
    });
    lines.push('Open the Everyday sentences panel for all ' + pairsAll(row) + ' phrases.');
    return lines.join('\n');
  }
  function pairsAll(row) {
    return Number(row.n) || phrasePairs(row).length;
  }

  function phrasesOverview() {
    const lines = ['There are ' + phraseList.length +
      ' everyday phrase topics in the Everyday sentences panel.'];
    const picked = ['greetings_intro', 'daily_routine', 'travel', 'restaurant', 'small_talk'];
    const examples = [];
    picked.forEach((id) => {
      const row = phraseById.get(id);
      const pair = row && phrasePairs(row)[0];
      if (pair) examples.push('• ' + row.t + ': ' + pair[0] + ' — ' + pair[1]);
    });
    if (examples.length) {
      lines.push('A few examples:');
      lines.push(...examples);
    }
    lines.push('Open the Everyday sentences panel to browse every topic.');
    return lines.join('\n');
  }

  function listeningReply(levelId) {
    const id = String(levelId || '').toUpperCase();
    const level = listenList.find((row) =>
      String(row.id || '').toUpperCase() === id);
    if (!level) return null;
    const lines = [level.t + (level.fa ? ' (' + level.fa + ')' : '')];
    if (level.b) lines.push(level.b);
    (level.s || []).slice(0, 3).forEach((pair) => {
      lines.push('• ' + pair[0] + ' — ' + pair[1]);
    });
    lines.push('Open the Listening panel for all ' + (Number(level.n) || (level.s || []).length) + ' lines.');
    return lines.join('\n');
  }

  function phraseMatch(text) {
    const q = topicTokens(text);
    if (!q.length) return null;
    let best = null;
    for (const row of phraseList) {
      if (!row || !row.t) continue;
      const hay = new Set(topicTokens([
        String(row.id || '').replace(/_/g, ' '), row.t, ...(row.k || []),
      ].join(' ')));
      let hits = 0;
      q.forEach((token) => {
        if (hay.has(token)) hits += 1;
        else if (token.length >= 4 && [...hay].some((h) => h.length >= 4 && (h.includes(token) || token.includes(h)))) {
          hits += 0.5;
        }
      });
      if (!hits) continue;
      const exact = norm(row.t) === text ||
        (row.k || []).some((k) => norm(k) === text) ||
        String(row.id || '').replace(/_/g, ' ') === text;
      const score = hits / q.length + (exact ? 2 : 0);
      if (!best || score > best.score) best = {id: row.id, score};
    }
    return best && best.score >= 0.5 ? best : null;
  }

  function domainMatch(text) {
    const q = topicTokens(text);
    if (!q.length || q.length > 4) return [];
    let best = null;
    for (const domain of domains.values()) {
      if (!domain.words.length) continue;
      const hay = new Set(topicTokens([
        domain.id.replace(/_/g, ' '), domain.title,
      ].join(' ')));
      let hits = 0;
      q.forEach((token) => {
        if (hay.has(token)) hits += 1;
        else if (token.length >= 4 && [...hay].some((h) => h.length >= 4 && (h.includes(token) || token.includes(h)))) {
          hits += 0.5;
        }
      });
      if (!hits) continue;
      const exact = norm(domain.title) === text ||
        norm(domain.id.replace(/_/g, ' ')) === text;
      const score = hits / q.length + (exact ? 2 : 0);
      if (!best || score > best.score) best = {id: domain.id, score};
    }
    return best && best.score >= 0.5 ? [best.id] : [];
  }

  function topicReply(raw, text) {
    if (isTopicLookup(text)) return null;
    const q = cleanQuery(raw, text);
    const listen = String(raw || '').toLowerCase().match(LISTEN_RE);
    if (listen) {
      const reply = listeningReply(listen[1] || listen[2]);
      if (reply) return reply;
    }
    const grammarRow = grammarRowFor(q) || grammarRowFor(text);
    if (grammarRow) return grammarAnswer(grammarRow.t);
    if (q === 'phrases' || q === 'phrase' || q === 'sentence banks' || q === 'sentence bank') {
      return phrasesOverview();
    }
    if (DOMAIN_ROUTES[q]) {
      const reply = domainReply(DOMAIN_ROUTES[q]);
      if (reply) return reply;
    }
    if (PHRASE_ROUTES[q]) {
      const reply = phraseReply(PHRASE_ROUTES[q]);
      if (reply) return reply;
    }
    const phrase = phraseMatch(q);
    if (phrase) {
      const reply = phraseReply(phrase.id);
      if (reply) return reply;
    }
    const ids = domainMatch(q);
    if (ids.length) {
      const reply = domainReply(ids);
      if (reply) return reply;
    }
    return null;
  }

  async function load(message) {
    await ensureData();
    try { await Lexicon.loadFor(String(message || '')); } catch (e) { /* glossary still answers */ }
  }
  function reply(message) {
    if (window.FluentifyLocalChat && data !== window.FluentifyLocalChat) {
      data = window.FluentifyLocalChat;
      buildData();
    }
    const raw = String(message == null ? '' : message).trim();
    const text = norm(raw);
    const lang = detectLang(raw);
    if (!text) return 'Ask me for a word, a sentence, or a grammar point.';
    if (/^(hi|hello|hey|salam|سلام)\b/.test(text)) {
      return 'Hello. Ask me "meaning of trip", "how do I say سفر", or "present perfect".';
    }
    if (/^(help|what can you do|commands)\b/.test(text)) {
      return 'I can give a word\'s Persian meaning, define an English word, show its synonyms, ' +
        'opposites, forms and examples, find the English for a Persian word, ' +
        'explain a grammar topic, and share a practical phrase. Try "define apple".';
    }
    const lexReply = handleLexicon(raw, lang);
    if (lexReply) return lexReply;
    const topicAnswer = topicReply(raw, text);
    if (topicAnswer) return topicAnswer;
    const lookupFound = lookupReply(raw, lang);
    if (lookupFound) return lookupFound;
    const grammarReply = /grammar|tense|rule|present|past|future|article|preposition|verb|noun|adjective/.test(text)
      ? grammarAnswer(text) : null;
    if (grammarReply) return grammarReply;
    if (/how (do|can) i say|how to say|translate|english for|معنی|چطور/.test(text)) {
      const found = lookup(text, faIndex);
      if (found) return '"' + found.fa + '" is "' + found.en + '".\nExample: ' + exampleFor(found.en);
    }
    const found = lookup(text, enIndex);
    if (found) {
      return found.en + ' — ' + found.fa + '\nExample: ' + exampleFor(found.en) +
        '\nIt belongs to the "' + found.group + '" word group.';
    }
    for (const row of phraseList) {
      if (!row || !row.t) continue;
      const names = [row.t].concat(row.k || []).map(norm).filter(Boolean);
      if (names.some((name) => text.includes(name))) {
        const pair = phrasePairs(row)[0] || [];
        return pair[0] ? row.t + ': ' + pair[0] + (pair[1] ? '\n' + pair[1] : '')
          : row.t + ' is in the Everyday sentences panel.';
      }
    }
    const bare = raw.replace(/^[\s.?!؟،,;:"'«»()[\]]+|[\s.?!؟،,;:"'«»()[\]]+$/g, '').trim();
    if (bare && !/\s/.test(bare) && /[A-Za-z]/.test(bare)) {
      const dictFound = lexLookupReply(bare, lang);
      if (dictFound) return dictFound;
    }
    return 'I do not have that one yet. Try a single word, "meaning of <word>", ' +
      '"how do I say <Persian word>", or a grammar topic such as "present perfect".';
  }
  /* One word's dictionary entry, for the story reader's tap-a-word card:
     the headword, its IPA, parts of speech and the senses the lexicon holds
     (each a [pos, definition, Persian, example] row). Inflected forms such as
     "wanted" resolve to their headword through lexFind. */
  async function define(word) {
    const asked = String(word == null ? '' : word).trim();
    if (!asked) return null;
    try { await Lexicon.loadFor(asked); } catch (e) { return null; }
    const found = lexFind(asked);
    if (!found) return null;
    const entry = found.entry || {};
    const ipa = (entry.i && (entry.i.us || entry.i.uk)) || '';
    return {head: found.head, ipa, pos: entry.p || [], senses: entry.s || []};
  }
  return {reply, load, define};
})();

/* Every panel is its own scroll container and keeps its place while another
   section is open. The map survives section switches (and a page reload), and
   nested scrollers such as a listening transcript are kept per panel too. */
const ScrollMemory = (() => {
  const KEY = 'fluentify.scroll.v1';
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { store = {}; }
  const pending = new Map();
  const ignored = new WeakMap();
  const applying = new WeakSet();
  let persistTimer = 0;
  let ready = false;

  function persist() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
    }, 180);
  }
  function flush() {
    clearTimeout(persistTimer);
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
  }
  function isPanel(el) {
    return !!(el && el.id && /panel$/.test(el.id) && el.id !== 'stickerpanel');
  }
  function panelOf(el) {
    if (!el || el.nodeType !== 1 || !el.closest) return null;
    const panel = el.closest('[id$="panel"]');
    return isPanel(panel) ? panel : null;
  }
  function ensure(panelId) {
    if (!store[panelId] || typeof store[panelId] !== 'object') store[panelId] = {top: 0, nested: {}};
    if (!store[panelId].nested || typeof store[panelId].nested !== 'object') store[panelId].nested = {};
    if (typeof store[panelId].top !== 'number') store[panelId].top = 0;
    return store[panelId];
  }
  function pathFor(el, panel) {
    if (el === panel) return '#self';
    if (el.id) return '#' + (window.CSS && CSS.escape ? CSS.escape(el.id) : el.id);
    const parts = [];
    let node = el;
    while (node && node !== panel && parts.length < 10) {
      let part = node.tagName.toLowerCase();
      const cls = (node.getAttribute && node.getAttribute('class') || '')
        .trim().split(/\s+/).filter(Boolean)[0];
      if (cls) part += '.' + (window.CSS && CSS.escape ? CSS.escape(cls) : cls);
      const parent = node.parentElement;
      if (!parent) break;
      const kids = Array.prototype.slice.call(parent.children);
      part += ':nth-child(' + (kids.indexOf(node) + 1) + ')';
      parts.unshift(part);
      node = parent;
    }
    return parts.join('>');
  }
  function capture(panel, el) {
    const rec = ensure(panel.id);
    if (el === panel) rec.top = Math.max(0, panel.scrollTop || 0);
    else rec.nested[pathFor(el, panel)] = Math.max(0, el.scrollTop || 0);
    persist();
  }
  function onScroll(ev) {
    const el = ev.target;
    if (!el || el.nodeType !== 1) return;
    const panel = panelOf(el);
    if (!panel) return;
    if (applying.has(el) || Date.now() - (ignored.get(el) || 0) < 150) return;
    capture(panel, el);
  }
  function cancel(panelId) {
    const job = pending.get(panelId);
    if (!job) return;
    pending.delete(panelId);
    job.timers.forEach(clearTimeout);
    try { if (job.ro) job.ro.disconnect(); } catch (e) {}
    try { if (job.mo) job.mo.disconnect(); } catch (e) {}
  }
  function apply(panelId) {
    const job = pending.get(panelId);
    if (!job) return;
    const panel = document.getElementById(panelId);
    if (!panel || !panel.classList.contains('open')) { cancel(panelId); return; }
    const rec = job.rec;
    let done = true;
    function set(el, target) {
      if (!el) return false;
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      const want = Math.min(Math.max(0, target), max);
      if (Math.abs((el.scrollTop || 0) - want) > 1) {
        applying.add(el);
        ignored.set(el, Date.now());
        try { el.scrollTop = want; } catch (e) {}
        setTimeout(() => { applying.delete(el); }, 0);
      }
      return target <= 0 || max >= target - 1 || Math.abs((el.scrollTop || 0) - target) <= 1;
    }
    if (rec.top > 0) done = set(panel, rec.top) && done;
    else if (panel.scrollTop) set(panel, 0);
    Object.keys(rec.nested || {}).forEach((sel) => {
      const target = Number(rec.nested[sel] || 0);
      if (!(target > 0)) return;
      let el = null;
      try { el = panel.querySelector(sel); } catch (e) { el = null; }
      if (!el) { done = false; return; }
      done = set(el, target) && done;
    });
    if (done) cancel(panelId);
  }
  function restore(panelId) {
    const rec = store[panelId];
    if (!rec) return;
    const hasNested = Object.keys(rec.nested || {}).some((k) => Number(rec.nested[k]) > 0);
    if (!(Number(rec.top) > 0) && !hasNested) return;
    cancel(panelId);
    const job = {rec, timers: [], ro: null, mo: null};
    pending.set(panelId, job);
    const run = () => { if (pending.has(panelId)) apply(panelId); };
    [0, 40, 120, 300, 650, 1100, 1800, 2800].forEach((ms) => {
      job.timers.push(setTimeout(run, ms));
    });
    const panel = document.getElementById(panelId);
    if (panel && 'ResizeObserver' in window) {
      try { job.ro = new ResizeObserver(run); job.ro.observe(panel); } catch (e) {}
    }
    if (panel && 'MutationObserver' in window) {
      try {
        job.mo = new MutationObserver(run);
        job.mo.observe(panel, {childList: true, subtree: true});
      } catch (e) {}
    }
  }
  function save(panelId) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    ensure(panelId).top = Math.max(0, panel.scrollTop || 0);
    persist();
  }
  function saveOpen() {
    document.querySelectorAll('[id$="panel"]').forEach((panel) => {
      if (isPanel(panel) && panel.classList.contains('open')) save(panel.id);
    });
    flush();
  }
  function cancelForInput(ev) {
    if (!pending.size) return;
    const panel = panelOf(ev.target);
    if (panel && pending.has(panel.id)) cancel(panel.id);
  }
  function init() {
    if (ready) return;
    ready = true;
    document.addEventListener('scroll', onScroll, true);
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((name) => {
      document.addEventListener(name, cancelForInput, true);
    });
    window.addEventListener('pagehide', saveOpen);
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveOpen(); });
  }
  return {init, save, restore, flush};
})();

const chat = document.getElementById('chat');
const input = document.getElementById('input');

/* Focusing the composer from code is what raises the soft keyboard on a
   phone, and the composer is the only text field on screen at boot. Two
   places used to call input.focus() while the loading card was still up and
   on the first paint after a room switch, so a Persian keyboard slid over the
   loading screen and stayed there. A field is only focused here where there
   is a real pointing device and no touch, which is the case a keyboard helps;
   on a phone the learner opens it by tapping, and nothing else does. */
function composerFocus() {
  if (!input) return;
  const touch = (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
  const fine = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  if (touch || !fine) return;
  try { input.focus({preventScroll: true}); } catch (e) { /* the field may not exist yet */ }
}
const jump = document.getElementById('jump');
let pinned = true;   // false once the reader scrolls up
function paintJump() {
  jump.classList.toggle('show', !pinned && chat.scrollHeight > chat.clientHeight + 40);
}
jump.onclick = () => {
  chat.scrollTo({top: chat.scrollHeight, behavior: 'smooth'});
  pinned = true;
  paintJump();
};
const sendbtn = document.getElementById('sendbtn');
const isFa = s => /[\u0600-\u06FF]/.test(s);
/* The learner's own marker: a sunny bird, so the two sides of the conversation
   never look alike. This is not the brand mark - the fox is. */
/* The learner's own avatar is this bird, and it wears the season the device's
   calendar is in: pink in spring, yellow in summer, orange in fall, ice blue in
   winter. The season is read from the local clock rather than a server, the
   same reason the daily rotation is - there is no server to ask, and a bird
   that is always yellow says "summer" in November.

   One palette drives both halves: the SVG's own gradients and the tile it sits
   on, so the ring around the bird is never a color the bird isn't. */
const SEASONS = {
  spring: { season: 'spring', fa: 'بهار',
            body: ['#ffe6f1', '#ffb0d0', '#c26088'], wing: '#ff9dc3',
            belly: '#fff7fb', beak: '#a84f74', crest: '#ffc9e0', eye: '#3d1d2c',
            ring: '#eda6c4', wash: 'rgba(255,176,208,.22)' },
  summer: { season: 'summer', fa: 'تابستان',
            body: ['#ffe9a8', '#ffd257', '#b8872a'], wing: '#ffbe3d',
            belly: '#fffdf2', beak: '#b8872a', crest: '#ffd979', eye: '#4a2b00',
            ring: '#dfb457', wash: 'rgba(255,210,87,.24)' },
  fall:   { season: 'fall', fa: 'پاییز',
            body: ['#ffd9ab', '#f0913c', '#a3541a'], wing: '#e8812c',
            belly: '#fff2e2', beak: '#8e4512', crest: '#f6a95c', eye: '#3d1f06',
            ring: '#e08f45', wash: 'rgba(240,145,60,.22)' },
  winter: { season: 'winter', fa: 'زمستان',
            body: ['#eef8ff', '#c3e2f7', '#6f9dc2'], wing: '#b7dcf4',
            belly: '#ffffff', beak: '#5b829e', crest: '#d9eefc', eye: '#17324a',
            ring: '#9ac4e0', wash: 'rgba(158,201,230,.24)' },
};

/* Months are 0-based; the seasons turn on the first of March, June, September
   and December, which is the meteorological year and the one a learner's own
   calendar shows. */
function seasonOf(when) {
  const m = (when || new Date()).getMonth();
  if (m === 11 || m < 2) return 'winter';   // Dec, Jan, Feb
  if (m < 5) return 'spring';               // Mar, Apr, May
  if (m < 8) return 'summer';               // Jun, Jul, Aug
  return 'fall';                            // Sep, Oct, Nov
}

const SEASON = seasonOf();
const BIRD_PAL = SEASONS[SEASON];
/* Handed to CSS so the tile behind the bird is the same season as the bird. */
try {
  document.documentElement.dataset.season = SEASON;
  document.documentElement.style.setProperty('--season-ring', BIRD_PAL.ring);
  document.documentElement.style.setProperty('--season-wash', BIRD_PAL.wash);
} catch (e) { /* a browser without dataset is not worth failing the page for */ }

/* The bird itself. One silhouette, drawn in five pieces - tail, body, wing,
   breast, head - so the gradient has something to fall across and the 20px
   phone version still reads as a bird rather than a blob: bold shapes, no
   hairline detail that disappears below 24px, and a single highlight in the
   eye where the light comes from. */
let birdSeq = 0;
function birdSVG(p) {
  /* Every bird carries its own gradient id, and its own means *every copy*: a
     name taken from the palette was still a shared id, so the hero and the
     button that picked it - same palette, two elements - claimed one id, and a
     third copy elsewhere replaced the gradients the first two were pointing
     at. A page that draws the learner's face in the chat, in the picker and on
     the hero repaints all of them, and a gradient id that is reused across
     repaints is how a bird comes back bald. A counter cannot collide. */
  const ns = 'bird' + (++birdSeq);
  return '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
    '<defs>' +
      '<linearGradient id="' + ns + 'Body" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="' + p.body[0] + '"/>' +
        '<stop offset="55%" stop-color="' + p.body[1] + '"/>' +
        '<stop offset="100%" stop-color="' + p.body[2] + '"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + ns + 'Belly" cx="42%" cy="30%" r="72%">' +
        '<stop offset="0" stop-color="#ffffff"/>' +
        '<stop offset="100%" stop-color="' + p.belly + '"/>' +
      '</radialGradient>' +
    '</defs>' +
    /* tail, kept to one wedge so it does not read as a second bird */
    '<path d="M11.2 28.4 L4.2 20.6 L6.2 31.8 Z" fill="' + p.body[2] + '"/>' +
    /* body */
    '<ellipse cx="24" cy="27" rx="15.2" ry="12.9" fill="url(#' + ns + 'Body)"/>' +
    /* breast: the light side, which is what makes it look round rather than flat */
    '<ellipse cx="24" cy="30.4" rx="9.3" ry="7.3" fill="url(#' + ns + 'Belly)" opacity=".95"/>' +
    /* folded wing */
    '<path d="M13.4 23.5 q8.7 2.7 8.5 10.8 q-8.7-2.6-8.5-10.8Z" fill="' + p.wing + '"/>' +
    /* crest, two feathers and a gap between them */
    '<path d="M22.4 14 q.5-7.1 4.6-7.3 q-.6 4.2-1.8 6.6 q2.8-3.4 6-2.1 q-2.4 3-5 4.1Z" fill="' + p.crest + '"/>' +
    /* beak, upper and lower halves split by the seam */
    '<path d="M37 22.7 L44.2 26 L37 29.1 Z" fill="' + p.beak + '"/>' +
    '<path d="M37.2 25.9 h6.4" stroke="' + p.body[2] + '" stroke-width=".7" opacity=".55"/>' +
    /* eye, with the catch-light up and left of center */
    '<circle cx="31.3" cy="21" r="3.4" fill="' + p.eye + '"/>' +
    '<circle cx="32.7" cy="19.7" r="1.15" fill="#fff"/>' +
    /* cheek, at 22% so it is a warmth rather than a spot */
    '<ellipse cx="34.5" cy="27.7" rx="2.9" ry="1.8" fill="' + p.body[2] + '" opacity=".22"/>' +
    /* feet, two strokes: the phone size cannot hold toes */
    '<path d="M20.8 39.3 v2.3 M27.2 39.3 v2.3" stroke="' + p.beak + '" stroke-width="1.5" stroke-linecap="round"/>' +
  '</svg>';
}

/* ---- the learner's face -------------------------------------------------
   The tile beside the learner's messages is a bird, and a bird is a palette:
   body gradient, wing, breast, beak, crest, eye, ring, wash. Six are offered -
   the four seasons the app already dresses itself in, plus a dawn and a dusk
   drawn for the pick - so the face is chosen rather than assigned. The choice
   is stored once and read wherever a message is drawn. */
const AVATARS = {
  spring: {en: 'Spring', fa: 'بهار', pal: SEASONS.spring},
  summer: {en: 'Summer', fa: 'تابستان', pal: SEASONS.summer},
  fall:   {en: 'Autumn', fa: 'پاییز', pal: SEASONS.fall},
  winter: {en: 'Winter', fa: 'زمستان', pal: SEASONS.winter},
  dawn:   {en: 'Dawn', fa: 'سپیده', pal: {
    body: ['#ffe9c7', '#f5b978', '#c9743a'], wing: '#efc08a', belly: '#fff6ea',
    beak: '#b8622f', crest: '#ffe0b0', eye: '#3a2415', ring: '#e6a866',
    wash: 'rgba(240,180,120,.22)'}},
  dusk:   {en: 'Dusk', fa: 'غروب', pal: {
    body: ['#e6e1ff', '#b3a8e8', '#6b5fa8'], wing: '#c6bdf0', belly: '#fbf9ff',
    beak: '#5c4f8c', crest: '#ded7ff', eye: '#241d43', ring: '#a99cdb',
    wash: 'rgba(160,144,220,.22)'}},
};
const AVATAR_KEY = 'fluentify.avatar';

function avatarId() {
  try {
    const saved = localStorage.getItem(AVATAR_KEY);
    if (saved && AVATARS[saved]) return saved;
  } catch (e) { /* private mode: the season is a fine default */ }
  return SEASON;
}

function avatarSVG(id) {
  const key = AVATARS[id] ? id : SEASON;
  return birdSVG(AVATARS[key].pal);
}

/* A face belongs to the learner, not to the message it was drawn beside. The
   bubbles written before a change kept the old bird, so the chat showed two
   different people - the new face on the next line, the old one above it. */
function repaintAvatarTiles() {
  document.querySelectorAll('#chat .row.user .mav').forEach((tile) => {
    if (tile.querySelector('svg')) tile.innerHTML = avatarSVG(avatarId());
  });
}

/* The tile behind the bird is ringed in the bird's own ring color, so a
   chosen face changes the frame too and not just the animal inside it. */
function applyAvatarSkin(id) {
  const key = AVATARS[id] ? id : SEASON;
  try {
    document.documentElement.dataset.avatar = key;
    document.documentElement.style.setProperty('--season-ring', AVATARS[key].pal.ring);
    document.documentElement.style.setProperty('--season-wash', AVATARS[key].pal.wash);
  } catch (e) { /* no dataset, no ring: the bird is still drawn */ }
}
applyAvatarSkin(avatarId());

const WELCOME = "Hey! Fluenty here. Let's learn English together.";

/* The four things this tutor does well, offered as the first move. Each one
   is a sentence the engine already recognizes, so a tap gets a real answer
   rather than a polite "I don't know that one". */
/* The shortcuts are a week of drills, four to a day, laid out one weekday
   after another from Sunday: the day the app is opened decides which four are
   on screen. A new week brings the same drills back in a different order, so
   Monday does not look like last Monday. The query is what the user bubble
   will show, so every one is written the way its chip reads. */
const STARTERS = [
  // Sunday — talk
  ['idioms and sayings', 'Idioms', 'اصطلاح‌ها و ضرب‌المثل‌ها'],
  ['slang', 'Slang', 'اصطلاح‌های عامیانه'],
  ['phrases', 'Sentence banks', 'بانک جمله‌ها'],
  ['restaurant', 'Restaurant', 'رستوران و غذا'],
  // Monday — the tenses
  ['present perfect', 'Present perfect', 'درس حال کامل'],
  ['present perfect continuous', 'Present perfect continuous', 'درس حال کامل استمراری'],
  ['past perfect', 'Past perfect', 'درس گذشته کامل'],
  ['future perfect', 'Future perfect', 'درس آینده کامل'],
  // Tuesday — the words a beginner starts with
  ['colors', 'Colors', 'واژگان رنگ‌ها'],
  ['animals', 'Animals', 'جانوران'],
  ['numbers', 'Numbers', 'عددها'],
  ['body parts', 'Body parts', 'اعضای بدن'],
  // Wednesday — the ear, then the way somewhere
  ['listen a1', 'Listen A1', 'شنیدن سطح A1'],
  ['listen a2', 'Listen A2', 'شنیدن سطح A2'],
  ['listen b1', 'Listen B1', 'شنیدن سطح B1'],
  ['directions', 'Directions', 'جهت‌ها'],
  // Thursday — the grammar of conditions and actions
  ['conditionals', 'Conditionals', 'جملات شرطی'],
  ['passive voice', 'Passive voice', 'فعل مجهول'],
  ['reported speech', 'Reported speech', 'گفتار غیرمستقیم'],
  ['modal perfects', 'Modal perfects', 'افعال وجهی کامل'],
  // Friday — the words of an ordinary day
  ['clothes', 'Clothes', 'واژگان لباس'],
  ['jobs', 'Jobs', 'واژه‌های شغلی'],
  ['house', 'House', 'خانه و وسایل'],
  ['shopping', 'Shopping', 'خرید'],
  // Saturday — the words of an ordinary life
  ['feelings', 'Feelings', 'احساس‌ها'],
  ['health', 'Health', 'سلامت و بیماری'],
  ['money', 'Money', 'پول و بانک'],
  ['sport', 'Sports', 'ورزش'],
];

/* Which four of the pool are today's. Every day consumes the next four cards
   from a shuffled deck of the whole pool; when the deck is used up, the next
   one is shuffled with a new seed. A day therefore never repeats yesterday's
   four, every item comes round before any comes back, and a new cycle is not
   laid out in the same order as the last one. */
const STARTER_DAY_MS = 24 * 60 * 60 * 1000;
function starterDayIndex(date) {
  const t = date || new Date();
  const midnight = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  /* local midnight, read as if it were UTC, so a timezone cannot move a day */
  return Math.round((midnight - t.getTimezoneOffset() * 60000) / STARTER_DAY_MS);
}
function startersToday(pool, step, when) {
  const list = pool || [];
  if (!list.length) return [];
  const size = Math.min(4, list.length);
  const len = list.length;
  const cycleDays = Math.max(1, Math.floor(len / size));
  const round = (n) => {
    let seed = (Math.imul(n + 1, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
    const rnd = () => {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const order = list.slice();
    for (let i = len - 1; i > 0; i -= 1) {
      const j = Math.floor(rnd() * (i + 1));
      const pick = order[i]; order[i] = order[j]; order[j] = pick;
    }
    return order;
  };
  const day = starterDayIndex(when);
  const cycle = Math.floor(day / cycleDays);
  const dayInCycle = ((day % cycleDays) + cycleDays) % cycleDays;
  /* Walk the cycles up to this one so the first day of a new cycle can move
     the previous cycle's last four cards to the back. That keeps every day
     different from the day before, while each cycle still uses a fresh
     shuffle and never repeats a card inside its own run. */
  const cycles = Math.max(0, cycle);
  let order = round(1);
  let prevSet = null;
  for (let c = 0; c <= cycles; c += 1) {
    order = round(c + 1);
    if (prevSet) {
      order = order.filter((x) => !prevSet.has(x)).concat(order.filter((x) => prevSet.has(x)));
    }
    const lastStart = (cycleDays - 1) * size;
    prevSet = new Set(order.slice(lastStart, lastStart + size));
  }
  return order.slice(dayInCycle * size, dayInCycle * size + size);
}

/* A phone left open overnight must not still be showing yesterday's drills. */
let startersDay = '';
let starterRollover = 0;
function scheduleStarterRollover() {
  if (starterRollover) clearTimeout(starterRollover);
  const t = new Date();
  const next = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 0, 0, 1);
  starterRollover = setTimeout(() => {
    if (document.getElementById('starters')) renderStarters();
  }, Math.max(1000, next.getTime() - t.getTime()));
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && starterDayIndex() !== startersDay &&
      document.getElementById('starters')) renderStarters();
});

/* The real-life simulations offered above the daily starters. The id is the
   one server/ai.js and server/tutor.js know; the label is Persian because the
   learner picks a situation, not a lesson. */
const CHAT_ROLEPLAYS = [
  ['interview', 'مصاحبهٔ شغلی', 'Job interview'],
  ['restaurant', 'رستوران', 'At a restaurant'],
  ['travel', 'پذیرش هتل', 'Hotel check-in'],
  ['shopping', 'فروشگاه', 'In a shop'],
  ['meeting', 'جلسهٔ کاری', 'Workplace meeting'],
  ['friends', 'آشنایی با دوست تازه', 'Making a new friend'],
];
let chatRoleplay = '';
let chatRoleplayTitle = '';
let chatTurn = 0;

/* ---- writing and listening mode -----------------------------------------
   Writing is the classic chat. Listening turns the same chat into a voice
   conversation: the learner talks, Fluenty answers out loud, and the mic
   opens again after the reply. Voice role-plays run on the same loop. */
const CHAT_MODE_KEY = 'fluentify.chat.mode.v1';
let chatListenMode = false;
try { chatListenMode = localStorage.getItem(CHAT_MODE_KEY) === 'listen'; } catch (e) { /* default write */ }

function paintChatMode() {
  document.body.classList.toggle('chat-listen', chatListenMode);
  document.querySelectorAll('[data-chat-mode]').forEach((b) => {
    const on = (b.dataset.chatMode === 'listen') === chatListenMode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const box = document.getElementById('input');
  if (box) {
    box.placeholder = chatListenMode
      ? 'Type or tap the mic… / تایپ کن یا میکروفون را بزن…'
      : 'Ask Fluenty… / از Fluenty بپرس…';
    if (!box.getAttribute('data-write-ph')) box.setAttribute('data-write-ph', box.placeholder);
  }
}

function startChatListen() {
  if (!chatListenMode || busy) return;
  if (typeof Seed !== 'undefined' && Seed.spent && Seed.spent()) {
    if (typeof Seed.paint === 'function') Seed.paint();
    return;
  }
  if (typeof STT === 'undefined' || !STT.supported()) {
    toast('This device has no speech recognition — type instead. / این دستگاه تشخیص گفتار ندارد.', 3800);
    return;
  }
  STT.sink = (text) => {
    const clean = String(text || '').trim();
    if (clean) send(clean);
  };
  STT.begin();
}

function stopChatListen() {
  if (typeof STT === 'undefined') return;
  STT.sink = null;
  try { STT.stop({discard: true}); } catch (e) { /* already stopped */ }
  /* A stopped dictation must not drop its half-heard words into the box when
     the learner already sent by voice. */
  STT.final = '';
  STT.interim = '';
  STT._written = '';
  try { STT.render(); } catch (e) { /* no mic yet */ }
}

/* Speak Fluenty's reply in listening mode, then open the mic again. */
function chatAfterReply(text) {
  if (!chatListenMode) return;
  const clean = typeof speakable === 'function' ? speakable(text) : String(text || '');
  if (!clean || typeof Speech === 'undefined') { setTimeout(startChatListen, 600); return; }
  const started = Speech.speak(clean, () => setTimeout(startChatListen, 500),
    {kind: 'Fluenty', title: clean});
  if (!started) setTimeout(startChatListen, 600);
}

function setChatMode(mode) {
  const next = mode === 'listen';
  if (next && typeof Seed !== 'undefined' && Seed.spent && Seed.spent()) {
    if (typeof Seed.paint === 'function') Seed.paint();
    return;
  }
  if (next && (typeof STT === 'undefined' || !STT.supported())) {
    toast('This device has no speech recognition — type instead. / این دستگاه تشخیص گفتار ندارد.', 3800);
    return;
  }
  chatListenMode = next;
  try { localStorage.setItem(CHAT_MODE_KEY, next ? 'listen' : 'write'); } catch (e) { /* private */ }
  paintChatMode();
  if (next) {
    toast('حالت شنیدن روشن شد — Listening mode is on', 2400);
    startChatListen();
  } else {
    stopChatListen();
    try { if (typeof Speech !== 'undefined' && Speech.stop) Speech.stop(); } catch (e) { /* no voice */ }
    toast('حالت نوشتن روشن شد — Writing mode is on', 2200);
  }
}
document.querySelectorAll('[data-chat-mode]').forEach((b) => {
  b.addEventListener('click', () => {
    const next = b.dataset.chatMode === 'listen';
    if (next === chatListenMode) return;
    setChatMode(b.dataset.chatMode);
  });
});
paintChatMode();
/* The offline copy of the same scenes, so a phone with no network still runs
   the conversation and moves to the next line after every answer. */
const ROLEPLAY_LINES = {
  interview: ['Good morning. Thanks for coming in. Tell me a little about yourself.',
    'Why do you want this job?', 'What is your biggest strength at work?',
    'Tell me about a problem you solved at work.', 'Where do you see yourself in three years?',
    'Do you have any questions for me?'],
  restaurant: ['Good evening. Welcome to our restaurant. Are you ready to order?',
    'What would you like to drink?', 'How would you like your food cooked?',
    'Would you like anything else with that?', 'Can I get you anything for dessert?',
    'Here is your bill. How would you like to pay?'],
  travel: ['Good afternoon. Welcome to our hotel. Do you have a reservation?',
    'How many nights will you stay?', 'May I see your passport, please?',
    'Would you like a room with a city view?', 'Breakfast is from seven to ten. Is that okay?',
    'Here is your key card. Enjoy your stay!'],
  shopping: ['Hello! Can I help you find something?',
    'What size are you looking for?', 'What colour do you prefer?',
    'Would you like to try it on?', 'It looks good on you. How is the fit?',
    'Would you like to pay by card or cash?'],
  meeting: ['Thanks for joining the meeting. Could you give us a quick update on your work?',
    'What is the next step for your team?', 'Do you need help with anything?',
    'What deadline should we write down?', 'Can you share that with the team by Friday?',
    'Thank you. Anything else before we finish?'],
  friends: ['Hi! I am new in this building. What is your name?',
    'Where are you from?', 'What do you do in your free time?',
    'Do you like living here?', 'What kind of music do you like?',
    'Nice to meet you. See you around!'],
};

function resetChatRoleplay() {
  chatRoleplay = '';
  chatRoleplayTitle = '';
  chatTurn = 0;
  const bar = document.getElementById('rolebar');
  if (bar) bar.remove();
}

/* A slim line above the composer while a scene is open, so the learner can
   see which situation is running and leave it with one tap. */
function paintRoleBar() {
  const old = document.getElementById('rolebar');
  if (old) old.remove();
  if (!chatRoleplay) return;
  const wrap = document.querySelector('.chatwrap');
  if (!wrap) return;
  const bar = document.createElement('div');
  bar.id = 'rolebar';
  bar.className = 'rolebar';
  bar.setAttribute('dir', 'rtl');
  bar.setAttribute('lang', 'fa');
  const label = document.createElement('span');
  label.className = 'rolebar-t';
  label.textContent = 'نقش‌بازی فعال: ' + chatRoleplayTitle;
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'rolebar-x';
  stop.textContent = 'پایان نقش‌بازی';
  stop.onclick = () => {
    resetChatRoleplay();
    add('نقش‌بازی تمام شد. هر وقت خواستی دوباره شروع کن.\n' +
        'Role-play finished. Pick another scene whenever you like.', 'bot');
    renderStarters();
    input.focus();
  };
  bar.append(label, stop);
  /* Sits between the header and the transcript, so it never covers a message
     or the practice button. */
  const log = document.getElementById('chat');
  if (log && log.parentNode === wrap) wrap.insertBefore(bar, log);
  else wrap.appendChild(bar);
}

/* ---- learner memory for the chat tutor --------------------------------
   A small, local profile sent with each chat message so the answer fits the
   person: recent turns, the active role-play line, the words the tutor has
   already taught, repeated spelling/grammar slips, and answers the learner
   marked as wrong or unclear. Nothing here leaves the device except in the
   chat request, where the server uses it to shape the prompt. */
const ChatMemory = {
  TURNS_MAX: 10,
  WORDS_KEY: 'fluentify.words.v1',
  FEEDBACK_KEY: 'fluentify.chat.feedback.v1',
  REVIEW_KEY: 'fluentify.chat.review.v1',
  REVIEW_MAX: 120,
  REVIEW_INTERVALS: [1, 3, 7, 14, 30, 60],
  MASTERY_STREAK: 3,
  turns: [],

  today() {
    try { return new Date().toISOString().slice(0, 10); } catch (e) { return ''; }
  },

  addDays(day, n) {
    const base = String(day || this.today());
    const p = base.split('-').map(Number);
    if (p.length !== 3 || p.some((x) => !Number.isFinite(x))) return this.today();
    try {
      return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
    } catch (e) { return this.today(); }
  },

  addTurn(role, text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    this.turns.push({role: role === 'user' ? 'user' : 'assistant',
                     content: clean.slice(0, 800)});
    if (this.turns.length > this.TURNS_MAX) {
      this.turns = this.turns.slice(-this.TURNS_MAX);
    }
  },

  resetTurns() { this.turns = []; },

  /* The last turns, without the message that is being sent right now: the
     server adds that one itself. */
  recentTurns(limit, currentText) {
    const list = this.turns.slice();
    const last = list[list.length - 1];
    if (currentText && last && last.role === 'user' &&
        last.content === String(currentText).trim().slice(0, 800)) {
      list.pop();
    }
    return list.slice(-(limit || 8)).map((t) => ({
      role: t.role, content: t.content.slice(0, 500),
    }));
  },

  words() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.WORDS_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((w) => w && w.w) : [];
    } catch (e) { return []; }
  },

  /* Words the tutor already used, plus the learner's own spelling list. */
  knownWords(limit) {
    const list = this.words().slice().sort((a, b) =>
      String(b.last || '').localeCompare(String(a.last || '')));
    const out = list.slice(0, limit || 12).map((w) => String(w.w));
    try {
      const mine = JSON.parse(localStorage.getItem('fluentify.spell.words') || '[]');
      (Array.isArray(mine) ? mine : []).slice(-6).forEach((w) => {
        const s = String(w || '').trim();
        if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
      });
    } catch (e) { /* private mode */ }
    return out.slice(0, (limit || 12) + 4);
  },

  /* The tutor bolds one new word per turn, as the prompt asks. Keep those
     words so the next turn can reuse them instead of teaching endlessly. */
  learnFromReply(text) {
    const found = [];
    String(text || '').replace(/\*\*([^*\n]{2,40})\*\*/g, (m, raw) => {
      const w = raw.replace(/[^A-Za-z' -]/g, '').replace(/\s+/g, ' ').trim();
      if (w.length >= 2 && /^[A-Za-z]/.test(w) && w.split(' ').length <= 3) {
        found.push(w);
      }
      return m;
    });
    if (!found.length) return;
    const map = new Map(this.words().map((w) => [String(w.w).toLowerCase(), w]));
    found.forEach((w) => {
      const key = w.toLowerCase();
      const cur = map.get(key) || {w: w, n: 0, last: ''};
      cur.w = cur.w && cur.w[0] === cur.w[0].toUpperCase() ? cur.w : w;
      cur.n = (Number(cur.n) || 0) + 1;
      cur.last = this.today();
      map.set(key, cur);
    });
    const out = [...map.values()]
      .sort((a, b) => String(b.last || '').localeCompare(String(a.last || '')))
      .slice(0, 80);
    try { localStorage.setItem(this.WORDS_KEY, JSON.stringify(out)); } catch (e) {}
  },

  /* Keep a mistake event in the same log the drills write, so one "what keeps
     slipping" profile serves both the panels and the chat prompt. */
  addEvent(cls, label) {
    try {
      const raw = localStorage.getItem('fluentify.errors.v1');
      const s = raw ? JSON.parse(raw) : {events: [], cards: {}, seq: 0};
      const events = Array.isArray(s.events) ? s.events : [];
      events.push({c: cls, e: label, f: '', d: this.today()});
      s.events = events.slice(-400);
      if (!s.cards) s.cards = {};
      localStorage.setItem('fluentify.errors.v1', JSON.stringify(s));
    } catch (e) { /* private mode */ }
  },

  /* ---- chat review queue: due words and mistakes, with mastery ---------- */
  parsePair(label) {
    const m = String(label || '').match(/^(.{1,40}?)\s*(?:→|->)\s*(.{1,40})$/);
    if (!m) return null;
    const bad = m[1].trim(), good = m[2].trim();
    return bad && good && bad.toLowerCase() !== good.toLowerCase() ? {bad, good} : null;
  },

  newMistake(pair, fallbackLabel, today, times) {
    const bad = pair ? pair.bad : '';
    const good = pair ? pair.good : String(fallbackLabel || '').trim();
    const label = String(bad ? bad + ' → ' + good : good).slice(0, 80);
    const id = bad ? 'm:' + bad.toLowerCase() + '→' + good.toLowerCase()
                   : 'm:g:' + good.toLowerCase();
    const n = Math.max(1, Number(times) || 1);
    return {id, kind: 'mistake', label, bad: bad.slice(0, 40), good: good.slice(0, 120),
      n, ok: 0, wrong: n, streak: 0, first: today, last: today, used: '',
      due: n >= 2 ? today : this.addDays(today, 1), mastered: false};
  },

  writeReview(list) {
    const rows = (Array.isArray(list) ? list : []).slice()
      .sort((a, b) => String(b.last || b.first || '').localeCompare(String(a.last || a.first || '')))
      .slice(0, this.REVIEW_MAX);
    try { localStorage.setItem(this.REVIEW_KEY, JSON.stringify(rows)); } catch (e) {}
    return rows;
  },

  reviewItems() {
    let list = [];
    try {
      const raw = JSON.parse(localStorage.getItem(this.REVIEW_KEY) || '[]');
      list = Array.isArray(raw) ? raw.filter((i) => i && i.kind && i.label) : [];
    } catch (e) { list = []; }
    let changed = false;
    const ids = new Set(list.map((i) => String(i.id)));
    const today = this.today();
    /* Words already in the chat word list join the queue once. */
    this.words().forEach((w) => {
      const word = String(w.w || '').trim();
      if (!word) return;
      const id = 'w:' + word.toLowerCase();
      if (ids.has(id)) return;
      list.push({id, kind: 'word', label: word.slice(0, 40), n: Number(w.n) || 1,
        ok: 0, wrong: 0, streak: 0, first: w.last || today, last: '', used: '',
        due: today, mastered: false});
      ids.add(id); changed = true;
    });
    /* Repeated slips already in the error log come back as due mistakes once. */
    try {
      const log = JSON.parse(localStorage.getItem('fluentify.errors.v1') || 'null');
      const events = log && Array.isArray(log.events) ? log.events : [];
      const counts = {};
      events.forEach((e) => {
        if (!e || (e.c !== 'spelling' && e.c !== 'grammar')) return;
        const label = String(e.e || '').trim().slice(0, 80);
        if (!label) return;
        const pair = this.parsePair(label);
        const id = pair ? 'm:' + pair.bad.toLowerCase() + '→' + pair.good.toLowerCase()
                        : 'm:g:' + label.toLowerCase();
        if (!counts[id]) counts[id] = {n: 0, label, pair};
        counts[id].n += 1;
      });
      Object.keys(counts).forEach((id) => {
        if (ids.has(id) || counts[id].n < 2) return;
        const c = counts[id];
        list.push(this.newMistake(c.pair, c.label, today, c.n));
        ids.add(id); changed = true;
      });
    } catch (e) { /* no error log */ }
    if (changed) this.writeReview(list);
    return list;
  },

  scheduleMistake(pair, fallbackLabel) {
    const today = this.today();
    const list = this.reviewItems();
    const id = pair ? 'm:' + pair.bad.toLowerCase() + '→' + pair.good.toLowerCase()
                    : 'm:g:' + String(fallbackLabel || '').toLowerCase();
    let item = list.find((x) => x.id === id);
    if (!item && pair) {
      /* A tutor correction can replace an earlier spelling guess for the
         same wrong word ("goed → went" instead of "goed → geed"). */
      item = list.find((x) => x.kind === 'mistake' && x.bad &&
        String(x.bad).toLowerCase() === pair.bad.toLowerCase());
      if (item) {
        item.id = id;
        item.good = pair.good.slice(0, 120);
        item.label = (pair.bad + ' → ' + pair.good).slice(0, 80);
      }
    }
    if (!item) {
      item = this.newMistake(pair, fallbackLabel, today, 1);
      list.push(item);
    } else {
      item.n = (Number(item.n) || 0) + 1;
      item.wrong = (Number(item.wrong) || 0) + 1;
      item.streak = 0;
      item.mastered = false;
      item.last = today;
      item.used = '';
      item.due = item.wrong >= 2 ? today : this.addDays(today, 1);
    }
    this.writeReview(list);
    return item;
  },

  masteredSet() {
    const out = new Set();
    this.reviewItems().forEach((i) => {
      if (!(i.mastered || (Number(i.streak) || 0) >= this.MASTERY_STREAK)) return;
      out.add(String(i.label || '').toLowerCase());
      if (i.bad && i.good) out.add((String(i.bad) + ' → ' + String(i.good)).toLowerCase());
    });
    return out;
  },

  usesPhrase(text, phrase) {
    const p = String(phrase || '').trim().toLowerCase();
    if (!p) return false;
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const suffix = /\s/.test(p) ? '' : '(?:s|es|ed|d|ing)?';
    let re;
    try { re = new RegExp('(^|[^a-z])' + escaped + suffix + '(?=$|[^a-z])', 'i'); }
    catch (e) { return false; }
    return re.test(String(text || ''));
  },

  usesFix(text, item) {
    const norm = (s) => String(s || '').toLowerCase()
      .replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
    const good = norm(item.good || '');
    if (!good) return false;
    const t = ' ' + norm(text) + ' ';
    const hasGood = /\s/.test(good) || !item.bad
      ? t.includes(' ' + good + ' ')
      : this.usesPhrase(text, good);
    if (!hasGood) return false;
    const bad = norm(item.bad || '');
    if (bad) {
      const hasBad = /\s/.test(bad) ? t.includes(' ' + bad + ' ')
                                    : this.usesPhrase(text, bad);
      if (hasBad) return false;
    }
    return true;
  },

  /* Correct use in the learner's own message moves an item up the ladder.
     Asking what a word means is not a correct use. Only one count per day. */
  noteUsage(raw) {
    const text = String(raw || '').trim();
    if (!text || /^role-play:/i.test(text)) return [];
    const words = text.split(/\s+/).filter(Boolean).length;
    if (words <= 12 &&
        (/\b(?:what does|what is|what's|meaning of|define|translate|how do i say|how to say)\b/i.test(text) ||
         /معنی|یعنی|ترجمه/.test(text))) return [];
    const today = this.today();
    const list = this.reviewItems();
    const done = [];
    let changed = false;
    list.forEach((item) => {
      if (item.used === today) return;
      const used = item.kind === 'word' ? this.usesPhrase(text, item.label)
                                        : this.usesFix(text, item);
      if (!used) return;
      item.ok = (Number(item.ok) || 0) + 1;
      item.streak = (Number(item.streak) || 0) + 1;
      item.last = today;
      item.used = today;
      item.mastered = item.streak >= this.MASTERY_STREAK;
      const step = Math.min(item.streak - 1, this.REVIEW_INTERVALS.length - 1);
      item.due = this.addDays(today, this.REVIEW_INTERVALS[step]);
      done.push({kind: item.kind, label: item.label, streak: item.streak,
        mastered: item.mastered});
      changed = true;
    });
    if (changed) this.writeReview(list);
    return done;
  },

  dueReview(limit) {
    const today = this.today();
    return this.reviewItems()
      .filter((i) => i.due && String(i.due) <= today)
      .sort((a, b) => String(a.due).localeCompare(String(b.due)) ||
        (Number(b.wrong) || 0) - (Number(a.wrong) || 0) ||
        (Number(a.streak) || 0) - (Number(b.streak) || 0))
      .slice(0, limit || 3)
      .map((i) => ({kind: i.kind, label: String(i.label).slice(0, 80),
        due: i.due, streak: Number(i.streak) || 0}));
  },

  masterySummary() {
    const list = this.reviewItems();
    const count = (kind) => {
      const rows = list.filter((i) => i.kind === kind);
      return {total: rows.length,
        mastered: rows.filter((i) => i.mastered || (Number(i.streak) || 0) >= this.MASTERY_STREAK).length};
    };
    return {words: count('word'), mistakes: count('mistake')};
  },

  /* Spelling and usage slips in what the learner just typed or said. */
  noteMistakes(text) {
    if (typeof Spell === 'undefined' || typeof Spell.checkText !== 'function') return;
    let list = [];
    try { list = Spell.checkText(text) || []; } catch (e) { return; }
    list.forEach((f) => {
      const fix = f.suggestions && f.suggestions[0] ? f.suggestions[0] : '';
      if (!f.word || !fix || fix.toLowerCase() === String(f.word).toLowerCase()) return;
      const pair = {bad: String(f.word).slice(0, 30), good: String(fix).slice(0, 30)};
      const label = pair.bad + ' → ' + pair.good;
      this.scheduleMistake(pair, label);
      this.addEvent(f.kind === 'context' ? 'grammar' : 'spelling', label);
    });
  },

  previousUserText() {
    for (let i = this.turns.length - 1; i >= 0; i--) {
      const t = this.turns[i];
      if (t.role === 'assistant' && i === this.turns.length - 1) continue;
      if (t.role === 'user') return String(t.content || '');
    }
    return '';
  },

  diffPair(prev, fixLine) {
    const arrow = String(fixLine || '').match(/^(.{1,80}?)\s*(?:→|->)\s*(.{1,80})$/);
    if (arrow) return {bad: arrow[1].trim(), good: arrow[2].trim()};
    const clean = (s) => String(s || '').toLowerCase()
      .replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
    const a = clean(prev).split(' ').filter(Boolean);
    const b = clean(fixLine).split(' ').filter(Boolean);
    if (!a.length || !b.length || a.join(' ') === b.join(' ')) return null;
    if (a.length === b.length) {
      let at = -1, diffs = 0;
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) { diffs++; at = i; }
      }
      if (diffs === 1 && a[at] && b[at] && a[at] !== b[at]) {
        return {bad: a[at], good: b[at]};
      }
    }
    return null;
  },

  /* The role-play prompt asks the tutor for a "Correction:" line. Keep it and
     pair it with the learner's previous sentence for a due-review mistake. */
  noteTutorCorrection(text) {
    const m = String(text || '').match(/\bCorrection:\s*([^\n]+)/i);
    if (!m || !m[1]) return;
    const fixLine = m[1].trim().slice(0, 120);
    const pair = this.diffPair(this.previousUserText(), fixLine);
    const label = pair ? pair.bad + ' → ' + pair.good : fixLine.slice(0, 80);
    this.scheduleMistake(pair, label);
    this.addEvent('grammar', label);
  },

  feedback() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.FEEDBACK_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((f) => f && f.label) : [];
    } catch (e) { return []; }
  },

  /* "Wrong" or "unclear" from the learner. Saved locally for the next prompt
     and posted to the server for prompt tuning; a failed post changes nothing
     in the chat. */
  addFeedback(item) {
    const rec = {
      label: item.label === 'wrong' ? 'wrong' : 'unclear',
      question: String(item.question || '').slice(0, 400),
      reply: String(item.reply || '').slice(0, 600),
      roleplay: String(item.roleplay || '').slice(0, 40),
      at: this.today(),
    };
    try {
      const list = this.feedback();
      list.push(rec);
      localStorage.setItem(this.FEEDBACK_KEY, JSON.stringify(list.slice(-20)));
    } catch (e) { /* private mode: still posted below */ }
    try {
      fetch('/api/chat/feedback', {
        method: 'POST',
        headers: Object.assign({'Content-Type': 'application/json'}, deviceHeaders()),
        body: JSON.stringify(rec), keepalive: true,
      }).catch(() => {});
    } catch (e) { /* offline: local copy stays */ }
  },
};

/* The tutor prompt is built on the server from these facts: the measured
   level, the goal, the target, repeated mistakes, recent turns, known words,
   feedback and the active role-play line. Nothing here leaves the device
   except in the chat call. */
function learnerContext(currentText, reviewDone) {
  const ctx = {};
  try {
    const raw = localStorage.getItem('fluentify.level.v2.result');
    const res = raw ? JSON.parse(raw) : null;
    if (res && res.overall) ctx.level = String(res.overall).toUpperCase();
    if (res && res.skills && typeof res.skills === 'object') {
      const skills = {};
      let weak = '', low = 101;
      ['grammar', 'vocabulary', 'reading', 'listening', 'writing', 'speaking'].forEach((name) => {
        const row = res.skills[name];
        if (!row || typeof row !== 'object') return;
        if (row.band) skills[name] = String(row.band);
        if (typeof row.share === 'number' && Number(row.share) > 0 && row.share < low) {
          low = row.share; weak = name;
        }
      });
      if (Object.keys(skills).length) ctx.skills = skills;
      if (weak) ctx.weak = weak;
    }
  } catch (e) { /* no level yet */ }
  try {
    const goal = JSON.parse(localStorage.getItem('fluentify.home.goal.v1') || 'null');
    if (goal && goal.minutes) ctx.goal = Number(goal.minutes);
  } catch (e) { /* default goal */ }
  try {
    const target = localStorage.getItem('fluentify.level.target.v1');
    if (target) ctx.target = String(target).replace(/"/g, '').toUpperCase();
  } catch (e) { /* no target */ }
  try {
    const log = JSON.parse(localStorage.getItem('fluentify.errors.v1') || 'null');
    const events = log && Array.isArray(log.events) ? log.events : [];
    const mastered = ChatMemory.masteredSet();
    const counts = {};
    const corr = {};
    events.forEach((e) => {
      if (!e || !e.c) return;
      const key = String(e.e || e.c);
      if (mastered.has(key.toLowerCase())) return;
      if (!counts[key]) counts[key] = {n: 0, label: key};
      counts[key].n += 1;
      if (e.c === 'spelling' || e.c === 'grammar') {
        if (!corr[key]) corr[key] = {n: 0, label: key};
        corr[key].n += 1;
      }
    });
    ctx.mistakes = Object.keys(counts)
      .sort((a, b) => counts[b].n - counts[a].n)
      .slice(0, 4).map((k) => counts[k].label);
    const repeated = Object.keys(corr)
      .sort((a, b) => corr[b].n - corr[a].n)
      .slice(0, 5).map((k) => corr[k].label);
    if (repeated.length) ctx.corrections = repeated;
  } catch (e) { /* no log */ }
  const words = ChatMemory.knownWords(12);
  if (words.length) ctx.words = words;
  const review = ChatMemory.dueReview(3);
  if (review.length) ctx.review = review;
  if (Array.isArray(reviewDone) && reviewDone.length) {
    ctx.reviewDone = reviewDone.slice(0, 3);
  }
  const mastery = ChatMemory.masterySummary();
  if (mastery.words.total || mastery.mistakes.total) ctx.mastery = mastery;
  const turns = ChatMemory.recentTurns(8, currentText);
  if (turns.length) ctx.history = turns;
  const fb = ChatMemory.feedback().slice(-3).map((f) => ({
    label: f.label, question: String(f.question || '').slice(0, 160),
    answer: String(f.reply || '').slice(0, 200),
  })).filter((f) => f.question || f.answer);
  if (fb.length) ctx.feedback = fb;
  if (chatRoleplay) {
    ctx.roleplay = chatRoleplay;
    ctx.turn = chatTurn;
    const lastBot = ChatMemory.turns.slice().reverse()
      .find((t) => t.role === 'assistant');
    if (lastBot) ctx.roleplayLine = lastBot.content.slice(0, 300);
  }
  return ctx;
}

function startRoleplay(id) {
  const found = CHAT_ROLEPLAYS.find((row) => row[0] === id);
  if (!found) return;
  chatRoleplay = id;
  chatRoleplayTitle = found[1];
  chatTurn = 0;
  paintRoleBar();
  send('Role-play: ' + found[2]);
}

function renderStarters() {
  const old = document.getElementById('starters');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.className = 'starters' + (Kids.on() ? '' : ' adult');
  wrap.id = 'starters';

  /* Adults get the real-life simulations first: they are the quickest way to
     use English for something real. Kids keep their picture cards only. */
  if (!Kids.on()) {
    const rpTitle = document.createElement('div');
    rpTitle.className = 'rptitle';
    rpTitle.setAttribute('dir', 'rtl');
    rpTitle.setAttribute('lang', 'fa');
    const rpDot = document.createElement('span');
    rpDot.className = 'rptico';
    rpDot.innerHTML = AI_MASCOT;
    rpTitle.append(rpDot, document.createTextNode('تمرین موقعیت واقعی با Fluenty'));
    const rpRow = document.createElement('div');
    rpRow.className = 'schips rpchips';
    CHAT_ROLEPLAYS.forEach(([id, fa, en]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'schip rpchip';
      const faEl = document.createElement('span');
      faEl.className = 'rpfa';
      faEl.textContent = fa;
      const enEl = document.createElement('span');
      enEl.className = 'rpen';
      enEl.textContent = en;
      b.append(faEl, enEl);
      b.title = en;
      b.setAttribute('aria-label', fa + ' — ' + en);
      b.onclick = () => startRoleplay(id);
      rpRow.appendChild(b);
    });
    wrap.append(rpTitle, rpRow);
    /* Adults get the role-play deck only; the quick-message row is gone so
       the first screen stays calm and the scene cards fit in one view. */
    chat.appendChild(wrap);
    const host = chat.closest('.chatwrap');
    if (host) host.classList.add('has-starters');
    scheduleStarterRollover();
    return;
  }

  const row = document.createElement('div');
  row.className = 'schips';
  /* A child reads a picture before a word, so a kid's starters are cards with
     the thing itself on them and the Persian underneath. The query a tap sends
     is still the plain word the engine knows. */
  const KID_ART = {
    colors: ['🎨', '🏳️', '🍎'], animals: ['🐶', '🐱', '🐟'],
    hello: ['👋', '😊', '🙋'], days: ['📅', '☀️', '🌙'],
    numbers: ['🔢', '🎲', '🖐️'], family: ['👨‍👩‍👧', '🏠', '❤️'],
    food: ['🍎', '🥛', '🍞'], weather: ['☀️', '🌧️', '❄️'],
    school: ['🎒', '✏️', '📚'], body: ['🙂', '👋', '👀'],
    home: ['🏠', '🚪', '🛏️'], toys: ['🧸', '⚽', '🎲'],
    nature: ['🌳', '☀️', '🌧️'], 'thank you': ['🙏', '😊', '💛'],
    'good night': ['🌙', '😴', '⭐'],
  };
  const art = (query, label) => {
    const key = String(query + ' ' + label).toLowerCase();
    const found = Object.keys(KID_ART).find((k) => key.indexOf(k) >= 0);
    return found ? KID_ART[found] : ['📚', '✏️', '🎈'];
  };
  /* Kids get a smaller window over their own pool - two apart, because their
     pool is short and four consecutive would repeat a day too soon. */
  const plan = Kids.on() ? startersToday(Kids.starters(), 2)
                         : startersToday(STARTERS, 4);
  startersDay = starterDayIndex();
  plan.forEach(([query, label, fa]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'schip';
    if (Kids.on()) {
      b.classList.add('kschip');
      const pics = document.createElement('span');
      pics.className = 'art';
      pics.setAttribute('aria-hidden', 'true');
      /* one element per picture: a single text node of emoji and spaces cannot
         wrap the way a row of boxes can, and on a narrow phone it ran over the
         card's edge */
      art(query, label).forEach((face) => {
        const pic = document.createElement('i');
        pic.textContent = face;
        pics.appendChild(pic);
      });
      const cap = document.createElement('span');
      cap.className = 'cap';
      cap.textContent = label;
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.dir = 'rtl';
      sub.lang = 'fa';
      sub.textContent = fa || '';
      b.append(pics, cap, sub);
      b.setAttribute('aria-label', label + ' — ' + (fa || ''));
    } else {
      b.textContent = label;
      b.title = fa;
    }
    b.onclick = () => send(query);
    row.appendChild(b);
  });

  wrap.append(row);
  chat.appendChild(wrap);
  const host = chat.closest('.chatwrap');
  if (host) host.classList.add('has-starters');
  scheduleStarterRollover();
}

function now() {
  return new Date().toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
/* ---------------------------------------------------------------- stickers
   A fox travels through a message as [fox:cute]: the composer holds the
   token, and the bubble holds the drawing. The catalog registers itself
   when it loads, and the swap happens after the text has been escaped, so the
   picture always comes from our own data and never from what someone typed. */
const FOX_STICKERS = Object.create(null);

function registerFoxes(list) {
  (list || []).forEach((s) => { FOX_STICKERS[s.id] = s; });
}

function foxSvg(id, cls) {
  const s = FOX_STICKERS[id];
  if (!s) return '';
  return '<svg class="' + (cls || 'stk') + '" viewBox="0 0 64 64" role="img" ' +
    'aria-label="' + escapeHtml(s.name) + ' fox sticker">' + s.svg + '</svg>';
}

function stickerize(html) {
  return html.replace(/\[fox:([a-z0-9-]+)\]/g, (m, id) => foxSvg(id) || m);
}

/* A run of Persian inside an English line is wrapped in <bdi>: an isolated
   island that keeps its own right-to-left order. The spaces join it only when
   another Persian word follows, so English spacing is untouched. This is what
   puts "(فعل حال ساده)" back the right way round in an English sentence - the
   brackets stay with the English, the Persian stays right-to-left. */
/* Which way a line reads: the first *letter* decides, skipping the neutral mark
   a line usually opens with (↲, •, a bullet, a number, an emoji). Counting the
   letters instead would flip a Persian sentence to left-to-right as soon as the
   English term it quotes was longer than the Persian around it. */
function lineDir(raw) {
  /* A digit is not a script. "۳. a number of sheets" used to open on a Persian
     numeral, which is inside the Arabic block, so the whole line was laid out
     right to left and reversed the English after it. Only a letter decides,
     and the Arabic-Indic digits (\u0660-\u0669, \u06F0-\u06F9) are excluded. */
  const first = raw.match(/[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF]|[A-Za-z]/);
  return first && /[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF]/.test(first[0])
    ? 'rtl' : 'ltr';
}

/* A mixed line is tokenised once and rebuilt as three kinds of run: Persian,
   Latin, and everything neutral (spaces, punctuation, emoji). Building runs
   first, instead of wrapping the already-escaped HTML, is what keeps the
   brackets and the markup out of the pattern's way - an earlier version
   matched the letters of its own <bdi> tag.
 *
 * Persian words are joined into one run across the spaces between them, so a
 * phrase flows as one right-to-left island instead of a row of separate
 * fragments. A single space between two Latin words stays neutral, which is
 * what an inline English term inside a Persian sentence needs. */
const FA_TOKEN = /^[\u0600-\u06FF][\u0600-\u06FF\u200c\u200d\u060c\u061b\u061f\u066b\u066c]*$/;
const EN_TOKEN = /^[A-Za-z][A-Za-z0-9'\u2019._\-\/]*$/;

/* A parenthetical is lifted out before the line is split, and put back as one
   isolated unit of the line's own direction. Left in the stream, a bracket
   holding a Latin term inside a Persian sentence is three neutrals around an
   island, and the bidi algorithm is free to park the whole group at the end of
   the line - which is what it did to "(he/she/it)".
 *
 * The markers are private-use characters, not NUL: a NUL cannot travel through
 * HTML at all, and a backslash-u escape typed into a string stays six readable
 * characters instead of becoming a sentinel.
 */
const PAREN_OPEN = '\ue000';
const PAREN_CLOSE = '\ue001';
const TOKEN_RE = /[\u0600-\u06FF][\u0600-\u06FF\u200c\u200d\u060c\u061b\u061f\u066b\u066c]*|[A-Za-z][A-Za-z0-9'\u2019\/_-]*(?:\.[A-Za-z0-9][A-Za-z0-9'\u2019\/_-]*)*|[\ue000]\d+[\ue001]|\s+|[\s\S]/g;

function inlineHtml(raw, lineDirection) {
  const groups = [];
  raw = raw.replace(/\(([^()]*)\)/g, (m, inner) => {
    groups.push(inner);
    return PAREN_OPEN + (groups.length - 1) + PAREN_CLOSE;
  });
  const runs = [];
  for (const tk of raw.match(TOKEN_RE) || []) {
    const kind = FA_TOKEN.test(tk) ? 'fa' : EN_TOKEN.test(tk) ? 'en'
      : tk[0] === PAREN_OPEN ? 'paren' : 'n';
    const prev = runs[runs.length - 1];
    if (prev && prev.kind === kind && kind !== 'paren') prev.text += tk;
    else runs.push({kind, text: tk});
  }
  // fold the spaces between Persian words into the Persian run
  for (let i = 1; i < runs.length - 1; i++) {
    const space = runs[i], before = runs[i - 1], after = runs[i + 1];
    if (space.kind === 'n' && !space.text.trim() && before.kind === 'fa' &&
        after.kind === 'fa') {
      before.text += space.text + after.text;
      runs.splice(i, 2);
      i -= 2;
    }
  }
  return runs.map((run) => {
    if (run.kind === 'paren') {
      const inner = groups[Number(run.text.slice(1, -1))];
      return `<bdi class="paren" dir="${lineDirection}">(${
        inlineHtml(inner, lineDirection)})</bdi>`;
    }
    const esc = escapeHtml(run.text);
    if (run.kind === 'fa') {
      return `<bdi class="fa" lang="fa" dir="rtl">${esc}</bdi>`;
    }
    if (run.kind === 'en' && lineDirection === 'rtl') {
      return `<bdi class="lat" lang="en" dir="ltr">${esc}</bdi>`;
    }
    return esc;
  }).join('');
}

function renderText(s) {
  // one block per line, each with its own direction, its own runs and its own
  // language. A blank line keeps its height rather than collapsing.
  return s.split('\n').map((raw) => {
    if (!raw.trim()) return '<div class="bl">&nbsp;</div>';
    const dir = lineDir(raw);
    let html = stickerize(inlineHtml(raw, dir))
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    html = html.replace(/^(\s*)↲/, (m, space) => `${space}<span class="trm">↲</span>`);
    return `<div class="bl" dir="${dir}" lang="${dir === 'rtl' ? 'fa' : 'en'}">${html}</div>`;
  }).join('');
}

/* A lesson arrives as five numbered parts plus a tip, separated only by blank
   lines. Splitting on those markers is what lets each part have its own card;
   everything else about the text - the words, the order, the bilingual ↲ lines
   - is left exactly as the engine wrote it. Returns null for anything that is
   not a lesson, so every other message keeps the plain bubble. */
const GLESSON_PARTS = {'1️⃣': 'structure', '💡': 'tip', '2️⃣': 'explanation',
                       '3️⃣': 'function', '4️⃣': 'examples', '5️⃣': 'exercises'};

function parseGrammarSections(text) {
  if (!text.trimStart().startsWith('📘 English Grammar')) return null;
  const head = [];
  const sections = [];
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const m = line.match(/^(?:([1-5]️⃣)\s*(.+)|(💡)\s*(Tip:.*))$/);
    if (m) {
      cur = { title: m[1] ? m[1] + ' ' + m[2].trim() : '💡 ' + m[4].trim(),
              body: [] };
      sections.push(cur);
      continue;
    }
    if (cur) cur.body.push(line); else head.push(line);
  }
  // A real lesson has the numbered parts; a menu or a stray mention does not.
  if (sections.length < 3) return null;
  return {
    head: head.join('\n').trim(),
    sections: sections.map((s) => ({title: s.title, body: s.body.join('\n').trim()}))
      .filter((s) => s.body),
  };
}

function renderGrammarLesson(bubble, parsed) {
  bubble.classList.add('glesson');
  bubble.textContent = '';
  if (parsed.head) {
    const h = document.createElement('div');
    h.className = 'glesson-head';
    h.innerHTML = renderText(parsed.head);
    bubble.appendChild(h);
  }
  const body = document.createElement('div');
  body.className = 'glbody';
  parsed.sections.forEach((sec) => {
    const card = document.createElement('section');
    card.className = 'gsec';
    card.dataset.kind = GLESSON_PARTS[sec.title.slice(0, sec.title.indexOf(' '))]
                        || 'structure';
    const h = document.createElement('div');
    h.className = 'gsec-h';
    h.innerHTML = renderText(sec.title);
    const b = document.createElement('div');
    b.className = 'gsec-b';
    b.innerHTML = renderText(sec.body);
    card.append(h, b);
    body.appendChild(card);
  });
  bubble.appendChild(body);
}

/* A phrase bank arrives as "💬 Title\n• english\n  ↲ فارسی" pairs.
   Render it as separate cards instead of one run-on pre-wrap block.
   Only the 💬 banner marks a phrase bank — grammar lessons also use • and ↲,
   and must stay as plain text or the parser tears them apart. */
function parsePhraseList(text) {
  if (!text.trimStart().startsWith('💬')) return null;
  const head = [];
  const pairs = [];
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const bullet = line.match(/^\s*[•·]\s+(.*)$/);
    const arrow = line.match(/^\s*↲\s*(.*)$/);
    if (bullet) {
      cur = { en: bullet[1].trim(), fa: '' };
      pairs.push(cur);
    } else if (arrow) {
      // only a translation *directly under* a bullet belongs to it
      if (cur) cur.fa = arrow[1].trim();
    } else if (line.trim()) {
      head.push(line.trim());   // a heading ends the current pair
      cur = null;
    }
  }
  // a real bank has a translation for nearly every line
  const translated = pairs.filter((p) => p.fa).length;
  if (!pairs.length || translated < pairs.length / 2) return null;
  return { head: head.join('\n'), pairs };
}

function renderPhraseList(bubble, parsed) {
  bubble.classList.add('plist');
  bubble.textContent = '';
  if (parsed.head) {
    const h = document.createElement('div');
    h.className = 'plist-head';
    h.innerHTML = renderText(parsed.head);
    bubble.appendChild(h);
  }
  for (const p of parsed.pairs) {
    const card = document.createElement('div');
    card.className = 'pcard';
    const en = document.createElement('div');
    en.className = 'pen';
    en.innerHTML = renderText(p.en);
    card.appendChild(en);
    if (p.fa) {
      const fa = document.createElement('div');
      fa.className = 'pfa';
      fa.innerHTML = renderText(p.fa);
      card.appendChild(fa);
    }
    bubble.appendChild(card);
  }
}

// The text the user last actually sent, so a bot message can offer to try the
// question again. Commands never reach here - they are intercepted above and
// never become chat messages - so this cannot replay "open grammar section".
let lastUserText = '';

function add(text, who, opts = {}) {
  if (!String(text || '').trim()) return;
  const questionForFeedback = lastUserText;
  const row = document.createElement('div');
  row.className = 'row ' + who;

  // Grouping. The tutor answers in several bubbles - the reply, then a tip,
  // then a correction - and repeating the full avatar and speaker name on
  // each one reads as four separate people talking. Consecutive messages from
  // the same speaker share one.
  const prev = chat.lastElementChild;
  if (!opts.err && !opts.typing && prev &&
      prev.classList.contains('row') &&
      prev.classList.contains(who) &&
      !prev.classList.contains('typing-row')) {
    row.classList.add('grouped');
    prev.classList.add('grouped');
  }

  const av = document.createElement('div');
  const kidBot = who === 'bot' && typeof Kids !== 'undefined' && Kids.on();
  av.className = 'mav' + (who === 'bot' ? ' bot' + (kidBot ? '' : ' ai') : ' me');
  av.innerHTML = who === 'bot' ? botFace() : avatarSVG(avatarId());

  const wrap = document.createElement('div');
  wrap.className = 'bubble-wrap';

  const bubble = document.createElement('div');
  bubble.className = 'msg ' + who;
  if (opts.err) bubble.classList.add('err');
  if (isFa(text) && !/[A-Za-z]/.test(text.slice(0, 40))) bubble.classList.add('rtl');
  if (text.split('\n').length > 10) bubble.classList.add('long');
  const phrases = who === 'bot' && !opts.err && !opts.html ? parsePhraseList(text) : null;
  const lesson = who === 'bot' && !opts.err && !opts.html ? parseGrammarSections(text) : null;
  if (lesson) renderGrammarLesson(bubble, lesson);
  else if (phrases) renderPhraseList(bubble, phrases);
  // opts.html is renderAnalysis() output: already escaped field by field, and
  // escaping it a second time would print the markup instead of the analysis.
  else if (opts.html) bubble.innerHTML = text;
  else bubble.innerHTML = renderText(text);

  const meta = document.createElement('div');
  meta.className = 'meta';
  // The speaker name goes in an element rather than a bare text node so that
  // grouping can hide it - CSS cannot select a text node.
  meta.append(
    Object.assign(document.createElement('span'), {className: 'who',
      textContent: who === 'bot' ? 'Fluenty' : 'You'}),
    Object.assign(document.createElement('i'), {textContent: now()}),
  );

  // A failed message gets one tool and it is not a copy button: there is
  // nothing useful to copy, and the only thing to do about it is try again.
  if (who === 'bot' && opts.err) {
    const retry = document.createElement('button');
    retry.className = 'mtool';
    retry.textContent = '↻';
    retry.title = 'Try again — دوباره';
    retry.setAttribute('aria-label', 'Try that again');
    retry.onclick = () => {
      const again = input.value.trim();
      if (!again || busy) return;
      send(again);
    };
    const box = document.createElement('div');
    box.className = 'tools-row';
    box.appendChild(retry);
    meta.appendChild(box);
  }

  // Every bot message gets its tools: hear it, copy it, ask again.
  if (who === 'bot' && !opts.err) {
    const tools = document.createElement('div');
    tools.className = 'tools-row';

    // No speaker on a message: the per-answer speaker is gone everywhere it
    // appeared - it turned every answer into a player, and the app already
    // has a Listening section for listening. Copy and ask-again stay.
    const copyBtn = document.createElement('button');
    copyBtn.className = 'mtool';
    copyBtn.textContent = '⧉';
    copyBtn.title = 'Copy — کپی';
    copyBtn.setAttribute('aria-label', 'Copy message');
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = '✓';
        setTimeout(() => (copyBtn.textContent = '⧉'), 1400);
      } catch (e) {
        copyBtn.textContent = '!';
        setTimeout(() => (copyBtn.textContent = '⧉'), 1400);
      }
    };

    // "Try that again" re-sends what the user actually asked, rather than
    // asking the bot to repeat itself - a learner who did not understand the
    // answer wants a different one, not the same words louder.
    const againBtn = document.createElement('button');
    againBtn.className = 'mtool';
    againBtn.textContent = '↻';
    againBtn.title = 'Ask again — یک بار دیگر';
    againBtn.setAttribute('aria-label', 'Ask that again');
    againBtn.hidden = !lastUserText;
    againBtn.onclick = () => {
      if (busy || !lastUserText) return;
      const again = lastUserText;
      // drop the question and the answer being retried, so the thread reads
      // as one attempt rather than three
      const rows = [...chat.querySelectorAll('.row.user, .row.bot')];
      const ui = rows.map((r) => r).filter((r) => r.classList.contains('user'));
      const lastUi = ui[ui.length - 1];
      if (lastUi) {
        let n = lastUi;
        while (n && n.nextElementSibling &&
               !n.nextElementSibling.classList.contains('user')) {
          n = n.nextElementSibling;
          n.remove();
        }
        lastUi.remove();
      }
      send(again);
    };

    // Say it after Fluenty: record the learner's repetition of the first
    // sentence and show which expected words were not heard.
    const sayBtn = document.createElement('button');
    sayBtn.className = 'mtool';
    sayBtn.type = 'button';
    sayBtn.textContent = '🎙';
    sayBtn.title = 'Repeat after Fluenty — تکرار کن';
    sayBtn.setAttribute('aria-label', 'Repeat after Fluenty for pronunciation feedback');
    sayBtn.onclick = () => repeatAfter(text, wrap);

    // Mark a reply as wrong or unclear; the flag shapes the next prompt and
    // is stored on the server for tuning.
    const fbBtns = [
      ['wrong', '✗', 'Wrong answer — پاسخ نادرست'],
      ['unclear', '?', 'Unclear — نامفهوم'],
    ].map(([label, mark, title]) => {
      const b = document.createElement('button');
      b.className = 'mtool';
      b.type = 'button';
      b.textContent = mark;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.onclick = () => {
        if (b.classList.contains('on')) return;
        ChatMemory.addFeedback({label: label, question: questionForFeedback,
          reply: text, roleplay: chatRoleplay});
        b.classList.add('on');
        b.textContent = '✓';
        toast(label === 'wrong'
          ? 'Thanks — I will explain it another way. / ممنون؛ این را جور دیگری می‌گویم.'
          : 'Thanks — I will make it clearer. / ممنون؛ ساده‌ترش می‌کنم.', 2200);
      };
      return b;
    });

    tools.append(copyBtn, againBtn, sayBtn, ...fbBtns);
    meta.appendChild(tools);
  }

  wrap.appendChild(bubble);
  wrap.appendChild(meta);

  /* A child answers by tapping, not by typing. Under every answer sit the same
     three cards: hear it, hear it slowly, and say you got it. They are drawn on
     the reply so they are exactly where the words are, and all three work with
     the network off. */
  if (who === 'bot' && !opts.err && !opts.typing && typeof Kids !== 'undefined' && Kids.on()) {
    const sticker = document.createElement('span');
    sticker.className = 'ksticker';
    sticker.setAttribute('aria-hidden', 'true');
    sticker.textContent = Kids.kidSticker(text);
    bubble.appendChild(sticker);
    const chips = document.createElement('div');
    chips.className = 'kchips';
    Kids.kidChips().forEach((chip) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'kchip';
      b.setAttribute('aria-label', chip.label + ' — ' + chip.fa);
      const icon = document.createElement('span');
      icon.className = 'e';
      icon.textContent = chip.icon;
      b.append(icon, Object.assign(document.createElement('span'), {textContent: chip.label}));
      const say = () => Speech.speak(speakable(text), null, {kind: 'Chat', title: speakable(text)});
      b.onclick = () => {
        if (chip.key === 'hear') say();
        else if (chip.key === 'slow') Speech.speak(speakable(text), null, {rate: 0.72, kind: 'Chat', title: speakable(text)});
        else {
          add('⭐ I got it!', 'user', {quiet: true});
          add(Kids.kidCheer(text), 'bot');
        }
      };
      chips.appendChild(b);
    });
    wrap.appendChild(chips);
  }

  row.appendChild(av);
  row.appendChild(wrap);
  chat.appendChild(row);
  /* Remember real conversation turns for the next prompt, and collect the
     words and corrections the tutor introduced. */
  if (!opts.err && !opts.typing && !opts.quiet && !opts.html &&
      (who === 'user' || who === 'bot')) {
    ChatMemory.addTurn(who === 'user' ? 'user' : 'assistant', text);
    if (who === 'bot') {
      ChatMemory.learnFromReply(text);
      ChatMemory.noteTutorCorrection(text);
    }
  }
  if (pinned) chat.scrollTop = chat.scrollHeight;
  else paintJump();
  return bubble;
}

/* Pronunciation feedback: record the learner repeating the first sentence of
   a reply, compare what was heard with the words on screen, and show the
   words that were missed. It reports words, not phonemes. */
function repeatAfter(text, wrap) {
  if (typeof STT === 'undefined' || !STT.supported()) {
    toast('This device has no speech recognition — type instead. / این دستگاه تشخیص گفتار ندارد.', 3600);
    return;
  }
  if (typeof SayMatch === 'undefined') return;
  const line = (speakable(text).match(/[^.!?]+[.!?]?/) || [''])[0].trim().slice(0, 180);
  if (!line) return;
  let fb = wrap.querySelector('.pronfb');
  if (!fb) {
    fb = document.createElement('div');
    fb.className = 'meta pronfb';
    wrap.appendChild(fb);
  }
  if (STT.listening) { try { STT.stop({discard: true}); } catch (e) { /* already stopped */ } }
  const wasListen = typeof chatListenMode !== 'undefined' && chatListenMode;
  if (wasListen) stopChatListen();
  fb.textContent = 'Listening… say: ' + line;
  STT.sink = (heard) => {
    STT.sink = null;
    const cmp = SayMatch.compare(line, heard || '');
    if (cmp.empty) {
      fb.textContent = 'Nothing was heard. Tap the microphone and try again. / چیزی شنیده نشد.';
    } else {
      fb.innerHTML = '<b>Pronunciation check:</b> ' + cmp.right + ' of ' + cmp.total +
        ' words heard (' + cmp.percent + '%)' +
        (cmp.missing.length
          ? ' · missed: <span class="miss">' + escapeHtml(cmp.missing.join(', ')) + '</span>'
          : ' · all words heard ✓');
    }
    if (wasListen) setTimeout(() => { if (typeof startChatListen === 'function') startChatListen(); }, 600);
  };
  if (!STT.begin()) {
    STT.sink = null;
    fb.textContent = 'The microphone did not start. / میکروفون شروع نشد.';
  }
}

/* What a reply sounds like out loud: the markup off, the emoji out (a voice
   reads them as their names), and the Persian words out, because an English
   voice reading Persian is noise. A bilingual line keeps its English part;
   dropping the whole line left a short reply silent. */
function speakable(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>|]/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[\u0600-\u06FF\u200c\u200f]+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function showTyping() {
  const row = document.createElement('div');
  row.className = 'row bot';
  row.id = 'typing';
  const kidBot = typeof Kids !== 'undefined' && Kids.on();
  row.innerHTML =
    '<div class="mav bot' + (kidBot ? '' : ' ai') + '">' + botFace() + '</div>' +
    '<div class="bubble-wrap"><div class="msg bot typing">' +
    '<span></span><span></span><span></span></div></div>';
  chat.appendChild(row);
  if (pinned) chat.scrollTop = chat.scrollHeight;
}
function hideTyping() { document.getElementById('typing')?.remove(); }

let busy = false;
const history = [];      // ↑/↓ recall, like every real messenger
let historyAt = -1;

/* The fox in the send box.
 *
 * She is the app's own mascot - the same cut-out the launcher, the header and
 * the boot card use - put where a companion belongs: inside the composer,
 * with only her head above its lip. The climb, the bob, the glance and the
 * blink are all CSS; this only decides when they start and adds the nod when a
 * message goes out. Nothing here is announced: she is aria-hidden decoration,
 * and her head takes one tap and nothing else - the band around her stays
 * inert, so the field she lives in never loses a click to her. */
/* One stable install id, so an account-less install still has a server-side
   token bucket of its own instead of sharing the machine's address. */
function deviceHeaders() {
  let id = '';
  try { id = localStorage.getItem('fluentify.device') || ''; } catch (e) { id = ''; }
  if (!id) {
    const bytes = new Uint8Array(12);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    id = 'd' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('fluentify.device', id); } catch (e) { /* private */ }
  }
  return {'X-Fluentify-Device': id};
}



const ChatFox = (() => {
  let timer = 0;
  let settle = 0;
  let peekTimer = 0;
  /* The sulk is for this visit only, and this is the whole of its memory: a
     variable. Nothing is written to localStorage, to a cookie or to the
     account, so a refresh or a reopened app always meets the fox as she was. */
  let hid = false;
  /* Reach, wave, point, shake. The CSS owns the timing; this only needs to know
     when the last frame is done so the class can come off and the idle bob can
     have the transform back. */
  const HELLO_MS = 8250;
  const el = () => document.getElementById('chatfox');
  /* Reduced motion is read live: the pref can be switched while the page is
     open, and an OS-level switch should not need a reload. */
  const still = () => !!(window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* The nod is a class, so it can be replayed on the next message - but it
     has to come off again or it would hold the head still: while it is on it
     replaces the bob. */
  function bindHead(head) {
    if (!head || head.dataset.foxBound) return;
    head.dataset.foxBound = '1';
    head.addEventListener('animationend', (e) => {
      if (e.animationName === 'foxNod') head.classList.remove('nod');
    });
  }

  /* One tap, one sulk. She gets upset where she is tapped, holds it for a
     beat so the face is actually read, then sinks behind the lip until only
     her eyes are over it - and stays there. The listener is bound with
     `once`, and `hid` is set before anything else, so a double tap, the
     synthetic click a browser fires after a touch, and a later tap on the
     eyes that are left cannot start it a second time. */
  function upset() {
    const f = el();
    if (!f || hid) return;
    hid = true;
    f.classList.add('on');
    /* One timeline at a time: the hello would take the same transforms, and
       the nod the same head, so both step aside for the sulk. */
    f.classList.remove('hello');
    clearTimeout(settle);
    const head = f.querySelector('.foxhead');
    if (head) head.classList.remove('nod');
    f.classList.add('upset');
    clearTimeout(peekTimer);
    /* Reduced motion: no sulk and no sinking, but the same final state, in
       the same frame as the tap. */
    if (still()) { f.classList.add('peeked'); return; }
    peekTimer = setTimeout(() => f.classList.add('peeked'), 700);
  }

  /* pointerdown is the one event a mouse, a finger and a pen all send, and it
     arrives before the click, so the reaction is immediate and there is no
     second event to deduplicate. passive: the composer is not being touched. */
  function bindSulk(head) {
    if (!head || head.dataset.foxSulk) return;
    head.dataset.foxSulk = '1';
    head.addEventListener('pointerdown', upset, {once: true, passive: true});
  }

  /* The hello runs once, when she is met - not on every keystroke and not on a
     loop. A second call while it is still running is ignored rather than
     restarted, so a page that remounts itself cannot make her stutter. */
  function hello() {
    const f = el();
    if (!f || still() || hid) return;
    if (f.classList.contains('hello')) return;
    f.classList.remove('hello');
    void f.offsetWidth;            // restart the timeline from frame zero
    f.classList.add('hello');
    clearTimeout(settle);
    settle = setTimeout(() => f.classList.remove('hello'), HELLO_MS);
  }

  function mount() {
    const f = el();
    if (!f) return;
    bindHead(f.querySelector('.foxhead'));
    bindSulk(f.querySelector('.foxhead'));
    clearTimeout(timer);
    if (still()) { f.classList.add('on'); return; }  // present, never moving
    /* After the boot card, not during it: she should be found, not waiting. */
    timer = setTimeout(() => { f.classList.add('on'); hello(); }, 900);
  }

  function nod() {
    const f = el();
    /* No nods from behind the box: the head is under the lip, and the only
       part of her still on show is the eyes. */
    if (!f || still() || hid) return;
    f.classList.add('on');
    const head = f.querySelector('.foxhead');
    if (!head) return;
    bindHead(head);
    head.classList.remove('nod');
    void head.offsetWidth;          // two messages in a row nod twice
    head.classList.add('nod');
  }

  return {mount, nod, hello, upset};
})();

async function localChatReply(text) {
  if (chatRoleplay && ROLEPLAY_LINES[chatRoleplay]) {
    const lines = ROLEPLAY_LINES[chatRoleplay];
    const turn = chatTurn;
    chatTurn += 1;
    if (turn <= 0) {
      return lines[0] + '\n\n' +
        'Answer in one or two English sentences. Ask for help in Persian if you need it.\n' +
        'به انگلیسی کوتاه جواب بده؛ اگر گیر کردی فارسی بپرس.';
    }
    return lines[1 + ((turn - 1) % (lines.length - 1))] + '\n\n' +
      'Keep going in English. Say "stop role-play" to finish. / با انگلیسی ادامه بده؛ برای پایان «stop role-play» را بنویس.';
  }
  try {
    await LocalTutor.load(text);
    return LocalTutor.reply(text);
  } catch (e) {
    return 'I am here — ask me for a word, a sentence, or a grammar point.\n' +
      'من اینجام؛ معنی یک واژه یا یک نکتهٔ گرامری را بپرس.';
  }
}

/* One stable install id, so an account-less install still has a server-side
   token bucket of its own instead of sharing the machine's address. */
/* Phase 3 Agent actions. The server validates destinations and confirmations;
   the client re-checks the panel whitelist and audience before opening a panel,
   and binds each confirmation button to the exact pending confirmation id. */
const AGENT_PANELS = {
  hpanel: {toggle: 'hometoggle', kids: false}, dpanel: {toggle: 'dtoggle', kids: false},
  vpanel: {toggle: 'vtoggle', kids: true}, gpanel: {toggle: 'gtoggle', kids: false},
  fpanel: {toggle: 'ftoggle', kids: false}, lpanel: {toggle: 'ltoggle', kids: false},
  rdpanel: {toggle: 'rdtoggle', kids: false}, stpanel: {toggle: 'stoggle', kids: false},
  bpanel: {toggle: 'btoggle', kids: false}, npanel: {toggle: 'ntoggle', kids: false},
  lvlpanel: {toggle: 'lvltoggle', kids: false}, pathpanel: {toggle: 'pathtoggle', kids: false},
  acpanel: {toggle: 'actoggle', kids: true}, rpanel: {toggle: 'rtoggle', kids: false},
  prpanel: {toggle: null, kids: false}, wqpanel: {toggle: null, kids: false},
  kpanel: {toggle: 'kidstoggle', kids: true}, hqpanel: {toggle: 'hqtoggle', kids: true},
  wrqpanel: {toggle: 'wrqtoggle', kids: true}, cwpanel: {toggle: 'cwtoggle', kids: true},
  krpanel: {toggle: null, kids: true}, sbpanel: {toggle: null, kids: true},
  kspanel: {toggle: null, kids: true}, ksaypanel: {toggle: null, kids: true},
  kppanel: {toggle: null, kids: true},
};

function agentIsKids() {
  try { return typeof Kids !== 'undefined' && typeof Kids.on === 'function' && !!Kids.on(); }
  catch (e) { return false; }
}

function openAgentPanel(panel, toggle) {
  const meta = AGENT_PANELS[panel];
  if (!meta) return false;
  if (agentIsKids() && !meta.kids) return false;
  if (!agentIsKids() && meta.kids) return false;
  try {
    if (typeof Panels !== 'undefined' && Panels && typeof Panels.set === 'function') {
      const onOpen = typeof PANEL_ON_OPEN !== 'undefined' ? PANEL_ON_OPEN[panel] : undefined;
      Panels.set(panel, true, onOpen);
      return true;
    }
  } catch (e) { /* try the toggle below */ }
  const id = meta.toggle || toggle;
  const btn = id ? document.getElementById(id) : null;
  if (btn) { btn.click(); return true; }
  return false;
}

function applyGoalAction(minutes) {
  const allowed = [5, 10, 15, 30, 60];
  const n = Number(minutes);
  if (!allowed.includes(n)) return;
  try {
    localStorage.setItem('fluentify.home.goal.v1', JSON.stringify({minutes: n}));
    window.dispatchEvent(new CustomEvent('fluentify:goal-changed', {detail: {minutes: n}}));
  } catch (e) { /* private mode */ }
}

function applyAgentActions(bubble, actions) {
  if (!bubble || !Array.isArray(actions) || !actions.length) return;
  actions.forEach((action) => {
    if (!action || typeof action !== 'object') return;
    if (action.type === 'navigate') {
      // Navigation is requested by the validated server action; the panel is
      // opened through the existing app router. External URLs are never used.
      if (AGENT_PANELS[action.panel]) openAgentPanel(action.panel, action.toggle);
    } else if (action.type === 'apply_goal') {
      applyGoalAction(action.minutes);
    } else if (action.type === 'confirm' && action.id) {
      renderAgentConfirm(bubble, action);
    }
  });
}

function renderAgentConfirm(bubble, action) {
  if (!action || !action.id || !bubble) return;
  if (bubble.querySelector('.agent-confirm[data-id="' + String(action.id).replace(/"/g, '') + '"]')) return;
  const card = document.createElement('div');
  card.className = 'agent-confirm';
  card.dataset.id = String(action.id);
  card.setAttribute('role', 'group');
  card.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(128,128,128,.25)';
  const summary = document.createElement('span');
  summary.style.cssText = 'flex:1 1 180px;font-size:13px;line-height:1.5';
  summary.textContent = String(action.summary || 'Confirm this change.');
  const btnStyle = 'padding:6px 11px;border-radius:9px;border:1px solid rgba(128,128,128,.35);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer';
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.dataset.decision = 'approve';
  yes.style.cssText = btnStyle;
  yes.textContent = 'Confirm ✓ | تأیید';
  const no = document.createElement('button');
  no.type = 'button';
  no.dataset.decision = 'cancel';
  no.style.cssText = btnStyle;
  no.textContent = 'Cancel | لغو';
  const done = (decision) => submitAgentConfirmation(action.id, decision, card, bubble);
  yes.onclick = () => done('approve');
  no.onclick = () => done('cancel');
  card.append(summary, yes, no);
  bubble.appendChild(card);
}

async function submitAgentConfirmation(id, decision, card, bubble) {
  if (!id || card.dataset.busy === '1') return;
  card.dataset.busy = '1';
  const buttons = [...card.querySelectorAll('button')];
  buttons.forEach((b) => { b.disabled = true; });
  try {
    const res = await fetch('/api/v1/agent/confirm', {
      method: 'POST',
      headers: Object.assign({'Content-Type': 'application/json'}, deviceHeaders(), authHeaders()),
      body: JSON.stringify({id: String(id), decision: decision}),
    });
    let payload = null;
    try { payload = JSON.parse(await res.text()); } catch (e) { payload = null; }
    if (!res.ok || !payload || !payload.ok) {
      const code = payload && payload.error && payload.error.code;
      const msg = code === 'confirmation_expired'
        ? 'That confirmation has expired. Please ask me again. / مهلت تأیید تمام شد؛ دوباره درخواست بده.'
        : code === 'confirmation_already_resolved'
          ? 'That confirmation was already handled. / این تأیید قبلاً بررسی شده است.'
          : code === 'auth_required'
            ? 'Please sign in again to confirm. / لطفاً دوباره وارد حساب شوید.'
            : 'The change could not be completed. Nothing was changed. / تغییر انجام نشد.';
      const note = document.createElement('span');
      note.textContent = msg;
      buttons.forEach((b) => b.remove());
      card.appendChild(note);
      card.dataset.busy = '0';
      return;
    }
    const data = payload.data || {};
    card.remove();
    if (data.reply) {
      const wrapped = (typeof Kids !== 'undefined' && Kids.on && Kids.on() && Kids.says)
        ? Kids.says('', data.reply) : data.reply;
      const b = add(wrapped, 'bot');
      chatAfterReply(data.reply);
      applyAgentActions(b, data.actions || []);
    }
  } catch (e) {
    buttons.forEach((b) => { b.disabled = false; });
    card.dataset.busy = '0';
    toast('The confirmation could not be sent. Try again. / ارسال تأیید ناموفق بود.', 2600);
  }
}

async function send(text) {
  // the opening prompt has done its job once the learner says anything
  const starters = document.getElementById('starters');
  if (starters) {
    starters.remove();
    const host = chat.closest('.chatwrap');
    if (host) host.classList.remove('has-starters');
  }
  text = (text || '').trim();
  if (!text) return;
  if (typeof Seed !== 'undefined' && Seed.spent && Seed.spent()) {
    Seed.paint();
    Seed.block();
    return;
  }
  if (chatListenMode) stopChatListen();
  if (chatRoleplay && /^(stop|end|exit)\s+role[\s-]?play|پایان نقش\s?بازی|توقف نقش\s?بازی/i.test(text)) {
    input.value = '';
    add(text, 'user');
    resetChatRoleplay();
    add('نقش‌بازی تمام شد. هر وقت خواستی دوباره شروع کن.\n' +
        'Role-play finished. Pick another scene whenever you like.', 'bot');
    renderStarters();
    return;
  }
  // Commands run before the `busy` guard: typing a section name while a
  // reply is still loading must still work, not be silently dropped.
  // Every command clears the composer — the typed word was a command, not a
  // message waiting to be sent.
  if (isClearCommand(text)) {
    input.value = '';
    add(text, 'user');
    clearChat();
    return;
  }
  // "analyze this sentence …" / «نقش دستوری کلمات چیه؟» — the bundled tagger
  // answers it on the device. Runs before the section commands, because both
  // match words like "grammar".
  if (await matchAnalyseCommand(text)) { input.value = ''; return; }
  // A request that asked for a sentence without giving one ("check my
  // grammar") gets the next sentence typed, before the sections and the tutor
  // can claim it. This is the context half of the analyser.
  if (await takePendingSentence(text)) { input.value = ''; return; }
  // "listening", "open grammar section", "بخش واژگان" → open the topbar panel
  const section = matchSectionCommand(text);
  if (section) {
    input.value = '';
    openSection(section[0], section[1], text);
    return;
  }
  // "save apple to review" / "open my review list" — also not chat messages.
  // matchReviewCommand does the work itself and returns true when it handled it.
  if (await matchReviewCommand(text)) { input.value = ''; return; }
  // Remember a plain sentence, so "check the sentence I just sent" has a
  // referent at the moment it is asked.
  if (looksLikeSentence(text)) lastTyped = text;
  if (busy) return;                      // real message, but one is in flight
  /* Online, the server owns the allowance and this check would duplicate it;
     offline (the APK), this page is the only counter there is. */
  const metered = !!(window.Cloud && Cloud.enabled);
  if (!metered && Seed.spent()) { Seed.block(); return; }
  busy = true;
  sendbtn.disabled = true;
  lastUserText = text;
  const reviewDone = ChatMemory.noteUsage(text);
  ChatMemory.noteMistakes(text);
  add(text, 'user');
  ChatFox.nod();
  input.value = '';
  history.push(text);
  historyAt = history.length;
  if (!metered) Seed.add(1);   // offline only: the server counts the rest
  showTyping();
  try {
    let r = null;
    let data = null;
    try {
      const ctrl = ('AbortController' in window) ? new AbortController() : null;
      /* Give the LLM gateway enough time to answer before falling back to
         the local tutor. The server uses a 45 s timeout by default. */
      const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 60000) : 0;
      try {
        const ctx = learnerContext(text, reviewDone);
        const ctxParam = Object.keys(ctx).length
          ? '&ctx=' + encodeURIComponent(JSON.stringify(ctx)) : '';
        r = await fetch('/api/chat?message=' + encodeURIComponent(text) + ctxParam,
                        {headers: Object.assign({}, deviceHeaders(), authHeaders()),
                         signal: ctrl ? ctrl.signal : undefined});
      } finally {
        if (timer) clearTimeout(timer);
      }
      const raw = await r.text();
      try { data = JSON.parse(raw); } catch (e) { data = null; }
    } catch (netErr) {
      /* No server answer at all: the device tutor handles this message. */
      r = null; data = null;
    }
    hideTyping();
    if (!r) {
      const local = await localChatReply(text);
      add(Kids.says(text, local), 'bot');
      chatAfterReply(local);
    } else {
      /* The server owns the count. A refused request cost nothing, and the
         number on the rail is whatever it just returned. */
      if (data && data.chat) Seed.sync(data.chat);
      if (!r.ok) {
        if (data && data.error && data.error.code === 'chat_quota_exhausted') {
          add(`🌙 Your Chat tokens for today are finished — ${SEED_GOAL} of ${SEED_GOAL}. / ` +
              `سهمیهٔ امروز چت (${SEED_GOAL} پیام) تمام شد.\n` +
              `The next ${SEED_GOAL} arrive in ${Seed.msText()} (00:00 GMT+3:30).\n` +
              'برای گفتگوی بیشتر، روی «+» کنار شمار توکن بزن تا بازارچه باز شود. / ' +
              'پریمیوم روزی ۲۵ پیام می‌دهد.', 'bot');
          if (typeof Premium !== 'undefined') Premium.open('chat');
          busy = false;
          Seed.paint();
          return;
        }
        /* A broken or non-JSON server error still has a local answer; a clean
           4xx business error keeps the server's own message. */
        if (r.status >= 500 || !data) {
          const local = await localChatReply(text);
          add(Kids.says(text, local), 'bot');
          chatAfterReply(local);
        } else {
          add('⚠️ The tutor could not answer that just now. / ' +
              'همین حالا پاسخ نداد. Try once more.', 'bot', {err: true});
        }
        busy = false;
        sendbtn.disabled = false;
        /* The market opens over the chat, and buying can take the user away
           to payment and back. The typed words stay in the box, untouched,
           so nothing is lost to a market trip. */
        if (r.status < 500 && data && !String(input.value || '').trim()) input.value = text;
        input.focus();
        return;
      }
      if (!data || typeof data.reply !== 'string' || !data.reply.trim()) {
        const local = await localChatReply(text);
        add(Kids.says(text, local), 'bot');
        chatAfterReply(local);
      } else {
        try { if (typeof Premium !== 'undefined' && Premium.clearDraft) Premium.clearDraft(); } catch (e) {}
        /* The kids layer wraps the same reply: the knowledge base is untouched,
           and an adult's reply is passed through exactly as it arrived. */
        const agentBubble = add(Kids.says(text, data.reply), 'bot');
        chatAfterReply(data.reply);
        applyAgentActions(agentBubble, data.actions || []);
        if (chatRoleplay) chatTurn += 1;
        // finishing a practice unlocks that topic's exam — refresh the panel so
        // the 🎓 button stops showing the lock
        if (/exam is now open|آزمون باز شد/i.test(data.reply) &&
            document.getElementById('gpanel').classList.contains('open') &&
            typeof window.loadGrammar === 'function') {
          window.loadGrammar();
        }
      }
    }
  } catch (e) {
    hideTyping();
    const local = await localChatReply(text);
    add(Kids.says(text, local), 'bot');
    chatAfterReply(local);
  }
  busy = false;
  if (!(typeof Seed !== 'undefined' && Seed.spent && Seed.spent())) {
    sendbtn.disabled = false;
    input.focus();
  }
}

document.getElementById('composer').addEventListener('submit', e => {
  e.preventDefault();
  send(input.value);
});

/* ---------- spelling and context, under the words you type ----------------
   Two layers, both on the device, neither of them a cloud model.

   1. Spelling. nspell (spell/nspell.js) reading the SCOWL en_US dictionary
      (spell.json). It applies the affix rules, so "studies" and "walked" are
      words and "recieve" is not, and it ranks three suggestions out of the
      whole list by edit distance.

   2. Context. No dictionary can see the mistake in "I will meat you
      tomorrow": both spellings are words. So the app's own correction rules
      (corrections.json - the same ones the tutor quotes) run over the box,
      plus the confusions that are always one word or the other:
      your/you're, its/it's, then/than, much/many. Each carries its reason, so
      a tap explains rather than just overrules.

   Nothing is replaced while typing. A word is underlined, a tap on it opens
   the suggestions and the learner chooses - the point of the app is to see
   the correction, not to have it happen behind the cursor.

   Names, addresses, e-mails, ALL-CAPS abbreviations, numbers, any word with
   Persian in it and Fluentify's own taught words are never flagged, and
   neither is anything the learner added to their own words. */
const Spell = (() => {
  const PERSONAL = 'fluentify.spell.words';
  const box = document.getElementById('input');
  const mirror = document.getElementById('spellmirror');
  if (!box || !mirror) return {init() {}, refresh() {}, close() {}};

  let engine = null, loading = null, ready = false;
  const personal = new Set();
  const ignored = new Set();          // Ignore: this session only
  const extra = new Set();            // Fluentify's own taught words
  let findings = [];
  let pop = null, openAt = -1, timer = 0;
  let pressAt = 0, pressX = 0, pressY = 0, pressed = false;

  try {
    JSON.parse(localStorage.getItem(PERSONAL) || '[]')
      .forEach((w) => personal.add(String(w).toLowerCase()));
  } catch (e) { /* storage blocked: no personal words, everything else works */ }

  const lower = (w) => w.toLowerCase().replace(/^['’]+|['’]+$/g, '');

  /* ---------- layer 2: the mistakes a dictionary cannot see ---------- */
  const CONFUSIONS = [
    /* `at` is the capture that is actually wrong: the rule has to see the words
       around it to know, and the line goes under the one word that changes. */
    { label: 'meat / meet', at: 2,
      re: /\b(will|would|shall|can|could|may|might|must|to|gonna)\s+(meat)\b/gi,
      fix: () => 'meet',
      why: '“meat” is the food; “meet” is to see someone.' },
    { label: 'meat / meet', at: 1,
      re: /\b(meat)\s+(you|me|him|her|them|us)\b/gi,
      fix: () => 'meet',
      why: '“meat” is the food; “meet” is to see someone.' },
    { label: 'your / you’re',
      re: /\byour\s+([a-z]+ing)\b/gi,
      fix: (m) => 'you’re ' + m[1],
      why: '“you’re” is “you are”; “your” needs a thing after it.' },
    { label: 'its / it’s',
      re: /\bits\s+(a|an|the|not|going|very|so|really|too|been|time|okay|better)\b/gi,
      fix: (m) => 'it’s ' + m[1],
      why: '“it’s” is “it is”; “its” is the possessive.' },
    { label: 'its / it’s',
      re: /\bit’s\s+(name|color|colour|price|size|owner|own)\b/gi,
      fix: (m) => 'its ' + m[1],
      why: '“its” is the possessive; “it’s” is “it is”.' },
    { label: 'there / their / they’re',
      re: /\bthere\s+(book|books|car|house|name|friend|friends|dog|parents|phone|teacher|idea)\b/gi,
      fix: (m) => 'their ' + m[1],
      why: '“their” belongs to them; “there” is a place.' },
    { label: 'there / their / they’re',
      re: /\btheir\s+(is|are|was|were|going|coming|doing|looking)\b/gi,
      fix: (m) => (/^(going|coming|doing|looking)$/i.test(m[1])
        ? 'they’re ' + m[1] : (/^is$/i.test(m[1]) ? 'there is' : 'there ' + m[1])),
      why: '“they’re” is “they are”; “there” points at a place; “their” belongs to them.' },
    { label: 'then / than',
      re: /\b(more|less|better|worse|bigger|smaller|faster|slower|older|younger|easier|harder|cheaper|taller|shorter|higher|lower|rather|fewer|greater)\s+then\b/gi,
      fix: (m) => m[1] + ' than',
      why: 'Comparing takes “than”: bigger than, not bigger then.' },
    { label: 'to / too',
      re: /\bto\s+(much|many|late|early|big|small|hot|cold|expensive|difficult|easy|tired|busy|good|fast|slow|young|old)\b/gi,
      fix: (m) => 'too ' + m[1],
      why: '“too” means excessively; “to” points somewhere.' },
    { label: 'to / too',
      re: /\btoo\s+(go|come|eat|see|do|make|be|have|say|take|get|give|know|think|work|study|play|read|write|speak|learn|buy|find)\b/gi,
      fix: (m) => 'to ' + m[1],
      why: 'Before a verb it is “to”: to go, to see.' },
    { label: 'loose / lose',
      re: /\b(don’t|don't|didn’t|didn't|will|would|can|could|might|never|not|to)\s+loose\b/gi,
      fix: (m) => m[1] + ' lose',
      why: '“lose” is to no longer have it; “loose” is not tight.' },
    { label: 'of / have',
      re: /\b(should|could|would|must|might)\s+of\b/gi,
      fix: (m) => m[1] + ' have',
      why: 'The perfect is “should have”, never “should of”.' },
    { label: 'advice / advise',
      re: /\b(please|to|will|can|could|should|would|must)\s+advice\b/gi,
      fix: (m) => m[1] + ' advise',
      why: '“advise” is the verb; “advice” is the thing.' },
    { label: 'effect / affect',
      re: /\b(has|have|had|an|a|the|no|big|huge|side|bad|good)\s+affect\b/gi,
      fix: (m) => m[1] + ' effect',
      why: '“effect” is the noun; “affect” is the verb.' },
    { label: 'weather / whether',
      re: /\bweather\s+(or|to|it|they|he|she|we|you)\b/gi,
      fix: (m) => 'whether ' + m[1],
      why: '“whether” offers two possibilities; “weather” is rain and sun.' },
    { label: 'quiet / quite',
      re: /\bquiet\s+(good|nice|big|small|difficult|easy|hot|cold|expensive|late|early|a lot|well)\b/gi,
      fix: (m) => 'quite ' + m[1],
      why: '“quite” means fairly; “quiet” means little noise.' },
    { label: 'desert / dessert',
      re: /\b(want|wants|wanted|order|ordered|eat|ate|have|had|make|made|for|some|the)\s+desert\b/gi,
      fix: (m) => m[1] + ' dessert',
      why: 'The sweet course is “dessert” — two s’s, stress on the end.' },
    { label: 'much / many',
      re: /\bmuch\s+(people|books|cars|friends|things|words|students|children|days|years|times|questions)\b/gi,
      fix: (m) => 'many ' + m[1],
      why: 'Countable things take “many”.' },
    { label: 'much / many',
      re: /\bmany\s+(water|money|time|information|homework|food|bread|work|advice|traffic)\b/gi,
      fix: (m) => 'much ' + m[1],
      why: 'Uncountable things take “much”.' },
    { label: 'past / passed',
      re: /\b(in|the)\s+passed\b/gi,
      fix: (m) => m[1] + ' past',
      why: '“past” is the time before now; “passed” is went by.' },
    { label: 'live / leave',
      re: /\b(live|lives|living)\s+(me|him|her|them|us|it)\b/gi,
      fix: (m) => (m[1].length === 4 ? 'leave' : m[1].slice(0, -1)) + ' ' + m[2],
      why: '“leave” is to go away; “live” is where you stay.' },
  ];

  /* The `d` flag is what makes a capture's offsets readable, so a rule can
     underline one word out of the phrase it had to read. Where the engine is
     too old for it the rules still run and the phrase is underlined instead. */
  try { new RegExp('a', 'd'); } catch (e) { /* no indices on this engine */ }
  try {
    CONFUSIONS.forEach((r) => { r.re = new RegExp(r.re.source, r.re.flags + 'd'); });
  } catch (e) { /* keep the plain patterns */ }

  const RULES = CONFUSIONS.slice();

  /* The tutor's own rules, the ones in corrections.json. Only the ones whose
     fix is a plain text substitution: the rest need a part of speech or a
     re-ordering, and a half-applied version of those would be worse than no
     underline at all. */
  function fromCorrections(doc) {
    const out = [];
    ((doc && doc.rules) || []).forEach((r) => {
      const fix = r.fix || '';
      if (!fix || /\{(pp|base|sg|th|ing|past)\}/.test(fix) || /reorder/i.test(fix)) return;
      let re;
      try { re = new RegExp(r.pattern, 'gid'); } catch (e) {
        try { re = new RegExp(r.pattern, 'gi'); } catch (e2) { return; }
      }
      out.push({
        re, label: r.label, why: r.why,
        fix: (m) => fix.replace(/\{(\d+)\}/g,
          (_, n) => (m[Number(n)] == null ? '' : m[Number(n)])).trim(),
      });
    });
    return out;
  }

  /* ---------- the dictionary ---------- */
  function load() {
    if (loading || ready) return loading;
    if (typeof window.NSpell !== 'function') return Promise.resolve(false);
    loading = loadJSON('spell').then((doc) => {
      /* Strings, not buffers: nspell decodes either, and the page has no
         Buffer. */
      engine = window.NSpell(doc.aff, doc.dic);
      (doc.extra || []).forEach((w) => {
        extra.add(w);
        try { engine.add(w); } catch (e) { /* a bad entry is not the end */ }
      });
      personal.forEach((w) => { try { engine.add(w); } catch (e) {} });
      ready = true;
      refresh();
      return true;
    }).catch(() => { loading = null; return false; });
    /* the rules travel separately: the box can be checked for the contextual
       mistakes before the 971 KB dictionary has finished arriving */
    loadJSON('corrections').then((doc) => {
      RULES.push(...fromCorrections(doc));
      refresh();
    }).catch(() => {});
    return loading;
  }

  function known(word) {
    if (!engine) return true;                 // never underline what cannot be checked
    const w = lower(word).replace(/’/g, "'");
    if (!w) return true;
    if (extra.has(w) || personal.has(w) || ignored.has(w)) return true;
    if (engine.correct(w)) return true;
    const bare = w.replace(/['’]s$/, '').replace(/n['’]t$/, '');
    if (bare !== w && engine.correct(bare)) return true;
    return false;
  }

  function suggest(word) {
    if (!engine) return [];
    const w = lower(word).replace(/’/g, "'");
    return (engine.suggest(w) || [])
      .filter((s) => /^[a-z][a-z'’-]*$/.test(s)).slice(0, 3);
  }

  function spans(text, re) {
    const out = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) out.push([m.index, m.index + m[0].length]);
    return out;
  }

  const URLS = /\b(?:https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w-]+\.[\w.]+\b|\[fox:[a-z-]+\]/gi;

  /* Is this word one to leave alone? Names, addresses, abbreviations, numbers
     and anything with Persian in it are not mistakes. */
  function skip(text, start, end, word, masked) {
    if (masked.some(([a, b]) => start < b && end > a)) return true;
    if (/\d/.test(word)) return true;
    if (word.length < 2) return true;
    if (word === word.toUpperCase()) return true;      // USA, OK, lol
    if (/[a-z][A-Z]/.test(word)) return true;          // iPhone
    const before = text.slice(Math.max(0, start - 1), start);
    const after = text.slice(end, end + 1);
    if (before === '#' || before === '@' || before === '[') return true;
    if (after === '@') return true;
    if (word[0] !== word[0].toLowerCase()) {
      /* A capital in the middle of a sentence is a name (Ali, Tehran). At the
         start of one it may just be a word, so that one is checked in lower
         case - and capitalised again when a suggestion is applied. */
      const head = text.slice(0, start).replace(/\s+$/, '');
      const fresh = !head || /[.!?:\n\r]$/.test(head) || /[.!?]["')\]]$/.test(head);
      if (!fresh) return true;
    }
    return false;
  }

  function check(text) {
    const out = [];
    const claimed = [];
    RULES.forEach((rule) => {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(text))) {
        if (!m[0]) { rule.re.lastIndex += 1; continue; }
        let start = m.index, end = start + m[0].length;
        let word = m[0];
        if (rule.at) {
          /* The wrong word, not the whole phrase the rule had to read. The
             `d` flag gives its offsets; without it (an older engine) the
             phrase is underlined rather than nothing. */
          const at = rule.at;
          const where = m.indices && m.indices[at];
          if (where) {
            start = where[0];
            end = where[1];
            word = m[at];
          } else {
            const off = m[0].indexOf(m[at]);
            if (off >= 0) { start = m.index + off; end = start + m[at].length; word = m[at]; }
          }
        }
        let fix;
        try { fix = rule.fix(m); } catch (e) { fix = ''; }
        if (!fix || fix === word) continue;
        if (claimed.some(([a, b]) => start < b && end > a)) continue;
        claimed.push([start, end]);
        out.push({ start, end, word, kind: 'context',
                   suggestions: [fix], label: rule.label, why: rule.why || '' });
        if (out.length > 20) break;
      }
    });

    const masked = spans(text, URLS);
    const words = /[A-Za-z][A-Za-z'’-]*/g;
    let m;
    while ((m = words.exec(text))) {
      const word = m[0], start = m.index, end = start + word.length;
      if (claimed.some(([a, b]) => start < b && end > a)) continue;
      if (skip(text, start, end, word, masked)) continue;
      if (known(word)) continue;
      out.push({ start, end, word, kind: 'spell',
                 suggestions: suggest(word), label: 'Spelling', why: '' });
    }
    out.sort((a, b) => a.start - b.start);
    return out;
  }

  /* ---------- drawing the lines ---------- */
  function paint() {
    const text = box.value || '';
    mirror.replaceChildren();
    let at = 0;
    findings.forEach((f) => {
      if (f.start < at) return;
      if (f.start > at) mirror.appendChild(document.createTextNode(text.slice(at, f.start)));
      const span = document.createElement('span');
      span.className = f.kind === 'context' ? 'miss ctxt' : 'miss';
      span.dataset.start = String(f.start);
      span.textContent = text.slice(f.start, f.end);
      mirror.appendChild(span);
      at = f.end;
    });
    if (at < text.length) mirror.appendChild(document.createTextNode(text.slice(at)));
  }

  function syncMirror() {
    const cs = getComputedStyle(box);
    ['font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
     'letter-spacing', 'line-height', 'padding-top', 'padding-right',
     'padding-bottom', 'padding-left', 'text-indent', 'word-spacing',
     'word-break', 'white-space', 'direction', 'text-align', 'tab-size']
      .forEach((p) => { mirror.style.setProperty(p, cs.getPropertyValue(p)); });
    syncScroll();
  }

  function syncScroll() {
    mirror.style.transform = 'translateY(' + (-box.scrollTop) + 'px)';
  }

  function refresh() {
    if (!ready) { load(); return; }
    findings = check(box.value || '');
    paint();
    if (openAt >= 0 && !findings.some((f) => f.start === openAt)) close();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 140);
  }

  /* ---------- the card ---------- */
  function close() {
    if (pop) pop.remove();
    pop = null;
    openAt = -1;
  }

  function apply(f, text) {
    const value = box.value || '';
    const capital = /^[A-Z]/.test(f.word) && text === text.toLowerCase();
    const insert = capital ? text.charAt(0).toUpperCase() + text.slice(1) : text;
    box.value = value.slice(0, f.start) + insert + value.slice(f.end);
    const caret = f.start + insert.length;
    try { box.focus(); box.setSelectionRange(caret, caret); } catch (e) {}
    close();
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function open(f) {
    close();
    openAt = f.start;
    const span = mirror.querySelector('[data-start="' + f.start + '"]');
    const r = span ? span.getBoundingClientRect() : box.getBoundingClientRect();

    const card = document.createElement('div');
    card.className = 'spellpop';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Suggestions for ' + f.word);

    const head = document.createElement('div');
    head.className = 'spellhead';
    const word = document.createElement('b');
    word.textContent = f.word;
    const kind = document.createElement('span');
    kind.textContent = f.kind === 'context' ? (f.label || 'Context') : 'Spelling';
    head.append(word, kind);
    card.appendChild(head);

    if (f.suggestions.length) {
      const list = document.createElement('div');
      list.className = 'spelllist';
      f.suggestions.slice(0, 3).forEach((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = s;
        b.onclick = () => apply(f, s);
        list.appendChild(b);
      });
      card.appendChild(list);
    } else {
      const none = document.createElement('div');
      none.className = 'spellnone';
      none.textContent = 'No suggestion — add it if it is a word you use.';
      card.appendChild(none);
    }

    if (f.why) {
      const why = document.createElement('div');
      why.className = 'spellwhy';
      why.textContent = f.why;
      card.appendChild(why);
    }

    const acts = document.createElement('div');
    acts.className = 'spellacts';
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.textContent = 'Ignore — نادیده بگیر';
    skipBtn.onclick = () => { ignored.add(lower(f.word)); close(); refresh(); };
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.textContent = 'Add to my words — افزودن';
    addBtn.onclick = () => {
      personal.add(lower(f.word));
      try { localStorage.setItem(PERSONAL, JSON.stringify([...personal])); }
      catch (e) { /* private mode: the word lasts the session */ }
      if (engine) { try { engine.add(lower(f.word)); } catch (e) {} }
      close();
      refresh();
    };
    acts.append(skipBtn, addBtn);
    card.appendChild(acts);

    document.body.appendChild(card);
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - cw - 8);
    let top = r.top - ch - 8;
    if (top < 8) top = Math.min(r.bottom + 8, window.innerHeight - ch - 8);
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(Math.max(8, top)) + 'px';
    pop = card;
  }

  /* ---------- when it opens ---------- */
  function tap(ev) {
    const caret = box.selectionStart;
    const hit = findings.find((f) => caret >= f.start && caret <= f.end);
    if (hit) open(hit);
    else close();
  }

  function init() {
    syncMirror();
    box.addEventListener('input', schedule);
    box.addEventListener('keyup', schedule);
    box.addEventListener('paste', schedule);
    box.addEventListener('cut', schedule);
    box.addEventListener('focus', schedule);
    box.addEventListener('scroll', syncScroll, { passive: true });
    window.addEventListener('resize', () => { syncMirror(); });

    /* A short tap on a word, not a long press: a hold is how text gets
       selected on a phone, and the native handles must have it. */
    box.addEventListener('pointerdown', (ev) => {
      pressed = true; pressAt = Date.now();
      pressX = ev.clientX; pressY = ev.clientY;
    });
    box.addEventListener('pointerup', (ev) => {
      if (!pressed) return;
      pressed = false;
      if (Date.now() - pressAt > 650) return;
      if (Math.abs(ev.clientX - pressX) + Math.abs(ev.clientY - pressY) > 12) return;
      setTimeout(() => tap(ev), 0);
    });
    box.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });

    document.addEventListener('pointerdown', (ev) => {
      if (pop && !pop.contains(ev.target)) close();
    }, true);
    document.addEventListener('keydown', (ev) => {
      if (pop && ev.key === 'Escape') { ev.stopPropagation(); close(); }
    }, true);
    document.getElementById('composer')
      .addEventListener('submit', () => setTimeout(() => { close(); refresh(); }, 0));

    load();
  }

  return {
    init, refresh, close,
    /* Read-only check for a sentence the learner sends, without changing the
       composer. Uses the same spelling and usage rules as the underlines. */
    checkText(text) {
      try {
        if (!ready) load();
        return check(String(text || ''));
      } catch (e) { return []; }
    },
  };
})();
Spell.init();
/* ---------- motion seed: the bird fills up with daily usage ---------- */
/* Twenty-five messages a day: a lesson, a few questions and a correction are
   what a learner actually reads in one sitting, and a limit set past that is
   only a number. Both bands read this one constant - the adult rail, the kid
   rail, the block and the streak. */
let SEED_GOAL = 5;        // free messages a day; the server sets the real number per account
/* The day is Iran's day, not UTC's: GMT+3:30, so the session rolls over at
   00:00 Tehran, which is 20:30 UTC. A learner in Tehran at 23:59 local (20:29
   UTC) is still in the session they started that morning, and one minute later
   they get a fresh twenty-five - whatever the UTC date says. Iran has had no daylight
   saving since 2022, so the offset is a constant rather than a rule set. */
const SEED_TZ_MIN = 210;                  // +03:30
const Seed = {
  state: { day: '', count: 0, streak: 0, best: 0 },
  warned: false,                 // only explain the limit once per session
  /* The session day is the calendar date in Tehran, so the roll is midnight
     there - the same instant msLeft() counts down to. */
  key(d = new Date()) {
    const local = new Date(d.getTime() + SEED_TZ_MIN * 60 * 1000);
    return local.getUTCFullYear() + '-' +
           String(local.getUTCMonth() + 1).padStart(2, '0') + '-' +
           String(local.getUTCDate()).padStart(2, '0');
  },
  /* when the current session ends: the next midnight in Tehran */
  msLeft() {
    const local = new Date(Date.now() + SEED_TZ_MIN * 60 * 1000);
    return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(),
                    local.getUTCDate() + 1, 0, 0, 0, 0) - local.getTime();
  },
  /* Minutes left, and never "0h 00m" while the reset is still ahead: flooring
     to zero for the last minute reads as "this should be open already". */
  msText() {
    const ms = this.msLeft();
    if (ms < 60000) return 'under a minute';
    const mins = Math.floor(ms / 60000);
    const h = Math.floor(mins / 60), m = mins % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
  },
  /* The countdown is a clock, not a snapshot. It used to be written only when
     a message was sent, so a screen read on the next morning still counted the
     hours from when the note first appeared - and, worse, the only thing that
     ever re-read the day was a send, which a locked composer cannot do, so the
     app never unlocked itself at midnight. This is that tick. */
  tick() {
    /* A backgrounded page has no reader to update. The visibility listener
       below runs the same tick the moment the app comes back. */
    if (document.hidden) return;
    if (this.rollDay()) { this.paint(); return; }
    this.noteText();
  },
  load() {
    try {
      const raw = localStorage.getItem('fluentify.seed');
      if (raw) this.state = Object.assign(this.state, JSON.parse(raw));
    } catch (e) { /* private mode: keep in memory only */ }
    this.rollDay();
    this.paint();
    // Every half minute, and again the moment a sleeping tab comes back: a
    // phone that was asleep at midnight must not wake up to yesterday's lock.
    clearInterval(Seed.timer);
    Seed.timer = setInterval(() => Seed.tick(), 30000);
    const refetch = () => { Seed.refresh(); };
    document.addEventListener('fluentify:cloud-ready', refetch);
    document.addEventListener('fluentify:cloud-signed-in', refetch);
    document.addEventListener('fluentify:cloud-signed-out', refetch);
    window.addEventListener('online', refetch);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { Seed.tick(); Seed.refresh(); }
    });
    // The server is the source of truth. Wait for the cloud session when one
    // is present, so a restored sign-in never gets replaced by a guest count.
    const cloudOn = !!(window.Cloud && Cloud.enabled);
    if (!cloudOn || (window.Cloud && (Cloud.accessToken || (Cloud.signedIn && Cloud.signedIn())))) {
      Seed.refresh();
    }
  },
  save() {
    try { localStorage.setItem('fluentify.seed', JSON.stringify(this.state)); } catch (e) {}
  },
  rollDay() {
    const today = this.key();
    if (this.state.day === today) return false;
    if (this.state.day) {
      // yesterday completed the goal → the streak continues
      if (this.state.count >= SEED_GOAL) this.state.streak += 1;
      else this.state.streak = 0;
      this.state.best = Math.max(this.state.best, this.state.streak);
    }
    this.state.day = today;
    this.state.count = 0;
    this.warned = false;
    this.save();
    return true;
  },
  /* The offline build has no server to count for it, so there the page is the
     gate: refused here, explained once, and the day rolls on the clock below.
     Online this is never the gate - /api/chat counts and refuses. */
  spent() {
    if (this.rollDay()) this.paint();
    return this.state.count >= SEED_GOAL;
  },
  block() {
    if (this.warned) return;
    this.warned = true;
    const kid = typeof Kids !== 'undefined' && Kids.on();
    if (kid) {
      add(`🌙 That is all ${SEED_GOAL} messages for today — well done! / ` +
          `امروز ${SEED_GOAL} پیام تمام شد، آفرین!\n` +
          `Come back in ${this.msText()} for ${SEED_GOAL} more. / ` +
          `${this.msText()} دیگر ${SEED_GOAL} پیام تازه می‌رسد.`, 'bot');
    } else {
      add(`🌙 You've used all ${SEED_GOAL} messages for today — the seed is full.\n` +
          `Your next ${SEED_GOAL} messages arrive in ${this.msText()} (00:00 GMT+3:30).`,
          'bot');
    }
    this.paint();
  },
  /* The number on this rail is the one the server returned. `quota` carries
     the allowance (5 free, 25 Premium), the used count and the reset day, so
     editing localStorage cannot raise the limit or reset the count. */
  sync(quota) {
    if (!quota) return;
    const allowance = Number(quota.allowance);
    if (allowance > 0) SEED_GOAL = allowance;
    if (typeof quota.used === 'number') {
      if (quota.day && quota.day !== this.state.day) this.state.day = quota.day;
      this.state.count = Math.max(0, Number(quota.used) || 0);
    }
    this.save();
    this.paint();
  },
  /* Read the real used count from the server on load, on sign-in, when the
     app comes back, and when the network returns. The local copy paints first
     so the header never flashes an empty state while the request is in flight. */
  async refresh() {
    if (!navigator.onLine || typeof fetch !== 'function') return;
    try {
      const res = await fetch('/api/v1/chat/quota', {
        credentials: 'include',
        headers: Object.assign({}, deviceHeaders(), authHeaders()),
      });
      if (!res.ok) return;
      const payload = await res.json();
      const chat = payload && payload.data ? payload.data.chat : (payload && payload.chat);
      if (chat) this.sync(chat);
    } catch (e) { /* keep the local count; the next online or focus retries */ }
  },
  add(n = 1) {
    const before = this.state.count;
    this.state.count += n;
    if (before < SEED_GOAL && this.state.count >= SEED_GOAL) {
      this.streak = Math.max(this.streak, 0);
      this.celebrate();
    }
    this.save();
    this.paint();
  },
  celebrate() {
    const av = document.querySelector('.avatar');
    if (av) { av.classList.add('bloom'); setTimeout(() => av.classList.remove('bloom'), 1600); }
    const kid = typeof Kids !== 'undefined' && Kids.on();
    if (kid) {
      add(`🌱 ${SEED_GOAL} messages today — the seed is full! / ` +
          `امروز ${SEED_GOAL} پیام خواندی، دانه پر شد!\n` +
          `The next ${SEED_GOAL} come in ${this.msText()}. / ` +
          `پیام‌های بعدی ${this.msText()} دیگر.`, 'bot');
    } else {
      add(`🌱 Today's seed is full — ${SEED_GOAL} messages done! You have finished ` +
          `for today; the next session starts in ${this.msText()} (00:00 GMT+3:30).`,
          'bot');
    }
  },
  paint() {
    const pct = Math.min(100, Math.round((this.state.count / SEED_GOAL) * 100));
    const full = pct >= 100;
    const av = document.querySelector('.avatar');
    const mark = av && av.querySelector('img');
    if (mark) {
      // the seed ring around the bird grows through the day
      mark.style.setProperty('--seed', pct + '%');
      av.classList.toggle('full', full);
    }
    const meter = document.getElementById('seedmeter');
    if (meter) {
      meter.innerHTML = '';
      const bar = document.createElement('i');
      bar.style.width = pct + '%';
      const t = document.createElement('span');
      const shown = Math.min(this.state.count, SEED_GOAL);
      t.textContent = shown + '/' + SEED_GOAL;
      meter.append(bar, t);
      // the tooltip is written by noteText, with the countdown it reports
    }
    this.lockUI(full);
  },
  /* The sentence under the rail. Split out of lockUI so the half-minute tick
     can refresh the countdown without rebuilding the meter - rewriting that
     would restart the bar's width transition twice a minute. English only:
     this is chrome about the app's own clock, not something being taught. */
  noteText() {
    const card = document.getElementById('tokcard');
    if (!card) return;
    const used = Math.min(this.state.count, SEED_GOAL);
    const at = this.msText();
    const kid = typeof Kids !== 'undefined' && Kids.on();
    /* The card is a limit notice, not a warning rail: it appears only when
       the allowance is actually spent, and stays hidden before that. */
    if (used < SEED_GOAL) {
      card.hidden = true;
      card._html = '';
      card.removeAttribute('data-tone');
      return;
    }
    const cta = kid ? '' :
      '<button type="button" class="prem-open tok-cta" id="prem-open-full">' +
      'Get more tokens</button>';
    const html =
      '<span class="tok-ico" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
        'stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.4v4.9l3.1 1.9"/></svg>' +
      '</span>' +
      '<span class="tok-kicker">Fluenty · Daily limit</span>' +
      '<strong class="tok-title">' + (kid ? 'All done for today' : 'Daily limit reached') + '</strong>' +
      '<span class="tok-count"><b>' + used + '</b><span>/ ' + SEED_GOAL + ' messages used</span></span>' +
      '<span class="tok-progress" aria-hidden="true"><i></i></span>' +
      '<p class="tok-note">' +
        (kid
          ? 'New messages arrive at 00:00 in <b>' + at + '</b>.'
          : 'Your next ' + SEED_GOAL + ' messages arrive at 00:00 Tehran time in <b>' + at + '</b>.') +
      '</p>' + cta;
    card.dataset.tone = 'full';
    card.hidden = false;
    if (card._html !== html) {
      card._html = html;
      card.innerHTML = html;
      const fullBtn = card.querySelector('#prem-open-full');
      if (fullBtn) fullBtn.addEventListener('click', () => {
        if (typeof Premium !== 'undefined') Premium.openMarket('chatquota', 'tokens');
      });
    }
    // The tooltip carries the same clock, so it is refreshed with it.
    const meter = document.getElementById('seedmeter');
    if (meter) {
      meter.title = `Seed 100% · streak ${this.state.streak} session(s) · ` +
        `${used}/${SEED_GOAL} messages · resets in ${at} (00:00 GMT+3:30)`;
    }
  },
  /* Grey out the composer so the block is visible, not just enforced. Both
     writing and listening forms are retired together: the text box and send
     button, the mic, and the mode switch. Any active recognition is stopped. */
  lockUI(full) {
    const box = document.getElementById('composer');
    if (!box) return;
    box.classList.toggle('locked', full);
    document.body.classList.toggle('chat-locked', full);
    const inputEl = document.getElementById('input');
    const sendEl = document.getElementById('sendbtn');
    const micEl = document.getElementById('mic');
    const modeBtns = document.querySelectorAll('[data-chat-mode]');
    if (full) {
      if (inputEl) inputEl.disabled = true;
      if (sendEl) sendEl.disabled = true;
      if (micEl) {
        micEl.disabled = true;
        micEl.setAttribute('aria-disabled', 'true');
      }
      modeBtns.forEach((b) => {
        b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
      });
      if (typeof stopChatListen === 'function') stopChatListen();
      try { if (typeof Speech !== 'undefined' && Speech.stop) Speech.stop(); } catch (e) { /* no voice */ }
      document.querySelectorAll('.ftopic, .vbtn, .gmain, .go').forEach((n) => {
        n.classList.add('locked');
      });
    } else {
      if (inputEl) inputEl.disabled = false;
      if (sendEl) sendEl.disabled = !!busy;
      if (micEl) {
        micEl.disabled = false;
        if (typeof STT !== 'undefined' && STT.supported && STT.supported()) micEl.removeAttribute('aria-disabled');
        else micEl.setAttribute('aria-disabled', 'true');
      }
      modeBtns.forEach((b) => {
        b.disabled = false;
        b.removeAttribute('aria-disabled');
      });
      document.querySelectorAll('.ftopic.locked, .vbtn.locked, .gmain.locked, .go.locked')
        .forEach((n) => n.classList.remove('locked'));
    }
    this.noteText();
  },
};

/* ---------- listening: CEFR A1-C2, spoken aloud ---------- */

/* Speech: on Android use the app's native engine (offline, natural voice);
   everywhere else fall back to the Web Speech API. */
const Speech = {
  playing: null,
  voice: null,
  seq: 0,
  /* General American is the model accent, so a US English voice wins even when
     the device also ships a British one. The name bonus still decides between
     two US voices; the language bonus only decides which accent is used. */
  pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    const list = speechSynthesis.getVoices();
    if (!list.length) return null;
    const score = (v) => {
      let s = 0;
      const n = (v.name || '').toLowerCase();
      if (/natural|neural|premium|enhanced/.test(n)) s += 100;
      if (/google/.test(n)) s += 60;
      if (/(samantha|ava|allison|susan|zira|aria|jenny|michelle|libby|sonia|joanna|matthew|guy|alex)/.test(n)) s += 45;
      if (v.localService) s += 25;           // offline = instant, no network
      if (/^en[-_]US/i.test(v.lang)) s += 40;
      else if (/^en[-_]CA/i.test(v.lang)) s += 10;
      else if (/^en[-_]GB/i.test(v.lang)) s -= 10;
      if (/female|woman/.test(n)) s += 8;
      if (/(compact|eloquence|espeak)/.test(n)) s -= 50;   // robotic engines
      return s;
    };
    const en = list.filter((v) => /^en/i.test(v.lang));
    const us = en.filter((v) => /^en[-_]US/i.test(v.lang));
    const pool = us.length ? us : (en.length ? en : list);
    return pool.slice().sort((a, b) => score(b) - score(a))[0] || null;
  },
  current(u, token) {
    return !!(this.playing && this.playing.utter === u && this.playing.token === token);
  },
  /* Stop the engine and cancel late callbacks. Every new utterance bumps the
     token, so a cancelled utterance can never advance the sentence player. */
  cancel() {
    this.seq += 1;
    const cur = this.playing;
    if (cur) {
      if (cur.timer) { try { clearTimeout(cur.timer); } catch (e) { /* gone */ } }
      if (cur.utter) {
        cur.utter.onstart = null;
        cur.utter.onboundary = null;
        cur.utter.onend = null;
        cur.utter.onerror = null;
      }
    }
    try {
      if ('speechSynthesis' in window) {
        if (speechSynthesis.speaking || speechSynthesis.pending || speechSynthesis.paused) {
          speechSynthesis.cancel();
          if (speechSynthesis.paused && speechSynthesis.resume) speechSynthesis.resume();
        }
      }
    } catch (e) { /* nothing to cancel */ }
    try {
      if (window.AndroidTTS && window.AndroidTTS.stop) window.AndroidTTS.stop();
    } catch (e) { /* no bridge */ }
    this.playing = null;
  },
  /* opts: {rate, boundary, onStart, onBoundary}
       rate        the utterance's own speed control (0.5 - 1.5). The engine
                   keeps the voice's pitch, which is the whole point at 0.5.
       boundary    ask for word events. Android's native engine reports them
                   through the bridge on API 26+; engines with no events get
                   a fallback clock in the reader.
       onStart     called when the voice actually starts speaking.
       onBoundary  called with {charIndex, charLength, name} as the voice
                   starts each word. The highlight clock follows these events
                   so slow and normal speeds stay in sync. */
  speak(text, onEnd, opts) {
    const o = opts || {};
    const rate = o.rate == null ? 0.95 : Math.max(0.5, Math.min(1.5, Number(o.rate) || 1));
    const hadSpeech = !!this.playing;
    this.cancel();
    /* The shared player advances its own queue with quietStop, so moving to
       the next line does not broadcast a stop that resets that section. */
    if (hadSpeech && !o.quietStop) {
      try { document.dispatchEvent(new Event('fluentify:speech-stop')); } catch (e) { /* no document */ }
    }
    const token = ++this.seq;
    const native = !!window.AndroidTTS && window.AndroidTTS.speak;
    const boundary = !!o.onBoundary;
    // Android: the native engine (high-quality offline voices), unless the
    // caller needs word timings and the page has an engine that reports them
    if (native && (!('speechSynthesis' in window) || !boundary)) {
      const entry = {
        text, title: o.title || text, kind: o.kind || 'Voice',
        native: true, rate, token, id: '',
        offset: 0, progress: 0, paused: false, onEnd: onEnd || null, timed: false,
      };
      this.playing = entry;
      const hasProgress = typeof window.AndroidTTS.hasProgress === 'function'
        && window.AndroidTTS.hasProgress();
      const mine = (id) => this.playing === entry && (!entry.id || String(id) === entry.id);
      if (hasProgress) {
        window.FluentifyTTS = {
          start: (id) => {
            if (!mine(id)) return;
            if (o.onStart) o.onStart();
          },
          boundary: (id, charIndex, charLength) => {
            if (!mine(id)) return;
            const at = (Number(entry.offset) || 0) + (Number(charIndex) || 0);
            entry.progress = at;
            if (o.onBoundary) o.onBoundary({
              charIndex: at,
              charLength: Number(charLength) || 0,
              name: '',
            });
          },
          done: (id) => {
            if (!mine(id)) return;
            this.playing = null;
            this.emit();
            if (onEnd) onEnd();
          },
          error: (id) => {
            if (!mine(id)) return;
            this.playing = null;
            this.emit();
            if (onEnd) onEnd({ error: 'speech' });
          },
        };
      } else {
        entry.timed = true;
        if (o.onStart) o.onStart();
        entry.timer = setTimeout(() => {
          if (this.playing !== entry) return;
          this.playing = null;
          this.emit();
          if (onEnd) onEnd();
        }, Math.max(2200, (text.length * 62) / rate));
      }
      try {
        if (typeof window.AndroidTTS.speakRate === 'function') {
          const id = window.AndroidTTS.speakRate(text, rate);
          if (hasProgress && id) entry.id = String(id);
        } else {
          window.AndroidTTS.speak(text);
        }
      } catch (err) {
        if (this.playing === entry) this.playing = null;
        this.emit();
        return false;
      }
      this.emit();
      return true;
    }
    if (!('speechSynthesis' in window)) return false;
    const u = new SpeechSynthesisUtterance(text);
    if (!this.voice) this.voice = this.pickVoice();
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice ? this.voice.lang : 'en-US';
    u.rate = rate;
    u.pitch = o.pitch == null ? 1.0 : o.pitch;
    u.volume = 1;
    const entry = { text, title: o.title || text, kind: o.kind || 'Voice', utter: u, rate, token };
    this.playing = entry;
    u.onstart = () => {
      if (!this.current(u, token)) return;
      if (o.onStart) o.onStart();
    };
    u.onboundary = (e) => {
      if (!this.current(u, token)) return;
      if (o.onBoundary) o.onBoundary(e);
    };
    u.onend = () => {
      if (!this.current(u, token)) return;
      this.playing = null;
      this.emit();
      if (onEnd) onEnd();
    };
    /* An engine can refuse an utterance (no voice for the language, synthesis
       unavailable, the page not allowed to speak). That is not the end of the
       text: the story player has to hear about it, so it stops and says so
       instead of walking silently to the last line. */
    u.onerror = (e) => {
      if (!this.current(u, token)) return;
      this.playing = null;
      this.emit();
      if (onEnd) onEnd({ error: (e && e.error) || 'error' });
    };
    try {
      if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    } catch (e) { /* nothing to cancel */ }
    try {
      speechSynthesis.speak(u);
      /* Some engines stay paused after a preceding utterance. */
      if (speechSynthesis.paused && speechSynthesis.resume) speechSynthesis.resume();
    } catch (err) {
      /* speak() throws synchronously on a bad utterance, and on some engines
         when it is already mid-sentence. Unhandled, this.playing stayed set
         for ever: the bar never appeared, the page believed it was still
         talking, and the next press of any say-button read as a stop rather
         than a start. */
      if (this.playing === entry) this.playing = null;
      this.emit();
      return false;
    }
    this.emit();
    return true;
  },
  /* Pause holds the utterance in place: the bar stays visible and Resume
     continues it. Stop is different: it cancels the utterance and hides the
     bar. Android's engine has no pause call, so the native path stops the
     sound and re-speaks the rest from the last word boundary on resume. */
  pause() {
    const cur = this.playing;
    if (!cur || cur.paused) return false;
    if (cur.native) {
      cur.paused = true;
      cur.offset = Number(cur.progress) || 0;
      if (cur.timed && cur.timer) {
        try { clearTimeout(cur.timer); } catch (e) { /* gone */ }
        cur.timer = null;
      }
      try { if (window.AndroidTTS && window.AndroidTTS.stop) window.AndroidTTS.stop(); } catch (e) { /* no bridge */ }
      return true;
    }
    if ('speechSynthesis' in window && !speechSynthesis.paused) {
      try {
        speechSynthesis.pause();
        if (speechSynthesis.paused) { cur.paused = true; return true; }
      } catch (e) { /* engine cannot pause */ }
    }
    return false;
  },
  resume() {
    const cur = this.playing;
    if (!cur || !cur.paused) return false;
    if (cur.native) {
      const base = Number(cur.offset) || 0;
      const rest = cur.text.slice(base);
      if (!rest.trim()) {
        cur.paused = false;
        this.playing = null;
        this.emit();
        if (cur.onEnd) cur.onEnd();
        return true;
      }
      cur.paused = false;
      try {
        if (window.AndroidTTS && typeof window.AndroidTTS.speakRate === 'function') {
          const id = window.AndroidTTS.speakRate(rest, cur.rate);
          cur.id = id ? String(id) : '';
        } else if (window.AndroidTTS && window.AndroidTTS.speak) {
          window.AndroidTTS.speak(rest);
          cur.id = '';
        } else return false;
      } catch (e) {
        cur.paused = true;
        return false;
      }
      if (cur.timed) {
        cur.timer = setTimeout(() => {
          if (this.playing !== cur) return;
          this.playing = null;
          this.emit();
          if (cur.onEnd) cur.onEnd();
        }, Math.max(2200, (rest.length * 62) / cur.rate));
      }
      this.emit();
      return true;
    }
    if ('speechSynthesis' in window && speechSynthesis.paused) {
      try {
        speechSynthesis.resume();
        cur.paused = false;
        return true;
      } catch (e) { /* engine cannot resume */ }
    }
    return false;
  },
  stop() {
    const was = !!this.playing;
    this.cancel();
    this.emit();
    /* Readers that keep their own play button and row highlight listen for
       this so a stop from the main bar also clears their state. */
    if (was) {
      try { document.dispatchEvent(new Event('fluentify:speech-stop')); } catch (e) { /* no document */ }
    }
  },
  isPlaying(text) { return !!this.playing && this.playing.text === text; },

  /* Player watches this. Most of the page calls Speech.speak directly, so
     without a signal the bar would only ever know about the clips it started
     itself and would sit there blank while a word was being spoken. */
  onchange: null,
  emit() { if (this.onchange) this.onchange(this.playing); },
};
