/* ==========================================================================
   WORD QUEST
   The letter puzzle game for a children's account. It reads wordquest.json,
   keeps its progress in localStorage under a hash of the account, and loads
   only when the Word Quest tile is opened.
   ========================================================================== */
const WordQuest = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  const KEY = 'fluentify.wordquest.v1';
  const LEVELS = ['Pre-A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const RANK = LEVELS.reduce((m, l, i) => { m[l] = i; return m; }, {});

  let data = null, loading = null, failed = '';
  let state = null;
  let view = 'map';          // map | world | play | review | sandbox | insights
  let openWorld = '';        // the world whose stages are on screen
  let play = null;           // the puzzle in progress, in memory only
  let card = null;           // the word card, when one is open
  let note = '';             // the one-line message under the rack
  let dragging = false;

  const on = () => typeof Experience !== 'undefined' && Experience.kids();
  const reduced = () => {
    try {
      if (document.body.classList.contains('reduce-motion')) return true;
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  };

  /* ------------------------------------------------------------ identity */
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

  function blank() {
    return {
      v: 2, stages: {}, words: {}, last: '',
      /* the reward loop: coins fall out of words, a streak counts the days a
         child came back, and today counts the words of this one day so the
         goal can fill without a clock or a deadline. */
      coins: 0, streak: 0, streakDay: '', today: '', todayWords: 0,
      /* the last answers, newest last, as a compact string: 'r' right, 'w'
         wrong. Twelve is enough to read a rate, small enough to stay tiny. */
      recent: '',
      /* how much help the next stage should volunteer, learned from `recent` */
      support: 0,
    };
  }
  function read() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(storeKey()) || 'null'); } catch (e) { raw = null; }
    const st = raw && typeof raw === 'object' ? raw : {};
    const out = blank();
    out.last = typeof st.last === 'string' ? st.last.slice(0, 40) : '';
    const stages = st.stages && typeof st.stages === 'object' ? st.stages : {};
    Object.keys(stages).forEach((id) => {
      const row = stages[id];
      if (!row || typeof row !== 'object') return;
      const stars = Math.max(1, Math.min(3, Number(row.stars) || 1));
      const hints = Math.max(0, Math.min(99, Number(row.hints) || 0));
      out.stages[id] = {stars, hints};
    });
    const words = st.words && typeof st.words === 'object' ? st.words : {};
    Object.keys(words).forEach((w) => {
      const n = Number(words[w]);
      if (typeof w === 'string' && w.length < 24 && n > 0) out.words[w] = Math.min(999, Math.floor(n));
    });
    /* Every new field is clamped the same way the old ones are: this file is
       written by an older version of the page on the same device, or by a bad
       write, and a child must never open the game to a broken counter. */
    out.coins = Math.max(0, Math.min(99999, Math.floor(Number(st.coins) || 0)));
    out.streak = Math.max(0, Math.min(9999, Math.floor(Number(st.streak) || 0)));
    out.streakDay = typeof st.streakDay === 'string' ? st.streakDay.slice(0, 10) : '';
    out.today = typeof st.today === 'string' ? st.today.slice(0, 10) : '';
    out.todayWords = Math.max(0, Math.min(999, Math.floor(Number(st.todayWords) || 0)));
    out.recent = typeof st.recent === 'string'
      ? st.recent.replace(/[^rw]/g, '').slice(-12) : '';
    out.support = Math.max(0, Math.min(2, Math.floor(Number(st.support) || 0)));
    return out;
  }
  function save() {
    try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch (e) { /* private */ }
  }
  const solved = (id) => !!(state && state.stages[id]);
  const foundWords = () => Object.keys(state ? state.words : {});

  /* ------------------------------------------------------------- loading */
  function load() {
    if (!loading) {
      loading = loadJSON('wordquest').then((d) => {
        data = d;
        state = read();
        return d;
      }).catch((err) => {
        failed = err && err.message ? err.message : 'the word quest could not be read';
        throw err;
      });
    }
    return loading;
  }

  /* ---------------------------------------------------------- progression */
  /* A world opens when the one before it is finished, or when the child has
     already been placed at a level that world teaches. Placement opens the
     door; it never marks the work done, so the stages inside stay in order. */
  function placement() {
    let best = 0;
    try {
      const raw = localStorage.getItem('fluentify.level.v2.result');
      const r = raw ? JSON.parse(raw) : null;
      if (r && r.overall) {
        const key = String(r.overall).toUpperCase();
        if (Object.prototype.hasOwnProperty.call(RANK, key)) best = RANK[key];
        if (key === 'PRE-A1' || key === 'PREA1') best = Math.max(best, 0);
      }
    } catch (e) { /* no level check yet */ }
    try {
      const raw = localStorage.getItem('fluentify.path.v1');
      const p = raw ? JSON.parse(raw) : null;
      const levels = (p && p.levels) || {};
      LEVELS.forEach((name) => {
        if (levels[name] && levels[name].passed) best = Math.max(best, RANK[name]);
      });
    } catch (e) { /* no path yet */ }
    return best;
  }
  function worldById(id) {
    return (data ? data.worlds : []).find((w) => w.id === id) || null;
  }
  function worldDone(world) {
    return world.stages.every((s) => solved(s.id));
  }
  function worldUnlocked(world, index) {
    if (index === 0) return true;
    const before = data.worlds[index - 1];
    if (worldDone(before)) return true;
    /* the door opens for a child who is already working at this world's level;
       a world is judged by the hardest thing in it, so being placed at A2 does
       not open the castle that ends at B2 */
    const hardest = world.stages.reduce((a, s) => Math.max(a, RANK[s.level]), 0);
    return RANK[LEVELS[placement()]] >= hardest;
  }
  function stageIndex(world, stage) {
    const i = world.stages.indexOf(stage);
    return i < 0 ? 0 : i;
  }
  function stageUnlocked(world, stage, wi) {
    if (!worldUnlocked(world, wi)) return false;
    const i = stageIndex(world, stage);
    if (i === 0) return true;
    /* a stage at or below the child's own level is open without the ones
       before it: an A2 reader is not walked back through "cat" and "hat" */
    if (RANK[stage.level] <= RANK[LEVELS[placement()]]) return true;
    return solved(world.stages[i - 1].id);
  }
  function nextStage() {
    for (let wi = 0; wi < data.worlds.length; wi += 1) {
      const world = data.worlds[wi];
      if (!worldUnlocked(world, wi)) return null;
      const open = world.stages.find((s) => !solved(s.id));
      if (open) return {world, stage: open};
    }
    return null;
  }
  /* The next thing after this puzzle: the next unsolved stage in the same
     world first, so finishing Island 9 does not send a child back to the
     garden, and only then the first unsolved stage of a world that is open. */
  function nextAfter(stage) {
    const world = worldById(stage.world || '');
    if (world) {
      const i = world.stages.findIndex((s) => s.id === stage.id);
      for (let n = i + 1; n < world.stages.length; n += 1) {
        if (!solved(world.stages[n].id)) return {world, stage: world.stages[n]};
      }
      const gi = data.worlds.indexOf(world);
      for (let wi = gi + 1; wi < data.worlds.length; wi += 1) {
        const next = data.worlds[wi];
        if (!worldUnlocked(next, wi)) break;
        const open = next.stages.find((s) => !solved(s.id));
        if (open) return {world: next, stage: open};
      }
    }
    return nextStage();
  }

  function starsTotal() {
    let n = 0;
    Object.keys(state.stages).forEach((id) => { n += state.stages[id].stars; });
    return n;
  }
  const coinTotal = () => foundWords().length * 5 +
    Object.keys(state.stages).length * 10 + (state.coins || 0);

  function badges() {
    if (!data) return [];
    const words = foundWords().length;
    const list = data.badges.map((b) => {
      let got = false, have = 0;
      if (b.kind === 'world') {
        const world = worldById(b.world);
        have = world ? world.stages.filter((s) => solved(s.id)).length : 0;
        got = !!world && worldDone(world);
      } else if (b.kind === 'words') {
        have = words;
        got = words >= b.need;
      } else {
        have = words;
        got = words >= b.need;
      }
      return Object.assign({}, b, {got: got, have: have});
    });
    return list;
  }

  /* -------------------------------------------------------------- the dom */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function faLine(text, cls) {
    const e = el('span', cls || 'wqfa', text);
    e.dir = 'rtl';
    e.lang = 'fa';
    return e;
  }
  /* counts a child reads: "3 letters" is «۳ حرف» */
  const faNum = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  function speakButton(text, label) {
    const b = el('button', 'wqsay', '🔊');
    b.type = 'button';
    b.title = 'Hear it — بشنو';
    b.setAttribute('aria-label', (label || 'Hear it') + ': ' + text);
    b.onclick = () => {
      if (typeof Speech !== 'undefined' && Speech.speak) Speech.speak(text);
    };
    return b;
  }
  function starsRow(n) {
    const wrap = el('span', 'wqstars');
    for (let i = 0; i < 3; i += 1) {
      const st = el('i', i < n ? 'on' : '', '★');
      st.setAttribute('aria-hidden', 'true');
      wrap.appendChild(st);
    }
    wrap.setAttribute('aria-label', n + ' of 3 stars');
    return wrap;
  }

  /* ------------------------------------------------------------ the clock
     A streak is a calendar fact, not a duration: two visits before midnight
     are one day, and the day after is the second. The key is the local date
     so a child in Tehran is not told it is yesterday. */
  const dayKey = (d) => {
    const t = d || new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' +
      String(t.getDate()).padStart(2, '0');
  };
  const dayGap = (a, b) => {
    if (!a || !b) return 99;
    const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    const ma = Date.UTC(pa[0], pa[1] - 1, pa[2]), mb = Date.UTC(pb[0], pb[1] - 1, pb[2]);
    return Math.round((mb - ma) / 86400000);
  };
  const DAILY_GOAL = 5;

  /* --------------------------------------------------------- the reward loop
     Three things, in the order a child feels them: a coin for every word, a
     star for every stage, a flame for coming back. None of them is ever taken
     away, so the loop cannot punish a bad day; a missed day only stops the
     flame growing. The daily goal is five words and it resets by date, which
     is why the ring fills and empties without a timer. */
  function rhythmTouch() {
    const today = dayKey();
    if (state.today !== today) { state.today = today; state.todayWords = 0; }
    if (state.streakDay !== today) {
      const gap = dayGap(state.streakDay, today);
      state.streak = gap === 1 ? Math.min(9999, state.streak + 1) : 1;
      state.streakDay = today;
    }
  }
  function rewardWord() {
    rhythmTouch();
    state.coins = Math.min(99999, state.coins + 2);
    state.todayWords = Math.min(999, state.todayWords + 1);
    return {coins: 2, goal: Math.min(1, state.todayWords / DAILY_GOAL)};
  }
  function rewardStage() {
    rhythmTouch();
    state.coins = Math.min(99999, state.coins + 10);
    return {coins: 10};
  }
  const goalReached = () => state.todayWords >= DAILY_GOAL;

  /* ------------------------------------------------------------- telemetry
     Local only, and deliberately thin: what happened, when, and how long it
     took, in a ring buffer of two hundred events beside the progress. No
     name, no free text, no address, nothing that survives the device - the
     APK has no server anyway, and the checker refuses a network call in this
     module. A grown-up reads the summary on the child's own page. */
  const Telemetry = (() => {
    const CAP = 200;
    const tkey = () => storeKey() + '.t';
    let log = [];
    try {
      const raw = JSON.parse(localStorage.getItem(tkey()) || '[]');
      if (Array.isArray(raw)) {
        log = raw.filter((e) => e && typeof e.t === 'string' && e.t.length < 24)
          .slice(-CAP).map((e) => ({t: e.t.slice(0, 24), at: Number(e.at) || 0,
                                    d: (e.d && typeof e.d === 'object') ? e.d : {}}));
      }
    } catch (e) { log = []; }
    function flush() {
      try { localStorage.setItem(tkey(), JSON.stringify(log.slice(-CAP))); } catch (e) { /* private */ }
    }
    function track(type, data) {
      const d = {};
      Object.keys(data || {}).forEach((k) => {
        const v = data[k];
        if (typeof v === 'number' && isFinite(v)) d[k] = Math.round(v);
        else if (typeof v === 'string' && v.length <= 32 && /^[A-Za-z0-9_-]*$/.test(v)) d[k] = v;
      });
      log.push({t: String(type).slice(0, 24), at: Date.now(), d: d});
      if (log.length > CAP) log.splice(0, log.length - CAP);
      flush();
    }
    function summary() {
      const s = state || blank();
      const got = Object.keys(s.words).length;
      const answers = (s.recent || '');
      const right = (answers.match(/r/g) || []).length;
      const words = log.filter((e) => e.t === 'word');
      const hinted = words.filter((e) => e.d.hint).length;
      const slow = words.filter((e) => (e.d.ms || 0) > 12000).length;
      const total = (s.recent || '').length;
      return {
        events: log.length,
        words: got,
        accuracy: total ? Math.round((right / total) * 100) : null,
        hintRate: words.length ? Math.round((hinted / words.length) * 100) : null,
        slowShare: words.length ? Math.round((slow / words.length) * 100) : null,
        sandbox: log.filter((e) => e.t === 'sandbox').length,
        streak: s.streak || 0,
        days: new Set(log.map((e) => dayKey(new Date(e.at || 0)))).size,
        support: s.support || 0,
      };
    }
    const dump = () => JSON.stringify({summary: summary(), events: log}, null, 2);
    return {track, summary, dump};
  })();

  /* ---------------------------------------------------------- object pooling
     Renders throw the whole tree away, so every rebuild used to allocate a
     dozen buttons and a dozen spans for the same letters. The pool keeps
     detached nodes by tag and class and hands them back with their state
     wiped, which is what makes a rebuild on every keystroke cheap on the
     low-end Android the APK runs on. */
  const Pool = (() => {
    const bins = new Map();
    const LIMIT = 160;
    let held = 0;
    const keyOf = (node) => node.tagName.toLowerCase() + '|' + (node.dataset.pool || '');
    function take(tag, cls, poolId) {
      const id = poolId || cls || '';
      const key = tag + '|' + id;
      const bin = bins.get(key) || [];
      const node = bin.pop() || (() => {
        const n = document.createElement(tag);
        n.dataset.pool = id;
        return n;
      })();
      held = Math.max(0, held - 1);
      node.className = cls || '';
      node.textContent = '';
      node.removeAttribute('aria-label');
      node.removeAttribute('aria-hidden');
      node.removeAttribute('role');
      node.removeAttribute('disabled');
      node.disabled = false;
      node.style.cssText = '';
      return node;
    }
    function give(node) {
      if (!node || !node.dataset || !node.dataset.pool) return;
      if (held >= LIMIT) return;
      try { node.remove(); } catch (e) { /* already detached */ }
      const key = keyOf(node);
      const bin = bins.get(key) || [];
      bin.push(node);
      bins.set(key, bin);
      held += 1;
    }
    const size = () => held;
    return {take, give, size};
  })();

  /* --------------------------------------------------------- particles
     A tiny emitter, not a canvas: the pieces are pooled spans moved by one
     requestAnimationFrame loop that stops the moment the last one dies, so a
     stage that is not celebrating costs nothing. Under reduced motion it
     emits nothing at all rather than a slower show. */
  const Sparks = (() => {
    const live = [];
    let layer = null, raf = 0, poolId = 'wqspark';
    function mount(node) {
      stop();
      layer = node;
      if (!layer) return;
      layer.textContent = '';
    }
    function frame() {
      raf = 0;
      for (let i = live.length - 1; i >= 0; i -= 1) {
        const p = live[i];
        p.vy += 0.22;
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 1;
        p.node.style.transform = 'translate3d(' + p.x.toFixed(1) + 'px,' +
          p.y.toFixed(1) + 'px,0) scale(' + Math.max(.2, p.life / p.max).toFixed(2) + ')';
        p.node.style.opacity = String(Math.max(0, p.life / p.max));
        if (p.life <= 0) {
          if (p.node.parentNode) p.node.parentNode.removeChild(p.node);
          Pool.give(p.node);
          live.splice(i, 1);
        }
      }
      if (live.length) raf = requestAnimationFrame(frame);
    }
    function burst(x, y, n, glyph) {
      if (!layer || reduced()) return;
      const count = Math.min(18, Math.max(3, n || 10));
      for (let i = 0; i < count && live.length < 42; i += 1) {
        const node = Pool.take('i', 'wqspark', poolId);
        node.textContent = glyph || '★';
        const angle = (Math.PI * 2 * i) / count + Math.random() * .5;
        const speed = 1.6 + Math.random() * 2.6;
        const life = 26 + Math.round(Math.random() * 16);
        node.style.opacity = '1';
        node.style.transform = 'translate3d(0,0,0)';
        layer.appendChild(node);
        live.push({node: node, x: 0, y: 0,
                   vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 2.2,
                   life: life, max: life});
      }
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function at(node, n, glyph) {
      if (!layer || !node || !node.getBoundingClientRect) return burst(0, 0, n, glyph);
      const box = node.getBoundingClientRect();
      const host = layer.getBoundingClientRect();
      burst(box.left - host.left + box.width / 2,
            box.top - host.top + box.height / 2, n, glyph);
    }
    function stop() {
      live.forEach((p) => { if (p.node.parentNode) p.node.parentNode.removeChild(p.node); Pool.give(p.node); });
      live.length = 0;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    return {mount, at, burst, stop, count: () => live.length};
  })();

  /* ------------------------------------------------------- the state machine
     The old module flipped a string and hoped. Every screen now has an
     entrance, a set of exits, and a guard; a move that is not in the table is
     refused instead of drawing a half-cleared screen, and every accepted move
     is one event in the telemetry, which is what makes the child's path
     readable afterwards. */
  const Flow = {
    map: ['world', 'play', 'review', 'sandbox', 'insights'],
    world: ['map', 'play'],
    play: ['map', 'world', 'review', 'play', 'sandbox'],
    review: ['map', 'play'],
    sandbox: ['map', 'play'],
    insights: ['map'],
  };
  function go(next, why) {
    if (!Flow[view] || Flow[view].indexOf(next) < 0) return false;
    const from = view;
    if (next !== 'play') { play = null; }
    if (next !== 'play') { card = null; }
    view = next;
    Telemetry.track('nav', {from: from, to: next, why: why || ''});
    render();
    return true;
  }

  /* ------------------------------------------------------------- adaptation
     What the last twelve answers say about the next stage. A child below 60%
     is met with the first letter already placed ("scaffold"); a child above
     90% with no hints gets the picture held back until they ask ("challenge").
     Neither costs a star and neither is ever announced as a level: the game
     just leans in or steps back. */
  function supportNow() {
    const r = state.recent || '';
    if (r.length < 4) return 0;
    const right = (r.match(/r/g) || []).length;
    const rate = right / r.length;
    if (rate <= .6) return 1;
    if (rate >= .9 && r.length >= 8) return 2;
    return 0;
  }
  function noteAnswer(ok) {
    state.recent = ((state.recent || '') + (ok ? 'r' : 'w')).slice(-12);
    const before = state.support;
    state.support = supportNow();
    if (before !== state.support) {
      Telemetry.track('adapt', {from: before, to: state.support});
    }
  }

  /* --------------------------------------------------------------- a11y bits
     A rebuild replaces every node, so the focused letter would be lost three
     taps in. Every control that matters carries a stable data-fkey and the
     render puts the focus back where it was; the rack itself is a grid a
     keyboard can walk with the arrow keys, which is the difference between
     "works with a screen reader" and "works with a screen reader quickly". */
  let focusKey = '';
  function rememberFocus() {
    const a = document.activeElement;
    focusKey = (a && a.dataset && a.dataset.fkey) ? a.dataset.fkey : '';
  }
  function restoreFocus() {
    if (!focusKey) return;
    const node = document.querySelector('[data-fkey="' + focusKey + '"]');
    if (node && typeof node.focus === 'function') {
      try { node.focus({preventScroll: true}); } catch (e) { node.focus(); }
    }
  }
  function rackKeys(rack) {
    rack.addEventListener('keydown', (ev) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
      if (keys.indexOf(ev.key) < 0) return;
      const all = Array.prototype.slice.call(rack.querySelectorAll('.wqletter:not(.used)'));
      if (!all.length) return;
      const here = all.indexOf(document.activeElement);
      let next = here < 0 ? 0 : here;
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') next = Math.max(0, here - 1);
      else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = Math.min(all.length - 1, (here < 0 ? -1 : here) + 1);
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = all.length - 1;
      ev.preventDefault();
      all[next].focus();
    });
  }

  /* ------------------------------------------------------------ the panel */
  function head(title, fa, backTo) {
    const bar = el('div', 'wqbar');
    if (backTo) {
      const back = el('button', 'wqback', '‹');
      back.type = 'button';
      back.setAttribute('aria-label', 'Back — بازگشت');
      back.onclick = () => {
        if (backTo === 'map') openWorld = '';
        if (!go(backTo, 'back')) { view = backTo; play = null; card = null; render(); }
      };
      bar.appendChild(back);
    }
    const h = el('div', 'wqhead');
    const lead = el('b', '', fa || title);
    if (fa) {
      lead.dir = 'rtl';
      lead.lang = 'fa';
      h.appendChild(lead);
      h.appendChild(el('small', 'wqhead-en', title));
    } else {
      h.appendChild(lead);
    }
    bar.appendChild(h);
    return bar;
  }

  function purse() {
    rhythmTouch();
    const p = el('div', 'wqpurse');
    const stars = el('span', 'wqpurse-i', '★ ' + starsTotal());
    stars.title = 'Stars — ستاره‌ها';
    const coins = el('span', 'wqpurse-i', '🪙 ' + coinTotal());
    coins.title = 'Coins — سکه‌ها';
    p.appendChild(stars);
    p.appendChild(coins);
    if (state.streak > 1) {
      const flame = el('span', 'wqpurse-i flame', '🔥 ' + state.streak);
      flame.title = 'Days in a row — روزهای پیوسته';
      p.appendChild(flame);
    }
    /* the daily goal is a ring, not a bar with a number: five words is a
       shape a child can read without reading */
    const done = Math.min(DAILY_GOAL, state.todayWords);
    const ring = el('span', 'wqgoal' + (goalReached() ? ' on' : ''));
    ring.style.setProperty('--p', (done / DAILY_GOAL).toFixed(2));
    ring.appendChild(el('span', 'wqgoal-i', '🎯'));
    ring.setAttribute('role', 'img');
    ring.setAttribute('aria-label', 'Daily goal: ' + done + ' of ' + DAILY_GOAL + ' words — هدف امروز');
    ring.title = 'Today: ' + done + ' of ' + DAILY_GOAL + ' words — امروز';
    p.appendChild(ring);
    return p;
  }

  /* --------------------------------------------------------------- views */
  function renderMap(body) {
    const wrap = el('div', 'wqwrap');
    wrap.appendChild(head('Word Quest', 'جست‌وجوی واژه'));
    const intro = el('p', 'wqintro');
    intro.appendChild(faLine(data.tagline_fa, 'wqintro-fa'));
    intro.appendChild(el('span', 'wqintro-en', data.tagline_en));
    wrap.appendChild(intro);
    /* the rule of the game in three pictures, for the child who is not going
       to read a paragraph of instructions in either language */
    const how = el('div', 'wqhow');
    [['👀', 'ببین'], ['🔊', 'بشنو'], ['👆', 'بچین']].forEach((step) => {
      const pill = el('span', 'wqhow-i');
      pill.appendChild(el('span', 'wqhow-ic', step[0]));
      pill.appendChild(el('span', 'wqhow-fa', step[1]));
      how.appendChild(pill);
    });
    how.setAttribute('aria-label', 'Look, listen, build — ببین، بشنو، بچین');
    wrap.appendChild(how);
    wrap.appendChild(purse());

    const up = nextStage();
    if (up) {
      const go = el('button', 'wqgo');
      go.type = 'button';
      const isNew = !state.stages[up.stage.id];
      go.innerHTML = '';
      const goLabel = el('b', 'wqgo-fa-big', '🚀 ادامه بده!');
      goLabel.dir = 'rtl';
      goLabel.lang = 'fa';
      go.appendChild(goLabel);
      const goNext = el('small', 'wqgo-en',
        (up.world.name_fa || up.world.name_en) + ' · ' + (up.stage.title_fa || up.stage.title_en));
      goNext.dir = 'rtl';
      goNext.lang = 'fa';
      go.appendChild(goNext);
      go.onclick = () => { openWorld = up.world.id; startStage(up.world, up.stage); };
      wrap.appendChild(go);
    }

    const doors = el('div', 'wqdoors');
    const review = el('button', 'wqghost');
    review.type = 'button';
    review.textContent = '📚 واژه‌های من (' + foundWords().length + ')';
    review.onclick = () => go('review', 'map-words');
    doors.appendChild(review);
    const sandbox = el('button', 'wqghost wqsandbox-door');
    sandbox.type = 'button';
    sandbox.textContent = '🧩 بازی آزاد';
    sandbox.setAttribute('aria-label', 'Sandbox: build any word, no score — بازی آزاد');
    sandbox.onclick = () => go('sandbox', 'map-sandbox');
    doors.appendChild(sandbox);
    const grown = el('button', 'wqghost wqins-door');
    grown.type = 'button';
    grown.textContent = '📈 برای والدین';
    grown.setAttribute('aria-label', 'Progress for grown-ups — پیشرفت برای والدین');
    grown.onclick = () => go('insights', 'map-insights');
    doors.appendChild(grown);
    wrap.appendChild(doors);

    const list = el('div', 'wqworlds');
    data.worlds.forEach((world, wi) => {
      const open = worldUnlocked(world, wi);
      const done = worldDone(world);
      const cardEl = el('div', 'wqworld' + (open ? '' : ' locked'));
      const top = el('div', 'wqworld-top');
      top.appendChild(el('span', 'wqworld-emoji', world.emoji));
      const names = el('div', 'wqworld-names');
      const worldName = el('b', '', world.name_fa || world.name_en);
      worldName.dir = 'rtl';
      worldName.lang = 'fa';
      names.appendChild(worldName);
      names.appendChild(el('small', 'wqworld-en', world.name_en));
      /* no "Pre-A1" here: a band code is a thing an adult reads. What a child
         needs is how far along the world they are, in numbers they know. */
      names.appendChild(el('small', '', faNum(world.stages.filter((st) => solved(st.id)).length) +
        ' از ' + faNum(world.stages.length) + ' مرحله · ' + (world.theme_fa || world.theme_en)));
      top.appendChild(names);
      if (done) top.appendChild(el('span', 'wqbadge', '✓'));
      else if (!open) top.appendChild(el('span', 'wqlock', '🔒'));
      cardEl.appendChild(top);
      const blurb = el('p', 'wqblurb');
      blurb.dir = 'rtl';
      blurb.lang = 'fa';
      blurb.textContent = world.blurb_fa || world.blurb_en;
      cardEl.appendChild(blurb);
      if (world.blurb_fa && world.blurb_en) {
        cardEl.appendChild(el('small', 'wqblurb-en', world.blurb_en));
      }
      if (done) {
        const tick = el('span', 'wqdone-tag', '✅ کامل شد');
        cardEl.appendChild(tick);
      }
      if (open) {
        const btn = el('button', 'wqopen');
        btn.type = 'button';
        btn.textContent = done ? '🔁 دوباره بازی کن' : '▶ بازی کن';
        btn.setAttribute('aria-label', (done ? 'Replay ' : 'Open ') + world.name_en);
        btn.onclick = () => { openWorld = world.id; view = 'world'; render(); };
        cardEl.appendChild(btn);
      } else {
        const why = el('small', 'wqwhy');
        const before = data.worlds[wi - 1];
        why.textContent = '🔒 اول «' + before.name_fa + '» را کامل کن';
        cardEl.appendChild(why);
      }
      list.appendChild(cardEl);
    });
    wrap.appendChild(list);
    body.appendChild(wrap);
  }

  function renderWorld(body) {
    const world = worldById(openWorld);
    if (!world) { view = 'map'; renderMap(body); return; }
    const wi = data.worlds.indexOf(world);
    const wrap = el('div', 'wqwrap');
    wrap.appendChild(head(world.name_en, world.name_fa, 'map'));
    const sub = el('p', 'wqintro');
    sub.dir = 'rtl';
    sub.lang = 'fa';
    sub.textContent = world.blurb_fa || world.blurb_en;
    wrap.appendChild(sub);
    if (world.blurb_fa && world.blurb_en) {
      wrap.appendChild(el('p', 'wqintro-en', world.blurb_en));
    }
    wrap.appendChild(purse());

    const list = el('div', 'wqstages');
    world.stages.forEach((stage, i) => {
      const open = stageUnlocked(world, stage, wi);
      const did = state.stages[stage.id];
      const row = el('button', 'wqstage' + (open ? '' : ' locked') + (did ? ' done' : ''));
      row.type = 'button';
      row.disabled = !open;
      const n = el('span', 'wqn', String(i + 1));
      row.appendChild(n);
      const mid = el('span', 'wqstage-mid');
      const stageName = el('b', '', stage.title_fa || stage.title_en);
      stageName.dir = 'rtl';
      stageName.lang = 'fa';
      mid.appendChild(stageName);
      mid.appendChild(el('small', 'wqstage-en', stage.title_en));
      mid.appendChild(el('small', '', faNum(stage.letters.length) + ' حرف · ' +
        faNum(stage.required.length) + ' واژه'));
      row.appendChild(mid);
      row.appendChild(did ? starsRow(did.stars) : el('span', 'wqlock', open ? '▸' : '🔒'));
      row.setAttribute('aria-label', (open ? 'Play ' : 'Locked: ') + stage.title_en +
        (did ? ', ' + did.stars + ' stars' : ''));
      if (open) row.onclick = () => startStage(world, stage);
      list.appendChild(row);
    });
    wrap.appendChild(list);

    const badgesList = badges().filter((b) => b.kind === 'world' && b.world === world.id);
    if (badgesList.length) {
      const box = el('div', 'wqbadges');
      badgesList.forEach((b) => {
        const line = el('span', 'wqbadge-i' + (b.got ? ' on' : ''), b.emoji + ' ' + b.name_en +
          ' · ' + b.have + '/' + b.need);
        box.appendChild(line);
      });
      wrap.appendChild(box);
    }
    body.appendChild(wrap);
  }

  function renderReview(body) {
    const wrap = el('div', 'wqwrap');
    wrap.appendChild(head('My words', 'واژه‌های من', 'map'));
    const words = foundWords().sort((a, b) => (state.words[b] - state.words[a]) || a.localeCompare(b));
    if (!words.length) {
      const empty = el('p', 'wqintro');
      empty.appendChild(faLine('هنوز واژه‌ای نداری. یک مرحله را باز کن و اولین واژه‌ات را پیدا کن!', 'wqintro-fa'));
      empty.appendChild(el('span', 'wqintro-en', 'No words yet. Open a stage and find your first one.'));
      wrap.appendChild(empty);
    } else {
      const grid = el('div', 'wqgrid');
      words.forEach((w) => {
        const record = data.words[w];
        if (!record) return;
        const cell = el('button', 'wqcell');
        cell.type = 'button';
        cell.appendChild(el('span', 'wqcell-pic', record.picture));
        cell.appendChild(el('b', '', record.spelling));
        cell.appendChild(faLine(record.fa, 'wqcell-fa'));
        cell.setAttribute('aria-label', record.spelling + ': ' + record.def_en);
        cell.onclick = () => { card = w; render(); };
        grid.appendChild(cell);
      });
      wrap.appendChild(grid);
    }
    body.appendChild(wrap);
  }

  /* -------------------------------------------------------------- the play */
  /* ---------------------------------------------------------- the puzzle
     One word at a time. The child is shown what the word means and hears it
     before a single letter is touched, so no English has to be read to start;
     then the letters are tapped into boxes that show how long the word is.
     Tapping a filled box takes the letter back - there is no way to get stuck,
     and no timer, lives or score to lose. */
  function startStage(world, stage) {
    play = {
      worldId: world.id,
      stage: stage,
      letters: stage.letters.map((ch) => ({ch: ch, used: false})),
      typed: [],
      at: 0,
      solved: [],
      hints: 0,
      wrong: 0,
      mood: 'idle',
      done: false,
    };
    card = null;
    note = '';
    play.support = state.support || 0;
    play.wordAt = Date.now();
    play.hintUsed = false;
    play.combo = 0;
    play.reward = null;
    state.last = stage.id;
    rhythmTouch();
    go('play', 'stage');
    beginWord();
    save();
    render();
    sayWord();
    Telemetry.track('stage', {id: stage.id, world: world.id, support: play.support});
  }

  /* Every new word starts the same way: the boxes empty, the rack refills,
     and - if the last twelve answers were rough - the first letter is placed
     for the child. That is the whole of the adaptive help inside a stage: it
     changes what is on the screen, never what the stage is worth. */
  function beginWord() {
    if (!play || play.done) return;
    play.typed = [];
    play.letters.forEach((l) => { l.used = false; });
    play.wordAt = Date.now();
    play.hintUsed = false;
    play.peeked = false;
    play.scaffolded = false;
    play.wrongForWord = '';
    const word = currentWord();
    if (!word) return;
    if (play.support === 1 && word.length > 2) {
      const want = word[0];
      const at = play.letters.findIndex((l) => !l.used && l.ch.toLowerCase() === want.toLowerCase());
      if (at >= 0) {
        play.letters[at].used = true;
        play.typed.push(at);
        play.scaffolded = true;
      }
    }
  }

  const currentWord = () => (play && !play.done ? (play.stage.required[play.at] || null) : null);
  const typedWord = () => play.typed.map((i) => play.letters[i].ch).join('').toLowerCase();

  function sayWord() {
    const word = currentWord();
    if (!word) return;
    if (typeof KidsVoice !== 'undefined' && KidsVoice.play) { KidsVoice.play(word); return; }
    if (typeof Speech === 'undefined' || !Speech.speak) return;
    Speech.speak(word);
  }
  function sayText(text) {
    if (!text || typeof Speech === 'undefined' || !Speech.speak) return;
    Speech.speak(text);
  }
  function sayLetter(ch) {
    if (typeof Speech === 'undefined' || !Speech.speak) return;
    Speech.speak(ch.toUpperCase());
  }

  function pickLetter(index) {
    if (!play || play.done || !currentWord()) return;
    const letter = play.letters[index];
    const word = currentWord();
    if (!letter || letter.used) return;
    if (play.typed.length >= word.length) return;
    letter.used = true;
    play.typed.push(index);
    note = '';
    sayLetter(letter.ch);
    if (play.typed.length === 1 && !play.scaffolded) play.wordAt = Date.now();
    if (play.typed.length === word.length) { check(); return; }
    render();
  }
  function removeAt(pos) {
    if (!play || play.done) return;
    if (pos < 0 || pos >= play.typed.length) return;
    const i = play.typed.splice(pos, 1)[0];
    play.letters[i].used = false;
    note = '';
    render();
  }
  function undo() {
    if (!play || !play.typed.length) return;
    removeAt(play.typed.length - 1);
  }
  function clearTyped() {
    if (!play) return;
    play.typed.forEach((i) => { play.letters[i].used = false; });
    play.typed = [];
    note = '';
    render();
  }
  /* Swap the letters still in the rack among themselves. Swapping whole
     objects used to move a letter out from under the boxes that had already
     claimed its index, so the letters on the tiles and the letters in the
     boxes could disagree; only the characters move now. */
  function shuffle() {
    if (!play) return;
    const pool = play.letters.map((l, i) => i).filter((i) => !play.letters[i].used);
    const chars = pool.map((i) => play.letters[i].ch);
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    pool.forEach((idx, n) => { play.letters[idx].ch = chars[n]; });
    note = '';
    render();
  }

  function remember(word) {
    const before = state.words[word] || 0;
    state.words[word] = before + 1;
    return before === 0;      // true the first time this child meets the word
  }

  /* The boxes are full, so the word is either right or it is not. A right
     answer is praised in Persian first, because that is the language the
     child reads; a wrong one says it is fine, keeps every star, and puts the
     letters back so the next try starts clean. */
  function check() {
    if (!play || play.done) return;
    const word = currentWord();
    if (!word) return;
    const stage = play.stage;
    const typed = typedWord();

    if (typed === word) {
      play.solved.push(word);
      Cheer.from(document.getElementById('wrqbody') || null);
      const isNew = remember(word);
      try { if (typeof KidsProgress !== 'undefined') KidsProgress.record(word, true); } catch (e) { /* private */ }
      const record = data.words[word] || {};
      const ms = Math.max(0, Date.now() - (play.wordAt || Date.now()));
      const firstTry = play.hintUsed ? false : play.wrongForWord !== word;
      const reward = rewardWord();
      play.combo = firstTry ? (play.combo || 0) + 1 : 0;
      note = 'آفرین! ' + word.toUpperCase() + (record.fa ? ' — ' + record.fa : '') +
        (play.combo > 1 ? ' · 🔥 ' + faNum(play.combo) : '') + ' · 🪙 +' + faNum(reward.coins);
      play.at += 1;
      play.mood = 'happy';
      Telemetry.track('word', {len: word.length, ms: ms, hint: play.hintUsed ? 1 : 0,
                               first: firstTry ? 1 : 0, support: play.support});
      noteAnswer(true);
      beginWord();
      save();
      if (play.at >= stage.required.length) finishStage();
      render();
      if (isNew) { card = word; render(); }
      else if (!play.done) sayWord();
      Sparks.at(document.querySelector('.wqslots') || document.getElementById('wrqbody'),
                play.combo > 1 ? 16 : 10, '★');
      return;
    }

    /* wrong: no penalty, no lost stars, the letters simply come back */
    play.wrong += 1;
    try { if (typeof KidsProgress !== 'undefined') KidsProgress.record(word, false); } catch (e) { /* private */ }
    play.wrongForWord = word;
    play.combo = 0;
    play.mood = 'oops';
    Telemetry.track('miss', {len: word.length, support: play.support});
    Cheer.no(document.getElementById('wrqbody') || null);
    noteAnswer(false);
    save();
    note = play.wrong < 3
      ? 'اشکالی ندارد، دوباره تلاش کن.'
      : 'دوباره تلاش کن، یا 💡 را بزن تا یک حرف را نشانت بدهم.';
    render();
    setTimeout(() => {
      if (play && !play.done) { clearTyped(); sayWord(); }
    }, reduced() ? 60 : 650);
  }

  function finishStage() {
    const stage = play.stage;
    play.done = true;
    /* hints lower the stars, mistakes never do: a child who tries and gets it
       wrong has done the practice, and is not punished for it */
    const stars = play.hints === 0 ? 3 : (play.hints <= 2 ? 2 : 1);
    const previous = state.stages[stage.id];
    if (!previous || stars > previous.stars) {
      state.stages[stage.id] = {stars: stars, hints: play.hints};
    }
    const paid = rewardStage();
    play.reward = {coins: paid.coins, streak: state.streak, goal: goalReached()};
    note = '';
    Telemetry.track('stage_done', {id: stage.id, stars: stars, hints: play.hints,
                                   wrong: play.wrong, support: play.support});
    save();
    Cheer.win(document.getElementById('wrqbody') || null);
    Sparks.burst(0, 0, 18, '🎉');
  }

  function useHint() {
    if (!play || play.done) return;
    const word = currentWord();
    if (!word) return;
    const pos = play.typed.length;
    if (pos >= word.length) return;
    const need = word[pos];
    const idx = play.letters.findIndex((l) => !l.used && l.ch.toLowerCase() === need);
    if (idx < 0) { clearTyped(); return; }
    play.letters[idx].used = true;
    play.typed.push(idx);
    play.hints += 1;
    play.hintUsed = true;
    note = 'حرفِ بعدی «' + need.toUpperCase() + '» است.';
    sayLetter(need);
    if (play.typed.length === word.length) { check(); return; }
    render();
  }

  /* The strongest hint the game owns: the whole card for the word being
     built - its picture, its meaning, its example - which is exactly what a
     child who is stuck on the spelling needs to see. It costs a hint like the
     bulb does, so the star rule stays honest. */
  function usePeek() {
    if (!play || play.done) return;
    const word = currentWord();
    if (!word) return;
    play.hints += 1;
    play.hintUsed = true;
    play.mood = 'idle';
    note = 'این واژه است: ' + word.toUpperCase();
    sayWord();
    card = word;
    render();
  }

  /* -------------------------------------------------------- the word card */
  function renderCard(body) {
    const record = data.words[card];
    if (!record) { card = null; return; }
    const sheet = el('div', 'wqcardsheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Word card: ' + record.spelling);
    const inner = el('div', 'wqcard');
    const close = el('button', 'wqback', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close — بستن');
    close.onclick = () => {
      card = null;
      if (play && play.done) { render(); return; }
      render();
    };
    inner.appendChild(close);
    inner.appendChild(el('div', 'wqcard-pic', record.picture));
    const titleLine = el('div', 'wqcard-title');
    titleLine.appendChild(el('b', '', record.spelling));
    titleLine.appendChild(speakButton(record.spelling, 'The word'));
    inner.appendChild(titleLine);
    const fa = faLine(record.fa, 'wqcard-fa');
    inner.appendChild(fa);
    const meta = el('div', 'wqcard-meta');
    meta.appendChild(el('span', 'wqchip wqchip-got', '✅ پیدا شد'));
    inner.appendChild(meta);
    const def = el('p', 'wqcard-def', record.def_en);
    inner.appendChild(def);
    const ex = el('div', 'wqcard-ex');
    ex.appendChild(faLine(record.example_fa, 'wqcard-ex-fa'));
    const exEn = el('p', 'wqcard-ex-en');
    exEn.textContent = record.example_en;
    exEn.appendChild(speakButton(record.example_en, 'The sentence'));
    ex.appendChild(exEn);
    inner.appendChild(ex);
    if (play && play.done) {
      inner.appendChild(el('p', 'wqcard-note', '🎉 مرحله کامل شد!'));
    }
    const got = el('button', 'wqgo');
    got.type = 'button';
    got.textContent = play && play.done ? 'برو به مرحله' : 'فهمیدم!';
    got.onclick = () => { card = null; render(); };
    inner.appendChild(got);
    sheet.appendChild(inner);
    body.appendChild(sheet);
  }

  /* ------------------------------------------------------------- the puzzle */
  /* The world, drifting. Nothing here is information: it is the place the
     puzzle happens, and it is the first thing that makes the stage look like
     somewhere rather than a form. Decoration, so aria-hidden, and the motion
     is switched off with the rest of it under prefers-reduced-motion. */
  function sceneStrip(world) {
    const strip = el('div', 'wqscene');
    strip.setAttribute('aria-hidden', 'true');
    (world && world.emoji ? [world.emoji] : []).forEach((ch) => {
      const mark = el('span', 'wqscene-world', ch + ' ' + (world.name_fa || world.name_en || ''));
      strip.appendChild(mark);
    });
    const kinds = ['☁️', '✨', '☁️', '🍃', '⭐', '☁️'];
    kinds.forEach((ch, i) => {
      const bit = el('i', '', ch);
      bit.style.top = (5 + ((i * 13) % 26)) + 'px';
      bit.style.animationDelay = (i * 1.7).toFixed(1) + 's';
      bit.style.animationDuration = (10 + i * 2.4).toFixed(1) + 's';
      strip.appendChild(bit);
    });
    return strip;
  }

  /* The coach: one line of what to do next, English under Persian, because the
     child reads Persian. It never asks a question the puzzle does not answer
     itself - listen, count the boxes, tap a letter - and it offers the bulb
     only after three tries, so help arrives when it is useful and not before. */
  function coachLine() {
    const word = currentWord();
    if (!word) return {en: 'Every word is built.', fa: 'همهٔ واژه‌ها ساخته شد!'};
    if (play.mood === 'happy') return {en: 'Yes! That is it.', fa: 'آفرین! همین بود.'};
    if (play.mood === 'oops') return {en: 'Almost. Try the letters again.', fa: 'نزدیک بود، دوباره بچین.'};
    if (play.hints > 0) return {en: 'I showed you one letter.', fa: 'یک حرف را برایت گذاشتم.'};
    if (play.wrong >= 3) return {en: 'Tap the bulb and I will help.', fa: '💡 را بزن تا کمکت کنم.'};
    return {en: word.length + ' letters. Listen, then tap them.',
            fa: 'این واژه ' + word.length + ' حرف دارد. گوش کن و بچین.'};
  }
  function coach(world) {
    const box = el('div', 'wqcoach');
    const fox = el('span', 'wqfox' + (play.mood === 'happy' ? ' happy' : play.mood === 'oops' ? ' oops' : ''));
    fox.setAttribute('aria-hidden', 'true');
    const face = document.createElement('img');
    face.src = 'brand/kids-fox-face.svg';
    face.alt = '';
    face.width = 38;
    face.height = 38;
    face.decoding = 'async';
    fox.appendChild(face);
    box.appendChild(fox);
    const bubble = el('div', 'wqbubble');
    const line = coachLine();
    bubble.appendChild(faLine(line.fa, 'wqbubble-fa'));
    bubble.appendChild(el('span', 'wqbubble-en', line.en));
    if (world) bubble.setAttribute('aria-label', 'Fox: ' + line.en);
    box.appendChild(bubble);
    return box;
  }

  /* The trail: how far through the stage the child is, drawn as a path with the
     fox walking it. The number is in the label, so a screen reader hears
     "2 of 4 words built" rather than a picture of a fox. */
  function trail(stage) {
    const bar = el('div', 'wqtrail');
    const done = play.solved.length;
    const total = stage.required.length || 1;
    bar.style.setProperty('--p', String(Math.min(1, done / total)));
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', done + ' of ' + total + ' words built — ' +
      done + ' از ' + total + ' واژه ساخته شد');
    bar.appendChild(el('span', 'wqtrail-fill'));
    const walker = el('span', 'wqtrail-fox', '🦊');
    walker.setAttribute('aria-hidden', 'true');
    bar.appendChild(walker);
    return bar;
  }

  function renderPlay(body) {
    const stage = play.stage;
    const world = worldById(play.worldId);
    const word = currentWord();
    const wrap = el('div', 'wqwrap wqplay');
    wrap.appendChild(head(stage.title_en, stage.title_fa, 'world'));
    const scene = sceneStrip(world);
    if (scene) wrap.appendChild(scene);
    wrap.appendChild(trail(stage));

    /* the loop, in one row: what she has, how today is going, and the streak
       she is one word older than - all of it readable as shapes */
    const hud = el('div', 'wqhud');
    hud.appendChild(purse());
    if (play.combo > 1) {
      const combo = el('span', 'wqcombo', '🔥 ' + play.combo + '×');
      combo.setAttribute('role', 'status');
      combo.setAttribute('aria-label', play.combo + ' in a row — ' + play.combo + ' تای پشت سر هم');
      hud.appendChild(combo);
    }
    wrap.appendChild(hud);

    /* the particles live in their own layer so a celebration can never push
       a letter off the screen or steal a tap */
    const sparks = el('div', 'wqsparks');
    sparks.setAttribute('aria-hidden', 'true');
    wrap.appendChild(sparks);
    Sparks.mount(sparks);

    /* the finish card gets its own confetti, once, on the layer this render
       just made - the same pooled pieces, then the loop stops itself */
    if (play.done && !play.celebrated) {
      play.celebrated = true;
      Sparks.burst(120, 70, 18, '🎉');
    }

    /* the stickers: one box per word in the stage, filling with the picture of
       each word as it is built - the child can see how far along they are
       without reading a single word of progress text */
    const prog = el('div', 'wqprog');
    prog.setAttribute('role', 'list');
    stage.required.forEach((w, i) => {
      const done = play.solved.indexOf(w) >= 0;
      const record = data.words[w] || {};
      const chip = el('button',
        'wqsticker' + (done ? ' on' : '') + (!done && i === play.at ? ' now' : ''));
      chip.type = 'button';
      chip.setAttribute('role', 'listitem');
      /* the picture is always there: it is the hint a child who cannot read
         the word needs, and the set of pictures is the shape of the stage */
      const pic = Pool.take('span', 'wqsticker-pic', 'wqsticker-pic');
      pic.textContent = done ? (record.picture || '✓') : (record.picture || '🔤');
      chip.appendChild(pic);
      if (!done) {
        const dots = el('span', 'wqsticker-dots');
        for (let d = 0; d < w.length; d += 1) dots.appendChild(el('i'));
        chip.appendChild(dots);
      }
      chip.setAttribute('aria-label', done
        ? w + ', done. Tap for its card'
        : w.length + ' letters, hear it — ' + w.length + ' حرف، بشنو');
      chip.onclick = () => {
        if (done) { card = w; render(); return; }
        sayText(w);
      };
      prog.appendChild(chip);
    });
    wrap.appendChild(prog);

    if (word) {
      const record = data.words[word] || {};
      wrap.appendChild(coach(world));
      if (play.support) {
        const aid = el('p', 'wqaid' + (play.support === 2 ? ' challenge' : ''));
        aid.appendChild(el('span', 'wqaid-ic', play.support === 1 ? '🪄' : '🎯'));
        aid.appendChild(faLine(play.support === 1
          ? 'حرف اول را برایت گذاشتم؛ بقیه با تو.'
          : 'تصویر پنهان است؛ خودت واژه را به یاد بیاور.', 'wqaid-fa'));
        wrap.appendChild(aid);
      }

      /* the picture comes first: what is being built, before it is built */
      const pic = el('div', 'wqpiccard');
      const hidden = play.support === 2 && !play.peeked;
      pic.appendChild(el('div', 'wqpic' + (hidden ? ' veiled' : ''), hidden ? '❔' : (record.picture || '🔤')));
      if (hidden) {
        const reveal = el('button', 'wqreveal', 'نشانم بده');
        reveal.type = 'button';
        reveal.setAttribute('aria-label', 'Show the picture — تصویر را نشان بده');
        reveal.onclick = () => { play.peeked = true; render(); };
        pic.appendChild(reveal);
      }
      const say = el('button', 'wqbigsay', '🔊');
      say.type = 'button';
      say.setAttribute('aria-label', 'Hear the word again — دوباره بشنو');
      say.onclick = () => {
        if (typeof Speech === 'undefined' || !Speech.speak) return;
        say.classList.add('on');
        Speech.speak(word, () => say.classList.remove('on'));
      };
      pic.appendChild(say);
      if (record.fa) pic.appendChild(faLine(record.fa, 'wqpic-fa'));
      wrap.appendChild(pic);

      /* one box per letter, so even a child who has never read the word can
         count what it needs - and every box gives its letter back */
      const slots = el('div', 'wqslots' + (play.mood === 'oops' ? ' shake' : ''));
      slots.setAttribute('role', 'group');
      slots.setAttribute('aria-label', word.length + ' boxes for ' + word.length + ' letters');
      for (let i = 0; i < word.length; i += 1) {
        const idx = play.typed[i];
        const box = Pool.take('button', 'wqbox' + (idx != null ? ' on' : ''), 'wqbox');
        box.dataset.fkey = 'box-' + i;
        box.type = 'button';
        box.textContent = idx != null ? play.letters[idx].ch : '';
        if (idx != null) {
          box.setAttribute('aria-label', 'Letter ' + play.letters[idx].ch + ', tap to take it back');
          box.onclick = () => removeAt(i);
        } else {
          box.disabled = true;
          box.setAttribute('aria-label', 'Empty box ' + (i + 1));
        }
        slots.appendChild(box);
      }
      wrap.appendChild(slots);
    }

    /* the rack: the letters themselves, big enough for a thumb */
    const rack = el('div', 'wqrack');
    rack.setAttribute('role', 'group');
    rack.setAttribute('aria-label', 'Letters — حروف');
    play.letters.forEach((letter, i) => {
      const b = Pool.take('button', 'wqletter', 'wqletter');
      b.textContent = letter.ch;
      b.type = 'button';
      b.dataset.fkey = 'letter-' + i;
      b.dataset.wqLetter = String(i);
      b.disabled = letter.used || play.done;
      if (letter.used) b.classList.add('used');
      b.setAttribute('aria-label', 'Letter ' + letter.ch);
      b.onclick = () => pickLetter(i);
      rack.appendChild(b);
    });
    /* drag or swipe across the letters: the same as tapping them in order */
    rack.addEventListener('pointerdown', (ev) => {
      dragging = true;
      markLetter(ev);
    });
    rack.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      markLetter(ev);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((name) => {
      rack.addEventListener(name, () => { dragging = false; });
    });
    rackKeys(rack);
    wrap.addEventListener('keydown', (ev) => {
      if (!play || play.done) return;
      if (ev.key === 'Backspace') { ev.preventDefault(); undo(); }
      else if (ev.key === 'h' || ev.key === 'H') { ev.preventDefault(); sayWord(); }
      else if (ev.key === 'p' || ev.key === 'P') { ev.preventDefault(); usePeek(); }
    });
    wrap.appendChild(rack);

    /* three controls, each with its icon and its Persian word under it: a
       child who cannot read English is not left guessing at an emoji */
    const controls = el('div', 'wqctl');
    const mk = (icon, fa, label, fn, cls) => {
      const b = el('button', name_(cls));
      b.type = 'button';
      b.dataset.fkey = 'ctl-' + (cls || 'x');
      b.appendChild(el('span', 'wqctl-ic', icon));
      b.appendChild(el('span', 'wqctl-l', fa));
      b.setAttribute('aria-label', label);
      b.title = label;
      b.onclick = fn;
      return b;
    };
    controls.appendChild(mk('🔊', 'بشنو', 'Hear the word — واژه را بشنو', () => {
      sayWord();
    }, 'say'));
    controls.appendChild(mk('🔀', 'قاطی کن', 'Mix the letters up — حروف را قاطی کن', shuffle, 'shuffle'));
    const hint = mk('💡', 'راهنما', 'Show me the next letter — حرف بعدی را نشان بده', useHint, 'hint');
    hint.appendChild(el('span', 'wqhint-n', play.hints ? String(play.hints) : ''));
    controls.appendChild(hint);
    controls.appendChild(mk('🔎', 'نشانم بده', 'Show the word card — کارت واژه را نشانم بده', usePeek, 'peek'));
    wrap.appendChild(controls);

    const msg = el('p', 'wqmsg');
    msg.setAttribute('role', 'status');
    msg.setAttribute('aria-live', 'polite');
    msg.setAttribute('aria-atomic', 'true');
    msg.textContent = note;
    if (note.indexOf('آفرین') === 0) msg.classList.add('good');
    wrap.appendChild(msg);

    if (play.done) {
      const done = el('div', 'wqfinish');
      const stars = state.stages[stage.id] ? state.stages[stage.id].stars : 3;
      done.appendChild(el('div', 'wqfinish-pic', world ? world.emoji : '🌟'));
      const finTitle = el('b', 'wqfinish-fa', '🎉 مرحله کامل شد!');
      finTitle.dir = 'rtl';
      finTitle.lang = 'fa';
      done.appendChild(finTitle);
      done.appendChild(el('small', 'wqfinish-en', 'Stage complete!'));
      done.appendChild(starsRow(stars));
      const finNote = el('small', 'wqfinish-fa-note', play.hints
        ? 'با راهنما حلش کردی؛ اشکالی ندارد!'
        : 'بدون راهنما! سه ستاره گرفتی!');
      finNote.dir = 'rtl';
      finNote.lang = 'fa';
      done.appendChild(finNote);
      if (play.reward) {
        const paid = el('div', 'wqreward');
        const chip = (icon, text, label) => {
          const c = el('span', 'wqreward-i');
          c.appendChild(el('span', 'wqreward-ic', icon));
          c.appendChild(el('b', '', text));
          c.setAttribute('aria-label', label);
          return c;
        };
        paid.appendChild(chip('🪙', '+' + play.reward.coins, 'Coins earned: ' + play.reward.coins));
        if (play.reward.streak > 1) paid.appendChild(chip('🔥', String(play.reward.streak), 'Day streak: ' + play.reward.streak));
        if (play.reward.goal) paid.appendChild(chip('🎯', '✓', 'Daily goal reached'));
        done.appendChild(paid);
      }

      /* the words just built, side by side: the child reads back what they made
         and hears any of them again by tapping it */
      const recap = el('div', 'wqrecap');
      stage.required.forEach((w) => {
        const rec = data.words[w] || {};
        const chip = el('button', 'wqrecap-i');
        chip.type = 'button';
        chip.appendChild(el('span', 'wqrecap-pic', rec.picture || '✓'));
        chip.appendChild(el('b', '', w));
        chip.appendChild(faLine(rec.fa || '', 'wqrecap-fa'));
        chip.setAttribute('aria-label', w + ', tap for the card');
        chip.onclick = () => { card = w; render(); };
        recap.appendChild(chip);
      });
      done.appendChild(recap);
      const next = nextAfter(stage);
      if (next) {
        const b = el('button', 'wqgo');
        b.type = 'button';
        b.textContent = next.stage.id === stage.id
          ? '🚀 دنیای بعد: ' + (next.world.name_fa || next.world.name_en)
          : '🚀 مرحلهٔ بعد: ' + (next.stage.title_fa || next.stage.title_en);
        b.onclick = () => { openWorld = next.world.id; startStage(next.world, next.stage); };
        done.appendChild(b);
      } else {
        done.appendChild(el('small', '', '🏆 همهٔ معماها کامل شد! آفرین!'));
      }
      const fin = el('div', 'wqdoors');
      const sandboxBtn = el('button', 'wqghost');
      sandboxBtn.type = 'button';
      sandboxBtn.textContent = '🧩 بازی آزاد';
      sandboxBtn.onclick = () => { openWorld = ''; go('sandbox', 'finish-sandbox'); };
      fin.appendChild(sandboxBtn);
      const mapBtn = el('button', 'wqghost');
      mapBtn.type = 'button';
      mapBtn.textContent = '🗺️ برگرد به نقشه';
      mapBtn.onclick = () => { openWorld = ''; go('map', 'finish-map'); };
      fin.appendChild(mapBtn);
      done.appendChild(fin);
      wrap.appendChild(done);
    }

    const words = el('div', 'wqmeta');
    words.dir = 'rtl';
    words.lang = 'fa';
    words.textContent = faNum(stage.letters.length) + ' حرف · ' + faNum(stage.required.length) +
      ' واژه' + (world && world.name_fa ? ' · ' + world.name_fa : '');
    wrap.appendChild(words);

    body.appendChild(wrap);
  }

  /* --------------------------------------------------------------- sandbox
     Free play, and it says so: no stars, no score, no word chosen for the
     child. Every letter of the alphabet is on the rack and every tap adds
     one; anything that happens to be a word in the game is celebrated and
     spoken, anything else is just letters. This is the screen for the child
     who wants to make "cat" twenty times, and for the one who is not ready
     for a target yet. */
  function renderSandbox(body) {
    const wrap = el('div', 'wqwrap wqsandbox');
    const bar = head('Sandbox', 'بازی آزاد');
    const back = el('button', 'wqback', '‹');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back to the map — بازگشت به نقشه');
    back.onclick = () => go('map', 'sandbox-back');
    bar.insertBefore(back, bar.firstChild);
    wrap.appendChild(bar);

    const intro = el('p', 'wqintro');
    intro.appendChild(faLine('اینجا بازی آزاد است: نه ستاره، نه امتیاز. هر چه خواستی بساز.', 'wqfa'));
    intro.appendChild(el('span', 'wqintro-en',
      'Free play: no scoring, no timer. Tap any letters and build whatever you like.'));
    wrap.appendChild(intro);

    const sparks = el('div', 'wqsparks');
    sparks.setAttribute('aria-hidden', 'true');
    wrap.appendChild(sparks);
    Sparks.mount(sparks);

    const board = el('div', 'wqsb-board');
    const value = el('output', 'wqsb-word');
    value.setAttribute('aria-live', 'polite');
    value.setAttribute('aria-label', 'Your word — واژهٔ تو');
    const sayOut = el('button', 'wqbigsay wqsb-say', '🔊');
    sayOut.type = 'button';
    sayOut.setAttribute('aria-label', 'Hear your word — واژه‌ات را بشنو');
    sayOut.onclick = () => { if (word) sayText(word); };
    board.appendChild(value);
    board.appendChild(sayOut);
    wrap.appendChild(board);

    const verdict = el('p', 'wqmsg wqsb-verdict');
    verdict.setAttribute('role', 'status');
    verdict.setAttribute('aria-live', 'polite');
    wrap.appendChild(verdict);

    let word = '', lastName = '';
    const show = () => {
      value.textContent = word || '—';
      const rec = word && data.words[word.toLowerCase()] ? data.words[word.toLowerCase()] : null;
      if (rec) {
        verdict.textContent = '✨ ' + rec.picture + ' ' + word + (rec.fa ? ' — ' + rec.fa : '');
        verdict.classList.add('good');
        Sparks.at(value, 12, '★');
        if (word !== lastName) {
          lastName = word;
          Telemetry.track('sandbox', {len: word.length});
        }
      } else {
        verdict.textContent = word ? 'ادامه بده! ✨' : '👆 یک حرف را بزن';
        verdict.classList.remove('good');
      }
      sayOut.disabled = !word;
    };

    const rack = el('div', 'wqrack wqsb-rack');
    rack.setAttribute('role', 'group');
    rack.setAttribute('aria-label', 'All the letters — همهٔ حروف');
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((ch) => {
      const b = el('button', 'wqletter wqsb-letter', ch);
      b.type = 'button';
      b.setAttribute('aria-label', 'Letter ' + ch);
      b.onclick = () => {
        if (word.length >= 15) return;
        word += ch.toLowerCase();
        sayLetter ? sayLetter(ch.toLowerCase()) : null;
        show();
      };
      rack.appendChild(b);
    });
    wrap.appendChild(rack);

    const controls = el('div', 'wqctl wqsb-ctl');
    const mk = (icon, fa, label, fn) => {
      const b = el('button', 'wqctlbtn');
      b.type = 'button';
      b.appendChild(el('span', 'wqctl-ic', icon));
      b.appendChild(el('span', 'wqctl-l', fa));
      b.setAttribute('aria-label', label);
      b.onclick = fn;
      return b;
    };
    controls.appendChild(mk('⌫', 'پاک کن', 'Take the last letter back — حرف آخر را بردار', () => {
      word = word.slice(0, -1);
      show();
    }));
    controls.appendChild(mk('🧹', 'از نو', 'Clear the word — پاک کن', () => {
      word = '';
      show();
    }));
    controls.appendChild(mk('🎲', 'یک واژه', 'Give me a word to copy — یک واژه نشانم بده', () => {
      const keys = Object.keys(data.words);
      if (!keys.length) return;
      const pick = keys[Math.floor(Math.random() * keys.length)];
      word = pick;
      const rec = data.words[pick] || {};
      verdict.textContent = '🎲 ' + (rec.picture || '') + ' ' + pick + (rec.fa ? ' — ' + rec.fa : '');
      value.textContent = word;
      sayText(pick);
      Sparks.at(value, 8, '✨');
      sayOut.disabled = false;
    }));
    wrap.appendChild(controls);

    const words = el('button', 'wqghost', '📚 واژه‌های من');
    words.type = 'button';
    words.onclick = () => go('review', 'sandbox-words');
    wrap.appendChild(words);

    body.appendChild(wrap);
    show();
    Telemetry.track('view', {name: 'sandbox'});
  }

  /* ----------------------------------------------------------- grown-ups
     The only place the telemetry is read. Plain numbers on the child's own
     device: no chart for a child, no hidden dashboard for a parent, and an
     export that is a text box rather than an upload. */
  function renderInsights(body) {
    const wrap = el('div', 'wqwrap wqins');
    const bar = head('For grown-ups', 'برای والدین');
    const back = el('button', 'wqback', '‹');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back to the map — بازگشت به نقشه');
    back.onclick = () => go('map', 'insights-back');
    bar.insertBefore(back, bar.firstChild);
    wrap.appendChild(bar);

    const sum = Telemetry.summary();
    const intro = el('p', 'wqintro');
    intro.appendChild(faLine('این عددها فقط روی همین دستگاه ذخیره شده‌اند و جایی فرستاده نمی‌شوند.', 'wqfa'));
    intro.appendChild(el('span', 'wqintro-en',
      'Everything here stays on this device. Nothing is uploaded.'));
    wrap.appendChild(intro);

    const grid = el('div', 'wqins-grid');
    const fact = (label, value, note) => {
      const cell = el('div', 'wqins-i');
      cell.appendChild(el('b', '', String(value)));
      cell.appendChild(el('span', 'wqins-l', label));
      if (note) cell.appendChild(el('small', 'wqins-n', note));
      grid.appendChild(cell);
    };
    fact('Words collected — واژه‌ها', sum.words);
    fact('Accuracy — دقت', sum.accuracy == null ? '—' : sum.accuracy + '%',
      sum.accuracy == null ? 'plays a few words first' : 'last 12 answers');
    fact('Asked for a hint — راهنما', sum.hintRate == null ? '—' : sum.hintRate + '%', 'of words built');
    fact('Slow words — واژه‌های کند', sum.slowShare == null ? '—' : sum.slowShare + '%', 'over 12 seconds');
    fact('Sandbox words — بازی آزاد', sum.sandbox);
    fact('Day streak — روزهای پیوسته', sum.streak, sum.days ? 'seen on ' + sum.days + ' day(s)' : '');
    wrap.appendChild(grid);

    const level = ['Steady — همراه', 'Extra help — کمک بیشتر', 'Challenge — چالش'][sum.support] || '';
    const support = el('p', 'wqins-aid');
    support.appendChild(el('b', '', 'Next stage: ' + level));
    support.appendChild(faLine(sum.support === 1
      ? 'حرف اول را خودش می‌گذارد تا شروع آسان‌تر باشد.'
      : (sum.support === 2 ? 'تصویر را پنهان می‌کند تا کودک خودش واژه را به یاد بیاورد.' : 'بدون کمک اضافه؛ سطح فعلی مناسب است.'),
      'wqfa'));
    wrap.appendChild(support);

    const copy = el('button', 'wqghost', '⧉ Copy the log — رونوشت گزارش');
    copy.type = 'button';
    copy.onclick = () => {
      const text = Telemetry.dump();
      const done = (ok) => {
        copy.textContent = ok ? '✓ Copied — رونوشت شد' : 'Select the text below — متن پایین را انتخاب کن';
        setTimeout(() => { copy.textContent = '⧉ Copy the log — رونوشت گزارش'; }, 2600);
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
        } else { done(false); }
      } catch (e) { done(false); }
    };
    wrap.appendChild(copy);

    const det = el('details', 'wqins-raw');
    det.appendChild(el('summary', '', 'The raw log — گزارش خام'));
    const out = el('textarea', 'wqins-text');
    out.readOnly = true;
    out.rows = 8;
    out.value = Telemetry.dump();
    out.setAttribute('aria-label', 'The raw event log — گزارش خام رویدادها');
    det.appendChild(out);
    wrap.appendChild(det);

    body.appendChild(wrap);
    Telemetry.track('view', {name: 'insights'});
  }

  function name_(cls) {
    return 'wqctlbtn' + (cls ? ' ' + cls : '');
  }

  function markLetter(ev) {
    if (!play || play.done) return;
    const target = document.elementFromPoint
      ? document.elementFromPoint(ev.clientX, ev.clientY)
      : ev.target;
    const hit = target && target.closest ? target.closest('[data-wq-letter]') : null;
    if (!hit) return;
    const index = Number(hit.dataset.wqLetter);
    if (Number.isNaN(index)) return;
    if (play.letters[index].used) return;
    pickLetter(index);
  }

  /* ------------------------------------------------------------ open/close */
  function render() {
    const body = $('wrqbody');
    if (!body) return;
    rememberFocus();
    if (view !== 'play') Sparks.stop();
    /* the tiles of the last screen go back to the pool instead of to the
       collector: this is the whole of the object pooling, and it is enough
       because the same fifteen buttons come back on every rebuild */
    Array.prototype.forEach.call(
      body.querySelectorAll('.wqletter[data-pool], .wqbox[data-pool], .wqsticker-pic[data-pool]'),
      (node) => Pool.give(node));
    body.textContent = '';
    if (failed) {
      const p = el('p', 'wqintro');
      p.textContent = 'The word quest could not be read: ' + failed;
      body.appendChild(p);
      return;
    }
    if (!data) {
      body.appendChild(el('p', 'wqintro', 'Loading the map…'));
      return;
    }
    if (view === 'play' && play) renderPlay(body);
    else if (view === 'sandbox') renderSandbox(body);
    else if (view === 'insights') renderInsights(body);
    else if (view === 'review') renderReview(body);
    else if (view === 'world') renderWorld(body);
    else renderMap(body);
    if (card) renderCard(body);
    restoreFocus();
  }

  async function open() {
    if (!on()) return;
    const body = $('wrqbody');
    if (!body) return;
    if (!data) body.appendChild(el('p', 'wqintro', 'Opening the map…'));
    try {
      await load();
    } catch (e) {
      render();
      return;
    }
    if (!view || !Flow[view] || view === 'play') view = 'map';
    play = null;
    card = null;
    rhythmTouch();
    save();
    Telemetry.track('open', {at: Date.now()});
    render();
  }

  /* Me reads this without loading the puzzle file: the store is on the
     device, and a child opening their own page should not wait on a fetch. */
  function summary() {
    const st = state || read();
    const ids = Object.keys(st.stages || {});
    return {done: ids.length,
            stars: ids.reduce((sum, id) => sum + ((st.stages[id] || {}).stars || 0), 0),
            words: Object.keys(st.words || {}).length};
  }

  return {open, render, summary};
})();
