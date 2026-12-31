/* tinyasr browser engine for Fluentify.
 *
 * tinyasr (https://github.com/dkaraush/tinyasr, Apache-2.0) runs in a Web
 * Worker with WebAssembly. This file loads the engine, the Silero VAD model
 * and the English speech model from tinyasr/, streams 16 kHz microphone audio
 * to the worker, and sends the events (commit, partial, eou) to the page.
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

  /* Text helpers shared by the page and the Node tests. They never rewrite
     words or fix grammar; they only keep committed text and live partials
     consistent. */
  const text = (function () {
    function words(s) {
      return String(s || '').trim().split(/\s+/).filter(Boolean);
    }
    function normWord(w) {
      return String(w || '').toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
    }
    function polish(value) {
      let out = String(value || '').replace(/\s+/g, ' ').trim();
      if (!out) return '';
      const names = {
        i: 'I', "i'm": "I'm", "i've": "I've", "i'll": "I'll", "i'd": "I'd",
        fluenty: 'Fluenty', english: 'English',
      };
      out = out.replace(/\b[a-z]+(?:'[a-z]+)?\b/g, (word) => names[word] || word);
      out = out.replace(/(^|[.!?]\s+)([a-z])/g, (m, lead, ch) => lead + ch.toUpperCase());
      return out;
    }
    /* Remove a repeated copy of everything already written, even when case
       or punctuation changed. It only strips a full prefix match, so a real
       repeated word in the middle of a new phrase stays untouched. */
    function stripWrittenPrefix(written, next) {
      const nextText = String(next || '').replace(/\s+/g, ' ').trim();
      if (!nextText) return '';
      const w = words(written);
      if (!w.length) return nextText;
      const nw = words(nextText);
      const wn = w.map(normWord).filter(Boolean);
      const nn = nw.map(normWord).filter(Boolean);
      if (!wn.length) return nextText;
      if (nn.length < wn.length) return '';
      for (let i = 0; i < wn.length; i++) {
        if (nn[i] !== wn[i]) return nextText;
      }
      return nw.slice(w.length).join(' ').trim();
    }
    function normWords(s) {
      return words(s).map(normWord).filter(Boolean);
    }
    function commonPrefix(a, b) {
      let n = 0;
      while (n < a.length && n < b.length && a[n] === b[n]) n++;
      return n;
    }
    /* Hold a one-event tail correction so live words do not flicker. A
       longer phrase is accepted at once, an extension is accepted at once,
       and a repeated candidate or a later event always wins. The final
       commit from the engine remains authoritative. */
    function reconcilePartial(state, nextValue, now, holdMs) {
      const next = String(nextValue || '').replace(/\s+/g, ' ').trim();
      const prev = state && state.display ? state : null;
      if (!next) return { text: '', state: { display: '', candidate: '', count: 0, since: 0 } };
      if (!prev) return { text: next, state: { display: next, candidate: '', count: 0, since: Number(now) || 0 } };
      if (next === prev.display) return { text: next, state: prev };
      const a = normWords(prev.display);
      const b = normWords(next);
      const p = commonPrefix(a, b);
      if (p === a.length && b.length > a.length) {
        return { text: next, state: { display: next, candidate: '', count: 0, since: Number(now) || 0 } };
      }
      if (p === b.length && a.length > b.length && p >= a.length - 2) {
        // A trailing tail was withdrawn: accept the shorter phrase.
        return { text: next, state: { display: next, candidate: '', count: 0, since: Number(now) || 0 } };
      }
      const tailOnly = p >= Math.max(0, a.length - 2) && a.length >= 3 && b.length >= 3;
      if (!tailOnly) {
        return { text: next, state: { display: next, candidate: '', count: 0, since: Number(now) || 0 } };
      }
      const t = Number(now) || 0;
      const wait = holdMs == null ? 160 : Number(holdMs);
      let candidate = next, count = 1, since = t;
      if (prev.candidate === next) {
        candidate = next;
        count = (prev.count || 0) + 1;
        since = prev.since || t;
      }
      if (count >= 2 || (prev.candidate === next && t - since >= wait)) {
        return { text: next, state: { display: next, candidate: '', count: 0, since: t } };
      }
      return {
        text: prev.display,
        state: { display: prev.display, candidate: candidate, count: count, since: since },
      };
    }
    return { words, normWord, normWords, polish, stripWrittenPrefix, reconcilePartial };
  })();

  /* The worker runs the tinyasr C ABI on the WebAssembly module. It is kept
     as a function so the source needs no string escaping and stays readable. */
  function tinyasrWorkerMain() {
    'use strict';
    let x = null;
    let MEM = null;
    let vad = null;
    let model = 0;
    let S = 0;
    let Ssid = 0;
    let pcmPtr = 0;
    let pcmCap = 0;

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
    function ensurePcm(bytes) {
      if (bytes <= pcmCap) return pcmPtr;
      if (pcmPtr) x.tinyasr_dealloc(pcmPtr, pcmCap);
      pcmPtr = x.tinyasr_alloc(bytes);
      pcmCap = bytes;
      return pcmPtr;
    }
    /* Reuse one WASM audio buffer for every chunk instead of allocating and
       freeing it 25 times a second. */
    function withPcm(a, f) {
      const p = ensurePcm(a.length * 4);
      new Float32Array(MEM.buffer, p, a.length).set(a);
      return f(p);
    }
    function load(file, buf) {
      if (model) return;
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
      model = m;
    }
    function freeSession() {
      if (S) { x.tinyasr_session_free(S); S = 0; Ssid = 0; }
    }
    function start(lang, beam, lowCpu, sid) {
      freeSession();
      if (!model) throw new Error('the speech model is not loaded');
      const l = cstr(lang || 'en');
      const err = x.tinyasr_alloc(512);
      mem()[err] = 0;
      const b = Number.isFinite(Number(beam)) ? Math.max(0, Math.min(8, Math.round(Number(beam)))) : 1;
      const low = lowCpu ? 1 : 0;
      const p = x.tinyasr_session_new(model, l[0], x.tinyasr_clock(), b, low, err, 512);
      const e = str(err);
      free(l);
      x.tinyasr_dealloc(err, 512);
      if (!p) throw new Error(e || 'could not start recognition');
      S = p;
      Ssid = sid || 0;
    }
    function finish() {
      if (!S) { const sid = Ssid; Ssid = 0; return { sid: sid, ev: [] }; }
      const sid = Ssid;
      try {
        const ev = JSON.parse(str(x.tinyasr_session_finish(S)) || '[]');
        return { sid: sid, ev: ev };
      } finally {
        freeSession();
        Ssid = sid;
        // freeSession cleared Ssid; keep the stopped message tied to its session.
        Ssid = sid;
      }
    }
    function postEvents(sid, evs) {
      if (evs && evs.length) self.postMessage({ type: 'events', sid: sid, ev: evs });
    }

    self.onmessage = async function (ev) {
      const m = ev.data;
      const where = m && m.type;
      const sid = (m && m.sid) || 0;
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
          start(m.lang, m.beam, m.lowCpu, m.sid);
        } else if (m.type === 'audio') {
          if (S) {
            const evs = JSON.parse(str(withPcm(m.x, function (p) {
              return x.tinyasr_session_push(S, p, m.x.length);
            })) || '[]');
            postEvents(Ssid || sid, evs);
          }
        } else if (m.type === 'stop') {
          let evs = [];
          let errText = '';
          try {
            const out = finish();
            evs = out.ev || [];
            postEvents(out.sid || sid, evs);
          } catch (err) {
            errText = String((err && err.message) || err);
            freeSession();
            self.postMessage({ type: 'error', where: 'stop', sid: sid, text: errText });
          }
          self.postMessage({ type: 'stopped', sid: sid });
        }
      } catch (err) {
        if (where === 'audio' || where === 'start' || where === 'stop') freeSession();
        self.postMessage({
          type: 'error', where: where, sid: sid,
          text: String((err && err.message) || err)
        });
      }
    };
  }

  function deferred() {
    let resolve, reject;
    const promise = new Promise(function (res, rej) { resolve = res; reject = rej; });
    return { promise: promise, resolve: resolve, reject: reject };
  }

  const TinyASR = {
    base: 'tinyasr/',
    model: 'en-ru-uk.tzf.gz',
    lang: 'en',
    beam: 1,
    lowCpu: false,
    _worker: null,
    _init: null,
    _model: null,
    _modelReady: false,
    _bootReady: false,
    _pendingInit: null,
    _pendingModel: null,
    _handlers: null,
    _active: false,
    _sessionOpen: false,
    _sidSeq: 0,
    _sid: 0,
    _pendingStop: null,
    _starting: null,
    text: text,

    configure: function (opts) {
      const o = opts || {};
      if (o.base) this.base = String(o.base);
      if (o.model) this.model = String(o.model);
      if (o.lang) this.lang = String(o.lang).toLowerCase();
      if (o.beam != null && isFinite(Number(o.beam))) this.beam = Math.max(0, Math.min(8, Math.round(Number(o.beam))));
      if (o.lowCpu != null && o.low_cpu != null) this.lowCpu = !!(o.lowCpu != null ? o.lowCpu : o.low_cpu);
      else if (o.lowCpu != null) this.lowCpu = !!o.lowCpu;
      else if (o.low_cpu != null) this.lowCpu = !!o.low_cpu;
    },

    isEnglish: function () {
      return String(this.lang || 'en').toLowerCase().indexOf('en') === 0;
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

    _failWorker: function (err) {
      const e = err instanceof Error ? err : new Error(String(err || 'the speech worker failed'));
      if (this._pendingInit) { this._pendingInit.reject(e); this._pendingInit = null; }
      if (this._pendingModel) { this._pendingModel.reject(e); this._pendingModel = null; }
      const stop = this._pendingStop;
      this._pendingStop = null;
      if (stop) {
        if (stop.handlers && stop.handlers.onError) {
          try { stop.handlers.onError(e); } catch (x) { /* ignore */ }
        }
        if (stop.handlers && stop.handlers.onStopped) {
          try { stop.handlers.onStopped(); } catch (x) { /* ignore */ }
        }
        stop.resolve();
      }
      const h = this._handlers;
      this._handlers = null;
      this._active = false;
      this._sessionOpen = false;
      if (this._worker) { try { this._worker.terminate(); } catch (x) { /* gone */ } }
      this._worker = null;
      this._init = null;
      this._model = null;
      this._modelReady = false;
      this._bootReady = false;
      this._sid = 0;
      if (h && h.onError) { try { h.onError(e); } catch (x) { /* ignore */ } }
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
          self._failWorker(err);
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
          self._bootReady = false;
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
      const sid = Number(m.sid) || 0;
      if (m.type === 'ready') {
        if (this._pendingInit) { this._pendingInit.resolve(); this._pendingInit = null; }
      } else if (m.type === 'loaded') {
        if (this._pendingModel) { this._pendingModel.resolve(m); this._pendingModel = null; }
      } else if (m.type === 'events') {
        const stop = this._pendingStop;
        const h = (stop && stop.sid === sid && stop.handlers) ? stop.handlers
          : (sid === this._sid ? this._handlers : null);
        if (h && h.onEvents) {
          try { h.onEvents(m.ev || [], m); } catch (err) { console.error('[tinyasr] events', err); }
        }
      } else if (m.type === 'stopped') {
        const stop = this._pendingStop;
        this._sessionOpen = false;
        if (stop && stop.sid === sid) {
          this._pendingStop = null;
          const h = stop.handlers || {};
          if (h.onStopped) {
            try { h.onStopped(); } catch (err) { /* ignore */ }
          }
          stop.resolve();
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
          const stop = this._pendingStop;
          const h = (stop && stop.sid === sid && stop.handlers) ? stop.handlers
            : (sid === this._sid ? this._handlers : null);
          if (h && h.onError) {
            try { h.onError(err); } catch (e) { /* ignore */ }
          }
        }
      }
    },

    /* Download and load the English speech model once. onProgress gets 0..1. */
    loadModel: function (onProgress) {
      if (this._modelReady) return Promise.resolve({ cached: true, file: this.model });
      if (this._model) return this._model;
      const self = this;
      this._model = (async function () {
        await self._boot();
        const response = await self._fetch(self.model);
        const raw = await self._streamToBuffer(response, onProgress);
        const buf = await gunzip(raw);
        if (!self._worker) throw new Error('the speech worker was closed');
        const loaded = deferred();
        self._pendingModel = loaded;
        self._worker.postMessage({ type: 'model', file: self.model, buf: buf }, [buf]);
        await loaded.promise;
        self._modelReady = true;
        return { file: self.model };
      })();
      this._model.catch(function () {
        self._model = null;
        self._modelReady = false;
      });
      return this._model;
    },

    /* Start a session. Resolves once the engine and model are ready and the
       worker has been told to listen. handlers: {onEvents, onStopped, onError}. */
    start: async function (handlers) {
      if (this._starting) {
        try { await this._starting; } catch (e) { /* start a fresh attempt */ }
      }
      const self = this;
      this._starting = (async function () {
        if (self._pendingStop) {
          try { await self._pendingStop.promise; } catch (e) { /* already ending */ }
        }
        if (self._active || self._sessionOpen) {
          await self.stop();
        }
        await self._boot();
        await self.loadModel();
        if (!self._worker) throw new Error('the speech worker was closed');
        const sid = ++self._sidSeq;
        self._sid = sid;
        self._handlers = handlers || {};
        self._active = true;
        self._sessionOpen = true;
        const english = self.isEnglish();
        self._worker.postMessage({
          type: 'start', sid: sid, lang: self.lang,
          // English gets the configured two-pass beam; other languages keep
          // the original greedy behaviour.
          beam: english ? self.beam : 1,
          lowCpu: english ? self.lowCpu : false,
        });
        return sid;
      })();
      try {
        return await this._starting;
      } finally {
        self._starting = null;
      }
    },

    /* Send one chunk of 16 kHz mono float audio. When takeOwnership is true
       the buffer is transferred to the worker without an extra copy. */
    accept: function (samples, takeOwnership) {
      if (!this._worker || !this._active || !this._sessionOpen || !samples || !samples.length) return;
      if (takeOwnership && samples.buffer instanceof ArrayBuffer &&
          samples.byteOffset === 0 && samples.byteLength === samples.buffer.byteLength) {
        this._worker.postMessage({ type: 'audio', x: samples }, [samples.buffer]);
        return;
      }
      const copy = new Float32Array(samples.length);
      copy.set(samples);
      this._worker.postMessage({ type: 'audio', x: copy }, [copy.buffer]);
    },

    /* Finish the current session and flush its final events. handlers can
       carry onEvents/onStopped/onError for this stop; without handlers the
       current session handlers are used. The returned promise resolves when
       the worker has frozen and freed its session. */
    stop: function (handlers) {
      this._active = false;
      const h = handlers || this._handlers || {};
      const finishEmpty = () => {
        if (h.onStopped) { try { h.onStopped(); } catch (e) { /* ignore */ } }
      };
      if (!this._worker || !this._bootReady || !this._sessionOpen) {
        this._handlers = null;
        this._sessionOpen = false;
        return Promise.resolve().then(finishEmpty);
      }
      if (this._pendingStop) return this._pendingStop.promise;
      const sid = this._sid;
      const d = deferred();
      this._pendingStop = { sid: sid, handlers: h, resolve: d.resolve, promise: d.promise };
      this._handlers = null;
      this._worker.postMessage({ type: 'stop', sid: sid });
      return d.promise;
    },

    /* Release the worker and cached model (used on tests and full teardown). */
    dispose: function () {
      if (this._worker) { try { this._worker.terminate(); } catch (e) { /* gone */ } }
      this._worker = null;
      this._init = null;
      this._model = null;
      this._modelReady = false;
      this._bootReady = false;
      this._handlers = null;
      this._active = false;
      this._sessionOpen = false;
      this._pendingInit = null;
      this._pendingModel = null;
      this._pendingStop = null;
    },
  };

  global.TinyASR = TinyASR;
  if (typeof module === 'object' && module.exports) module.exports = TinyASR;
})(typeof window !== 'undefined' ? window : globalThis);
