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
const config = require('./config');

const VIEWS = path.join(__dirname, 'views');
const template = fs.readFileSync(path.join(VIEWS, 'page.html'), 'utf8');
const adminTemplate = fs.readFileSync(path.join(VIEWS, 'admin.html'), 'utf8');

const readAsset = (rel, fallback) => {
  try {
    return fs.readFileSync(path.join(config.ROOT, rel), 'utf8');
  } catch (e) {
    return fallback;
  }
};

const stt = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(config.ROOT, 'stt.json'), 'utf8'));
  } catch (e) {
    return { enabled: false, language: { default: 'en-GB' }, web: {}, cli: {} };
  }
};

const cloudJs = () => readAsset('web/cloud/cloud.js',
  'window.Cloud = {enabled:false, start(){}, cached(){return null;}, content:{cached(){return Promise.resolve(null);}, check(){return Promise.resolve({});}}};\n');
const adultsJs = () => readAsset('web/app/adults.js', '/* web/app/adults.js is missing */\n');
const homeCss = () => readAsset('web/home.css', '/* web/home.css is missing */\n');
const bootJs = () => readAsset('web/boot/boot.js',
  "const Boot={say(){},step(){},ready(){},hide(){}};const _b=document.getElementById('boot');if(_b)_b.classList.add('gone');\n");
const bootCss = () => readAsset('web/boot/boot.css', '/* web/boot/boot.css is missing */\n');
const bootMarkup = () => readAsset('web/boot/boot.html',
  '<div class="boot" id="boot" role="status" aria-live="polite" aria-label="Loading Fluentify"></div>');

/* Sent to the server for every content call when the page is not served by it.
   Assets (fonts, pictures, the spell files) stay local: only /api/ leaves. */
function apiRedirect(apiBase) {
  if (!apiBase) return '';
  return [
    '(function () {',
    `  var base = ${JSON.stringify(apiBase)};`,
    '  var original = window.fetch.bind(window);',
    '  window.fetch = function (input, init) {',
    "    if (typeof input === 'string' && input.charAt(0) === '/' &&",
    "        input.indexOf('/api/v1') !== 0) { input = base + input; }",
    '    return original(input, init);',
    '  };',
    '})();',
  ].join('\n');
}

/* The offline banner. It is quiet while the server answers, and it says in
   English and Persian that this page is the local copy when it does not. */
const NET_ALERT = `
(function () {
  var base = (window.CLOUD_CONFIG && window.CLOUD_CONFIG.apiBase) || '';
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
    el.textContent = 'No connection to the server. You are using the offline copy. ' +
      '\\u0627\\u062a\\u0635\\u0627\\u0644 \\u0628\\u0647 \\u0633\\u0631\\u0648\\u0631 \\u0628\\u0631\\u0642\\u0631\\u0627\\u0631 \\u0646\\u06cc\\u0633\\u062a.';
    document.body.appendChild(el);
  }
  var failures = 0;
  function set(next) { down = next; paint(); }
  function result(ok) {
    if (ok) { failures = 0; set(false); return; }
    failures += 1;
    /* One slow answer at start-up is not an outage. Two in a row is. */
    if (failures >= 2) set(true);
  }
  function check() {
    var url = base + '/health/live';
    var timer = setTimeout(function () { result(false); }, 8000);
    fetch(url, {cache: 'no-store', credentials: 'omit'})
      .then(function (res) { clearTimeout(timer); result(res.ok); })
      .catch(function () { clearTimeout(timer); result(false); });
  }
  document.addEventListener('fluentify:net', function (event) {
    var status = event.detail && event.detail.status;
    if (status === 'offline') set(true);
    else if (status === 'server-unavailable') check();
    else if (status === 'online') set(false);
  });
  window.addEventListener('online', check);
  window.addEventListener('offline', function () { set(true); });
  setTimeout(check, 1500);
  setInterval(check, 15000);
})();
`;

function renderPage(platform = 'web', apiBase = '') {
  const cloud = {
    enabled: true,
    apiBase: String(apiBase || '').replace(/\/+$/, ''),
    version: config.APP_VERSION,
    platform: platform === 'android' ? 'android' : 'web',
    environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    graceDays: 14,
  };
  const extras = `\n${apiRedirect(cloud.apiBase)}\n${NET_ALERT}\n`;
  return template
    .replace('/*__STT_CONFIG__*/', `window.STT_CONFIG = ${JSON.stringify(stt())};`)
    .replace('/*__CLOUD_CONFIG__*/', `window.CLOUD_CONFIG = ${JSON.stringify(cloud)};${extras}`)
    .replace('/*__CLOUD_JS__*/', () => cloudJs())
    .replace('/*__ADULTS_UI__*/', () => adultsJs())
    .replace('/*__BOOT__*/', () => bootJs())
    .replace('/*__HOME_CSS__*/', () => homeCss())
    .replace('/*__BOOT_CSS__*/', () => bootCss())
    .replace('<!--__BOOT_MARKUP__-->', () => bootMarkup());
}

module.exports = { renderPage, adminTemplate };
