'use strict';

/* The learner page: the same frontend files the Python server inlined.
   Nothing here is a redesign - the template is the original HTML with the
   same placeholders filled from the same source files.

   Two client extras are added for both surfaces:
   - when the page is packaged in the APK (or served from another origin), every
     /api/* call is sent to the configured server instead of the local origin;
   - a small banner says so when that server cannot be reached. */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const VIEWS = path.join(__dirname, 'views');
const template = fs.readFileSync(path.join(VIEWS, 'page.html'), 'utf8');

/* A short content hash for cache busting. It changes when an app asset
   changes, so the service worker installs a fresh cache and the shell's
   ?v= URLs point at the new files. */
const BUILD_FILES = ['web/home.css', 'web/premium.css', 'web/premium.js',
  'web/boot/boot.js', 'web/boot/boot.css', 'web/cloud/cloud.js',
  'web/app/page-head.css', 'web/app/page-body.css', 'web/app/kids.css',
  'web/app/howler.min.js', 'web/app/main-core.js', 'web/app/main-mid.js', 'web/app/main-late.js',
  'web/app/crossword.js', 'web/app/wordquest.js', 'web/app/heroquest.js',
  'web/app/kids-tools.js', 'web/app/adults.js', 'web/app/kids-account.js', 'web/sw.js'];
const BUILD = (() => {
  const hash = crypto.createHash('sha1');
  for (const rel of BUILD_FILES) {
    try {
      const stat = fs.statSync(path.join(config.ROOT, rel));
      hash.update(rel + ':' + stat.size + ':' + Math.floor(stat.mtimeMs));
    } catch (e) { /* a missing optional asset is skipped */ }
  }
  return hash.digest('hex').slice(0, 10);
})();

/* The admin console is read again when admin.html changes on disk. Keeping one
   startup copy behind a restart was why a changed dashboard could look stale
   for hours after an update. */
const ADMIN_VIEW = path.join(VIEWS, 'admin.html');
let adminView = { mtime: -1, html: '' };
function getAdminTemplate() {
  try {
    const stat = fs.statSync(ADMIN_VIEW);
    if (stat.mtimeMs !== adminView.mtime) {
      adminView = { mtime: stat.mtimeMs, html: fs.readFileSync(ADMIN_VIEW, 'utf8') };
    }
    return adminView.html;
  } catch (e) {
    return adminView.html;
  }
}

const readAsset = (rel, fallback) => {
  /* Inline the minified copy when it exists, so the page itself is smaller. */
  const min = rel.startsWith('web/') ? 'web/min/' + rel.slice(4) : rel;
  for (const p of [min, rel]) {
    try {
      return fs.readFileSync(path.join(config.ROOT, p), 'utf8');
    } catch (e) { /* try the next one */ }
  }
  return fallback;
};

/* Assets are read once at startup. renderPage() runs two string replaces
   and a small map lookup per request; it never touches the disk again.
   A changed asset therefore needs a server restart (the template already
   behaved this way). One process only: a second process would hold its
   own copy and would not see an update made by the first. */
const ASSETS = {
  stt: (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(config.ROOT, 'stt.json'), 'utf8'));
    } catch (e) {
      return { enabled: false, language: { default: 'en-GB' }, web: {}, cli: {} };
    }
  })(),
  cloudJs: readAsset('web/cloud/cloud.js',
    'window.Cloud = {enabled:false, start(){}, cached(){return null;}, content:{cached(){return Promise.resolve(null);}, check(){return Promise.resolve({});}}};\n'),
  adultsJs: readAsset('web/app/adults.js', '/* web/app/adults.js is missing */\n'),
  homeCss: readAsset('web/home.css', '/* web/home.css is missing */\n'),
  bootJs: readAsset('web/boot/boot.js',
    "const Boot={say(){},step(){},ready(){},hide(){}};const _b=document.getElementById('boot');if(_b)_b.classList.add('gone');\n"),
  bootCss: readAsset('web/boot/boot.css', '/* web/boot/boot.css is missing */\n'),
  bootMarkup: readAsset('web/boot/boot.html',
    '<div class="boot" id="boot" role="status" aria-live="polite" aria-label="Loading Fluentify"></div>'),
};

/* A compact copy of the local tutor's knowledge, bundled into the page so the
   chat can answer even when /api/chat cannot be reached (the APK offline, or a
   server that is down). It is the same glossary, grammar and phrase content
   server/tutor.js reads, trimmed to what an answer needs. */
const LOCAL_CHAT = (() => {
  const read = (name) => {
    try { return JSON.parse(fs.readFileSync(path.join(config.ROOT, name), 'utf8')); }
    catch (e) { return {}; }
  };
  const glossary = read('glossary.json');
  const grammar = read('grammar.json');
  const phrases = read('phrases.json');
  const listening = read('listening.json');
  const words = [];
  for (const [domainId, domain] of Object.entries(glossary.domains || {})) {
    if (domainId === '_groups' || !domain || !Array.isArray(domain.words)) continue;
    const group = (domain.list_label && (domain.list_label.en || domain.list_label.fa)) ||
      (domain.label && (domain.label.en || domain.label.fa)) || 'Vocabulary';
    const groupFa = (domain.list_label && domain.list_label.fa) ||
      (domain.label && domain.label.fa) || '';
    for (const word of domain.words) {
      if (!Array.isArray(word) || !word[0]) continue;
      words.push([String(word[0]), String(word[1] == null ? '' : word[1]),
        String(group), String(domainId), String(groupFa)]);
    }
  }
  const grammarRows = Object.values(grammar.topics || {}).map((topic) => {
    const example = (topic.examples || [])[0];
    return {
      t: (topic.title && topic.title.en) || '',
      fa: (topic.title && topic.title.fa) || '',
      k: (topic.keywords && topic.keywords.en) || [],
      s: (topic.structure || []).slice(0, 3).map((row) => row && row.en).filter(Boolean),
      e: example ? (example.en || String(example)).replace(/\*\*/g, '') : '',
    };
  }).filter((row) => row.t);
  const phraseRows = {};
  for (const [id, topic] of Object.entries(phrases.topics || {})) {
    if (!topic || !topic.title || !topic.title.en) continue;
    phraseRows[id] = {
      t: topic.title.en,
      fa: topic.title.fa || '',
      k: (topic.keywords && topic.keywords.en) || [],
      p: (topic.phrases || []).slice(0, 3)
        .map((phrase) => [String(phrase.en || ''), String(phrase.fa || '')]),
      n: (topic.phrases || []).length,
    };
  }
  const listenRows = (listening.levels || []).map((level) => ({
    id: String(level.id || ''),
    t: (level.title && level.title.en) || String(level.id || ''),
    fa: (level.title && level.title.fa) || '',
    b: (level.blurb && level.blurb.en) || '',
    s: (level.sentences || []).slice(0, 3)
      .map((line) => [String(line.en || ''), String(line.fa || '')]),
    n: (level.sentences || []).length,
  })).filter((row) => row.id);
  return { w: words, g: grammarRows, p: phraseRows, l: listenRows };
})();
const LOCAL_CHAT_JSON = JSON.stringify(LOCAL_CHAT).replace(/</g, '\\u003c');

const stt = () => ASSETS.stt;
const cloudJs = () => ASSETS.cloudJs;
const adultsJs = () => ASSETS.adultsJs;
const homeCss = () => ASSETS.homeCss;
const bootJs = () => ASSETS.bootJs;
const bootCss = () => ASSETS.bootCss;
const bootMarkup = () => ASSETS.bootMarkup;

/* The server address the packaged app uses.

   The address built into the APK is only a first guess. The same APK is used
   on the phone that runs the server (Termux) and on a phone that reaches it
   over Wi-Fi, so the address is kept in localStorage and can be changed in the
   app without a new build. When the built-in address does not answer, the page
   also tries the phone's own localhost: the server on the same device. */
function serverScript(apiBase, platform) {
  return `(function () {
  var KEY = 'fluentify.server';
  var baked = ${JSON.stringify(apiBase)};
  var android = ${JSON.stringify(platform === 'android')};
  var list = [];
  function add(url) {
    url = String(url || '').trim().replace(/\\/+$/, '');
    if (!url || list.indexOf(url) >= 0) return;
    list.push(url);
  }
  var saved = '';
  try { saved = localStorage.getItem(KEY) || ''; } catch (e) { saved = ''; }
  add(saved);
  add(baked);
  if (android) { add('http://localhost:8765'); add('http://127.0.0.1:8765'); }
  var server = window.FLUENTIFY_SERVER = {
    key: KEY, baked: baked, saved: saved, base: list[0] || '',
    candidates: list, changed: false,
    set: function (url) {
      url = String(url || '').trim().replace(/\\/+$/, '');
      if (!/^https?:\\/\\//.test(url)) return false;
      try { localStorage.setItem(KEY, url); } catch (e) { return false; }
      return true;
    },
    use: function (url) {
      url = String(url || '').trim().replace(/\\/+$/, '');
      if (!url || url === server.base) return;
      server.base = url; server.changed = true;
      if (window.CLOUD_CONFIG) window.CLOUD_CONFIG.apiBase = url;
      if (window.Cloud && Cloud.useServer) Cloud.useServer(url);
      document.dispatchEvent(new CustomEvent('fluentify:server', {detail: {base: url}}));
    }
  };
  if (window.CLOUD_CONFIG) window.CLOUD_CONFIG.apiBase = server.base;
})();`;
}

/* Sent to the server for every content call when the page is not served by it.
   Assets (fonts, pictures, the spell files) stay local: only /api/ leaves.
   The address is read on every call, because the app may find a better one. */
function apiRedirect() {
  return [
    '(function () {',
    '  var original = window.fetch.bind(window);',
    '  window.fetch = function (input, init) {',
    "    var base = (window.CLOUD_CONFIG && window.CLOUD_CONFIG.apiBase) || '';",
    "    if (base && typeof input === 'string' && input.charAt(0) === '/') {",
    "      input = base + input;",
    "    }",
    '    return original(input, init);',
    '  };',
    '})();',
  ].join('\n');
}

/* Probe all candidate addresses in parallel; the first ok answer wins and
   freezes the choice for this run (server.use guards duplicates). Worst
   case is one 2.5 s timeout instead of N x 4 s sequential waits.
   One discovery run per page load; NET_ALERT keeps liveness after that. */
const SERVER_PROBE = `
(function () {
  var server = window.FLUENTIFY_SERVER;
  if (!server || !window.CLOUD_CONFIG || window.CLOUD_CONFIG.platform !== 'android') return;
  if (server.candidates.length < 2) return;
  var won = false;
  server.candidates.forEach(function (url) {
    var done = false;
    var timer = setTimeout(function () { done = true; }, 2500);
    fetch(url + '/health/live', {cache: 'no-store', credentials: 'omit'})
      .then(function (res) {
        clearTimeout(timer);
        if (done || won || !res.ok) return;
        won = true;
        server.use(url);
      })
      .catch(function () { clearTimeout(timer); });
  });
})();`;


/* The offline banner. It is quiet while the server answers, and it says in
   English and Persian that this page is the local copy when it does not. */
const NET_ALERT = `
(function () {
  function base() { return (window.CLOUD_CONFIG && window.CLOUD_CONFIG.apiBase) || ''; }
  var el = null, down = false;
  function paint() {
    if (!down) { if (el) { el.remove(); el = null; } return; }
    if (el) return;
    el = document.createElement('div');
    el.id = 'netalert';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);' +
      'z-index:100000;max-width:calc(100% - 24px);padding:9px 14px;border-radius:12px;' +
      'background:#7c2f2b;color:#fffdf5;font:13px/1.45 system-ui,sans-serif;' +
      'box-shadow:0 10px 30px -12px rgba(0,0,0,.6);text-align:center';
    var label = document.createElement('span');
    label.textContent = 'No connection to the server (' + (base() || 'built-in address') +
      '). You are using the offline copy. ' +
      '\\u0627\\u062a\\u0635\\u0627\\u0644 \\u0628\\u0647 \\u0633\\u0631\\u0648\\u0631 \\u0628\\u0631\\u0642\\u0631\\u0627\\u0631 \\u0646\\u06cc\\u0633\\u062a.';
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Server';
    button.style.cssText = 'margin-left:10px;padding:3px 11px;border-radius:8px;' +
      'border:1px solid rgba(255,255,255,.65);background:transparent;color:inherit;' +
      'font:inherit;cursor:pointer';
    button.addEventListener('click', function () {
      var answer = window.prompt('Server address, for example http://localhost:8765', base());
      if (!answer) return;
      if (!window.FLUENTIFY_SERVER || !window.FLUENTIFY_SERVER.set(answer)) {
        window.alert('Give a full address that starts with http:// or https://.');
        return;
      }
      location.reload();
    });
    el.appendChild(label);
    el.appendChild(button);
    document.body.appendChild(el);
  }
  var failures = 0;
  var checking = false;
  var backoffMs = 30000;
  function set(next) { down = next; paint(); }
  function result(ok) {
    if (ok) { failures = 0; backoffMs = 30000; set(false); return; }
    failures += 1;
    /* One slow answer at start-up is not an outage. Two in a row is. */
    if (failures >= 2) set(true);
  }
  function check() {
    if (checking || document.hidden) return; /* one check at a time; none in background */
    checking = true;
    var url = base() + '/health/live';
    var timer = setTimeout(function () { checking = false; result(false); }, 8000);
    fetch(url, {cache: 'no-store', credentials: 'omit'})
      .then(function (res) { clearTimeout(timer); checking = false; result(res.ok); })
      .catch(function () { clearTimeout(timer); checking = false; result(false); });
  }
  /* Bounded retry with backoff while the server is down; steady 30 s
     cadence while it is up. Jitter avoids lock-step across devices. */
  function schedule() {
    var delay = down ? Math.min(backoffMs, 120000) : 30000;
    backoffMs = Math.min(backoffMs * 2, 120000);
    var jitter = Math.floor(Math.random() * 3000);
    setTimeout(function () { check(); schedule(); }, delay + jitter);
  }
  document.addEventListener('fluentify:net', function (event) {
    var status = event.detail && event.detail.status;
    if (status === 'offline') set(true);
    else if (status === 'server-unavailable') check();
    else if (status === 'online') set(false);
  });
  window.addEventListener('online', check);
  window.addEventListener('offline', function () { set(true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  setTimeout(check, 1500);
  schedule();
})();
`;

/* The rendered page depends only on (platform, apiBase), and both come from
   the request line or the environment, not from the user. Cache one copy
   per pair so repeat visits skip the replaces entirely. Bounded: at most
   a handful of pairs exist in practice (web/android x one apiBase). */
const pageCache = new Map();
function renderPage(platform = 'web', apiBase = '') {
  const key = `${platform}|${apiBase}`;
  const hit = pageCache.get(key);
  if (hit !== undefined) return hit;
  const rendered = renderPageUncached(platform, apiBase);
  if (pageCache.size < 16) pageCache.set(key, rendered);
  return rendered;
}

function renderPageUncached(platform = 'web', apiBase = '') {
  const cloud = {
    enabled: true,
    apiBase: String(apiBase || '').replace(/\/+$/, ''),
    version: config.APP_VERSION,
    platform: platform === 'android' ? 'android' : 'web',
    environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    graceDays: 14,
  };
  const extras = [serverScript(cloud.apiBase, cloud.platform), apiRedirect(),
    NET_ALERT, SERVER_PROBE].join('\n');
  const appBase = platform === 'android' ? '' : '/app';
  return template
    .replace('/*__STT_CONFIG__*/', `window.STT_CONFIG = ${JSON.stringify(stt())};`)
    .replace('/*__LOCAL_CHAT__*/', () => `window.FluentifyLocalChat = ${LOCAL_CHAT_JSON};`)
    .replace('/*__CLOUD_CONFIG__*/', () => `window.CLOUD_CONFIG = ${JSON.stringify(cloud)};\nwindow.__FF_APP_BASE__ = ${JSON.stringify(appBase)};\n${extras}`)
    .replace('/*__CLOUD_JS__*/', () => cloudJs())
    .replace('/*__ADULTS_UI__*/', () => adultsJs().split('</' + 'script').join('<\\/script'))
    .replace('/*__BOOT__*/', () => bootJs())
    .replace('/*__HOME_CSS__*/', () => homeCss())
    .replace('/*__BOOT_CSS__*/', () => bootCss())
    .replace('<!--__BOOT_MARKUP__-->', () => bootMarkup())
    .replace(/__APP_VERSION__/g, BUILD);
}

/* The offline tutor dictionary, loaded only when a chat needs it. */
function localChatScript() {
  return `window.FluentifyLocalChat = ${LOCAL_CHAT_JSON};\n`;
}

/* The service worker, with this build's cache name filled in. */
function swScript() {
  try {
    return fs.readFileSync(path.join(config.ROOT, 'web', 'sw.js'), 'utf8')
      .replace(/__APP_VERSION__/g, BUILD);
  } catch (e) {
    return '';
  }
}

module.exports = {
  renderPage,
  localChatScript,
  get swScript() { return swScript(); },
  get build() { return BUILD; },
  get adminTemplate() { return getAdminTemplate(); },
};
