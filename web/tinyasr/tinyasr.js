/* tinyasr browser engine for Fluentify.
 *
 * tinyasr (https://github.com/dkaraush/tinyasr, Apache-2.0) runs in a Web
 * Worker with WebAssembly. This file loads the engine, the Silero VAD model
 * and the speech model from tinyasr/, streams 16 kHz microphone audio to the
 * worker, and sends the events (commit, partial, eou) to the page.
 *
 * No audio leaves the device. The model downloads once (about 32 MB gzip) and
 * is kept by the worker for the rest of the page's life.
 */
(function (global) {
  'use strict';

  function isGzip(buf) {
    const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    return b.length === 2 && b[0] === 0x1f && b[1] === 0x8b;
  }

  function gunzip(buf) {
    if (!isGzip(buf)) return Promise.resolve(buf);
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('This browser cannot unpack the speech model.'));
    }
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')))
      .arrayBuffer();
  }

  /* The worker runs the tinyasr C ABI on the WebAssembly module. It is kept
     as a function so the source needs no string escaping and stays readable. */
  function tinyasrWorkerMain() {
    'use strict';
    let x = null;
    let MEM = null;
    let vad = null;
    const models = {};
    let S = 0;
    let M = 0;

    function mem() { return new Uint8Array(MEM.buffer); }
    function str(p) {
      if (!p) return '';
      const m = mem();
      let e = p;
      while (m[e]) e += 1;
      return new TextDecoder().decode(m.slice(p, e));
    }
    function put(b) {
      const p = x.tinyasr_alloc(b.length);
      if (b.length) mem().set(b, p);
      return [p, b.length];
    }
    function free(pair) { x.tinyasr_dealloc(pair[0], pair[1]); }
    function cstr(s) { return put(new TextEncoder().encode(s + '\0')); }
    function withPcm(a, f) {
      const p = x.tinyasr_alloc(a.length * 4);
      new Float32Array(MEM.buffer, p, a.length).set(a);
      try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); }
    }
    function load(file, buf) {
      if (models[file]) return;
      const a = put(new Uint8Array(buf));
      const v = put(vad);
      const err = x.tinyasr_alloc(256);
      mem()[err] = 0;
      const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
      free(a);
      free(v);
      const e = str(err);
      x.tinyasr_dealloc(err, 256);
      if (!m) throw new Error(e || 'could not load ' + file);
      models[file] = m;
    }
    function start(file, lang) {
      if (S) { x.tinyasr_session_free(S); S = 0; }
      M = models[file];
      if (!M) throw new Error('the speech model is not loaded');
      const l = cstr(lang || 'en');
      const err = x.tinyasr_alloc(512);
      mem()[err] = 0;
      const p = x.tinyasr_session_new(M, l[0], x.tinyasr_clock(), 1, 0, err, 512);
      const e = str(err);
      free(l);
      x.tinyasr_dealloc(err, 512);
      if (!p) throw new Error(e || 'could not start recognition');
      S = p;
    }
    function finish() {
      if (!S) return [];
      const ev = JSON.parse(str(x.tinyasr_session_finish(S)) || '[]');
      x.tinyasr_session_free(S);
      S = 0;
      return ev;
    }

    self.onmessage = async function (ev) {
      const m = ev.data;
      const where = m && m.type;
      try {
        if (m.type === 'init') {
          const now = function () { return performance.now() / 1000; };
          const ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), { env: { now } }).exports;
          x = ex;
          MEM = ex.memory;
          vad = new Uint8Array(m.vad);
          self.postMessage({ type: 'ready' });
        } else if (m.type === 'model') {
          const t = performance.now();
          load(m.file, m.buf);
          self.postMessage({ type: 'loaded', file: m.file, ms: performance.now() - t });
        } else if (m.type === 'start') {
          start(m.file, m.lang);
        } else if (m.type === 'audio') {
          if (S) {
            const evs = JSON.parse(str(withPcm(m.x, function (p) {
              return x.tinyasr_session_push(S, p, m.x.length);
            })) || '[]');
            if (evs.length) self.postMessage({ type: 'events', ev: evs });
          }
        } else if (m.type === 'stop') {
          const evs = finish();
          if (evs.length) self.postMessage({ type: 'events', ev: evs });
          self.postMessage({ type: 'stopped' });
        } else if (m.type === 'free') {
          if (S) { x.tinyasr_session_free(S); S = 0; }
        }
      } catch (err) {
        self.postMessage({ type: 'error', where: where, text: String((err && err.message) || err) });
      }
    };
  }

  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise(function (res, rej) { resolve = res; reject = rej; });
    return { promise: promise, resolve: resolve, reject: reject };
  }

  const TinyASR = {
    base: 'tinyasr/',
    models: { en: 'en-ru-uk.tzf.gz', fa: 'fa.tzf.gz' },
    lang: 'en',
    _worker: null,
    _init: null,
    _loadedModels: {},
    _modelLoads: {},
    _bootReady: false,
    _pendingInit: null,
    _pendingModel: null,
    _handlers: null,
    _active: false,

    configure: function (opts) {
      const o = opts || {};
      if (o.base) this.base = String(o.base);
      if (o.models) Object.assign(this.models, o.models);
      if (o.model) this.models.en = String(o.model);
      if (o.lang) this.lang = String(o.lang);
    },

    _langCode: function (lang) {
      const code = String(lang || this.lang || 'en').toLowerCase();
      return code.indexOf('fa') === 0 ? 'fa' : 'en';
    },

    _modelFor: function (lang) {
      const code = this._langCode(lang);
      return this.models[code] || this.models.en;
    },

    _url: function (name) {
      return this.base.replace(/\/?$/, '/') + name;
    },

    _fetch: async function (name) {
      const r = await fetch(this._url(name));
      if (!r.ok) throw new Error(name + ': ' + r.status);
      return r;
    },

    _streamToBuffer: async function (response, onProgress) {
      const total = Number(response.headers.get('content-length')) || 0;
      if (!response.body || !response.body.getReader) {
        const buf = await response.arrayBuffer();
        if (onProgress) onProgress(1);
        return buf;
      }
      const reader = response.body.getReader();
      const parts = [];
      let got = 0;
      for (;;) {
        const step = await reader.read();
        if (step.done) break;
        parts.push(step.value);
        got += step.value.length;
        if (onProgress) onProgress(got / (total || Math.max(got, 1)));
      }
      return new Blob(parts).arrayBuffer();
    },

    _createWorker: function () {
      const src = '(' + tinyasrWorkerMain.toString() + ')();';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const worker = new Worker(url);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return worker;
    },

    _boot: function () {
      if (this._bootReady && this._worker) return Promise.resolve();
      if (this._init) return this._init;
      const self = this;
      this._init = (async function () {
        const worker = self._createWorker();
        self._worker = worker;
        const ready = deferred();
        self._pendingInit = ready;
        worker.onmessage = function (ev) { self._onMessage(ev.data); };
        worker.onerror = function (ev) {
          const err = new Error((ev && ev.message) || 'the speech worker failed');
          if (self._pendingInit) { self._pendingInit.reject(err); self._pendingInit = null; }
          if (self._pendingModel) { self._pendingModel.reject(err); self._pendingModel = null; }
          if (self._handlers && self._handlers.onError) self._handlers.onError(err);
        };
        const wasmRes = await self._fetch('tinyasr-relaxed.wasm').catch(function () { return null; });
        let wasm = null;
        if (wasmRes) {
          const buf = await wasmRes.arrayBuffer();
          if (WebAssembly.validate(buf)) wasm = buf;
        }
        if (!wasm) {
          wasm = await (await self._fetch('tinyasr.wasm')).arrayBuffer();
        }
        const vadRes = await self._fetch('silero_vad.onnx.gz');
        const vad = await gunzip(await vadRes.arrayBuffer());
        if (!self._worker) throw new Error('the speech worker was closed');
        self._worker.postMessage({ type: 'init', wasm: wasm, vad: vad }, [wasm, vad]);
        try {
          await ready.promise;
        } catch (err) {
          self._init = null;
          if (self._worker) { try { self._worker.terminate(); } catch (e) { /* gone */ } }
          self._worker = null;
          throw err;
        }
        self._bootReady = true;
      })();
      this._init.catch(function () {
        self._init = null;
        self._bootReady = false;
      });
      return this._init;
    },

    _onMessage: function (m) {
      if (!m) return;
      if (m.type === 'ready') {
        if (this._pendingInit) { this._pendingInit.resolve(); this._pendingInit = null; }
      } else if (m.type === 'loaded') {
        if (m.file) this._loadedModels[m.file] = true;
        if (this._pendingModel) { this._pendingModel.resolve(m); this._pendingModel = null; }
      } else if (m.type === 'events') {
        const h = this._handlers;
        if (h && h.onEvents) {
          try { h.onEvents(m.ev || [], m); } catch (err) { console.error('[tinyasr] events', err); }
        }
      } else if (m.type === 'stopped') {
        const h = this._handlers;
        if (h && h.onStopped) {
          try { h.onStopped(); } catch (err) { /* ignore */ }
        }
      } else if (m.type === 'error') {
        const err = new Error(m.text || 'tinyasr error');
        if (m.where === 'model' && this._pendingModel) {
          this._pendingModel.reject(err);
          this._pendingModel = null;
        } else if (m.where === 'init' && this._pendingInit) {
          this._pendingInit.reject(err);
          this._pendingInit = null;
        } else {
          console.error('[tinyasr]', m.text);
          const h = this._handlers;
          if (h && h.onError) {
            try { h.onError(err); } catch (e) { /* ignore */ }
          }
        }
      }
    },

    /* Download and load the speech model for a language once (en or fa).
       onProgress gets 0..1. Each model stays loaded in the worker. */
    loadModel: function (lang, onProgress) {
      if (typeof lang === 'function') { onProgress = lang; lang = 'en'; }
      const code = this._langCode(lang);
      const file = this._modelFor(code);
      if (this._loadedModels[file]) return Promise.resolve({ cached: true, file: file });
      if (this._modelLoads[file]) return this._modelLoads[file];
      const self = this;
      const load = (async function () {
        await self._boot();
        const response = await self._fetch(file);
        const raw = await self._streamToBuffer(response, onProgress);
        const buf = await gunzip(raw);
        if (!self._worker) throw new Error('the speech worker was closed');
        const loaded = deferred();
        self._pendingModel = loaded;
        self._worker.postMessage({ type: 'model', file: file, buf: buf }, [buf]);
        await loaded.promise;
        self._loadedModels[file] = true;
        return { file: file };
      })();
      this._modelLoads[file] = load;
      load.catch(function () {
        delete self._modelLoads[file];
        delete self._loadedModels[file];
      });
      return load;
    },

    /* Start a session. Resolves once the engine and model for the language
       are ready and the worker has been told to listen.
       handlers: {onEvents, onStopped, onError}. */
    start: async function (lang, handlers) {
      const code = this._langCode(lang);
      await this._boot();
      await this.loadModel(code);
      this._handlers = handlers || {};
      this._active = true;
      this._worker.postMessage({
        type: 'start', file: this._modelFor(code), lang: code,
      });
    },

    /* Send one chunk of 16 kHz mono float audio. */
    accept: function (samples) {
      if (!this._worker || !this._active || !samples || !samples.length) return;
      const copy = new Float32Array(samples.length);
      copy.set(samples);
      this._worker.postMessage({ type: 'audio', x: copy }, [copy.buffer]);
    },

    /* Finish the current session. The final events are discarded. */
    stop: function () {
      this._active = false;
      this._handlers = null;
      if (this._worker && this._bootReady) {
        this._worker.postMessage({ type: 'stop' });
      }
    },
  };

  global.TinyASR = TinyASR;
})(typeof window !== 'undefined' ? window : globalThis);
