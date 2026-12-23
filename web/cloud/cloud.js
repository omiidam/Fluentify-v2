/* Fluentify cloud client.
 *
 * One place that knows where the API is, how a request is authenticated and
 * what to do when it cannot be reached. The page keeps its offline behaviour:
 * if this module cannot talk to the server, every exported call resolves to a
 * failure value and the learner keeps working from local content.
 *
 * Tokens: the access token lives in memory. On the web the refresh token is an
 * HttpOnly cookie the script cannot read; on Android it is written through the
 * native secure bridge when that bridge exists. Nothing is put in
 * localStorage except public bootstrap state and the sync cursor.
 */
const Cloud = (() => {
  'use strict';
  const CFG = Object.assign({
    enabled: false, apiBase: '', version: '1.0.0', platform: 'web',
    environment: 'development', graceDays: 14,
  }, window.CLOUD_CONFIG || {});
  /* The packaged Android app knows its installed versionName. Prefer it over
     the page's build-time value so an updated APK never sees a stale version. */
  function currentVersion() {
    try {
      const bridge = window.AndroidApp;
      if (bridge && typeof bridge.version === 'function') {
        const v = String(bridge.version() || '').trim();
        if (v) return v;
      }
    } catch (e) { /* not the Android app */ }
    return CFG.version;
  }
  /* Read for every call, not frozen at load: the packaged app may find a
     different server address a moment after the page opens. */
  const base = () => (CFG.apiBase || '') + '/api/v1';
  const CACHE = 'fluentify.cloud.bootstrap.v1';
  const META = 'fluentify.cloud.meta.v1';
  const DISMISSED = 'fluentify.cloud.dismissed.v1';
  const ANDROID = /Android/i.test(navigator.userAgent) && !!window.AndroidSecure;
  /* The packaged APK serves its page from localhost and calls the API on the
     server's origin, so its HttpOnly cookie is not sent. There, and only
     there, the refresh token is kept in localStorage instead. */
  const PACKAGED = CFG.platform === 'android' &&
    (!!window.Capacitor || /^(localhost|127\.0\.0\.1)$/.test(location.hostname));
  const REFRESH_STORE = 'fluentify.cloud.refresh.v1';

  let access = null;
  let profile = null;
  let boot = null;
  let refreshing = null;
  let state = {status: navigator.onLine ? 'online' : 'offline',
               lastOk: 0, lastError: ''};
  let meta = null;
  let banner = null;
  let updateGate = null;
  let gateKeydown = null;
  let gateSignature = '';
  let annTimer = 0;
  let annPaused = false;
  let annIndex = 0;
  let annCount = 0;

  class CloudError extends Error {
    constructor(code, message, status) {
      super(message); this.code = code; this.status = status || 0;
    }
  }

  const read = (key, fallback) => {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch (e) { return fallback; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private */ }
  };
  function readMeta() {
    const raw = read(META, {}) || {};
    return {cursor: Number(raw.cursor) || 0, lastSync: Number(raw.lastSync) || 0,
            pending: Number(raw.pending) || 0, verifiedAt: Number(raw.verifiedAt) || 0,
            user: raw.user || '', contentVersion: Number(raw.contentVersion) || 0,
            bootEtag: raw.bootEtag || '', manifestEtag: raw.manifestEtag || '',
            bootCheckedAt: Number(raw.bootCheckedAt) || 0,
            contentCheckedAt: Number(raw.contentCheckedAt) || 0};
  }
  function saveMeta() { write(META, meta); }
  meta = readMeta();

  function setState(status, detail) {
    state.status = status;
    if (detail) state.lastError = detail;
    document.dispatchEvent(new CustomEvent('fluentify:net', {detail: {status, ...state}}));
  }

  function isOnline() { return navigator.onLine && state.status !== 'offline'; }

  /* ----------------------------------------------------------- transport */
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function request(path, options) {
    const opts = options || {};
    if (!CFG.enabled) throw new CloudError('disabled', 'The online service is not configured.', 0);
    const retries = opts.retries === undefined
      ? ((opts.method || 'GET') === 'GET' ? 2 : 0) : opts.retries;
    const headers = Object.assign({
      'Accept': 'application/json',
      'X-Fluentify-Platform': CFG.platform,
      'X-Fluentify-Version': currentVersion(),
      'X-Fluentify-Client': CFG.platform === 'android' ? 'android' : 'web',
    }, opts.headers || {});
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.auth !== false && access) headers['Authorization'] = 'Bearer ' + access;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), opts.timeout || 12000) : null;
    let res;
    try {
      res = await fetch(base() + path, {
        method: opts.method || 'GET',
        credentials: 'include',
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller ? controller.signal : undefined,
      });
    } catch (err) {
      if (retries > 0 && navigator.onLine) {
        await sleep(250 * (3 - retries) + Math.random() * 250);
        return request(path, Object.assign({}, opts, {retries: retries - 1}));
      }
      setState(navigator.onLine ? 'server-unavailable' : 'offline', String(err && err.message || err));
      throw new CloudError('network', 'The server could not be reached.', 0);
    } finally {
      if (timer) clearTimeout(timer);
    }
    const etag = res.headers.get('ETag') || '';
    const wrap = (data, notModified) => opts.meta
      ? {data, etag, notModified: !!notModified} : data;
    if (res.status === 304) {
      setState('online');
      state.lastOk = Date.now();
      return wrap(null, true);
    }
    let payload = null;
    try { payload = await res.json(); } catch (e) { payload = null; }
    if (res.status === 401 && opts.auth !== false && !opts.retried) {
      const ok = await refresh();
      if (ok) return request(path, Object.assign({}, opts, {retried: true}));
    }
    if (!res.ok) {
      const error = (payload && payload.error) || {};
      if (res.status >= 500) {
        if (retries > 0) {
          await sleep(250 * (3 - retries) + Math.random() * 250);
          return request(path, Object.assign({}, opts, {
            retries: retries - 1, retried: opts.retried}));
        }
        setState('server-unavailable');
      }
      throw new CloudError(error.code || 'http_' + res.status,
        error.message || 'The request failed.', res.status);
    }
    setState('online');
    state.lastOk = Date.now();
    const data = payload && typeof payload === 'object' && 'data' in payload ? payload.data : payload;
    return wrap(data, false);
  }

  /* ------------------------------------------------------------ session */
  async function saveRefresh(raw) {
    if (!raw) return;
    if (ANDROID && window.AndroidSecure && window.AndroidSecure.set) {
      try { window.AndroidSecure.set('refresh', raw); } catch (e) { /* not fatal */ }
    } else if (PACKAGED) {
      try { localStorage.setItem(REFRESH_STORE, raw); } catch (e) { /* private */ }
    }
  }
  async function refreshToken() {
    if (ANDROID && window.AndroidSecure && window.AndroidSecure.get) {
      try { return window.AndroidSecure.get('refresh') || ''; } catch (e) { return ''; }
    }
    if (PACKAGED) {
      try { return localStorage.getItem(REFRESH_STORE) || ''; } catch (e) { return ''; }
    }
    return '';
  }

  async function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const raw = await refreshToken();
        const data = await request('/auth/refresh', {
          method: 'POST', auth: false, retried: true,
          body: raw ? {refresh_token: raw} : {},
        });
        access = data.access_token;
        if (data.user) profile = data.user;
        await saveRefresh(data.refresh_token);
        touchVerified();
        return true;
      } catch (e) {
        access = null; profile = null;
        return false;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  function touchVerified() {
    meta.verifiedAt = Date.now();
    meta.user = profile ? profile.username : meta.user;
    saveMeta();
  }

  function signedIn() {
    return !!(profile || (boot && boot.account));
  }

  async function login(identifier, password, device) {
    const data = await request('/auth/login', {
      method: 'POST', auth: false,
      body: {identifier, password, device: device || deviceInfo()},
    });
    access = data.access_token;
    profile = data.user;
    await saveRefresh(data.refresh_token);
    touchVerified();
    document.dispatchEvent(new CustomEvent('fluentify:cloud-signed-in', {detail: data.user}));
    return data.user;
  }

  async function register(fields) {
    const data = await request('/auth/register', {
      method: 'POST', auth: false,
      body: Object.assign({}, fields, {device: deviceInfo()}),
    });
    access = data.access_token;
    profile = data.user;
    await saveRefresh(data.refresh_token);
    touchVerified();
    document.dispatchEvent(new CustomEvent('fluentify:cloud-signed-in', {detail: data.user}));
    return data.user;
  }

  async function logout() {
    const raw = await refreshToken();
    try {
      await request('/auth/logout', {method: 'POST', auth: false,
        body: raw ? {refresh_token: raw} : {}});
    } catch (e) { /* the local session is cleared regardless */ }
    access = null; profile = null;
    if (ANDROID && window.AndroidSecure && window.AndroidSecure.clear) {
      try { window.AndroidSecure.clear('refresh'); } catch (e) { /* ignore */ }
    }
    if (PACKAGED) {
      try { localStorage.removeItem(REFRESH_STORE); } catch (e) { /* ignore */ }
    }
    document.dispatchEvent(new CustomEvent('fluentify:cloud-signed-out'));
  }

  async function me() {
    if (!CFG.enabled) return null;
    if (!access && !(await refresh())) return null;
    const data = await request('/me');
    profile = data.user;
    return data;
  }

  function deviceInfo() {
    let id = '';
    try { id = localStorage.getItem('fluentify.device') || ''; } catch (e) { id = ''; }
    if (!id) {
      const bytes = new Uint8Array(12);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
      id = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem('fluentify.device', id); } catch (e) { /* private */ }
    }
    return {id, label: (navigator.platform || 'device').slice(0, 60),
            platform: CFG.platform, user_agent: navigator.userAgent};
  }

  /* ---------------------------------------------------------- bootstrap */
  function cachedBootstrap() { return boot || read(CACHE, null); }

  function validOffline() {
    const at = meta.verifiedAt || (cachedBootstrap() && cachedBootstrap()._fetchedAt) || 0;
    return !!at && Date.now() - at < CFG.graceDays * 86400000;
  }

  async function bootstrap(options) {
    if (!CFG.enabled) return cachedBootstrap();
    const opts = options || {};
    try {
      const headers = {};
      if (!opts.force && meta.bootEtag) headers['If-None-Match'] = meta.bootEtag;
      const result = await request('/app/bootstrap', {auth: false, headers,
        allow304: true, meta: true, timeout: 8000});
      meta.bootCheckedAt = Date.now();
      if (result.notModified) {
        if (result.etag) meta.bootEtag = result.etag;
        saveMeta();
        if (opts.quiet) applyUpdateGate();
        else { renderChrome(); applyFeatures(); }
        paintSync();
        return cachedBootstrap();
      }
      const data = result.data || {};
      if (result.etag) meta.bootEtag = result.etag;
      boot = Object.assign({}, data, {_fetchedAt: Date.now()});
      write(CACHE, boot);
      if (data.account) {
        profile = Object.assign({}, profile || {}, data.account);
        meta.verifiedAt = Date.now();
        meta.user = data.account.username || meta.user;
      }
      saveMeta();
      renderChrome();
      applyFeatures();
      paintSync();
      return boot;
    } catch (e) {
      const cached = cachedBootstrap();
      setState(navigator.onLine ? 'server-unavailable' : 'offline', e.message);
      /* The last good bootstrap still carries the admin's announcements,
         maintenance notice and feature flags. Paint them from the cache. */
      if (opts.quiet) applyUpdateGate();
      else { renderChrome(); applyFeatures(); }
      paintSync();
      return cached;
    }
  }

  function feature(key) {
    const b = cachedBootstrap();
    return !(b && b.features && b.features[key] === false);
  }

  function applyFeatures() {
    const b = cachedBootstrap();
    if (!b || !b.features) return;
    document.body.dataset.cloudFeatures = Object.keys(b.features)
      .filter((k) => b.features[k]).join(' ');
    document.querySelectorAll('[data-cloud-feature]').forEach((node) => {
      const allowed = b.features[node.dataset.cloudFeature] !== false;
      node.hidden = !allowed;
      if ('disabled' in node) node.disabled = !allowed;
    });
    document.dispatchEvent(new CustomEvent('fluentify:features', {detail: b.features}));
  }

  /* ------------------------------------------------------------- update */
  function update() {
    const b = cachedBootstrap();
    const app = b && b.application;
    if (!app || !app.latest_version) return null;
    const cmp = (a, c) => {
      const x = String(a).split('.').map(Number), y = String(c).split('.').map(Number);
      for (let i = 0; i < 3; i += 1) {
        if ((x[i] || 0) > (y[i] || 0)) return 1;
        if ((x[i] || 0) < (y[i] || 0)) return -1;
      }
      return 0;
    };
    const version = currentVersion();
    const available = cmp(app.latest_version, version) > 0;
    const belowMinimum = cmp(app.minimum_version, version) > 0;
    /* Every new version is required: the learner must update to continue. */
    const required = belowMinimum || available;
    return {available, required, current: version, latest: app.latest_version,
            minimum: app.minimum_version, policy: app.update_policy,
            notesEn: app.notes_en, notesFa: app.notes_fa, store: app.store_url};
  }

  /* ---------------------------------------------------- required update gate
   * One centered card, pure DOM and one small style block. It blocks the app
   * until the learner updates: no close button, no outside click, Escape and
   * Tab stay inside the card, and everything behind it is inert. The styles
   * use only local system fonts (Vazirmatn if the page already loaded it). */

  function removeUpdateGate() {
    if (gateKeydown) {
      document.removeEventListener('keydown', gateKeydown, true);
      gateKeydown = null;
    }
    if (updateGate && updateGate.parentNode) updateGate.parentNode.removeChild(updateGate);
    updateGate = null;
    gateSignature = '';
    const style = document.getElementById('cug-style');
    if (style) style.remove();
    document.querySelectorAll('[data-cug-inert]').forEach((el) => {
      try { el.inert = false; } catch (e) { /* old WebView */ }
      el.removeAttribute('inert');
      delete el.dataset.cugInert;
    });
    try {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      delete document.body.dataset.updateRequired;
    } catch (e) { /* no body yet */ }
  }

  function inertBackground() {
    if (!updateGate) return;
    Array.from(document.body.children).forEach((el) => {
      if (el === updateGate || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
      if (el.id === 'cug-style') return;
      try { el.inert = true; } catch (e) { /* old WebView */ }
      el.setAttribute('inert', '');
      el.dataset.cugInert = '1';
    });
  }

  function updateGateStyle() {
    if (document.getElementById('cug-style')) return;
    const style = document.createElement('style');
    style.id = 'cug-style';
    style.textContent =
      '#cloud-update-gate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' +
      'padding:18px;background:rgba(10,14,22,.78);font-family:Vazirmatn,Tahoma,system-ui,-apple-system,"Segoe UI",sans-serif;' +
      'direction:rtl;overscroll-behavior:contain;animation:cugFade .16s ease-out}' +
      '#cloud-update-gate *{box-sizing:border-box}' +
      '#cloud-update-gate .cug-card{width:min(430px,100%);background:#fffdf8;color:#1b2336;border:1px solid #ddd5c2;' +
      'border-radius:22px;padding:26px 22px 18px;box-shadow:0 24px 70px rgba(0,0,0,.38);text-align:right;position:relative;' +
      'overflow:hidden;animation:cugIn .18s ease-out}' +
      '#cloud-update-gate .cug-card::before{content:"";position:absolute;inset:0 0 auto 0;height:5px;' +
      'background:linear-gradient(90deg,#2f5d8a,#3f7d5b)}' +
      '#cloud-update-gate .cug-icon{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;margin-bottom:14px;' +
      'color:#2f5d8a;background:rgba(47,93,138,.11);border:1px solid rgba(47,93,138,.18)}' +
      '#cloud-update-gate .cug-icon svg{width:24px;height:24px}' +
      '#cloud-update-gate h2{margin:0 0 8px;font-size:20px;line-height:var(--line-spacing);font-weight:800}' +
      '#cloud-update-gate p{margin:0;font-size:13.5px;line-height:var(--line-spacing);color:#4b556b}' +
      '#cloud-update-gate .cug-versions{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}' +
      '#cloud-update-gate .cug-versions span{display:flex;flex-direction:column;gap:1px;padding:7px 10px;border-radius:10px;' +
      'background:#f6f3ea;border:1px solid #e4dece;font-size:11px;color:#66708a}' +
      '#cloud-update-gate .cug-versions b{font-size:10px;font-weight:700;color:#1b2336}' +
      '#cloud-update-gate .cug-notes{padding:10px 12px;border-radius:10px;background:#f6f3ea;border:1px solid #e4dece;' +
      'font-size:12.5px;color:#4b556b;margin-bottom:14px}' +
      '#cloud-update-gate .cug-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px}' +
      '#cloud-update-gate .cug-btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 20px;' +
      'border-radius:12px;border:1px solid #2f5d8a;background:#2f5d8a;color:#fff;font:inherit;font-size:14px;font-weight:700;' +
      'text-decoration:none;cursor:pointer;flex:1 1 190px;transition:filter .12s}' +
      '#cloud-update-gate .cug-btn:hover{filter:brightness(1.07)}' +
      '#cloud-update-gate .cug-btn:disabled{opacity:.55;cursor:not-allowed;filter:none}' +
      '#cloud-update-gate .cug-recheck{border:0;background:transparent;color:#66708a;font:inherit;font-size:12px;' +
      'font-weight:700;cursor:pointer;padding:8px 4px;text-decoration:underline;text-underline-offset:3px}' +
      '#cloud-update-gate .cug-recheck:disabled{opacity:.55;cursor:progress}' +
      '#cloud-update-gate .cug-foot{margin-top:14px;padding-top:12px;border-top:1px solid #e4dece;font-size:11px;' +
      'color:#66708a;text-align:center}' +
      'html[data-theme="dark"] #cloud-update-gate .cug-card{background:#171d2a;color:#e8ecf6;border-color:#2a3346}' +
      'html[data-theme="dark"] #cloud-update-gate .cug-icon{color:#6ea8d8;background:rgba(110,168,216,.12);border-color:rgba(110,168,216,.22)}' +
      'html[data-theme="dark"] #cloud-update-gate p{color:#a6b0c6}' +
      'html[data-theme="dark"] #cloud-update-gate .cug-versions span,' +
      'html[data-theme="dark"] #cloud-update-gate .cug-notes{background:#111722;border-color:#2a3346;color:#a6b0c6}' +
      'html[data-theme="dark"] #cloud-update-gate .cug-versions b{color:#e8ecf6}' +
      'html[data-theme="dark"] #cloud-update-gate .cug-btn{border-color:#6ea8d8;background:#6ea8d8;color:#10141d}' +
      'html[data-theme="dark"] #cloud-update-gate .cug-recheck{color:#a6b0c6}' +
      'html[data-theme="dark"] #cloud-update-gate .cug-foot{border-color:#2a3346;color:#a6b0c6}' +
      '@media (prefers-color-scheme: dark){' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-card{background:#171d2a;color:#e8ecf6;border-color:#2a3346}' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-icon{color:#6ea8d8;background:rgba(110,168,216,.12);border-color:rgba(110,168,216,.22)}' +
        'html:not([data-theme="light"]) #cloud-update-gate p{color:#a6b0c6}' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-versions span,' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-notes{background:#111722;border-color:#2a3346;color:#a6b0c6}' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-versions b{color:#e8ecf6}' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-btn{border-color:#6ea8d8;background:#6ea8d8;color:#10141d}' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-recheck{color:#a6b0c6}' +
        'html:not([data-theme="light"]) #cloud-update-gate .cug-foot{border-color:#2a3346;color:#a6b0c6}' +
      '}' +
      '@keyframes cugFade{from{opacity:0}to{opacity:1}}' +
      '@keyframes cugIn{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}' +
      '@media (prefers-reduced-motion: reduce){#cloud-update-gate,#cloud-update-gate .cug-card{animation:none}}';
    document.head.appendChild(style);
  }

  function showUpdateGate(info) {
    if (!document.body) return;
    const sig = [info.current, info.latest, info.minimum, info.policy, info.store, info.notesFa, info.notesEn]
      .join('|');
    if (updateGate && document.body.contains(updateGate)) {
      if (gateSignature === sig) return;
      removeUpdateGate();
    }
    updateGateStyle();
    const card = document.createElement('div');
    card.id = 'cloud-update-gate';
    card.className = 'cug';
    card.setAttribute('role', 'alertdialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'cug-title');
    card.setAttribute('aria-describedby', 'cug-desc');
    const version = esc(info.current || currentVersion() || '');
    const minimum = esc(info.minimum || '');
    const latest = esc(info.latest || '');
    const store = String(info.store || '').trim();
    const notes = String(info.notesFa || info.notesEn || '').trim();
    const notesDir = info.notesFa ? 'rtl' : 'auto';
    const notesLang = info.notesFa ? 'fa' : 'en';
    card.innerHTML =
      '<div class="cug-card">' +
        '<div class="cug-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
          'stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v10.5"/>' +
          '<path d="m8 10.5 4 4 4-4"/><path d="M5 18.5h14"/></svg>' +
        '</div>' +
        '<h2 id="cug-title">به‌روزرسانی ضروری</h2>' +
        '<p id="cug-desc">نسخهٔ فعلی برنامه دیگر پشتیبانی نمی‌شود. برای ادامهٔ استفاده، لطفاً برنامه را به‌روزرسانی کنید.</p>' +
        '<div class="cug-versions">' +
          '<span><b>نسخهٔ شما</b>' + version + '</span>' +
          (minimum ? '<span><b>کمترین نسخهٔ پشتیبانی‌شده</b>' + minimum + '</span>' : '') +
          (latest ? '<span><b>نسخهٔ جدید</b>' + latest + '</span>' : '') +
        '</div>' +
        (notes ? '<p class="cug-notes" dir="' + notesDir + '" lang="' + notesLang + '">' + esc(notes) + '</p>' : '') +
        '<div class="cug-actions">' +
          (store
            ? '<a class="cug-btn" href="' + esc(store) + '" target="_blank" rel="noopener noreferrer">به‌روزرسانی برنامه</a>'
            : '<button class="cug-btn" type="button" disabled>به‌روزرسانی برنامه</button>') +
          '<button class="cug-recheck" type="button" data-cug-recheck>بررسی دوباره</button>' +
        '</div>' +
        '<p class="cug-foot">دسترسی به برنامه تا انجام به‌روزرسانی محدود شده است.</p>' +
      '</div>';
    document.body.appendChild(card);
    updateGate = card;
    gateSignature = sig;
    document.body.dataset.updateRequired = '1';
    try {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } catch (e) { /* no body yet */ }
    inertBackground();
    const recheck = card.querySelector('[data-cug-recheck]');
    if (recheck) recheck.addEventListener('click', async () => {
      recheck.disabled = true;
      recheck.textContent = 'در حال بررسی…';
      try { await bootstrap({force: true, quiet: true}); } catch (e) { /* keep the card */ }
      const next = update();
      if (!next || !next.required) { renderChrome(); return; }
      recheck.disabled = false;
      recheck.textContent = 'بررسی دوباره';
    });
    gateKeydown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); return; }
      if (event.key !== 'Tab') return;
      const focusables = card.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])');
      const list = Array.from(focusables).filter((node) => node.offsetParent !== null);
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', gateKeydown, true);
    setTimeout(() => {
      const focus = card.querySelector('a.cug-btn,button.cug-btn:not([disabled]),[data-cug-recheck]');
      if (focus) { try { focus.focus({preventScroll: true}); } catch (e) { focus.focus(); } }
    }, 0);
  }

  function applyUpdateGate(info) {
    const next = info || update();
    if (next && next.required) showUpdateGate(next);
    else removeUpdateGate();
    return next;
  }

  /* -------------------------------------------------------- announcements */
  function dueAnnouncements() {
    const b = cachedBootstrap();
    if (!b || !b.announcements || (b.ux && b.ux.announcements === false)) return [];
    const dismissed = read(DISMISSED, {}) || {};
    return b.announcements.filter((a) => !dismissed[a.id]);
  }

  function dismiss(id) {
    const dismissed = read(DISMISSED, {}) || {};
    dismissed[id] = Date.now();
    write(DISMISSED, dismissed);
    renderChrome();
  }

  function bannerStyle() {
    if (document.getElementById('cloudbar-style')) return;
    const style = document.createElement('style');
    style.id = 'cloudbar-style';
    style.textContent =
      '#cloudbar{position:relative;z-index:60;margin:0 0 14px;' +
      'direction:ltr;font-family:Vazirmatn,Inter,system-ui,-apple-system,"Segoe UI",sans-serif;' +
      'width:100%;max-width:none;flex:0 0 auto;box-sizing:border-box;' +
      'padding:0 0 0 0;font-size:13px;line-height:var(--line-spacing)}' +
      '#cloudbar:empty{display:none}' +
      /* Home is the dashboard: the banner is a block on it, the same width and
         the same card shape as the section cards, not a small strip and not
         anything taller than the content it sits in. */
      '#hpanel.open > #cloudbar{margin:0 0 16px;position:relative;z-index:1;max-width:100%;width:100%}' +
      '.cloud-ann-shell{position:relative;overflow:hidden;border-radius:20px;width:100%;max-width:100%;' +
      'box-sizing:border-box;' +
      'border:1px solid var(--line2,rgba(43,48,73,.2));' +
      'background:radial-gradient(130% 180% at 100% 0%,rgba(255,255,255,.65),transparent 55%),' +
      'linear-gradient(135deg,var(--surf-1,#fffdf8) 0%,var(--surf-2,#f6f3ea) 100%);' +
      'box-shadow:0 20px 44px -28px rgba(15,23,42,.5),0 4px 14px rgba(15,23,42,.05),' +
      'inset 0 1px 0 rgba(255,255,255,.75)}' +
      '.cloud-ann-vp{overflow:hidden;width:100%}' +
      '.cloud-ann-track{display:flex;width:100%;will-change:transform;' +
      'transition:transform .65s cubic-bezier(.22,.8,.25,1)}' +
      /* Each announcement gets its own color, always. The severity only picks
         the family; a row never falls back to one shared blue. */
      '.cloud-ann[data-severity="info"]{--ca:#2f4f9e;--ca2:#5b82dc;--ca-ink:#27407f;--ca-soft:rgba(47,79,158,.09);--ca-line:rgba(47,79,158,.26)}' +
      '.cloud-ann{--ca:#2f4f9e;--ca2:#5b82dc;--ca-ink:#27407f;--ca-soft:rgba(47,79,158,.08);--ca-line:rgba(47,79,158,.22);' +
      'position:relative;flex:0 0 100%;min-width:0;overflow:hidden;display:grid;' +
      'grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:16px;' +
      'padding:18px 18px 18px 24px;' +
      'background:linear-gradient(100deg,var(--ca-soft) 0%,transparent 40%)}' +
      '.cloud-ann::before{content:"";position:absolute;inset:0 auto 0 0;width:4px;' +
      'background:linear-gradient(180deg,var(--ca),var(--ca2))}' +
      '.cloud-ann::after{content:"";position:absolute;right:-44px;top:-72px;width:170px;height:170px;' +
      'border-radius:50%;background:var(--ca-soft);pointer-events:none}' +
      '.cloud-ann[data-severity="notice"]{--ca:#0d7a70;--ca2:#2cc0ad;--ca-ink:#0a5f57;--ca-soft:rgba(13,122,112,.09);--ca-line:rgba(13,122,112,.24)}' +
      '.cloud-ann[data-severity="warning"]{--ca:#b45309;--ca2:#f0a63a;--ca-ink:#8a3f06;--ca-soft:rgba(180,83,9,.10);--ca-line:rgba(180,83,9,.26)}' +
      '.cloud-ann[data-severity="maintenance"]{--ca:#9a4a12;--ca2:#e08a2e;--ca-ink:#7a390b;--ca-soft:rgba(154,74,18,.10);--ca-line:rgba(154,74,18,.26)}' +
      '.cloud-ann[data-severity="update"]{--ca:#5b3fc4;--ca2:#9276ec;--ca-ink:#4930a3;--ca-soft:rgba(91,63,196,.09);--ca-line:rgba(91,63,196,.24)}' +
      '.cloud-ann-ico{position:relative;z-index:1;width:44px;height:44px;border-radius:14px;display:grid;' +
      'place-items:center;color:#fff;background:linear-gradient(145deg,var(--ca),var(--ca2));' +
      'box-shadow:0 10px 22px -10px var(--ca),inset 0 1px 0 rgba(255,255,255,.35)}' +
      '.cloud-ann-ico svg{width:22px;height:22px}' +
      '.cloud-ann-body{position:relative;z-index:1;min-width:0;display:flex;flex-direction:column;gap:10px}' +
      '.cloud-ann-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
      '.cloud-ann-tag{display:inline-flex;align-items:center;gap:7px;padding:3px 10px 3px 9px;border-radius:999px;' +
      'border:1px solid var(--ca-line);background:var(--ca-soft);color:var(--ca-ink);' +
      'font:700 11px/1.5 Inter,Vazirmatn,system-ui,sans-serif;letter-spacing:.01em}' +
      '.cloud-ann-tag::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--ca);' +
      'box-shadow:0 0 0 3px var(--ca-soft);flex:0 0 auto}' +
      /* One line, one column. Each language is a full-width line under the
         other, so the block is tall enough to be a real card and the two
         languages never wrap or squeeze. */
      '.cloud-ann-langs{display:flex;flex-direction:column;gap:7px;width:100%}' +
      '.cloud-ann-langs.solo{display:flex;flex-direction:column;gap:0}' +
      '.cloud-ann-langs.solo{grid-template-columns:minmax(0,1fr)}' +
      '.cloud-ann-col{display:flex;flex-direction:column;gap:4px;min-width:0}' +
      '.cloud-ann-col + .cloud-ann-col{border-top:1px solid var(--ca-line);padding:7px 0 0 0;margin:0 0 0 0}' +
      '.cloud-ann-lang{display:inline-flex;align-items:center;font:700 9.5px/1.2 Inter,system-ui,sans-serif;' +
      'letter-spacing:.14em;text-transform:uppercase;color:var(--ca)}' +
      '.cloud-ann-lang.fa{font:700 10.5px/1.2 Vazirmatn,Tahoma,sans-serif;letter-spacing:0}' +
      '.cloud-ann-en,.cloud-ann-fa{margin:0;color:var(--ink,#1b2336);unicode-bidi:isolate}' +
      '.cloud-ann-en{direction:ltr;text-align:left;font:600 14px/1.55 Inter,system-ui,sans-serif;letter-spacing:-.005em}' +
      '.cloud-ann-fa{direction:rtl;text-align:right;font:500 13.5px/1.85 Vazirmatn,Tahoma,sans-serif;color:var(--ink-2,#3f4a6b)}' +
      '.cloud-ann-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
      '.cloud-ann-link{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;padding:7px 14px;' +
      'border-radius:999px;border:0;background:linear-gradient(135deg,var(--ca),var(--ca2));color:#fff;' +
      'font:700 11.5px/1.25 Inter,Vazirmatn,system-ui,sans-serif;text-decoration:none;' +
      'box-shadow:0 8px 18px -10px var(--ca);transition:transform .15s,filter .15s}' +
      '.cloud-ann-link svg{width:13px;height:13px;flex:0 0 auto}' +
      '.cloud-ann-link:hover{filter:brightness(1.06);transform:translateY(-1px)}' +
      '.cloud-ann-link:focus-visible{outline:2px solid var(--focus,#3c405b);outline-offset:2px}' +
      '.cloud-ann-x{position:relative;z-index:1;width:32px;height:32px;border-radius:50%;' +
      'border:1px solid var(--line2,rgba(43,48,73,.2));background:rgba(255,255,255,.7);color:var(--ink-3,#55607e);' +
      'cursor:pointer;display:grid;place-items:center;padding:0;flex:0 0 auto;' +
      'box-shadow:0 2px 8px rgba(15,23,42,.05);transition:background .15s,color .15s,border-color .15s}' +
      '.cloud-ann-x svg{width:13px;height:13px}' +
      '.cloud-ann-x:hover{background:#fff;color:var(--ink,#2b3049);border-color:var(--line-strong,#cfc1a4)}' +
      '.cloud-ann-x:focus-visible{outline:2px solid var(--focus,#3c405b);outline-offset:2px}' +
      '.cloud-ann-nav{position:relative;display:flex;align-items:center;gap:10px;' +
      'padding:8px 14px 9px 20px;border-top:1px solid var(--line,rgba(43,48,73,.1));' +
      'background:linear-gradient(180deg,transparent,rgba(15,23,42,.025))}' +
      '.cloud-ann-stat{flex:1 1 auto;display:flex;align-items:center;gap:12px;min-width:0}' +
      '.cloud-ann-bar{flex:1 1 auto;height:3px;border-radius:999px;background:rgba(47,93,138,.13);overflow:hidden}' +
      '.cloud-ann-bar i{display:block;width:100%;height:100%;border-radius:inherit;' +
      'background:linear-gradient(90deg,var(--accent,#3c405b),var(--accent2,#4a4fa0));transform-origin:left;transform:scaleX(0);' +
      'animation:cloudAnnBar 5.5s linear forwards}' +
      '.cloud-ann-shell.is-paused .cloud-ann-bar i{animation-play-state:paused}' +
      '@keyframes cloudAnnBar{to{transform:scaleX(1)}}' +
      '.cloud-ann-dots{display:flex;align-items:center;gap:5px;flex:0 0 auto}' +
      '.cloud-ann-dot{width:14px;height:4px;padding:0;border:0;border-radius:999px;' +
      'background:rgba(47,93,138,.22);cursor:pointer;transition:width .25s,background .25s}' +
      '.cloud-ann-dot.on{width:24px;background:linear-gradient(90deg,var(--accent,#3c405b),var(--accent2,#4a4fa0))}' +
      '.cloud-ann-dot:focus-visible{outline:2px solid var(--focus,#3c405b);outline-offset:2px}' +
      '.cloud-ann-step{width:28px;height:28px;border-radius:50%;border:1px solid var(--line2,rgba(43,48,73,.2));' +
      'background:var(--surf-1,#fffdf8);color:var(--ink-2,#3f4a6b);display:grid;place-items:center;padding:0;' +
      'cursor:pointer;flex:0 0 auto;transition:background .15s,border-color .15s,color .15s}' +
      '.cloud-ann-step svg{width:14px;height:14px}' +
      '.cloud-ann-step:hover{background:var(--surf-2,#fff);border-color:var(--line-strong,#cfc1a4);color:var(--ink,#2b3049)}' +
      '.cloud-ann-step:focus-visible{outline:2px solid var(--focus,#3c405b);outline-offset:2px}' +
      '.cloud-ann-count{font:700 11px/1 Inter,system-ui,sans-serif;color:var(--dim,#5b6478);' +
      'letter-spacing:.04em;white-space:nowrap;font-variant-numeric:tabular-nums;flex:0 0 44px;text-align:right}' +
      '#hpanel.open .cloud-ann-count{text-align:start;flex:0 0 auto}' +
      'html[data-theme="dark"] .cloud-ann-shell{border-color:var(--line2,rgba(255,255,255,.12));' +
      'background:radial-gradient(130% 180% at 100% 0%,rgba(255,255,255,.055),transparent 55%),' +
      'linear-gradient(135deg,#1a1f2c 0%,#141821 55%,#11141c 100%);' +
      'box-shadow:0 24px 48px -30px rgba(0,0,0,.9),inset 0 1px 0 rgba(255,255,255,.06)}' +
      'html[data-theme="dark"] .cloud-ann{background:linear-gradient(100deg,var(--ca-soft) 0%,transparent 40%)}' +
      'html[data-theme="dark"] .cloud-ann[data-severity="info"]{--ca-ink:#c2d3f6}' +
      'html[data-theme="dark"] .cloud-ann[data-severity="notice"]{--ca-ink:#9be7dc}' +
      'html[data-theme="dark"] .cloud-ann[data-severity="warning"]{--ca-ink:#f6c886}' +
      'html[data-theme="dark"] .cloud-ann[data-severity="maintenance"]{--ca-ink:#f2b47b}' +
      'html[data-theme="dark"] .cloud-ann[data-severity="update"]{--ca-ink:#cfc0fb}' +
      'html[data-theme="dark"] .cloud-ann-en{color:var(--ink,#e8ecf6)}' +
      'html[data-theme="dark"] .cloud-ann-fa{color:var(--ink-2,#d7d9e2)}' +
      'html[data-theme="dark"] .cloud-ann-lang{color:var(--ca2)}' +
      'html[data-theme="dark"] .cloud-ann-x{background:rgba(255,255,255,.05);border-color:var(--line2,rgba(255,255,255,.12));' +
      'color:var(--ink-2,#d7d9e2);box-shadow:none}' +
      'html[data-theme="dark"] .cloud-ann-x:hover{background:rgba(255,255,255,.12);color:#fff}' +
      'html[data-theme="dark"] .cloud-ann-nav{background:rgba(255,255,255,.02)}' +
      'html[data-theme="dark"] .cloud-ann-bar{background:rgba(255,255,255,.10)}' +
      'html[data-theme="dark"] .cloud-ann-dot{background:rgba(255,255,255,.2)}' +
      'html[data-theme="dark"] .cloud-ann-step{background:rgba(255,255,255,.05);border-color:var(--line2,rgba(255,255,255,.12));' +
      'color:var(--ink-2,#d7d9e2)}' +
      'html[data-theme="dark"] .cloud-ann-step:hover{background:rgba(255,255,255,.12);color:#fff}' +
      '@media (max-width:640px){.cloud-ann{grid-template-columns:auto minmax(0,1fr) auto;' +
      'align-items:start;gap:10px;padding:13px 12px 13px 16px}' +
      '.cloud-ann-ico{width:36px;height:36px;border-radius:11px}' +
      '.cloud-ann-ico svg{width:18px;height:18px}' +
      '.cloud-ann-body{gap:8px}' +
      '.cloud-ann-langs{flex-direction:column;gap:4px}' +
      '.cloud-ann-col + .cloud-ann-col{border-top:1px solid var(--ca-line);' +
      'padding:5px 0 0 0;margin:0}' +
      '.cloud-ann-en{font-size:13px}' +
      '.cloud-ann-fa{font-size:12.5px}' +
      '.cloud-ann-x{width:28px;height:28px}' +
      '.cloud-ann-nav{padding:7px 10px 8px 16px;gap:8px}' +
      '.cloud-ann-stat{gap:9px}' +
      '.cloud-ann-step{width:26px;height:26px}}' +
      '@media (prefers-reduced-motion:reduce){.cloud-ann-track{transition:none}' +
      '.cloud-ann-bar i{animation:none;transform:scaleX(1)}}';
    document.head.appendChild(style);
  }

  const ANN_ICON = {
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M12 11v5.2M12 7.9h.01"/></svg>',
    notice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4a1.4 1.4 0 0 0 1.4 1.4H8l4.6 3.3V5.3L8 8.6H5.4A1.4 1.4 0 0 0 4 10Z"/><path d="M16.2 8.6a4.6 4.6 0 0 1 0 6.8M18.6 6a8 8 0 0 1 0 12"/></svg>',
    warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.2 21 19.4H3L12 4.2Z"/><path d="M12 9.6v4.6M12 16.8h.01"/></svg>',
    maintenance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.4 6.2 3.4 3.4M13 7.6l-6.7 6.7a2.4 2.4 0 1 0 3.4 3.4l6.7-6.7"/><path d="m16.5 3.5 1.6 2.7 3 .5-2.2 2.2.5 3-2.7-1.5-2.7 1.5.5-3L12 6.7l3-.5 1.5-2.7Z"/></svg>',
    update: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.8v10.4"/><path d="m8.2 10.6 3.8 3.8 3.8-3.8"/><path d="M5 18.8h14"/></svg>',
  };

  /* A small palette, one per position. Any two announcements get different
     colors, whatever their severity. */
  const TINTS = [
    {a: '#2f4f9e', b: '#5b82dc', ink: '#27407f', soft: 'rgba(47,79,158,.09)', line: 'rgba(47,79,158,.26)'},
    {a: '#1f4a36', b: '#58b98a', ink: '#143324', soft: 'rgba(31,74,54,.10)', line: 'rgba(31,74,54,.28)'},
    {a: '#0d7a70', b: '#2cc0ad', ink: '#0a5f57', soft: 'rgba(13,122,112,.10)', line: 'rgba(13,122,112,.26)'},
    {a: '#b45309', b: '#f0a63a', ink: '#8a3f06', soft: 'rgba(180,83,9,.11)', line: 'rgba(180,83,9,.28)'},
    {a: '#5b3fc4', b: '#9276ec', ink: '#4930a3', soft: 'rgba(91,63,196,.10)', line: 'rgba(91,63,196,.26)'},
    {a: '#9a4a12', b: '#e08a2e', ink: '#7a390b', soft: 'rgba(154,74,18,.11)', line: 'rgba(154,74,18,.28)'},
    {a: '#b02a5f', b: '#ec6a9a', ink: '#8d1d45', soft: 'rgba(176,42,95,.10)', line: 'rgba(176,42,95,.26)'},
    {a: '#2f6b4f', b: '#58b98a', ink: '#1f4a36', soft: 'rgba(47,107,79,.10)', line: 'rgba(47,107,79,.26)'},
  ];
  const ANN_LABEL = {
    info: 'Information · اطلاعیه',
    notice: 'Notice · اطلاعیه',
    warning: 'Warning · هشدار',
    maintenance: 'Maintenance · نگهداری',
    update: 'Update · به‌روزرسانی',
  };
  const ANN_ARROW = {
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  };

  function annCard(o) {
    const severity = ['info', 'notice', 'warning', 'maintenance', 'update'].includes(o.severity)
      ? o.severity : 'info';
    const en = String(o.en || '').trim();
    const fa = String(o.fa || '').trim();
    if (!en && !fa) return '';
    const both = en && fa;
    /* Add a fresh color per announcement from its own id, so two rows that
       share a severity still look different. */
    const tint = (Math.abs(Number(String(o.dismiss || '0').replace(/[^0-9]/g, '')) || 1)) % TINTS.length;
    const extra = TINTS[tint];
    return '<article class="cloud-ann" data-severity="' + esc(severity) + '"' +
      (extra ? ' style="--ca:' + extra.a + ';--ca2:' + extra.b + ';' +
        '--ca-ink:' + extra.ink + ';--ca-soft:' + extra.soft + ';--ca-line:' + extra.line + '"' : '') + '>' +
      '<span class="cloud-ann-ico">' + (ANN_ICON[severity] || ANN_ICON.info) + '</span>' +
      '<div class="cloud-ann-body">' +
        '<div class="cloud-ann-meta"><span class="cloud-ann-tag">' +
          esc(ANN_LABEL[severity] || ANN_LABEL.info) + '</span></div>' +
        '<div class="cloud-ann-langs' + (both ? '' : ' solo') + '">' +
          (en ? '<div class="cloud-ann-col"><span class="cloud-ann-lang">EN</span>' +
            '<p class="cloud-ann-en" dir="ltr" lang="en">' + esc(en) + '</p></div>' : '') +
          (fa ? '<div class="cloud-ann-col"><span class="cloud-ann-lang fa">فا</span>' +
            '<p class="cloud-ann-fa" dir="rtl" lang="fa">' + esc(fa) + '</p></div>' : '') +
        '</div>' +
        ((o.link || o.store) ? '<div class="cloud-ann-actions"><a class="cloud-ann-link" href="' + esc(o.link || o.store) + '" target="_blank" ' +
          'rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v10"/>' +
          '<path d="m8 10.5 4 4 4-4"/><path d="M5 19h14"/></svg>' +
          '<span>Download update · دریافت نسخه</span></a></div>' : '') +
      '</div>' +
      (o.dismiss ? '<button type="button" class="cloud-ann-x" data-cloud-dismiss="' + esc(o.dismiss) + '" ' +
        'aria-label="بستن اطلاعیه / Dismiss announcement" title="بستن / Dismiss">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>' : '') +
      '</article>';
  }

  function ensureBanner() {
    if (banner && document.body.contains(banner)) return banner;
    bannerStyle();
    banner = document.createElement('div');
    banner.id = 'cloudbar';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    /* The banner belongs to the Home dashboard: it is painted inside the
       Home panel so it scrolls with that page and is never seen on Chat or
       any other section. */
    const host = document.getElementById('hpanel');
    if (host) {
      host.insertBefore(banner, host.firstChild);
    } else {
      const anchor = document.querySelector('header') || document.querySelector('.topbar') ||
        document.body.firstElementChild;
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(banner, anchor.nextSibling);
      else document.body.prepend(banner);
    }
    return banner;
  }

  function stopAnnTimer() {
    if (annTimer) { clearInterval(annTimer); annTimer = 0; }
  }

  function paintAnn(box, index) {
    const track = box.querySelector('[data-ann-track]');
    if (!track || !annCount) return;
    annIndex = ((index % annCount) + annCount) % annCount;
    track.style.transform = 'translate3d(' + (-annIndex * 100) + '%,0,0)';
    track.querySelectorAll('.cloud-ann').forEach((slide, i) => {
      slide.setAttribute('aria-hidden', i === annIndex ? 'false' : 'true');
    });
    box.querySelectorAll('[data-ann-go]').forEach((dot, i) => {
      const on = i === annIndex;
      dot.classList.toggle('on', on);
      if (on) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    const bar = box.querySelector('[data-ann-bar]');
    if (bar) {
      bar.style.animation = 'none';
      void bar.offsetWidth;
      bar.style.animation = '';
    }
    const count = box.querySelector('[data-ann-count]');
    if (count) count.textContent = (annIndex + 1) + ' / ' + annCount;
  }

  function startAnnTimer(box) {
    stopAnnTimer();
    if (annCount <= 1) return;
    annTimer = setInterval(() => {
      if (annPaused || document.hidden || !document.body.contains(box)) return;
      paintAnn(box, annIndex + 1);
    }, 5500);
  }

  function wireAnnPause(box) {
    if (box._annWired) return;
    box._annWired = true;
    const pause = () => { annPaused = true; box.classList.add('is-paused'); };
    const resume = () => { annPaused = false; box.classList.remove('is-paused'); };
    box.addEventListener('mouseenter', pause);
    box.addEventListener('mouseleave', resume);
    box.addEventListener('focusin', pause);
    box.addEventListener('focusout', () => setTimeout(() => {
      if (!box.contains(document.activeElement)) resume();
    }, 0));
  }

  function renderChrome() {
    if (!document.body) return;
    try {
      const box = ensureBanner();
      if (!box) return;
      const empty = applyUpdateGate();
      const rows = [];
      const b = cachedBootstrap();
      if (b && b.maintenance && b.maintenance.enabled) {
        const en = b.maintenance.message_en || 'Fluentify is in maintenance. Offline lessons still work.';
        const fa = b.maintenance.message_fa || '';
        rows.push(annCard({severity: 'maintenance', en: en, fa: fa}));
      }
      if (empty && empty.available && !empty.required) {
        rows.push(annCard({
          severity: 'update',
          en: 'Version ' + empty.latest + ' is available.',
          fa: 'نسخهٔ ' + empty.latest + ' آماده است.',
          store: empty.store,
        }));
      }
      dueAnnouncements().forEach((a) => rows.push(annCard({
        severity: a.severity,
        en: a.message_en,
        fa: a.message_fa,
        dismiss: a.id,
        link: a.link,
      })));
      const html = rows.length
        ? '<div class="cloud-ann-shell"><div class="cloud-ann-vp"><div class="cloud-ann-track" data-ann-track>' +
          rows.join('') +
          '</div></div>' +
          (rows.length > 1
            ? '<div class="cloud-ann-nav">' +
              '<button type="button" class="cloud-ann-step" data-ann-step="-1" ' +
              'aria-label="Previous announcement · اطلاعیهٔ قبلی">' + ANN_ARROW.prev + '</button>' +
              '<div class="cloud-ann-stat"><div class="cloud-ann-bar"><i data-ann-bar></i></div>' +
              '<div class="cloud-ann-dots" aria-label="Announcements">' +
              rows.map((_, i) => '<button type="button" class="cloud-ann-dot" data-ann-go="' + i +
                '" aria-label="Announcement ' + (i + 1) + ' of ' + rows.length + '"></button>').join('') +
              '</div></div>' +
              '<span class="cloud-ann-count" data-ann-count aria-hidden="true"></span>' +
              '<button type="button" class="cloud-ann-step" data-ann-step="1" ' +
              'aria-label="Next announcement · اطلاعیهٔ بعدی">' + ANN_ARROW.next + '</button></div>'
            : '') +
          '</div>'
        : '';
      if (box._html !== html) {
        box._html = html;
        box.innerHTML = html;
        stopAnnTimer();
        annPaused = false;
        box.classList.remove('is-paused');
        if (!rows.length) {
          annCount = 0;
          annIndex = 0;
        } else {
          annCount = rows.length;
          if (annIndex >= annCount) annIndex = annCount - 1;
          box.querySelectorAll('[data-cloud-dismiss]').forEach((button) =>
            button.addEventListener('click', () => {
              annPaused = false;
              box.classList.remove('is-paused');
              dismiss(button.dataset.cloudDismiss);
            }));
          box.querySelectorAll('[data-ann-go]').forEach((button) =>
            button.addEventListener('click', () => {
              paintAnn(box, Number(button.dataset.annGo));
              startAnnTimer(box);
            }));
          box.querySelectorAll('[data-ann-step]').forEach((button) =>
            button.addEventListener('click', () => {
              paintAnn(box, annIndex + Number(button.dataset.annStep));
              startAnnTimer(box);
            }));
          wireAnnPause(box);
          paintAnn(box, annIndex);
          startAnnTimer(box);
        }
      }
      if (updateGate) inertBackground();
    } catch (e) { /* the banner must never take the page down */ }
  }

  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  /* --------------------------------------------------------------- sync
   * Local writes are recorded as dirty keys; a debounced push sends those
   * records, then a pull applies remote records that are not dirty here.
   * The outbox lives in localStorage, so it survives a relaunch and is never
   * cleared just because a request failed.
   */
  const OUTBOX = 'fluentify.cloud.outbox.v1';
  let applying = false;
  let syncTimer = null;
  let syncing = null;
  /* Dirty keys are collected in memory during a burst of local writes and
     written to the outbox once, so a child's quick taps do not turn into one
     localStorage write each. One sync push then sends the whole batch. */
  let outboxMemory = null;
  let outboxTimer = 0;

  function outbox() {
    if (outboxMemory) return outboxMemory;
    try { return JSON.parse(localStorage.getItem(OUTBOX) || '{}') || {}; } catch (e) { return {}; }
  }
  function flushOutbox() {
    if (outboxTimer) { clearTimeout(outboxTimer); outboxTimer = 0; }
    if (!outboxMemory) return;
    try { localStorage.setItem(OUTBOX, JSON.stringify(outboxMemory)); } catch (e) { /* private */ }
    outboxMemory = null;
  }
  function syncable(key) {
    if (!key || key.indexOf('fluentify.') !== 0) return false;
    if (key.indexOf('fluentify.auth.') === 0 || key.indexOf('fluentify.cloud.') === 0) return false;
    return key !== 'fluentify.device';
  }
  function setOutbox(value, immediate) {
    outboxMemory = value;
    meta.pending = Object.keys(value).length;
    saveMeta();
    if (immediate) { flushOutbox(); return; }
    if (outboxTimer) return;
    outboxTimer = setTimeout(() => { outboxTimer = 0; flushOutbox(); }, 250);
  }
  try {
    window.addEventListener('pagehide', flushOutbox);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushOutbox(); });
  } catch (e) { /* no window in a test harness */ }
  function note(key) {
    if (applying || !syncable(key)) return;
    if (key === META || key === CACHE || key === OUTBOX || key === DISMISSED) return;
    /* Credentials and local-only state never leave the device. The session
       marker is written on every successful call, so syncing it would also
       create a request loop. */
    if (key.indexOf('fluentify.auth.') === 0 || key.indexOf('fluentify.cloud.') === 0) return;
    if (key === 'fluentify.device') return;
    const box = outbox();
    box[key] = Date.now();
    setOutbox(box);
    /* The study clock is a background fact, not a reason to interrupt a
       reader. Its write is already once a minute; the push waits longer. */
    scheduleSync(key === 'fluentify.study' ? 20000 : undefined);
  }
  function installOutboxHook() {
    try {
      const rawSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        rawSet.call(this, key, value);
        if (this === localStorage) note(String(key));
      };
    } catch (e) { /* a locked-down storage object still works without sync */ }
  }

  let syncFailures = 0;
  let syncToken = 0;
  function scheduleSync(delay) {
    if (!CFG.enabled || !isOnline() || document.hidden) return;
    clearTimeout(syncTimer);
    const token = ++syncToken;
    const run = () => {
      if (token !== syncToken) return;
      syncTimer = setTimeout(() => {
        syncNow().then(() => { syncFailures = 0; }).catch(() => {
          syncFailures += 1;
          setState('sync-failed');
          // Bounded exponential backoff with jitter: the queue stays put, and
          // a flaky link is not hammered.
          scheduleSync(Math.min(60000, 2000 * Math.pow(2, syncFailures - 1)) +
                       Math.random() * 1000);
        });
      }, delay === undefined ? 2500 : delay);
    };
    /* A push is not urgent. Let the frame, the scroll or the tap finish first;
       the timeout is the safety net. A hidden app syncs when it is visible. */
    if (delay === undefined && 'requestIdleCallback' in window) {
      requestIdleCallback(run, {timeout: 15000});
    } else {
      run();
    }
  }

  function collectionFor(key) {
    if (key.indexOf('fluentify.quest') === 0) return 'quest';
    if (key.indexOf('fluentify.review') === 0) return 'review';
    if (key.indexOf('fluentify.level') === 0) return 'assessment';
    if (key.indexOf('fluentify.path') === 0) return 'progress';
    if (key.indexOf('fluentify.kids') === 0) return 'progress';
    return 'settings';
  }

  async function syncNow() {
    if (syncing) return syncing;
    syncing = (async () => {
      if (!CFG.enabled || !isOnline()) return {skipped: true};
      if (!profile) return {skipped: true};
      setState('synchronizing');
      flushOutbox();
      const box = outbox();
      Object.keys(box).forEach((key) => { if (!syncable(key)) delete box[key]; });
      setOutbox(box, true);
      const pending = Object.entries(box);
      let cursor = meta.cursor || 0;
      const records = [];
      pending.slice(0, 200).forEach(([key, at]) => {
        let raw = null;
        try { raw = localStorage.getItem(key); } catch (e) { raw = null; }
        records.push({collection: collectionFor(key), id: key, data: {value: raw},
                      updated_at: new Date(at).toISOString()});
      });
      /* One request replaces the old push + pull pair. It saves a full
         network round-trip on every sync, which matters on a phone link. */
      const pulled = await request('/sync', {method: 'POST',
        body: {since: cursor, records, events: []}});
      cursor = pulled.cursor || cursor;
      if (records.length) {
        const left = outbox();
        records.forEach((r) => { if (left[r.id] && left[r.id] === box[r.id]) delete left[r.id]; });
        setOutbox(left, true);
      }
      applying = true;
      try {
        (pulled.records || []).forEach((record) => {
          if (!record || !record.id || !syncable(record.id)) return;
          if (outbox()[record.id]) return;
          const value = record.data && record.data.value;
          try {
            if (record.deleted || value == null) localStorage.removeItem(record.id);
            else localStorage.setItem(record.id, value);
          } catch (e) { /* private mode */ }
        });
      } finally { applying = false; }
      meta.cursor = pulled.cursor || cursor;
      meta.lastSync = Date.now();
      saveMeta();
      setState('online');
      paintSync();
      document.dispatchEvent(new CustomEvent('fluentify:synced', {detail: {
        at: meta.lastSync, cursor: meta.cursor, pushed: records.length,
        pulled: (pulled.records || []).length}}));
      return {cursor: meta.cursor};
    })().finally(() => { syncing = null; });
    return syncing;
  }

  /* ------------------------------------------------------------ content
   * A downloaded package is verified file by file (SHA-256) and written to
   * IndexedDB only after every file passed. The previous package is kept, so
   * a failed or interrupted update never destroys a working copy.
   */
  const IDB = 'fluentify-content';
  function idb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('no indexedDB'));
      const open = indexedDB.open(IDB, 1);
      open.onupgradeneeded = () => {
        const database = open.result;
        if (!database.objectStoreNames.contains('files'))
          database.createObjectStore('files', {keyPath: 'name'});
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  }
  async function idbPut(rows) {
    const database = await idb();
    return new Promise((resolve, reject) => {
      const tx = database.transaction('files', 'readwrite');
      rows.forEach((row) => tx.objectStore('files').put(row));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbGet(name) {
    const database = await idb();
    return new Promise((resolve, reject) => {
      const req = database.transaction('files', 'readonly').objectStore('files').get(name);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
  async function sha256(text) {
    if (!(window.crypto && crypto.subtle)) return '';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  let contentSessionChecked = false;
  let lastRemoteCheck = 0;

  async function contentCheck(options) {
    if (!CFG.enabled || !isOnline()) return {updated: false, reason: 'offline'};
    const opts = options || {};
    const headers = {};
    const conditional = contentSessionChecked && !opts.force && meta.manifestEtag;
    if (conditional) headers['If-None-Match'] = meta.manifestEtag;
    const result = await request('/content/manifest', {auth: false, headers,
      allow304: true, meta: true, timeout: 8000});
    contentSessionChecked = true;
    meta.contentCheckedAt = Date.now();
    if (result.notModified) {
      if (result.etag) meta.manifestEtag = result.etag;
      saveMeta();
      paintSync();
      return {updated: false, files: 0, version: meta.contentVersion, cached: true};
    }
    const manifest = result.data || {};
    if (result.etag) meta.manifestEtag = result.etag;
    const audience = (profile && profile.audience) || 'adult';
    const latest = {};
    (manifest.packages || [])
      .filter((pkg) => !pkg.audience || pkg.audience === 'all' || pkg.audience === audience)
      .forEach((pkg) => {
      (pkg.files || []).forEach((file) => {
        if (!latest[file.name] || pkg.version > latest[file.name].version)
          latest[file.name] = Object.assign({packageId: pkg.id, version: pkg.version}, file);
      });
    });
    const names = Object.keys(latest);
    /* Read the local hashes in parallel instead of waiting for one file at
       a time; an unchanged package is checked in one IDB batch. */
    const locals = await Promise.all(names.map((name) => idbGet(name).catch(() => null)));
    const missing = [];
    names.forEach((name, index) => {
      const remote = latest[name];
      const local = locals[index];
      if (!local || local.sha256 !== remote.sha256) missing.push(remote);
    });
    const downloads = [];
    for (let i = 0; i < missing.length; i += 4) {
      const batch = missing.slice(i, i + 4);
      const done = await Promise.all(batch.map(async (remote) => {
        const name = remote.name;
        const res = await fetch(base() + '/content/packages/' + encodeURIComponent(remote.packageId) +
          '/files/' + encodeURIComponent(name), {credentials: 'include'});
        if (!res.ok) throw new CloudError('download_failed', 'Content download failed: ' + name, res.status);
        const text = await res.text();
        const digest = await sha256(text);
        if (remote.sha256 && digest !== remote.sha256)
          throw new CloudError('bad_hash', 'The downloaded content did not match its checksum.');
        try { JSON.parse(text); } catch (e) {
          throw new CloudError('bad_content', 'The downloaded content is not valid JSON.');
        }
        return {name, text, sha256: digest || remote.sha256,
                packageId: remote.packageId, version: remote.version};
      }));
      downloads.push(...done);
    }
    if (downloads.length) await idbPut(downloads);
    meta.contentVersion = Number(manifest.version) || 0;
    saveMeta();
    paintSync();
    document.dispatchEvent(new CustomEvent('fluentify:content', {detail: {
      version: meta.contentVersion, changed: downloads.length}}));
    return {updated: downloads.length > 0, files: downloads.length,
            version: meta.contentVersion};
  }

  async function contentCached(name) {
    try {
      if (!meta.contentVersion) return null;
      const key = /\.json$/.test(name) ? name : name + '.json';
      const row = await idbGet(key);
      if (!row || !row.text) return null;
      return JSON.parse(row.text);
    } catch (e) { return null; }
  }

  /* ----------------------------------------------------------- sync status
   * One small status surface shared by the header chip and the Account
   * panel. It tells the learner what the background sync is doing, and the
   * button forces an immediate check of content, config and progress. */
  let manualRunning = false;
  let syncCardObserver = null;

  function ago(at) {
    if (!at) return 'never';
    const diff = Math.max(0, Math.round((Date.now() - at) / 1000));
    if (diff < 10) return 'just now';
    if (diff < 60) return diff + 's ago';
    if (diff < 3600) return Math.round(diff / 60) + 'm ago';
    return Math.round(diff / 3600) + 'h ago';
  }

  function syncInfo() {
    const online = navigator.onLine && state.status !== 'offline';
    if (!CFG.enabled) return {key: 'local', label: 'Local', short: 'Local'};
    if (!online) return {key: 'offline', label: 'Offline', short: 'Offline'};
    if (manualRunning || state.status === 'synchronizing')
      return {key: 'syncing', label: 'Syncing…', short: 'Syncing…'};
    if (state.status === 'sync-failed' || state.status === 'server-unavailable')
      return {key: 'error', label: 'Retry sync', short: 'Retry'};
    if (!profile) return {key: 'local', label: 'Local mode', short: 'Local'};
    if (meta.pending > 0) return {key: 'pending',
      label: 'Synced · ' + meta.pending + ' pending', short: 'Pending'};
    return {key: 'synced',
      label: meta.lastSync ? 'Synced ' + ago(meta.lastSync) : 'Online', short: 'Synced'};
  }

  function paintSync() {
    const info = syncInfo();
    const chip = document.getElementById('syncstatus');
    if (chip) {
      const label = chip.querySelector('span');
      if (label) label.textContent = info.short || info.label;
      chip.dataset.state = info.key;
      const boot = cachedBootstrap();
      chip.title = 'Sync now · ' + info.label + ' · content v' + (meta.contentVersion || 0) +
        ' · config v' + ((boot && boot.config_version) || 0) +
        (meta.lastSync ? ' · last sync ' + new Date(meta.lastSync).toLocaleTimeString() : '');
      chip.setAttribute('aria-label', 'Sync now. ' + info.label);
    }
    injectPanelSync();
  }

  function injectPanelSync() {
    const body = document.getElementById('acbody');
    if (!body) return;
    const menu = body.querySelector('.ac-menu');
    if (!menu) return;
    let card = body.querySelector('.cloud-sync-card');
    if (!card) {
      card = document.createElement('div');
      card.className = 'ac-block cloud-sync-card';
      menu.parentNode.insertBefore(card, menu);
    }
    const info = syncInfo();
    const sig = [info.key, info.label, meta.pending, meta.lastSync, meta.contentVersion,
      meta.cursor, profile ? profile.username || profile.email || 'cloud' : ''].join('|');
    if (card.dataset.sig === sig) return;
    card.dataset.sig = sig;
    const last = meta.lastSync ? new Date(meta.lastSync).toLocaleString('fa-IR') : '—';
    const who = profile ? (profile.username || profile.email || 'حساب ابری') : 'روی این دستگاه';
    card.innerHTML = '<div class="ac-blockh"><b>همگام‌سازی ابری</b><small>Cloud sync</small>' +
      '<span class="cloud-dot" data-state="' + esc(info.key) + '"></span></div>' +
      '<div class="cloud-sync-row"><span class="cloud-sync-state" data-state="' + esc(info.key) +
      '">' + esc(info.label) + '</span><span class="cloud-sync-meta">' + esc(who) + '</span></div>' +
      '<div class="cloud-sync-meta">آخرین همگام‌سازی: ' + esc(last) +
      ' · نسخهٔ محتوا: ' + esc(meta.contentVersion || '—') + '</div>' +
      (meta.pending ? '<div class="cloud-sync-meta">' + esc(meta.pending) +
        (profile ? ' مورد در انتظار ارسال' : ' تغییر ذخیره‌شده') + '</div>' : '') +
      '<button type="button" class="cloud-sync-btn" data-cloud-sync-now' +
      (manualRunning ? ' disabled' : '') + '>' +
      (manualRunning ? 'در حال همگام‌سازی…' : 'همگام‌سازی الان') + '</button>';
  }

  function watchAccountPanel() {
    const body = document.getElementById('acbody');
    if (!body || syncCardObserver) return;
    syncCardObserver = new MutationObserver(() => injectPanelSync());
    syncCardObserver.observe(body, {childList: true, subtree: true});
    injectPanelSync();
  }

  async function manualSync() {
    if (manualRunning) return;
    manualRunning = true;
    paintSync();
    try {
      await bootstrap({quiet: true, force: true});
      if (profile) {
        try { await syncNow(); } catch (e) { /* reported by state */ }
        try { await contentCheck({quiet: true, force: true}); } catch (e) { /* keep old package */ }
      }
    } finally {
      manualRunning = false;
      paintSync();
    }
  }

  async function refreshRemote(force) {
    if (!CFG.enabled || !isOnline() || document.hidden) return;
    const now = Date.now();
    const last = Math.max(meta.bootCheckedAt || 0, lastRemoteCheck || 0);
    if (!force && now - last < 12000) return;
    lastRemoteCheck = now;
    await bootstrap({quiet: true});
    if (profile) await contentCheck({quiet: true}).catch(() => {});
    paintSync();
  }

  let pollTimer = null;
  function startPoll() {
    if (pollTimer) return;
    pollTimer = setInterval(() => { refreshRemote(false).catch(() => {}); }, 20000);
  }

  /* Point this run at another server, then load again from it. The address
     itself is saved by the page before this is called. */
  async function useServer(url) {
    CFG.apiBase = String(url || '').replace(/\/+$/, '');
    access = null; profile = null; boot = null;
    try { localStorage.removeItem(CACHE); } catch (e) { /* private */ }
    await bootstrap();
    if (profile) scheduleSync();
    return state;
  }

  /* ---------------------------------------------------------------- boot */
  async function restore() {
    if (!CFG.enabled) return null;
    try {
      const user = await me();
      if (user) touchVerified();
      return user;
    } catch (e) { return null; }
  }

  let started = false;
  async function start() {
    if (started) return;
    started = true;
    try { await init(); } catch (e) { setState('offline', String(e && e.message || e)); }
  }

  async function init() {
    if (!CFG.enabled) { setState('disabled'); paintSync(); return; }
    installOutboxHook();
    document.addEventListener('fluentify:net', paintSync);
    document.addEventListener('fluentify:synced', paintSync);
    document.addEventListener('fluentify:content', paintSync);
    document.addEventListener('fluentify:cloud-signed-in', () => {
      scheduleSync();
      contentCheck().catch(() => {});
      paintSync();
    });
    document.addEventListener('click', (event) => {
      const target = event.target && event.target.closest
        ? event.target.closest('[data-cloud-sync-now]') : null;
      if (target) {
        event.preventDefault();
        manualSync();
      }
    });
    window.addEventListener('online', () => { setState('online'); refreshRemote(true); scheduleSync(); });
    window.addEventListener('offline', () => setState('offline'));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { refreshRemote(true); scheduleSync(); }
    });
    watchAccountPanel();
    await bootstrap();
    /* A session already on this device is restored quietly; failure just
       means the learner signs in when they need an online action. */
    if (!profile) await restore();
    if (profile) { scheduleSync(); contentCheck().catch(() => {}); }
    startPoll();
    paintSync();
  }

  return {
    CFG, CloudError,
    get enabled() { return !!CFG.enabled; },
    get state() { return Object.assign({}, state); },
    get profile() { return profile; },
    get accessToken() { return access; },
    request, refresh, login, register, logout, me, signedIn,
    bootstrap, cached: cachedBootstrap, validOffline, feature, applyFeatures,
    update, renderChrome, dueAnnouncements, dismiss, isOnline,
    restore, syncNow, manualSync, refreshRemote,
    content: {check: contentCheck, cached: contentCached},
    get meta() { return Object.assign({}, meta); },
    get state() { return Object.assign({}, state); },
    get profile() { return profile; },
    get accessToken() { return access; },
    request, refresh, login, register, logout, me, signedIn,
    bootstrap, cached: cachedBootstrap, validOffline, feature, applyFeatures,
    update, renderChrome, dueAnnouncements, dismiss, isOnline,
    API: {login, register, refresh, logout, me, request},
    useServer,
    start,
  };
})();

/* A top-level const is not a property of window, and the rest of the page
   deliberately checks window.Cloud (so an older build without this file
   keeps working). Expose the same object there. */
window.Cloud = Cloud;

/* The client is useful even if a later page script fails before reaching its
   own call, so it also starts itself. start() is idempotent. */
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { Cloud.start(); }, {once: true});
} else {
  setTimeout(() => { Cloud.start(); }, 0);
}
