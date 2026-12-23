/* ==========================================================================
 * HERO QUEST
 * A small adventure for a kids account only: six ranks, three short missions
 * each, and every mission is five to eight English challenges. The low ranks
 * are drawn from the same kids.json the rest of the layer uses, so a mission
 * is revision with a map around it rather than a second curriculum; the high
 * ranks carry their own short texts and rules, because by then the kid bank
 * has nothing harder left to offer.
 *
 * Difficulty is placed, not assumed: the level check's own result decides
 * which rank a child starts at, and a rank only opens after the one below it
 * is finished. Ranks are game progress and never touch the CEFR result.
 *
 * Progress is a list of finished-mission events in localStorage, one list per
 * account, with an id on every event. The list is the state: stars are the
 * best event for a mission, so a replay can improve a score and a replayed or
 * re-sent event can never double it. When the page is online the same list is
 * posted to /api/quest/sync, which unions it with the copy it holds; offline
 * the queue simply stays here, and nothing about playing needs the network.
 * ==========================================================================*/
const Quest = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  const KEY = 'fluentify.quest.v1';
  const DEVICE = 'fluentify.quest.device';
  const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  /* Which rank a CEFR level belongs to. The six ranks are not one level each,
     so the two are matched by hand: an A1 child starts at the gate, a B1 child
     at the castle whose challenges are A2-B1, and the top two levels share the
     summit, which is the hardest material the game has. The ranks in between
     are skipped on purpose, and every rank below stays open on the map. */
  const RANK_OF_LEVEL = {A1: 0, A2: 1, B1: 3, B2: 4, C1: 5, C2: 5};

  let game = null, bank = null, loading = null, failed = '';
  let state = null;
  let run = null;            // the mission being played, in memory
  let view = 'map';
  let openRank = 0;

  const on = () => typeof Experience !== 'undefined' && Experience.kids();

  /* ----------------------------------------------------------- identity */
  /* The same child on the same browser keeps one list; a second account on
     the same device gets its own. The email is hashed rather than stored, so
     the key in localStorage cannot be read back as an address. */
  function accountKey() {
    let who = 'guest';
    try {
      const acc = typeof Auth !== 'undefined' && Auth.profile ? Auth.profile() : null;
      who = (acc && (acc.user || acc.email || acc.name)) || 'guest';
    } catch (e) { who = 'guest'; }
    let h = 2166136261;
    for (let i = 0; i < who.length; i += 1) {
      h ^= who.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  const storeKey = () => KEY + '.' + accountKey();

  function readState() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(storeKey()) || 'null'); } catch (e) { raw = null; }
    const st = raw && typeof raw === 'object' ? raw : {};
    st.v = 1;
    /* Anything can be in localStorage after a bad write or a half-finished
       sync, and every reader here assumes `m` and `s` exist. Drop the rest
       rather than let one broken row take the map down. */
    st.events = (Array.isArray(st.events) ? st.events : [])
      .filter((e) => e && e.id && e.m)
      .map((e) => ({id: String(e.id).slice(0, 64), m: String(e.m).slice(0, 32),
                    s: Math.max(0, Math.min(3, Number(e.s) || 0)),
                    at: Number(e.at) || 0}));
    st.dirty = !!st.dirty;
    st.syncedAt = Number(st.syncedAt) || 0;
    /* What she has shown she knows, item by item: right and wrong counts and
       when it last came up. Mission events record stars; this records memory,
       which is what spaced review and the learning report are made of. */
    const items = {};
    if (st.items && typeof st.items === 'object') {
      Object.keys(st.items).slice(0, 400).forEach((k) => {
        const it = st.items[k];
        if (!it || typeof it !== 'object') return;
        items[String(k).slice(0, 64)] = {
          r: Math.max(0, Math.min(99, Number(it.r) || 0)),
          w: Math.max(0, Math.min(99, Number(it.w) || 0)),
          at: Number(it.at) || 0,
        };
      });
    }
    st.items = items;
    return st;
  }
  function writeState() {
    if (!state) return;
    try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch (e) { /* private mode */ }
  }
  /* One item, one answer. `counted` on the challenge keeps a retry from
     counting twice: the first attempt is the evidence, the second practice. */
  function noteItem(id, ok) {
    if (!id || !state) return;
    const row = state.items[id] || (state.items[id] = {r: 0, w: 0, at: 0});
    if (ok) row.r += 1; else row.w += 1;
    row.at = Date.now();
    writeState();
  }
  const DAY_MS = 86400000;
  /* What is worth asking again: anything still wrong more often than right,
     and anything that has not come up for three days. That is the review
     queue, and it is built from her own answers rather than a schedule. */
  function dueItems(now) {
    const t = now || Date.now();
    const items = state && state.items ? state.items : {};
    return Object.keys(items).filter((id) => {
      const it = items[id];
      if (it.w > it.r) return true;
      return it.at > 0 && t - it.at > 3 * DAY_MS;
    });
  }

  function deviceKey() {
    let key = '';
    try { key = localStorage.getItem(DEVICE) || ''; } catch (e) { key = ''; }
    if (/^[A-Za-z0-9_-]{8,64}$/.test(key)) return key;
    const a = new Uint8Array(12);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < a.length; i += 1) a[i] = Math.floor(Math.random() * 256);
    key = Array.from(a).map((x) => x.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(DEVICE, key); } catch (e) { /* private mode */ }
    return key;
  }

  /* ----------------------------------------------------------- progress */
  function merge(list) {
    const have = new Set(state.events.map((e) => e.id));
    (list || []).forEach((event) => {
      if (!event || !event.id || have.has(event.id)) return;
      if (!event.m) return;
      have.add(event.id);
      state.events.push({id: String(event.id), m: String(event.m),
                         s: Math.max(0, Math.min(3, Number(event.s) || 0)),
                         at: Number(event.at) || Date.now()});
    });
    state.events.sort((a, b) => (a.at - b.at) || a.id.localeCompare(b.id));
    if (state.events.length > 500) state.events = state.events.slice(-500);
  }

  const starsOf = (id) => state.events
    .filter((e) => e.m === id).reduce((best, e) => Math.max(best, e.s), 0);
  const played = (id) => state.events.some((e) => e.m === id);
  const totalStars = () => Object.keys(missions()).reduce((sum, id) => sum + starsOf(id), 0);
  const maxStars = () => (game ? game.missions.length * 3 : 0);

  function missions() {
    const out = {};
    (game ? game.missions : []).forEach((m) => { out[m.id] = m; });
    return out;
  }
  function rankMissions(rankId) {
    return (game ? game.missions : [])
      .filter((m) => m.rank === rankId)
      .sort((a, b) => a.order - b.order);
  }
  function rankDone(rankId) {
    const list = rankMissions(rankId);
    return list.length > 0 && list.every((m) => starsOf(m.id) > 0);
  }
  function rankIndexAtLeast(rankId) {
    const i = (game ? game.ranks : []).findIndex((r) => r.id === rankId);
    return i < 0 ? 0 : i;
  }

  /* What the level check said, plus the deepest CEFR level the learning path
     records as passed. The better of the two is the placement: a child who is
     working at B1 should not be walked back through "book, pencil, teacher",
     and one with an A1 result should not be dropped into B1 texts. */
  function placement() {
    let best = 0;
    try {
      const raw = localStorage.getItem('fluentify.level.v2.result');
      const r = raw ? JSON.parse(raw) : null;
      if (r && r.overall) {
        const key = String(r.overall).toUpperCase();
        if (Object.prototype.hasOwnProperty.call(RANK_OF_LEVEL, key)) best = RANK_OF_LEVEL[key];
      }
    } catch (e) { /* no level yet */ }
    try {
      const raw = localStorage.getItem('fluentify.path.v1');
      const p = raw ? JSON.parse(raw) : null;
      const levels = (p && p.levels) || {};
      LEVELS.forEach((name) => {
        if (levels[name] && levels[name].passed
            && Object.prototype.hasOwnProperty.call(RANK_OF_LEVEL, name)) {
          best = Math.max(best, RANK_OF_LEVEL[name]);
        }
      });
    } catch (e) { /* no path yet */ }
    return Math.max(0, Math.min(LEVELS.length - 1, best));
  }

  /* How many ranks are open: one more than the deepest finished rank, and
     never fewer than the placement. Finishing a rank always opens the next
     one, so a child on the easy setting can climb; starting high does not
     open everything, so the placement cannot skip the work above it. */
  function unlockedCount() {
    if (!game) return 1;
    const ranks = game.ranks;
    let deepest = -1;
    ranks.forEach((r, i) => { if (rankDone(r.id)) deepest = Math.max(deepest, i); });
    // a placement opens its own rank and everything below it
    const byPlacement = Math.min(ranks.length - 1, Math.max(0, placement()));
    const byProgress = deepest + 1;
    return Math.max(1, Math.min(ranks.length, Math.max(byPlacement + 1, byProgress + 1)));
  }
  function rankUnlocked(i) { return i < unlockedCount(); }
  /* Where a child should be, not where the list starts: a B1 learner's home
     rank is the B1 rank, even with every beginner mission still untouched.
     The lower ranks stay open on the map, because revisiting them is allowed
     and starting there is not forced. */
  const startRank = () => Math.min(placement(), unlockedCount() - 1);

  function currentRank() {
    if (!game) return 0;
    const start = startRank();
    for (let i = start; i < game.ranks.length; i += 1) {
      if (rankUnlocked(i) && !rankDone(game.ranks[i].id)) return i;
    }
    for (let i = 0; i < start; i += 1) {
      if (!rankDone(game.ranks[i].id)) return i;
    }
    return unlockedCount() - 1;
  }

  function nextMission() {
    if (!game) return null;
    for (let i = startRank(); i < game.ranks.length; i += 1) {
      const rank = game.ranks[i];
      if (!rankUnlocked(i)) break;
      const list = rankMissions(rank.id);
      for (let j = 0; j < list.length; j += 1) {
        if (j > 0 && !played(list[j - 1].id)) break;   // missions open in order
        if (!played(list[j].id)) return list[j];
      }
    }
    return null;
  }
  const missionOpen = (m) => {
    const list = rankMissions(m.rank);
    const at = list.findIndex((x) => x.id === m.id);
    return rankUnlocked(rankIndexAtLeast(m.rank)) && (at <= 0 || played(list[at - 1].id));
  };
  function missionAfter(id) {
    const m = missions()[id];
    if (!m) return null;
    const list = rankMissions(m.rank);
    const at = list.findIndex((x) => x.id === id);
    return list[at + 1] || null;
  }

  /* ------------------------------------------------------- the challenges */
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(seed) {
    let s = seed || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function shuffled(list, seed) {
    const out = list.slice();
    const r = rng(seed);
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(r() * (i + 1));
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }
  function find(list, id) { return (list || []).find((x) => x.id === id); }

  function allWords() {
    const out = [];
    ((bank && bank.words) || []).forEach((theme) => (theme.words || []).forEach((w) => {
      out.push(Object.assign({theme: theme.id}, w));
    }));
    return out;
  }

  /* A word and three meanings: the right one, then two others of the same
     kind, so the options are wrong for a reason rather than by accident. */
  function vocabChallenge(word, seed) {
    const others = allWords().filter((w) => w.fa !== word.fa);
    const picks = shuffled(others, seed).slice(0, 2);
    const options = shuffled([word.fa].concat(picks.map((w) => w.fa)), seed + 7);
    return {
      t: 'choice',
      q: 'What does “' + word.word + '” mean?',
      q_fa: '«' + word.word + '» یعنی چه؟',
      options: options,
      answer: word.fa,
      item: 'w:' + word.word,
      why_en: word.word + ' means “' + word.def_en + '” — ' + word.example_en,
      why_fa: '«' + word.word + '» یعنی «' + word.fa + '» — ' + word.example_fa,
      speak: word.word,
    };
  }

  /* The word is missing from its own sentence: she has to recall it, not
     recognise its translation. A word whose example does not contain it (an
     irregular form) falls back to the meaning question rather than asking
     something that cannot be answered. */
  function vocabGap(word, seed) {
    const sentence = String(word.example_en || '');
    const safe = String(word.word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordRe = new RegExp('\\b' + safe + '\\b', 'i');
    if (!wordRe.test(sentence)) return null;
    const same = allWords().filter((w) => w.theme === word.theme && w.word !== word.word);
    const picks = shuffled(same.length ? same : allWords().filter((w) => w.word !== word.word),
      seed + 5).slice(0, 2);
    if (picks.length < 2) return null;
    return {
      t: 'gap',
      q: 'Which word is missing?',
      q_fa: 'کدام واژه جا افتاده است؟',
      sentence: sentence.replace(wordRe, '___'),
      answer: word.word,
      options: shuffled([word.word].concat(picks.map((w) => w.word)), seed + 9),
      item: 'w:' + word.word,
      why_en: '“' + word.word + '” = ' + word.def_en + '. ' + sentence,
      why_fa: '«' + word.word + '» یعنی «' + word.fa + '». ' + word.example_fa,
      speak: sentence,
    };
  }

  function matchChallenge(theme, seed) {
    const pairs = shuffled(theme.words, seed).slice(0, 4).map((w) => [w.word, w.fa]);
    return {
      t: 'match',
      q: 'Match each English word with its meaning.',
      q_fa: 'هر واژهٔ انگلیسی را با معنی‌اش جفت کن.',
      pairs: pairs,
      why_en: 'The pairs are the words and their Persian meanings. Tap a word, then its meaning.',
      why_fa: 'جفت‌ها واژه و معنی فارسی آن‌اند. روی واژه بزن، سپس روی معنی‌اش.',
    };
  }

  function grammarChallenge(lesson, seed) {
    const quiz = (lesson && lesson.quiz) || [];
    if (!quiz.length) return null;
    const item = quiz[hash(lesson.id + seed) % quiz.length];
    return {
      t: 'choice',
      q: item.q,
      q_fa: 'جای خالی را پر کن.',
      options: item.options.slice(),
      answer: item.answer,
      item: 'g:' + lesson.id,
      why_en: item.why_en,
      why_fa: item.why_fa,
      speak: String(item.q).replace(/___/g, item.answer),
    };
  }

  function phraseChallenge(set, seed) {
    const all = [];
    ((bank && bank.phrases) || []).forEach((s) => (s.items || []).forEach((it) => all.push(it)));
    const item = (set.items || [])[hash('p' + seed) % Math.max(1, (set.items || []).length)];
    if (!item) return null;
    const wrong = shuffled(all.filter((x) => x.en !== item.en), seed + 3).slice(0, 2);
    return {
      t: 'choice',
      q: 'Which English sentence means “' + item.fa + '”?',
      q_fa: 'کدام جملهٔ انگلیسی معنای «' + item.fa + '» را می‌دهد؟',
      options: shuffled([item.en].concat(wrong.map((x) => x.en)), seed + 11),
      answer: item.en,
      item: 'p:' + item.en,
      why_en: 'You say: ' + item.en,
      why_fa: 'می‌گویی: ' + item.en,
      speak: item.en,
    };
  }

  function orderChallenge(lesson, seed) {
    const examples = (lesson && lesson.examples) || [];
    if (!examples.length) return null;
    const ex = examples[hash('o' + lesson.id + seed) % examples.length];
    return {
      t: 'order',
      q: 'Put the words in order.',
      q_fa: 'واژه‌ها را مرتب کن.',
      answer: ex.en,
      item: 'o:' + lesson.id,
      why_en: 'The sentence is: ' + ex.en,
      why_fa: 'جمله این است: ' + ex.en,
      fa: ex.fa,
    };
  }

  function readChallenge(passage, seed) {
    const qs = passage.questions || [];
    if (!qs.length) return null;
    const item = qs[hash('r' + passage.id + seed) % qs.length];
    return {
      t: 'read',
      q: item.q,
      q_fa: 'متن را بخوان و پاسخ بده.',
      options: item.options.slice(),
      answer: item.answer,
      item: 'r:' + passage.id,
      why_en: item.why_en,
      why_fa: item.why_fa,
      passage_en: passage.text_en,
      passage_fa: passage.text_fa,
    };
  }

  function listenChallenge(clip, seed) {
    const qs = clip.questions || [];
    if (!qs.length) return null;
    const item = qs[hash('l' + clip.id + seed) % qs.length];
    return {
      t: 'listen',
      q: item.q,
      q_fa: 'گوش کن و پاسخ بده.',
      options: item.options.slice(),
      answer: item.answer,
      why_en: item.why_en,
      why_fa: item.why_fa,
      lines: (clip.lines || []).slice(),
    };
  }

  /* The authored item, normalised: the file stores what a teacher wrote, the
     engine wants the same shape the generated ones have. */
  function authored(item) {
    const base = {
      t: item.t,
      q: item.q,
      q_fa: item.q_fa || 'پاسخ درست را انتخاب کن.',
      options: item.options ? item.options.slice() : null,
      answer: item.answer,
      item: item.t + ':' + String(item.answer || '').slice(0, 40),
      why_en: item.why_en,
      why_fa: item.why_fa,
      accept: item.accept || null,
      passage_en: item.passage_en || '',
      passage_fa: item.passage_fa || '',
      lines: item.lines || null,
    };
    if (base.t === 'order') base.tokens = String(item.answer).split(' ');
    return base;
  }

  /* A mission is its recipe in order: the builds first, then what was written
     for it. Every mission in the file has six. The picks are seeded from the
     mission id, so replaying a mission asks the same questions - a child who
     retries for a third star is being marked on the same paper, not a new
     one. */
  function challengesFor(mission) {
    const out = [];
    const seed = hash(mission.id);
    const used = new Set();
    const wordPool = () => allWords().filter((w) => !used.has(w.word));

    (mission.build || []).forEach((step, i) => {
      const local = seed + i * 101;
      if (step.type === 'vocab') {
        const theme = find(bank && bank.words, step.theme);
        if (!theme) return;
        const pool = shuffled(wordPool().filter((w) => w.theme === step.theme), local);
        /* Anything due for review comes first: a word she missed, or one she
           has not met for three days, is the one worth spending the recall on. */
        const due = new Set(dueItems());
        pool.sort((a, b) => (due.has('w:' + b.word) ? 1 : 0) - (due.has('w:' + a.word) ? 1 : 0));
        pool.slice(0, step.n).forEach((w, k) => {
          used.add(w.word);
          // The first word is recalled inside its sentence; the rest are
          // recognised, so every mission holds both kinds of knowledge.
          const gap = k === 0 ? vocabGap(w, local + k) : null;
          out.push(gap || vocabChallenge(w, local + k));
        });
      } else if (step.type === 'match') {
        const theme = find(bank && bank.words, step.theme);
        if (!theme) return;
        /* Four pairs, preferring words the earlier challenges did not use.
           The theme has six, and a vocab step takes two or three, so the
           remainder is topped up from the other themes rather than shrinking
           the matching game to whatever happens to be left. */
        const free = theme.words.filter((w) => !used.has(w.word));
        const spare = allWords().filter((w) => w.theme !== step.theme && !used.has(w.word));
        const four = free.concat(spare).slice(0, 4);
        if (four.length < 3) return;
        four.forEach((w) => used.add(w.word));
        out.push(matchChallenge({words: four}, local));
      } else if (step.type === 'grammar') {
        const lesson = find(bank && bank.grammar, step.lesson);
        const ch = lesson && grammarChallenge(lesson, local);
        if (ch) out.push(ch);
      } else if (step.type === 'phrase') {
        const set = find(bank && bank.phrases, step.set);
        const ch = set && phraseChallenge(set, local);
        if (ch) out.push(ch);
      } else if (step.type === 'order') {
        const lesson = find(bank && bank.grammar, step.lesson);
        const ch = lesson && orderChallenge(lesson, local);
        if (ch) out.push(ch);
      } else if (step.type === 'read') {
        const passage = find(bank && bank.reading, step.passage);
        const ch = passage && readChallenge(passage, local);
        if (ch) out.push(ch);
      } else if (step.type === 'listen') {
        const clip = find(bank && bank.listening, step.clip);
        const ch = clip && listenChallenge(clip, local);
        if (ch) out.push(ch);
      }
    });
    (mission.authored || []).forEach((item) => {
      const ch = authored(item);
      if (ch.t === 'order' && !ch.tokens) ch.tokens = String(ch.answer).split(' ');
      out.push(ch);
    });
    return out;
  }

  /* ------------------------------------------------------- loading */
  function load() {
    if (!loading) {
      loading = loadJSON('heroquest').then((g) => loadJSON('kids').then((k) => {
        game = g; bank = k;
        return g;
      })).catch((err) => {
        failed = err && err.message ? err.message : 'the adventure could not be read';
        throw err;
      });
    }
    return loading;
  }


  /* ------------------------------------------------------------ small dom */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function faLine(text, cls) {
    const e = el('span', cls || 'hqfa', text);
    e.dir = 'rtl';
    e.lang = 'fa';
    return e;
  }
  function sayButton(text, label) {
    const b = el('button', 'ksay', '🔊');
    b.type = 'button';
    b.title = 'Hear it — بشنو';
    b.setAttribute('aria-label', (label || 'Hear it') + ': ' + text);
    b.onclick = () => { if (typeof Speech !== 'undefined' && Speech.speak) Speech.speak(text); };
    return b;
  }
  function starsRow(n) {
    const wrap = el('span', 'hqstars');
    for (let i = 0; i < 3; i += 1) {
      const st = el('i', i < n ? 'on' : '', '★');
      st.setAttribute('aria-hidden', 'true');
      wrap.appendChild(st);
    }
    wrap.setAttribute('aria-label', n + ' of 3 stars');
    return wrap;
  }

  /* ------------------------------------------------------------ the map */
  async function open() {
    if (!on()) return;
    const body = $('hqbody');
    if (!body) return;
    state = readState();
    try {
      await load();
    } catch (e) {
      body.innerHTML = '';
      const card = el('div', 'kcard');
      card.appendChild(el('b', null, 'The adventure could not be read.'));
      card.appendChild(faLine('سفر قهرمان خوانده نشد.'));
      card.appendChild(el('p', 'hqnote', failed || ''));
      body.appendChild(card);
      return;
    }
    view = 'map';
    openRank = currentRank();
    home();
    sync();
  }

  function nextObjective() {
    const m = nextMission();
    if (!m) return ['Every mission is finished. Replay one for more stars.', 'همهٔ مأموریت‌ها تمام شده‌اند. برای ستارهٔ بیشتر یکی را دوباره بازی کن.'];
    const before = rankMissions(m.rank);
    const at = before.findIndex((x) => x.id === m.id);
    if (at > 0) {
      const need = before[at - 1];
      return ['Finish “' + need.title_en + '” to open “' + m.title_en + '”.',
              'برای باز شدن «' + m.title_fa + '» نخست «' + need.title_fa + '» را تمام کن.'];
    }
    return ['Your next mission: “' + m.title_en + '”.', 'مأموریت بعدی: «' + m.title_fa + '».'];
  }

  /* ------------------------------------------------------- coins and looks
     Coins are not a currency with a balance that can drift: they are a
     readout of stars already earned, ten a star, plus twenty-five for each
     rank badge. A replay can improve a score but cannot farm coins, and the
     number survives a sync because it is derived, never stored. */
  const coins = () => totalStars() * 10 + badgesEarned().length * 25;
  function badgesEarned() {
    if (!game) return [];
    return game.badges.filter((b) => rankDone(b.rank));
  }

  const FURS = {
    orange: {body: '#f6a04d', shade: '#e2853a', light: '#ffe0b8'},
    snow: {body: '#e9eef2', shade: '#cfd8de', light: '#ffffff'},
    ash: {body: '#9aa6ae', shade: '#7f8b93', light: '#d8dee2'},
  };
  const LOOK_DEFAULT = {fur: 'orange', hat: false, scarf: false, glasses: false};

  function look() {
    const l = (state && state.look) || {};
    return {
      fur: FURS[l.fur] ? l.fur : LOOK_DEFAULT.fur,
      hat: !!l.hat, scarf: !!l.scarf, glasses: !!l.glasses,
    };
  }
  function saveLook(patch) {
    state.look = Object.assign(look(), patch);
    writeState();
  }
  /* What the child has actually earned. The hat comes with the first badge,
     the scarf with the second, the glasses with the fourth - so a look is a
     record of progress, not a shop. */
  function wardrobe() {
    const n = badgesEarned().length;
    return {hat: n >= 1, scarf: n >= 2, glasses: n >= 4, badges: n};
  }

  /* ------------------------------------------------------------- sounds
     Four notes and a fanfare, made with WebAudio: no files, nothing to
     download, and it works in the APK. A child can turn it off, and the
     choice is remembered. */
  const Snd = (() => {
    let ctx = null;
    const on = () => !state || state.sound !== false;
    function ac() {
      if (!ctx) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        try { ctx = new C(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* fine */ } }
      return ctx;
    }
    function tone(freq, at, dur, type, gain) {
      const a = ac();
      if (!a) return;
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      const t0 = a.currentTime + at;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(gain == null ? 0.08 : gain, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    }
    function play(kind) {
      if (!on()) return;
      if (kind === 'tap') tone(520, 0, 0.08, 'triangle', 0.05);
      else if (kind === 'coin') { tone(1180, 0, 0.09, 'square', 0.04); tone(1560, 0.07, 0.12, 'square', 0.035); }
      else if (kind === 'right') [660, 880, 1170].forEach((f, i) => tone(f, i * 0.09, 0.18, 'triangle', 0.07));
      else if (kind === 'wrong') { tone(240, 0, 0.14, 'sine', 0.06); tone(190, 0.13, 0.2, 'sine', 0.05); }
      else if (kind === 'unlock') [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.11, 0.24, 'triangle', 0.06));
      else if (kind === 'fanfare') [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.3, 'triangle', 0.06));
    }
    return {play};
  })();

  /* --------------------------------------------------------------- the fox
     The map token is the same master character every other Kids surface
     draws - KAnim.markup() is the only fox geometry in the project - painted
     in the fur the child has earned and wearing what they have earned. It is
     not a second drawing, so the token cannot drift away from the mascot.
     Animation still lives in CSS classes on the wrapper (.walk, .run, .jump,
     .cheer, .sad), so a state change is one class name. */
  function foxSVG(scale) {
    const l = look();
    const f = FURS[l.fur];
    const hat = l.hat ? '<g class="fox-hat"><path d="M44 22 h32 l-3 -9 q-13 -7 -26 0 Z" fill="#e0533f"/><path d="M42 22 h36 v4 h-36 Z" fill="#b83f2f"/><circle cx="60" cy="11" r="3.2" fill="#ffe9a3"/></g>' : '';
    const scarf = l.scarf ? '<g class="fox-scarf"><path d="M38 60 q22 9 44 0 l2 7 q-24 9 -48 0 Z" fill="#3f8f86"/><path d="M78 65 l8 14 l-7 2 l-6 -12 Z" fill="#33756e"/></g>' : '';
    const glasses = l.glasses ? '<g class="fox-glasses" fill="none" stroke="#2b3a40" stroke-width="2"><circle cx="47" cy="38.5" r="7.6"/><circle cx="73" cy="38.5" r="7.6"/><path d="M54.6 38.5 h10.8"/></g>' : '';
    const inner = KAnim.markup().split('>').slice(1).join('>').replace('</svg>', '');
    const painted = inner.replace('<g class="fox-head">', scarf + '<g class="fox-head">');
    return '<svg class="kchar" viewBox="0 0 120 112" width="' + (scale || 100) +
      '" aria-hidden="true" data-mood="idle">' +
      '<g style="--k-fox:' + f.body + ';--k-fox-2:' + f.light + ';--k-fox-cheek:#ff9f92">' +
      painted + hat + glasses + '</g></svg>';
  }

  /* ------------------------------------------------------------ the island
     Six places on one island, in the order the ranks are. The coordinates
     are in the SVG's own 1000x620 space, and the pins are positioned as
     percentages of the same box, so the path and the pins cannot drift. */
  const NODES = [
    {x: 168, y: 470}, {x: 318, y: 404}, {x: 462, y: 494},
    {x: 604, y: 356}, {x: 748, y: 444}, {x: 832, y: 290},
  ];

  function mapSVG() {
    let path = '';
    NODES.forEach((n, i) => {
      if (!i) { path += 'M' + n.x + ' ' + n.y; return; }
      const p = NODES[i - 1];
      const cx = (p.x + n.x) / 2;
      const cy = Math.min(p.y, n.y) - 26;
      path += ' Q' + cx + ' ' + cy + ' ' + n.x + ' ' + n.y;
    });
    const marks = [
      /* village */ '<g><rect x="128" y="440" width="34" height="26" rx="3" fill="#f5d9a9"/><path d="M122 442 L145 424 L168 442 Z" fill="#d9705a"/><rect x="140" y="452" width="10" height="14" fill="#8a5a3b"/><rect x="166" y="446" width="22" height="20" rx="2" fill="#f6e2bf"/><path d="M162 446 L177 433 L192 446 Z" fill="#c5654f"/></g>',
      /* forest */ '<g><path d="M300 470 q-16 -10 -30 -2 q2 -16 16 -18 q-8 -12 6 -18 q14 -6 18 8 q12 -2 12 10 q10 4 2 14 Z" fill="#4fa36b"/><rect x="300" y="440" width="6" height="22" fill="#7a5334"/><path d="M352 452 q-12 -8 -24 -2 q0 -14 12 -16 q-6 -10 6 -14 q12 -4 14 8 q10 2 8 12 q6 4 0 10 Z" fill="#5cb87a"/><rect x="350" y="436" width="5" height="20" fill="#7a5334"/></g>',
      /* valley bridge */ '<g><path d="M424 500 q40 -26 80 0" stroke="#c99a52" stroke-width="9" fill="none"/><path d="M424 500 q40 -26 80 0" stroke="#e7bd77" stroke-width="4" fill="none"/><rect x="420" y="496" width="8" height="16" fill="#8a5a3b"/><rect x="500" y="496" width="8" height="16" fill="#8a5a3b"/><path d="M430 486 q30 -20 60 0" stroke="#8a5a3b" stroke-width="2" fill="none"/></g>',
      /* castle */ '<g><rect x="566" y="300" width="24" height="52" fill="#e8e2d4"/><rect x="614" y="290" width="24" height="62" fill="#e8e2d4"/><path d="M562 300 h32 l-4 -12 h-24 Z" fill="#c96a52"/><path d="M610 288 h32 l-4 -12 h-24 Z" fill="#c96a52"/><rect x="590" y="324" width="24" height="28" fill="#d7cfbe"/><path d="M596 352 v-14 a6 6 0 0 1 12 0 v14 Z" fill="#7a5334"/><rect x="566" y="330" width="6" height="10" fill="#5b7a8c"/><rect x="632" y="318" width="6" height="10" fill="#5b7a8c"/></g>',
      /* kingdom library */ '<g><rect x="712" y="404" width="52" height="38" rx="3" fill="#f0e3c4"/><path d="M706 406 L738 382 L770 406 Z" fill="#6f9fb5"/><rect x="724" y="418" width="12" height="24" fill="#8a5a3b"/><rect x="742" y="418" width="12" height="24" fill="#8a5a3b"/><rect x="728" y="410" width="20" height="6" fill="#d8c9a5"/></g>',
      /* island */ '<g><path d="M824 268 q18 -44 50 -30 q20 6 22 30 q2 18 -22 20 q-30 4 -50 -20 Z" fill="#7fae6a"/><path d="M846 238 q10 10 6 28" stroke="#a86a4f" stroke-width="6" fill="none"/><path d="M858 232 q14 12 10 34" stroke="#8a5a3b" stroke-width="4" fill="none"/><circle cx="880" cy="252" r="3" fill="#e0533f"/><circle cx="890" cy="246" r="3" fill="#e0533f"/></g>',
    ];
    return '<svg viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid slice" role="img" aria-label="The island: six places along one path">' +
      '<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fd8e8"/><stop offset="1" stop-color="#39a8c6"/></linearGradient>' +
      '<linearGradient id="grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8e08e"/><stop offset="1" stop-color="#77c46a"/></linearGradient></defs>' +
      '<rect width="1000" height="620" fill="url(#sea)"/>' +
      /* waves */ '<g fill="#bfeef7" opacity=".55"><path d="M0 560 q40 -10 80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 v60 H0 Z"/></g>' +
      '<g fill="#fff" opacity=".5"><path d="M0 596 q50 -12 100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 v24 H0 Z"/></g>' +
      /* the island */ '<path d="M96 470 q-24 -70 34 -104 q54 -32 104 -8 q44 -46 110 -30 q54 12 76 52 q60 -16 104 22 q40 34 26 86 q64 -6 118 26 q46 28 34 74 q-12 44 -84 40 q-96 -6 -186 -22 q-96 -18 -196 -18 q-88 0 -152 -30 q-42 -20 -26 -60 Z" fill="#ffe9b8"/>' +
      '<path d="M120 462 q-18 -58 34 -86 q50 -26 96 -4 q42 -40 104 -26 q50 12 70 46 q56 -14 96 20 q36 30 24 76 q58 -4 106 22 q40 24 30 62 q-10 36 -74 32 q-90 -6 -176 -20 q-90 -16 -184 -16 q-82 0 -142 -26 q-38 -18 -24 -52 Z" fill="url(#grass)"/>' +
      /* beach edge */ '<path d="M132 520 q120 24 260 30 q170 8 300 -18" stroke="#ffe9b8" stroke-width="10" fill="none" opacity=".8"/>' +
      /* the path */ '<path d="' + path + '" stroke="#fff8e6" stroke-width="9" stroke-dasharray="2 16" stroke-linecap="round" fill="none"/>' +
      marks.join('') +
      /* drifting clouds */ '<g class="cl cl1" opacity=".95"><ellipse cx="150" cy="86" rx="46" ry="22" fill="#fff"/><ellipse cx="190" cy="78" rx="34" ry="26" fill="#fff"/><ellipse cx="216" cy="90" rx="26" ry="18" fill="#fff"/></g>' +
      '<g class="cl cl2" opacity=".9"><ellipse cx="720" cy="70" rx="40" ry="20" fill="#fff"/><ellipse cx="758" cy="62" rx="30" ry="24" fill="#fff"/></g>' +
      '<g class="cl cl3" opacity=".8"><ellipse cx="880" cy="128" rx="30" ry="15" fill="#fff"/><ellipse cx="906" cy="122" rx="22" ry="18" fill="#fff"/></g>' +
      /* a couple of palms, leaning in the wind */
      '<g transform="translate(76 452)"><g class="hq-sway">' +
        '<rect x="0" y="0" width="6" height="30" fill="#9a6a44"/>' +
        '<path d="M3 0 q-26 -14 -34 4 q22 -6 34 4 q10 -14 30 -8 q-14 10 -30 8 Z" fill="#4fa36b"/>' +
      '</g></g>' +
      '<g transform="translate(706 502)"><g class="hq-sway" style="animation-delay:.7s">' +
        '<rect x="0" y="0" width="5" height="26" fill="#9a6a44"/>' +
        '<path d="M2 0 q-22 -12 -29 3 q19 -5 29 3 q9 -12 26 -7 q-12 9 -26 7 Z" fill="#4fa36b"/>' +
      '</g></g>' +
      /* life on the water: a boat under sail, two gulls, and flowers that
         twinkle. Wrapped so the animation moves the art and not its place. */
      '<g transform="translate(232 300)"><g class="hq-sail">' +
        '<path d="M-26 0 h52 l-10 13 h-32 Z" fill="#f6e2bf" stroke="#b98a45" stroke-width="2"/>' +
        '<path d="M0 -2 v-34" stroke="#8a5a3b" stroke-width="3"/>' +
        '<path d="M2 -34 l22 22 h-22 Z" fill="#fff6e2" stroke="#b98a45" stroke-width="2"/>' +
        '<path d="M-2 -30 l-16 18 h16 Z" fill="#ffe1a8" stroke="#b98a45" stroke-width="2"/>' +
      '</g></g>' +
      '<g transform="translate(300 176)"><g class="hq-flutter" style="animation-duration:7s">' +
        '<path d="M0 0 q10 -10 20 0 M20 0 q10 -10 20 0" stroke="#5b7a8c" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '</g></g>' +
      '<g transform="translate(690 150)"><g class="hq-flutter" style="animation-duration:8.5s">' +
        '<path d="M0 0 q8 -8 16 0 M16 0 q8 -8 16 0" stroke="#5b7a8c" stroke-width="2" fill="none" stroke-linecap="round"/>' +
      '</g></g>' +
      '<g fill="#fff3c4"><circle class="hq-tw" cx="250" cy="512" r="4" style="animation-delay:.2s"/>' +
        '<circle class="hq-tw" cx="600" cy="418" r="4" style="animation-delay:.9s"/>' +
        '<circle class="hq-tw" cx="700" cy="500" r="4" style="animation-delay:1.4s"/>' +
        '<circle class="hq-tw" cx="470" cy="540" r="4" style="animation-delay:.5s"/></g>' +
      /* the places and the hero are drawn in this same space, so they scale
         and crop with the art instead of floating over it */
      '<g id="hqpins"></g><g id="hqfox"></g>' +
      '</svg>';
  }

  function world() {
    const body = $('hqbody');
    if (!body || !game) return;
    view = 'map';
    body.innerHTML = '';
    const wrap = el('div', 'hqw');

    /* the strip at the top: way home, what you have, and the sound switch */
    const hud = el('div', 'hqw-hud');
    const back = el('button', 'hqw-btn', '← خانه');
    back.type = 'button';
    back.onclick = () => gotoDashboard();
    hud.appendChild(back);
    hud.appendChild(el('span', 'kspace'));
    const coinChip = el('span', 'hqw-chip coin', '🪙 ' + coins());
    coinChip.title = 'Coins — سکه‌ها';
    hud.appendChild(coinChip);
    hud.appendChild(el('span', 'hqw-chip', '⭐ ' + totalStars() + '/' + maxStars()));
    const snd = el('button', 'hqw-btn', state.sound === false ? '🔇' : '🔊');
    snd.type = 'button';
    snd.title = 'Sound on or off — صدا';
    snd.setAttribute('aria-label', state.sound === false ? 'Turn sound on' : 'Turn sound off');
    snd.onclick = () => {
      state.sound = state.sound === false;
      writeState();
      snd.textContent = state.sound === false ? '🔇' : '🔊';
      if (state.sound !== false) Snd.play('tap');
    };
    hud.appendChild(snd);
    const dress = el('button', 'hqw-btn', '🎩');
    dress.type = 'button';
    dress.title = 'Your look — ظاهر قهرمان';
    dress.setAttribute('aria-label', 'Change how the hero looks');
    hud.appendChild(dress);
    const help = el('button', 'hqw-btn', '❓');
    help.type = 'button';
    help.title = 'How to play — چطور بازی کنیم';
    help.setAttribute('aria-label', 'How to play — چطور بازی کنیم');
    hud.appendChild(help);
    wrap.appendChild(hud);

    const helpHost = el('div');
    wrap.appendChild(helpHost);
    help.onclick = () => {
      if (helpHost.firstChild) { helpHost.innerHTML = ''; help.setAttribute('aria-expanded', 'false'); return; }
      help.setAttribute('aria-expanded', 'true');
      helpHost.appendChild(helpCard(() => {
        helpHost.innerHTML = '';
        help.setAttribute('aria-expanded', 'false');
        help.focus();
      }));
      Snd.play('tap');
    };
    help.setAttribute('aria-expanded', 'false');

    /* the next mission in one card, above the island: the first thing on the
       page is the thing to do, and the map is what the child explores after
       that. A disabled card still says where it is, because "finish X to open
       Y" is a rule a six-year-old can act on and a padlock is not. */
    const upNext = nextMission();
    if (upNext) {
      const open = missionOpen(upNext);
      const card = el('div', 'hqw-next' + (open ? '' : ' locked'));
      const who = el('div', 'hqw-next-fox');
      who.innerHTML = foxSVG(56);
      card.appendChild(who);
      const txt = el('div', 'hqw-next-txt');
      txt.appendChild(el('small', null, open ? 'Next quest · مأموریت بعدی' : 'Almost there · کمی دیگر'));
      /* `why` is read in the locked branch, so it is worked out before the
         title that uses it: a locked card must say how to open it, not throw */
      const why = nextObjective();
      const nextName = el('b', null, open ? (upNext.title_fa || upNext.title_en) : why[1]);
      nextName.dir = 'rtl';
      nextName.lang = 'fa';
      txt.appendChild(nextName);
      if (open && upNext.title_en && upNext.title_fa) {
        txt.appendChild(el('small', 'hqw-en', upNext.title_en));
      }
      card.appendChild(txt);
      const jump = el('button', 'hqw-next-go');
      jump.type = 'button';
      jump.appendChild(el('span', 'a', open ? '▶' : '🔒'));
      jump.appendChild(el('span', null, open ? 'بازی' : 'بسته'));
      jump.setAttribute('aria-label', open ? 'Play ' + upNext.title_en : 'Locked: ' + why[0]);
      jump.onclick = () => { if (open) startMission(upNext); };
      card.appendChild(jump);
      wrap.appendChild(card);
    }

    /* the island itself: the art, the places and the hero all live in the
       SVG's 1000x620 space, so a narrow phone crops the same moment of the
       world instead of sliding flat pins over a cropped picture */
    const map = el('div', 'hqw-map');
    map.innerHTML = mapSVG();
    const NS = 'http://www.w3.org/2000/svg';
    const pinsLayer = map.querySelector('#hqpins');
    const foxLayer = map.querySelector('#hqfox');

    const selected = {i: openRank};
    const place = (i) => NODES[i];

    const token = document.createElementNS(NS, 'g');
    token.setAttribute('class', 'hqw-fox');
    token.id = 'hqmapfox';
    token.innerHTML = '<g transform="translate(-26,-58) scale(.52)">' +
      foxSVG(100).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '') + '</g>';
    foxLayer.appendChild(token);

    const moveToken = (walk) => {
      const n = place(selected.i);
      token.classList.remove('walk');
      token.style.transform = 'translate(' + n.x + 'px,' + (n.y - 30) + 'px)';
      if (walk) { void token.getBoundingClientRect(); token.classList.add('walk'); }
    };

    /* one banner, on the place the child is looking at: every pin carries a
       name only here, so no six labels can pile up on a small map */
    const flag = document.createElementNS(NS, 'g');
    flag.setAttribute('class', 'hqw-flag');
    flag.style.pointerEvents = 'none';
    pinsLayer.appendChild(flag);
    const paintFlag = (i) => {
      const r = game.ranks[i];
      /* the plate names the place the child is at, in her own language; the
         English name is on the rank bar under it */
      const source = r.place_fa || r.place_en;
      const name = source.length > 20 ? source.slice(0, 19) + '…' : source;
      const w = Math.max(104, name.length * 10 + 34);
      const n = NODES[i];
      flag.setAttribute('transform', 'translate(' + n.x + ' ' + (n.y - 112) + ')');
      flag.innerHTML = '<rect class="flag-bg" x="' + (-w / 2) + '" y="-24" width="' + w +
        '" height="34" rx="17"/>' +
        '<text class="flag-tx" y="-7" direction="rtl" dominant-baseline="middle">' +
        esc(name) + '</text>';
    };

    const pinEls = [];
    game.ranks.forEach((r, i) => {
      const unlocked = rankUnlocked(i);
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'hqw-pin' + (rankDone(r.id) ? ' done' : '') +
        (unlocked ? '' : ' locked') + (i === currentRank() ? ' on' : ''));
      g.setAttribute('transform', 'translate(' + NODES[i].x + ' ' + NODES[i].y + ')');
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', r.name_en + ' — ' + (unlocked ? 'open' : 'locked'));
      g.innerHTML = '<circle class="ring" r="34"/><circle class="halo" r="44"/>' +
        '<circle class="disc" r="34"/>' +
        '<text class="ico" y="3">' + (unlocked ? r.emoji : '🔒') + '</text>' +
        (rankDone(r.id) ? '<circle class="tick" cx="24" cy="-24" r="11"/>' +
          '<path class="tick-mark" d="M19 -24 l4 4 l7 -8"/>' : '');
      g.onclick = () => select(i);
      g.onkeydown = (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(i); }
      };
      pinsLayer.appendChild(g);
      pinEls.push(g);
    });

    function select(i) {
      selected.i = i;
      pinEls.forEach((g, k) => g.classList.toggle('on', k === i));
      moveToken(true);
      paintFlag(i);
      Snd.play('tap');
      bar(i);
    }

    moveToken(false);
    paintFlag(selected.i);
    wrap.appendChild(map);

    const barHost = el('div');
    wrap.appendChild(barHost);

    function bar(i) {
      const rank = game.ranks[i];
      const unlocked = rankUnlocked(i);
      barHost.innerHTML = '';
      const box = el('div', 'hqw-bar');

      const top = el('div', 'hqw-bartop');
      const place = el('b', null, (rank.place_fa || rank.place_en) + ' ' + rank.emoji);
      place.dir = 'rtl';
      place.lang = 'fa';
      top.appendChild(place);
      top.appendChild(el('span', 'hqw-en', rank.place_en));
      box.appendChild(top);
      /* the story in the language the child reads, then the English line: the
         rank's CEFR code used to sit in this row, and "Pre-A1" tells a
         seven-year-old nothing at all. */
      const story = el('p', 'hqnote', unlocked
        ? (rank.story_fa || rank.story_en)
        : 'راه بسته است؛ نخست «' + game.ranks[i - 1].name_fa + '» را تمام کن.');
      story.dir = 'rtl';
      story.lang = 'fa';
      box.appendChild(story);
      if (unlocked && rank.story_en && rank.story_fa) {
        box.appendChild(el('p', 'hqw-en', rank.story_en));
      }

      const stones = el('div', 'hqw-stones');
      const list = rankMissions(rank.id);
      list.forEach((m, k) => {
        const stars = starsOf(m.id);
        const ready = unlocked && (k === 0 || played(list[k - 1].id));
        const stone = el('button', 'hqw-stone' +
          (stars ? ' done' : (ready ? ' next' : ' locked')));
        stone.type = 'button';
        stone.appendChild(el('span', 'n', String(k + 1)));
        const stoneName = el('span', 't', m.title_fa || m.title_en);
        stoneName.dir = 'rtl';
        stoneName.lang = 'fa';
        stone.appendChild(stoneName);
        const sub = el('span', 'f');
        if (m.title_fa && m.title_en) sub.appendChild(el('span', 'hqw-en', m.title_en));
        stone.appendChild(sub);
        stone.appendChild(el('span', 's', stars ? '★'.repeat(stars) : (ready ? '▶' : '🔒')));
        stone.disabled = !ready;
        stone.setAttribute('aria-label', m.title_en +
          (stars ? ', ' + stars + ' of 3 stars, play again' : (ready ? ', play' : ', locked')));
        stone.onclick = () => { if (ready) startMission(m); };
        stones.appendChild(stone);
      });
      box.appendChild(stones);

      const next = list.find((m) => !played(m.id) && (list.indexOf(m) === 0 || played(list[list.indexOf(m) - 1].id)));
      const go = el('button', 'hqw-go');
      go.type = 'button';
      go.disabled = !unlocked || (!next && !list.length);
      go.appendChild(el('span', null, unlocked ? (next ? '▶' : '↺') : '🔒'));
      const gt = el('span');
      /* the button names the mission in Persian and repeats the word that
         starts it: an arrow with an English title beside it was a button a
         child had to guess at */
      gt.appendChild(el('b', null, unlocked
        ? (next ? 'ادامه' : 'یکی را دوباره بازی کن')
        : 'بسته'));
      if (unlocked && next) gt.appendChild(el('i', null, next.title_fa || next.title_en));
      go.appendChild(gt);
      go.appendChild(el('span', 'arrow', '→'));
      go.onclick = () => {
        if (next) startMission(next);
        else if (list.length) startMission(list[0]);
      };
      box.appendChild(go);

      barHost.appendChild(box);
    }

    /* the wardrobe opens under the map, not in a dialog: one tap, choose,
       done, back to the world */
    const lookHost = el('div');
    wrap.appendChild(lookHost);
    const paintLook = () => {
      lookHost.innerHTML = '';
      const card = el('div', 'hqw-look');
      card.appendChild(el('h4', null, 'Your hero · قهرمان تو'));
      const furRow = el('div', 'hqw-row');
      Object.keys(FURS).forEach((name) => {
        const sw = el('button', 'hqw-swatch');
        sw.type = 'button';
        sw.style.background = 'linear-gradient(160deg, ' + FURS[name].light + ', ' + FURS[name].body + ')';
        sw.setAttribute('aria-label', 'Fur: ' + name);
        if (look().fur === name) sw.classList.add('on');
        sw.onclick = () => { saveLook({fur: name}); paintLook(); refreshFoxes(); Snd.play('tap'); };
        furRow.appendChild(sw);
      });
      card.appendChild(furRow);
      const gear = el('div', 'hqw-row');
      const w = wardrobe();
      [['hat', '🎩 Hat'], ['scarf', '🧣 Scarf'], ['glasses', '👓 Glasses']].forEach(([key, label]) => {
        const b = el('button', 'hqw-btn', (look()[key] ? '✓ ' : '') + label);
        b.type = 'button';
        b.disabled = !w[key];
        b.title = w[key] ? '' : 'Earn more rank badges to unlock this';
        b.onclick = () => { saveLook({[key]: !look()[key]}); paintLook(); refreshFoxes(); Snd.play('tap'); };
        gear.appendChild(b);
      });
      card.appendChild(gear);
      card.appendChild(el('p', 'hqnote', w.badges
        ? w.badges + ' badge' + (w.badges === 1 ? '' : 's') + ' earned. A hat comes with the first badge, the scarf with the second, glasses with the fourth.'
        : 'Finish all three missions of a place to earn its badge and unlock a hat.'));
      lookHost.appendChild(card);
    };
    let lookOpen = false;
    dress.onclick = () => {
      lookOpen = !lookOpen;
      if (lookOpen) paintLook(); else lookHost.innerHTML = '';
      Snd.play('tap');
    };

    function refreshFoxes() {
      token.innerHTML = '<g transform="translate(-26,-58) scale(.52)">' +
        foxSVG(100).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '') + '</g>';
    }

    body.appendChild(wrap);
    moveToken();
    bar(openRank);
  }

  const home = world;

  /* ------------------------------------------------------------- a scene
     Six places, six moods. The sky, the ground and the landmark change with
     the rank; the props of the challenge are laid on top, and the fox stands
     on the same ground line in all of them, so movement reads as movement. */
  function sceneSVG(i) {
    const skies = [
      ['#cdeeff', '#eaf9e2'], ['#cbe8d6', '#f2f8d8'], ['#d6ecff', '#fff0d2'],
      ['#d8d2f2', '#f6e7d2'], ['#ffe6c9', '#f6d9d9'], ['#c9ecf4', '#fdf3cf'],
    ];
    const sky = skies[i] || skies[0];
    const landmark = [
      /* village */ '<g><rect x="620" y="300" width="90" height="70" rx="6" fill="#f6e2bf"/><path d="M606 302 L665 256 L724 302 Z" fill="#d9705a"/><rect x="648" y="330" width="22" height="40" fill="#8a5a3b"/><rect x="684" y="322" width="16" height="16" fill="#8fc7e8"/><rect x="736" y="322" width="58" height="48" rx="4" fill="#f7e9cd"/><path d="M728 324 L765 292 L802 324 Z" fill="#c5654f"/><rect x="756" y="334" width="16" height="18" fill="#8fc7e8"/><rect x="560" y="352" width="26" height="18" fill="#b98a45"/><rect x="556" y="348" width="34" height="6" fill="#9a6a44"/></g>',
      /* forest */ '<g><g transform="translate(600 206)"><rect x="28" y="100" width="12" height="60" fill="#7a5334"/><path d="M34 0 L72 70 H-4 Z" fill="#3f8f5e"/><path d="M34 30 L80 108 H-12 Z" fill="#4fa36b"/></g><g transform="translate(690 246)"><rect x="20" y="82" width="10" height="50" fill="#7a5334"/><path d="M25 0 L58 60 H-8 Z" fill="#4fa36b"/><path d="M25 26 L64 88 H-14 Z" fill="#5cb87a"/></g><g transform="translate(780 262)"><rect x="16" y="66" width="8" height="42" fill="#7a5334"/><path d="M20 0 L48 50 H-8 Z" fill="#3f8f5e"/></g><circle cx="650" cy="330" r="4" fill="#ffe9a3"/><circle cx="716" cy="360" r="3" fill="#ffe9a3"/><circle cx="760" cy="318" r="3" fill="#ffe9a3"/></g>',
      /* valley */ '<g><path d="M520 368 q120 -22 300 0 l0 24 q-170 -20 -300 0 Z" fill="#6fc8e0"/><path d="M520 380 q120 -18 300 0" stroke="#a9e7f5" stroke-width="4" fill="none"/><path d="M600 360 q60 -34 120 0" stroke="#c99a52" stroke-width="10" fill="none"/><path d="M600 360 q60 -34 120 0" stroke="#e7bd77" stroke-width="4" fill="none"/><rect x="596" y="356" width="8" height="20" fill="#8a5a3b"/><rect x="716" y="356" width="8" height="20" fill="#8a5a3b"/></g>',
      /* castle */ '<g><rect x="640" y="250" width="120" height="124" fill="#e8e2d4"/><rect x="628" y="236" width="30" height="138" fill="#ded7c6"/><rect x="742" y="236" width="30" height="138" fill="#ded7c6"/><path d="M624 236 h38 l-5 -16 h-28 Z" fill="#c96a52"/><path d="M738 236 h38 l-5 -16 h-28 Z" fill="#c96a52"/><rect x="676" y="206" width="48" height="44" fill="#d7cfbe"/><path d="M672 206 h56 l-6 -16 h-44 Z" fill="#c96a52"/><path d="M686 374 v-52 a18 18 0 0 1 36 0 v52 Z" fill="#7a5334"/><circle cx="712" cy="340" r="4" fill="#f2bf3f"/><rect x="646" y="278" width="14" height="24" fill="#5b7a8c"/><rect x="770" y="266" width="14" height="24" fill="#5b7a8c"/><path d="M790 236 q16 20 0 40 q16 -6 16 -20 q0 -14 -16 -20 Z" fill="#c96a52"/></g>',
      /* kingdom */ '<g><rect x="600" y="286" width="80" height="90" rx="8" fill="#f0e3c4"/><path d="M590 288 L640 240 L690 288 Z" fill="#6f9fb5"/><rect x="700" y="300" width="66" height="76" rx="6" fill="#f7e9cd"/><path d="M692 302 L733 264 L774 302 Z" fill="#8a7fc4"/><rect x="620" y="308" width="16" height="26" fill="#8a5a3b"/><rect x="646" y="308" width="16" height="26" fill="#8a5a3b"/><rect x="716" y="320" width="14" height="22" fill="#8fc7e8"/><rect x="742" y="320" width="14" height="22" fill="#8fc7e8"/><path d="M784 322 q14 18 0 36" stroke="#efdca4" stroke-width="6" fill="none"/></g>',
      /* island */ '<g><path d="M640 384 q30 -120 90 -120 q64 0 92 120 Z" fill="#8c7a6b"/><path d="M690 330 q22 -40 46 -34 q22 6 26 40 q-38 14 -72 -6 Z" fill="#7fb37a"/><path d="M726 250 q10 -18 20 0 q-10 10 -20 0 Z" fill="#e0533f" opacity=".85"/><path d="M560 372 q120 -12 380 0 l0 26 q-260 -14 -380 0 Z" fill="#57bcd6"/><path d="M560 386 q120 -10 380 0" stroke="#a9e7f5" stroke-width="4" fill="none"/><g transform="translate(596 300)"><rect x="6" y="40" width="8" height="40" fill="#9a6a44"/><path d="M10 40 q-26 -12 -34 6 q22 -6 34 4 q10 -14 30 -8 q-14 10 -30 8 Z" fill="#4fa36b"/></g></g>',
    ];
    const hills = [
      '<path d="M0 352 q140 -70 280 0 q120 -54 240 12 q120 -60 260 4 q110 -40 220 6 v66 H0 Z" fill="#bfe3a8" opacity=".95"/>',
      '<path d="M0 360 q150 -82 300 -4 q130 -62 250 8 q120 -50 240 2 q110 -34 210 4 v70 H0 Z" fill="#a8d79a" opacity=".95"/>',
      '<path d="M0 340 q160 -64 300 6 q140 -46 260 10 q110 -46 230 0 q100 -28 210 6 v78 H0 Z" fill="#c7e4ae" opacity=".95"/>',
      '<path d="M0 346 q130 -56 260 4 q140 -48 270 8 q110 -42 230 2 q110 -30 240 6 v74 H0 Z" fill="#c3cbb0" opacity=".95"/>',
      '<path d="M0 350 q150 -70 290 0 q130 -50 250 10 q120 -44 240 2 q110 -26 220 4 v74 H0 Z" fill="#e6d3b4" opacity=".95"/>',
      '<path d="M0 348 q150 -58 290 6 q130 -44 250 12 q120 -40 240 0 q110 -30 220 6 v68 H0 Z" fill="#bfe0c4" opacity=".95"/>',
    ];
    const tuft = '<g class="sw" fill="#5fae66"><path d="M0 0 q6 -14 10 0 q4 -12 8 0 Z"/></g>';
    let grass = '';
    for (let k = 0; k < 12; k += 1) {
      grass += '<g transform="translate(' + (40 + k * 82) + ' ' + (392 + (k % 3) * 10) + ')">' + tuft + '</g>';
    }
    let flowers = '';
    for (let k = 0; k < 9; k += 1) {
      const x = 70 + k * 108;
      const y = 430 + (k % 4) * 12;
      const c = ['#fff3c4', '#f7b7c8', '#cfe6ff'][k % 3];
      flowers += '<g transform="translate(' + x + ' ' + y + ')"><rect x="-1" y="-14" width="2" height="14" fill="#5fae66"/><circle cx="0" cy="-18" r="4.5" fill="' + c + '"/><circle cx="0" cy="-18" r="2" fill="#f2bf3f"/></g>';
    }
    const birds = '<g class="cl cl2" fill="none" stroke="#5b7a8c" stroke-width="2" stroke-linecap="round"><path d="M180 120 q8 -8 16 0 M200 128 q8 -8 16 0"/></g>';
    /* The foreground: things that live at the edge of the scene and move on
       their own, so every page breathes even when the child is still. Each
       one is wrapped so the animation turns the art, not its position. */
    let bushes = '';
    for (let k = 0; k < 4; k += 1) {
      const bx = 60 + k * 250;
      const by = 428 + (k % 2) * 10;
      bushes += '<g transform="translate(' + bx + ' ' + by + ') scale(1.25)">' +
        '<g class="hq-sway" style="animation-delay:' + (k * 0.45) + 's">' +
        '<path d="M-24 0 q0 -20 20 -20 q9 -11 22 -2 q15 -2 17 13 q8 5 0 9 Z" fill="#4f9d5e"/>' +
        '<circle cx="-7" cy="-13" r="3" fill="#f7b7c8"/>' +
        '<circle cx="11" cy="-17" r="3" fill="#ffe9a3"/></g></g>';
    }
    const fence = '<g stroke="#b98a45" stroke-width="3" fill="none" opacity=".85">' +
      '<path d="M330 452 v-22 M362 452 v-22 M394 452 v-22 M330 440 h64"/></g>';
    const rocks = '<g><ellipse cx="880" cy="446" rx="17" ry="10" fill="#c9bfae"/>' +
      '<ellipse cx="900" cy="450" rx="11" ry="7" fill="#b7ab98"/></g>';
    const butterflies = '<g transform="translate(250 330)"><g class="hq-flutter" style="animation-duration:6.4s">' +
      '<g transform="scale(1.9)"><path d="M0 0 q-10 -10 -2 -16 q6 -4 8 4 q2 -8 8 -4 q8 6 -2 16 Z" fill="#f7b7c8" stroke="#d78ba3" stroke-width="1.2"/>' +
      '<path d="M7 -8 v10" stroke="#b06a83" stroke-width="1.2"/></g>' +
      '</g></g>' +
      '<g transform="translate(770 360)"><g class="hq-flutter" style="animation-duration:8s; animation-delay:.6s">' +
      '<g transform="scale(1.7)"><path d="M0 0 q-9 -9 -2 -14 q5 -4 7 3 q2 -7 7 -3 q7 5 -2 14 Z" fill="#ffe08a" stroke="#d9b249" stroke-width="1.2"/>' +
      '<path d="M6 -7 v9" stroke="#c39a2d" stroke-width="1.2"/></g>' +
      '</g></g>';
    const kite = '<g transform="translate(865 150)"><g class="hq-flutter" style="animation-duration:7.5s">' +
      '<path d="M0 0 l16 -10 l16 10 l-16 22 Z" fill="#8a7fc4" stroke="#6a5fa8" stroke-width="2"/>' +
      '<path d="M16 -10 v32 M0 0 h32" stroke="#6a5fa8" stroke-width="1.5"/>' +
      '<path d="M16 22 q6 12 -2 20" stroke="#6a5fa8" stroke-width="1.5" fill="none"/></g></g>';
    const life = bushes + fence + rocks + butterflies + kite;
    return '<svg class="bg" viewBox="0 0 1000 470" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<defs><linearGradient id="sk' + i + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + sky[0] + '"/><stop offset="1" stop-color="' + sky[1] + '"/></linearGradient></defs>' +
      '<rect width="1000" height="470" fill="url(#sk' + i + ')"/>' +
      '<circle cx="840" cy="96" r="38" fill="#fff3b0" opacity=".9"/><circle cx="840" cy="96" r="26" fill="#ffe36b"/>' +
      '<g class="cl cl1" fill="#fff" opacity=".92"><ellipse cx="150" cy="86" rx="42" ry="19"/><ellipse cx="186" cy="78" rx="30" ry="23"/><ellipse cx="210" cy="90" rx="22" ry="15"/></g>' +
      '<g class="cl cl2" fill="#fff" opacity=".8"><ellipse cx="430" cy="66" rx="34" ry="15"/><ellipse cx="458" cy="60" rx="24" ry="19"/></g>' +
      '<g class="cl cl3" fill="#fff" opacity=".75"><ellipse cx="620" cy="110" rx="28" ry="13"/><ellipse cx="644" cy="104" rx="20" ry="16"/></g>' +
      birds +
      hills[i] +
      '<path d="M0 424 q250 -26 500 0 q250 24 500 -4 v50 H0 Z" fill="#8fd18a"/>' +
      '<path d="M0 448 q260 -18 520 2 q240 20 480 -6 v26 H0 Z" fill="#79bf74"/>' +
      landmark[i] +
      grass + flowers + life +
      '</svg>';
  }

  const EMOJI = {
    vocab: ['🍎', '🎒', '⭐', '🔮', '🧩', '📘'],
    choice: ['🔮', '🪄', '💎'],
    error: ['🪨', '🗿', '🧱'],
    phrase: ['💬', '🗣️', '📣'],
    listen: ['🔊', '🎵', '🎧'],
    read: ['🪧', '📜', '🔖'],
  };

  function propPositions(count) {
    if (count <= 1) return [50];
    const left = 20, right = 82;
    return Array.from({length: count}, (_, i) => left + (right - left) * (i / (count - 1)));
  }

  /* One challenge run, in memory only: the questions are seeded from the
     mission id so a retry is the same paper, and `first` counts the answers
     that were right the first time, which is what the stars are made of. */
  function startMission(mission) {
    if (!game || !mission) return;
    const chs = challengesFor(mission);
    if (chs.length < 3) return;
    run = {mission: mission, chs: chs, i: 0, first: 0, answered: false,
           wrong: 0, hints: 0, finished: false, scene: null, fox: null, pal: null};
    view = 'play';
    paintRun();
    Snd.play('tap');
  }

  /* Comparing what a child typed or built with the answer: case, curly
     apostrophes, trailing punctuation and double spaces are not the lesson. */
  function normalize(text) {
    return String(text || '').toLowerCase()
      .replace(/[\u2019\u2018]/g, "'")
      .replace(/[.,!?;:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function paintRun() {
    const body = $('hqbody');
    if (!body || !run) return;
    body.innerHTML = '';
    const rankIdx = rankIndexAtLeast(run.mission.rank);
    const ch = run.chs[run.i];

    const wrap = el('div', 'hqw');
    const hud = el('div', 'hqw-hud');
    const back = el('button', 'hqw-btn', '← Island');
    back.type = 'button';
    back.onclick = () => { run = null; home(); };
    hud.appendChild(back);
    const hudName = el('b', null, run.mission.emoji + ' ' +
      (run.mission.title_fa || run.mission.title_en));
    hudName.dir = 'rtl';
    hudName.lang = 'fa';
    hud.appendChild(hudName);
    hud.appendChild(el('span', 'kspace'));
    const pebbles = el('span', 'hqd');
    run.chs.forEach((_, i) => pebbles.appendChild(el('i', i < run.i ? 'ok' : (i === run.i ? 'on' : ''))));
    hud.appendChild(pebbles);
    const prog = el('span', 'hqw-prog');
    prog.setAttribute('role', 'progressbar');
    prog.setAttribute('aria-valuemin', '1');
    prog.setAttribute('aria-valuemax', String(run.chs.length));
    prog.setAttribute('aria-valuenow', String(run.i + 1));
    prog.setAttribute('aria-label', 'Challenge ' + (run.i + 1) + ' of ' + run.chs.length);
    const fill = el('i');
    fill.style.width = Math.round((run.i / run.chs.length) * 100) + '%';
    prog.appendChild(fill);
    hud.appendChild(prog);
    hud.appendChild(el('span', 'hqw-count', (run.i + 1) + ' / ' + run.chs.length));
    hud.appendChild(el('span', 'hqw-chip coin', '🪙 ' + coins()));
    wrap.appendChild(hud);

    const scene = el('div', 'hqw-scene');
    scene.innerHTML = sceneSVG(rankIdx);
    const props = el('div', 'hqw-props');
    props.id = 'hqprops';
    scene.appendChild(props);

    const prompt = el('div', 'hqw-prompt');
    prompt.innerHTML = '<span class="hqw-num">' + (run.i + 1) + '</span>' +
      '<span>' + esc(ch.q) + (ch.q_fa ? '<span class="fa" dir="rtl" lang="fa"> — ' + esc(ch.q_fa) + '</span>' : '') + '</span>';
    scene.appendChild(prompt);

    const fox = el('div', 'hqw-fox');
    fox.id = 'hqfox';
    fox.innerHTML = foxSVG(92);
    scene.appendChild(fox);
    run.scene = scene;
    run.fox = fox;

    const hintBtn = el('button', 'hqw-hintbtn', '💡 Hint');
    hintBtn.type = 'button';
    hintBtn.setAttribute('aria-label', 'Hint — راهنمای روباه');
    hintBtn.setAttribute('aria-expanded', 'false');
    hintBtn.setAttribute('aria-controls', 'hqhint');
    hintBtn.onclick = () => showHint(ch);
    scene.appendChild(hintBtn);

    const pal = el('div', 'hqw-pal');
    pal.innerHTML = palSVG();
    pal.style.left = '58%';
    pal.style.top = '46%';
    scene.appendChild(pal);
    run.pal = pal;

    wrap.appendChild(scene);
    body.appendChild(wrap);

    if (ch.t === 'gap') mountGapWords(ch);
    else if (ch.t === 'match') mountGems(ch);
    else if (ch.t === 'order') mountBridge(ch);
    else if (ch.t === 'fill') mountGap(ch);
    else if (ch.t === 'listen') mountListen(ch);
    else if (ch.t === 'read') mountRead(ch);
    else mountProps(ch);
  }

  function foxGo(x, stateName) {
    if (!run || !run.fox) return;
    const at = Math.max(4, Math.min(84, x));
    run.fox.style.left = at + '%';
    if (run.pal) run.pal.style.left = Math.min(90, at + 9) + '%';
    run.fox.classList.remove('walk', 'run', 'jump', 'cheer', 'sad');
    void run.fox.offsetWidth;
    if (stateName) run.fox.classList.add(stateName);
  }
  function foxAct(name, ms) {
    if (!run || !run.fox) return;
    run.fox.classList.remove('walk', 'run', 'jump', 'cheer', 'sad');
    void run.fox.offsetWidth;
    run.fox.classList.add(name);
    if (ms) setTimeout(() => { if (run && run.fox) run.fox.classList.remove(name); }, ms);
  }

  function sparkle(x, y) {
    if (!run || !run.scene) return;
    const s = el('span', 'hqw-spark', '✨');
    s.style.left = x + '%';
    s.style.top = y + '%';
    run.scene.appendChild(s);
    setTimeout(() => s.remove(), 820);
  }
  function coinFly(x, y) {
    if (!run || !run.scene) return;
    const c = el('div', 'hqw-coin');
    c.style.left = 'calc(' + x + '% - 11px)';
    c.style.top = 'calc(' + y + '% - 11px)';
    c.style.setProperty('--dx', '34vw');
    c.style.setProperty('--dy', '-42vh');
    run.scene.appendChild(c);
    setTimeout(() => c.remove(), 950);
    Snd.play('coin');
  }

  function showScroll(ok, ch, extra) {
    if (!run || !run.scene) return;
    run.scene.querySelectorAll('.hqw-scroll').forEach((n) => n.remove());
    const box = el('div', 'hqw-scroll');
    const en = el('div', 'ken ' + (ok ? 'ok' : 'no'), (ok ? '✓ ' : '✗ ') + ch.why_en);
    box.appendChild(en);
    box.appendChild(faLine((ok ? '' : '✗ ') + ch.why_fa, 'hqfa'));
    if (extra) box.appendChild(el('div', 'hqnote', extra));
    const act = el('div', 'hqw-act');
    /* Every kind of challenge lets her try again: a wrong answer is a moment
       to learn from, not a verdict. The star rule still counts only the first
       attempt, so retrying is practice and never inflates the score. */
    if (!ok) {
      const retry = el('button', 'hqw-go2 ghost', 'Try again');
      retry.type = 'button';
      retry.onclick = () => {
        if (!run) return;
        run.answered = false;
        paintRun();
      };
      act.appendChild(retry);
    }
    const next = el('button', 'hqw-go2', run.i + 1 < run.chs.length ? 'Next →' : 'Open the chest 🎁');
    next.type = 'button';
    next.onclick = () => {
      if (!run) return;
      if (run.i + 1 < run.chs.length) { run.i += 1; run.answered = false; paintRun(); }
      else finishRun();
    };
    act.appendChild(next);
    box.appendChild(act);
    run.scene.appendChild(box);
    next.focus();
  }

  function resolve(ok, ch) {
    if (!run || run.answered) return;
    run.answered = true;
    if (ok) {
      run.first += 1;
      Snd.play('right');
      Cheer.from(run.scene);
      foxAct('cheer', 800);
      sparkle(50, 55);
      coinFly(50, 55);
    } else {
      Snd.play('wrong');
      foxAct('sad', 900);
    }
    if (ch.item && !ch.counted) { ch.counted = true; noteItem(ch.item, ok); }
    showScroll(ok, ch, ok ? null : 'The right answer is marked in green.');
    run.scene.querySelectorAll('.hqw-prop, .hqw-gem, .hqw-plank').forEach((n) => { n.dataset.done = '1'; });
  }

  /* ------------------------------------------------------------- hints
     A child who is stuck needs one sentence, not a second question. The hint
     is built from the challenge in hand - its first letter, how many letters
     it has, the first word of the sentence - so it is right for all six kinds
     and cannot drift away from the data. Hints are free and never cost a star:
     asking for help is how a child learns to keep going by themselves, and
     charging for it would teach the opposite. */
  function hintFor(ch) {
    const answer = String(ch.answer || '').trim();
    const words = answer.split(/\s+/).filter(Boolean);
    const lead = words[0] || answer;
    const first = answer.slice(0, 1).toUpperCase();
    const letters = answer.replace(/[^A-Za-z]/g, '').length;
    if (ch.t === 'order') {
      return {
        en: 'The sentence starts with “' + lead + '”. That is word 1 of ' + words.length + '.',
        fa: 'جمله با «' + lead + '» آغاز می‌شود؛ این واژهٔ ۱ از ' + words.length + ' واژه است.',
      };
    }
    if (ch.t === 'match') {
      const pairs = ch.pairs || [];
      const one = pairs[0] || ['', ''];
      return {
        en: 'There are ' + pairs.length + ' pairs. Tap an English word first, then the Persian word that means it. One pair is “' + one[0] + '”.',
        fa: pairs.length + ' جفت هست. نخست واژهٔ انگلیسی را بزن، سپس معنی فارسی‌اش را. یک جفت «' + one[0] + '» است.',
      };
    }
    if (ch.t === 'listen') {
      return {
        en: 'Press the horn and listen once more. The answer sounds like “' + answer + '”.',
        fa: 'شیپور را بزن و یک بار دیگر گوش کن. پاسخ شبیه «' + answer + '» است.',
      };
    }
    if (ch.t === 'read') {
      return {
        en: 'Read the paper again - the answer is written in it, word for word.',
        fa: 'کاغذ را دوباره بخوان؛ پاسخ واژه‌به‌واژه در آن نوشته شده است.',
      };
    }
    if (ch.t === 'gap' || ch.t === 'fill') {
      return {
        en: 'The missing word starts with “' + first + '” and has ' + letters + ' letters.',
        fa: 'واژهٔ گمشده با «' + first + '» آغاز می‌شود و ' + letters + ' حرف دارد.',
      };
    }
    return {
      en: 'The right answer starts with “' + first + '” and has ' + letters + ' letters. Say it out loud once before you tap.',
      fa: 'پاسخ درست با «' + first + '» آغاز می‌شود و ' + letters + ' حرف دارد. پیش از انتخاب، یک بار بلند بگو.',
    };
  }

  function showHint(ch) {
    if (!run || !run.scene || run.answered) return;
    const scene = run.scene;
    const btn = scene.querySelector('.hqw-hintbtn');
    const open = scene.querySelector('.hqw-hint');
    if (open) {
      open.remove();
      if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
      return;
    }
    const hint = hintFor(ch);
    run.hints += 1;
    const box = el('div', 'hqw-hint');
    box.id = 'hqhint';
    box.setAttribute('role', 'status');
    const head = el('div', 'hqw-hint-h');
    head.appendChild(el('span', null, '🦊 Fox hint · راهنمای روباه'));
    const x = el('button', 'hqw-hint-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close the hint — بستن راهنما');
    x.onclick = () => {
      box.remove();
      if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
    };
    head.appendChild(x);
    box.append(head, el('b', null, hint.en));
    box.appendChild(faLine(hint.fa, 'hqfa'));
    scene.appendChild(box);
    if (btn) btn.setAttribute('aria-expanded', 'true');
    Snd.play('tap');
    foxAct('jump', 700);
  }

  /* The companion. A second character in the scene, drawn from four shapes,
     that keeps the hero company and moves when she does - a still picture with
     one character in it reads as an illustration, two reads as a place. */
  function palSVG() {
    return '<svg viewBox="0 0 60 60" aria-hidden="true">' +
      '<ellipse cx="30" cy="54" rx="14" ry="3" fill="rgba(24,34,60,.14)"/>' +
      '<ellipse class="wing" cx="30" cy="34" rx="12" ry="14" fill="#7fb7e8"/>' +
      '<ellipse cx="30" cy="33" rx="8" ry="10" fill="#a8d4f5"/>' +
      '<circle cx="30" cy="20" r="9" fill="#5aa9e6"/>' +
      '<path d="M36 19 l8 3 l-8 3 Z" fill="#ffb020"/>' +
      '<circle cx="33" cy="18" r="1.8" fill="#24343a"/>' +
      '<path d="M22 24 q8 6 17 0" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<path d="M26 10 q4 -5 8 0" stroke="#5aa9e6" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '</svg>';
  }

  /* How to play, in three lines, openable from the island - the game should
     explain itself without a grown-up sitting beside the child. */
  function helpCard(onClose) {
    const card = el('div', 'hqw-help');
    card.id = 'hqhelp';
    card.appendChild(el('h4', null, 'How to play · چطور بازی کنیم'));
    const list = el('ol');
    [['Tap a place on the island, then a mission.', 'روی یک جای جزیره بزن، بعد یک مأموریت را انتخاب کن.'],
     ['Answer by tapping a picture, a word or a stone.', 'با زدن یک تصویر، واژه یا سنگ پاسخ بده.'],
     ['Stuck? Tap 💡 Hint - the fox helps, and it costs nothing.', 'گیر کرده‌ای؟ 💡 راهنما را بزن؛ روباه کمک می‌کند و هزینه‌ای ندارد.'],
     ['Three stars come from answering right first time.', 'سه ستاره از پاسخ درست در نوبت اول به دست می‌آید.']]
      .forEach(([en, fa]) => {
        const li = el('li');
        li.appendChild(el('b', null, en));
        li.appendChild(faLine(fa, 'hqfa'));
        list.appendChild(li);
      });
    card.appendChild(list);
    const close = el('button', 'hqw-closer', 'Got it · فهمیدم');
    close.type = 'button';
    close.onclick = onClose;
    card.appendChild(close);
    return card;
  }

  /* ---- choose the object: one prop per option, laid out in the scene ---- */
  function mountProps(ch) {
    const props = $('hqprops');
    if (!props) return;
    const xs = propPositions(ch.options.length);
    /* A meaning question shows the Persian words themselves: a decorative
       picture per tile would claim an apple means “ball”. */
    const plain = ch.t === 'choice' && /^What does/.test(ch.q);
    const art = plain ? null : (EMOJI[ch.t || 'choice'] || EMOJI.choice);
    ch.options.forEach((option, i) => {
      const b = el('button', 'hqw-prop' + (plain ? ' plain' : ''));
      b.type = 'button';
      b.style.left = xs[i] + '%';
      b.style.top = (56 + (i % 2) * 6) + '%';
      b.innerHTML = (art ? '<span class="art">' + art[i % art.length] + '</span>' : '') +
        '<span class="lbl">' + esc(option) + '</span>';
      b.setAttribute('aria-label', option);
      b.onclick = () => {
        if (run.answered) return;
        foxGo(xs[i] - 6, 'run');
        setTimeout(() => {
          const ok = option === ch.answer;
          if (!ok) {
            b.classList.add('wrong');
            const right = [...props.children].find((p) => p.querySelector('.lbl').textContent === ch.answer);
            if (right) right.classList.add('right');
          } else {
            b.classList.add('right');
          }
          resolve(ok, ch);
        }, 520);
      };
      props.appendChild(b);
    });
  }

  /* ---- recall: the sentence with a hole in it, and word tiles to fill it ---- */
  function mountGapWords(ch) {
    const props = $('hqprops');
    if (!props) return;
    const line = el('div');
    line.style.cssText = 'position:absolute;left:6%;right:6%;top:40%;text-align:center;' +
      'font-size:17px;line-height:var(--line-spacing)';
    line.innerHTML = esc(ch.sentence).replace('___',
      '<b style="display:inline-block;min-width:64px;border-bottom:2px dashed #b98b3c">____</b>');
    props.appendChild(line);
    const xs = propPositions(ch.options.length);
    ch.options.forEach((option, i) => {
      const b = el('button', 'hqw-prop word');
      b.type = 'button';
      b.style.left = xs[i] + '%';
      b.style.top = (64 + (i % 2) * 5) + '%';
      b.innerHTML = '<span class="lbl">' + esc(option) + '</span>';
      b.setAttribute('aria-label', option);
      b.onclick = () => {
        if (run.answered) return;
        const ok = option === ch.answer;
        b.classList.add(ok ? 'right' : 'wrong');
        if (!ok) {
          const right = [...props.querySelectorAll('.hqw-prop')]
            .find((p) => p.textContent.trim() === ch.answer);
          if (right) right.classList.add('right');
        }
        resolve(ok, ch);
      };
      props.appendChild(b);
    });
  }

  /* ---- listening: a horn in the scene and three stones to choose ---- */
  function mountListen(ch) {
    const props = $('hqprops');
    if (!props) return;
    const horn = el('button', 'hqw-horn', '📯');
    horn.type = 'button';
    horn.setAttribute('aria-label', 'Hear the conversation');
    horn.onclick = () => {
      horn.classList.add('playing');
      setTimeout(() => horn.classList.remove('playing'), 1400);
      if (typeof Speech !== 'undefined' && Speech.speak) Speech.speak(ch.lines.join(' '));
      Snd.play('tap');
    };
    props.appendChild(horn);
    const xs = propPositions(ch.options.length);
    ch.options.forEach((option, i) => {
      const b = el('button', 'hqw-prop');
      b.type = 'button';
      b.style.left = xs[i] + '%';
      b.style.top = (60 + (i % 2) * 5) + '%';
      b.innerHTML = '<span class="art">' + (EMOJI.listen[i % 3]) + '</span><span class="lbl">' + esc(option) + '</span>';
      b.onclick = () => {
        if (run.answered) return;
        foxGo(xs[i] - 6, 'run');
        setTimeout(() => {
          const ok = option === ch.answer;
          b.classList.add(ok ? 'right' : 'wrong');
          if (!ok) {
            const right = [...props.querySelectorAll('.hqw-prop')].find((p) => p.querySelector('.lbl').textContent === ch.answer);
            if (right) right.classList.add('right');
          }
          resolve(ok, ch);
        }, 480);
      };
      props.appendChild(b);
    });
    setTimeout(() => horn.focus(), 200);
  }

  /* ---- reading: a paper in the scene, then signposts to walk to ---- */
  function mountRead(ch) {
    const props = $('hqprops');
    if (!props) return;
    const paper = el('div', 'hqw-paper');
    paper.appendChild(el('div', null, ch.passage_en));
    if (ch.passage_fa) paper.appendChild(faLine(ch.passage_fa, 'hqfa'));
    props.appendChild(paper);
    const xs = propPositions(ch.options.length);
    ch.options.forEach((option, i) => {
      const b = el('button', 'hqw-prop');
      b.type = 'button';
      b.style.left = xs[i] + '%';
      b.style.top = '76%';
      b.innerHTML = '<span class="art">🪧</span><span class="lbl">' + esc(option) + '</span>';
      b.onclick = () => {
        if (run.answered) return;
        foxGo(xs[i] - 6, 'run');
        setTimeout(() => {
          const ok = option === ch.answer;
          b.classList.add(ok ? 'right' : 'wrong');
          if (!ok) {
            const right = [...props.querySelectorAll('.hqw-prop')].find((p) => p.querySelector('.lbl').textContent === ch.answer);
            if (right) right.classList.add('right');
          }
          resolve(ok, ch);
        }, 520);
      };
      props.appendChild(b);
    });
  }

  /* ---- matching: gems in two rows, tap a word then its meaning ---- */
  function mountGems(ch) {
    const props = $('hqprops');
    if (!props) return;
    const holder = el('div', 'hqw-gems');
    const rowA = el('div', 'hqw-gemrow');
    const rowB = el('div', 'hqw-gemrow');
    holder.append(rowA, rowB);
    const map = {};
    ch.pairs.forEach(([en, fa]) => { map[en] = fa; });
    let pickA = null, pickB = null, solved = 0, wrong = 0;
    const tryPair = () => {
      if (!pickA || !pickB) return;
      const ok = map[pickA.dataset.val] === pickB.dataset.val;
      if (ok) {
        [pickA, pickB].forEach((g) => { g.classList.remove('on'); g.classList.add('ok'); g.disabled = true; });
        pickA = null; pickB = null; solved += 1;
        Snd.play('coin');
        if (solved === ch.pairs.length) {
          foxAct('cheer', 900);
          resolve(wrong === 0, ch);
        }
      } else {
        wrong += 1;
        Snd.play('wrong');
        foxAct('sad', 700);
        const a = pickA, b = pickB;
        a.classList.add('no'); b.classList.add('no');
        setTimeout(() => { a.classList.remove('no', 'on'); b.classList.remove('no', 'on'); }, 520);
        pickA = null; pickB = null;
      }
    };
    shuffled(ch.pairs.map((p) => p[0]), hash(ch.answer + 'a')).forEach((en) => {
      const g = el('button', 'hqw-gem', en);
      g.type = 'button'; g.dataset.val = en;
      g.onclick = () => {
        if (g.disabled) return;
        [...rowA.children].forEach((x) => x.classList.remove('on'));
        g.classList.add('on'); pickA = g; Snd.play('tap'); tryPair();
      };
      rowA.appendChild(g);
    });
    shuffled(ch.pairs.map((p) => p[1]), hash(ch.answer + 'b')).forEach((fa) => {
      const g = el('button', 'hqw-gem', fa);
      g.type = 'button'; g.dir = 'rtl'; g.dataset.val = fa;
      g.onclick = () => {
        if (g.disabled) return;
        [...rowB.children].forEach((x) => x.classList.remove('on'));
        g.classList.add('on'); pickB = g; Snd.play('tap'); tryPair();
      };
      rowB.appendChild(g);
    });
    props.appendChild(holder);
  }

  /* ---- sentence building: planks dragged (or tapped) onto the bridge ---- */
  function mountBridge(ch) {
    const props = $('hqprops');
    if (!props) return;
    const tokens = ch.tokens || String(ch.answer).split(' ');
    const holder = el('div', 'hqw-bridge');
    const slots = el('div', 'hqw-slots');
    const planks = el('div', 'hqw-planks');
    const checkWrap = el('div', 'hqw-check');
    const check = el('button', 'hqw-go2', 'Build it');
    check.type = 'button';
    checkWrap.appendChild(check);
    holder.append(slots, planks, checkWrap);

    const slotList = tokens.map(() => {
      const s = el('span', 'hqw-slot');
      slots.appendChild(s);
      return s;
    });
    let placed = 0;

    const take = (b) => {
      if (run.answered || b.dataset.placed) return;
      const free = slotList.find((s) => !s.dataset.val && !s.dataset.taken);
      if (!free) return;
      free.dataset.val = b.dataset.word;
      free.dataset.taken = '1';
      free.textContent = b.dataset.word;
      free.classList.add('full');
      b.dataset.placed = '1';
      b.style.visibility = 'hidden';
      placed += 1;
      Snd.play('tap');
      if (placed === slotList.length) setTimeout(checkIt, 260);
    };
    const putBack = (s) => {
      if (run.answered) return;
      const word = s.dataset.val;
      if (!word) return;
      delete s.dataset.val; delete s.dataset.taken;
      s.textContent = ''; s.classList.remove('full');
      const b = [...planks.children].find((p) => p.dataset.word === word && p.dataset.placed);
      if (b) { b.dataset.placed = ''; b.style.visibility = 'visible'; }
      placed -= 1;
      Snd.play('tap');
    };
    slotList.forEach((s) => { s.onclick = () => putBack(s); s.style.cursor = 'pointer'; });

    shuffled(tokens.map((w, i) => ({w, i})), hash(ch.answer + 'o')).forEach(({w}) => {
      const b = el('button', 'hqw-plank', w);
      b.type = 'button';
      b.dataset.word = w;
      b.setAttribute('aria-label', 'Word ' + w);
      let drag = null;
      b.addEventListener('pointerdown', (e) => {
        if (run.answered) return;
        drag = {x: e.clientX, y: e.clientY, moved: false, el: b};
        b.setPointerCapture(e.pointerId);
      });
      b.addEventListener('pointermove', (e) => {
        if (!drag) return;
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 8) {
          drag.moved = true;
          b.classList.add('drag');
          b.style.left = (e.clientX - 30) + 'px';
          b.style.top = (e.clientY - 20) + 'px';
        }
      });
      b.addEventListener('pointerup', (e) => {
        if (!drag) return;
        const moved = drag.moved;
        drag = null;
        b.classList.remove('drag');
        b.style.left = ''; b.style.top = '';
        if (!moved) { take(b); return; }
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const slot = under && under.closest ? under.closest('.hqw-slot') : null;
        if (slot && !slot.dataset.val) {
          slot.dataset.val = b.dataset.word; slot.dataset.taken = '1';
          slot.textContent = b.dataset.word; slot.classList.add('full');
          b.dataset.placed = '1'; b.style.visibility = 'hidden';
          placed += 1; Snd.play('tap');
          if (placed === slotList.length) setTimeout(checkIt, 220);
        } else {
          take(b);
        }
      });
      planks.appendChild(b);
    });

    function checkIt() {
      if (!run || run.answered) return;
      const made = slotList.map((s) => s.dataset.val || '').join(' ').trim();
      const ok = normalize(made) === normalize(ch.answer);
      if (ok) {
        slotList.forEach((s) => { s.classList.add('full'); });
        foxAct('jump', 600);
      }
      resolve(ok, ch);
    }
    check.onclick = checkIt;
    props.appendChild(holder);
  }

  /* ---- fill the gap: a rune stone with one missing word ---- */
  function mountGap(ch) {
    const props = $('hqprops');
    if (!props) return;
    const holder = el('div', 'hqw-bridge');
    const row = el('div', 'hqfill');
    const input = el('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.autocapitalize = 'off';
    input.spellcheck = false;
    input.dir = 'ltr';
    input.placeholder = 'Type the missing words…';
    input.setAttribute('aria-label', 'Your answer');
    const go = el('button', 'hqw-go2', 'Set the stone');
    go.type = 'button';
    const submit = () => {
      if (!run || run.answered) return;
      const given = normalize(input.value);
      if (!given) { input.focus(); return; }
      const ok = (ch.accept || [ch.answer]).some((a) => normalize(a) === given);
      if (ok) { foxAct('jump', 600); sparkle(50, 58); }
      resolve(ok, ch);
    };
    go.onclick = submit;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    row.append(input, go);
    holder.appendChild(row);
    props.appendChild(holder);
    setTimeout(() => input.focus(), 150);
  }

  /* ----------------------------------------------------------- the result */
  function chestSVG() {
    return '<svg viewBox="0 0 120 90" aria-hidden="true">' +
      '<ellipse cx="60" cy="84" rx="42" ry="5" fill="rgba(24,34,60,.18)"/>' +
      '<g class="lid"><path d="M14 46 q0 -26 46 -26 q46 0 46 26 v6 H14 Z" fill="#c98a4b"/><path d="M14 46 q0 -26 46 -26 q46 0 46 26" fill="none" stroke="#a86a35" stroke-width="3"/><rect x="54" y="26" width="12" height="20" rx="3" fill="#f2bf3f"/></g>' +
      '<rect x="14" y="50" width="92" height="34" rx="6" fill="#e0a25f"/><rect x="14" y="50" width="92" height="8" fill="#b47a41"/>' +
      '<rect x="54" y="54" width="12" height="14" rx="3" fill="#f2bf3f" stroke="#c9932b" stroke-width="2"/></svg>';
  }

  function finishRun() {
    if (!run || run.finished) return;
    run.finished = true;
    const mission = run.mission;
    const total = run.chs.length;
    const pct = run.first / total;
    const stars = pct >= 0.85 ? 3 : (pct >= 0.6 ? 2 : 1);
    const before = starsOf(mission.id);
    const rankBefore = rankDone(mission.rank);
    const at = Date.now();
    const eid = mission.id + '-' + at.toString(36) + '-' +
      Math.floor(Math.random() * 1679616).toString(36).padStart(4, '0');
    merge([{id: eid, m: mission.id, s: stars, at: at}]);
    state.dirty = true;
    writeState();
    Snd.play('fanfare');
    paintResult({mission, total, stars, before, rankBefore});
    Cheer.win(document.getElementById('hqbody') || null);
    sync();
  }

  function paintResult(result) {
    const body = $('hqbody');
    if (!body) return;
    view = 'result';
    const {mission, total, stars, before, rankBefore} = result;
    body.innerHTML = '';
    const wrap = el('div', 'hqw');

    const card = el('div', 'hqw-treasure');
    const chest = el('div', 'hqw-chest');
    chest.innerHTML = chestSVG();
    card.appendChild(chest);
    const starRow = el('div', 'hqw-stars');
    for (let i = 0; i < 3; i += 1) {
      const s = el('i', i < stars ? 'on' : '', '★');
      s.setAttribute('aria-hidden', 'true');
      starRow.appendChild(s);
    }
    starRow.setAttribute('aria-label', stars + ' of 3 stars');
    card.appendChild(starRow);
    const allRight = run.first === total;
    const headline = allRight ? 'A perfect run!'
      : (stars === 3 ? 'Brilliant work!' : (stars === 2 ? 'Mission complete!' : 'You made it!'));
    card.appendChild(el('h4', null, headline));
    card.appendChild(faLine(allRight ? 'دور کامل و بی‌نقص!' : 'مأموریت تمام شد!', 'hqfa'));
    const msg = el('p', null, 'You answered ' + run.first + ' of ' + total + ' right the first time, and found ' + (stars * 10) + ' coins.');
    msg.appendChild(faLine(' ' + run.first + ' از ' + total + ' پاسخ را بار اول درست زدی و ' + (stars * 10) + ' سکه پیدا کردی.', 'hqfa'));
    card.appendChild(msg);
    if (run.hints > 0) {
      const hintNote = el('p', 'hqnote');
      hintNote.appendChild(document.createTextNode('You asked the fox for ' + run.hints +
        ' hint' + (run.hints === 1 ? '' : 's') + ' - and it cost you no stars.'));
      hintNote.appendChild(faLine(' ' + run.hints + ' بار از روباه راهنما خواستی و هیچ ستاره‌ای کم نشد.', 'hqfa'));
      card.appendChild(hintNote);
    }
    if (stars > before && before > 0) card.appendChild(el('p', 'hqnote', 'New best: ' + stars + ' stars (was ' + before + ').'));

    const nowDone = rankDone(mission.rank);
    if (nowDone && !rankBefore) {
      const rank = game.ranks.find((r) => r.id === mission.rank);
      const badge = el('div', 'hqw-badge');
      badge.appendChild(el('span', null, '🏅'));
      const t = el('span');
      t.appendChild(el('b', null, rank.name_en + ' badge earned'));
      t.appendChild(faLine('نشان «' + rank.name_fa + '» به دست آمد', 'hqfa'));
      badge.appendChild(t);
      card.appendChild(badge);
      const idx = game.ranks.indexOf(rank);
      const up = game.ranks[idx + 1];
      if (up) {
        const opened = el('p', 'hqnote',
          'راهِ «' + (up.place_fa || up.place_en) + '» باز شد.');
        opened.dir = 'rtl';
        opened.lang = 'fa';
        card.appendChild(opened);
        setTimeout(() => Snd.play('unlock'), 500);
      }
      const w = wardrobe();
      if (w.hat || w.scarf || w.glasses) {
        const look = el('p', 'hqnote', 'ظاهر تازه باز شد — جزیره را باز کن و 🎩 را بزن.');
        look.dir = 'rtl';
        look.lang = 'fa';
        card.appendChild(look);
      }
    }
    wrap.appendChild(card);

    const actions = el('div', 'hqw-row');
    let next = missionAfter(mission.id);
    if (!next) {
      const idx = game.ranks.findIndex((r) => r.id === mission.rank);
      const above = game.ranks[idx + 1];
      if (above && rankUnlocked(idx + 1)) next = rankMissions(above.id)[0] || null;
    }
    if (next && missionOpen(next)) {
      const b = el('button', 'hqw-go', 'بعدی: ' + (next.title_fa || next.title_en) + ' →');
      b.type = 'button';
      b.onclick = () => { Snd.play('tap'); startMission(next); };
      actions.appendChild(b);
    }
    const again = el('button', 'hqw-btn', '↺ Play again');
    again.type = 'button';
    again.onclick = () => { Snd.play('tap'); startMission(mission); };
    actions.appendChild(again);
    const back = el('button', 'hqw-btn', '🗺 Island');
    back.type = 'button';
    back.onclick = () => {
      run = null;
      openRank = rankIndexAtLeast(mission.rank);
      home();
    };
    actions.appendChild(back);
    wrap.appendChild(actions);

    const note = el('p', 'hqnote');
    note.id = 'hqsync';
    wrap.appendChild(note);
    body.appendChild(wrap);
    paintSyncNote();
  }

  /* One quiet line under the result: a child (or the adult helping) should
     know the stars are kept even when there is no network at all. */
  function paintSyncNote() {
    const note = $('hqsync');
    if (!note) return;
    note.setAttribute('aria-live', 'polite');
    note.textContent = !canSync()
      ? 'Saved on this device — روی این دستگاه ذخیره شد.'
      : (state.dirty
        ? 'Saved here; it will sync when the connection is back — بعداً همگام می‌شود.'
        : 'Saved and synced — ذخیره و همگام شد.');
  }

  const SYNC_URL = '/api/quest/' + 'sync';
  let syncing = false;

  function canSync() {
    return location.protocol !== 'file:' && navigator.onLine !== false;
  }

  async function sync() {
    /* Even with nothing local to push, the call is worth making: the reply
       carries what this device has not seen, which is how a cleared browser
       or a second install gets its stars back. An empty POST is cheap. */
    if (syncing || !state || !canSync()) return;
    syncing = true;
    try {
      const r = await fetch(SYNC_URL, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({k: deviceKey(), events: state.events}),
      });
      if (!r.ok) return;
      const data = await r.json();
      const before = state.events.length;
      merge(data.events || []);
      /* The POST carried every local event, so once it is answered the server
         holds them all: there is nothing left pending, even if the reply also
         brought events this device had not seen. */
      state.dirty = false;
      state.syncedAt = Date.now();
      writeState();
      if (Panels.isOpen() === 'hqpanel') {
        /* Only a map that actually gained something is redrawn, so a sync in
           the background does not move the child off the rank they are
           looking at. */
        if (view === 'map' && state.events.length !== before) home();
        else paintSyncNote();
      }
    } catch (e) {
      /* Offline or the server is not there: the queue stays exactly as it is. */
    } finally {
      syncing = false;
    }
  }

  function gotoDashboard() {
    Panels.set('hqpanel', false);
    Panels.set('kpanel', true, () => Kids.home());
  }

  window.addEventListener('online', () => {
    if (on() && Panels.isOpen() === 'hqpanel') sync();
  });

  /* What the rest of the page needs: the panel hook, the dashboard exit, and
     a way for the kids layer to drop the game if the account changes band. */
  /* Stars per mission, best effort, straight from the store: the map is
     loaded lazily and Me should not need it just to count them. */
  function summary() {
    const st = state || readState();
    const best = {};
    st.events.forEach((e) => { best[e.m] = Math.max(best[e.m] || 0, e.s); });
    const ids = Object.keys(best);
    return {done: ids.filter((id) => best[id] > 0).length,
            stars: ids.reduce((sum, id) => sum + best[id], 0)};
  }

  return {open, sync, startMission, challengesFor, placement, unlockedCount,
          starsOf, missionOpen, summary, KEY: storeKey};
})();
