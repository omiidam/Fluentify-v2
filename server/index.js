'use strict';

/* Fluentify, Node.js edition.
   One process serves the frontend and the backend: the learner page, its
   content API, the online API at /api/v1 and the admin panel at /admin. */

const path = require('path');
const zlib = require('zlib');
const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('./config');
const page = require('./page');
const content = require('./content');
const { router } = require('./api');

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
    try {
      if (wantsBrotli) {
        res.set('Content-Encoding', 'br');
        return origSend(zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }));
      }
      res.set('Content-Encoding', 'gzip');
      return origSend(zlib.gzipSync(raw, { level: 6 }));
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

/* The same asset folders the Python server exposed. Long cache for brand
   pictures; everything else revalidates with ETag/304 (Express static
   sends both) instead of downloading again. */
for (const dir of ['fonts', 'nlp', 'spell', 'kids', 'brand']) {
  app.use(`/${dir}`, express.static(path.join(config.ROOT, dir), {
    maxAge: dir === 'brand' ? '7d' : 0,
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
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Fluentify-Platform, X-Fluentify-Version, X-Fluentify-Client');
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

app.get('/login', (req, res) => {
  res.type('html').sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/admin', (req, res) => {
  res.set('Cache-Control', 'no-store').type('html').send(page.adminTemplate);
});

app.get('/favicon.ico', (req, res) => {
  res.sendFile(path.join(config.ROOT, 'brand', 'fox-face.png'));
});

app.get('/', (req, res) => {
  const ua = String(req.headers['user-agent'] || '');
  const platform = /Android/i.test(ua) && /wv|Version\/4\.0/i.test(ua) ? 'android' : 'web';
  const apiBase = String(process.env.FLUENTIFY_API_BASE || '').replace(/\/+$/, '');
  res.set('Cache-Control', 'no-store').type('html').send(page.renderPage(platform, apiBase));
});

app.use((req, res) => res.status(404).json({ ok: false, error: { code: 'not_found', message: 'No such route.' } }));

app.use((err, req, res, next) => {
  console.error('[server]', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ ok: false, error: { code: 'server_error', message: 'The server could not complete that request.' } });
});

const server = app.listen(config.PORT, config.HOST, () => {
  console.log(`Fluentify (Node.js) running at http://localhost:${config.PORT}`);
  console.log(`Admin panel: http://localhost:${config.PORT}/admin`);
  console.log(`Android and LAN clients: http://<your-ip>:${config.PORT}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));

module.exports = app;
