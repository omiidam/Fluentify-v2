/* ---- the sections ----
 * Every one is read here rather than on first open. The loader is on screen
 * anyway, so the reads are close to free where the user can see them, and a
 * panel that opens instantly is worth more than a boot that returns a few
 * hundred milliseconds sooner. Each step reports itself, so the bar counts
 * real work instead of animating a fixed fiction.
 *
 * The last two are the heavy ones and the ones that used to be deferred: the
 * word index is about 450 KB and feeds the chips in Sentences, the catalog
 * is about a megabyte and feeds the Listen tab. Deferring them saved time
 * nobody was waiting on and made those two sections feel broken.
 */
async function loadAllSections() {
  /* Home and Today are the first screen. Everything else is read after the
     loading screen is gone, one section at a time while the phone is idle:
     the boot ends at its floor time, not at the slowest network answer. */
  const first = [
    loadDaily,
    () => Stickers.load(),
  ];
  let done = 0;
  Boot.step(0, first.length);
  await Promise.all(first.map(async (run) => {
    try { await run(); } catch (e) { /* one thin section beats no app */ }
    Boot.step(++done, first.length);
  }));
}

/* The sections that are not the first screen. They are read after
   fluentify:boot-done, one at a time, in an idle slot, so a slow file never
   holds the loader and never blocks a tap. */
function loadLaterSections() {
  /* Every panel reads its own data when it opens. This list is only a warm
     cache for a page that has sat idle for a long time. BBC waits for its tab
     click; path and stories wait for their panels. */
  const later = [
    () => (typeof window.loadGrammar === 'function' ? window.loadGrammar() : Promise.resolve()),
    loadPhrases,
    loadListening,
    loadWordArch,
  ];
  const idle = (fn) => new Promise((resolve) => {
    const go = () => Promise.resolve().then(fn).catch(() => {}).finally(resolve);
    if ('requestIdleCallback' in window) requestIdleCallback(go, {timeout: 8000});
    else setTimeout(go, 1000);
  });
  later.reduce((chain, fn) => chain.then(() => idle(fn)), Promise.resolve())
    .then(() => {
      /* Home showed its fallback recommendation while these were absent. */
      try {
        const hp = document.getElementById('hpanel');
        if (window.Home && hp && hp.classList.contains('open')) window.Home.refresh(true);
      } catch (e) { /* Home is optional */ }
    });
}

let laterStarted = false;
function startLaterSections() {
  if (laterStarted) return;
  laterStarted = true;
  loadLaterSections();
}
/* A long idle delay. Opening a panel loads that panel at once instead. */
const LATER_IDLE_MS = 30000;
if (document.body.dataset.boot === 'done') setTimeout(startLaterSections, LATER_IDLE_MS);
else document.addEventListener('fluentify:boot-done', () => setTimeout(startLaterSections, LATER_IDLE_MS), {once: true});
/* A boot that never dispatches (an old build, a failed script) still gets
   the rest of the app after the ceiling. */
setTimeout(startLaterSections, LATER_IDLE_MS + 3000);

loadAllSections().finally(() => Boot.ready());

/* live-filter the vocabulary panel as you type */
document.getElementById('vsearch').addEventListener('input', (ev) => {
  window.__vFilter = ev.target.value;
  /* A child's Words panel re-runs its own list; the adult panel is untouched. */
  const vp = document.getElementById('vpanel');
  if (document.body.classList.contains('kids') && window.__kidsVocab && vp && !vp.hidden) {
    window.__kidsVocab();
    return;
  }
  if (window.AdultsUI && window.AdultsUI.vocab
      && window.AdultsUI.vocab.onSearch(ev.target.value)) return;
});
mountMic();
Stickers.mount();
Player.mount();
Motion.init();
Panels.init();
/* The hardware back button, on Android through Capacitor. Without a listener
   here the App plugin lets the WebView go back, and a single-page app has
   nowhere to go back to - so one press quit the app whatever was on screen.
   One press now closes the topmost layer and returns to the previous
   section, the way the Escape key closes a panel; only at the root, with
   nothing left to close, does the first press arm the exit and the second
   press within two seconds quit. Registered through the bridge's own
   addListener - the page loads no Capacitor bundle - and only on a native
   platform, so the web build is untouched. */
(function () {
  const cap = window.Capacitor;
  if (!cap || !(cap.isNativePlatform && cap.isNativePlatform())) return;
  const EXIT_WINDOW_MS = 2000;
  let armedAt = 0;
  let exiting = false;

  function exitApp() {
    if (exiting) return;
    exiting = true;
    try {
      if (cap.nativePromise) cap.nativePromise('App', 'exitApp', {}).catch(() => {});
      else if (cap.nativeCallback) cap.nativeCallback('App', 'exitApp', {}, () => {});
      else if (navigator.app && navigator.app.exitApp) navigator.app.exitApp();
    } catch (e) { /* the fallback below still leaves the page */ }
    /* Older bridges name the exit through the Cordova shim, not a plugin call. */
    try { if (navigator.app && navigator.app.exitApp) navigator.app.exitApp(); } catch (e) {}
  }

  /* Closes the top layer, if any. Returns true when a press was spent. */
  function closeTopLayer() {
    /* A word card collected in Word Quest sits over its panel. */
    const wqBack = document.querySelector('.wqcardsheet .wqback, .wqcardsheet .wqgo');
    if (wqBack) { wqBack.click(); return true; }
    /* The certificate sheet covers the whole screen. */
    const cert = document.getElementById('cert');
    if (cert && !cert.hidden) {
      if (window.Cert && window.Cert.close) window.Cert.close();
      else cert.hidden = true;
      return true;
    }
    /* A spelling suggestion pop-up over the composer. */
    if (document.querySelector('.spellpop')) {
      try { Spell.close(); } catch (e) { document.querySelector('.spellpop')?.remove(); }
      return true;
    }
    /* The sticker picker over the composer. */
    try {
      if (typeof Stickers !== 'undefined' && Stickers.open) { Stickers.close(); return true; }
    } catch (e) {}
    /* The practice drawer over the transcript. */
    try {
      if (typeof PracticeDrawer !== 'undefined' && PracticeDrawer.isOpen()) {
        PracticeDrawer.setOpen(false, true);
        return true;
      }
    } catch (e) {}
    /* The study-plan sheet floats over Home. */
    const plan = document.getElementById('hplan');
    if (plan && !plan.hidden && plan.classList.contains('on')) {
      const close = plan.querySelector('[data-plan="close"]');
      if (close) close.click();
      return true;
    }
    /* An open section returns to the previous one: closing it lands on Home
       through the shell, and Home itself returns to Chat. */
    const openId = Panels.isOpen();
    if (openId && openId !== 'hpanel') { Panels.set(openId, false); return true; }
    if (openId === 'hpanel') {
      if (window.Home && window.Home.openChat) window.Home.openChat();
      else Panels.set('hpanel', false);
      return true;
    }
    /* Nothing to close: a voice still speaking stops, instead of exiting. */
    try {
      let spoke = false;
      if (typeof Speech !== 'undefined' && Speech.playing) { Speech.stop(); spoke = true; }
      if (typeof Player !== 'undefined' && Player.stop && Player.playing) { Player.stop(); spoke = true; }
      if (spoke) return true;
    } catch (e) {}
    return false;
  }

  function onBack(data) {
    if (closeTopLayer()) { armedAt = 0; return; }
    /* A real WebView history step, when there is one, is the previous page. */
    if (data && data.canGoBack) { armedAt = 0; window.history.back(); return; }
    /* At the root now: first press warns, second press within the window quits. */
    const now = Date.now();
    if (now - armedAt <= EXIT_WINDOW_MS) { exitApp(); return; }
    armedAt = now;
    toast('Press back again to exit — برای خروج دوباره دکمه برگشت را بزنید', EXIT_WINDOW_MS);
  }

  if (cap.addListener) cap.addListener('App', 'backButton', onBack);
  else document.addEventListener('backbutton', () => onBack(null));
})();
/* A renderer that died takes the page with it; the reload says so in the URL
   and this puts the learner back in the section they were in. */
if (/[?&]recover=1\b/.test(location.search)) {
  setTimeout(() => { try { Panels.resume(); } catch (e) {} }, 60);
}
PanelSearch.attachAll();


Path.init();

/* clear conversation */
/* ---------- clear: button or typed ---------- */
function clearChat() {
  chat.innerHTML = '';
  history.length = 0;
  historyAt = -1;
  add(Kids.on() ? Kids.welcome() : WELCOME, 'bot');
  renderStarters();
  input.focus();
}

/* Typing "clear" (or the Persian equivalents) does exactly what the 🗑 button
   does. Without this the message was treated as a vocabulary lookup. */
const CLEAR_RE = new RegExp(
  '^\\s*(?:please\\s+|لطفا\\s*)?' +
  '(?:' +
    '(?:clear|reset|wipe|delete|erase)' +
    '(?:\\s+(?:the\\s+)?(?:chat|conversation|messages?|history|everything))?' +
    '|پاک\\s*کن(?:\\s*چت|\\s*گفتگو)?' +
    '|پاک\\s*کردن(?:\\s*چت|\\s*گفتگو)?' +
    '|حذف\\s*(?:پیام|چت|گفتگو)[\\u200c\\s\\S]*' +
    '|از\\s*اول\\s*بریم' +
    '|شروع\\s*مجدد' +
  ')' +
  '\\s*(?:please|لطفا|من\\s*فضلك)?\\s*[!.؟]*\\s*$', 'i');

function isClearCommand(text) {
  return CLEAR_RE.test((text || '').trim());
}

const clearBtn = document.getElementById('chatclear');
if (clearBtn) clearBtn.onclick = clearChat;

/* ---------- review list: saved words, drilled ---------------------------
   The deck - its store, its tabs and its rendering - is TypeScript now:
   web/app/src/review/. This is the only place it was ever defined, so there is
   no second copy to disagree with; window.Review is the bridge the word cards
   and the chat commands still call, installed by the bundle below.
   ========================================================================= */

/* ============================================================================
 * THE LIBRARY
 * Books → lessons → words. The catalog is books.json: one entry per book,
 * its lessons, and each lesson's words with a Persian meaning, an English
 * definition and sentences that use them. Nothing here is generated - what is
 * on screen is what the file says - so a definition can be corrected in one
 * place and the web page and the APK both follow.
 *
 * Every line declares its own direction, the way the chat does it: an English
 * definition in an ltr block, a Persian meaning in an rtl one. A single mixed
 * line would be laid out by its first strong character and turn the other
 * language around; that is exactly how the dictionary senses went wrong.
 * ==========================================================================*/
/* The book shelf was here: it is the TypeScript app's now
   (web/app/src/reading/Books.ts, mounted by reading/mount.ts, which keeps
   window.Books.load and the data/bookId/lesson fields). The shelf markup,
   the books.json shape and the panel hook above are unchanged. */

/* ---------- open a panel by typing its name ----------
   "open grammar section", "بخش شنیدن را باز کن" → the topbar panel slides
   open, exactly as if the button had been tapped. Navigation is not practice,
   so it costs no daily token. */
const SECTIONS = {
  vocabulary: {
    panel: 'vpanel', btn: 'vtoggle', en: 'Vocabulary', fa: 'واژگان', icon: '📚',
    kw: ['vocabulary', 'vocabularies', 'vocab', 'dictionary', 'glossary',
         'word bank', 'words bank', 'واژگان', 'واژه', 'کلمات', 'فرهنگ لغت', 'لغت'],
  },
  grammar: {
    panel: 'gpanel', btn: 'gtoggle', en: 'Grammar', fa: 'گرامر', icon: '📘',
    kw: ['grammar', 'grammer', 'دستور زبان', 'گرامر'],
  },
  analyser: {
    panel: 'npanel', btn: 'ntoggle', en: 'Sentence analyzer', fa: 'تحلیل جمله',
    icon: '🔬',
    kw: ['analyser', 'analyzer', 'analyse', 'sentence analyser', 'sentence analyzer',
         'parts of speech', 'تجزیه جمله', 'تحلیل جمله', 'تحلیل گرامری'],
  },
  sentences: {
    panel: 'fpanel', btn: 'ftoggle', en: 'Sentences', fa: 'جملات', icon: '💬',
    kw: ['sentences', 'sentence', 'phrases', 'phrase bank', 'useful sentences',
         'everyday sentences', 'جملات', 'جمله', 'عبارت', 'عبارات'],
  },
  listening: {
    panel: 'lpanel', btn: 'ltoggle', en: 'Listening', fa: 'گوش دادن', icon: '🎧',
    kw: ['listening', 'audio', 'voice',
         'گوش دادن', 'شنیدن', 'آواز', 'ضبط'],
  },
  books: {
    panel: 'bpanel', btn: 'btoggle', en: 'Books', fa: 'کتاب‌ها', icon: '📚',
    kw: ['books', 'book', 'library', '504', 'essential words', 'lesson', 'lessons',
         'کتاب', 'کتاب‌ها', 'کتابخانه', 'درس', 'دروس', '۵۰۴'],
  },
  reading: {
    panel: 'rdpanel', btn: 'rdtoggle', en: 'Reading', fa: 'خواندن', icon: '📖',
    // "reading strategy", "skim", "scan" and "inference" are what a learner
    // actually types, so the panel opens on the strategy rather than on an
    // empty list. The Persian words are the ones the lessons use.
    kw: ['reading', 'read', 'reading strategies', 'reading strategy',
         'comprehension', 'skim', 'skimming', 'scan', 'scanning', 'inference',
         'خواندن', 'مهارت خواندن', 'راهبرد خواندن',
         'درک مطلب', 'سرمه‌کشی', 'اسکن', 'استنتاج'],
  },
  stories: {
    panel: 'stpanel', btn: 'stoggle', en: 'Mini stories', fa: 'داستان‌ها', icon: '📚',
    // "story", "short story" and "داستان" are what a learner types; the panel
    // opens on the library rather than on the chat.
    kw: ['story', 'stories', 'short story', 'mini story', 'mini stories',
         'graded reader', 'graded readers', 'reading practice', 'fairy tale',
         'داستان', 'داستان کوتاه', 'داستان‌ها', 'قصه'],
  },
  review: {
    panel: 'rpanel', btn: 'rtoggle', en: 'Review', fa: 'مرور', icon: '⭐',
    kw: ['review', 'reviews', 'flashcards', 'flash cards', 'starred words',
         'saved words', 'my words', 'مرور', 'مرور کلمات', 'کارت های مرور',
         'واژه های ذخیره شده'],
  },
  /* The two panels about the learner were the only two a name could not open.
     Same contract as the rest: a bare "level" or "account" opens it, "open my
     account" opens it, and a question that merely mentions either goes to the
     tutor as before - the bare-word test below is what decides. */
  level: {
    panel: 'lvlpanel', btn: 'lvltoggle', en: 'Level check', fa: 'سنجش سطح', icon: '📊',
    kw: ['level', 'levels', 'level check', 'level test', 'cefr', 'my level',
         'سنجش سطح', 'آزمون سطح', 'تست سطح', 'سطح'],
  },
  account: {
    panel: 'acpanel', btn: 'actoggle', en: 'Account', fa: 'حساب', icon: '👤',
    kw: ['account', 'my account', 'sign in', 'signin', 'log in', 'login',
         'profile', 'حساب', 'حساب کاربری', 'پروفایل', 'ورود'],
  },
};

/* an explicit "do something" verb — anything else is treated as a question
   about the topic, which the bot should answer normally */
/* ============================================================================
 * OFFLINE GRAMMAR ANALYSER
 * A real tagger — winkNLP plus the English web model, 3.5 MB of JavaScript
 * bundled with the page and with the APK — runs the analysis here, on the
 * device. No server, no Python, no network, and no model download: the file
 * is served from /nlp/ on the web and sits next to index.html inside the
 * APK. It is fetched on the first request only, and the model itself is built
 * when it is first asked a question (~80 ms, once), so the sentence is handed
 * over after the browser has painted the "analyzing" bubble.
 * ==========================================================================*/
const NLP = (() => {
  /* Relative on purpose. On the web this is /nlp/fluentify-nlp.js; inside the
     APK the page is served from the appassets origin by the WebView asset
     loader, so the same relative path resolves to assets/www/nlp/ with no
     change to the WebView, no file access and no new permission. */
  const SRC = 'nlp/fluentify-nlp.js';
  let loading = null;

  function load() {
    if (window.FluentifyNLP) return Promise.resolve(window.FluentifyNLP);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = SRC;
      tag.async = true;
      tag.onload = () => (window.FluentifyNLP
        ? resolve(window.FluentifyNLP)
        : reject(new Error('the analyser file loaded but started nothing')));
      tag.onerror = () => reject(new Error('the analyser file is missing (' + SRC + ')'));
      document.head.appendChild(tag);
    });
    return loading;
  }

  async function analyze(sentence) {
    const api = await load();
    /* The first call builds the model. One yield, so the bubble that says the
       sentence is being analyzed is on screen before the main thread goes
       busy; after that the model is cached and a bounded sentence costs about
       a millisecond. */
    await new Promise((r) => setTimeout(r, 0));
    return api.analyze(sentence);
  }

  /* Which existing grammar lesson covers a structure the tagger found. These
     are the Knowledge Base's own phrases, so the chip lands on the lesson the
     learner already has; tools/check_analyser.py fails if one stops being a
     keyword in grammar.json. */
  const TOPIC = {
    simple_present: 'simple present', third_person_s: 'subject verb agreement',
    simple_past: 'simple past', past_simple: 'simple past',
    future_simple: 'simple future', present_continuous: 'present continuous',
    past_continuous: 'past continuous', future_continuous: 'future continuous',
    present_perfect: 'present perfect',
    present_perfect_continuous: 'present perfect continuous',
    past_perfect: 'past perfect',
    past_perfect_continuous: 'perfect continuous',
    future_perfect: 'future perfect',
    future_perfect_continuous: 'future perfect progressive',
    modal_verb: 'modal verbs', modal_verbs: 'modal verbs', modal_perfect: 'must have',
    passive_voice: 'passive voice',
    zero_conditional: 'conditionals', first_conditional: 'conditionals',
    second_conditional: 'conditionals', third_conditional: 'conditionals',
    gerund: 'gerunds and infinitives', infinitive: 'gerunds and infinitives',
    verb_infinitive: 'gerunds and infinitives', past_participle: 'be verb past participle',
    articles: 'articles', pronouns: 'pronouns', adjectives: 'adjective order',
    comparison: 'comparatives', adverbs: 'adverbs',
    prepositional_phrase: 'prepositions of time', conjunction: 'conjunctions',
    negation: 'word order', declarative: 'word order', imperative: 'word order',
    exclamative: 'word order', yes_no_question: 'how to ask a question',
    wh_question: 'question words', copular: 'to be',
  };

  return {load, analyze, TOPIC, ready: () => !!window.FluentifyNLP};
})();

/* Does this message ask for a sentence to be taken apart? Kept to explicit
   request wording in both languages, because a message that merely mentions
   grammar is a question for the tutor, not a parse. */
const ANALYZE_INTENT = new RegExp(
  // "analyze [this / the sentence / it]" — the request words are consumed with
  // the verb, so the sentence that follows is left whole
  '(?:analyze|analyze|analysis|parse)\\s*' +
  '(?:this|that|it|these|those|the\\s+sentences?|my\\s+sentences?|' +
  'the\\s+following|below)?|' +
  'break\\s+(?:this|that|it|the)\\s+(?:sentence\\s+)?down|' +
  'break\\s+down\\s+th(?:is|e)\\s+sentence|parts?\\s+of\\s+speech|' +
  'part\\s+of\\s+speech|grammatical\\s+roles?|(?:explain|show)\\s+the\\s+grammar|' +
  '(?:explain|show)\\s+the\\s+structure|grammar\\s+of\\s+th(?:is|e)\\s+sentence|' +
  'sentence\\s+structure|structure\\s+of\\s+th(?:is|e)\\s+sentence|' +
  '(?:find|list)\\s+the\\s+(?:verbs?|nouns?)|nouns?\\s+and\\s+verbs?|' +
  'verbs?\\s+and\\s+nouns?|grammar\\s+(?:analyze|analyze|analysis)|' +
  // "check my grammar", "fix this sentence", "is this sentence right?" - the
  // same request in the words people actually use, which is why they are here
  // and not left to the tutor's general grammar topic, which would answer with
  // a lesson instead of taking the sentence apart
  '\\b(?:check|fix|correct|proofread|review)\\s+(?:the\\s+|my\\s+|this\\s+|that\\s+)?' +
  '(?:grammar|sentences?|english|writing|text)|' +
  '\\bgrammar\\s*(?:check|correction|mistakes?)|' +
  '\\b(?:is|are|was|were)\\s+(?:(?:this|that|it|these|those|the)\\s+)?sentences?\\s+' +
  '(?:grammatically\\s+)?(?:correct|right|wrong|ok|okay|fine)|' +
  '\\bproofread\\s+(?:this|that|it|below)|' +
  '\\bgrammatically\\s+(?:correct|right|wrong)|' +
  "\\b(?:what(?:'s|\\s+is)|anything)\\s+(?:wrong|the\\s+problem|the\\s+mistake)\\s+" +
  'with\\s+(?:this|that|my|the)\\s+(?:sentences?|writing|text)|' +
  '\\bhow\\s+(?:is|was)\\s+(?:this|that|the)\\s+sentence\\s+' +
  '(?:built|formed|structured|made)|' +
  '\\bexplain\\s+(?:this|that|my|the)\\s+sentence|' +
  'گرامر\\s*(?:این|اون|آن|جمله|من|مو)|گرامر\\s*(?:رو|را)|' +
  'این\\s*جمله\\s*(?:رو|را)?\\s*(?:از\\s*نظر\\s*گرامری\\s*)?' +
  '(?:درست|غلط|صحیح)|' +
  '(?:غلط|اشکال|مشکل|خطای)\\s*گرامری|اصلاح\\s*گرامری|' +
  'بررسی\\s*(?:کن|کنید)?\\s*گرامر|تحلیل\\s*گرامری|آنالیز\\s*گرامری|گرامر\\s*این\\s*جمله|' +
  'تجزیه\\s*(?:کن|گرامری)?|نقش\\s*دستوری\\s*کلمات?|نقش\\s*کلمه\\w*|' +
  'از\\s*نظر\\s*گرامری|ساختار\\s*این\\s*جمله|اجزای\\s*جمله|' +
  'فاعل\\s*و\\s*فعل|تحلیل\\s*(?:کن|کنید|این\\s*جمله)?', 'i');

/* The words that ask for the analysis rather than belong to the sentence, and
   the lead-ins a learner naturally types in front of it. */
const ANALYZE_NOISE = new RegExp(
  '^(?:this|that|these|those|the|a|an|of|for|in|on|about|please|below|following|' +
  'sentence|sentences|grammar|structure|role|roles|word|words|verb|verbs|noun|nouns|' +
  'subject|object|me|it|and|to|do|does|can|you|my|its|its\\s+grammar|sentence\\s+grammar|' +
  'the\\s+grammar|the\\s+structure|از|را|این|آن|جمله|جملهٔ|گرامری|گرامر|رو)\\s+', 'i');

/* A determiner is only the request's, never the sentence's: "the structure of
   this sentence: The book was written by George" loses the first "the", while
   "analyze this: The book was written by George" keeps the one that belongs to
   the sentence. */
const ANALYZE_DETERMINER = ['the', 'this', 'that', 'these', 'those', 'a', 'an'];

/* Pull the sentence out of the request. The sentence is what the learner
   pasted: the longest run of Latin words left once the request itself is
   gone. Persian around it is dropped, and a request with no sentence in it
   returns '' rather than a guess. */
function extractSentence(text) {
  const raw = String(text);
  /* A colon is the learner showing us where the sentence begins, so it is
     trusted before anything is guessed at. */
  const colon = raw.lastIndexOf(':');
  if (colon !== -1) {
    const tail = raw.slice(colon + 1).trim();
    const words = (tail.match(/[A-Za-z][A-Za-z0-9'’\-]*/g) || []);
    if (words.length > 1) return tail.replace(ANALYZE_INTENT, ' ').replace(/\s+/g, ' ').trim();
  }
  let rest = raw.replace(ANALYZE_INTENT, ' ').replace(/[؟?،,]+/g, ' ');
  const runs = (rest.match(/[A-Za-z][A-Za-z0-9'’\-]*(?:[ \t]+[A-Za-z0-9'’\-]+)*[.!?…]*/g) || [])
    .map((s) => s.replace(/[ \t]+/g, ' ').trim())
    .filter((s) => s.length > 1);
  if (!runs.length) return '';
  let best = runs.reduce((a, b) => (b.length > a.length ? b : a), '');
  let guard = 0;
  while (guard++ < 14) {
    const m = best.match(ANALYZE_NOISE);
    if (!m) break;
    const word = m[0].trim().toLowerCase();
    const next = best.slice(m[0].length).trim().split(/\s+/)[0].toLowerCase();
    if (ANALYZE_DETERMINER.indexOf(word) !== -1 && !ANALYZE_NOISE.test(next + ' ')) break;
    best = best.slice(m[0].length);
  }
  // The learner's own punctuation is part of the sentence, so only the
  // separators the request left behind come off.
  best = best.replace(/[\s:;,]+$/, '').trim();
  // one Latin word on its own is not a sentence to analyze
  return /[A-Za-z]/.test(best) && best.split(/\s+/).length > 1 ? best : '';
}

/* The sentence types the analyser can name, in the order they beat each other:
   "Can you help me?" is a question whatever else is true of it. */
const SENTENCE_TYPES = ['question', 'yes_no_question', 'imperative', 'exclamative',
                        'declarative'];

/* Structures that describe a word class rather than the sentence's grammar.
   They are still listed under Structures; they are not what "check my
   grammar" is asking about. */
const GRAMMAR_GENERIC = ['pronouns', 'articles', 'adjectives', 'adverbs',
                         'conjunction', 'prepositional_phrase', 'negation',
                         'third_person_s', 'gerund', 'infinitive', 'past_participle',
                         'comparison', 'modal_verbs', 'wh_question'];

/* The grammar of the sentence, written out as words: what kind of sentence it
   is, which construction it uses, and the pattern to copy. A word table answers
   "what is each word?" - it never answers "what is this sentence?", which is
   what was actually asked.

   The construction is the tagger's own claim, never ours. Among the claims
   that state a form ("has/have been + -ing: ...") the last one wins, because
   the tagger adds a structure once it covers more of the sentence: a
   conditional is claimed after the tenses of its two halves, so "If it rains,
   we will stay home" is a First conditional rather than a Future Simple. With
   no stated form, the first specific claim stands, so a copular "They was
   happy" is told it is "be + complement" rather than being told nothing. */
function grammarReadout(r) {
  const details = (r.structureDetails || []).filter((d) => d.label_en);
  const type = details.filter((d) => SENTENCE_TYPES.indexOf(d.id) !== -1)[0];
  const specific = details.filter((d) =>
    (!type || d.id !== type.id) && GRAMMAR_GENERIC.indexOf(d.id) === -1);
  const stated = specific.filter((d) =>
    d.note_en && d.note_en.indexOf(':') !== -1 && /\+/.test(d.note_en.split(':')[0]));
  const form = stated[stated.length - 1] || specific[0];

  const out = ['<div class="ngram">'];
  if (form) {
    const bits = form.note_en ? form.note_en.split(':') : [''];
    const pattern = (bits.length > 1 ? bits[0] : '').trim();
    const rest = (bits.length > 1 ? bits.slice(1).join(':') : bits[0] || '').trim();
    out.push('<div class="ngram-kind">' + escapeHtml(form.label_en) +
      '<small>' + escapeHtml(form.label_fa || '') + '</small></div>');
    if (pattern) out.push('<div class="ngram-form">' + escapeHtml(pattern) + '</div>');
    if (rest) out.push('<div class="ngram-note">' + escapeHtml(rest) + '</div>');
    if (form.note_fa) out.push('<div class="ngram-note fa">' + escapeHtml(form.note_fa) + '</div>');
  } else {
    out.push('<div class="ngram-kind">Simple sentence<small>جملهٔ ساده</small></div>');
    out.push('<div class="ngram-note">No tense or construction is claimed for this ' +
      'sentence — the words are below.</div>');
    out.push('<div class="ngram-note fa">برای این جمله ساختار خاصی ادعا نمی‌شود؛ ' +
      'کلمه‌ها در جدول پایین آمده‌اند.</div>');
  }
  if (type) {
    out.push('<div class="ngram-type">' + escapeHtml(type.label_en) +
      (type.label_fa ? ' · ' + escapeHtml(type.label_fa) : '') + '</div>');
  }
  out.push('</div>');
  return out.join('');
}

/* The analysis, rendered once and used twice: in the chat and in the panel.
   Every field is escaped; nothing from the tagger is trusted as markup. */
function renderAnalysis(r, opts) {
  const o = opts || {};
  const words = r.tokens.filter((t) => ['PUNCT', 'SYM'].indexOf(t.pos) === -1);
  const out = [];
  const details = (r.structureDetails || []).filter((d) => d.label_en);
  const kind = details.filter((d) => SENTENCE_TYPES.indexOf(d.id) !== -1)[0];

  /* The three counts the rest of the analysis stands on, in a strip: what was
     counted, what was claimed, and what shape the sentence is. The chat bubble
     is a reply rather than a page, so the strip stays out of .msg. */
  out.push('<div class="nsum">' +
    '<div><b>' + words.length + '</b><span>Words</span></div>' +
    '<div><b>' + details.length + '</b><span>Structures</span></div>' +
    '<div><b>' + escapeHtml(kind ? (kind.label_en || '—') : '—') + '</b><span>Type</span></div>' +
    '</div>');

  out.push(grammarReadout(r));

  const sentence = r.analysedSentence || r.originalSentence;
  out.push('<div class="nhead">' + sayBtn(sentence, 'nsay-s') +
    '<b>' + escapeHtml(sentence) + '</b>' +
    (r.analysedSentence && r.analysedSentence !== r.originalSentence
      ? '<div class="dfa">فقط بخش انگلیسی همین جمله تحلیل شد.</div>' : '') + '</div>');

  /* The sentence is the map and the cards are the territory: each word in the
     sentence is a button that lights its card below. A card says the word,
     what kind of word it is, what that kind does in Persian, and its role only
     when a role is actually known — no placeholder is ever printed. */
  out.push('<div class="nsent" role="group" aria-label="Tap a word to find its card">');
  words.forEach((t, i) => {
    out.push('<button type="button" class="nwtok" data-wi="' + i + '">' +
      escapeHtml(t.text) + '</button>');
  });
  out.push('</div>');

  out.push('<div class="nlabel">Words — <bdi class="fa" lang="fa" dir="rtl">کلمات · روی واژه بزن</bdi></div>');
  out.push('<div class="nwgrid">');
  words.forEach((t, i) => {
    const base = t.lemma && t.lemma !== t.text.toLowerCase() ? t.lemma : '';
    out.push('<div class="nwcard" data-wi="' + i + '">' +
      '<div class="nwrow">' + sayBtn(t.text, 'nsay-w') +
      '<b class="nw-en">' + escapeHtml(t.text) + '</b></div>' +
      '<div class="nwpos">' + escapeHtml(t.posLabel || t.pos) +
      '<bdi class="fa" lang="fa" dir="rtl">' + escapeHtml(t.posLabelFa || '') + '</bdi></div>' +
      (t.posNoteFa ? '<div class="nwfn" lang="fa" dir="rtl">' + escapeHtml(t.posNoteFa) + '</div>' : '') +
      (t.grammaticalRole
        ? '<div class="nwrole">' + escapeHtml(t.roleLabel || t.grammaticalRole) +
          (t.roleLabelFa ? '<bdi class="fa" lang="fa" dir="rtl">' + escapeHtml(t.roleLabelFa) + '</bdi>' : '') +
          '</div>'
        : '') +
      (base ? '<div class="nwbase">base form · <bdi class="fa" lang="fa" dir="rtl">ساده</bdi> ' +
        escapeHtml(base) + '</div>' : '') +
      '</div>');
  });
  out.push('</div>');

  if (details.length) {
    out.push('<div class="nlabel">Structures — <bdi class="fa" lang="fa" dir="rtl">ساختارها</bdi></div>');
    out.push('<div class="ncards">');
    for (const d of details) {
      const topic = NLP.TOPIC[d.id];
      const words2 = (d.evidence || []).map((i) => (r.tokens[i] ? r.tokens[i].text : ''))
        .filter(Boolean).join(' ');
      out.push('<div class="ncard">' +
        '<div class="ntitle">' + escapeHtml(d.label_en) + '<small>' + escapeHtml(d.label_fa || '') + '</small></div>' +
        (words2 ? '<div class="nev">' + escapeHtml(words2) + '</div>' : '') +
        '<div class="nnote2">' + escapeHtml(d.note_en || '') + '</div>' +
        (d.note_fa ? '<div class="dfa">' + escapeHtml(d.note_fa) + '</div>' : '') +
        (topic ? '<button type="button" class="nchip" data-ask="' + escapeHtml(topic) +
          '" data-struct="' + escapeHtml(d.id) + '">📘 ' + escapeHtml(topic) +
          ' · <bdi class="fa" lang="fa" dir="rtl">درس</bdi></button>' : '') +
        '</div>');
    }
    out.push('</div>');
  }

  /* The tagger ships one standing caveat about its own method. It describes
     the engine rather than the sentence on screen, so the panel prints only
     the caveats this analysis earned — "read" that is also a present, a
     contraction the tagger expanded, a paste that was cut to length. */
  const caveats = (r.limitations || []).filter((l) => !/dependency parser/.test(l));
  if (caveats.length) {
    out.push('<div class="nlabel">What this cannot do — <bdi class="fa" lang="fa" dir="rtl">محدودیت‌ها</bdi></div><ul class="nlim">');
    for (const l of caveats) out.push('<li>' + escapeHtml(l) + '</li>');
    out.push('</ul>');
  }

  return out.join('');
}

/* A speaker beside a sentence or a single word. One delegated handler below
   serves the chat bubble and the panel alike, so the icon is markup and never
   a per-render event listener. */
const SAY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
  'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4.6 9.4h3.2L12.4 6v12L7.8 14.6H4.6z"/>' +
  '<path d="M15.4 9.4a3.4 3.4 0 0 1 0 5.2"/><path d="M18 6.8a7 7 0 0 1 0 10.4"/></svg>';

function sayBtn(text, cls) {
  const safe = escapeHtml(String(text == null ? '' : text)).replace(/"/g, '&quot;');
  return '<button type="button" class="nsay ' + (cls || '') + '" data-say="' + safe +
    '" aria-label="Hear it · بشنو" title="Hear it · بشنو">' + SAY_ICON + '</button>';
}

/* The examples are a curated progression, easiest first. The panel offers the
   same slice all day and moves the slice on by one each new day, so tomorrow
   brings a new set that is still in the order it was written in. */
function dailyExamples(pool, count) {
  const now = new Date();
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const n = Math.min(count, pool.length);
  const picks = [];
  for (let i = 0; i < n; i += 1) picks.push((day + i) % pool.length);
  picks.sort((a, b) => a - b);
  return picks.map((i) => pool[i]);
}

/* One click: a word in the sentence lights its card, and a card lights its
   word in the sentence. Both carry the same data-wi index, so the two views
   can never drift apart. */
document.addEventListener('click', (ev) => {
  const say = ev.target.closest && ev.target.closest('[data-say]');
  if (say) {
    const line = say.getAttribute('data-say') || '';
    if (line && typeof Speech !== 'undefined') Speech.speak(line);
    return;
  }
  const hit = ev.target.closest && ev.target.closest('[data-wi]');
  if (!hit) return;
  const scope = hit.closest('.nresult, .msg') || document;
  const wi = hit.getAttribute('data-wi');
  scope.querySelectorAll('[data-wi]').forEach((el) => {
    el.classList.toggle('on', el.getAttribute('data-wi') === wi);
  });
  const card = scope.querySelector('.nwcard[data-wi="' + wi + '"]');
  if (card && card !== hit && card.scrollIntoView) {
    card.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  }
});

/* One click on a lesson chip opens the grammar lesson that claims that
   structure - the lesson, not a chat reply about it: the analysis names a
   structure, and the section that teaches it is Grammar. Bound once, on the
   document, so it works for a bubble and for the panel. A structure no lesson
   owns still goes to the Knowledge Base rather than doing nothing. */
document.addEventListener('click', (ev) => {
  const chip = ev.target.closest && ev.target.closest('.nchip');
  if (!chip) return;
  ev.preventDefault();
  const ask = chip.getAttribute('data-ask');
  if (typeof window.Grammar !== 'undefined' && window.Grammar.openFor &&
      window.Grammar.openFor(chip.getAttribute('data-struct'), ask)) return;
  send(ask);
});

/* The sentences the panel offers as a first click, easiest first: a question,
   then a perfect, a gerund, a passive, a negative past, a conditional and the
   heaviest tense. Each day shows four of them, in this order. */
const ANALYZE_EXAMPLES = [
  'Can you help me?',
  'They have finished their homework.',
  'I enjoy reading books.',
  'The book was written by George.',
  'He did not understand the question.',
  'If it rains, we will stay home.',
  'She has been learning English.',
  'I was walking home when it started to rain.',
];

const ANALYSE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
  'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="10.8" cy="10.6" r="5.8"/><path d="M15.2 15.2 20 20"/>' +
  '<path d="M8 12.4V9.2M10.8 12.4V7.4M13.6 12.4v-3"/></svg>';

/* The panel used to open on an empty column, which reads as a page that did
   not load. Three words and the shape of the answer is enough. */
function emptyAnalysisHtml() {
  return '<div class="nempty">' +
    '<span class="nempty-ico" aria-hidden="true">' + ANALYSE_ICON + '</span>' +
    '<b>Take a sentence apart</b>' +
    '<span class="fa" dir="rtl" lang="fa">یک جمله را واژه‌به‌واژه ببین.</span>' +
    '<div class="nempty-steps"><span><i>1</i>Words</span>' +
    '<span><i>2</i>Structures</span><span><i>3</i>Grammar</span></div>' +
    '</div>';
}

const Analyser = (() => {
  let mounted = false;
  const paint = (html) => { const el = document.getElementById('nresult'); if (el) el.innerHTML = html; };

  async function run(sentence) {
    mount();
    const box = document.getElementById('ninput');
    const text = (sentence || (box ? box.value : '') || '').trim();
    if (!text) { box && box.focus(); return; }
    if (box) box.value = text;
    paint('<div class="nbusy">🔬 analyzing on this device… · <bdi class="fa" lang="fa" dir="rtl">در حال تحلیل…</bdi></div>');
    try {
      const res = await NLP.analyze(text);
      paint((typeof Kids !== 'undefined' && Kids.analysisHtml && Experience.kids())
        ? Kids.analysisHtml(res) : renderAnalysis(res));
    } catch (e) {
      paint('<div class="nfail">⚠️ ' + escapeHtml(e.message) +
        '<br><bdi class="fa" lang="fa" dir="rtl">تحلیل انجام نشد.</bdi></div>');
    }
  }

  /* The same analysis the chat bubble just showed, kept in the panel so it can
     be re-read after the conversation has moved on. */
  function show(result, sentence) {
    const box = document.getElementById('ninput');
    if (box && sentence) box.value = sentence;
    open();
    paint((typeof Kids !== 'undefined' && Kids.analysisHtml && Experience.kids())
      ? Kids.analysisHtml(result) : renderAnalysis(result));
  }

  function mount() {
    if (mounted) return;
    mounted = true;
    const blank = document.getElementById('nresult');
    if (blank && !blank.innerHTML.trim() &&
        !(typeof Experience !== 'undefined' && Experience.kids())) {
      blank.innerHTML = emptyAnalysisHtml();
    }
    const go = document.getElementById('ngo');
    const box = document.getElementById('ninput');
    if (go) go.onclick = () => run();
    if (box) box.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); run(); } };
    const row = document.getElementById('nexamples');
    if (row) {
      row.textContent = '';
      dailyExamples(ANALYZE_EXAMPLES, 4).forEach((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'nex';
        b.textContent = s;
        b.onclick = () => run(s);
        row.appendChild(b);
      });
    }
  }

  function open() {
    const panel = document.getElementById('npanel');
    if (panel && !panel.classList.contains('open')) document.getElementById('ntoggle').onclick();
    mount();
  }

  return {run, show, mount, open};
})();

/* A grammar-analysis request is answered here, on the device, before the
   Knowledge Base is consulted at all: it costs nothing from the daily seed
   and it works with the airplane mode on.

   Three pieces of context matter, and keywords alone cannot see any of them:
   a request with no sentence in it is a promise to send one, "what about this
   one" means the sentence in the same message, and "that sentence" means the
   one the learner just sent. Each is tracked below. */

/* Asked for a sentence and not given one yet: one message, then forgotten. */
let analyseWaiting = false;
/* The sentence taken apart most recently, so a follow-up has something to
   compare against and "what about it?" is not a dead end. */
let lastAnalysed = '';
/* The last ordinary message the learner typed - the sentence "the one I just
   sent" points at. */
let lastTyped = '';

const ANALYZE_CANCEL = /^(?:no|cancel|never\s*mind|forget\s*it|stop|not\s*now|بیخیال|نه|لغو|ولش|الان\s*نه)$/i;

/* Follow-ups: "what about this one", "and this:", «و این یکی». Only counts
   when something is already in play, so a cold "what about" is still chat. */
const ANALYZE_FOLLOWUP = new RegExp(
  '^(?:and|what\\s+about|how\\s+about|also|now)\\b|' +
  '^(?:و|در\\s*مورد|حالا)\\b|' +
  '(?:this|that|it|these|those)\\s+one|همین\\s*(?:یکی|جمله)|این\\s*یکی', 'i');

/* "the sentence I just sent", "my last message", «جملهٔ قبلی». */
const ANALYZE_PREVIOUS = new RegExp(
  '(?:the\\s+)?(?:sentence|message|text|one)\\s+(?:that\\s+)?(?:i\\s+)?(?:just\\s+)?' +
  '(?:sent|typed|wrote|said|pasted)|previous\\s+(?:sentence|message)|' +
  'last\\s+(?:sentence|message)|جمله(?:\\u0654|\\s)*(?:قبلی|اخیر|بالا)|پیام\\s*قبلی', 'i');

/* Two Latin words are the floor for "this is a sentence to analyze": one word
   is a lookup, and a Persian-only message is not something the English tagger
   can take apart. */
function looksLikeSentence(text) {
  const latin = ((text || '').match(/[A-Za-z][A-Za-z0-9'’-]*/g) || []);
  return latin.length > 1 && String(text).length <= 300;
}

/* Run the tagger, show the analysis, keep the context straight. */
async function analyseSentence(sentence) {
  showTyping();
  try {
    const result = await NLP.analyze(sentence);
    hideTyping();
    lastAnalysed = sentence;
    Analyser.show(result, sentence);
    add(renderAnalysis(result), 'bot', {html: true});
  } catch (e) {
    hideTyping();
    add('⚠️ ' + e.message + '\n' +
        'تحلیل انجام نشد — این بخش نباید به اینترنت نیاز داشته باشد.', 'bot', {err: true});
  }
}

/* The message after a bare "check my grammar" is the sentence. It is taken
   before the sections and the tutor, because at that moment the learner has
   already told us what the message is. */
async function takePendingSentence(text) {
  if (!analyseWaiting) return false;
  const t = (text || '').trim();
  if (!t) return false;
  if (ANALYZE_CANCEL.test(t)) {
    analyseWaiting = false;
    add(t, 'user');
    add('No problem — nothing analyzed. Ask again whenever you like.\n' +
        'باشه، تحلیلی انجام نشد. هر وقت خواستی دوباره بپرس.', 'bot');
    return true;
  }
  /* One message is the window: if it is not a sentence, the request lapses
     rather than lying in wait for a sentence an hour later. */
  if (!looksLikeSentence(t) || ANALYZE_INTENT.test(t)) { analyseWaiting = false; return false; }
  add(t, 'user');
  analyseWaiting = false;
  await analyseSentence(t);
  return true;
}

async function matchAnalyseCommand(text) {
  const t = (text || '').trim();
  if (!t || t.length > 300) return false;
  const asked = ANALYZE_INTENT.test(t);
  /* A follow-up only counts when there is something to follow up on. */
  const followUp = !asked && (lastAnalysed || analyseWaiting) && ANALYZE_FOLLOWUP.test(t);
  if (!asked && !followUp) return false;

  add(t, 'user');
  let sentence = extractSentence(t);

  /* "check the grammar of the sentence I just sent" - the sentence is not in
     this message, so the last thing they typed is the subject. The extractor
     happily reports "I just sent" as a sentence, which is why the reference
     wins over whatever it found: a message pointing at a previous sentence has
     no sentence of its own unless one follows a colon. */
  if (ANALYZE_PREVIOUS.test(t) && !/:\s*\S/.test(t)) {
    if (lastTyped && looksLikeSentence(lastTyped)) sentence = lastTyped;
    else if (lastAnalysed) sentence = lastAnalysed;
  }
  /* "what about it?" with nothing new in the message: re-open the last
     analysis rather than pretend the learner pasted something. */
  if (!sentence && followUp && lastAnalysed && !/[A-Za-z]{2,}/.test(t.replace(ANALYZE_FOLLOWUP, ''))) {
    sentence = lastAnalysed;
  }

  if (!sentence) {
    analyseWaiting = true;
    Analyser.open();
    add('🔬 Send me one English sentence and I will take it apart word by word: ' +
        'the grammar, the tense, and what each word is doing. Nothing leaves your device.\n' +
        'یک جملهٔ انگلیسی بفرست تا گرامر و نقش کلمه‌هایش را بگویم؛ همه‌چیز روی دستگاه خودت انجام می‌شود.\n' +
        'Try: **check my grammar: She has been learning English.**', 'bot');
    return true;
  }
  analyseWaiting = false;
  await analyseSentence(sentence);
  return true;
}

const OPEN_VERB = new RegExp(
  '(?:^|\\s)(?:open|show|display|bring\\s*up|go\\s*to|take\\s*me\\s*to|view|' +
  'switch\\s*to|activate)' +
  '|باز\\s*کن|باز\\s*کردن|نشان\\s*بده|نشون\\s*بده|نشانم\\s*بده|برو\\s*به|ببر|بیا\\s*به' +
  '(?:\\s|$)', 'i');
/* …or the message is basically just the section's name */
const SECTION_MARKER = new RegExp(
  '(?:section|panel|tab|part|بخش|تب|قسمت)', 'i');

function matchSectionCommand(text) {
  const t = (text || '').trim();
  if (!t || t.length > 70) return null;          // too long to be a command
  const low = t.toLowerCase();
  let found = null;
  for (const [id, s] of Object.entries(SECTIONS)) {
    if (s.kw.some((k) => low.includes(k))) { found = [id, s]; break; }
  }
  if (!found) return null;
  const [id, s] = found;
  const bare = new RegExp(
    '^(?:the\\s+|منظره\\s+)?(?:' + s.kw.map((k) => k.replace(/ /g, '\\s')).join('|') +
    ')\\s*(?:' + SECTION_MARKER.source + ')?\\s*[\\s.!?؟!]*$', 'i');
  if (OPEN_VERB.test(t) || SECTION_MARKER.test(t) || bare.test(t)) return [id, s];
  return null;
}

/* Opens the panel and keeps it open. Typing "listening" twice must not close
   it again — that was the other half of "doesn't work properly". */
function openSection(id, s, echo) {
  const panel = document.getElementById(s.panel);
  if (!panel) return false;
  const alreadyOpen = panel.classList.contains('open');
  if (!alreadyOpen) {
    // reuse the topbar toggle so only ever one panel is open
    document.getElementById(s.btn).onclick();
  }
  if (id === 'review') {
    Review.mode = 'cards';
    Review.at = 0;
    Review.flipped = false;
    Review.paint();
  }
  if (echo) {
    add(echo, 'user');
    add(`${s.icon} **${s.en}** section is open (${s.fa}).\n` +
        (id === 'review' && !Review.items.length
          ? 'No words saved yet — open any word card and tap ☆ Save to review.'
          : `بخش ${s.fa} باز شد.`) +
        '\nType the section name again any time to bring it back.',
        'bot');
  }
  return true;
}

/* ---------- review commands typed in chat ---------- */
const SAVE_RE = new RegExp(
  // …save X (to|for|in) [my] review [list]
  '^(?:please\\s+|لطفا\\s*)?(?:save|add|star|bookmark|keep|put)\\s+' +
  '(?:the\\s+(?:word\\s+)?)?["\'«"]?([^"\'«»!?؟]{1,40}?)["\'»"]?\\s*' +
  '(?:to|in|into|for)\\s+(?:my\\s+)?review(?:\\s+list)?\\s*[!.؟]*$' +
  // …a bare, deliberate save — "save apple", never "add apple"
  '|^(?:please\\s+|لطفا\\s*)?(?:save|star|bookmark)\\s+' +
  '(?:the\\s+word\\s+)?["\'«"]?([^"\'«»!?؟]{1,40}?)["\'»"]?\\s*[!.؟]*$' +
  // Persian: ذخیره کردن X برای مرور
  '|^(?:ذخیره|اضافه)\\s+کردن(?:\\s+کلمه)?\\s*["«]?([^"»!?؟]{1,40}?)["»]?\\s*' +
  '(?:برای\\s+مرور|به\\s+مرور)?\\s*[!.؟]*$', 'i');

/* "save time is money" is a sentence, not a command — reject anything that
   looks like more than a word or two, or that carries filler words.
   (up/out stay out of the list: "give up", "look it up" are real entries.) */
const SAVE_STOPWORDS = /\b(?:is|are|the|a|an|to|for|my|me|it|that|this|and|of)\b/i;
function looksLikeWord(s) {
  const parts = s.trim().split(/\s+/);
  return parts.length <= 3 && !SAVE_STOPWORDS.test(s);
}

const REVIEW_OPEN_RE = new RegExp(
  '^(?:please\\s+|لطفا\\s*)?(?:open\\s+)?(?:my\\s+)?' +
  '(?:review(?:\\s+(?:list|words|section))?|flashcards?|starred\\s+words?)' +
  '|^(?:بخش\\s+)?مرور(?:\\s+(?:کلمات|لیست))?|کارت\\s*های\\s*مرور' +
  '\\s*[!.؟]*$', 'i');

async function matchReviewCommand(text) {
  const t = (text || '').trim();

  if (REVIEW_OPEN_RE.test(t)) {
    add(t, 'user');
    if (!Review.items.length) {
      add('⭐ Your review list is empty. Open any word card and tap **☆ Save to review**.', 'bot');
      return true;
    }
    const panel = document.getElementById('rpanel');
    const btn = document.getElementById('rtoggle');
    if (!panel.classList.contains('open')) btn.onclick();   // open it
    Review.mode = 'cards';
    Review.at = 0;
    Review.flipped = false;
    Review.paint();
    add(`🃏 Reviewing ${Review.items.length} word(s) — tap **Show meaning**, then grade yourself.`, 'bot');
    return true;
  }

  const m = SAVE_RE.exec(t);
  if (!m) return false;
  if (!looksLikeWord((m[1] || m[2] || m[3] || '').trim())) return false;
  const word = (m[1] || m[2] || m[3] || '').trim().replace(/[.!?؟,]+$/, '');
  if (!word || !looksLikeWord(word)) {
    add(t, 'user');
    add('I could not tell which word to save. Try **"save apple to review"**.', 'bot');
    return true;
  }
  const key = word.toLowerCase();

  // word_arch.json is fetched lazily now, so saving a word before the
  // Sentences panel has ever been opened would find nothing and tell the
  // learner the word is not in the vocabulary. Fetch it here instead - only on
  // this path, so an ordinary message never pays for it.
  if (!wordArchLoaded) await loadWordArch();

  // keep the Persian and the form family by looking the word up
  let entry = null;
  for (const list of Object.values(wordArch)) {
    const hit = list.find((e) => e.en.toLowerCase() === key);
    if (hit) { entry = hit; break; }
  }
  add(t, 'user');
  if (!entry) {
    add(`I don't have **${word}** in the vocabulary to save yet — look for it in the Sentences panel first.`, 'bot');
    return true;
  }
  if (Review.has(word)) {
    add(`⭐ **${entry.en}** is already in your review list (${Review.items.length} word(s)).`, 'bot');
    return true;
  }
  Review.add(entry);
  add(`⭐ Saved **${entry.en}** (${entry.fa}) — ${Review.items.length} word(s) in your review list.\n` +
      `Open ⭐ Review in the top bar to drill it.`, 'bot');
  return true;
}

/* ---------- keyboard: the shortcuts people expect ---------- */
input.addEventListener('keydown', (ev) => {
  // Enter sends. A textarea does not submit the form the way an <input> did,
  // so the key has to say it - and Shift+Enter is the newline someone writing
  // a list asked for by pasting one. Composition is left alone: Enter is how a
  // Persian keyboard commits a word, and that must never send the message.
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) {
    ev.preventDefault();
    if (input.form) {
      if (input.form.requestSubmit) input.form.requestSubmit();
      else input.form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
    }
    return;
  }
  // ↑/↓ walk back through what you typed, like every messenger
  if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (!history.length) return;
    if (historyAt === -1) historyAt = history.length;
    historyAt = Math.max(0, historyAt - 1);
    input.value = history[historyAt];
    setTimeout(() => input.setSelectionRange(input.value.length, input.value.length), 0);
  } else if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    if (historyAt === -1) return;
    historyAt = Math.min(history.length, historyAt + 1);
    input.value = historyAt === history.length ? '' : history[historyAt];
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    // Esc closes whichever panel is open, then stops any audio
    const open = document.querySelector('#vpanel.open, #gpanel.open, #fpanel.open, #lpanel.open, #bpanel.open');
    if (open) { open.classList.remove('open'); return; }
    Speech.stop();
  }
});

/* ---------- stop auto-scrolling once the reader scrolls up ---------- */
chat.addEventListener('scroll', () => {
  pinned = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90;
  paintJump();
});


/* boot */
/* The review deck is mounted by web/app/adults.js, inlined above: it loads
   its own words and paints its own empty state, so there is nothing to do
   here and no way for this boot to be skipped while the panel is not. */
add(Kids.on() ? Kids.welcome() : WELCOME, 'bot');
renderStarters();
if (Kids.on()) Kids.load().then(() => renderStarters()).catch(() => {});
Seed.load();
composerFocus();
/* ==========================================================================
 * Word Quest — the letter puzzle, for a child only
 * ==========================================================================
 *
 * A rack of letters, a small set of words hidden in it, and a picture and a
 * sentence behind every word found. It sits beside Hero Quest and shares its
 * rules: this module is the only place that knows the game, it reads
 * wordquest.json, it keeps its progress in localStorage under a hash of the
 * account, and it refuses to open for an adult.
 *
 * The puzzles are authored in tools/wordquest_puzzles.txt and validated by
 * tools/build_wordquest.py before the JSON exists, so nothing here invents a
 * word or guesses at an answer. This module only decides what to show and what
 * to remember: no dictionary lookup, no network, no scoring by speed.
 *
 * Every answer a puzzle accepts is in the JSON: `required` words finish the
 * puzzle, `bonus` words are the other real words the same rack spells. A word
 * that is in neither is wrong, and being wrong is gentle: the letters come
 * back and the child tries again. Nothing is taken away and nothing is timed.
 * ==========================================================================*/



