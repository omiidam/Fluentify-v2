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
            user: raw.user || '', contentVersion: Number(raw.contentVersion) || 0};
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
      'X-Fluentify-Version': CFG.version,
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
    return data;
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

  async function bootstrap() {
    if (!CFG.enabled) return cachedBootstrap();
    try {
      const data = await request('/app/bootstrap', {auth: false});
      boot = Object.assign({}, data, {_fetchedAt: Date.now()});
      write(CACHE, boot);
      if (data.account) {
        profile = Object.assign({}, profile || {}, data.account);
        meta.verifiedAt = Date.now();
        meta.user = data.account.username || meta.user;
        saveMeta();
      }
      renderChrome();
      applyFeatures();
      return boot;
    } catch (e) {
      const cached = cachedBootstrap();
      setState(navigator.onLine ? 'server-unavailable' : 'offline', e.message);
      /* The last good bootstrap still carries the admin's announcements,
         maintenance notice and feature flags. Paint them from the cache. */
      renderChrome();
      applyFeatures();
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
    const available = cmp(app.latest_version, CFG.version) > 0;
    const required = cmp(app.minimum_version, CFG.version) > 0;
    return {available, required, latest: app.latest_version,
            minimum: app.minimum_version, policy: app.update_policy,
            notesEn: app.notes_en, notesFa: app.notes_fa, store: app.store_url};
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

  function ensureBanner() {
    if (banner && document.body.contains(banner)) return banner;
    banner = document.createElement('div');
    banner.id = 'cloudbar';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.style.cssText = 'position:relative;z-index:60;display:flex;flex-direction:column;gap:6px;' +
      'padding:0;margin:0;font:13px/1.45 system-ui,sans-serif';
    const anchor = document.querySelector('header') || document.querySelector('.topbar') ||
      document.body.firstElementChild;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(banner, anchor.nextSibling);
    else document.body.prepend(banner);
    return banner;
  }

  function renderChrome() {
    if (!document.body) return;
    try {
      const box = ensureBanner();
      if (!box) return;
      const rows = [];
      const b = cachedBootstrap();
      if (b && b.maintenance && b.maintenance.enabled) {
        const en = b.maintenance.message_en || 'Fluentify is in maintenance. Offline lessons still work.';
        const fa = b.maintenance.message_fa || '';
        rows.push({cls: 'maintenance', html: '<b>Maintenance</b> — ' + esc(en) +
          (fa ? ' <bdi dir="rtl" lang="fa">' + esc(fa) + '</bdi>' : '')});
      }
      const empty = update();
      if (empty && (empty.available || empty.required)) {
        const text = empty.required
          ? 'This version is no longer supported. Update to keep using online features.'
          : 'Version ' + empty.latest + ' is available.';
        rows.push({cls: 'update', html: esc(text) + (empty.store ?
          ' <a href="' + esc(empty.store) + '" target="_blank" rel="noopener noreferrer" ' +
          'style="color:inherit;font-weight:700">Update</a>' : '')});
      }
      dueAnnouncements().forEach((a) => rows.push({
        cls: a.severity,
        html: '<span>' + esc(a.message_en) + '</span>' +
          (a.message_fa ? ' <bdi dir="rtl" lang="fa">' + esc(a.message_fa) + '</bdi>' : '') +
          ' <button type="button" data-cloud-dismiss="' + esc(a.id) + '" ' +
          'aria-label="Dismiss" style="border:0;background:transparent;cursor:pointer;' +
          'font:inherit;opacity:.7">✕</button>',
      }));
      const colors = {maintenance: '#8a5a12', update: '#3f5f8a', warning: '#a5413b',
                      notice: '#3f5f8a', info: '#3f5f8a', updateNotice: '#3f5f8a'};
      box.innerHTML = rows.map((r) =>
        '<div style="padding:7px 14px;color:#fff;background:' +
        (colors[r.cls] || '#3f5f8a') + '">' + r.html + '</div>').join('');
      box.querySelectorAll('[data-cloud-dismiss]').forEach((button) =>
        button.addEventListener('click', () => dismiss(button.dataset.cloudDismiss)));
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

  function outbox() { return read(OUTBOX, {}) || {}; }
  function syncable(key) {
    if (!key || key.indexOf('fluentify.') !== 0) return false;
    if (key.indexOf('fluentify.auth.') === 0 || key.indexOf('fluentify.cloud.') === 0) return false;
    return key !== 'fluentify.device';
  }
  function setOutbox(value) { write(OUTBOX, value); meta.pending = Object.keys(value).length; saveMeta(); }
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
    return 'settings';
  }

  async function syncNow() {
    if (syncing) return syncing;
    syncing = (async () => {
      if (!CFG.enabled || !isOnline()) return {skipped: true};
      if (!profile) return {skipped: true};
      setState('synchronizing');
      const box = outbox();
      Object.keys(box).forEach((key) => { if (!syncable(key)) delete box[key]; });
      setOutbox(box);
      const pending = Object.entries(box);
      let cursor = meta.cursor || 0;
      if (pending.length) {
        const records = [];
        pending.slice(0, 200).forEach(([key, at]) => {
          let raw = null;
          try { raw = localStorage.getItem(key); } catch (e) { raw = null; }
          records.push({collection: collectionFor(key), id: key, data: {value: raw},
                        updated_at: new Date(at).toISOString()});
        });
        const pushed = await request('/sync/push', {method: 'POST',
          body: {records, events: []}});
        cursor = pushed.cursor || cursor;
        const left = outbox();
        records.forEach((r) => { if (left[r.id] && left[r.id] === box[r.id]) delete left[r.id]; });
        setOutbox(left);
      }
      const pulled = await request('/sync/pull?since=' + encodeURIComponent(cursor));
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
      document.dispatchEvent(new CustomEvent('fluentify:synced', {detail: {
        at: meta.lastSync, cursor: meta.cursor}}));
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

  async function contentCheck() {
    if (!CFG.enabled || !isOnline()) return {updated: false, reason: 'offline'};
    const manifest = await request('/content/manifest', {auth: false});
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
    const downloads = [];
    for (const name of Object.keys(latest)) {
      const remote = latest[name];
      const local = await idbGet(name).catch(() => null);
      if (local && local.sha256 === remote.sha256) continue;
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
      downloads.push({name, text, sha256: digest || remote.sha256,
                      packageId: remote.packageId, version: remote.version});
    }
    if (downloads.length) await idbPut(downloads);
    meta.contentVersion = Number(manifest.version) || 0;
    saveMeta();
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
    if (!CFG.enabled) { setState('disabled'); return; }
    installOutboxHook();
    window.addEventListener('online', () => { setState('online'); scheduleSync(); });
    window.addEventListener('offline', () => setState('offline'));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { bootstrap(); scheduleSync(); }
    });
    await bootstrap();
    /* A session already on this device is restored quietly; failure just
       means the learner signs in when they need an online action. */
    if (!profile) await restore();
    if (profile) { scheduleSync(); contentCheck().catch(() => {}); }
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
    restore, syncNow, content: {check: contentCheck, cached: contentCached},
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
