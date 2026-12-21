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
    if (!word || typeof Speech === 'undefined' || !Speech.speak) return;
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
      'font-size:17px;line-height:1.5';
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
