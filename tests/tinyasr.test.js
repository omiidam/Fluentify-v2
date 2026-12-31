'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const dsp = require('../web/tinyasr/tinyasr-dsp.js');
const TinyASR = require('../web/tinyasr/tinyasr.js');

function runChunks(samples, rate, opts, chunkSize) {
  const proc = dsp.createStreamProcessor(opts || {});
  const step = chunkSize || 128;
  const parts = [];
  for (let i = 0; i < samples.length; i += step) {
    const y = proc.process([samples.subarray(i, Math.min(i + step, samples.length))], rate);
    if (y && y.length) parts.push(y);
  }
  const tail = proc.flush();
  if (tail && tail.length) parts.push(tail);
  let n = 0;
  for (const a of parts) n += a.length;
  const out = new Float32Array(n);
  let at = 0;
  for (const a of parts) { out.set(a, at); at += a.length; }
  return { out, stats: proc.stats() };
}

function sine(rate, seconds, hz, amp, offset) {
  const n = Math.round(rate * seconds);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = (offset || 0) + amp * Math.sin(2 * Math.PI * hz * i / rate);
  return x;
}

function rms(a, from, to) {
  let s = 0;
  const lo = from || 0, hi = to || a.length;
  for (let i = lo; i < hi; i++) s += a[i] * a[i];
  return Math.sqrt(s / Math.max(1, hi - lo));
}

test('TinyASR DSP: 16 kHz bypass is lossless when stages are off', () => {
  const x = sine(16000, 0.5, 440, 0.4);
  const { out } = runChunks(x, 16000, { dcBlock: false, agc: false });
  assert.equal(out.length, x.length);
  for (let i = 0; i < x.length; i++) assert.ok(Math.abs(out[i] - x[i]) < 1e-6);
});

test('TinyASR DSP: stereo downmix and malformed samples stay finite', () => {
  const left = new Float32Array([0.4, -0.2, NaN, 0.2]);
  const right = new Float32Array([0.2, 0.2, 0.6, Infinity]);
  const proc = dsp.createStreamProcessor({ dcBlock: false, agc: false });
  const y = proc.process([left, right], 16000);
  assert.equal(y.length, 4);
  assert.ok(Math.abs(y[0] - 0.3) < 1e-6);
  assert.equal(y[1], 0);
  assert.ok(Number.isFinite(y[2]) && Number.isFinite(y[3]));
  assert.equal(proc.process([], 16000).length, 0);
  assert.equal(proc.process([new Float32Array(0)], 16000).length, 0);
});

test('TinyASR DSP: DC removal settles a constant offset without touching the API', () => {
  const x = sine(16000, 1.0, 440, 0.1, 0.3);
  const { out } = runChunks(x, 16000, { agc: false });
  assert.equal(out.length, x.length);
  let mean = 0;
  for (let i = 8000; i < out.length; i++) mean += out[i];
  mean /= (out.length - 8000);
  assert.ok(Math.abs(mean) < 0.01, 'late mean should be near zero: ' + mean);
});

test('TinyASR DSP: 48 kHz and 44.1 kHz downsampling keeps length and rejects aliases', () => {
  for (const rate of [48000, 44100]) {
    const x = sine(rate, 1.0, 1000, 0.5);
    const { out } = runChunks(x, rate, { dcBlock: false, agc: false });
    assert.ok(Math.abs(out.length - 16000) <= 1, rate + ' length ' + out.length);
    const level = rms(out, 4000, out.length);
    assert.ok(level > 0.25 && level < 0.45, rate + ' 1 kHz level ' + level);
  }
  const high = sine(48000, 0.5, 10000, 0.5);
  const { out } = runChunks(high, 48000, { dcBlock: false, agc: false });
  assert.ok(rms(out, 1000, out.length) < 0.01, '10 kHz alias was not attenuated');
});

test('TinyASR DSP: AGC boosts quiet speech but not silent noise', () => {
  // 0.3 s room noise, then a quiet speech-like burst, then silence.
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  const n = 16000 * 2;
  const quiet = new Float32Array(n);
  for (let i = 0; i < n; i++) quiet[i] = rnd() * 2e-6;
  for (let i = Math.round(0.35 * 16000); i < Math.round(1.2 * 16000); i++) {
    const t = i / 16000;
    quiet[i] += 6e-5 * Math.sin(2 * Math.PI * 280 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t));
  }
  const { out, stats } = runChunks(quiet, 16000, {});
  assert.equal(out.length, quiet.length);
  const before = rms(quiet, 5600, 19000);
  const after = rms(out, 5600, 19000);
  assert.ok(after > before * 5, 'quiet speech should be boosted: ' + before + ' -> ' + after);
  assert.ok(stats.clampCount === 0, 'AGC must not clip');
  assert.ok(stats.gain <= 32.01);

  const noiseOnly = new Float32Array(16000);
  for (let i = 0; i < noiseOnly.length; i++) noiseOnly[i] = rnd() * 0.0002;
  const res = runChunks(noiseOnly, 16000, {});
  const ratio = rms(res.out, 4000, res.out.length) / Math.max(1e-9, rms(noiseOnly, 4000, noiseOnly.length));
  assert.ok(ratio < 2.5, 'background noise should not be amplified much: ' + ratio);
});

test('TinyASR DSP: AGC noise-floor ceiling caps background-noise gain', () => {
  let seed = 11;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  const n = 16000 * 2;
  const mixed = new Float32Array(n);
  for (let i = 0; i < n; i++) mixed[i] = rnd() * 0.001;
  for (let i = Math.round(0.35 * 16000); i < Math.round(1.1 * 16000); i++) {
    mixed[i] += 0.01 * Math.sin(2 * Math.PI * 280 * i / 16000);
  }
  const { out, stats } = runChunks(mixed, 16000, {});
  assert.equal(out.length, mixed.length);
  assert.ok(stats.noiseSafeGain < 10, 'noise ceiling should limit the gain: ' + stats.noiseSafeGain);
  assert.ok(stats.gain <= stats.noiseSafeGain + 1e-6);
  assert.ok(stats.clampCount === 0);
  const tailRatio = rms(out, 24000, out.length) / Math.max(1e-9, rms(mixed, 24000, mixed.length));
  assert.ok(tailRatio < 2.0, 'background noise should not stay amplified: ' + tailRatio);
});

test('TinyASR DSP: chunk size does not change the processed audio', () => {
  const x = sine(16000, 1.0, 220, 0.1);
  const a = runChunks(x, 16000, {}, x.length);
  const b = runChunks(x, 16000, {}, 128);
  assert.equal(a.out.length, b.out.length);
  for (let i = 0; i < a.out.length; i++) assert.ok(Math.abs(a.out[i] - b.out[i]) < 1e-5);
});

test('TinyASR DSP: worklet source is valid JavaScript', () => {
  const src = dsp.workletSource();
  assert.ok(src.indexOf('registerProcessor("tinyasr-en-processor"') >= 0);
  assert.doesNotThrow(() => new Function('AudioWorkletProcessor', 'registerProcessor', src));
});

test('TinyASR text: polish never corrects grammar and preserves repeated words', () => {
  const { polish, stripWrittenPrefix, reconcilePartial } = TinyASR.text;
  assert.equal(polish('i want to going to school.'), 'I want to going to school.');
  assert.equal(polish("i'm very very happy"), "I'm very very happy");
  assert.equal(polish('fluenty english'), 'Fluenty English');
  assert.equal(stripWrittenPrefix('', 'very very good'), 'very very good');
  assert.equal(stripWrittenPrefix('Hello world', 'hello, world!'), '');
  assert.equal(stripWrittenPrefix('Hello', 'Hello, world'), 'world');
  assert.equal(stripWrittenPrefix('I want', 'I want to going'), 'to going');

  const first = reconcilePartial(null, 'I want to going', 1000);
  assert.equal(first.text, 'I want to going');
  const ext = reconcilePartial(first.state, 'I want to going to school', 1020);
  assert.equal(ext.text, 'I want to going to school');
  const tail = reconcilePartial(ext.state, 'I want to going to schools', 1040);
  assert.equal(tail.text, 'I want to going to school');
  const confirmed = reconcilePartial(tail.state, 'I want to going to schools', 1060);
  assert.equal(confirmed.text, 'I want to going to schools');
  const major = reconcilePartial(ext.state, 'I want to go to school', 1040);
  assert.equal(major.text, 'I want to go to school');
});

test('TinyASR wrapper: stop flushes final events before onStopped and drops stale events', async () => {
  const posts = [];
  const orig = {
    worker: TinyASR._worker, boot: TinyASR._bootReady, open: TinyASR._sessionOpen,
    sid: TinyASR._sid, active: TinyASR._active, handlers: TinyASR._handlers,
    pendingStop: TinyASR._pendingStop, init: TinyASR._init, model: TinyASR._model,
    modelReady: TinyASR._modelReady,
  };
  try {
    TinyASR._worker = { postMessage: (m) => posts.push(m), terminate() {} };
    TinyASR._bootReady = true;
    TinyASR._sessionOpen = true;
    TinyASR._sid = 7;
    TinyASR._active = true;
    TinyASR._handlers = { onEvents() {} };
    TinyASR._pendingStop = null;
    const seen = [];
    let stopped = 0;
    const p = TinyASR.stop({
      onEvents: (evs, m) => seen.push({ evs, sid: m.sid }),
      onStopped: () => { stopped += 1; },
    });
    assert.equal(posts.length, 1);
    assert.equal(posts[0].type, 'stop');
    assert.equal(posts[0].sid, 7);
    TinyASR._onMessage({ type: 'events', sid: 7, ev: [{ type: 'commit', words: [{ text: 'hello' }] }] });
    TinyASR._onMessage({ type: 'stopped', sid: 7 });
    await p;
    assert.equal(stopped, 1);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].sid, 7);
    TinyASR._onMessage({ type: 'events', sid: 7, ev: [{ type: 'commit', words: [{ text: 'stale' }] }] });
    assert.equal(seen.length, 1, 'stale session events must be ignored');
    assert.equal(TinyASR._active, false);
  } finally {
    TinyASR._worker = orig.worker;
    TinyASR._bootReady = orig.boot;
    TinyASR._sessionOpen = orig.open;
    TinyASR._sid = orig.sid;
    TinyASR._active = orig.active;
    TinyASR._handlers = orig.handlers;
    TinyASR._pendingStop = orig.pendingStop;
    TinyASR._init = orig.init;
    TinyASR._model = orig.model;
    TinyASR._modelReady = orig.modelReady;
  }
});
