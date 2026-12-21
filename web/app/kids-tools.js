'use strict';

/* ----------------------------------------------------------------------------
 * FLUENTIFY KIDS TOOLS
 * Loaded only in the kids band (page.html writes the tag only for a child).
 * Four small, forgiving tools built on the same kids.json word bank:
 *   - KidsProgress   : what was right, what was hard, and minutes played
 *   - review         : five-word daily review with picture + recorded audio
 *   - sentence       : drag-and-drop sentence builder with a Persian hint
 *   - say            : say the word, hear your own voice, try again freely
 *   - parent         : a simple Persian progress report for a grown-up
 * -------------------------------------------------------------------------- */

const KidsProgress = (() => {
  const KEY = 'fluentify.kids.progress.v1';
  const TICK = 15000;
  let state = null;
  let ticker = null;
  let saveTimer = 0;

  function fresh() {
    return { words: {}, days: {}, totalSeconds: 0, review: { date: '', words: [] },
             acts: {}, stories: 0, badges: {} };
  }
  function load() {
    if (state) return state;
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? JSON.parse(raw) : fresh();
    } catch (e) { state = fresh(); }
    if (!state || typeof state !== 'object') state = fresh();
    if (!state.words || typeof state.words !== 'object') state.words = {};
    if (!state.days || typeof state.days !== 'object') state.days = {};
    if (typeof state.totalSeconds !== 'number') state.totalSeconds = 0;
    if (!state.review || typeof state.review !== 'object') state.review = { date: '', words: [] };
    if (!state.acts || typeof state.acts !== 'object') state.acts = {};
    if (typeof state.stories !== 'number') state.stories = 0;
    if (!state.badges || typeof state.badges !== 'object') state.badges = {};
    return state;
  }
  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(load())); } catch (e) { /* private mode */ }
  }
  /* Local first, one save: taps stay in memory and are written once after a
     short pause, and at once when the app goes to the background. */
  function save(immediate) {
    if (immediate) {
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
      write();
      return;
    }
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = 0; write(); }, 350);
  }
  try {
    window.addEventListener('pagehide', () => save(true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') save(true);
    });
  } catch (e) { /* test harness */ }
  function keyOf(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }
  function todayKey() { return keyOf(new Date()); }
  function bump(seconds) {
    const s = load();
    const k = todayKey();
    s.days[k] = (s.days[k] || 0) + seconds;
    s.totalSeconds += seconds;
    checkBadges();
    save();
  }
  function startTicker() {
    if (ticker || typeof setInterval !== 'function') return;
    ticker = setInterval(() => {
      try {
        if (document.visibilityState === 'visible' && document.body &&
            document.body.classList.contains('kids')) bump(TICK / 1000);
      } catch (e) { /* no body yet */ }
    }, TICK);
  }

  const norm = (value) => String(value == null ? '' : value).toLowerCase().trim();
  function record(word, ok, strong) {
    const key = norm(word);
    if (!key) return null;
    const s = load();
    const e = s.words[key] || (s.words[key] = { right: 0, wrong: 0, last: 0, weak: false });
    e.last = Date.now();
    const tk = todayKey();
    const a = s.acts[tk] || (s.acts[tk] = { words: 0, right: 0, stories: 0 });
    a.words += 1;
    if (ok) {
      e.right += 1;
      a.right += 1;
      if (strong || e.right >= 2) e.weak = false;
    } else {
      e.wrong += 1;
      e.weak = true;
    }
    checkBadges();
    save();
    refreshOpen();
    return e;
  }
  function addStory() {
    const s = load();
    const tk = todayKey();
    const a = s.acts[tk] || (s.acts[tk] = { words: 0, right: 0, stories: 0 });
    a.stories += 1;
    s.stories += 1;
    checkBadges();
    save();
    refreshOpen();
    return s.stories;
  }
  const data = () => {
    if (typeof Kids === 'undefined' || !Kids) return null;
    try { return Kids.data ? Kids.data() : null; } catch (e) { return null; }
  };
  function flat() {
    const doc = data();
    const out = [];
    if (doc && Array.isArray(doc.words)) {
      doc.words.forEach((theme) => {
        (theme.words || []).forEach((w) => {
          if (w && w.word) out.push(w);
        });
      });
    }
    return out;
  }
  function byWord() {
    const map = new Map();
    flat().forEach((w) => map.set(norm(w.word), w));
    return map;
  }
  function infoFor(word, map) {
    const key = norm(word);
    const found = (map || byWord()).get(key);
    if (found) return found;
    const slug = key.replace(/[^a-z0-9]+/g, '-');
    return { word: key, fa: '', def_en: '', example_en: '', example_fa: '',
             img: 'kids/words/' + slug + '.webp' };
  }
  function learnedWords() {
    const map = byWord();
    const s = load();
    return Object.keys(s.words)
      .filter((w) => s.words[w].right > 0)
      .sort((a, b) => (s.words[b].last || 0) - (s.words[a].last || 0))
      .map((w) => infoFor(w, map));
  }
  function weakList() {
    const map = byWord();
    const s = load();
    return Object.keys(s.words)
      .filter((w) => s.words[w].weak)
      .sort((a, b) => (s.words[b].last || 0) - (s.words[a].last || 0))
      .map((w) => Object.assign({ wrong: s.words[w].wrong || 0, right: s.words[w].right || 0 }, infoFor(w, map)));
  }
  function dailyList() {
    const s = load();
    const tk = todayKey();
    const map = byWord();
    if (s.review.date === tk && Array.isArray(s.review.words) && s.review.words.length) {
      const kept = s.review.words.map((w) => map.get(norm(w))).filter(Boolean);
      if (kept.length) return kept;
    }
    const picked = [];
    const has = (w) => picked.some((p) => norm(p.word) === norm(w));
    weakList().forEach((w) => { if (picked.length < 5 && !has(w.word)) picked.push(w); });
    if (picked.length < 5) {
      Object.keys(s.words)
        .filter((w) => s.words[w].wrong > 0)
        .sort((a, b) => (s.words[b].last || 0) - (s.words[a].last || 0))
        .forEach((w) => {
          const info = map.get(w);
          if (picked.length < 5 && info && !has(info.word)) picked.push(info);
        });
    }
    if (picked.length < 5) {
      Object.keys(s.words)
        .sort((a, b) => (s.words[b].last || 0) - (s.words[a].last || 0))
        .forEach((w) => {
          const info = map.get(w);
          if (picked.length < 5 && info && !has(info.word)) picked.push(info);
        });
    }
    if (picked.length < 5) {
      const all = flat();
      const seed = tk.split('').reduce((n, ch) => n + ch.charCodeAt(0), 0);
      const dayWords = all.slice().sort((a, b) => {
        const ka = (a.word.charCodeAt(0) * 31 + seed) % 97;
        const kb = (b.word.charCodeAt(0) * 31 + seed) % 97;
        return ka - kb;
      });
      for (const info of dayWords) {
        if (picked.length >= 5) break;
        if (!has(info.word)) picked.push(info);
      }
    }
    const final = picked.slice(0, 5);
    s.review = { date: tk, words: final.map((w) => w.word) };
    save();
    return final;
  }
  function minutes() {
    const s = load();
    let today = Math.round((s.days[todayKey()] || 0) / 60);
    let total = Math.round((s.totalSeconds || 0) / 60);
    try {
      if (typeof Study !== 'undefined' && Study && Study.stats) {
        const st = Study.stats() || {};
        today = Math.max(today, Math.round((st.today || 0) / 60));
        total = Math.max(total, Math.round((st.total || 0) / 60));
      }
    } catch (e) { /* study not loaded */ }
    return { today, total, days: s.days };
  }
  /* ---- missions, badges and the weekly view --------------------------- */
  function dayKeys(n) {
    const out = [];
    for (let i = n - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      out.push(keyOf(d));
    }
    return out;
  }
  function streak() {
    const s = load();
    const keys = Object.keys(s.days).filter((k) => (s.days[k] || 0) > 0).sort();
    let best = 0;
    let run = 0;
    let prev = '';
    keys.forEach((k) => {
      const day = new Date(k + 'T00:00:00');
      if (prev) {
        const gap = Math.round((day - new Date(prev + 'T00:00:00')) / 86400000);
        run = gap === 1 ? run + 1 : 1;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prev = k;
    });
    return best;
  }
  function countLearned(s) {
    return Object.keys(s.words || {}).filter((w) => (s.words[w].right || 0) > 0).length;
  }
  function missions() {
    const s = load();
    const tk = todayKey();
    const a = s.acts[tk] || {};
    const right = a.right || 0;
    const stories = a.stories || 0;
    const mins = Math.round((s.days[tk] || 0) / 60);
    return [
      { id: 'words', icon: '🗣️', title: '۵ واژه را درست بگو', now: right, goal: 5, done: right >= 5 },
      { id: 'story', icon: '📖', title: 'یک داستان بساز', now: stories, goal: 1, done: stories >= 1 },
      { id: 'time', icon: '⏱️', title: '۱۰ دقیقه بازی کن', now: mins, goal: 10, done: mins >= 10 },
    ];
  }
  const BADGES = [
    { id: 'first', icon: '🎉', title: 'اولین واژه', goal: (s) => countLearned(s) >= 1 },
    { id: 'ten', icon: '🌱', title: '۱۰ واژه', goal: (s) => countLearned(s) >= 10 },
    { id: 'twentyfive', icon: '🌟', title: '۲۵ واژه', goal: (s) => countLearned(s) >= 25 },
    { id: 'fifty', icon: '🏆', title: '۵۰ واژه', goal: (s) => countLearned(s) >= 50 },
    { id: 'story', icon: '📖', title: 'اولین داستان', goal: (s) => (s.stories || 0) >= 1 },
    { id: 'stories5', icon: '📚', title: '۵ داستان', goal: (s) => (s.stories || 0) >= 5 },
    { id: 'tenmin', icon: '⏱️', title: '۱۰ دقیقه بازی', goal: (s) => (s.totalSeconds || 0) >= 600 },
    { id: 'streak3', icon: '🔥', title: '۳ روز پشت سر هم', goal: () => streak() >= 3 },
  ];
  function badges() {
    const s = load();
    let changed = false;
    const out = BADGES.map((b) => {
      let owned = !!s.badges[b.id];
      if (!owned) {
        let ok = false;
        try { ok = !!b.goal(s); } catch (e) { ok = false; }
        if (ok) { s.badges[b.id] = Date.now(); owned = true; changed = true; }
      }
      return { id: b.id, icon: b.icon, title: b.title, owned };
    });
    if (changed) save();
    return out;
  }
  function checkBadges() { return badges().filter((b) => b.owned); }
  function week() {
    const s = load();
    const keys = dayKeys(7);
    const cutoff = Date.now() - 7 * 86400000;
    let seconds = 0;
    let right = 0;
    let wrong = 0;
    const days = keys.map((k, i) => {
      const sec = s.days[k] || 0;
      seconds += sec;
      const a = s.acts[k] || {};
      const d = new Date(k + 'T00:00:00');
      let label = '';
      try { label = new Intl.DateTimeFormat('fa-IR', { weekday: 'short' }).format(d); }
      catch (e) { label = String(i + 1); }
      return { key: k, label, minutes: Math.round(sec / 60), words: a.words || 0 };
    });
    let learnedWeek = 0;
    Object.keys(s.words || {}).forEach((w) => {
      const e = s.words[w];
      if ((e.right || 0) > 0 && (e.last || 0) >= cutoff) learnedWeek += 1;
      right += e.right || 0;
      wrong += e.wrong || 0;
    });
    return {
      days, minutes: Math.round(seconds / 60), activeDays: days.filter((d) => d.minutes > 0).length,
      learnedWeek, learnedTotal: countLearned(s), weak: weakList().length,
      right, wrong, accuracy: (right + wrong) ? Math.round((right / (right + wrong)) * 100) : 0,
      stories: s.stories || 0, streak: streak(),
    };
  }

  let refreshHook = null;
  function onRefresh(fn) { refreshHook = fn; }
  function refreshOpen() {
    try { if (refreshHook) refreshHook(); } catch (e) { /* panel closed */ }
  }
  startTicker();
  return { load, record, dailyList, weakList, learnedWords, minutes, infoFor, byWord,
           flat, todayKey, onRefresh, refreshOpen, norm, addStory, missions, badges,
           checkBadges, week, streak };
})();
window.KidsProgress = KidsProgress;

const KidsTools = (() => {
  const $ = (id) => document.getElementById(id);
  const faNum = (n) => String(n == null ? 0 : n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  function ensureData() {
    return new Promise((resolve) => {
      if (typeof Kids === 'undefined' || !Kids || !Kids.load) { resolve(null); return; }
      const ready = () => {
        const d = Kids.data && Kids.data();
        if (d) { resolve(d); return; }
        try {
          Promise.resolve(Kids.load()).then((loaded) => resolve(loaded || null)).catch(() => resolve(null));
        } catch (e) { resolve(null); }
      };
      ready();
    });
  }
  function speakWord(word) {
    try {
      if (typeof KidsVoice !== 'undefined' && KidsVoice.play) { KidsVoice.play(word); return; }
      if (typeof Speech !== 'undefined' && Speech.speak) Speech.speak(word);
    } catch (e) { /* no voice */ }
  }
  function speakText(text) {
    try {
      if (typeof Speech !== 'undefined' && Speech.speak) Speech.speak(text);
    } catch (e) { /* no voice */ }
  }
  function cheer(host) {
    try { if (typeof Cheer !== 'undefined' && Cheer.from && host) Cheer.from(host); } catch (e) {}
    try { if (typeof Kids !== 'undefined' && Kids.kidCheer && host) Kids.kidCheer(host, 'آفرین!'); } catch (e) {}
  }
  function homeButton(label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'kcard kbtn khome-back';
    b.innerHTML = label || '🏠 بازگشت به خانه';
    b.onclick = () => {
      try {
        if (typeof Panels !== 'undefined' && Panels.set) {
          Panels.set('kpanel', true, typeof PANEL_ON_OPEN !== 'undefined' ? PANEL_ON_OPEN.kpanel : null);
        }
      } catch (e) { /* already home */ }
    };
    return b;
  }
  function loading(host, text) {
    host.innerHTML = '<div class="ktool-loading">' + esc(text || 'یک لحظه…') + '</div>';
  }
  function imgEl(info, cls) {
    const img = document.createElement('img');
    img.className = cls || 'ktool-pic';
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    const src = info.img || ('kids/words/' + slug(info.word) + '.webp');
    img.src = src;
    /* A small copy for the phone card, the 480px copy on a larger screen. */
    if (/^kids\/words\/[a-z0-9-]+\.webp$/.test(src)) {
      img.srcset = src.replace(/\.webp$/, '-sm.webp') + ' 200w, ' + src + ' 480w';
      img.sizes = '(max-width: 520px) 42vw, 200px';
    }
    img.onerror = () => {
      img.hidden = true;
      if (img.parentNode && !img.parentNode.querySelector('.ktool-noimg')) {
        const ph = document.createElement('span');
        ph.className = 'ktool-noimg';
        ph.textContent = '🖼️';
        img.parentNode.appendChild(ph);
      }
    };
    return img;
  }

  /* ---------------------------------------------------------------------- *
   * DAILY REVIEW — five words from the ones that were hard today
   * ---------------------------------------------------------------------- */
  const review = (() => {
    let list = [];
    let idx = 0;
    let done = 0;
    let host = null;

    function start() {
      host = $('krbody');
      if (!host) return;
      loading(host, 'مرور امروز را آماده می‌کنم…');
      ensureData().then(() => {
        list = KidsProgress.dailyList();
        idx = 0;
        done = 0;
        paint();
      });
    }
    function paint() {
      if (!host) return;
      host.textContent = '';
      if (!list.length || idx >= list.length) { summary(); return; }
      const info = list[idx];
      const wrap = document.createElement('div');
      wrap.className = 'krv-wrap';

      const top = document.createElement('div');
      top.className = 'krv-top';
      const count = document.createElement('span');
      count.className = 'krv-count';
      count.textContent = 'واژهٔ ' + faNum(idx + 1) + ' از ' + faNum(list.length);
      const dots = document.createElement('span');
      dots.className = 'krv-dots';
      list.forEach((_, i) => {
        const d = document.createElement('i');
        d.className = i < idx ? 'done' : (i === idx ? 'now' : '');
        dots.appendChild(d);
      });
      top.append(count, dots);

      const card = document.createElement('div');
      card.className = 'card krv-card';
      card.dir = 'rtl';

      const picWrap = document.createElement('div');
      picWrap.className = 'krv-picwrap';
      picWrap.appendChild(imgEl(info, 'krv-pic'));

      const word = document.createElement('div');
      word.className = 'krv-word';
      word.lang = 'en';
      word.dir = 'ltr';
      word.textContent = info.word;

      const say = document.createElement('button');
      say.type = 'button';
      say.className = 'kcard kbtn krv-say';
      say.innerHTML = '🔊 بشنو';
      say.onclick = () => speakWord(info.word);

      const fa = document.createElement('div');
      fa.className = 'krv-fa';
      fa.setAttribute('dir', 'rtl');
      fa.lang = 'fa';
      fa.textContent = info.fa || '';

      const reveal = document.createElement('button');
      reveal.type = 'button';
      reveal.className = 'kcard kbtn krv-reveal';
      reveal.innerHTML = '👀 معنی را نشان بده';
      reveal.onclick = () => {
        card.classList.toggle('show-fa');
        reveal.innerHTML = card.classList.contains('show-fa') ? '🙈 معنی را پنهان کن' : '👀 معنی را نشان بده';
      };

      const acts = document.createElement('div');
      acts.className = 'krv-acts';
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'kcard kbtn krv-ok';
      ok.innerHTML = '✅ بلدم';
      ok.onclick = () => {
        KidsProgress.record(info.word, true, true);
        done += 1;
        cheer(card);
        idx += 1;
        paint();
      };
      const hard = document.createElement('button');
      hard.type = 'button';
      hard.className = 'kcard kbtn krv-hard';
      hard.innerHTML = '🔁 سخت بود';
      hard.onclick = () => {
        KidsProgress.record(info.word, false);
        speakWord(info.word);
        idx += 1;
        paint();
      };
      acts.append(ok, hard);

      card.append(picWrap, word, say, reveal, fa, acts);
      wrap.append(top, card);
      host.appendChild(wrap);
    }
    function summary() {
      if (!host) return;
      host.textContent = '';
      const wrap = document.createElement('div');
      wrap.className = 'krv-wrap krv-summary';
      wrap.dir = 'rtl';
      const big = document.createElement('div');
      big.className = 'krv-big';
      big.textContent = done >= 3 ? '🌟' : '🌈';
      const h = document.createElement('h4');
      h.textContent = 'آفرین! مرور امروز تمام شد.';
      const p = document.createElement('p');
      p.textContent = 'از ' + faNum(list.length) + ' واژه، ' + faNum(done) + ' واژه را گفتی که بلدی. واژه‌های سخت را فردا دوباره می‌بینیم.';
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'kcard kbtn';
      again.innerHTML = '🔄 دوباره مرور کن';
      again.onclick = () => { start(); };
      const home = homeButton();
      wrap.append(big, h, p, again, home);
      host.appendChild(wrap);
      try { if (typeof Sparks !== 'undefined' && Sparks.at) Sparks.at(wrap, 18, '★'); } catch (e) {}
    }
    return { open: start };
  })();

  /* ---------------------------------------------------------------------- *
   * SENTENCE BUILDER — drag the kid words into order, Persian hint beside
   * ---------------------------------------------------------------------- */
  const sentence = (() => {
    let rounds = [];
    let round = 0;
    let tokens = [];
    let bank = [];
    let placed = [];
    let solved = false;
    let host = null;

    const normWord = (w) => String(w || '').toLowerCase().replace(/[.,!?;:"'’]+/g, '');

    /* Very short, very easy sentences, one per kid word. A young learner can
       hold three to five words in mind; the long example sentences from the
       word bank belong to the vocabulary card, not to this puzzle. */
    const SIMPLE = {
      book: ['This is my book.', 'این کتاب من است.'],
      pencil: ['I have a pencil.', 'من یک مداد دارم.'],
      teacher: ['She is my teacher.', 'او معلم من است.'],
      desk: ['The desk is clean.', 'میز تمیز است.'],
      bag: ['My bag is blue.', 'کیف من آبی است.'],
      class: ['This is our class.', 'این کلاس ما است.'],
      mother: ['I love my mother.', 'من مادرم را دوست دارم.'],
      father: ['My father is kind.', 'پدرم مهربان است.'],
      sister: ['My sister is happy.', 'خواهرم خوشحال است.'],
      brother: ['I play with my brother.', 'من با برادرم بازی می‌کنم.'],
      grandmother: ['My grandmother is very kind.', 'مادربزرگم خیلی مهربان است.'],
      cousin: ['My cousin is my friend.', 'پسرخاله‌ام دوست من است.'],
      cat: ['I have a cat.', 'من یک گربه دارم.'],
      dog: ['The dog can run.', 'سگ می‌تواند بدود.'],
      bird: ['The bird can fly.', 'پرنده می‌تواند پرواز کند.'],
      rabbit: ['The rabbit is white.', 'خرگوش سفید است.'],
      horse: ['The horse can run.', 'اسب می‌تواند بدود.'],
      fish: ['I see a fish.', 'من یک ماهی می‌بینم.'],
      apple: ['I eat an apple.', 'من یک سیب می‌خورم.'],
      bread: ['I like bread.', 'من نان دوست دارم.'],
      milk: ['I drink milk.', 'من شیر می‌نوشم.'],
      rice: ['We eat rice.', 'ما برنج می‌خوریم.'],
      egg: ['This egg is big.', 'این تخم‌مرغ بزرگ است.'],
      cake: ['The cake is sweet.', 'کیک شیرین است.'],
      ball: ['We play with a ball.', 'ما با توپ بازی می‌کنیم.'],
      game: ['This game is fun.', 'این بازی بامزه است.'],
      jump: ['I can jump.', 'من می‌توانم بپرم.'],
      run: ['I can run.', 'من می‌توانم بدوم.'],
      swim: ['I can swim.', 'من می‌توانم شنا کنم.'],
      ride: ['I can ride.', 'من می‌توانم سوار شوم.'],
      sun: ['The sun is hot.', 'خورشید گرم است.'],
      rain: ['The rain is cold.', 'باران سرد است.'],
      cloud: ['The cloud is white.', 'ابر سفید است.'],
      wind: ['The wind is cold.', 'باد سرد است.'],
      snow: ['The snow is white.', 'برف سفید است.'],
      star: ['The star is bright.', 'ستاره روشن است.'],
      tired: ['I am tired.', 'من خسته هستم.'],
      excited: ['I am excited.', 'من هیجان‌زده‌ام.'],
      scared: ['I am not scared.', 'من نمی‌ترسم.'],
      proud: ['I am proud.', 'من سرافرازم.'],
      calm: ['I feel calm.', 'من آرامم.'],
      lonely: ['The cat is lonely.', 'گربه تنهاست.'],
      tree: ['The tree is big.', 'درخت بزرگ است.'],
      flower: ['This flower is pink.', 'این گل صورتی است.'],
      leaf: ['The leaf is green.', 'برگ سبز است.'],
      river: ['The river is blue.', 'رود آبی است.'],
      mountain: ['The mountain is high.', 'کوه بلند است.'],
      grass: ['The grass is green.', 'چمن سبز است.'],
      head: ['Touch your head.', 'به سرت دست بزن.'],
      hand: ['This is my hand.', 'این دست من است.'],
      eye: ['I see with my eye.', 'من با چشمم می‌بینم.'],
      ear: ['I hear with my ear.', 'من با گوشم می‌شنوم.'],
      mouth: ['I eat with my mouth.', 'من با دهانم می‌خورم.'],
      tooth: ['This is my tooth.', 'این دندان من است.'],
      shirt: ['My shirt is red.', 'پیراهنم قرمز است.'],
      shoes: ['My shoes are new.', 'کفش‌هایم نو هستند.'],
      hat: ['I have a hat.', 'من یک کلاه دارم.'],
      socks: ['My socks are warm.', 'جوراب‌هایم گرم هستند.'],
      coat: ['I wear a coat.', 'من پالتو می‌پوشم.'],
      dress: ['She has a dress.', 'او یک پیراهن دارد.'],
      room: ['This is my room.', 'این اتاق من است.'],
      door: ['The door is open.', 'در باز است.'],
      window: ['The window is big.', 'پنجره بزرگ است.'],
      bed: ['My bed is soft.', 'تخت من نرم است.'],
      chair: ['The chair is small.', 'صندلی کوچک است.'],
      kitchen: ['This is the kitchen.', 'این آشپزخانه است.'],
      moon: ['The moon is bright.', 'ماه روشن است.'],
      planet: ['Earth is a planet.', 'زمین یک سیاره است.'],
      rocket: ['The rocket is fast.', 'موشک سریع است.'],
      astronaut: ['I am an astronaut.', 'من یک فضانورد هستم.'],
      spaceship: ['The spaceship is big.', 'سفینه بزرگ است.'],
      telescope: ['This is a telescope.', 'این یک تلسکوپ است.'],
      computer: ['This is a computer.', 'این یک کامپیوتر است.'],
      phone: ['My phone is small.', 'تلفن من کوچک است.'],
      tablet: ['I have a tablet.', 'من یک تبلت دارم.'],
      screen: ['Look at the screen.', 'به صفحه نگاه کن.'],
      button: ['Push the red button.', 'دکمهٔ قرمز را فشار بده.'],
      robot: ['The robot can walk.', 'ربات می‌تواند راه برود.'],
      shop: ['The shop is open.', 'مغازه باز است.'],
      park: ['We play in the park.', 'ما در پارک بازی می‌کنیم.'],
      library: ['This is the library.', 'این کتابخانه است.'],
      hospital: ['This is a hospital.', 'این بیمارستان است.'],
      bus: ['The bus is big.', 'اتوبوس بزرگ است.'],
      street: ['The street is long.', 'خیابان طولانی است.'],
      big: ['The ball is big.', 'توپ بزرگ است.'],
      small: ['The cat is small.', 'گربه کوچک است.'],
      happy: ['I am happy.', 'من خوشحال هستم.'],
      sad: ['The cat is sad.', 'گربه غمگین است.'],
      hot: ['The milk is hot.', 'شیر داغ است.'],
      cold: ['The water is cold.', 'آب سرد است.'],
    };

    function pickRounds() {
      const all = KidsProgress.flat();
      const pool = [];
      const seen = new Set();
      all.forEach((w) => {
        const key = normWord(w.word);
        const s = SIMPLE[key];
        if (!s || seen.has(key)) return;
        seen.add(key);
        pool.push(Object.assign({}, w, { sentence: s[0], sentenceFa: s[1] }));
      });
      if (!pool.length) return [];
      const shuffled = pool.slice().sort(() => Math.random() - 0.5);
      return shuffled.slice(0, Math.min(5, shuffled.length));
    }
    function shuffleTokens(original) {
      const copy = original.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = copy[i]; copy[i] = copy[j]; copy[j] = t;
      }
      const same = copy.every((t, i) => t.i === original[i].i);
      if (same && copy.length > 1) {
        const t = copy[0]; copy[0] = copy[1]; copy[1] = t;
      }
      return copy;
    }
    function start() {
      host = $('sbbody');
      if (!host) return;
      loading(host, 'جمله‌ساز را آماده می‌کنم…');
      ensureData().then(() => {
        rounds = pickRounds();
        round = 0;
        if (!rounds.length) {
          host.innerHTML = '<div class="ktool-loading">واژه‌ای برای جمله‌سازی پیدا نشد.</div>';
          return;
        }
        beginRound();
      });
    }
    function beginRound() {
      solved = false;
      const info = rounds[round];
      const parts = String(info.sentence || '').trim().split(/\s+/);
      tokens = parts.map((text, i) => ({ text, i }));
      bank = shuffleTokens(tokens);
      placed = [];
      paint(info);
    }
    function paint(info) {
      if (!host) return;
      host.textContent = '';
      const wrap = document.createElement('div');
      wrap.className = 'ksb-wrap';
      wrap.dir = 'rtl';

      const head = document.createElement('div');
      head.className = 'ksb-head';
      const count = document.createElement('span');
      count.className = 'ksb-count';
      count.textContent = 'جملهٔ ' + faNum(round + 1) + ' از ' + faNum(rounds.length);
      const dots = document.createElement('span');
      dots.className = 'krv-dots';
      rounds.forEach((_, i) => {
        const d = document.createElement('i');
        d.className = i < round ? 'done' : (i === round ? 'now' : '');
        dots.appendChild(d);
      });
      head.append(count, dots);

      const hint = document.createElement('div');
      hint.className = 'ksb-hint';
      const hintTitle = document.createElement('b');
      hintTitle.textContent = '💡 راهنما به فارسی: ';
      const hintText = document.createElement('span');
      hintText.textContent = info.sentenceFa || info.fa || '';
      hint.append(hintTitle, hintText);

      const wordRow = document.createElement('div');
      wordRow.className = 'ksb-wordrow';
      wordRow.dir = 'ltr';
      wordRow.append(imgEl(info, 'ksb-pic'));
      const word = document.createElement('b');
      word.className = 'ksb-word';
      word.textContent = info.word;
      const fa = document.createElement('span');
      fa.className = 'ksb-fa';
      fa.lang = 'fa';
      fa.textContent = info.fa || '';
      const say = document.createElement('button');
      say.type = 'button';
      say.className = 'kcard kbtn ksb-say';
      say.textContent = '🔊';
      say.setAttribute('aria-label', 'بشنو');
      say.onclick = () => speakWord(info.word);
      wordRow.append(word, fa, say);

      const slots = document.createElement('div');
      slots.className = 'ksb-slots';
      slots.dir = 'ltr';
      slots.setAttribute('aria-label', 'جای واژه‌ها');
      if (!placed.length) {
        const ghost = document.createElement('span');
        ghost.className = 'ksb-ghost';
        ghost.textContent = 'واژه‌ها را اینجا بگذار';
        slots.appendChild(ghost);
      }
      placed.forEach((tok, pos) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ksb-chip ksb-placed';
        chip.textContent = tok.text;
        chip.title = 'بردار';
        chip.onclick = () => {
          if (solved) return;
          placed.splice(pos, 1);
          bank.push(tok);
          paint(info);
        };
        slots.appendChild(chip);
      });
      slots.ondragover = (e) => { e.preventDefault(); slots.classList.add('over'); };
      slots.ondragleave = () => slots.classList.remove('over');
      slots.ondrop = (e) => {
        e.preventDefault();
        slots.classList.remove('over');
        if (solved) return;
        const id = Number(e.dataTransfer.getData('text/plain'));
        place(id, info);
      };
      slots.onclick = (e) => {
        if (e.target === slots && placed.length) {
          const last = placed.pop();
          bank.push(last);
          paint(info);
        }
      };

      const tray = document.createElement('div');
      tray.className = 'ksb-bank';
      tray.dir = 'ltr';
      bank.forEach((tok) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ksb-chip';
        chip.textContent = tok.text;
        chip.draggable = !solved;
        chip.ondragstart = (e) => {
          try { e.dataTransfer.setData('text/plain', String(tok.i)); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
        };
        chip.onclick = () => { if (!solved) place(tok.i, info); };
        tray.appendChild(chip);
      });

      const acts = document.createElement('div');
      acts.className = 'ksb-acts';
      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'kcard kbtn ksb-check';
      check.innerHTML = '✅ بررسی';
      check.onclick = () => checkAnswer(info, slots);
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'kcard kbtn ksb-clear';
      clear.innerHTML = '🧹 پاک کن';
      clear.onclick = () => {
        if (solved) return;
        bank = bank.concat(placed);
        placed = [];
        paint(info);
      };
      const help = document.createElement('button');
      help.type = 'button';
      help.className = 'kcard kbtn ksb-help';
      help.innerHTML = '💡 یک واژه';
      help.onclick = () => {
        if (solved) return;
        const nextIndex = placed.length;
        if (nextIndex >= tokens.length) return;
        const want = tokens[nextIndex];
        const at = bank.findIndex((t) => t.i === want.i);
        if (at >= 0) {
          bank.splice(at, 1);
          placed.push(want);
          paint(info);
        }
      };
      acts.append(check, clear, help);

      const note = document.createElement('div');
      note.className = 'ksb-note';
      note.setAttribute('aria-live', 'polite');
      if (solved) {
        note.textContent = '🎉 آفرین! جمله درست شد: ' + info.sentence;
        const next = document.createElement('button');
        next.type = 'button';
        next.className = 'kcard kbtn ksb-next';
        next.innerHTML = round + 1 >= rounds.length ? '🏁 پایان' : '➡ جملهٔ بعدی';
        next.onclick = () => {
          if (round + 1 >= rounds.length) { finish(); return; }
          round += 1;
          beginRound();
        };
        acts.appendChild(next);
      }

      wrap.append(head, hint, wordRow, slots, tray, acts, note);
      host.appendChild(wrap);
      if (solved) {
        speakText(info.sentence);
        try { if (typeof Sparks !== 'undefined' && Sparks.at) Sparks.at(wrap, 14, '★'); } catch (e) {}
      }
    }
    function place(id, info) {
      if (solved) return;
      const at = bank.findIndex((t) => t.i === id);
      if (at < 0) return;
      const tok = bank.splice(at, 1)[0];
      placed.push(tok);
      paint(info);
    }
    function checkAnswer(info, slots) {
      if (solved) return;
      if (placed.length !== tokens.length) {
        const note = host && host.querySelector('.ksb-note');
        if (note) note.textContent = 'هنوز همهٔ واژه‌ها را نگذاشته‌ای. آرام باش و بقیه را بگذار.';
        try { if (slots) slots.classList.add('shake'); setTimeout(() => slots.classList.remove('shake'), 500); } catch (e) {}
        return;
      }
      const mine = placed.map((t) => normWord(t.text)).join(' ');
      const want = tokens.map((t) => normWord(t.text)).join(' ');
      if (mine === want) {
        solved = true;
        KidsProgress.record(info.word, true, true);
        cheer(host);
        paint(info);
      } else {
        KidsProgress.record(info.word, false);
        const note = host && host.querySelector('.ksb-note');
        if (note) note.textContent = 'نزدیک بود! واژه‌ها را جابه‌جا کن و دوباره امتحان کن. راهنما را بخوان.';
        try {
          if (slots) {
            slots.classList.add('shake');
            setTimeout(() => slots.classList.remove('shake'), 500);
          }
          if (typeof Cheer !== 'undefined' && Cheer.no) Cheer.no(host);
        } catch (e) {}
      }
    }
    function finish() {
      if (!host) return;
      host.textContent = '';
      const wrap = document.createElement('div');
      wrap.className = 'ksb-wrap krv-summary';
      wrap.dir = 'rtl';
      const big = document.createElement('div');
      big.className = 'krv-big';
      big.textContent = '🏆';
      const h = document.createElement('h4');
      h.textContent = 'آفرین! پنج جمله ساختی.';
      const p = document.createElement('p');
      p.textContent = 'هر بار که جمله می‌سازی، واژه‌ها بهتر در ذهنت می‌مانند.';
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'kcard kbtn';
      again.innerHTML = '🔄 پنج جملهٔ دیگر';
      again.onclick = () => start();
      wrap.append(big, h, p, again, homeButton());
      host.appendChild(wrap);
    }
    return { open: start, SIMPLE };
  })();

  /* ---------------------------------------------------------------------- *
   * STORY MAKER — a short story built only from words the child learned
   * ---------------------------------------------------------------------- */
  const story = (() => {
    let pages = [];
    let idx = 0;
    let host = null;

    function start() {
      host = $('ksbody');
      if (!host) return;
      loading(host, 'داستان را آماده می‌کنم…');
      ensureData().then(() => {
        const map = (sentence && sentence.SIMPLE) || {};
        const pool = [];
        const seen = new Set();
        KidsProgress.learnedWords().forEach((w) => {
          const key = String(w.word || '').toLowerCase().trim();
          const s = map[key];
          if (!s || seen.has(key)) return;
          seen.add(key);
          pool.push(Object.assign({}, w, { sentence: s[0], sentenceFa: s[1] }));
        });
        if (pool.length < 3) { empty(); return; }
        const picked = pool.slice().sort(() => Math.random() - 0.5)
          .slice(0, Math.min(4, pool.length));
        pages = picked;
        idx = 0;
        try { KidsProgress.addStory(); } catch (e) { /* private */ }
        paint();
      });
    }
    function empty() {
      if (!host) return;
      host.textContent = '';
      const wrap = document.createElement('div');
      wrap.className = 'kstory-wrap kstory-empty';
      wrap.dir = 'rtl';
      const big = document.createElement('div');
      big.className = 'kstory-big';
      big.textContent = '📖';
      const h = document.createElement('h4');
      h.textContent = 'اول چند واژه یاد بگیر!';
      const p = document.createElement('p');
      p.textContent = 'وقتی دست‌کم سه واژه را درست بگویی، داستان‌ساز از همان واژه‌ها یک داستان کوتاه برایت می‌سازد.';
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'kcard kbtn kstory-go';
      go.innerHTML = '🎨 برو به واژه‌ها';
      go.onclick = () => { try { Panels.set('vpanel', true, PANEL_ON_OPEN.vpanel); } catch (e) {} };
      wrap.append(big, h, p, go, homeButton());
      host.appendChild(wrap);
    }
    function paint() {
      if (!host) return;
      host.textContent = '';
      const info = pages[idx];
      if (!info) return;
      const wrap = document.createElement('div');
      wrap.className = 'kstory-wrap';
      wrap.dir = 'rtl';

      const head = document.createElement('div');
      head.className = 'kstory-head';
      const count = document.createElement('span');
      count.className = 'kstory-count';
      count.textContent = 'صفحهٔ ' + faNum(idx + 1) + ' از ' + faNum(pages.length);
      const dots = document.createElement('span');
      dots.className = 'krv-dots';
      pages.forEach((_, i) => {
        const d = document.createElement('i');
        d.className = i < idx ? 'done' : (i === idx ? 'now' : '');
        dots.appendChild(d);
      });
      head.append(count, dots);

      const card = document.createElement('article');
      card.className = 'card kstory-card';
      card.appendChild(imgEl(info, 'kstory-pic'));
      const en = document.createElement('p');
      en.className = 'kstory-en';
      en.lang = 'en';
      en.dir = 'ltr';
      en.textContent = info.sentence || '';
      const fa = document.createElement('p');
      fa.className = 'kstory-fa';
      fa.lang = 'fa';
      fa.dir = 'rtl';
      fa.textContent = info.sentenceFa || info.fa || '';
      const row = document.createElement('div');
      row.className = 'kstory-row';
      const word = document.createElement('span');
      word.className = 'kstory-word';
      word.innerHTML = '<b lang="en" dir="ltr">' + esc(info.word) + '</b><i>' + esc(info.fa || '') + '</i>';
      const hear = document.createElement('button');
      hear.type = 'button';
      hear.className = 'kcard kbtn kstory-say';
      hear.innerHTML = '🔊 بشنو';
      hear.onclick = () => speakText(info.sentence || info.word);
      row.append(word, hear);
      card.append(en, fa, row);

      const acts = document.createElement('div');
      acts.className = 'kstory-acts';
      if (idx > 0) {
        const prev = document.createElement('button');
        prev.type = 'button';
        prev.className = 'kcard kbtn kstory-prev';
        prev.innerHTML = '⬅ قبلی';
        prev.onclick = () => { idx -= 1; paint(); };
        acts.appendChild(prev);
      }
      if (idx < pages.length - 1) {
        const next = document.createElement('button');
        next.type = 'button';
        next.className = 'kcard kbtn kstory-next';
        next.innerHTML = 'بعدی ➡';
        next.onclick = () => { idx += 1; paint(); };
        acts.appendChild(next);
      } else {
        const all = document.createElement('button');
        all.type = 'button';
        all.className = 'kcard kbtn kstory-all';
        all.innerHTML = '🔊 همهٔ داستان را بشنو';
        all.onclick = () => speakText(pages.map((p) => p.sentence || p.word).join(' '));
        const again = document.createElement('button');
        again.type = 'button';
        again.className = 'kcard kbtn kstory-again';
        again.innerHTML = '📖 داستان تازه';
        again.onclick = () => start();
        acts.append(all, again);
      }

      const note = document.createElement('p');
      note.className = 'kstory-note';
      note.textContent = idx === pages.length - 1
        ? '🎉 پایان داستان! این داستان فقط از واژه‌هایی بود که یاد گرفته‌ای.'
        : 'این داستان فقط از واژه‌هایی است که یاد گرفته‌ای.';

      wrap.append(head, card, acts, note, homeButton());
      host.appendChild(wrap);
    }
    return { open: start };
  })();

  /* ---------------------------------------------------------------------- *
   * SAY THE WORD — record the child's voice and play it back, no red marks
   * ---------------------------------------------------------------------- */
  const say = (() => {
    let host = null;
    let stream = null;
    let recorder = null;
    let chunks = [];
    let blobUrl = '';
    let timer = null;
    let current = null;
    let cleanupBound = false;

    function cleanup() {
      if (timer) { clearTimeout(timer); timer = null; }
      try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (e) {}
      try {
        if (stream) stream.getTracks().forEach((t) => t.stop());
      } catch (e) {}
      stream = null;
      recorder = null;
      if (blobUrl) {
        try { URL.revokeObjectURL(blobUrl); } catch (e) {}
        blobUrl = '';
      }
    }
    function pickWord() {
      const all = KidsProgress.flat();
      if (!all.length) return null;
      return all[Math.floor(Math.random() * all.length)];
    }
    function start(word) {
      host = $('ksaybody');
      if (!host) return;
      if (!cleanupBound && typeof Panels !== 'undefined' && Panels.onClose) {
        try { Panels.onClose('ksaypanel', cleanup); cleanupBound = true; } catch (e) {}
      }
      cleanup();
      loading(host, 'یک واژه برای گفتن آماده می‌کنم…');
      ensureData().then(() => {
        current = word || pickWord();
        paint();
      });
    }
    function nextWord() {
      cleanup();
      const all = KidsProgress.flat();
      if (!all.length) return;
      const cur = current && current.word;
      let pick = all[Math.floor(Math.random() * all.length)];
      if (all.length > 1) {
        let guard = 0;
        while (pick.word === cur && guard < 8) { pick = all[Math.floor(Math.random() * all.length)]; guard += 1; }
      }
      current = pick;
      paint();
    }
    function paint() {
      if (!host || !current) return;
      host.textContent = '';
      const info = current;
      const wrap = document.createElement('div');
      wrap.className = 'ksay-wrap';
      wrap.dir = 'rtl';

      const head = document.createElement('div');
      head.className = 'ksay-head';
      head.innerHTML = '<b>بگو و بشنو 🎙️</b><span>آرام و با صدای خودت بگو. هیچ اشتباهی وجود ندارد!</span>';

      const card = document.createElement('div');
      card.className = 'card ksay-card';
      card.append(imgEl(info, 'ksay-pic'));
      const word = document.createElement('div');
      word.className = 'ksay-word';
      word.lang = 'en';
      word.dir = 'ltr';
      word.textContent = info.word;
      const fa = document.createElement('div');
      fa.className = 'ksay-fa';
      fa.lang = 'fa';
      fa.textContent = info.fa || '';

      const wordBtn = document.createElement('button');
      wordBtn.type = 'button';
      wordBtn.className = 'kcard kbtn ksay-hear';
      wordBtn.innerHTML = '🔊 اول بشنو';
      wordBtn.onclick = () => speakWord(info.word);

      const recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = 'kcard kbtn ksay-rec';
      recBtn.innerHTML = '🎙️ حالا تو بگو';
      recBtn.onclick = () => toggleRecord(recBtn, wrap);

      const status = document.createElement('div');
      status.className = 'ksay-status';
      status.setAttribute('aria-live', 'polite');
      status.textContent = 'دکمه را بزن، واژه را بگو، بعد دوباره بزن تا صدایت را بشنوی.';

      const playRow = document.createElement('div');
      playRow.className = 'ksay-playrow';

      const acts = document.createElement('div');
      acts.className = 'ksay-acts';
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'kcard kbtn ksay-next';
      next.innerHTML = '➡ واژهٔ بعدی';
      next.onclick = () => nextWord();
      acts.appendChild(next);

      card.append(word, fa, wordBtn, recBtn, status, playRow, acts);
      wrap.append(head, card, homeButton());
      host.appendChild(wrap);

      wrap.__recBtn = recBtn;
      wrap.__status = status;
      wrap.__playRow = playRow;
    }
    function toggleRecord(btn, wrap) {
      if (recorder && recorder.state === 'recording') {
        try { recorder.stop(); } catch (e) {}
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        wrap.__status.textContent = 'این دستگاه اجازهٔ ضبط صدا را به برنامه نمی‌دهد. اشکالی ندارد! 🔊 را بزن، گوش کن و با صدای بلند تکرار کن.';
        speakWord(current.word);
        return;
      }
      navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => {
        stream = s;
        chunks = [];
        let rec = null;
        try {
          rec = new MediaRecorder(s);
          recorder = rec;
        } catch (e) {
          wrap.__status.textContent = 'ضبط صدا در این مرورگر ممکن نشد. 🔊 را بزن و با صدای بلند تکرار کن.';
          cleanup();
          return;
        }
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = () => {
          if (timer) { clearTimeout(timer); timer = null; }
          try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
          stream = null;
          if (recorder !== rec) { try { rec.stop(); } catch (e) {} return; }
          recorder = null;
          if (!chunks.length) {
            wrap.__status.textContent = 'صدایی ضبط نشد. اشکالی ندارد، دوباره امتحان کن.';
            btn.innerHTML = '🎙️ دوباره بگو';
            btn.classList.remove('recording');
            return;
          }
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          if (blobUrl) { try { URL.revokeObjectURL(blobUrl); } catch (e) {} }
          blobUrl = URL.createObjectURL(blob);
          if (current) KidsProgress.record(current.word, true, false);
          wrap.__status.textContent = '👏 آفرین! حالا صدای خودت را گوش کن.';
          wrap.__playRow.textContent = '';
          const play = document.createElement('button');
          play.type = 'button';
          play.className = 'kcard kbtn ksay-play';
          play.innerHTML = '▶️ صدای خودت را بشنو';
          play.onclick = () => {
            try {
              const a = new Audio(blobUrl);
              a.play().catch(() => {});
            } catch (e) {}
          };
          const retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'kcard kbtn ksay-retry';
          retry.innerHTML = '🔁 دوباره بگو';
          retry.onclick = () => {
            wrap.__playRow.textContent = '';
            btn.innerHTML = '🎙️ حالا تو بگو';
            btn.classList.remove('recording');
            wrap.__status.textContent = 'گوش کن، نفس بگیر و دوباره با صدای خودت بگو.';
          };
          wrap.__playRow.append(play, retry);
          btn.innerHTML = '🎙️ دوباره ضبط کن';
          btn.classList.remove('recording');
        };
        rec.start();
        btn.classList.add('recording');
        btn.innerHTML = '⏹ تمام شد';
        wrap.__status.textContent = '🎙️ ضبط می‌کنم… واژه را بگو.';
        timer = setTimeout(() => {
          if (rec.state === 'recording') { try { rec.stop(); } catch (e) {} }
        }, 6000);
      }).catch(() => {
        cleanup();
        wrap.__status.textContent = 'اجازهٔ میکروفون داده نشد. اشکالی ندارد! 🔊 را بزن، گوش کن و با صدای بلند تکرار کن.';
        speakWord(current.word);
      });
    }
    return { open: start };
  })();

  /* ---------------------------------------------------------------------- *
   * PARENT REPORT — a short, plain Persian view of the child's progress
   * ---------------------------------------------------------------------- */
  const parent = (() => {
    function printCertificate(data) {
      const old = document.getElementById('kcertprint');
      if (old) old.remove();
      const layer = document.createElement('div');
      layer.id = 'kcertprint';
      layer.setAttribute('role', 'dialog');
      layer.setAttribute('aria-modal', 'true');
      layer.setAttribute('aria-label', 'گواهی پیشرفت هفتگی');
      let dateText = '';
      try {
        dateText = new Intl.DateTimeFormat('fa-IR', {
          day: 'numeric', month: 'long', year: 'numeric',
        }).format(new Date());
      } catch (e) { dateText = ''; }
      layer.innerHTML =
        '<div class="kcert">' +
          '<div class="kcert-top"><span class="kcert-fox" aria-hidden="true">🦊</span>' +
            '<span class="kcert-brand">Fluentify Kids · فلوئنتی‌فای کودکان</span></div>' +
          '<div class="kcert-stars" aria-hidden="true">⭐</div>' +
          '<h2>گواهی پیشرفت هفتگی</h2>' +
          '<p class="kcert-p">این گواهی به <b>' + esc(data.name || 'کودک عزیز') + '</b> داده می‌شود</p>' +
          '<p class="kcert-p">برای یاد گرفتن <b>' + faNum(data.learnedWeek) + '</b> واژه در این هفته ' +
            'و بازی کردن <b>' + faNum(data.minutes) + '</b> دقیقه!</p>' +
          '<div class="kcert-grid">' +
            '<div><b>' + faNum(data.learnedTotal) + '</b><span>واژهٔ یادگرفته</span></div>' +
            '<div><b>' + faNum(data.streak) + '</b><span>روز پشت سر هم</span></div>' +
            '<div><b>' + faNum(data.stories) + '</b><span>داستان ساخته</span></div>' +
          '</div>' +
          '<div class="kcert-foot"><span>' + esc(dateText) + '</span>' +
            '<span class="kcert-sign">دوست تو، روباه 🦊</span></div>' +
        '</div>' +
        '<div class="kcert-bar">' +
          '<button type="button" class="kcard kbtn kcert-print">🖨️ چاپ / ذخیرهٔ PDF</button>' +
          '<button type="button" class="kcard kbtn kcert-close">بستن</button>' +
        '</div>';
      document.body.appendChild(layer);
      layer.querySelector('.kcert-close').onclick = () => layer.remove();
      layer.querySelector('.kcert-print').onclick = () => { try { window.print(); } catch (e) {} };
    }

    function open() {
      const host = $('kpbody');
      if (!host) return;
      loading(host, 'گزارش را آماده می‌کنم…');
      ensureData().then(() => {
        const learned = KidsProgress.learnedWords();
        const weak = KidsProgress.weakList();
        const wk = KidsProgress.week();
        const account = (typeof Auth !== 'undefined' && Auth.profile) ? Auth.profile() : null;
        const name = account && account.name ? String(account.name) : '';
        host.textContent = '';
        const wrap = document.createElement('div');
        wrap.className = 'kpar-wrap';
        wrap.dir = 'rtl';

        const title = document.createElement('div');
        title.className = 'kpar-head';
        const titleText = document.createElement('div');
        titleText.innerHTML = '<h4>گزارش هفتگی پیشرفت کودک</h4><p>یک نگاه ساده به هفتهٔ گذشته: زمان تمرین، واژه‌های یادگرفته‌شده و واژه‌هایی که به مرور نیاز دارند.</p>';
        const certBtn = document.createElement('button');
        certBtn.type = 'button';
        certBtn.className = 'kcard kbtn kpar-certbtn';
        certBtn.innerHTML = '🖨️ چاپ گواهی';
        certBtn.onclick = () => printCertificate(Object.assign({ name }, wk));
        title.append(titleText, certBtn);

        const stats = document.createElement('div');
        stats.className = 'kpar-stats';
        const tile = (icon, label, value, cls) => {
          const d = document.createElement('div');
          d.className = 'card kpar-stat ' + (cls || '');
          d.innerHTML = '<span aria-hidden="true">' + icon + '</span><b>' + faNum(value) + '</b><i>' + esc(label) + '</i>';
          return d;
        };
        stats.append(
          tile('⏱️', 'دقیقه‌های این هفته', wk.minutes, 'sun'),
          tile('📅', 'روزهای فعال', wk.activeDays, 'purple'),
          tile('🌱', 'واژهٔ این هفته', wk.learnedWeek, 'ok'),
          tile('💪', 'واژهٔ نیازمند تمرین', weak.length, 'warn'),
          tile('🎯', 'درست‌گویی', wk.accuracy, 'ok')
        );

        /* Seven bars: one for each day of the past week. A day with no time
           still keeps its small base so the row reads as a week. */
        const chart = document.createElement('div');
        chart.className = 'card kpar-chart';
        const ch = document.createElement('h5');
        ch.textContent = '📊 تمرین هفته';
        const bars = document.createElement('div');
        bars.className = 'kpar-bars';
        const maxMin = Math.max(1, ...wk.days.map((d) => d.minutes));
        wk.days.forEach((d) => {
          const col = document.createElement('div');
          col.className = 'kpar-barcol';
          const num = document.createElement('b');
          num.textContent = d.minutes ? faNum(d.minutes) : '';
          const bar = document.createElement('i');
          bar.style.height = Math.max(6, Math.round((d.minutes / maxMin) * 56)) + 'px';
          bar.className = d.minutes ? 'on' : '';
          const label = document.createElement('span');
          label.textContent = d.label;
          col.append(num, bar, label);
          bars.appendChild(col);
        });
        chart.append(ch, bars);

        const weakBox = document.createElement('div');
        weakBox.className = 'card kpar-section';
        const wh = document.createElement('h5');
        wh.textContent = '💪 واژه‌های سخت (برای مرور روزانه)';
        weakBox.appendChild(wh);
        if (!weak.length) {
          const empty = document.createElement('p');
          empty.className = 'kpar-empty';
          empty.textContent = 'هنوز واژهٔ سختی ثبت نشده است. آفرین!';
          weakBox.appendChild(empty);
        } else {
          const ul = document.createElement('div');
          ul.className = 'kpar-words';
          weak.slice(0, 12).forEach((w) => {
            const row = document.createElement('div');
            row.className = 'kpar-word';
            row.append(imgEl(w, 'kpar-pic'));
            const info = document.createElement('span');
            info.className = 'kpar-info';
            info.innerHTML = '<b lang="en" dir="ltr">' + esc(w.word) + '</b><i>' + esc(w.fa || '') + '</i>' +
              '<em>اشتباه: ' + faNum(w.wrong || 0) + ' بار</em>';
            const play = document.createElement('button');
            play.type = 'button';
            play.className = 'kcard kbtn kpar-say';
            play.textContent = '🔊';
            play.setAttribute('aria-label', 'بشنو');
            play.onclick = () => speakWord(w.word);
            row.append(info, play);
            ul.appendChild(row);
          });
          weakBox.appendChild(ul);
        }

        const learnedBox = document.createElement('div');
        learnedBox.className = 'card kpar-section';
        const lh = document.createElement('h5');
        lh.textContent = '🌱 آخرین واژه‌های یادگرفته‌شده';
        learnedBox.appendChild(lh);
        if (!learned.length) {
          const empty = document.createElement('p');
          empty.className = 'kpar-empty';
          empty.textContent = 'وقتی کودک واژه‌ای را درست بگوید، اینجا نمایش داده می‌شود.';
          learnedBox.appendChild(empty);
        } else {
          const ul = document.createElement('div');
          ul.className = 'kpar-words';
          learned.slice(0, 12).forEach((w) => {
            const row = document.createElement('div');
            row.className = 'kpar-word';
            row.append(imgEl(w, 'kpar-pic'));
            const info = document.createElement('span');
            info.className = 'kpar-info';
            info.innerHTML = '<b lang="en" dir="ltr">' + esc(w.word) + '</b><i>' + esc(w.fa || '') + '</i>';
            ul.appendChild(row);
          });
          learnedBox.appendChild(ul);
        }

        const certCard = document.createElement('div');
        certCard.className = 'card kpar-section kpar-certcard';
        certCard.innerHTML = '<h5>🏅 گواهی هفتگی</h5>' +
          '<p class="kpar-empty">برای این هفته یک گواهی آماده است. آن را چاپ کن یا به صورت PDF ذخیره کن.</p>';
        const bigCert = document.createElement('button');
        bigCert.type = 'button';
        bigCert.className = 'kcard kbtn kpar-certbtn';
        bigCert.innerHTML = '🖨️ دیدن و چاپ گواهی';
        bigCert.onclick = () => printCertificate(Object.assign({ name }, wk));
        certCard.appendChild(bigCert);

        const note = document.createElement('p');
        note.className = 'kpar-note';
        note.textContent = 'این گزارش فقط روی همین دستگاه ذخیره می‌شود و هیچ جای دیگری فرستاده نمی‌شود.';

        wrap.append(title, stats, chart, weakBox, learnedBox, certCard, note);
        host.appendChild(wrap);
      });
    }
    return { open };
  })();

  KidsProgress.onRefresh(() => {
    try {
      const p = $('kppanel');
      if (p && p.classList.contains('open') && $('kpbody') && $('kpbody').children.length) {
        // do not redraw mid-review; only refresh the parent report if it is
        // the section the grown-up is looking at right now
      }
    } catch (e) {}
  });

  return { progress: KidsProgress, review, sentence, say, parent, story };
})();
window.KidsTools = KidsTools;
