/* ==========================================================================
   THE CROSSWORD
   A picture crossword built for a child who reads Persian faster than
   English. Seven stages, twenty-six words, all of them the app's own
   vocabulary - and every one of them hardcoded here, because the app is also
   an APK with no server: a fetch would leave the game empty on a phone.

   The rules it follows, in the order a child meets them:
     - every clue is an emoji, then an English sentence, then its Farsi
     - the letter being typed is chosen, not guessed: a tap on a cell picks
       the word, a second tap flips between across and down
     - a word that is right turns green on its own, so there is nothing to
       submit and nothing to be wrong at
     - a hint costs a star, so help is always available and never free
     - progress is a stage id in localStorage, the same way the rest of the
       kids app remembers things
   ========================================================================== */
const CW_DATA = [{"id":"animals","en":"Animal Friends","fa":"دوستان حیوان","e":"🐾","stages":[{"t":"Animal Friends 1","rows":5,"cols":5,"cells":["0:1:B","0:2:I","0:3:R","0:4:D","1:1:E","2:1:A","2:3:B","3:0:T","3:1:R","3:2:E","3:3:E","4:3:E"],"entries":[{"a":"BIRD","r":0,"c":1,"d":"across","n":1,"e":"🐦","q":"It has wings and can fly","f":"بال دارد و می‌تواند پرواز کند"},{"a":"BEAR","r":0,"c":1,"d":"down","n":1,"e":"🐻","q":"A big brown animal with fur","f":"حیوان بزرگ قهوه‌ای و پشمالو"},{"a":"TREE","r":3,"c":0,"d":"across","n":3,"e":"🌳","q":"It is tall and has green leaves","f":"بلند است و برگ‌های سبز دارد"},{"a":"BEE","r":2,"c":3,"d":"down","n":2,"e":"🐝","q":"A tiny insect that makes honey","f":"حشرهٔ کوچکی که عسل می‌سازد"}]},{"t":"Animal Friends 2","rows":4,"cols":4,"cells":["0:1:F","0:2:O","0:3:X","1:1:R","2:0:D","2:1:O","2:2:G","3:1:G"],"entries":[{"a":"DOG","r":2,"c":0,"d":"across","n":2,"e":"🐶","q":"A pet that says woof","f":"حیوان خانگی که واق واق می‌کند"},{"a":"FROG","r":0,"c":1,"d":"down","n":1,"e":"🐸","q":"A green animal that jumps","f":"حیوان سبزی که می‌پرد"},{"a":"FOX","r":0,"c":1,"d":"across","n":1,"e":"🦊","q":"A clever orange animal","f":"حیوان نارنجی و باهوش"}]},{"t":"Animal Friends 3","rows":5,"cols":4,"cells":["0:0:R","1:0:A","1:1:N","1:2:T","2:0:I","2:2:R","3:0:N","3:2:E","4:1:B","4:2:E","4:3:E"],"entries":[{"a":"ANT","r":1,"c":0,"d":"across","n":2,"e":"🐜","q":"A very small insect that works hard","f":"حشرهٔ خیلی ریز و سخت‌کوش"},{"a":"RAIN","r":0,"c":0,"d":"down","n":1,"e":"🌧️","q":"Water falling from the sky","f":"آبی که از آسمان می‌آید"},{"a":"TREE","r":1,"c":2,"d":"down","n":3,"e":"🌳","q":"It is tall and has green leaves","f":"بلند است و برگ‌های سبز دارد"},{"a":"BEE","r":4,"c":1,"d":"across","n":4,"e":"🐝","q":"A tiny insect that makes honey","f":"حشرهٔ کوچکی که عسل می‌سازد"}]}]},{"id":"food","en":"Yummy Food","fa":"خوراکی خوشمزه","e":"🍎","stages":[{"t":"Yummy Food 1","rows":5,"cols":5,"cells":["0:1:C","0:2:A","0:3:K","0:4:E","1:2:P","1:4:G","2:2:P","2:4:G","3:0:M","3:1:I","3:2:L","3:3:K","4:2:E"],"entries":[{"a":"CAKE","r":0,"c":1,"d":"across","n":1,"e":"🍰","q":"Sweet food for a birthday","f":"شیرینی تولد"},{"a":"EGG","r":0,"c":4,"d":"down","n":3,"e":"🥚","q":"A hen gives us this","f":"مرغ این را به ما می‌دهد"},{"a":"APPLE","r":0,"c":2,"d":"down","n":2,"e":"🍎","q":"A red fruit you can eat","f":"میوهٔ سرخی که می‌خوریم"},{"a":"MILK","r":3,"c":0,"d":"across","n":4,"e":"🥛","q":"A white drink from a cow","f":"نوشیدنی سفید از گاو"}]},{"t":"Yummy Food 2","rows":5,"cols":4,"cells":["0:0:B","1:0:R","1:1:I","1:2:C","1:3:E","2:0:E","2:2:U","3:0:A","3:2:P","4:0:D"],"entries":[{"a":"RICE","r":1,"c":0,"d":"across","n":2,"e":"🍚","q":"Small white grains we cook","f":"دانه‌های سفید که می‌پزیم"},{"a":"BREAD","r":0,"c":0,"d":"down","n":1,"e":"🍞","q":"We eat it for breakfast","f":"صبحانه با آن می‌خوریم"},{"a":"CUP","r":1,"c":2,"d":"down","n":3,"e":"🥤","q":"You drink from it","f":"از آن می‌نوشیم"}]}]},{"id":"home","en":"My Day","fa":"روز من","e":"🏠","stages":[{"t":"My Day 1","rows":5,"cols":6,"cells":["0:3:B","0:4:A","0:5:G","1:3:O","2:1:P","2:3:O","3:0:D","3:1:E","3:2:S","3:3:K","4:1:N"],"entries":[{"a":"DESK","r":3,"c":0,"d":"across","n":3,"e":"🪑","q":"You sit at it to write","f":"پشت آن می‌نشینیم و می‌نویسیم"},{"a":"PEN","r":2,"c":1,"d":"down","n":2,"e":"🖊️","q":"You write with it","f":"با آن می‌نویسیم"},{"a":"BOOK","r":0,"c":3,"d":"down","n":1,"e":"📖","q":"You read it","f":"آن را می‌خوانیم"},{"a":"BAG","r":0,"c":3,"d":"across","n":1,"e":"🎒","q":"You carry your books in it","f":"کتاب‌هایمان را در آن می‌گذاریم"}]},{"t":"My Day 2","rows":6,"cols":6,"cells":["0:3:D","1:2:M","1:3:O","1:4:O","1:5:N","2:3:O","3:0:S","3:1:T","3:2:A","3:3:R","4:0:U","5:0:N"],"entries":[{"a":"MOON","r":1,"c":2,"d":"across","n":2,"e":"🌙","q":"It shines at night","f":"شب‌ها می‌درخشد"},{"a":"DOOR","r":0,"c":3,"d":"down","n":1,"e":"🚪","q":"You open it to go in","f":"برای وارد شدن بازش می‌کنیم"},{"a":"STAR","r":3,"c":0,"d":"across","n":3,"e":"⭐","q":"It shines in the night sky","f":"در آسمان شب می‌درخشد"},{"a":"SUN","r":3,"c":0,"d":"down","n":3,"e":"☀️","q":"It gives us light in the day","f":"روزها به ما نور می‌دهد"}]}]}];

const Crossword = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  /* One key, one shape: { done: { "world/2": stars } }. Nothing else is kept,
     so a cleared browser loses the ticks and nothing else. */
  const KEY = 'fluentify.kids.crossword';
  let store = { done: {}, seen: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && raw.done && typeof raw.done === 'object') store.done = raw.done;
    /* which worlds the child has already been shown how to play in: the
       walkthrough is a first visit, not a toll booth before every stage */
    if (raw && raw.seen && typeof raw.seen === 'object') store.seen = raw.seen;
  } catch (e) { /* private mode: play without memory */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };

  let view = null;   /* the open stage, or null on the shelf */
  let msg = { text: '', tone: '' };

  const world = (id) => CW_DATA.find((w) => w.id === id);
  const solved = (wid, si) => !!store.done[wid + '/' + si];
  const starsOf = (wid, si) => store.done[wid + '/' + si] || 0;
  const cellKey = (r, c) => r + ':' + c;
  const splitKey = (k) => k.split(':').map(Number);

  /* The cells an entry runs through, in reading order. */
  function cellsOf(e) {
    const out = [];
    for (let i = 0; i < e.a.length; i++) {
      out.push(e.d === 'across' ? cellKey(e.r, e.c + i) : cellKey(e.r + i, e.c));
    }
    return out;
  }

  function makeView(wid, si) {
    const st = world(wid).stages[si];
    const cells = {};
    st.cells.forEach((s) => {
      const p = s.split(':');
      cells[p[0] + ':' + p[1]] = { a: p[2], v: '', n: 0 };
    });
    st.entries.forEach((e) => {
      const k = cellKey(e.r, e.c);
      if (cells[k] && !cells[k].n) cells[k].n = e.n;
    });
    const first = st.entries[0];
    return {
      /* A stage that has been cleared before opens as a fresh board, not as a
         finished one: the store keeps the stars, and a child who taps back into
         their favourite puzzle should get to play it again, not a trophy over an
         empty grid. */
      wid, si, st, cells, hints: 0, done: false,
      best: starsOf(wid, si), cheered: {},
      /* mood drives the fox: idle, happy, oops or win - never a fifth state */
      mood: 'idle', lastKey: '', peek: false,
      /* the walkthrough is three cards; index 3 means it is done with */
      ob: store.seen[wid] ? 3 : 0,
      sel: { r: first.r, c: first.c }, dir: first.d, entry: first,
    };
  }

  function entriesAt(r, c) {
    const k = cellKey(r, c);
    return view.st.entries.filter((e) => cellsOf(e).indexOf(k) >= 0);
  }

  /* A tap chooses the cell; a second tap on the same cell turns the corner
     between the across word and the down word that cross there. */
  function pick(r, c) {
    const here = entriesAt(r, c);
    if (!here.length) return;
    view.lastKey = '';
    const again = view.sel.r === r && view.sel.c === c;
    let dir = view.dir;
    if (again && here.length > 1) dir = dir === 'across' ? 'down' : 'across';
    const e = here.find((x) => x.d === dir) || here[0];
    view.sel = { r, c };
    view.dir = e.d;
    view.entry = e;
    msg = { text: '', tone: '' };
    render();
  }

  function advance() {
    const keys = cellsOf(view.entry);
    const i = keys.indexOf(cellKey(view.sel.r, view.sel.c));
    if (i >= 0 && i < keys.length - 1) {
      const p = splitKey(keys[i + 1]);
      view.sel = { r: p[0], c: p[1] };
    }
  }

  function type(ch) {
    if (!view || view.done) return;
    const k = cellKey(view.sel.r, view.sel.c);
    if (!view.cells[k]) return;
    view.cells[k].v = ch;
    view.lastKey = k;
    advance();
    render();
    settle();
  }

  function erase() {
    if (!view || view.done) return;
    const k = cellKey(view.sel.r, view.sel.c);
    if (view.cells[k] && view.cells[k].v) {
      view.cells[k].v = '';
    } else {
      const keys = cellsOf(view.entry);
      const i = keys.indexOf(k);
      if (i > 0) {
        const p = splitKey(keys[i - 1]);
        view.sel = { r: p[0], c: p[1] };
        view.cells[keys[i - 1]].v = '';
      }
    }
    render();
  }

  function wordDone(e) {
    return cellsOf(e).every((k) => view.cells[k] && view.cells[k].v === view.cells[k].a);
  }

  function settle() {
    /* a word that just landed gets its own small burst, thrown from the clue
       card it was solved against, and the fox stretches tall about it */
    let landed = false;
    view.st.entries.forEach((e) => {
      const id = e.n + e.d;
      if (!wordDone(e) || view.cheered[id]) return;
      view.cheered[id] = 1;
      landed = true;
      Cheer.from(document.querySelector('#cwbody .cw-clue'));
    });
    if (landed) view.mood = 'happy';
    if (!view.st.entries.every(wordDone)) {
      /* the word in hand is full but not right: say so in both languages,
         quietly, and let the child change a letter. The fox squashes - it is
         disappointed with the board, never with the child - and the letters
         that were typed all stay exactly where they were. */
      const full = cellsOf(view.entry).every((k) => view.cells[k].v) && !wordDone(view.entry);
      if (full && !landed) {
        view.mood = 'oops';
        /* one soft "not this one" per attempt: settle() also runs on hints and
           repaints, and a buzz per repaint would nag instead of help */
        const sig = cellsOf(view.entry).map((k) => view.cells[k].v).join('');
        if (view.buzzed !== sig) {
          view.buzzed = sig;
          Cheer.no(document.querySelector('#cwbody .cw-clue'));
        }
      }
      else if (!landed) view.mood = 'idle';
      msg = full ? { text: 'این کلمه هنوز درست نیست — not quite, try one letter', tone: 'bad' }
                 : { text: '', tone: '' };
      render();
      return;
    }
    view.done = true;
    view.mood = 'win';
    const stars = Math.max(1, 3 - view.hints);
    const key = view.wid + '/' + view.si;
    if (!store.done[key] || store.done[key] < stars) store.done[key] = stars;
    save();
    render();
    /* the board is taller than a phone, so the celebration would otherwise
       happen below the fold: bring the card the child just earned into view */
    const trophy = document.querySelector('.cw-done');
    const panel = $('cwpanel');
    if (trophy && panel) {
      /* measured against the panel rather than offsetTop, which is relative to
         the app shell and would overshoot. No smooth behaviour: the panel is a
         scroll container and Chrome ignores a smooth scroll set inside one. */
      const top = trophy.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
      panel.scrollTop = Math.max(0, top - 80);
      lastScroll = panel.scrollTop;
      Cheer.win(trophy);
    }
  }

  /* The word a child is about to be helped with. If the one in hand is already
     right, help moves on to the next word that still needs a letter, so that
     neither the bulb nor the peek card can ever be spent on nothing - a star is
     a real thing to a child. */
  function helpTarget() {
    const open = (e) => cellsOf(e).some((x) => view.cells[x].v !== view.cells[x].a);
    const here = view.entry;
    if (here && open(here)) return here;
    return view.st.entries.find((e) => !wordDone(e) && open(e)) || null;
  }

  /* A hint fills the first empty letter of the word in front of the child.
     It costs a star, which is said in Farsi on the button itself. */
  function hint() {
    if (!view || view.done) return;
    const target = helpTarget();
    if (!target) return;
    if (target !== view.entry) {
      view.entry = target;
      view.dir = target.d;
    }
    const keys = cellsOf(view.entry);
    /* an empty box first, then a box holding the wrong letter: a full word that
       is not the word still deserves one good letter */
    const k = keys.find((x) => !view.cells[x].v) ||
      keys.find((x) => view.cells[x].v !== view.cells[x].a);
    if (!k) return;
    view.cells[k].v = view.cells[k].a;
    view.hints += 1;
    view.mood = 'happy';
    view.lastKey = k;
    const p = splitKey(k);
    view.sel = { r: p[0], c: p[1] };
    msg = { text: 'یک حرف کمکت کرد! — one letter filled in', tone: 'good' };
    render();
    settle();
  }

  /* The strongest help the game has: the word itself, its picture and its
     meaning, on a card the child closes when they are ready. It costs the same
     one star as the bulb, because it does the same job with less guessing. */
  function peek() {
    if (!view || view.done) return;
    const target = helpTarget();
    if (!target) return;
    view.entry = target;
    view.dir = target.d;
    view.hints += 1;
    view.mood = 'happy';
    view.peek = true;
    msg = { text: 'این واژه است — این را بچین', tone: 'good' };
    render();
  }

  function clearWord() {
    if (!view || view.done) return;
    view.buzzed = '';
    cellsOf(view.entry).forEach((k) => { view.cells[k].v = ''; });
    const p = splitKey(cellsOf(view.entry)[0]);
    view.sel = { r: p[0], c: p[1] };
    msg = { text: '', tone: '' };
    render();
  }

  /* ---- the shelf ------------------------------------------------------- */
  function howTo() {
    return '<details class="cw-how"><summary>چطور بازی کنم؟</summary>' +
      '<ol dir="rtl" lang="fa">' +
      '<li>روی یک خانه بزن تا کلمه انتخاب شود؛ دفعهٔ دوم روی همان خانه، افقی و عمودی عوض می‌شود.</li>' +
      '<li>تصویر و معنی فارسی را ببین، بعد حروف انگلیسی را با صفحه‌کلید بنویس.</li>' +
      '<li>کلمه که درست شود سبز می‌شود؛ همهٔ کلمه‌ها سبز شوند، مرحله تمام است.</li>' +
      '<li>«یک حرف کمکم کن» یک ستاره می‌خواهد، پس اول خودت امتحان کن.</li>' +
      '</ol></details>';
  }

  function overview() {
    const stages = CW_DATA.reduce((n, w) => n + w.stages.length, 0);
    const done = CW_DATA.reduce((n, w) => n + w.stages.filter((s, i) => solved(w.id, i)).length, 0);
    let h = '<div class="cw-wrap">';
    h += '<div class="cw-hero"><img src="brand/kids-fox-face.svg" alt="" width="64" height="64">' +
      '<div><h4 dir="rtl" lang="fa">بیا جدول حل کنیم! 🧩</h4><p><bdi dir="rtl" lang="fa">به تصویر نگاه کن، فارسی را بخوان و کلمهٔ انگلیسی را بساز.</bdi>' +
      '<br><span class="cw-hero-en" dir="ltr">Look, read the Farsi, then build the English word.</span></p></div></div>';
    h += '<div class="cw-bar" style="justify-content:space-between">' +
      '<span class="cw-where"><b dir="rtl" lang="fa">یک دنیا انتخاب کن</b><small class="cw-where-en" dir="ltr">Choose a world</small>' +
      '<i>' + done + ' از ' + stages + ' مرحله انجام شده</i></span>' +
      '<span class="cw-stars">⭐ ' + Object.keys(store.done).length + '</span></div>';
    CW_DATA.forEach((w) => {
      h += '<div class="cw-world"><h4>' + w.e + ' <span dir="rtl" lang="fa">' + esc(w.fa) + '</span>' +
        ' <small dir="ltr">' + esc(w.en) + '</small></h4><div class="cw-stages">';
      w.stages.forEach((s, i) => {
        const isDone = solved(w.id, i);
        const locked = i > 0 && !solved(w.id, i - 1);
        h += '<button type="button" class="cw-stage' + (isDone ? ' done' : '') +
          '" data-act="play" data-w="' + w.id + '" data-s="' + i + '"' +
          (locked ? ' disabled aria-disabled="true"' : '') + '>' +
          (isDone ? '⭐' : (i + 1)) +
          '<small>' + (locked ? 'قفل' : (isDone ? 'تمام' : 'بازی')) + '</small></button>';
      });
      h += '</div></div>';
    });
    h += howTo();
    h += '</div>';
    return h;
  }

  /* ---- one stage ------------------------------------------------------- */

  /* The world drifting past the top of the stage: decoration, aria-hidden,
     stopped under reduced motion. It exists so the board has somewhere to be. */
  function scene() {
    const w = world(view.wid);
    let h = '<div class="cw-scene" aria-hidden="true">';
    if (w) h += '<b>' + w.e + ' ' + esc(w.fa) + '</b>';
    const bits = ['☁️', '✨', '⭐', '☁️', '🍃', '☁️'];
    bits.forEach((ch, i) => {
      h += '<i style="top:' + (4 + ((i * 11) % 26)) + 'px;animation-delay:' +
        (i * 1.6).toFixed(1) + 's;animation-duration:' + (9 + i * 2.2).toFixed(1) + 's">' + ch + '</i>';
    });
    return h + '</div>';
  }

  /* The fox says one thing at a time, in Persian first. It never repeats the
     clue - the clue card is right there - it only says what to do next. */
  function coachLine() {
    const e = view.entry;
    if (view.done) return {en: 'You did it!', fa: 'آفرین! حلش کردی.'};
    if (view.mood === 'happy') return {en: 'Yes! Keep going.', fa: 'آفرین! ادامه بده.'};
    if (view.mood === 'oops') return {en: 'Almost. One letter is different.', fa: 'نزدیک بود؛ یک حرف فرق دارد.'};
    if (view.hints > 0) return {en: 'I helped with a letter.', fa: 'یک حرف کمکت کردم.'};
    if (!e) return {en: 'Tap a picture to start.', fa: 'روی یک تصویر بزن تا شروع کنیم.'};
    return {en: 'Look at the picture, then tap ' + e.a.length + ' letters.', fa: 'تصویر را ببین، بعد ' + e.a.length + ' حرف را بزن.'};
  }

  function coach() {
    const line = coachLine();
    const mood = view.done ? ' win' : view.mood === 'happy' ? ' happy'
      : view.mood === 'oops' ? ' oops' : '';
    return '<div class="cw-coach"><span class="cw-fox' + mood + '" aria-hidden="true">' +
      '<img src="brand/kids-fox-face.svg" alt="" width="34" height="34" decoding="async"></span>' +
      '<span class="cw-say"><b class="cw-say-fa" dir="rtl" lang="fa">' + esc(line.fa) + '</b>' +
      '<span class="cw-say-en" dir="ltr">' + esc(line.en) + '</span></span></div>';
  }

  /* The walkthrough: three cards, shown once per world, each one a thing to do
     rather than a paragraph to read. It sits above the board, never over it -
     a child can start typing whenever they like. */
  const OB = [
    {e: '👀', en: 'Look at the picture in the clue card.', fa: 'به تصویر روی کارتِ راهنما نگاه کن.'},
    {e: '👆', en: 'Tap a box, then tap its letter.', fa: 'روی یک خانه بزن، بعد حرفش را بزن.'},
    {e: '💡', en: 'Stuck? One hint gives you a letter.', fa: 'گیر کردی؟ راهنما یک حرف را می‌گذارد.'},
  ];
  function onboard() {
    /* the walkthrough is for starting, not for celebrating: once the stage is
       won, the trophy is the only thing that should be asking for a tap */
    if (view.ob >= OB.length || view.done) return '';
    const step = OB[view.ob];
    let chips = '';
    OB.forEach((x, i) => {
      chips += '<span class="cw-ob' + (i === view.ob ? ' on' : i < view.ob ? ' done' : '') + '">' +
        x.e + ' ' + (i + 1) + '</span>';
    });
    return '<section class="cw-onboard" aria-label="How to play — چطور بازی کنم">' +
      '<div class="cw-onboard-steps">' + chips + '</div>' +
      '<p class="cw-onboard-fa" dir="rtl" lang="fa">' + step.e + ' ' + esc(step.fa) + '</p>' +
      '<p class="cw-onboard-en" dir="ltr">' + step.e + ' ' + esc(step.en) + '</p>' +
      '<div class="cw-onboard-acts">' +
        '<button type="button" class="cw-ob-btn" data-act="ob-next">' +
          (view.ob === OB.length - 1 ? 'شروع! 🚀' : 'بعدی ←') + '</button>' +
        '<button type="button" class="cw-ob-btn ghost" data-act="ob-skip">' +
          'رد کن</button>' +
      '</div></section>';
  }

  /* The words of the stage, each with its picture and its length: a child sees
     the whole set from the start, can tap the one they want, and watches the
     pictures turn green as the board fills. */
  function targets() {
    let h = '<div class="cw-targets" role="list">';
    view.st.entries.forEach((e, i) => {
      const done = wordDone(e);
      const now = view.entry === e;
      h += '<button type="button" role="listitem" class="cw-target' +
        (done ? ' done' : '') + (now && !done ? ' now' : '') +
        '" data-act="entry" data-i="' + i + '" aria-label="' +
        esc(e.e + ' ' + (e.d === 'across' ? 'across' : 'down') + ', ' + e.a.length + ' letters') + '">' +
        '<span class="cw-target-pic" aria-hidden="true">' + (done ? '✅' : e.e) + '</span>' +
        '<span class="cw-target-dots" aria-hidden="true">' +
        (done ? '' : '<i></i>'.repeat(e.a.length)) + '</span></button>';
    });
    return h + '</div>';
  }

  function board() {
    const st = view.st;
    let h = '<div class="cw-board' + (view.mood === 'oops' ? ' wrong' : '') +
      '" style="grid-template-columns:repeat(' + st.cols + ',var(--cw-cell))">';
    const on = cellsOf(view.entry);
    for (let r = 0; r < st.rows; r++) {
      for (let c = 0; c < st.cols; c++) {
        const k = cellKey(r, c);
        const cell = view.cells[k];
        if (!cell) { h += '<span class="cw-cell gap"></span>'; continue; }
        const cls = ['cw-cell'];
        if (on.indexOf(k) >= 0) cls.push('on');
        if (view.sel.r === r && view.sel.c === c) cls.push('cur');
        if (view.st.entries.some((e) => wordDone(e) && cellsOf(e).indexOf(k) >= 0)) cls.push('got');
        else if (cellsOf(view.entry).indexOf(k) >= 0 && cellsOf(view.entry).every((x) => view.cells[x].v)) cls.push('miss');
        /* only the letter that has just landed is wrapped: a pop on every
           cell on every keystroke would be noise, not juice */
        const popped = cell.v && view.lastKey === k ? '<span class="cw-in">' + cell.v + '</span>' : (cell.v || '');
        h += '<button type="button" class="' + cls.join(' ') + '" data-act="cell" data-r="' + r +
          '" data-c="' + c + '" aria-label="' + (cell.v || 'empty') + '">' +
          (cell.n ? '<b>' + cell.n + '</b>' : '') + popped + '</button>';
      }
    }
    return h + '</div>';
  }

  function clueCard() {
    const e = view.entry;
    const keys = cellsOf(e);
    const filled = keys.filter((k) => view.cells[k].v).length;
    return '<div class="cw-clue"><span class="cw-emoji" aria-hidden="true">' + e.e + '</span>' +
      '<span class="cw-cluetext"><span class="cw-fa" dir="rtl" lang="fa">' + esc(e.f) + '</span>' +
      '<span class="cw-en" dir="ltr">' + esc(e.q) + '</span>' +
      '<span class="cw-chip">' + (e.d === 'across' ? '⬅️ افقی' : '⬇️ عمودی') +
      ' · ' + e.a.length + ' حرف · ' + filled + '/' + e.a.length + '</span></span></div>';
  }

  function keysRow() {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    let h = '<div class="cw-keys">';
    letters.forEach((ch) => {
      h += '<button type="button" class="cw-key" data-act="key" data-k="' + ch + '">' + ch + '</button>';
    });
    h += '<button type="button" class="cw-key wide" data-act="del" aria-label="Delete — پاک کردن">⌫</button>';
    return h + '</div>';
  }

  function play() {
    const w = world(view.wid);
    let h = '<div class="cw-wrap">';
    h += '<div class="cw-bar"><button type="button" class="cw-back" data-act="back" aria-label="Back — بازگشت">←</button>' +
      '<span class="cw-where"><b dir="rtl" lang="fa">' + esc(w.fa) + ' · مرحلهٔ ' + (view.si + 1) + '</b>' +
      '<i class="cw-where-en">' + esc(view.st.t) + '</i></span>' +
      '<span class="cw-stars">⭐ ' + starsOf(view.wid, view.si) + '</span></div>';
    h += scene();
    h += coach();
    h += onboard();
    h += targets();
    h += board();
    h += clueCard();
    if (view.done) {
      h += '<div class="cw-done"><span class="cw-trophy">🏆</span><h4 dir="rtl" lang="fa">آفرین! حلش کردی! 🎉</h4>' +
        '<p dir="ltr">You did it!</p>' +
        '<span class="cw-stars">' + '⭐'.repeat(starsOf(view.wid, view.si)) + '</span>' +
        '<div class="cw-tools" style="width:100%">' +
        '<button type="button" class="cw-btn" data-act="back">همهٔ جدول‌ها</button>' +
        '<button type="button" class="cw-btn" data-act="next">مرحلهٔ بعد ←</button>' +
        '</div></div>';
    } else {
      h += '<div class="cw-tools">' +
        '<button type="button" class="cw-btn" data-act="hint">💡 یک حرف کمکم کن<small>۱ ستاره کم می‌شود</small></button>' +
        '<button type="button" class="cw-btn" data-act="peek">👀 نشانم بده<small>۱ ستاره کم می‌شود</small></button>' +
        '<button type="button" class="cw-btn ghost" data-act="clear">🧽 پاک کردن کلمه</button>' +
        '</div>';
      h += keysRow();
    }
    h += '<p class="cw-msg ' + msg.tone + '" role="status">' + esc(msg.text) + '</p>';
    h += howTo();
    if (view.peek) {
      const e = view.entry;
      h += '<div class="cw-peek" data-act="peek-close" role="dialog" aria-label="The word — واژه">' +
        '<div class="cw-peek-card">' +
          '<span class="cw-peek-pic" aria-hidden="true">' + e.e + '</span>' +
          '<span class="cw-peek-word" dir="ltr">' + e.a + '</span>' +
          '<span class="cw-peek-fa" dir="rtl" lang="fa">' + esc(e.f) + '</span>' +
          '<span class="cw-peek-hint" dir="rtl" lang="fa">برای بستن، هرجا بزن</span>' +
        '</div></div>';
    }
    return h + '</div>';
  }

  /* ---- the panel ------------------------------------------------------- */
  let lastScroll = 0;

  function render() {
    const box = $('cwbody');
    if (!box) return;
    box.innerHTML = view ? play() : overview();
    const panel = $('cwpanel');
    if (panel) panel.scrollTop = lastScroll;
  }

  function go(wid, si) {
    view = makeView(wid, si);
    msg = { text: '', tone: '' };
    lastScroll = 0;
    render();
    const panel = $('cwpanel');
    if (panel) panel.scrollTop = 0;
  }

  function back() {
    view = null;
    render();
    const panel = $('cwpanel');
    if (panel) panel.scrollTop = 0;
  }

  /* One listener for the whole panel: every control is a [data-act], so a
     re-render never leaves a dead button behind. */
  function onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || !$('cwbody').contains(el)) return;
    const act = el.getAttribute('data-act');
    if (act === 'play') { go(el.getAttribute('data-w'), Number(el.getAttribute('data-s'))); return; }
    if (act === 'back') { back(); return; }
    if (!view) return;
    if (act === 'ob-next') {
      view.ob += 1;
      if (view.ob >= OB.length) { store.seen[view.wid] = 1; save(); }
      render();
      return;
    }
    if (act === 'ob-skip') {
      view.ob = OB.length;
      store.seen[view.wid] = 1;
      save();
      render();
      return;
    }
    if (act === 'peek') { peek(); return; }
    if (act === 'peek-close') { view.peek = false; render(); return; }
    if (act === 'entry') {
      const e = view.st.entries[Number(el.getAttribute('data-i'))];
      if (!e) return;
      view.lastKey = '';
      view.sel = { r: e.r, c: e.c };
      view.dir = e.d;
      view.entry = e;
      msg = { text: '', tone: '' };
      render();
      return;
    }
    if (act === 'cell') { pick(Number(el.getAttribute('data-r')), Number(el.getAttribute('data-c'))); }
    else if (act === 'key') { type(el.getAttribute('data-k')); }
    else if (act === 'del') { erase(); }
    else if (act === 'hint') { hint(); }
    else if (act === 'clear') { clearWord(); }
    else if (act === 'next') {
      const w = world(view.wid);
      if (view.si + 1 < w.stages.length) go(view.wid, view.si + 1);
      else back();
    }
  }

  function onKey(ev) {
    if (!view || view.done) return;
    if (typeof Panels === 'undefined' || Panels.isOpen() !== 'cwpanel') return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (/^[a-zA-Z]$/.test(ev.key)) { ev.preventDefault(); type(ev.key.toUpperCase()); return; }
    if (ev.key === 'Backspace') { ev.preventDefault(); erase(); }
  }

  let wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    const box = $('cwbody');
    if (box) box.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    const panel = $('cwpanel');
    if (panel) panel.addEventListener('scroll', () => { lastScroll = panel.scrollTop; }, { passive: true });
  }

  /* Opening the section always lands on the shelf. Resuming a half-typed
     board silently would leave a child looking at a grid they did not ask
     for, and a stage is short enough that starting it again is no loss. */
  function open() {
    wire();
    view = null;
    msg = { text: '', tone: '' };
    render();
  }

  /* What Me shows without opening the game: how many stages are behind the
     child and how many stars they hold. Read from the same store the board
     writes, so the two can never drift. */
  function summary() {
    const keys = Object.keys(store.done);
    return {done: keys.length,
            stars: keys.reduce((sum, k) => sum + (Number(store.done[k]) || 0), 0)};
  }

  return { open, summary };
})();
