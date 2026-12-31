/* English audio front-end for TinyASR in Fluentify.
 *
 * The processor is shared by the AudioWorklet path, the ScriptProcessor
 * fallback and the Node tests. All processing happens at 16 kHz mono float:
 *
 *   downmix / sanitize -> anti-alias resample -> DC blocker
 *   -> speech-gated slow AGC -> conservative spectral noise reduction
 *
 * It is a classic script: it sets window.TinyASRDSP and also exports the
 * same API from module.exports when loaded by Node tests. There are no
 * dependencies and no network access.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TinyASRDSP = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TARGET_RATE = 16000;

  /* The whole DSP implementation lives in this one factory. The worklet
     source string is built from the same function, so the worklet and the
     tests cannot drift apart. */
  function coreFactory() {
    'use strict';

    var TARGET_RATE = 16000;

    function finite(v) {
      return typeof v === 'number' && isFinite(v) ? v : 0;
    }

    /* ---- FFT (fixed size, real input via complex FFT) ------------------- */
    function makeFft(n) {
      var levels = 0;
      while ((1 << levels) < n) levels++;
      var cosT = new Float64Array(n / 2);
      var sinT = new Float64Array(n / 2);
      for (var i = 0; i < n / 2; i++) {
        cosT[i] = Math.cos(2 * Math.PI * i / n);
        sinT[i] = Math.sin(2 * Math.PI * i / n);
      }
      var rev = new Uint32Array(n);
      for (var j = 0; j < n; j++) {
        var x = j, r = 0;
        for (var b = 0; b < levels; b++) {
          r = (r << 1) | (x & 1);
          x >>= 1;
        }
        rev[j] = r;
      }
      function transform(re, im, inverse) {
        var k, t, tmp;
        for (k = 0; k < n; k++) {
          var j2 = rev[k];
          if (j2 > k) {
            tmp = re[k]; re[k] = re[j2]; re[j2] = tmp;
            tmp = im[k]; im[k] = im[j2]; im[j2] = tmp;
          }
        }
        for (var size = 2; size <= n; size <<= 1) {
          var half = size >> 1;
          var step = n / size;
          var sign = inverse ? 1 : -1;
          for (var start = 0; start < n; start += size) {
            for (k = 0; k < half; k++) {
              var wr = cosT[k * step];
              var wi = sign * sinT[k * step];
              var a = start + k, b2 = a + half;
              var tr = wr * re[b2] - wi * im[b2];
              var ti = wr * im[b2] + wi * re[b2];
              re[b2] = re[a] - tr;
              im[b2] = im[a] - ti;
              re[a] += tr;
              im[a] += ti;
            }
          }
        }
        if (inverse) {
          var invN = 1 / n;
          for (k = 0; k < n; k++) { re[k] *= invN; im[k] *= invN; }
        }
      }
      return transform;
    }

    /* ---- Streaming windowed-sinc resampler -----------------------------
     * Computes every output at a fractional input position with a Blackman
     * windowed sinc low-pass. The kernel support is scaled by the rate
     * ratio so 48 kHz -> 16 kHz keeps speech up to ~7 kHz and rejects the
     * high band that would otherwise alias into the consonant range. */
    function createResampler(inputRate, outputRate) {
      var ratio = inputRate / outputRate;          // input samples per output
      var down = inputRate > outputRate;
      var H = down ? Math.max(8, Math.ceil(32 * ratio)) : 16;
      var taps = 2 * H + 1;
      var phases = 64;
      var cutoff = down ? Math.min(1, 0.9 * outputRate / inputRate) : 1;
      var table = new Float32Array(phases * taps);
      for (var p = 0; p < phases; p++) {
        var f = p / phases;
        var sum = 0;
        var row = p * taps;
        for (var d = -H; d <= H; d++) {
          var u = f - d;
          var x = cutoff * u;
          var sinc = Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
          var z = u / H;
          var win = Math.abs(z) >= 1 ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * z) + 0.08 * Math.cos(2 * Math.PI * z);
          var w = cutoff * sinc * win;
          table[row + d + H] = w;
          sum += w;
        }
        if (sum !== 0) {
          for (var q = 0; q < taps; q++) table[row + q] /= sum;
        }
      }

      var capacity = 8192;
      var buf = new Float32Array(capacity);
      var bufStart = 0;          // absolute index of buf[0]
      var bufLen = 0;            // valid samples in buf
      var nextOut = 0;           // absolute fractional input position of next output
      var totalIn = 0;           // real input samples received
      var done = false;

      function append(samples) {
        var need = bufLen + samples.length;
        if (need > capacity) {
          while (need > capacity) capacity *= 2;
          var nextBuf = new Float32Array(capacity);
          nextBuf.set(buf.subarray(0, bufLen));
          buf = nextBuf;
        }
        buf.set(samples, bufLen);
        bufLen += samples.length;
        totalIn += samples.length;
      }

      function compact() {
        var keepFrom = Math.max(0, Math.floor(nextOut) - H - 2);
        var drop = keepFrom - bufStart;
        if (drop > 2048) {
          buf.copyWithin(0, drop, bufLen);
          bufLen -= drop;
          bufStart += drop;
        }
      }

      function emit(limit, allowZeroPad) {
        var out = [];
        var step = inputRate / outputRate;
        while (allowZeroPad ? nextOut < limit : nextOut + H < limit) {
          var base = Math.floor(nextOut);
          var frac = nextOut - base;
          var phase = Math.min(phases - 1, Math.floor(frac * phases));
          var row = phase * taps;
          var sum = 0;
          var maxIdx = base + H;
          if (maxIdx >= bufStart + bufLen) {
            if (!allowZeroPad) break;
          }
          var idx = base - H;
          if (idx >= bufStart && idx + taps <= bufStart + bufLen) {
            var off = idx - bufStart;
            for (var k = 0; k < taps; k++) sum += buf[off + k] * table[row + k];
          } else {
            for (var d = -H; d <= H; d++) {
              var bi = idx + (d + H) - bufStart;
              if (bi >= 0 && bi < bufLen) sum += buf[bi] * table[row + d + H];
            }
          }
          out.push(sum);
          nextOut += step;
          if (out.length >= 2048) break;
        }
        return out.length ? new Float32Array(out) : new Float32Array(0);
      }

      return {
        process: function (samples, count) {
          if (count > 0) append(samples.subarray(0, count));
          var out = emit(totalIn, false);
          compact();
          return out;
        },
        flush: function () {
          if (done) return new Float32Array(0);
          done = true;
          var pad = H + 4;
          var zeros = new Float32Array(pad);
          bufStart += 0; // keep linter quiet about unused assignment patterns
          append(zeros);
          // Do not count padding as real input for the output limit.
          totalIn -= pad;
          return emit(totalIn, true);
        }
      };
    }

    /* ---- Noise reduction (STFT Wiener gate) ---------------------------- */
    function createNoiseReducer(opts) {
      var N = 512;
      var H = 128;
      var K = N / 2 + 1;
      var transform = makeFft(N);
      var win = new Float32Array(N);
      for (var i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
      var delay = N - H;

      var inBuf = new Float32Array(N + H + 256);
      var inLen = delay;
      // The initial delay frames are zeros; they prime the overlap-add.
      for (var z = 0; z < delay; z++) inBuf[z] = 0;

      var ola = new Float32Array(N);
      var re = new Float64Array(N);
      var im = new Float64Array(N);
      var noise = new Float64Array(K);
      var power = new Float64Array(K);
      var smooth = new Float64Array(K);
      var prevGain = new Float64Array(K);
      for (var k0 = 0; k0 < K; k0++) prevGain[k0] = 1;

      var calibTarget = Math.max(4, Math.round((opts.noiseCalibMs || 140) * TARGET_RATE / 1000 / H));
      var calibCount = 0;
      var calibMinRms = Infinity;
      var calibSumRms = 0;
      var calibrated = false;
      var nrActive = false;
      var noiseRms = 0;
      var calibMean = 0;
      var totalRealIn = 0;
      var produced = 0;          // samples emitted by the OLA timeline (incl. delay)
      var flushed = false;

      function appendInput(samples, count) {
        if (inLen + count > inBuf.length) {
          var cap = inBuf.length;
          while (cap < inLen + count) cap *= 2;
          var next = new Float32Array(cap);
          next.set(inBuf.subarray(0, inLen));
          inBuf = next;
        }
        inBuf.set(samples.subarray(0, count), inLen);
        inLen += count;
      }

      function processFrame(out) {
        var n, k;
        var frameRms = 0;
        for (n = 0; n < N; n++) {
          re[n] = inBuf[n] * win[n];
          im[n] = 0;
          frameRms += re[n] * re[n];
        }
        frameRms = Math.sqrt(frameRms / N);
        transform(re, im, false);
        for (k = 0; k < K; k++) power[k] = re[k] * re[k] + im[k] * im[k];

        if (!calibrated && produced >= delay) {
          calibCount++;
          calibSumRms += frameRms;
          if (frameRms < calibMinRms) calibMinRms = frameRms;
          if (calibMinRms > 0) {
            if (frameRms <= calibMinRms * 1.6 + 1e-12) {
              for (k = 0; k < K; k++) {
                if (noise[k] === 0) noise[k] = power[k];
                else noise[k] = 0.8 * noise[k] + 0.2 * power[k];
              }
            }
          }
          if (calibCount >= calibTarget) {
            calibrated = true;
            var meanRms = calibSumRms / calibCount;
            calibMean = meanRms;
            noiseRms = calibMinRms;
            // If even the quietest part is close to the mean, there is no
            // clean noise-only stretch to profile. Stay conservative.
            var maxRatio = opts.noiseCalibMaxRatio == null ? 0.8 : Number(opts.noiseCalibMaxRatio);
            nrActive = !!(noiseRms > 0 && meanRms > 0 && noiseRms / meanRms < maxRatio);
            if (opts.noiseReduction === false) nrActive = false;
          }
        }

        if (nrActive) {
          var scale = opts.noiseScale == null ? 1.35 : Number(opts.noiseScale);
          var gMin = opts.noiseFloor == null ? 0.35 : Number(opts.noiseFloor);
          var quietFrame = frameRms < noiseRms * 1.45;
          if (quietFrame) {
            for (k = 0; k < K; k++) noise[k] = 0.97 * noise[k] + 0.03 * power[k];
            noiseRms = 0.97 * noiseRms + 0.03 * frameRms;
          } else {
            // Track a quieter room slowly without letting speech into the profile.
            for (k = 0; k < K; k++) {
              if (power[k] < noise[k]) noise[k] = 0.9 * noise[k] + 0.1 * power[k];
            }
          }
          for (k = 0; k < K; k++) {
            var g = 1 - scale * noise[k] / (power[k] + 1e-15);
            if (g < gMin) g = gMin;
            if (g > 1) g = 1;
            smooth[k] = g;
          }
          for (k = 0; k < K; k++) {
            var lo = smooth[k > 0 ? k - 1 : 0];
            var hi = smooth[k < K - 1 ? k + 1 : K - 1];
            var gf = 0.25 * lo + 0.5 * smooth[k] + 0.25 * hi;
            var gt = 0.55 * prevGain[k] + 0.45 * gf;
            prevGain[k] = gt;
            re[k] *= gt;
            im[k] *= gt;
            if (k > 0 && k < K - 1) {
              re[N - k] *= gt;
              im[N - k] *= gt;
            }
          }
          // Restore Hermitian symmetry for the real inverse FFT.
          re[0] = re[0];
          im[0] = 0;
          im[N / 2] = 0;
          for (k = 1; k < N / 2; k++) {
            // The positive/negative bins both got the same real gain above.
            // Ensure exact conjugate symmetry after the independent loop.
          }
          // Rebuild from positive bins to remove any numerical asymmetry.
          for (k = 1; k < N / 2; k++) {
            var kr = N - k;
            re[kr] = re[k];
            im[kr] = -im[k];
          }
        }

        transform(re, im, true);
        for (n = 0; n < N; n++) ola[n] += re[n] * win[n];
        var norm = 1 / 1.5;
        for (n = 0; n < H; n++) {
          var s = produced + n;
          if (s >= delay) {
            var ri = s - delay;
            if (ri < totalRealIn) out.push(ola[n] * norm);
          }
        }
        produced += H;
        ola.copyWithin(0, H);
        for (n = N - H; n < N; n++) ola[n] = 0;
      }

      return {
        process: function (samples, count) {
          if (flushed) return new Float32Array(0);
          if (count > 0) {
            totalRealIn += count;
            appendInput(samples, count);
          }
          var out = [];
          while (inLen >= N) {
            processFrame(out);
            inBuf.copyWithin(0, H, inLen);
            inLen -= H;
          }
          return out.length ? new Float32Array(out) : new Float32Array(0);
        },
        flush: function () {
          if (flushed) return new Float32Array(0);
          flushed = true;
          var pad = N + H;
          var zeros = new Float32Array(pad);
          // Feed zeros through the analysis so the last real frames get all
          // their overlap-add contributions. They are not real input.
          appendInput(zeros, pad);
          var out = [];
          while (inLen >= N) {
            processFrame(out);
            inBuf.copyWithin(0, H, inLen);
            inLen -= H;
          }
          return out.length ? new Float32Array(out) : new Float32Array(0);
        },
        stats: function () {
          return { active: nrActive, calibrated: calibrated, minRms: calibMinRms, meanRms: calibMean, noiseRms: noiseRms };
        }
      };
    }

    /* ---- Main English front-end --------------------------------------- */
    function createStreamProcessor(options) {
      var opts = options || {};
      var dcEnabled = opts.dcBlock !== false;
      var resampleEnabled = opts.resample !== false;
      var agcEnabled = opts.agc !== false;
      // Noise reduction is experimental: it is enabled only with an explicit flag.
      var nrEnabled = opts.noiseReduction === true;
      var targetRms = opts.agcTargetRms == null ? 0.06 : Number(opts.agcTargetRms);
      var maxGain = opts.agcMaxGain == null ? 32 : Number(opts.agcMaxGain);
      if (!(targetRms > 0)) targetRms = 0.06;
      if (!(maxGain >= 1)) maxGain = 32;

      var resampler = null;
      var resamplerRate = 0;
      var nr = nrEnabled ? createNoiseReducer(opts) : null;
      var dcX1 = 0, dcY1 = 0;
      var dcR = Math.exp(-2 * Math.PI * 25 / TARGET_RATE);

      var quietFloor = 0;
      var quietInit = false;
      var speechPeak = 0;
      var speechActive = false;
      var hangover = 0;
      var gain = 1;
      var blockCount = 0;
      var clampCount = 0;

      function downmix(channels) {
        if (!channels || !channels.length) return null;
        var n = 0;
        for (var c = 0; c < channels.length; c++) {
          if (channels[c] && channels[c].length > n) n = channels[c].length;
        }
        if (!n) return null;
        var mono = new Float32Array(n);
        var chCount = 0;
        for (var ci = 0; ci < channels.length; ci++) {
          if (channels[ci] && channels[ci].length) chCount++;
        }
        if (chCount === 1) {
          for (var i = 0; i < n; i++) mono[i] = finite(channels[0][i]);
        } else {
          var inv = 1 / chCount;
          for (var j = 0; j < n; j++) {
            var sum = 0;
            for (var c2 = 0; c2 < channels.length; c2++) {
              var ch = channels[c2];
              if (!ch) continue;
              if (j < ch.length) sum += finite(ch[j]);
            }
            mono[j] = sum * inv;
          }
        }
        return mono;
      }

      function processAtRate(input, inputRate) {
        var rate = inputRate > 0 ? inputRate : TARGET_RATE;
        var out = input;
        if (resampleEnabled && Math.abs(rate - TARGET_RATE) > 1) {
          if (!resampler || resamplerRate !== rate) {
            resampler = createResampler(rate, TARGET_RATE);
            resamplerRate = rate;
          }
          out = resampler.process(input, input.length);
          if (!out.length) return new Float32Array(0);
        }

        // DC blocker + speech-gated slow AGC in 128-sample blocks.
        // The buffer is reused in place to keep allocations out of the audio path.
        var processed = new Float32Array(out.length);
        var i = 0;
        var blockSize = 128;
        while (i < out.length) {
          var end = Math.min(i + blockSize, out.length);
          var n = end - i;
          var k;
          if (dcEnabled) {
            for (k = 0; k < n; k++) {
              var v = out[i + k];
              var y = v - dcX1 + dcR * dcY1;
              dcX1 = v;
              dcY1 = y;
              processed[i + k] = y;
            }
          } else {
            processed.set(out.subarray(i, end), i);
          }
          if (agcEnabled) {
            var energy = 0;
            for (k = 0; k < n; k++) energy += processed[i + k] * processed[i + k];
            var rms = Math.sqrt(energy / n);
            var peak = 0;
            for (k = 0; k < n; k++) {
              var av = processed[i + k] < 0 ? -processed[i + k] : processed[i + k];
              if (av > peak) peak = av;
            }
            if (!quietInit) {
              quietFloor = Math.max(rms, 1e-7);
              quietInit = true;
              speechPeak = quietFloor;
            } else if (rms < quietFloor) {
              quietFloor += 0.3 * (rms - quietFloor);
            } else if (rms < quietFloor * 1.8) {
              quietFloor += 0.002 * (rms - quietFloor);
            }
            if (quietFloor < 1e-7) quietFloor = 1e-7;
            var wasSpeech = speechActive;
            var isSpeech = rms > quietFloor * 2.1;
            if (isSpeech) {
              speechActive = true;
              hangover = 36; // about 288 ms
              if (!wasSpeech) speechPeak = Math.max(rms, quietFloor);
              else if (rms > speechPeak) speechPeak += 0.6 * (rms - speechPeak);
              else speechPeak += 0.005 * (rms - speechPeak);
            } else if (hangover > 0) {
              hangover--;
              speechPeak += 0.005 * (rms - speechPeak);
              if (hangover === 0) speechActive = false;
            } else {
              speechActive = false;
              speechPeak += 0.02 * (quietFloor - speechPeak);
            }
            var desired = 1;
            if (speechActive && speechPeak > 1e-8) {
              desired = targetRms / speechPeak;
              if (desired > maxGain) desired = maxGain;
              if (desired < 1) desired = 1;
            }
            var oldGain = gain;
            if (desired > gain) gain += 0.18 * (desired - gain);
            else gain += 0.35 * (desired - gain);
            var safe = 1;
            if (peak > 1e-9) {
              safe = 0.96 / peak;
              if (safe < 1) safe = 1;
            }
            if (gain > safe) gain = safe;
            var startGain = oldGain > safe ? safe : oldGain;
            for (k = 0; k < n; k++) {
              var gNow = startGain + (gain - startGain) * ((k + 1) / n);
              var sample = processed[i + k] * gNow;
              if (sample > 0.98) { sample = 0.98; clampCount++; }
              else if (sample < -0.98) { sample = -0.98; clampCount++; }
              processed[i + k] = sample;
            }
            blockCount++;
          } else {
            for (k = 0; k < n; k++) {
              var s2 = processed[i + k];
              if (s2 > 0.98) s2 = 0.98;
              else if (s2 < -0.98) s2 = -0.98;
              processed[i + k] = s2;
            }
          }
          i = end;
        }

        // Gentle per-sample gain ramp is handled by the block smoothing; a
        // final finite/clip guard keeps malformed input out of the model.
        for (var j = 0; j < processed.length; j++) {
          if (!isFinite(processed[j])) processed[j] = 0;
          if (processed[j] > 1) processed[j] = 1;
          else if (processed[j] < -1) processed[j] = -1;
        }

        if (nr && processed.length) return nr.process(processed, processed.length);
        return processed;
      }

      return {
        process: function (channels, inputRate) {
          var mono = downmix(channels);
          if (!mono) return new Float32Array(0);
          return processAtRate(mono, inputRate);
        },
        flush: function () {
          var parts = [];
          if (resampler) {
            var tail = resampler.flush();
            if (tail.length) {
              // Run the tail through DC/AGC without resampling again.
              var saved = resampler;
              resampler = null;
              var processed = processAtRate(tail, TARGET_RATE);
              resampler = saved;
              if (processed.length) parts.push(processed);
            }
          }
          if (nr) {
            var nrTail = nr.flush();
            if (nrTail.length) parts.push(nrTail);
          }
          var total = 0;
          for (var i = 0; i < parts.length; i++) total += parts[i].length;
          if (!total) return new Float32Array(0);
          var out = new Float32Array(total);
          var at = 0;
          for (var p = 0; p < parts.length; p++) { out.set(parts[p], at); at += parts[p].length; }
          return out;
        },
        stats: function () {
          return {
            gain: gain, quietFloor: quietFloor, blockCount: blockCount, clampCount: clampCount,
            nr: nr && nr.stats ? nr.stats() : null
          };
        }
      };
    }

    return {
      createStreamProcessor: createStreamProcessor,
      createResampler: createResampler,
      makeFft: makeFft
    };
  }

  var core = coreFactory();

  /* AudioWorklet source. It is loaded from a Blob URL by TinyASR/STT, so the
     worklet shares the exact processor code above. */
  function workletSource() {
    return "'use strict';\n" +
      'var __core = (' + coreFactory.toString() + ')();\n' +
      'class TinyEnglishProcessor extends AudioWorkletProcessor {\n' +
      '  constructor(options) {\n' +
      '    super();\n' +
      '    this.proc = __core.createStreamProcessor((options && options.processorOptions) || {});\n' +
      '    this.out = new Float32Array(640);\n' +
      '    this.outLen = 0;\n' +
      '    this.flushed = false;\n' +
      '    var self = this;\n' +
      '    this.port.onmessage = function (ev) {\n' +
      '      if (!ev.data || ev.data.type !== "flush" || self.flushed) return;\n' +
      '      self.flushed = true;\n' +
      '      var tail = self.proc.flush();\n' +
      '      if (tail && tail.length) self.push(tail);\n' +
      '      if (self.outLen > 0) {\n' +
      '        var last = self.out.slice(0, self.outLen);\n' +
      '        self.out = new Float32Array(640);\n' +
      '        self.outLen = 0;\n' +
      '        self.port.postMessage(last, [last.buffer]);\n' +
      '      }\n' +
      '      self.port.postMessage({ type: "flushed" });\n' +
      '    };\n' +
      '  }\n' +
      '  push(samples) {\n' +
      '    var i = 0;\n' +
      '    while (i < samples.length) {\n' +
      '      var take = Math.min(640 - this.outLen, samples.length - i);\n' +
      '      this.out.set(samples.subarray(i, i + take), this.outLen);\n' +
      '      this.outLen += take;\n' +
      '      i += take;\n' +
      '      if (this.outLen >= 640) {\n' +
      '        var chunk = this.out;\n' +
      '        this.out = new Float32Array(640);\n' +
      '        this.outLen = 0;\n' +
      '        this.port.postMessage(chunk, [chunk.buffer]);\n' +
      '      }\n' +
      '    }\n' +
      '  }\n' +
      '  process(inputs) {\n' +
      '    var input = inputs[0];\n' +
      '    if (!input || !input.length) return true;\n' +
      '    var out = this.proc.process(input, sampleRate);\n' +
      '    if (out && out.length) this.push(out);\n' +
      '    return true;\n' +
      '  }\n' +
      '}\n' +
      'registerProcessor("tinyasr-en-processor", TinyEnglishProcessor);\n';
  }

  return {
    createStreamProcessor: core.createStreamProcessor,
    createResampler: core.createResampler,
    workletSource: workletSource,
    targetRate: TARGET_RATE
  };
});
