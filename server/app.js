'use strict';

/* Fluentify, Node.js edition.
   One process serves the frontend and the backend: the learner page, its
   content API, the online API at /api/v1 and the admin panel at /admin. */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('./config');
const page = require('./page');
const content = require('./content');
const { router } = require('./api');
const releases = require('./release');
const rag = require('./rag');
const intelligence = require('./intelligence');

/* Publish the release metadata that came with the latest pull before the
   server accepts requests, so check and bootstrap return the new APK link. */
try {
  const published = releases.publishFromMetadata();
  if (published) console.log(`[release] published ${published.version_name} (${published.platform})`);
} catch (e) {
  console.error('[release] could not publish metadata:', e.message);
}
/* Also pick up release.json changes while running, so the update banner
   changes even when the process was started without the supervisor. */
setInterval(() => {
  try {
    const published = releases.publishFromMetadata();
    if (published) console.log(`[release] published ${published.version_name} (${published.platform})`);
  } catch (e) {
    console.error('[release] could not publish metadata:', e.message);
  }
}, 10000).unref();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));
app.use(cookieParser());

/* FLUENTIFY_LOG=1 prints one line per request. Off by default, so the page's
   many content calls do not fill the console. */
if (process.env.FLUENTIFY_LOG === '1') {
  app.use((req, res, next) => {
    res.on('finish', () => console.log(`${res.statusCode} ${req.method} ${req.originalUrl}`));
    next();
  });
}

/* Small built-in compression (no new dependency). It wraps res.send/json:
   a text response over 1 KB is gzipped when the client accepts it, and
   Brotli is used when the client offers it. Private API responses under
   /api/v1 are never compressed here (they are small and user-specific);
   the public page and the /api/* content routes are. The Vary header says
   the answer depends on Accept-Encoding. */
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|x-javascript)|image\/svg)/i;
/* The page and admin shell are large and do not change between requests.
   Keep their compressed body, keyed by ETag and encoding, so a returning
   browser gets the cached bytes instead of running Brotli again. */
const compressedCache = new Map();
function compress(req, res, next) {
  if (req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  /* User-specific responses under /api/v1 stay uncompressed and uncached. */
  if (req.path.startsWith('/api/v1')) return next();
  const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
  const wantsBrotli = /\bbr\b/.test(accept);
  const wantsGzip = /\bgzip\b/.test(accept);
  if (!wantsBrotli && !wantsGzip) return next();
  const origSend = res.send.bind(res);
  const origJson = res.json.bind(res);
  function finish(body) {
    const type = String(res.getHeader('Content-Type') || '');
    if (!body || (Buffer.isBuffer(body) && body.length < 1024) ||
        (typeof body === 'string' && body.length < 1024) ||
        (body.length !== undefined && body.length < 1024) ||
        !COMPRESSIBLE.test(type) || res.getHeader('Content-Encoding')) {
      return origSend(body);
    }
    res.set('Vary', 'Accept-Encoding');
    const raw = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    const encoding = wantsBrotli ? 'br' : 'gzip';
    const tag = res.getHeader('ETag');
    const cacheKey = tag ? String(tag) + '|' + encoding : '';
    if (cacheKey && compressedCache.has(cacheKey)) {
      res.set('Content-Encoding', encoding);
      return origSend(compressedCache.get(cacheKey));
    }
    try {
      const out = wantsBrotli
        ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
        : zlib.gzipSync(raw, { level: 6 });
      res.set('Content-Encoding', encoding);
      if (cacheKey && compressedCache.size < 24) compressedCache.set(cacheKey, out);
      return origSend(out);
    } catch (e) {
      res.removeHeader('Content-Encoding');
      return origSend(body);
    }
  }
  res.send = finish;
  res.json = function (obj) {
    const text = JSON.stringify(obj);
    res.set('Content-Type', 'application/json; charset=utf-8');
    return finish(text);
  };
  return next();
}
app.use(compress);

/* App shell files: CSS and JS split out of page.html so the browser caches
   them and the service worker can keep them for the next open. */
const APP_FILES = {
  'page-head.css': 'web/app/page-head.css',
  'page-body.css': 'web/app/page-body.css',
  'main-core.js': 'web/app/main-core.js',
  'howler.min.js': 'web/app/howler.min.js',
  'main-mid.js': 'web/app/main-mid.js',
  'main-late.js': 'web/app/main-late.js',
  'tinyasr.js': 'web/tinyasr/tinyasr.js',
  'crossword.js': 'web/app/crossword.js',
  'wordquest.js': 'web/app/wordquest.js',
  'heroquest.js': 'web/app/heroquest.js',
  'kids.css': 'web/app/kids.css',
  'kids-tools.js': 'web/app/kids-tools.js',
  'adults.js': 'web/app/adults.js',
  'kids-account.js': 'web/app/kids-account.js',
  'home.css': 'web/home.css',
  'boot.css': 'web/boot/boot.css',
  'boot.js': 'web/boot/boot.js',
  'cloud.js': 'web/cloud/cloud.js',
  'premium.css': 'web/premium.css',
  'premium.js': 'web/premium.js',
};
const appFileCache = new Map();
app.get('/app/:file', (req, res, next) => {
  const name = String(req.params.file || '');
  if (name === 'local-chat.js') {
    res.type('application/javascript').set('Cache-Control', 'public, max-age=3600');
    return res.send(page.localChatScript());
  }
  const rel = APP_FILES[name];
  if (!rel) return next();
  /* Prefer the minified copy when the build script has made one. */
  const min = path.join(config.ROOT, 'web', 'min', rel.replace(/^web\//, ''));
  const full = fs.existsSync(min) ? min : path.join(config.ROOT, rel);
  if (!fs.existsSync(full)) return next();
  let body = appFileCache.get(name);
  if (body === undefined) {
    try { body = fs.readFileSync(full, 'utf8'); } catch (e) { return next(); }
    appFileCache.set(name, body);
  }
  res.type(name.endsWith('.css') ? 'text/css' : 'application/javascript');
  /* A URL that carries the build hash is the exact bytes of this build, so
     the browser and the service worker may keep it forever. An unhashed
     request still revalidates once an hour. */
  const version = String(req.query.v || '');
  res.set('Cache-Control', version && version === page.build
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=3600');
  return res.send(body);
});

app.get('/sw.js', (req, res) => {
  const body = page.swScript;
  if (!body) return res.status(404).end();
  res.type('application/javascript');
  res.set('Cache-Control', 'no-cache');
  res.set('Service-Worker-Allowed', '/');
  return res.send(body);
});

/* The same asset folders the Python server exposed, plus lexicon/ for the
   chat dictionary shards. Long cache for brand pictures and dictionary
   shards; everything else revalidates with ETag/304 (Express static sends
   both) instead of downloading again. */
for (const dir of ['fonts', 'nlp', 'spell', 'kids', 'brand', 'lexicon', 'tinyasr']) {
  const source = dir === 'tinyasr' ? path.join(config.ROOT, 'web', 'tinyasr') : path.join(config.ROOT, dir);
  app.use(`/${dir}`, express.static(source, {
    maxAge: dir === 'tinyasr' ? '30d' : (dir === 'brand' || dir === 'lexicon' ? '7d' : 0),
    etag: true,
    lastModified: true,
  }));
}

/* The packaged APK runs its page on http://localhost and calls this server on
   another origin. These are the only origins allowed to do that. */
const APP_ORIGINS = new Set(['http://localhost', 'https://localhost',
  'capacitor://localhost', 'http://127.0.0.1', 'https://127.0.0.1']);
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '');
  if (origin && APP_ORIGINS.has(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, If-None-Match, X-Fluentify-Platform, X-Fluentify-Version, X-Fluentify-Client, X-Fluentify-Device');
    res.set('Access-Control-Expose-Headers', 'ETag');
    res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  return next();
});

app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /admin\n'));

app.get('/health/live', (req, res) => res.json({ ok: true, status: 'live' }));
app.get('/health/ready', (req, res) => res.json({ ok: true, status: 'ready' }));

app.use('/api/v1', router);

/* The page's own content routes. A chat call may wait for the AI gateway, so
   the handler is async and its errors must reach Express. */
app.get(/^\/api\/[a-z_]+$/, (req, res, next) => {
  Promise.resolve(content.handle(req, res)).catch(next);
});

/* Chat feedback: the learner marked a reply as wrong or unclear. */
app.post('/api/chat/feedback', (req, res, next) => {
  Promise.resolve(content.feedback(req, res)).catch(next);
});

app.get('/login', (req, res) => {
  res.type('html').sendFile(path.join(__dirname, 'views', 'login.html'));
});

/* The existing web app lives at /app. The public Next.js landing site owns
   the root path, while the APK keeps loading the same page from its local
   copy. Relative app/... links on /app resolve to /app/<file>, which is the
   asset route above, so the page and its scripts need no folder changes. */
function serveLearnerPage(req, res) {
  const ua = String(req.headers['user-agent'] || '');
  const platform = /Android/i.test(ua) && /wv|Version\/4\.0/i.test(ua) ? 'android' : 'web';
  const apiBase = String(process.env.FLUENTIFY_API_BASE || '').replace(/\/+$/, '');
  const html = page.renderPage(platform, apiBase);
  const key = platform + '|' + apiBase;
  let tag = pageTags.get(key);
  if (!tag) { tag = etagOf(html); pageTags.set(key, tag); }
  res.set('ETag', tag).set('Cache-Control', 'private, no-cache');
  if (ifNoneMatch(req, tag)) return res.status(304).end();
  return res.type('html').send(html);
}
/* Express ignores a trailing slash by default. The relative shell paths on
   the web app need /app exactly, so /app/ goes to /app first. */
app.use((req, res, next) => {
  if (req.method === 'GET' && req.path === '/app/') return res.redirect(301, '/app');
  return next();
});
app.get('/app', serveLearnerPage);

function etagOf(text) {
  return '"' + crypto.createHash('sha1').update(text).digest('base64url') + '"';
}
function ifNoneMatch(req, tag) {
  return String(req.headers['if-none-match'] || '').split(',')
    .map((s) => s.trim()).some((t) => t === tag || t === 'W/' + tag);
}
const pageTags = new Map();
app.get('/admin', (req, res) => {
  const html = page.adminTemplate;
  const tag = etagOf(html);
  res.set('ETag', tag).set('Cache-Control', 'private, no-cache');
  if (ifNoneMatch(req, tag)) return res.status(304).end();
  res.type('html').send(html);
});

app.get('/favicon.ico', (req, res) => {
  res.sendFile(path.join(config.ROOT, 'brand', 'fox-face.png'));
});

/* Next.js static export (npm run site:build writes website/out). It is part
   of this same server process, so the landing site, web app, admin panel and
   API share one port, one database and one release.json. */
const siteDir = path.join(config.ROOT, 'website', 'out');
const siteIndex = path.join(siteDir, 'index.html');
if (fs.existsSync(siteDir)) {
  app.use(express.static(siteDir, { index: false, etag: true, lastModified: true, maxAge: 0 }));
}
app.get('/', (req, res) => {
  if (fs.existsSync(siteIndex)) {
    res.set('Cache-Control', 'no-cache');
    return res.sendFile(siteIndex);
  }
  return serveLearnerPage(req, res);
});

app.use((req, res) => res.status(404).json({ ok: false, error: { code: 'not_found', message: 'No such route.' } }));

app.use((err, req, res, next) => {
  console.error('[server]', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ ok: false, error: { code: 'server_error', message: 'The server could not complete that request.' } });
});

const server = app.listen(config.PORT, config.HOST, () => {
  console.log(`Fluentify (Node.js) running at http://localhost:${config.PORT}`);
  console.log(`Website: http://localhost:${config.PORT}/`);
  console.log(`Web app: http://localhost:${config.PORT}/app`);
  console.log(`Admin panel: http://localhost:${config.PORT}/admin`);
  console.log(`Android and LAN clients: http://<your-ip>:${config.PORT}`);
  /* Index the Knowledge Base after the server is listening so ingestion never
     blocks normal app requests. Set RAG_AUTO_INGEST=0 to turn this off. */
  if (process.env.RAG_AUTO_INGEST !== '0' && process.env.RAG_ENABLED !== '0') {
    setTimeout(() => { rag.autoSync().catch(() => {}); }, 50);
  }
  if (process.env.PHASE4_SCHEDULER !== '0') {
    try { intelligence.scheduler.start(); } catch (e) { console.error('[phase4]', e && e.message); }
  }
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));

module.exports = app;
