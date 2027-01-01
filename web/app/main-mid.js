/* ================================================================== PLAYER
 * One bar under the header for everything that makes a sound: the BBC clips
 * and the spoken words. Before this every card carried its own Audio object
 * and its own button, so a six-minute episode could only be halted by finding
 * the card it came from and pressing pause - and pause is not stop, it leaves
 * the position behind and the download half done.
 *
 * One Howler player (howler.js by GoldFire Studios, MIT) is what makes "one
 * thing at a time" true rather than aspirational: two clips playing over each
 * other is the failure mode every per-card player has. Howler handles the
 * Web Audio/HTML5 fallback, mobile unlock, seeking, pause/resume and errors.
 */
const Player = (() => {
  const RATES = [0.75, 1, 1.25, 1.5];
  let mounted = false;
  let els = null;
  let sound = null;            // Howl instance for the current clip
  let clip = null;             // {src, title, owner, kind}
  let queue = null;            // {items, index, rate, title, kind, onLine, onEnd, token}
  let mode = null;             // null | 'clip' | 'speech'
  let paused = false;
  let currentRate = 1;         // user's chosen speed
  let speechEntry = null;      // Speech.playing entry the bar is showing
  let speechText = '';
  let speechTitle = '';
  let speechKind = 'Voice';
  let speechElapsed = 0;       // ms already spoken
  let speechSince = 0;         // timestamp the current stretch started
  let queueSeq = 0;
  let queueTimer = 0;
  let queueTitle = '';
  let queueKind = '';
  let seeking = false;
  let frame = 0;
  let frameAt = 0;
  const nextFrame = window.requestAnimationFrame
    ? (fn) => window.requestAnimationFrame(fn)
    : (fn) => window.setTimeout(fn, 80);
  const cancelFrame = window.cancelAnimationFrame
    ? (id) => window.cancelAnimationFrame(id)
    : (id) => window.clearTimeout(id);

  const mmss = (v) => {
    if (!isFinite(v) || v < 0) v = 0;
    return Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0');
  };
  const fmtRate = (r) => String(r).replace(/\.0+$/, '') + '×';
  /* Speech defaults to 0.95 (a little under 1x); the bar's 1x keeps that
     natural pace, while 0.75/1.25/1.5 map directly to the engine. */
  const speechRate = (r) => {
    const v = Number(r) || 1;
    return Math.max(0.5, Math.min(1.5, v === 1 ? 0.95 : v));
  };
  const speechDuration = () => {
    const text = (speechEntry && speechEntry.text) || speechText || '';
    const r = (speechEntry && speechEntry.rate) || speechRate(currentRate);
    return Math.max(1400, (text.length * 62) / r);
  };

  function mount() {
    if (mounted) return true;
    const el = document.getElementById('player');
    if (!el) return false;
    const toggle = document.getElementById('pltoggle');
    const stopBtn = document.getElementById('plstop');
    const titleEl = document.getElementById('pltitle');
    const kindEl = document.getElementById('plkind');
    const track = document.getElementById('plseek');
    const timeEl = document.getElementById('pltime');
    const prev = document.getElementById('plprev');
    const next = document.getElementById('plnext');
    const rateBtn = document.getElementById('plrate');
    if (!toggle || !stopBtn || !track || !titleEl || !kindEl || !timeEl) return false;
    let fill = track.querySelector('i');
    if (!fill) { fill = document.createElement('i'); track.appendChild(fill); }
    els = {
      player: el, toggle, stop: stopBtn, prev, next, rateBtn,
      title: titleEl, kind: kindEl, track, time: timeEl, fill,
    };
    toggle.onclick = () => togglePlay();
    stopBtn.onclick = () => stopAll();
    if (prev) prev.onclick = () => step(-1);
    if (next) next.onclick = () => step(1);
    if (rateBtn) rateBtn.onclick = cycleRate;
    wireSeek(track);
    mounted = true;
    return true;
  }

  /* ---- seeking -------------------------------------------------------- */
  const fracAt = (track, ev) => {
    const r = track.getBoundingClientRect();
    if (!r.width) return 0;
    return Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
  };
  function applySeek(f) {
    if (!sound || mode !== 'clip' || paused) return;
    const d = sound.duration();
    if (isFinite(d) && d > 0) { sound.seek(f * d); paint(); }
  }
  function wireSeek(track) {
    track.addEventListener('pointerdown', (ev) => {
      if (mode !== 'clip' || paused) return;
      seeking = true;
      try { track.setPointerCapture(ev.pointerId); } catch (e) { /* not fatal */ }
      applySeek(fracAt(track, ev));
    });
    track.addEventListener('pointermove', (ev) => {
      if (seeking) applySeek(fracAt(track, ev));
    });
    const done = (ev) => {
      if (!seeking) return;
      seeking = false;
      try { track.releasePointerCapture(ev.pointerId); } catch (e) { /* already gone */ }
    };
    track.addEventListener('pointerup', done);
    track.addEventListener('pointercancel', done);
    track.addEventListener('keydown', (ev) => {
      if (mode === 'speech') {
        if (ev.key === ' ' || ev.key === 'Enter') { togglePlay(); ev.preventDefault(); }
        else if (ev.key === 'ArrowRight' && queue) { step(1); ev.preventDefault(); }
        else if (ev.key === 'ArrowLeft' && queue) { step(-1); ev.preventDefault(); }
        return;
      }
      if (mode !== 'clip' || paused) return;
      const d = sound && isFinite(sound.duration()) ? sound.duration() : 0;
      if (!d) return;
      const stepSize = ev.shiftKey ? 0.1 : 0.02;
      let f = (sound.seek() || 0) / d;
      if (ev.key === 'ArrowRight') f += stepSize;
      else if (ev.key === 'ArrowLeft') f -= stepSize;
      else if (ev.key === 'Home') f = 0;
      else if (ev.key === 'End') f = 1;
      else if (ev.key === ' ' || ev.key === 'Enter') {
        togglePlay(); ev.preventDefault(); return;
      } else return;
      ev.preventDefault();
      applySeek(Math.min(1, Math.max(0, f)));
    });
  }

  /* ---- painting -------------------------------------------------------- */
  function paint() {
    if (!els) return;
    const el = els.player;
    if (!mode) {
      el.hidden = true;
      el.classList.remove('speech', 'paused');
      if (els.prev) els.prev.hidden = true;
      if (els.next) els.next.hidden = true;
      els.fill.style.width = '0%';
      return;
    }
    el.hidden = false;
    const sp = mode === 'speech';
    el.classList.toggle('speech', sp);
    el.classList.toggle('paused', paused);
    els.toggle.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
    els.toggle.title = paused ? 'Resume' : 'Pause';
    if (els.rateBtn) els.rateBtn.textContent = fmtRate(currentRate);

    if (sp) {
      const entry = speechEntry;
      const title = (entry && (entry.title || entry.text)) || (queue ? queueTitle : speechTitle) || '';
      const kind = (entry && entry.kind) || (queue ? queueKind : speechKind) || 'Speaking';
      els.title.textContent = title;
      els.kind.textContent = kind;
      let elapsed = speechElapsed;
      if (!paused && speechSince) elapsed += Date.now() - speechSince;
      const est = speechDuration();
      const pct = est > 0 ? Math.min(100, Math.max(0, (elapsed / est) * 100)) : 0;
      els.fill.style.width = pct.toFixed(1) + '%';
      els.time.textContent = mmss(elapsed / 1000);
      els.track.setAttribute('aria-valuenow', String(Math.round(pct)));
      els.track.setAttribute('aria-valuetext', title ? title + ' — ' + Math.round(pct) + '%' : 'Speaking');
      if (els.prev) els.prev.hidden = !queue;
      if (els.next) els.next.hidden = !queue;
      return;
    }

    const dur = sound && isFinite(sound.duration()) ? sound.duration() : 0;
    const cur = sound ? (sound.seek() || 0) : 0;
    const pct = dur > 0 ? (cur / dur) * 100 : 0;
    els.fill.style.width = pct.toFixed(2) + '%';
    els.title.textContent = clip ? (clip.title || '') : '';
    els.kind.textContent = clip ? (clip.kind || 'Listening') : 'Listening';
    els.time.textContent = dur > 0 ? mmss(cur) + ' / ' + mmss(dur) : mmss(cur);
    els.track.setAttribute('aria-valuenow', String(Math.round(pct)));
    els.track.setAttribute('aria-valuetext',
      dur > 0 ? mmss(cur) + ' of ' + mmss(dur) : 'Not started');
    if (els.prev) els.prev.hidden = true;
    if (els.next) els.next.hidden = true;
  }

  /* ---- speech, wherever it was started from ----------------------------
     Most of the page still calls Speech.speak directly. Player watches
     Speech so the shared bar shows every utterance, its kind and its title.
     Queue items are spoken through Speech with Player's own line metadata.
  */
  function sync() {
    if (!els) return;
    const sp = Speech.playing;
    if (mode === 'clip' && sp) {
      // A section asked for speech while an episode was playing: speech wins.
      if (clip && clip.owner) clip.owner(false);
      disposeSound();
      clip = null;
      mode = null;
    }
    if (mode === 'clip') return;
    if (sp) {
      if (queue) {
        if (queue.expect) {
          queue.expect = false;
          queue.currentToken = sp.token;
        } else if (sp.token !== queue.currentToken) {
          queue = null;
          clearTimeout(queueTimer);
          queueSeq++;
        }
      }
      mode = 'speech';
      if (!speechEntry || speechEntry.token !== sp.token) {
        speechEntry = sp;
        speechElapsed = 0;
        speechSince = sp.paused ? 0 : Date.now();
        paused = !!sp.paused;
        speechText = sp.text;
        speechTitle = sp.title || sp.text;
        speechKind = sp.kind || 'Speaking';
      } else {
        speechEntry = sp;
        if (sp.paused) {
          if (speechSince) {
            speechElapsed += Date.now() - speechSince;
            speechSince = 0;
          }
          paused = true;
        } else if (paused) {
          paused = false;
          speechSince = Date.now();
        }
      }
      startTick();
      paint();
      return;
    }
    if (queue) {
      // Speech ended between two queued lines; its onEnd advances at once.
      // If no next line arrives, the queue was stopped from outside.
      speechEntry = null;
      if (speechSince) {
        speechElapsed += Date.now() - speechSince;
        speechSince = 0;
      }
      const q = queue;
      clearTimeout(queueTimer);
      queueTimer = setTimeout(() => {
        if (queue === q && !Speech.playing) finishQueue();
      }, 90);
      paint();
      return;
    }
    if (mode === 'speech') {
      mode = null;
      paused = false;
      speechEntry = null;
      speechElapsed = 0;
      speechSince = 0;
      speechText = '';
      speechTitle = '';
      speechKind = 'Voice';
      stopTick();
      paint();
    }
  }

  /* ---- clips: howler.js engine, our own themed bar --------------------- */
  function stopTick() {
    if (frame) { try { cancelFrame(frame); } catch (e) { /* gone */ } frame = 0; }
  }
  function tick() {
    frame = 0;
    if (!mode || paused) return;
    const now = Date.now();
    if (now - frameAt >= 100) { frameAt = now; paint(); }
    frame = nextFrame(tick);
  }
  function startTick() {
    if (frame) return;
    frameAt = 0;
    frame = nextFrame(tick);
  }
  function disposeSound() {
    stopTick();
    if (!sound) return;
    const old = sound;
    sound = null;
    try { old.unload(); } catch (e) { /* already gone */ }
  }
  function clipError(code) {
    if (!clip) return;
    if (clip.owner) clip.owner(false);
    disposeSound();
    clip = null;
    mode = null;
    paused = false;
    paint();
    const num = typeof code === 'number' ? code : 0;
    const decode = num === 3 || (typeof code === 'string' && /decod|codec/i.test(code));
    const blocked = num === 4 || !navigator.onLine;
    toast(blocked
      ? '🔇 That clip is blocked on this device — open it on the web ' +
        'version. / این کلیپ روی این دستگاه مسدود است.'
      : decode
        ? '🔇 This clip could not be decoded — این کلیپ پخش نشد.'
        : '🔇 Could not reach the audio, check your connection — ' +
          'اتصال را بررسی کن.', 4200);
  }
  function createSound(src) {
    disposeSound();
    if (typeof Howl === 'undefined') return null;
    const h = new Howl({
      src: [src],
      html5: true,              // streams remote BBC/Arvan clips without CORS
      preload: true,
      onplay: () => {
        if (h !== sound) return;
        paused = false;
        if (clip && clip.owner) clip.owner(true);
        paint();
        startTick();
      },
      onpause: () => {
        if (h !== sound) return;
        paused = true;
        stopTick();
        if (clip && clip.owner) clip.owner(false);
        paint();
      },
      onend: () => {
        if (h !== sound) return;
        stopTick();
        const ended = clip;
        if (ended && ended.owner) ended.owner(false);
        if (ended && typeof ended.onEnd === 'function') {
          try { ended.onEnd(); } catch (e) { /* the card has gone */ }
        }
        sound = null;
        clip = null;
        mode = null;
        paused = false;
        paint();
        try { h.unload(); } catch (e) { /* already gone */ }
      },
      onload: () => { if (h === sound) paint(); },
      onseek: () => { if (h === sound) paint(); },
      onloaderror: (id, err) => { if (h === sound) clipError(err); },
      onplayerror: (id, err) => { if (h === sound) clipError(err); },
    });
    sound = h;
    return h;
  }

  /* owner(on) is how the originating card's button keeps its label honest,
     so the card and the bar can never disagree about what is playing. */
  function playClip(src, title, owner, meta) {
    if (window.AndroidTTS && window.AndroidTTS.stop) window.AndroidTTS.stop();
    if (queue) {
      queue = null;
      clearTimeout(queueTimer);
      queueSeq++;
    }
    Speech.stop();
    if (clip && clip.src !== src && clip.owner) clip.owner(false);
    const same = !!(clip && clip.src === src && sound);
    const kind = (meta && meta.kind) || 'Listening';
    const onEnd = (meta && typeof meta.onEnd === 'function') ? meta.onEnd : null;
    if (!same) {
      clip = { src, title: title || '', owner: owner || null, kind, onEnd };
      if (!createSound(src)) { clipError('No audio support.'); return; }
    } else {
      clip.title = title || clip.title;
      clip.kind = kind;
      clip.onEnd = onEnd;
      if (owner) clip.owner = owner;
    }
    mode = 'clip';
    paused = false;
    speechEntry = null;
    try { if (sound && sound.rate) sound.rate(currentRate); } catch (e) { /* old engine */ }
    paint();
    if (same && sound.playing()) { startTick(); return; }
    if (sound.playing && sound.playing()) sound.stop();
    const id = sound.play();
    if (id == null) clipError('No audio support.');
  }

  /* ---- queues: one line at a time, previous/next in the shared bar ---- */
  function startQueueItem(idx) {
    if (!queue) return;
    if (idx < 0) idx = 0;
    if (idx >= queue.items.length) { finishQueue(); return; }
    queue.index = idx;
    queue.expect = true;
    const q = queue;
    const item = q.items[idx];
    const itemTitle = item.title || q.title || item.text;
    const itemKind = item.kind || q.kind || 'Speaking';
    queueTitle = itemTitle;
    queueKind = itemKind;
    mode = 'speech';
    paused = false;
    speechElapsed = 0;
    speechSince = Date.now();
    speechText = item.text;
    speechTitle = itemTitle;
    speechKind = itemKind;
    if (q.onLine) { try { q.onLine(idx, item); } catch (e) { /* ignore */ } }
    const speechOpts = {
      rate: speechRate(q.rate), title: itemTitle, kind: itemKind, quietStop: true,
    };
    if (typeof item.onBoundary === 'function') {
      speechOpts.boundary = true;
      speechOpts.onBoundary = item.onBoundary;
    }
    if (typeof item.onStart === 'function') speechOpts.onStart = item.onStart;
    const ok = Speech.speak(item.text, function (err) {
      if (!queue || queue.token !== q.token) return;
      if (err) { finishQueue(); return; }
      if (queue.index === idx) startQueueItem(idx + 1);
    }, speechOpts);
    if (ok === false) { finishQueue(); return; }
    if (!queue || queue.token !== q.token) return;
    if (!Speech.playing) { finishQueue(); return; }
    startTick();
    paint();
  }
  function finishQueue() {
    const q = queue;
    queue = null;
    clearTimeout(queueTimer);
    mode = null;
    paused = false;
    speechEntry = null;
    speechElapsed = 0;
    speechSince = 0;
    speechText = '';
    speechTitle = '';
    speechKind = 'Voice';
    queueTitle = '';
    queueKind = '';
    stopTick();
    paint();
    if (q && q.onEnd) { try { q.onEnd(); } catch (e) { /* ignore */ } }
  }
  function playList(items, opts) {
    const o = opts || {};
    const list = (items || [])
      .map((it) => (typeof it === 'string' ? { text: it } : it))
      .filter((it) => it && String(it.text || '').trim());
    if (!list.length) return false;
    if (clip) {
      if (clip.owner) clip.owner(false);
      disposeSound();
      clip = null;
    }
    if (Speech.playing) Speech.stop();
    queue = {
      items: list,
      index: 0,
      rate: o.rate == null ? currentRate : o.rate,
      title: o.title || '',
      kind: o.kind || 'Speaking',
      onEnd: o.onEnd || null,
      onLine: o.onLine || null,
      token: ++queueSeq,
      expect: false,
      currentToken: null,
    };
    mode = 'speech';
    paused = false;
    speechEntry = null;
    const start = Math.max(0, Math.min(list.length - 1, Number(o.start) || 0));
    startQueueItem(start);
    return !!queue;
  }
  function step(dir) {
    if (!queue) return;
    const next = queue.index + dir;
    if (next < 0) { startQueueItem(0); return; }
    if (next >= queue.items.length) {
      if (Speech.playing) Speech.stop();
      finishQueue();
      return;
    }
    startQueueItem(next);
  }
  function cycleRate() {
    const idx = RATES.indexOf(currentRate);
    currentRate = RATES[(idx + 1) % RATES.length];
    applyRate();
    paint();
  }
  function applyRate() {
    if (mode === 'clip') {
      try { if (sound && sound.rate) sound.rate(currentRate); } catch (e) { /* old engine */ }
      return;
    }
    if (mode !== 'speech') return;
    if (queue) {
      queue.rate = currentRate;
      startQueueItem(queue.index);
      return;
    }
    if (!speechText) return;
    paused = false;
    speechElapsed = 0;
    speechSince = Date.now();
    Speech.speak(speechText, null, {
      rate: speechRate(currentRate), title: speechTitle, kind: speechKind,
    });
    speechEntry = Speech.playing || null;
    startTick();
  }

  function togglePlay() {
    if (mode === 'speech') {
      /* Pause and Stop are two different controls: pause keeps the utterance
         and the bar, resume continues it; Stop cancels and hides the bar. */
      if (!speechEntry && !Speech.playing) {
        if (queue) startQueueItem(queue.index);
        return;
      }
      if (paused) {
        if (Speech.resume && Speech.resume()) {
          paused = false;
          speechSince = Date.now();
          startTick();
          paint();
          return;
        }
        if (queue) { startQueueItem(queue.index); return; }
        paused = false;
        speechSince = Date.now();
        Speech.speak(speechText, null, {
          rate: speechRate(currentRate), title: speechTitle, kind: speechKind,
        });
        speechEntry = Speech.playing || null;
        startTick();
        paint();
        return;
      }
      if (Speech.pause && Speech.pause()) {
        paused = true;
        if (speechSince) {
          speechElapsed += Date.now() - speechSince;
          speechSince = 0;
        }
        stopTick();
        paint();
        return;
      }
      stopAll();
      return;
    }
    if (!sound || !clip) return;
    if (paused || !sound.playing()) {
      paused = false;
      if (!sound.playing()) {
        const id = sound.play();
        if (id == null) { clipError('No audio support.'); return; }
      }
      startTick();
      paint();
    } else {
      sound.pause();
    }
  }

  function stopAll() {
    const hadSpeech = mode === 'speech' || !!Speech.playing || !!queue;
    queue = null;
    clearTimeout(queueTimer);
    queueSeq++;
    if (clip && clip.owner) clip.owner(false);
    disposeSound();
    clip = null;
    if (hadSpeech) {
      try { Speech.stop(); } catch (e) { /* no engine */ }
    }
    mode = null;
    paused = false;
    speechEntry = null;
    speechElapsed = 0;
    speechSince = 0;
    speechText = '';
    speechTitle = '';
    speechKind = 'Voice';
    queueTitle = '';
    queueKind = '';
    stopTick();
    paint();
  }

  /* Route single utterances through the same metadata-aware path. Sections
     may still call Speech.speak directly; the bar watches that too. */
  function speak(text, onEnd, opts) {
    return Speech.speak(text, onEnd, opts);
  }

  Speech.onchange = sync;
  return {
    mount,
    clip: playClip,
    speak,
    playList,
    stop: stopAll,
    toggle: togglePlay,
    get playing() { return mode !== null; },
    get currentSrc() { return clip ? clip.src : null; },
    get queueIndex() { return queue ? queue.index : -1; },
  };
})();

/* ================================================================= STICKERS
 * The picker offers the fox stickers, and their artwork lives in foxes.json -
 * same rule as every other piece of content here: adding a sticker is an edit
 * to a data file, never to this page.
 *
 * A sticker is a picture, not a character, so it travels through a message as
 * [fox:cute] and is painted back into the bubble afterwards by stickerize().
 * The composer shows the token while it is being written; the bubble shows the
 * fox.
 *
 * Search matches the sticker's id, its English name, its Persian name and its
 * keywords, so "happy", "sleep" and «خوشحال» all find something. That matters
 * more here than in a phone keyboard: the people using this are learners, and
 * looking for a word they already know is faster than hunting a grid.
 */
const Stickers = (() => {
  let data = null;
  let open = false;
  let lastFocus = null;
  let els = {};

  const norm = (s) => String(s || '').toLowerCase().trim();

  /* A sticker carries no text of its own, so each one gets its name as an
     accessible label. A grid of unlabelled pictures is a wall of nothing to a
     screen reader. */
  function tile(s) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'stile';
    b.innerHTML = foxSvg(s.id, 'stileart');
    b.dataset.fox = s.id;
    const label = s.name + ' — ' + s.fa;
    b.title = label;
    b.setAttribute('aria-label', label);
    return b;
  }

  function matches(s, q) {
    if (!q) return true;
    const hay = norm(s.id + ' ' + s.name + ' ' + s.fa + ' ' + (s.kw || ''));
    return q.split(/\s+/).every((word) => hay.includes(word));
  }

  function renderGrid(host, list) {
    const frag = document.createDocumentFragment();
    list.forEach((s) => frag.appendChild(tile(s)));
    host.appendChild(frag);
  }

  function build() {
    els.panel = document.getElementById('stickerpanel');
    els.btn = document.getElementById('stickerbtn');
    els.input = document.getElementById('input');
    if (!els.panel || !els.btn) return false;

    els.search = document.createElement('input');
    els.search.type = 'search';
    els.search.className = 'esearch';
    els.search.placeholder = 'Search stickers… / جست‌وجوی استیکر…';
    els.search.setAttribute('aria-label', 'Search stickers / جست‌وجوی استیکر');
    els.panel.appendChild(els.search);

    els.body = document.createElement('div');
    els.body.className = 'ebody';
    els.panel.appendChild(els.body);

    els.search.addEventListener('input', () => paint());
    els.search.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
    });

    els.btn.addEventListener('click', () => (open ? close() : show()));

    /* Delegated: the grid is rebuilt on every keystroke, so a listener on each
       tile would go with the tile and leak a closure per emoji. */
    els.panel.addEventListener('click', (ev) => {
      const t = ev.target.closest('.stile');
      if (!t) return;
      insert('[fox:' + t.dataset.fox + ']');
    });

    // A click anywhere else closes it. Capture, so it still works when the
    // click lands on something that stops propagation.
    document.addEventListener('pointerdown', (ev) => {
      if (!open) return;
      if (els.panel.contains(ev.target) || els.btn.contains(ev.target)) return;
      close();
    }, true);

    document.addEventListener('keydown', (ev) => {
      if (!open) return;
      if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    });

    load();
    return true;
  }

  /* Insert at the caret, not at the end. Someone writing "good mo" then
     picking an emoji should not have their emoji land after the sentence. */
  function insert(ch) {
    const box = els.input;
    if (!box) return;
    const at = typeof box.selectionStart === 'number' ? box.selectionStart : box.value.length;
    const before = box.value.slice(0, at);
    const after = box.value.slice(typeof box.selectionEnd === 'number' ? box.selectionEnd : at);
    box.value = before + ch + after;
    const caret = at + ch.length;
    box.setSelectionRange(caret, caret);
    box.dispatchEvent(new Event('input'));
    box.focus();
  }

  /* One grid. The set is twelve pictures, not three hundred glyphs, so the
     categories and the recents row the emoji palette needed would be two
     headings and a strip of duplicates above a single row of foxes. */
  function paint() {
    const q = norm(els.search.value);
    els.body.textContent = '';
    const hits = data.stickers.filter((s) => matches(s, q));

    /* No heading: the panel holds one set and its button already says what it
       is, so a name above the grid only repeats it. While a search is live the
       count is the one thing the grid cannot show by itself. */
    if (q && hits.length) {
      const head = document.createElement('div');
      head.className = 'ehead';
      head.textContent = hits.length + (hits.length === 1 ? ' match' : ' matches');
      els.body.appendChild(head);
    }

    if (!hits.length) {
      const none = document.createElement('div');
      none.className = 'eempty';
      none.textContent = 'No sticker matches “' + els.search.value.trim() + '”';
      els.body.appendChild(none);
      return;
    }
    renderGrid(els.body, hits);
  }

  function show() {
    if (!data) return;
    open = true;
    lastFocus = document.activeElement;
    els.panel.hidden = false;
    els.btn.setAttribute('aria-expanded', 'true');
    els.search.value = '';
    paint();
    els.search.focus();
  }

  function close() {
    if (!open) return;
    open = false;
    els.panel.hidden = true;
    els.btn.setAttribute('aria-expanded', 'false');
    // Focus goes back to the field, not to the button: the user's next move
    // is to carry on typing.
    if (els.input) els.input.focus();
    else if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  async function load() {
    if (data) return true;
    try {
      data = await loadJSON('foxes');
    } catch (e) {
      // No picker is a smaller problem than a composer that cannot send.
      if (els.btn) els.btn.hidden = true;
      data = null;
      return false;
    }
    /* The same catalog feeds the bubbles, so a sticker already in the
       transcript still paints when the picker is never opened. */
    registerFoxes(data.stickers);
    return true;
  }

  return { mount: build, open: show, close, load,
           get open() { return open; }, get catalog() { return data; } };
})();
/* ==================================================================== MOTION
 * One IIFE, no top-level names, so it cannot collide with bot.js - which is
 * the failure that blanked the offline app once already.
 */
const Motion = (() => {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fine = window.matchMedia('(pointer: fine)');

  /* ------------------------------------------------------------------ motes
   * A thin scatter of points drifting behind the glass. The count scales
   * with the viewport so a phone is not asked to run a desktop's worth, the
   * loop stops when the tab is hidden, and it never starts at all if the
   * user asked for reduced motion.
   */
  let motes = null;
  function startMotes() {
    if (calm.matches || motes) return;
    const layer = document.getElementById('motes');
    if (!layer) return;
    const canvas = document.createElement('canvas');
    layer.appendChild(canvas);
    const ctx = canvas.getContext('2d', {alpha: true});
    let w = 0, h = 0, dots = [], raf = 0, running = false;

    const resize = () => {
      // 1x, not 2x. Everything this canvas draws is a soft blob of 1-3px with
      // no edge to resolve, so the second set of pixels is invisible and costs
      // four times the fill. On a 3x phone that is the difference between
      // clearing 1.3 megapixels a frame and clearing 320 thousand, for no
      // visible change.
      const dpr = Math.min(1.25, window.devicePixelRatio || 1);
      w = layer.clientWidth; h = layer.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const want = Math.round(Math.min(48, Math.max(14, (w * h) / 26000)));
      dots = Array.from({length: want}, () => spawn(true));
    };

    const COLORS = ['167,139,250', '109,140,255', '255,141,196', '52,211,153'];
    function spawn(anywhere) {
      const depth = 0.35 + Math.random() * 0.65;   // parallax: near ones brighter
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : h + 12,
        r: 0.6 + depth * 1.9,
        vx: (Math.random() - 0.5) * 0.13 * depth,
        vy: -(0.05 + Math.random() * 0.16) * depth,
        a: 0.05 + depth * 0.16,
        tw: Math.random() * Math.PI * 2,
        tws: 0.008 + Math.random() * 0.016,
        c: COLORS[(Math.random() * COLORS.length) | 0],
      };
    }

    let t = 0;
    function frame() {
      if (!running) return;
      t += 1;
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.x += d.vx; d.y += d.vy; d.tw += d.tws;
        if (d.y < -14 || d.x < -20 || d.x > w + 20) Object.assign(d, spawn(false));
        // twinkle, gently: a sine rather than a random blink
        const alpha = d.a * (0.62 + 0.38 * Math.sin(d.tw));
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${d.c},${alpha.toFixed(3)})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }

    const start = () => { if (running || calm.matches) return; running = true; frame(); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    resize();
    let rt = 0;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(resize, 180);
    });
    document.addEventListener('visibilitychange', () =>
      document.hidden ? stop() : start());
    calm.addEventListener?.('change', () => (calm.matches ? stop() : start()));
    start();
    motes = {stop};
  }

  /* ----------------------------------------------------------------- ripple
   * One delegated listener for the entire app. A ring is positioned from the
   * pointer event, sized to cover the element, and cleaned up on animationend
   * so a long session does not accumulate dead nodes.
   */
  function startRipple() {
    if (calm.matches) return;
    const SEL = 'button, .ltab, .bbc-tab, .lrow, .tile, .cchip';
    document.addEventListener('pointerdown', (ev) => {
      const host = ev.target.closest?.(SEL);
      if (!host || !host.getBoundingClientRect) return;
      const r = host.getBoundingClientRect();
      const size = Math.max(r.width, r.height);
      const ink = document.createElement('span');
      ink.className = 'ripple';
      ink.style.width = ink.style.height = size + 'px';
      ink.style.left = (ev.clientX - r.left - size / 2) + 'px';
      ink.style.top = (ev.clientY - r.top - size / 2) + 'px';
      host.appendChild(ink);
      ink.addEventListener('animationend', () => ink.remove(), {once: true});
      // a tap on a non-pointer device has no coordinates worth using
      if (ev.pointerType === 'touch') {
        ink.style.left = (r.width - size) / 2 + 'px';
        ink.style.top = (r.height - size) / 2 + 'px';
      }
    }, {passive: true});
  }

  /* ------------------------------------------------------- speaking state
   * The bird breathes idly and pulses while a message is being read. The
   * page marks an active player with .on - the Listening section's play
   * button - so this only has to watch for that rather than know anything
   * about audio. The per-answer speaker no longer exists, so .mtool.on has
   * nothing to observe: one observer on the document covers the transcript
   * and the panels alike.
   */
  function watchSpeaking() {
    const set = () => {
      document.body.classList.toggle('speaking',
        !!document.querySelector('.bbc-play.on, .ee-play.on'));
    };
    new MutationObserver(set).observe(document.body,
      {subtree: true, attributes: true, attributeFilter: ['class']});
    set();
  }

  /* ------------------------------------------------------------------ init
   * Idempotent, because the page calls it once on boot and the panel loaders
   * do not need to know about any of this.
   */
  function init() {
    startMotes();
    startRipple();
    watchSpeaking();
  }

  return {init, calm, fine};
})();

/* ============================================================================
 * SECTION LOADER
 * The seven study sections read real data from the server each time the
 * learner opens the section. The loader stays for at least 2 seconds, and the
 * section content waits for the real request. When the server is unreachable,
 * nothing is read from local caches and the section shows a connection error.
 * Loader: From Uiverse.io by Nawsome - https://uiverse.io/Nawsome/spicy-wolverine-85
 * MIT License, Copyright (c) Nawsome
 * ==========================================================================*/
const SectionPreload = (() => {
  const SECTION_FILES = {
    lpanel: ['listen_map', 'phrases', 'daily'],
    vpanel: ['vocabulary_index'],
    gpanel: ['grammar'],
    fpanel: ['journeys', 'travel'],
    rdpanel: ['reading', 'reading_loop'],
    bpanel: ['books'],
    stpanel: ['stories'],
  };
  const LOADER_MS = 2000;
  const LOADER_HTML =
    '<div class="secload" aria-hidden="true">' +
      '<div class="secload__bar"></div><div class="secload__bar"></div>' +
      '<div class="secload__bar"></div><div class="secload__bar"></div>' +
      '<div class="secload__bar"></div><div class="secload__ball"></div>' +
    '</div>';
  let seq = 0;
  /* Loaded once per app run. After a successful first open, the section stays
     ready until the app is opened again. A failed first try is not marked, so
     the next open tries the server again. A band switch reloads the page, so
     the list is carried across that one reload in sessionStorage: no section
     loader runs a second time because the room changed. */
  const SECTION_STORE = 'fluentify.sections.loaded.v1';
  const SECTION_SWITCH = 'fluentify.band.switch';
  const loaded = new Set();
  (() => {
    try {
      const carry = sessionStorage.getItem(SECTION_SWITCH) === '1';
      sessionStorage.removeItem(SECTION_SWITCH);
      if (!carry) { sessionStorage.removeItem(SECTION_STORE); return; }
      const raw = sessionStorage.getItem(SECTION_STORE);
      if (raw) JSON.parse(raw).forEach((id) => loaded.add(String(id)));
    } catch (e) { /* private mode: one-time per document only */ }
  })();
  function saveLoaded() {
    try { sessionStorage.setItem(SECTION_STORE, JSON.stringify([...loaded])); } catch (e) {}
  }

  function showLoader(panelId) {
    const app = document.querySelector('.app');
    if (!app) return null;
    app.querySelectorAll('.secload-host[data-panel="' + panelId + '"]').forEach((n) => n.remove());
    const el = document.createElement('div');
    el.className = 'secload-host';
    el.dataset.panel = panelId;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-label', 'Loading content');
    el.innerHTML = LOADER_HTML;
    app.appendChild(el);
    return el;
  }

  function clear(panelId) {
    const panel = document.getElementById(panelId);
    if (panel) panel.classList.remove('sec-loading');
    const app = document.querySelector('.app');
    if (app) {
      app.querySelectorAll('.secload-host[data-panel="' + panelId + '"]').forEach((n) => n.remove());
    }
  }

  async function fetchFresh(name, signal) {
    const r = await fetch('/api/' + name, {
      headers: authHeaders(),
      cache: 'no-store',
      signal,
    });
    if (!r.ok) throw new Error(name + ' could not be read (HTTP ' + r.status + ')');
    return await r.json();
  }

  async function load(panelId) {
    const panel = document.getElementById(panelId);
    const files = SECTION_FILES[panelId];
    if (!panel || !files) return true;
    /* Already loaded in this app run: open at once, no loader, no new request. */
    if (loaded.has(panelId)) return true;
    const token = ++seq;
    panel.dataset.secloadToken = String(token);
    clear(panelId);
    panel.classList.add('sec-loading');
    showLoader(panelId);
    const names = [...new Set(files)];
    /* Drop the old in-page copy before the first real server load, so this
       section cannot show local or stale data when the server is down. */
    if (typeof clearJsonCache === 'function') clearJsonCache(names);
    const request = (async () => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 15000) : 0;
      try {
        const rows = await Promise.all(names.map(async (name) =>
          [name, await fetchFresh(name, controller ? controller.signal : undefined)]));
        if (panel.dataset.secloadToken !== String(token)) return false;
        rows.forEach(([name, data]) => primeJSON(name, data));
        loaded.add(panelId);
        saveLoaded();
        return true;
      } catch (e) {
        return false;
      } finally {
        clearTimeout(timer);
      }
    })();
    const [ok] = await Promise.all([
      request,
      new Promise((resolve) => setTimeout(resolve, LOADER_MS)),
    ]);
    if (panel.dataset.secloadToken !== String(token)) return null;
    clear(panelId);
    return ok;
  }

  /* After the app is idle, keep the data of the section the learner is most
     likely to open next (their last section, or a first useful shelf). */
  try {
    window.addEventListener('load', () => {
      let last = '';
      try {
        const raw = JSON.parse(localStorage.getItem('fluentify.last.section.v1') || 'null');
        last = (raw && raw.panel) || '';
      } catch (e) { last = ''; }
      const next = {
        fpanel: 'api/journeys', stpanel: 'api/stories', rdpanel: 'api/reading',
        lpanel: 'api/listening', pathpanel: 'api/path', bpanel: 'api/books',
      }[last || 'stpanel'];
      if (next && typeof IdlePrefetch !== 'undefined') IdlePrefetch.add([next]);
    });
  } catch (e) { /* no window */ }

  return { load, clear, files: SECTION_FILES };
})();

/* ============================================================================
 * PANEL SHELL
 * Close button, Esc, focus in on open and back to the tile on close, and
 * aria-expanded - for all six panels, which had otherwise drifted into six
 * behaviors. togglePanel routes through here so they cannot diverge again.
 * ==========================================================================*/
const Panels = (() => {
    const TILES = {
    dpanel: 'dtoggle', npanel: 'ntoggle', vpanel: 'vtoggle', gpanel: 'gtoggle',
    fpanel: 'ftoggle', lpanel: 'ltoggle',
    bpanel: 'btoggle', rpanel: 'rtoggle', rdpanel: 'rdtoggle',
    stpanel: 'stoggle',
    // the kids home page has a tile that only exists in the kids experience
    kpanel: 'hometoggle',
    // Hero Quest exists only for a child: same rule, its own panel
    hqpanel: 'hqtoggle',
    // Word Quest is the second kids game, and has the same rule again
    wrqpanel: 'wrqtoggle',
    // the crossword is the third kids game, and has the same rule again
    cwpanel: 'cwtoggle',
    // the kids tools open from the home page and Me, not from a header tile
    krpanel: null,
    sbpanel: null,
    ksaypanel: null,
    kppanel: null,
    kspanel: null,
    lvlpanel: 'lvltoggle',
    // the weekly quiz has no tile: the landing-page card is its way in
    wqpanel: null,
    // practice has no tile either: the transcript card is its way in, and the
    // account panel routes into one of its tabs
    prpanel: null,
    acpanel: 'actoggle',
    // the learning path has a tile, but it stays hidden until the level check
    // has produced a placement
    pathpanel: 'pathtoggle',
    // Home is the adult landing view. Kids draw their own home instead.
    hpanel: 'hometoggle',
  };
  /* One banner photograph per section, the same shape and treatment Listen's
     cover uses. Listen draws its own banner copy inside its body (counts of
     topics and conversations), so it is not in this map; Settings, Practice
     and the weekly quiz have no banner on purpose - they are working pages,
     not destinations. */
  const HERO_IMG = {
    vpanel: 'brand/hero/vocab.webp',
    gpanel: 'brand/hero/grammar.webp',
    fpanel: 'brand/hero/say.webp',
    rdpanel: 'brand/hero/reading.webp',
    stpanel: 'brand/hero/stories.webp',
    bpanel: 'brand/hero/books.webp',
    rpanel: 'brand/hero/review.webp',
    dpanel: 'brand/hero/today.webp',
    pathpanel: 'brand/hero/path.webp',
    lvlpanel: 'brand/hero/level.webp',
    lpanel: 'brand/listen/hero.webp',
    hpanel: 'brand/hero/home.webp',
    acpanel: 'brand/hero/account.webp',
    npanel: 'brand/hero/analyze.webp',
  };
  /* Short Persian-first guidance for Pre-A1 and A1 learners. The cards are in
     every study panel, and CSS shows them only when body.low-level is set. */
  const LOW_GUIDES = {
    lpanel: ['گوش کن، بعد تکرار کن', 'هر درس را دو بار بشنو. اگر معنی را نفهمیدی، متن انگلیسی را ببین و عجله نکن.'],
    vpanel: ['واژه‌ها را یکی‌یکی یاد بگیر', 'روی واژه بزن تا تلفظ را بشنوی. معنی فارسی را بخوان و مثال را ببین.'],
    gpanel: ['دستور زبان را ساده یاد بگیر', 'درس را بخوان و بعد تمرین را انجام بده. اگر اشتباه کردی، دوباره امتحان کن.'],
    fpanel: ['جمله‌ها را بلند بگو', 'روی جمله بزن و بشنو. بعد با صدای بلند تکرار کن. واژه‌ها را ذخیره کن تا مرور شوند.'],
    rdpanel: ['اول گوش بده، بعد بخوان', 'متن را اول جمله‌به‌جمله گوش بده و با متن همراه شو. هر واژه را بزن تا معنی‌اش را ببینی و برای مرور ذخیره کنی.'],
    stpanel: ['داستان را اول گوش بده', 'جمله‌به‌جمله گوش بده و متن را دنبال کن. هر واژه را بزن تا معنی‌اش را ببینی و برای مرور ذخیره کنی.'],
    bpanel: ['کتاب را درس‌به‌درس بخوان', 'اول واژه‌های درس را ببین، بعد مثال‌ها را گوش کن و تکرار کن.'],
  };
  function paintLowLevel() {
    let low = false;
    try {
      const raw = localStorage.getItem('fluentify.level.v2.result');
      if (raw) {
        const data = JSON.parse(raw);
        const res = (data && data.result) || data || {};
        const band = String(res.overall || res.band || '').toUpperCase();
        low = band === 'PRE' || band === 'PRE-A1' || band === 'A1';
      }
    } catch (e) { low = false; }
    document.body.classList.toggle('low-level', low);
    return low;
  }
  function loadHero(panel) {
    if (!panel) return;
    const img = panel.querySelector('.phero-art');
    if (!img || img.getAttribute('src')) return;
    const base = img.getAttribute('data-hero') || '';
    if (!base) return;
    const stem = base.replace(/\.webp$/i, '');
    img.srcset = stem + '-480.webp 480w, ' + base + ' 800w';
    img.sizes = '(max-width: 640px) 100vw, 800px';
    img.src = base;
  }
  let openId = null;
  let openToken = 0;
  const OPEN_HOOKS = {};
  /* Panels that lead somewhere when they close, rather than back to the
     transcript: the practice page returns to the list it was chosen from. */
  const ON_CLOSE = {};
  /* A close that is only a step in another move - opening a second section,
     or going to Chat - must not also land on Home. */
  let hold = false;

  const SECTION_PANELS = new Set([
    'lpanel', 'vpanel', 'gpanel', 'fpanel', 'rdpanel', 'bpanel', 'stpanel'
  ]);

  function blockSection(panel) {
    panel.classList.remove('sec-loading');
    panel.classList.add('sec-unavailable');
    if (panel.querySelector(':scope > .secload-offline')) return;
    const note = document.createElement('div');
    note.className = 'secload-offline';
    note.setAttribute('role', 'alert');
    note.setAttribute('dir', 'rtl');
    note.setAttribute('lang', 'fa');
    note.innerHTML =
      '<div class="secload-offline__icon" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
        'stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M12 20h.01"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/>' +
        '<path d="M5 13a10 10 0 0 1 14 0"/>' +
        '<path d="M2 9.5a15 15 0 0 1 20 0"/>' +
        '<path d="M3 3l18 18"/></svg>' +
      '</div>' +
      '<h4 class="secload-offline__title">بخش بارگذاری نشد</h4>' +
      '<p class="secload-offline__text">اتصال شبکه را بررسی کنید و مطمئن شوید سرور در حال اجرا است، سپس دوباره تلاش کنید.</p>' +
      '<button type="button" class="act sm secload-retry">تلاش دوباره</button>';
    const retry = note.querySelector('.secload-retry');
    if (retry) retry.addEventListener('click', () => {
      const panelId = panel.id;
      if (!panelId) return;
      set(panelId, true, OPEN_HOOKS[panelId] || null);
    });
    panel.appendChild(note);
  }

  function unblockSection(panel) {
    panel.classList.remove('sec-unavailable', 'sec-loading');
    panel.querySelectorAll(':scope > .secload-offline').forEach((n) => n.remove());
  }

  const CLOSE_ICON =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M3 3l10 10M13 3L3 13"/></svg>';

  /* Build the header once. Existing bare <h3> elements are adopted in place
     so the panels keep their own wording without being rewritten. */
  function ensureShell(panelId) {
    const panel = document.getElementById(panelId);
    if (!panel || panel.querySelector('.phead')) return;
    /* Only a heading of the panel's own, a direct child, can be adopted.
       A React panel must keep its heading in the markup beside its root, as
       Today and Grammar do; if the heading is drawn inside the root there is
       no direct child to adopt and the shell and banner cannot be built. */
    const h3 = panel.querySelector(':scope > h3');
    if (!h3) return;

    const head = document.createElement('div');
    head.className = 'phead';
    panel.insertBefore(head, h3);
    head.appendChild(h3);

    /* The row the search and the exit share. A panel's search may already be
       in the markup (Vocabulary) or be added later by the filter; whichever
       comes first, this container is where it goes. */
    const tools = document.createElement('div');
    tools.className = 'ptools';
    head.appendChild(tools);
    /* A page's own control in the header row - Vocabulary's way back. It is a
       sibling of the search, never inside it: the pill is a 40px circle that
       opens over the row, so anything put in it would be clipped by the circle
       and sit on the magnifier. */
    const pageCtl = panel.querySelector('.pchrome');
    if (pageCtl) tools.appendChild(pageCtl);
    const existingSearch = panel.querySelector('.psearch:not(.stsearchrow)');
    if (existingSearch) { tools.appendChild(existingSearch); wirePsearch(existingSearch); }

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'pclose';
    close.innerHTML = CLOSE_ICON;
    close.title = 'Close — بستن';
    close.setAttribute('aria-label', 'Close this section');
    close.addEventListener('click', () => toggle(panelId));
    tools.appendChild(close);

    /* The banner, before the header row: the picture alone is the first thing
       a section shows. The heading in the header row still names the panel. */
    const heroSrc = HERO_IMG[panelId];
    if (heroSrc) {
      const hero = document.createElement('div');
      hero.className = 'phero';
      hero.setAttribute('aria-hidden', 'true');
      /* The src is set only when this panel opens: no other screen's image
         is downloaded while the learner is on Home. */
      hero.innerHTML = '<img class="phero-art" alt="" decoding="async" ' +
        'data-hero="' + heroSrc + '">';
      panel.insertBefore(hero, head);
    }
    if (LOW_GUIDES[panelId]) {
      const g = LOW_GUIDES[panelId];
      const guide = document.createElement('div');
      guide.className = 'lowguide';
      guide.setAttribute('dir', 'rtl');
      guide.setAttribute('lang', 'fa');
      guide.innerHTML = '<b>' + g[0] + '</b><p>' + g[1] + '</p>';
      panel.insertBefore(guide, head);
    }

    const tile = document.getElementById(TILES[panelId]);
    if (tile) tile.setAttribute('aria-controls', panelId);
  }

  /* The header search is an icon until it is wanted. This gives a .psearch its
     magnifier and the open/close behaviour; the input keeps its listeners, so
     the filter behind it neither knows nor cares whether the field is showing.
     Safe to call twice: a box is wired once. */
  function wirePsearch(box) {
    if (!box || box._wired) return box;
    const input = box.querySelector('input');
    if (!input) return box;
    box._wired = true;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pstoggle';
    btn.title = 'Search — جست‌وجو';
    btn.setAttribute('aria-label', 'Search this section');
    btn.setAttribute('aria-expanded', 'false');
    box.insertBefore(btn, input);

    /* The field is behind the magnifier until it is wanted: at the moment the
       class lands the input is still 0px wide, and a focus() into that box can
       be dropped (the button keeps the focus instead) - the field then opens
       with nothing in it and nothing typed into it. So take the focus twice,
       once now and once after the browser has laid the open pill out. */
    let openedAt = 0;
    const open = (on) => {
      box.classList.toggle('open', on);
      btn.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (!on) { openedAt = 0; return; }
      openedAt = Date.now();
      const grab = () => {
        if (!box.classList.contains('open')) return;
        try { input.focus({preventScroll: true}); } catch (e) { input.focus(); }
      };
      grab();
      requestAnimationFrame(grab);
    };
    const clear = () => {
      if (!input.value) return;
      input.value = '';
      input.dispatchEvent(new Event('input', {bubbles: true}));
    };

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (box.classList.contains('open')) { clear(); open(false); btn.focus(); }
      else open(true);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      clear();
      open(false);
      btn.focus();
    });
    /* Leaving an empty field puts the magnifier back, so the row is never a
       half-open bar with nothing in it. */
    /* A click anywhere on the open pill is a click on the field - the glass is
       painted, not a second control - so tapping the pill to type always
       lands in the input. */
    box.addEventListener('click', (e) => {
      if (!box.classList.contains('open')) return;
      if (e.target === input) return;
      try { input.focus({preventScroll: true}); } catch (err) { input.focus(); }
    });
    input.addEventListener('blur', () => {
      setTimeout(() => {
        /* The first moments of an open field belong to it: a focus that is
           still settling must not be read as the learner walking away. */
        if (Date.now() - openedAt < 500) return;
        if (!input.value.trim() && !box.contains(document.activeElement)) open(false);
      }, 120);
    });
    return box;
  }

  /* A search box for any panel that can usefully be filtered. `count` reports
     how many items are currently visible so the label can be honest. */
  function addSearch(panelId, placeholder, onInput) {
    const panel = document.getElementById(panelId);
    if (!panel || panel.querySelector('.psearch')) return;
    const box = document.createElement('div');
    box.className = 'psearch';
    const input = document.createElement('input');
    input.type = 'search';
    input.autocomplete = 'off';
    /* The header search shows no text of its own: the magnifier is the label
       and the words go to assistive tech, so the row stays three icons wide. */
    input.setAttribute('aria-label', placeholder);
    input.addEventListener('input', () => onInput(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { input.value = ''; onInput(''); }
    });
    box.appendChild(input);
    /* Next to the exit button, in the header row; a panel that never got a
       shell keeps the old placement rather than losing its search. */
    const tools = panel.querySelector('.ptools');
    const head = panel.querySelector('.phead');
    if (tools) tools.insertBefore(box, tools.querySelector('.pclose'));
    else if (head) head.after(box);
    else panel.prepend(box);
    panel._search = input;
    wirePsearch(box);
  }

  function focusables(panel) {
    return [...panel.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )].filter((el) => el.offsetParent !== null || el === document.activeElement);
  }

  /* The one place panel visibility changes. togglePanel() routes through here
     so the class, the tile state, aria-expanded and focus cannot disagree. */
  const LAST_KEY = 'fluentify.last.section.v1';
  const LAST_LABEL = {
    lpanel: ['Listen', 'شنیدن'], vpanel: ['Vocabulary', 'واژگان'],
    gpanel: ['Grammar', 'دستور زبان'], fpanel: ['Say', 'گفتن'],
    rdpanel: ['Reading', 'خواندن'], stpanel: ['Stories', 'داستان'],
    bpanel: ['Books', 'کتاب‌ها'], dpanel: ['Today', 'لغت امروز'],
    rpanel: ['Review', 'مرور'], pathpanel: ['Learning path', 'مسیر یادگیری'],
    lvlpanel: ['Level check', 'سنجش سطح'],
  };
  function readLast() {
    try { return JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); }
    catch (e) { return null; }
  }
  function remember(panelId, titleEn, titleFa) {
    try {
      const old = readLast();
      const lab = LAST_LABEL[panelId] || [panelId, panelId];
      const same = old && old.panel === panelId;
      const rec = {panel: panelId, en: lab[0], fa: lab[1], at: Date.now()};
      if (titleEn !== undefined) { rec.title_en = String(titleEn || ''); rec.title_fa = String(titleFa || ''); }
      else if (same) { rec.title_en = old.title_en || ''; rec.title_fa = old.title_fa || ''; }
      localStorage.setItem(LAST_KEY, JSON.stringify(rec));
    } catch (e) { /* private mode: no record, no break */ }
  }

  function set(panelId, wantOpen, hook) {
    ensureShell(panelId);
    const panel = document.getElementById(panelId);
    if (!panel) return;
    const tile = document.getElementById(TILES[panelId]);

    if (!wantOpen) {
      try { ScrollMemory.save(panelId); } catch (e) {}
      panel.classList.remove('open');
      tile?.classList.remove('on');
      tile?.setAttribute('aria-expanded', 'false');
      if (openId === panelId) {
        openId = null;
        try { sessionStorage.removeItem('fluentify.panel'); } catch (err) {}
      }
      if (openId === panelId || panel.dataset.secloadToken) {
        openToken++;
        panel.dataset.secloadToken = '';
      }
      if (typeof SectionPreload !== 'undefined') SectionPreload.clear(panelId);
      paintShell();
      // Only pull focus back if it is still inside the panel being closed -
      // otherwise Escape from the composer would steal it. The destination is
      // the panel's own tile rather than whatever was focused on open, because
      // a mouse click does not reliably focus the button it lands on and the
      // remembered element would sometimes be <body>.
      if (panel.contains(document.activeElement)) {
        document.getElementById(TILES[panelId])?.focus();
      }
      /* A section that is closing stops talking. The device voice is one
         voice, so whatever the closing section was reading ends here - not
         when its sentence finishes, and not by hiding the player and hoping
         the utterance goes quiet. */
      try {
        if (typeof Speech !== 'undefined') Speech.stop();
        if (typeof Kids !== 'undefined' && Kids.stopNarration) Kids.stopNarration();
      } catch (err) { /* a section closing before the modules exist */ }
      /* Home is the adult landing page, so dismissing a section lands there
         rather than on the transcript: Chat is its own destination on the
         rail, and it used to be what the column fell back to. A switch to
         another section, or a tap on Chat, holds this because the close is
         only a step in that move. Home is opened before the panel's own
         on-close hook, so a hook that reopens something (a drill returning to
         its list) still wins. */
      if (!hold && panelId !== 'hpanel' &&
          window.Home && window.Home.open) {
        hold = true;
        try { window.Home.open(); } finally { hold = false; }
      }
      // ...and then whatever this panel returns to, if it is not the column
      if (ON_CLOSE[panelId]) ON_CLOSE[panelId]();
      return;
    }

    // one panel at a time, the way it has always worked
    if (openId && openId !== panelId) {
      hold = true;
      try { set(openId, false); } finally { hold = false; }
    }

    panel.classList.add('open');
    loadHero(panel);
    paintLowLevel();
    tile?.classList.add('on');
    tile?.setAttribute('aria-expanded', 'true');
    openId = panelId;
    if (panelId !== 'hpanel') remember(panelId);
    if (hook) OPEN_HOOKS[panelId] = hook;
    /* The one place visibility changes is the one place that can say where the
       learner is. A renderer killed mid-lesson reloads the page, and the boot
       asks this record (only on ?recover=1) to put them back in the section. */
    try { sessionStorage.setItem('fluentify.panel', panelId); } catch (err) {}
    paintShell();

    const afterOpen = () => {
      // Put the section back where the learner left it, after the open hook has
      // had its chance to repaint the panel.
      try { ScrollMemory.restore(panelId); } catch (e) {}
      // Panels fill themselves lazily, so a search box attached before the list
      // existed would filter nothing. One deferred pass catches the late ones.
      setTimeout(() => {
        if (typeof PanelSearch !== 'undefined') PanelSearch.attachAll();
      }, 300);
    };

    if (SECTION_PANELS.has(panelId) && typeof SectionPreload !== 'undefined') {
      const token = ++openToken;
      unblockSection(panel);
      SectionPreload.load(panelId).then((ok) => {
        if (token !== openToken || openId !== panelId || !panel.classList.contains('open')) {
          return;
        }
        if (!ok) {
          blockSection(panel);
          return;
        }
        unblockSection(panel);
        if (hook) hook();
        afterOpen();
      });
    } else {
      unblockSection(panel);
      if (hook) hook();
      afterOpen();
    }

    // focus the close button, not the first field: opening a panel should not
    // drop a keyboard user into a search box they did not ask for
    (panel.querySelector('.pclose') || panel).focus?.();
  }

  /* One flag on the shell, not a class per panel: whether a section owns the
     column is a fact about the app, and the transcript and composer hide from
     it rather than from a list of fifteen panel ids that must stay in step. */
  function paintShell() {
    const app = document.querySelector('.app');
    if (app) {
      app.classList.toggle('section', !!openId);
      /* Announcements live on the Home dashboard only. */
      app.classList.toggle('home', openId === 'hpanel');
    }
  }

  function toggle(panelId, hook) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    set(panelId, !panel.classList.contains('open'), hook);
  }

  /* Escape closes the topmost thing: an open panel, else the audio. */
  function init() {
    try { ScrollMemory.init(); } catch (e) {}
    Object.keys(TILES).forEach(ensureShell);

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (openId) { e.preventDefault(); set(openId, false); }
      else if (typeof Speech !== 'undefined' && Speech.playing) Speech.stop();
    }, true);

    // keep Tab inside an open panel
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !openId) return;
      const panel = document.getElementById(openId);
      const items = focusables(panel);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    });
    paintShell();
  }

  function onClose(panelId, fn) {
    if (fn) ON_CLOSE[panelId] = fn;
    else delete ON_CLOSE[panelId];
  }

  /* Put the learner back in the section a dead renderer interrupted. Called
     only when the page was reloaded with ?recover=1, so a normal launch still
     lands on Home and nothing opens unasked. */
  function resume() {
    let id = '';
    try { id = sessionStorage.getItem('fluentify.panel') || ''; } catch (err) { return false; }
    if (!id || id === 'hpanel' || !TILES[id] || !document.getElementById(id)) return false;
    const tile = document.getElementById(TILES[id]);
    if (!tile) return false;
    tile.click();
    return true;
  }

  return {init, set, toggle, ensureShell, addSearch, wireSearch: wirePsearch,
    note: (panelId, en, fa) => remember(String(panelId), en, fa),
    last: readLast, lowLevel: paintLowLevel,
          onClose, resume,
          isOpen: () => openId,
          closeAll: () => {
            if (!openId) return;
            hold = true;
            try { set(openId, false); } finally { hold = false; }
          }};
})();

/* ============================================================================
 * PANEL SEARCH
 * Only Vocabulary had a search box; 48 grammar lessons and 39 sentence banks
 * could only be found by scrolling. Generic on purpose - hide what does not
 * match, report what is left, say so when nothing does.
 * ==========================================================================*/
const PanelSearch = (() => {
  const attached = new Map();

  function emptyFor(panelId) {
    const panel = document.getElementById(panelId);
    let box = panel.querySelector('.pempty[data-search]');
    if (!box) {
      box = document.createElement('div');
      box.className = 'pempty';
      box.dataset.search = '1';
      box.hidden = true;
      panel.appendChild(box);
    }
    return box;
  }

  /* One normalisation pass for both sides of every comparison. Case, the
     Arabic forms of y and k that an Iranian keyboard produces, the ZWNJ that
     joins the halves of a Persian word, the diacritics and the punctuation a
     heading carries but a search does not: without this "ميرود" never found
     "می‌رود", and a comma in a title was enough to miss the row. */
  function fold(text) {
    return String(text == null ? '' : text).toLowerCase()
      .replace(/[\u064A\u0649]/g, '\u06CC')
      .replace(/\u0643/g, '\u06A9')
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[\u200C\u200D]/g, '')
      .replace(/[.,!?;:'"\u00AB\u00BB()\u2019\u060C\u061B\u061F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* What a row is allowed to match on: everything it shows, plus the title and
     label it carries for a tooltip or a screen reader, plus any full text a
     card keeps in data-search while its details are collapsed. */
  function haystack(el) {
    /* A card's action row is a label, not a name: "Practice 6" printed on all
       forty-eight grammar cards would make "practice" match the whole shelf,
       so a marked child is left out of the text the search reads. */
    let text = el.textContent;
    if (el.querySelector('[data-nosearch]')) {
      text = [...el.childNodes]
        .filter((n) => !(n.nodeType === 1 && n.matches('[data-nosearch]')))
        .map((n) => n.textContent).join(' ');
    }
    return fold(text + ' ' + (el.dataset.search || '') + ' ' +
      (el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || ''));
  }

  function apply(panelId, needle) {
    const panel = document.getElementById(panelId);
    const state = attached.get(panelId);
    if (!panel || !state) return;
    const q = fold(needle);
    const words = q ? q.split(' ').filter(Boolean) : [];

    let shown = 0;
    for (const el of state.items) {
      // re-read the text each time: the cards re-render on their own
      let hit = true;
      if (words.length) {
        const hay = haystack(el);
        // every word has to be there, in any order: "travel airport" finds a
        // heading that says "Travel & Airport" whose words are not adjacent
        hit = words.every((w) => hay.includes(w));
      }
      el.hidden = !hit;
      if (hit) shown++;
    }
    pruneEmptyGroups(state.selector.split(',').map((s) => s.trim()),
                     state.group || []);

    if (state.tabs) state.tabs(q, shown);
    if (state.after) state.after(shown, q);

    const box = emptyFor(panelId);

    if (q && shown === 0) {
      box.innerHTML = 'Nothing matches <b>' + (needle.length > 28
        ? needle.slice(0, 28) + '…' : needle) + '</b>.<br>' +
        'چیزی پیدا نشد — املای دیگری را امتحان کن.';
      box.hidden = false;
    } else {
      box.hidden = true;
    }

    const node = document.getElementById(panelId + 'count');
    if (node) {
      // Count in English, then the Persian label as its own island: appending
      // «نمایش همه» to an English count made one left-to-right run out of both
      // scripts, so the Persian sat in the middle of the line reading left to
      // right.
      node.innerHTML = q
        ? `${shown} of ${state.items.length} · <bdi class="fa" lang="fa" dir="rtl">${escapeHtml(needle)}</bdi>`
        : `${state.items.length} · <bdi class="fa" lang="fa" dir="rtl">نمایش همه</bdi>`;
    }
  }

  /* A group is the heading a set of items sits under - A2 under Vocabulary,
     a band under Sounds. Hiding every item in it without hiding the heading
     itself leaves the panel looking broken, so empty groups go too. */
  function pruneEmptyGroups(items, groups) {
    for (const g of groups) {
      const kids = [...g.querySelectorAll(items.join(','))];
      g.hidden = kids.length > 0 && kids.every((k) => k.hidden);
    }
  }

  /* items:   what the panel repeats and what a search matches against
     group:   the heading that wraps them, hidden when they all filter out
     shadow:  items re-render, so the handler is on the panel, not the item  */
  function attach(panelId, selector, placeholder, opts = {}) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    const items = [...panel.querySelectorAll(selector)];
    if (!items.length) return;      // content not loaded yet; boot calls again

    // Re-attach is a refresh, not a skip. loadListening empties its list and
    // rebuilds it on every level change, so holding the original nodes would
    // leave the search filtering elements that are no longer in the document.
    const known = attached.get(panelId);
    if (known && known.selector === selector) {
      known.items = items;
      known.group = opts.group ? [...panel.querySelectorAll(opts.group)] : [];
    } else {
      attached.set(panelId, {
        items,
        group: opts.group ? [...panel.querySelectorAll(opts.group)] : [],
        selector,
        tabs: opts.tabs,
        after: opts.after,
      });
    }

    Panels.addSearch(panelId, placeholder, (v) => apply(panelId, v));

    let status = document.getElementById(panelId + 'count');
    if (!status) {
      status = document.createElement('div');
      status.className = 'pcount';
      status.id = panelId + 'count';
    }
    // under the search box, not at the top of the panel: prepending put the
    // count above the panel's own title, which read as a heading
    const headRow = panel.querySelector('.phead');
    if (headRow) headRow.after(status);
    else panel.prepend(status);

    const live = document.getElementById(panelId + 'count');
    const q = panel._search ? panel._search.value : '';
    live.innerHTML = q
      ? `… · <bdi class="fa" lang="fa" dir="rtl">${escapeHtml(q)}</bdi>`
      : `${items.length} · <bdi class="fa" lang="fa" dir="rtl">نمایش همه</bdi>`;
    // keep whatever is already typed rather than dropping it on a refresh
    if (q) apply(panelId, q);
  }

  function attachAll() {
    // selectors are the classes the loaders actually emit, not the ones they
    // look like they should
    // Vocabulary is deliberately absent. It shipped with a search box of its
    // own that filters the 56 domain names; attaching a second one here would
    // put two identical-looking inputs in one panel.
    // Grammar is TypeScript now and filters its shelf from its own header
    // search (#gsearch, adopted by ensureShell); attaching a second box here
    // would put two magnifiers in the panel. The remaining panels keep the
    // generic filter.
    // The Sounds panel has no topic rail any more: the studio keeps its own
    // search inside the chart, where it filters sounds by symbol, keyword or
    // example word. A generic box over a selector that no longer exists would
    // only sit in the panel matching nothing.
    // Books opens on a shelf of titles and only then shows lessons, so both
    // views get a box: the shelf filters books, the lesson view filters charts.
    attach('bpanel', '.rdcard',
      'Search the books… / جست‌وجوی کتاب‌ها…');
    attach('bpanel', '.blesson',
      'Search the charts… / جست‌وجوی درس‌ها…', {group: '.bchapter'});
    attach('rdpanel', '.rdcard',
      'Search the passages… / جست‌وجوی متن‌ها…');
    // Stories has its own search in its pinned strip (it filters a shelf the
    // generic filter cannot see through the level tabs), and that box now sits
    // in the header beside the exit. A second one here would be twin boxes.
  }

  return {attach, attachAll, apply, fold};
})();

/* ------------------------------------------------------------------ STT ---
 * Speech to text for the Fluenty section in the web app and both Android
 * bands (adult and kids). One engine:
 *
 *   tinyasr    tinyasr (WebAssembly, in web/tinyasr/) with the bundled
 *              English model. Runs fully on the device, in a Web Worker,
 *              with no browser speech service and no network after the
 *              model is loaded.
 *
 * The transcript lands in the composer like typed text, or in `sink` for a
 * drill. Audio never leaves the device. If tinyasr cannot load, the mic
 * shows an error and typing still works.
 */
const STT = {
  cfg: window.STT_CONFIG || {},
  listening: false,
  interim: '',
  final: '',
  startedAt: 0,
  /* tinyasr state. The model is loaded once and kept; each utterance gets a
     fresh engine session and audio graph. */
  tinyLoading: false,
  tinyProgress: 0,
  _tinyPromise: null,
  _tinyStarting: false,
  _tinyActive: false,
  _tinyGen: 0,
  tinyCtx: null,
  tinyStream: null,
  tinyNode: null,
  tinySource: null,
  tinyMute: null,
  tinyWorklet: null,
  _tinyIdle: null,
  _tinyStopNode: null,
  _tinyProc: null,
  _tinyScriptPush: null,
  _tinyFlushable: false,
  _tinyFlushing: false,
  _tinyFlushTimer: null,
  _tinyStopGen: -1,
  _tinyStopCtx: null,
  _tinyFinishing: false,
  _tinySinkMode: false,
  _tinyPartial: null,

  /* Which engine is actually usable here, or null. */
  /* A dictation that ends in a text field is one use of this; a sentence the
     learner was asked to say aloud is another, and it must not land in the
     composer. `sink` is that second destination: set, it receives the words and
     the field is left alone. */
  sink: null,

  canTiny() {
    const v = this.cfg.tinyasr || {};
    if (v.enabled === false) return false;
    if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') return false;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    if (!(window.AudioContext || window.webkitAudioContext)) return false;
    return true;
  },

  engine() { return this.canTiny() ? 'tinyasr' : null; },
  supported() { return this.engine() !== null; },

  /* What this utterance has already put in the composer, so a late final
     result cannot repeat it. Reset per utterance, not per page. */
  _written: '',


  begin() {
    if (this.listening) return true;
    if (!this.canTiny()) return false;

    const micBtn = document.getElementById('mic');
    if (micBtn) micBtn.classList.remove('mic-denied');
    const sttPanel = document.getElementById('stt');
    if (sttPanel && !sttPanel.hidden && sttPanel.querySelector('.stt-error')) {
      sttPanel.hidden = true;
      sttPanel.innerHTML = '';
      document.body.classList.remove('stt-open');
    }

    this.tinyLoading = false;
    this.tinyProgress = 0;
    this.startedAt = Date.now();
    this.interim = '';
    this.final = '';
    this._written = '';
    this._tinyPartial = null;
    this._tinyStopCtx = null;
    this._tinyFinishing = false;
    this._tinyFlushing = false;
    this._tinySinkMode = !!this.sink;

    this.listening = true;
    this.tinyLoading = true;
    this.render();
    this._tinyStart();
    return true;
  },

  /* tinyasr already prints punctuation and capitals. Add the names a course
     uses and fill any missing sentence capital, without rewriting words. */
  _tinyPolish(text) {
    if (window.TinyASR && window.TinyASR.text && window.TinyASR.text.polish) {
      return window.TinyASR.text.polish(text);
    }
    return String(text || '').replace(/\s+/g, ' ').trim();
  },

  /* tinyasr words, joined the way the demo joins them. */
  _tinyWords(ws) {
    let out = '';
    for (const w of (Array.isArray(ws) ? ws : [])) {
      if (!w) continue;
      const t = String(w.text == null ? '' : w.text);
      if (!t) continue;
      if (t === '\n' || t === '\n\n') { out += ' '; continue; }
      if (out && !w.join) out += ' ';
      out += t;
    }
    return out.trim();
  },

  _tinyEnglish() {
    const v = this.cfg.tinyasr || {};
    return String(v.lang || 'en').toLowerCase().indexOf('en') === 0;
  },

  _tinyDspOptions() {
    const v = this.cfg.tinyasr || {};
    const d = v.dsp || {};
    const out = Object.assign({}, d);
    delete out.enabled;
    return out;
  },

  _tinyCommitAllowed() {
    if (!this._tinyFinishing || !this._tinyStopCtx) return true;
    if (this._tinyStopCtx.discard) return false;
    if (this._tinyStopCtx.sinkMode && !this.sink) return false;
    return true;
  },

  /* Apply one engine event batch. Commits are authoritative; partials are
     only display text and are stabilized without rewriting words. */
  _tinyOnEvents(evs, gen) {
    if (gen !== this._tinyGen) return;
    const api = window.TinyASR && window.TinyASR.text;
    const stability = (this.cfg.tinyasr || {}).partial_stability !== false;
    let changed = false;
    for (const e of (evs || [])) {
      if (!e) continue;
      if (e.type === 'commit') {
        const text = this._tinyPolish(this._tinyWords(e.words));
        if (!text) continue;
        this.final = (this.final + ' ' + text).trim();
        this.interim = '';
        this._tinyPartial = null;
        this.render();
        if (this._tinyCommitAllowed()) this.commit();
        else if (this._tinyStopCtx && this._tinyStopCtx.discard) {
          this.final = '';
          this.interim = '';
        }
        this._tinyArmStop();
        changed = false;
      } else if (e.type === 'partial') {
        const raw = [this._tinyWords(e.open), this._tinyWords(e.tail)]
          .filter(Boolean).join(' ');
        let shown = this._tinyPolish(raw);
        if (stability && api && api.reconcilePartial) {
          const res = api.reconcilePartial(this._tinyPartial, shown, Date.now());
          this._tinyPartial = res.state;
          shown = res.text;
        } else {
          this._tinyPartial = null;
        }
        if (shown !== this.interim) { this.interim = shown; changed = true; }
      } else if (e.type === 'replace') {
        const text = this._tinyPolish(this._tinyWords(e.words));
        if (text) {
          this.final = text;
          this.interim = '';
          this._tinyPartial = null;
          changed = true;
        }
      }
    }
    if (changed) this.render();
  },

  /* Dictation without listening mode ends when the learner stops talking.
     A phrase that has already been committed stays; this only closes the mic
     and clears the panel, so a forgotten tap is not a live microphone. */
  _tinyArmStop() {
    clearTimeout(this._tinyIdle);
    this._tinyIdle = null;
    /* Listening mode is a conversation: the mic stays open until a phrase is
       sent or the learner leaves it. Only plain dictation times out. */
    if (typeof chatListenMode !== 'undefined' && chatListenMode) return;
    const ms = Number((this.cfg.tinyasr || {}).auto_stop_ms || 0);
    if (!(ms > 0)) return;
    this._tinyIdle = setTimeout(() => {
      this._tinyIdle = null;
      if (!this.listening || !this._tinyActive) return;
      this.stop();
    }, ms);
  },

  _loadScript(url) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(url + ' did not load'));
      document.head.appendChild(s);
    });
  },

  /* Load the shared DSP (English only), then the tinyasr script and model
     once. The model is kept, so later utterances reuse it. A failure clears
     the promise so the next tap can try again. */
  _loadTiny() {
    if (this._tinyPromise) return this._tinyPromise;
    const cfg = this.cfg.tinyasr || {};
    const src = cfg.script || 'app/tinyasr.js';
    const base = cfg.base || 'tinyasr/';
    const model = cfg.model || 'en-ru-uk.tzf.gz';
    const dspSrc = cfg.dsp_script || (base.replace(/\/?$/, '/') + 'tinyasr-dsp.js');
    this._tinyPromise = new Promise((resolve, reject) => {
      const boot = async () => {
        try {
          if (this._tinyEnglish() && !window.TinyASRDSP) {
            await this._loadScript(dspSrc);
          }
          if (!window.TinyASR) await this._loadScript(src);
          if (!window.TinyASR) { reject(new Error('tinyasr script loaded without TinyASR')); return; }
          window.TinyASR.configure({ base, model, lang: cfg.lang || 'en' });
          await window.TinyASR.loadModel((p) => {
            if (!this.listening) return;
            const pct = Math.round(Math.max(0, Math.min(1, Number(p) || 0)) * 100);
            if (pct !== this.tinyProgress) { this.tinyProgress = pct; this.render(); }
          });
          resolve(window.TinyASR);
        } catch (err) { reject(err); }
      };
      boot();
    });
    this._tinyPromise.catch(() => { this._tinyPromise = null; });
    return this._tinyPromise;
  },

  _tinyCleanupStopNode() {
    clearTimeout(this._tinyFlushTimer);
    this._tinyFlushTimer = null;
    const node = this._tinyStopNode;
    this._tinyStopNode = null;
    if (node) {
      try { if (node.port) node.port.onmessage = null; } catch (e) { /* fine */ }
      try { node.disconnect(); } catch (e) { /* fine */ }
    }
    if (this.tinyWorklet) {
      try { URL.revokeObjectURL(this.tinyWorklet); } catch (e) { /* fine */ }
      this.tinyWorklet = null;
    }
    this._tinyProc = null;
    this._tinyScriptPush = null;
    this._tinyFlushable = false;
    this._tinyFlushing = false;
  },

  /* Disconnect the microphone and audio graph. Does not stop the worker: the
     caller flushes the DSP tail and then finishes the engine session. */
  _stopCaptureGraph() {
    if (this.tinySource) { try { this.tinySource.disconnect(); } catch (e) { /* fine */ } }
    if (this.tinyNode) {
      try { this.tinyNode.disconnect(); } catch (e) { /* fine */ }
      this._tinyStopNode = this.tinyNode;
    }
    if (this.tinyMute) { try { this.tinyMute.disconnect(); } catch (e) { /* fine */ } }
    if (this.tinyStream) {
      try { this.tinyStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* fine */ }
    }
    if (this.tinyCtx) { try { this.tinyCtx.close(); } catch (e) { /* fine */ } }
    this.tinySource = null;
    this.tinyMute = null;
    this.tinyStream = null;
    this.tinyCtx = null;
    this.tinyNode = null;
  },

  _tinyTeardown() {
    clearTimeout(this._tinyIdle);
    this._tinyIdle = null;
    clearTimeout(this._tinyFlushTimer);
    this._tinyFlushTimer = null;
    this._tinyGen += 1;
    this._tinyActive = false;
    this._tinyStarting = false;
    this._tinyFinishing = false;
    this._tinyFlushing = false;
    this._tinyStopCtx = null;
    this._tinyPartial = null;
    if (window.TinyASR) {
      try {
        window.TinyASR.stop({ onEvents: () => {}, onStopped: () => {}, onError: () => {} });
      } catch (e) { /* already stopped */ }
    }
    this._stopCaptureGraph();
    this._tinyCleanupStopNode();
    if (this.tinyWorklet) {
      try { URL.revokeObjectURL(this.tinyWorklet); } catch (e) { /* fine */ }
      this.tinyWorklet = null;
    }
  },

  /* Start a tinyasr utterance. English audio goes through the shared DSP;
     other languages keep the original resampler path. */
  async _tinyStart() {
    if (this._tinyStarting) return;
    this._tinyStarting = true;
    this._tinySinkMode = !!this.sink;
    this._tinyPartial = null;
    let stream = null;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw Object.assign(new Error('Microphone API is unavailable'), {name: 'NotSupportedError'});
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        });
      } catch (micErr) {
        const name = (micErr && micErr.name) || '';
        this._tinyStarting = false;
        this.tinyLoading = false;
        this.listening = false;
        this.render();
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
          this.onError('not-allowed');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          this.onError('audio-capture');
        } else {
          this.onError('service-not-allowed');
        }
        return;
      }
      if (!this.listening) {
        stream.getTracks().forEach((t) => t.stop());
        this._tinyStarting = false;
        this.tinyLoading = false;
        this.render();
        return;
      }
      this.tinyStream = stream;
      const engine = await this._loadTiny();
      if (!this.listening) {
        this._tinyStarting = false;
        this.tinyLoading = false;
        this.render();
        return;
      }
      const gen = ++this._tinyGen;
      await engine.start({
        onEvents: (evs) => this._tinyOnEvents(evs, gen),
        onError: (err) => {
          if (gen !== this._tinyGen) return;
          console.error('[tinyasr]', err && err.message ? err.message : err);
          this.listening = false;
          this._tinyStarting = false;
          this._tinyTeardown();
          this.render();
          this.onError('service-not-allowed');
        },
      });
      if (!this.listening || gen !== this._tinyGen) {
        this._tinyTeardown();
        this._tinyStarting = false;
        this.tinyLoading = false;
        this.render();
        return;
      }
      this._tinyActive = true;
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      this.tinyCtx = ctx;
      if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) { /* starts on gesture */ } }
      if (!this.listening || gen !== this._tinyGen) {
        this._tinyTeardown();
        this._tinyStarting = false;
        this.tinyLoading = false;
        this.render();
        return;
      }
      const source = ctx.createMediaStreamSource(stream);
      this.tinySource = source;
      const english = this._tinyEnglish();
      const dspCfg = this.cfg.tinyasr && this.cfg.tinyasr.dsp || {};
      const useDsp = english && dspCfg.enabled !== false && !!window.TinyASRDSP;
      const accept = (samples, own) => {
        if (!samples || !samples.length) return;
        const live = this.listening && gen === this._tinyGen;
        const flushing = this._tinyFinishing && this._tinyFlushing && this._tinyStopGen === gen;
        if (!live && !flushing) return;
        engine.accept(samples, !!own);
      };
      if (ctx.audioWorklet && window.AudioWorkletNode) {
        if (useDsp) {
          const src = window.TinyASRDSP.workletSource();
          const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
          this.tinyWorklet = url;
          await ctx.audioWorklet.addModule(url);
          if (!this.listening || gen !== this._tinyGen) {
            this._tinyTeardown();
            this._tinyStarting = false;
            this.tinyLoading = false;
            this.render();
            return;
          }
          const node = new AudioWorkletNode(ctx, 'tinyasr-en-processor', {
            processorOptions: this._tinyDspOptions(),
          });
          node.port.onmessage = (ev) => {
            const d = ev.data;
            if (d && d.type === 'flushed') {
              if (this._tinyFinishing && this._tinyFlushing && this._tinyStopGen === gen) this._tinyFinishWorker();
              return;
            }
            if (d instanceof Float32Array) accept(d, true);
            else if (d && d.buffer instanceof ArrayBuffer) accept(new Float32Array(d), true);
          };
          source.connect(node);
          this.tinyNode = node;
          this._tinyFlushable = true;
        } else {
          /* Legacy path for non-English or disabled DSP. */
          const proc = 'class TinyResampler extends AudioWorkletProcessor{' +
            'constructor(){super();this.r=sampleRate/16000;this.t=0;this.p=0;this.q=0;this.o=[]}' +
            'process(i){const c=i[0][0];if(!c)return true;const r=this.r,n=c.length,x=new Float32Array(n);' +
            'for(let j=0;j<n;j++){const a=j>0?c[j-1]:this.p,b=c[j],d=j+1<n?c[j+1]:c[j];x[j]=r>=2?(a+b+d)/3:b}' +
            'let t=this.t;while(t<n-1){const k=Math.floor(t),f=t-k,a=k<0?this.q:x[k];this.o.push(a+(x[k+1]-a)*f);t+=r}' +
            'this.t=t-n;this.p=c[n-1];this.q=x[n-1];' +
            'if(this.o.length>=640){const o=Float32Array.from(this.o);this.o=[];this.port.postMessage(o,[o.buffer])}return true}}' +
            'registerProcessor("tinyasr-resampler", TinyResampler);';
          const url = URL.createObjectURL(new Blob([proc], { type: 'text/javascript' }));
          this.tinyWorklet = url;
          await ctx.audioWorklet.addModule(url);
          if (!this.listening || gen !== this._tinyGen) {
            this._tinyTeardown();
            this._tinyStarting = false;
            this.tinyLoading = false;
            this.render();
            return;
          }
          const node = new AudioWorkletNode(ctx, 'tinyasr-resampler');
          node.port.onmessage = (ev) => accept(ev.data, false);
          source.connect(node);
          this.tinyNode = node;
          this._tinyFlushable = false;
        }
      } else if (useDsp) {
        /* Older WebView fallback: shared DSP in a ScriptProcessor. */
        const node = ctx.createScriptProcessor(4096, 2, 1);
        const proc = window.TinyASRDSP.createStreamProcessor(this._tinyDspOptions());
        this._tinyProc = proc;
        const pushOut = (() => {
          let buf = new Float32Array(640);
          let len = 0;
          const push = (samples, flush) => {
            let i = 0;
            while (i < samples.length) {
              const take = Math.min(640 - len, samples.length - i);
              buf.set(samples.subarray(i, i + take), len);
              len += take;
              i += take;
              if (len >= 640) {
                const chunk = buf;
                buf = new Float32Array(640);
                len = 0;
                accept(chunk, true);
              }
            }
            if (flush && len > 0) {
              const chunk = buf.slice(0, len);
              buf = new Float32Array(640);
              len = 0;
              accept(chunk, true);
            }
          };
          return { push };
        })();
        this._tinyScriptPush = pushOut;
        node.onaudioprocess = (event) => {
          if (!this.listening || gen !== this._tinyGen) return;
          const ib = event.inputBuffer;
          const chans = [];
          for (let c = 0; c < ib.numberOfChannels; c++) chans.push(ib.getChannelData(c));
          const y = proc.process(chans, ctx.sampleRate || 16000);
          if (y && y.length) pushOut.push(y, false);
        };
        const mute = ctx.createGain();
        mute.gain.value = 0;
        source.connect(node);
        node.connect(mute);
        mute.connect(ctx.destination);
        this.tinyNode = node;
        this.tinyMute = mute;
        this._tinyFlushable = false;
      } else {
        /* Legacy ScriptProcessor fallback. */
        const node = ctx.createScriptProcessor(4096, 1, 1);
        const ratio = (ctx.sampleRate || 16000) / 16000;
        let buf = new Float32Array(0);
        let pos = 0;
        node.onaudioprocess = (event) => {
          if (!this.listening || gen !== this._tinyGen) return;
          const input = event.inputBuffer.getChannelData(0);
          if (ratio === 1) { accept(new Float32Array(input), false); return; }
          const x = new Float32Array(buf.length + input.length);
          x.set(buf); x.set(input, buf.length);
          const out = [];
          while (pos + 1 < x.length) {
            const k = Math.floor(pos), f = pos - k;
            out.push(x[k] + (x[k + 1] - x[k]) * f);
            pos += ratio;
          }
          const cut = Math.floor(pos);
          buf = x.slice(cut);
          pos -= cut;
          if (out.length) accept(Float32Array.from(out), false);
        };
        const mute = ctx.createGain();
        mute.gain.value = 0;
        source.connect(node);
        node.connect(mute);
        mute.connect(ctx.destination);
        this.tinyNode = node;
        this.tinyMute = mute;
        this._tinyFlushable = false;
      }
      this._tinyStarting = false;
      this.tinyLoading = false;
      this.render();
    } catch (err) {
      this._tinyStarting = false;
      this.tinyLoading = false;
      this._tinyTeardown();
      if (!this.listening) { this.render(); return; }
      this.listening = false;
      this.render();
      const name = (err && err.name) || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        this.onError('not-allowed');
        return;
      }
      console.error('[tinyasr]', err && err.message ? err.message : err);
      this.onError('service-not-allowed');
    }
  },

  _tinyFinishWorker() {
    if (!this._tinyFinishing) return;
    clearTimeout(this._tinyFlushTimer);
    this._tinyFlushTimer = null;
    this._tinyFlushing = false;
    const ctx = this._tinyStopCtx || { gen: this._tinyGen, discard: false, sinkMode: this._tinySinkMode };
    const gen = ctx.gen;
    const finish = () => this._tinyStopped(gen, ctx);
    if (window.TinyASR && this._tinyActive) {
      try {
        window.TinyASR.stop({
          onEvents: (evs) => this._tinyOnEvents(evs, gen),
          onError: (err) => {
            if (gen === this._tinyGen) console.error('[tinyasr]', err && err.message ? err.message : err);
          },
          onStopped: finish,
        });
      } catch (e) { finish(); }
    } else {
      Promise.resolve().then(finish);
    }
  },

  _tinyStopped(gen, ctx) {
    if (gen !== this._tinyStopGen && gen !== this._tinyGen) return;
    this._tinyFinishing = false;
    this._tinyFlushing = false;
    this._tinyCleanupStopNode();
    if (gen !== this._tinyGen) { this.render(); return; }
    this._tinyActive = false;
    this._tinyStopCtx = null;
    this._tinyStopGen = -1;
    if (ctx.discard) {
      this.final = '';
      this.interim = '';
    } else if (ctx.sinkMode && !this.sink) {
      this.final = '';
      this.interim = '';
    } else {
      this.commit();
    }
    this._tinyPartial = null;
    this._tinyGen += 1;
    this.render();
  },

  /* Stop one utterance. The microphone and audio graph close at once; the
     DSP tail and the worker's final decode are flushed before the last
     words are committed. opts.discard drops that final text. */
  stop(opts) {
    const o = opts || {};
    if (!this.listening && !this._tinyStarting && !this._tinyFinishing) return;
    const gen = this._tinyGen;
    const discard = !!o.discard;
    const sinkMode = this._tinySinkMode;
    clearTimeout(this._idle);
    clearTimeout(this._tinyIdle);
    this._tinyIdle = null;
    this.listening = false;
    this._tinyStarting = false;
    this.tinyLoading = false;
    this._stopCaptureGraph();
    this.render();
    if (!this._tinyActive) {
      this._tinyTeardown();
      return;
    }
    this._tinyFinishing = true;
    this._tinyFlushing = true;
    this._tinyStopGen = gen;
    this._tinyStopCtx = { gen: gen, discard: discard, sinkMode: sinkMode };
    if (this._tinyProc) {
      try {
        const tail = this._tinyProc.flush();
        if (tail && tail.length && this._tinyScriptPush) this._tinyScriptPush.push(tail, true);
      } catch (e) { /* no tail */ }
      this._tinyFinishWorker();
      return;
    }
    if (this._tinyFlushable && this._tinyStopNode && this._tinyStopNode.port) {
      try {
        this._tinyStopNode.port.postMessage({ type: 'flush' });
      } catch (e) { this._tinyFinishWorker(); return; }
      this._tinyFlushTimer = setTimeout(() => {
        if (this._tinyFlushing && this._tinyStopGen === gen) this._tinyFinishWorker();
      }, 300);
      return;
    }
    this._tinyFinishWorker();
  },

  commit() {
    let text = (this.final + ' ' + this.interim).trim();
    this.final = '';
    this.interim = '';
    if (!text) return false;
    /* Only what has not been written yet. A late partial or a finish
       replace cannot repeat words that were already committed, even when
       punctuation or capitalization changed. */
    if (this._written) {
      if (window.TinyASR && window.TinyASR.text && window.TinyASR.text.stripWrittenPrefix) {
        text = window.TinyASR.text.stripWrittenPrefix(this._written, text);
      } else if (text.startsWith(this._written)) {
        text = text.slice(this._written.length).trim();
      }
    }
    if (!text) { this.render(); return false; }
    this._written = this._written ? this._written + ' ' + text : text;
    if (this.sink) {
      const sink = this.sink;
      this.sink = null;
      this.render();
      try { sink(text); } catch (e) { /* a paused drill must not break the mic */ }
      return true;
    }
    const box = document.getElementById('input');
    if (box) {
      /* Append, never replace. Assigning box.value meant that typing half a
         sentence and then dictating the other half deleted the half. */
      box.value = box.value.trim() ? box.value.trim() + ' ' + text : text;
      box.dispatchEvent(new Event('input'));
      box.focus();
    }
    this.render();
    return true;
  },

  onError(code) {
    const messages = {
      /* A toast is one left-to-right paragraph, so the English comes first
         and the Persian follows it; the reverse put a right-to-left run at
         the start of the line, hanging off the left edge. */
      'not-allowed': 'Microphone permission is off. Allow the microphone for this site (lock icon) or in phone Settings > Apps > Fluentify > Permissions, then tap the mic again. — اجازهٔ میکروفون داده نشده. در تنظیمات مرورگر یا گوشی، دسترسی میکروفون را روشن کن و دوباره دکمهٔ میکروفون را بزن.',
      'service-not-allowed': 'Speech could not start here. Check the microphone and try again — گفتار شروع نشد. میکروفون را بررسی کن و دوباره تلاش کن.',
      'audio-capture': 'No microphone found. Connect one and try again — میکروفونی پیدا نشد. دوباره تلاش کن.',
    };
    const msg = messages[code];
    if (!msg) return;
    toast(msg, code === 'not-allowed' ? 7000 : 2800);
    /* Keep the fix visible after the toast goes away. */
    if (code === 'not-allowed' || code === 'audio-capture' || code === 'service-not-allowed') {
      const panel = document.getElementById('stt');
      if (panel) {
        panel.hidden = false;
        panel.innerHTML = '<span class="stt-label stt-error">' + escapeHtml(msg) + '</span>';
        document.body.classList.add('stt-open');
      }
      const mic = document.getElementById('mic');
      if (mic) {
        mic.classList.add('mic-denied');
        mic.setAttribute('title', 'Microphone permission needed');
      }
    }
  },

  /* Interim text shown live above the composer while recording. */
  render() {
    const mic = document.getElementById('mic');
    if (mic) mic.classList.toggle('rec', this.listening);
    const panel = document.getElementById('stt');
    if (!panel) return;
    /* The fox lives in the band directly under this box, so she ducks while
       there are words in it rather than sitting on them. */
    document.body.classList.toggle('stt-open',
      !!(this.listening || this.interim || this.final));
    if (!this.listening && !this.interim && !this.final) {
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }
    panel.hidden = false;
    const bits = [];
    if (this.listening) {
      bits.push('<span class="stt-dot"></span><span class="stt-label">' +
        ((this.tinyLoading
          ? ('loading speech engine' + (this.tinyProgress ? ' ' + this.tinyProgress + '%' : '') +
            '… · <bdi class="fa" lang="fa" dir="rtl">آماده‌سازی موتور گفتار…</bdi>')
          : 'listening… · <bdi class="fa" lang="fa" dir="rtl">در حال شنیدن…</bdi>')) +
        '</span>');
    }
    if (this.interim)
      bits.push('<span class="stt-interim">' + escapeHtml(this.interim) + '</span>');
    if (this.final)
      bits.push('<span class="stt-final">' + escapeHtml(this.final) + '</span>');
    panel.innerHTML = bits.join(' ');
  },
};
/* A transient message. The STT error path and the media player both want to
 * say something without putting it in the conversation, where it would read
 * as the tutor talking. */
let toastSeq = 0;
function toast(text, ms = 2600) {
  if (!text) return;
  const host = document.getElementById('toasthost');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  host.appendChild(el);
  // cap the stack: three notices is a message, five is noise
  while (host.children.length > 3) host.firstElementChild.remove();
  const id = ++toastSeq;
  setTimeout(() => {
    if (!el.isConnected) return;
    el.classList.add('out');
    el.addEventListener('animationend', () => el.remove(), {once: true});
    setTimeout(() => el.remove(), 400);
  }, Math.max(900, ms));
  return id;
}

/* A single mic button in the composer: tap to talk, tap to stop.
 *
 * The icon is an inline SVG rather than the 🎙 emoji. The emoji depends on the
 * platform having a color-emoji font, and where it does not the button renders
 * as an empty circle - which reads as a broken control, or as no control.
 */
const MIC_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.9" ' +
  'stroke-linecap="round" aria-hidden="true">' +
  '<rect x="9" y="2.5" width="6" height="11" rx="3"/>' +
  '<path d="M5.5 11a6.5 6.5 0 0 0 13 0"/>' +
  '<path d="M12 17.5V21"/><path d="M8.5 21h7"/>' +
  '</svg>';

function mountMic() {
  const box = document.getElementById('input');
  if (!box) return;
  // Idempotent: anything that boots the page early mounts it too, and two mic
  // buttons is worse than none.
  if (document.getElementById('mic')) return;

  const btn = document.createElement('button');
  btn.id = 'mic';
  btn.className = 'mic';
  btn.type = 'button';
  const LABEL = 'Dictate with the microphone — با میکروفون تایپ کن';
  btn.title = LABEL;
  btn.setAttribute('aria-label', LABEL);
  btn.innerHTML = MIC_ICON;

  const usable = STT.supported();
  if (!usable) {
    // Firefox and a few other browsers have no speech engine. Rather than
    // hide the control - which is what made it look missing - show it in a
    // muted state and explain itself on tap.
    btn.setAttribute('aria-disabled', 'true');
    btn.title = 'Speech recognition needs WebAssembly, Web Audio and microphone access — type instead. / تشخیص گفتار در این مرورگر ممکن نشد — تایپ کن.';
    btn.setAttribute('aria-label', btn.title);
    btn.addEventListener('click', () => toast(btn.title, 4200));
  } else {
    /* Hold to talk. A short tap is still a tap, so it falls through to
       toggle-on and the next tap turns it off - which is what the button did
       before and what people reach for first.
     *
     * This used to be a click handler and nothing else, which is why holding
     * the button left it stuck: on Android a long press raises the text
     * selection callout and the browser suppresses the second click, so the
     * recogniser started and no second tap ever arrived. Pointer events fix
     * that, and setPointerCapture means the release is delivered even if the
     * finger slides off the button - which is what people do, especially
     * without looking.
     *
     * Every way out is covered: release, cancel, lost capture, the window
     * losing focus, the page being hidden, and a hard cap. Anything less and
     * there is a way to leave the microphone open with nothing showing it. */
    const HOLD_MS = 250;          // shorter than this is a tap, not a hold
    const MAX_MS = 60000;         // no dictation session runs forever
    let pressAt = 0;
    let wasListening = false;     // was it already running when this began?
    let capped = 0;

    const stop = () => {
      if (!STT.listening) return;
      STT.stop();
      STT.commit();
    };

    btn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();                    // no callout, no text selection
      if (btn.disabled || (typeof Seed !== 'undefined' && Seed.spent && Seed.spent())) {
        if (typeof Seed !== 'undefined' && Seed.paint) Seed.paint();
        return;
      }
      pressAt = Date.now();
      // A press that begins while dictation is already running is a request
      // to stop, however brief. The previous version tracked a `held` flag
      // that only a long press ever set, so tapping a second time fell
      // through as "too short, keep listening" and the button could not be
      // turned off at all - you had to hold it.
      wasListening = STT.listening;
      if (!STT.listening) {
        /* In listening mode the mic feeds the chat directly: the words are
           sent as the learner's message instead of waiting in the box. */
        if (typeof chatListenMode !== 'undefined' && chatListenMode) {
          STT.sink = (text) => {
            const clean = String(text || '').trim();
            if (clean && typeof send === 'function') send(clean);
          };
        }
        // begin() returns false when the recogniser refuses to start - a denied
        // OS permission, or a microphone already in use. Swallowing that leaves
        // a button that does nothing, which is the same invisible control
        // problem in a different costume.
        if (!STT.begin()) {
          // a system notice, not the tutor speaking
          toast('🎙 Could not start dictation — check the microphone ' +
                'permission. / دسترسی به میکروفون را بررسی کن.', 3800);
          pressAt = 0;
          return;
        }
        clearTimeout(capped);
        capped = setTimeout(stop, MAX_MS);
      }
      try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* not fatal */ }
    });

    const release = (ev) => {
      try { btn.releasePointerCapture(ev.pointerId); } catch (e) { /* fine */ }
      if (!STT.listening) { pressAt = 0; return; }
      const held_ms = Date.now() - pressAt;
      pressAt = 0;
      // Stop if it was already running, or if this was a hold. A short press
      // that started it deliberately leaves it running for the next tap.
      if (wasListening || held_ms >= HOLD_MS) stop();
      wasListening = false;
    };

    btn.addEventListener('pointerup', release);
    // The two ways a press ends without a click reaching the button.
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', () => {
      // Only if the pointer genuinely went away - releasePointerCapture in
      // release() also fires this, and stopping there would cut every hold
      // short the moment it started.
      if (pressAt && Date.now() - pressAt >= HOLD_MS) stop();
    });

    // Backgrounded, switched away, or the screen locked: stop rather than hold
    // the microphone open behind a UI nobody can see.
    const bail = () => { if (STT.listening) stop(); };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) bail();
    });
    window.addEventListener('pagehide', bail);
    window.addEventListener('blur', bail);
  }

  /* Keep the mic in the composer row with Send and the sticker button,
     not inside the text field: all controls share one baseline and size. */
  const row = box.closest('.messageBox');
  const send = document.getElementById('sendbtn');
  if (row && send && send.parentNode === row) row.insertBefore(btn, send);
  else box.parentNode.insertBefore(btn, box.nextSibling);
  STT.render();

  // one short hint the first time, so the control is found rather than
  // rediscovered. Shown at most once per browser.
  if (usable) {
    const KEY = 'fluentify.mic.hinted';
    try {
      if (!localStorage.getItem(KEY)) {
        btn.classList.add('hint');
        localStorage.setItem(KEY, '1');
        btn.addEventListener('animationend', () => btn.classList.remove('hint'),
                             {once: true});
      }
    } catch (e) { /* private mode: the hint is a nicety, so ignore */ }
  }
}

/* A tablet set face down, or the app sent to the background, must not keep
   reading a story to an empty room. Android also suspends the WebView mid
   utterance, which would leave the player claiming to play audio that has
   stopped - so the narration is ended here rather than guessed about. */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  try {
    if (typeof Kids !== 'undefined' && Kids.stopNarration) Kids.stopNarration();
  } catch (err) { /* not loaded yet */ }
});
if ('speechSynthesis' in window) {
  speechSynthesis.onvoiceschanged = () => { Speech.voice = Speech.pickVoice(); };
}

const Listen = (() => {
  const KEY = 'fluentify.listen.v3';
  const SPEEDS = [0.75, 1, 1.25, 1.5];
  let box = null;
  let map = null;
  let convs = new Map();
  let order = [];
  let view = 'home';
  let topicId = null;
  let talkId = null;
  let turns = [];
  let line = -1;
  let playing = false;
  let token = 0;
  let parts = null;
  let rate = 1;
  let talkName = '';
  let startingQueue = false;
  let showTrans = true;
  let showFa = true;
  let statusText = '';
  let statusErr = false;
  let heard = new Set();
  let query = '';
  /* Set by paintHome: the header search filters the catalog in place instead
     of repainting the hero on every keystroke. */
  let repaintGrid = null;
  let band = 'all';

  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    if (SPEEDS.includes(Number(saved.rate))) rate = Number(saved.rate);
    showTrans = saved.trans !== false;
    showFa = saved.fa !== false;
    heard = new Set(Array.isArray(saved.heard) ? saved.heard : []);
  } catch (e) { /* private mode: the defaults are still usable */ }

  const remember = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        rate, trans: showTrans, fa: showFa, heard: [...heard],
      }));
    } catch (e) { /* private mode */ }
  };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const faLine = (text, cls) => {
    const n = el('span', cls || 'lc-note', text);
    n.lang = 'fa';
    n.dir = 'rtl';
    return n;
  };
  const img = (src, alt, cls, eager) => {
    const n = document.createElement('img');
    n.src = src;
    n.alt = alt || '';
    if (cls) n.className = cls;
    n.loading = eager ? 'eager' : 'lazy';
    n.decoding = 'async';
    return n;
  };
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const speakersOf = (c) => [...new Set(((c && c.turns) || []).map((t) => t.who))];
  const titleOf = (t) => (t && t.title) || {en: (t && (t.title_en || t.id)) || '',
                                                fa: (t && (t.title_fa)) || ''};
  const talkTitle = (row, conv) => row.title_en || (conv.topic || {}).en || '';
  const talkImage = (row) => row.image || 'brand/listen/talk-' + row.id + '.webp';
  const lineCount = (c) => (((c || {}).turns) || []).filter((t) => t && t.en).length;
  const levelOf = (talks) => {
    const set = [...new Set(talks.map((t) => t.conv.level).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'en'));
    if (!set.length) return '';
    return set.length === 1 ? set[0] : set[0] + '–' + set[set.length - 1];
  };
  const initials = (who) => (who || '?').trim().charAt(0).toUpperCase() || '?';

  async function load() {
    if (map) return;
    // Read one after another rather than with Promise.all: the offline build's
    // checker reads the page's first Promise.all as the engine boot and
    // compares that destructure against its data file list.
    const m = await loadJSON('listen_map');
    const p = await loadJSON('phrases');
    const d = await loadJSON('daily');
    convs = new Map((((d || {}).conversations) || []).map((c) => [c.id, c]));
    try {
      const plan = lessonPlan('listening');
      /* Limited listening keeps only the Travel topic open. Every other topic
         and conversation is Premium for a free account. */
      const freeTopics = new Set(['travel']);
      (((m || {}).conversations) || []).forEach((row) => {
        if (!row) return;
        const topic = row.topic || '';
        const locked = !plan.all && (plan.none || !freeTopics.has(topic));
        if (locked) row.locked = true;
        else delete row.locked;
        if (row.locked) convs.delete(row.id);
      });
    } catch (e) { /* a failed gate must not break the catalog */ }
    try {
      const openSet2 = (window.__offlineListenOpen && typeof window.__offlineListenOpen === 'object')
        ? new Set(Object.keys(window.__offlineListenOpen)) : null;
      if (openSet2) {
        convs.forEach((c, id) => { if (!openSet2.has(id)) convs.delete(id); });
      }
    } catch (e) { /* keep the catalog */ }
    const topics = Array.isArray(p) ? p
      : Object.entries(((p || {}).topics) || {}).map(([id, t]) => Object.assign({id}, t));
    const meta = new Map((((m || {}).topics) || []).map((t) => [t.id, t]));
    /* Offline (APK) there is no server gate: the same first-two rule is
       applied here from the loaded order, so web and offline lock the same
       talks. Online the server already marked rows and stripped daily. */
    try {
      const openSet = (window.__offlineListenOpen && typeof window.__offlineListenOpen === 'object')
        ? new Set(Object.keys(window.__offlineListenOpen)) : null;
      if (openSet) {
        (((m || {}).conversations) || []).forEach((row) => {
          if (row && row.id && !openSet.has(row.id)) row.locked = true;
        });
      }
    } catch (e) { /* a failed hint must not break the catalog */ }
    const placed = new Map();
    (((m || {}).conversations) || []).forEach((row) => {
      let conv = convs.get(row.id);
      if (!conv) {
        /* A talk the server held back is still in the map, and a topic must
           not disappear with it: the whole shelf stays listed and the card
           says Premium. Only its dialogue is gone, so an empty stub is
           enough to draw it and to count it. */
        if (!row.locked) return;
        conv = { id: row.id, level: '', turns: [], setting: {},
                 title: { en: row.title_en || '', fa: row.title_fa || '' } };
      }
      if (!placed.has(row.topic)) placed.set(row.topic, []);
      placed.get(row.topic).push({row, conv});
    });
    order = topics
      .filter((t) => t && t.id && placed.has(t.id))
      .map((t) => {
        const talks = placed.get(t.id);
        const own = meta.get(t.id) || {};
        return {
          id: t.id,
          title: titleOf(t),
          meta: own,
          talks,
          image: own.image || 'brand/listen/topic-' + t.id + '.webp',
          band: levelOf(talks),
        };
      });
    map = m || {};
  }

  function stop() {
    token += 1;
    playing = false;
    line = -1;
    statusText = '';
    statusErr = false;
    if (typeof Player !== 'undefined' && Player.playing) Player.stop();
    else if (typeof Speech !== 'undefined') Speech.stop();
    if (parts) sync();
  }

  /* The shared bar's Stop ends a queued conversation too; keep the panel's
     button and transcript in step without treating line changes as stops. */
  document.addEventListener('fluentify:speech-stop', () => {
    if (startingQueue || !playing || !parts) return;
    token += 1;
    playing = false;
    statusText = line >= 0 ? 'Stopped at line ' + (line + 1) + '.' : '';
    statusErr = false;
    sync();
  });

  function back(label, fn) {
    const b = el('button', 'lc-back', '\u2190 ' + label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }

  function markHeard(id) {
    if (heard.has(id)) return;
    heard.add(id);
    remember();
  }

  const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/></svg>';
  /* The same seal the rest of the app uses (web/premium.css), so a locked
     topic or talk reads exactly like a locked Vocabulary domain. */
  const lockBadge = () => {
    const n = el('span', 'lockbadge');
    n.innerHTML = LOCK_SVG + '<span>Premium</span>';
    return n;
  };
  const openMarket = () => {
    try { if (typeof Premium !== 'undefined') Premium.openMarket('listen', 'tokens'); } catch (e) { /* no market here */ }
  };

  function paintHome() {
    stop();
    view = 'home';
    topicId = null;
    talkId = null;
    parts = null;
    turns = [];
    if (!box || !map) return;
    box.innerHTML = '';
    const root = el('div', 'lc');

    const tools = el('div', 'lc-tools');

    const bands = ['all', ...[...new Set(order.map((t) => t.band).filter(Boolean))]
      .flatMap((b) => b.split('–')).sort((a, b) => a.localeCompare(b, 'en'))];
    const uniqueBands = [...new Set(bands)];
    const chips = el('div', 'lc-filters');
    uniqueBands.forEach((b) => {
      const c = el('button', 'lc-filter' + (band === b ? ' on' : ''), b === 'all' ? 'All' : b);
      c.type = 'button';
      c.setAttribute('aria-pressed', band === b ? 'true' : 'false');
      c.onclick = () => {
        band = b;
        [...chips.children].forEach((x) => {
          const on = x === c;
          x.classList.toggle('on', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        paintGrid();
      };
      chips.appendChild(c);
    });
    /* The band filters stay where they were, at the start of the row. Only
       the search toggle moves: it sits alone at the right end. */
    tools.appendChild(chips);
    const searchBox = el('div', 'psearch lc-searchbox');
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.autocomplete = 'off';
    searchInput.setAttribute('aria-label', 'Search topics or conversations…');
    searchInput.placeholder = 'Search topics…';
    searchInput.addEventListener('input', () => search(searchInput.value));
    searchBox.appendChild(searchInput);
    tools.appendChild(searchBox);
    if (typeof Panels !== 'undefined' && Panels.wireSearch) Panels.wireSearch(searchBox);
    root.appendChild(tools);

    const gridHost = el('div', 'lc-grid-host');
    root.appendChild(gridHost);

    function matches(t) {
      if (band !== 'all' && t.talks.every((x) => x.conv.level !== band)) return false;
      if (!query) return true;
      const hay = [
        t.title.en, t.title.fa, t.meta.description_en, t.meta.description_fa,
        ...t.talks.map((x) => talkTitle(x.row, x.conv)),
        ...t.talks.map((x) => (x.conv.setting || {}).en || ''),
      ].join(' ').toLowerCase();
      return hay.includes(query);
    }

    repaintGrid = paintGrid;

    function paintGrid() {
      gridHost.innerHTML = '';
      const shown = order.filter(matches);
      if (!shown.length) {
        gridHost.appendChild(el('p', 'lc-empty', 'Nothing matches that search. ' +
          'Try a topic like “travel” or clear the filter.'));
        return;
      }
      const grid = el('div', 'lc-topics');
      shown.forEach((t) => {
        const n = t.talks.length;
        const done = t.talks.filter((x) => heard.has(x.conv.id)).length;
        const card = el('button', 'lc-topic');
        card.type = 'button';
        card.setAttribute('aria-label', t.title.en + ' — ' + plural(n, 'conversation', 'conversations'));
        const shot = el('span', 'lc-shot');
        shot.appendChild(img(t.image, t.meta.alt || t.title.en + ' scene', '', false));
        if (t.band) shot.appendChild(el('span', 'lc-badge', t.band));
        if (done) shot.appendChild(el('span', 'lc-done', '✓ ' + done));
        card.appendChild(shot);
        const body = el('span', 'lc-topic-body');
        body.appendChild(el('span', 'lc-topic-name', t.title.en));
        if (t.title.fa) body.appendChild(faLine(t.title.fa, 'lc-topic-fa'));
        if (t.meta.description_en) body.appendChild(el('span', 'lc-topic-desc', t.meta.description_en));
        body.appendChild(el('span', 'lc-count',
          plural(n, 'conversation', 'conversations') + (done ? ' · ' + done + ' listened' : '')));
        card.appendChild(body);
        /* Every topic is listed, whatever its state: a learner should see the
           whole catalog and only meet the seal where content is held back.
           A topic that is fully paid still opens the market instead of a
           page with nothing to press; a partly free one keeps its open talks
           and shows the seal beside its count. */
        const freeTalks = t.talks.filter((x) => x.row && !x.row.locked).length;
        const topicLocked = t.talks.length > 0 && freeTalks === 0;
        /* The seal belongs only to a topic with nothing to open. A topic
           that keeps some talks free carries no seal: its count line says
           how many, so the first topic of the shelf does not read as paid. */
        if (topicLocked) {
          card.classList.add('is-locked');
          card.dataset.locked = 'true';
          card.setAttribute('aria-label', (card.getAttribute('aria-label') || '') +
            ' — Premium');
          body.appendChild(lockBadge());
        } else if (freeTalks < t.talks.length) {
          body.appendChild(el('span', 'lc-count',
            freeTalks + ' of ' + t.talks.length + ' open free'));
        }
        card.onclick = () => (topicLocked ? openMarket() : paintTopic(t.id));
        grid.appendChild(card);
      });
      gridHost.appendChild(grid);
    }

    paintGrid();

    const alts = el('div', 'lc-alts');
    const bbc = el('button', 'lc-alt');
    bbc.type = 'button';
    const bbcCopy = el('span', 'lc-alt-copy');
    bbcCopy.append(
      el('b', '', 'BBC Learning English'),
      el('span', '', '6 Minute English — the full BBC catalog, audio and metadata kept as they were.'),
    );
    const bbcPlan = lessonPlan('bbc');
    const bbcLocked = !bbcPlan.all && bbcPlan.none;
    bbc.append(el('span', 'lc-alt-icon', '📻'), bbcCopy);
    if (bbcLocked) {
      bbc.classList.add('is-locked');
      bbc.dataset.locked = 'true';
      bbc.setAttribute('aria-label', 'BBC Learning English — Premium');
      bbc.appendChild(lockBadge());
      bbc.onclick = () => openMarket();
    } else {
      bbc.appendChild(el('span', 'lc-alt-go', '→'));
      bbc.onclick = () => { stop(); loadBBC(); };
    }
    alts.appendChild(bbc);

    const ee = el('button', 'lc-alt lc-alt-ee');
    ee.type = 'button';
    const eeCopy = el('span', 'lc-alt-copy');
    eeCopy.append(
      el('b', '', 'Effortless English'),
      el('span', '', 'Dr. A.J. Hoge · 7 Rules for Excellent English — audio lessons and PDF guides.'),
    );
    ee.append(el('span', 'lc-alt-icon', '🎓'), eeCopy, el('span', 'lc-alt-go', '→'));
    ee.onclick = () => { stop(); loadEffortless(); };
    alts.appendChild(ee);
    root.appendChild(alts);

    box.appendChild(root);
  }

  function paintTopic(id) {
    stop();
    const t = order.find((x) => x.id === id);
    if (!t) { paintHome(); return; }
    view = 'topic';
    topicId = id;
    talkId = null;
    parts = null;
    turns = [];
    box.innerHTML = '';
    const root = el('div', 'lc');
    root.appendChild(back('All conversations', paintHome));

    const head = el('div', 'lc-thead');
    const kicker = el('p', 'lc-kicker', 'Topic · ' + plural(t.talks.length, 'conversation', 'conversations'));
    head.appendChild(kicker);
    head.appendChild(el('h4', 'lc-h2', t.title.en));
    if (t.title.fa) head.appendChild(faLine(t.title.fa, 'lc-h2-fa'));
    if (t.meta.description_en) head.appendChild(el('p', 'lc-sub', t.meta.description_en));
    if (t.meta.description_fa) head.appendChild(faLine(t.meta.description_fa, 'lc-sub-fa'));
    if (t.band) {
      const chips = el('div', 'lc-topic-meta');
      chips.appendChild(el('span', 'lc-chip', t.band));
      chips.appendChild(el('span', 'lc-meta', plural(t.talks.length, 'dialogue', 'dialogues')));
      head.appendChild(chips);
    }
    root.appendChild(head);

    const list = el('div', 'lc-list');
    t.talks.forEach(({row, conv}) => {
      const card = el('button', 'lc-card');
      card.type = 'button';
      const title = talkTitle(row, conv);
      const setting = (conv.setting || {}).en || '';
      card.setAttribute('aria-label', 'Listen: ' + title + (setting ? '. ' + setting : ''));
      card.appendChild(img(talkImage(row), row.alt || title + ' scene', '', false));
      const body = el('span', 'lc-card-body');
      body.appendChild(el('span', 'lc-card-title', title));
      if (row.title_fa) body.appendChild(faLine(row.title_fa, 'lc-card-title-fa'));
      if (setting) body.appendChild(el('span', 'lc-card-desc', setting));
      const meta = el('span', 'lc-card-meta');
      if (conv.level) meta.appendChild(el('span', 'lc-chip', conv.level));
      const n = lineCount(conv);
      if (n) meta.appendChild(el('span', 'lc-meta', plural(n, 'line', 'lines')));
      if (heard.has(conv.id)) meta.appendChild(el('span', 'lc-heard', '✓ listened'));
      body.appendChild(meta);
      body.appendChild(el('span', 'lc-card-go', 'Listen →'));
      card.appendChild(body);
      if (row.locked) {
        card.classList.add('is-locked');
        card.dataset.locked = 'true';
        card.setAttribute('aria-label', (card.getAttribute('aria-label') || '') + ' — Premium');
        card.appendChild(lockBadge());
        card.onclick = () => openMarket();
      } else {
        card.onclick = () => paintTalk(conv.id);
      }
      list.appendChild(card);
    });
    root.appendChild(list);
    box.appendChild(root);
  }

  function paintTalk(id) {
    stop();
    const row = (map.conversations || []).find((r) => r.id === id);
    if (row && row.locked) { openMarket(); paintTopic(topicId || row.topic); return; }
    const c = convs.get(id);
    if (!row || !c) { paintHome(); return; }
    const t = order.find((x) => x.id === (topicId || row.topic));
    if (!t) { paintHome(); return; }
    view = 'talk';
    topicId = t.id;
    talkId = id;
    line = -1;
    playing = false;
    statusText = '';
    statusErr = false;
    turns = Array.isArray(c.turns) ? c.turns.filter((x) => x && x.en) : [];
    talkName = talkTitle(row, c);
    box.innerHTML = '';
    const root = el('div', 'lc');
    root.appendChild(back(t.title.en, () => paintTopic(t.id)));

    const stage = el('section', 'lc-stage');
    stage.appendChild(img(talkImage(row), row.alt || talkTitle(row, c) + ' scene', 'lc-stage-art', true));
    const sbody = el('div', 'lc-stage-body');
    sbody.appendChild(el('p', 'lc-kicker', t.title.en + (c.level ? ' · ' + c.level : '')));
    sbody.appendChild(el('h4', 'lc-h1', talkTitle(row, c)));
    if (row.title_fa) sbody.appendChild(faLine(row.title_fa, 'lc-h1-fa'));
    if ((c.setting || {}).en) sbody.appendChild(el('p', 'lc-sub', c.setting.en));
    if ((c.setting || {}).fa) sbody.appendChild(faLine(c.setting.fa, 'lc-sub-fa'));
    const speakers = speakersOf(c);
    if (speakers.length) {
      const who = el('p', 'lc-speakers');
      speakers.forEach((name) => {
        const chip = el('span', 'lc-speaker');
        chip.append(el('i', '', initials(name)), el('span', '', name));
        who.appendChild(chip);
      });
      sbody.appendChild(who);
    }
    stage.appendChild(sbody);
    root.appendChild(stage);

    const player = el('section', 'lc-playcard');
    player.setAttribute('aria-label', 'Conversation playback');
    const controls = el('div', 'lc-controls lc-launch');
    const play = el('button', 'lc-play');
    play.type = 'button';
    play.title = 'Play or pause — پخش یا مکث';
    play.innerHTML = '<span class="lc-ico">▶</span><span class="lc-play-label">Play conversation</span>';
    controls.appendChild(play);
    controls.appendChild(el('span', 'lc-hint',
      'Plays in the voice bar above · speed and line controls there'));

    const speedRow = el('div', 'lc-controls lc-speedrow');
    const transBtn = el('button', 'lc-btn lc-trans', 'Hide transcript');
    transBtn.type = 'button';
    transBtn.setAttribute('aria-expanded', 'true');
    transBtn.onclick = () => {
      showTrans = !showTrans;
      remember();
      sync();
    };
    const faBtn = el('button', 'lc-btn lc-fa', 'فارسی');
    faBtn.type = 'button';
    faBtn.title = 'Show or hide the Persian translation';
    faBtn.onclick = () => {
      showFa = !showFa;
      remember();
      sync();
    };
    speedRow.append(transBtn, faBtn);

    const status = el('p', 'lc-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    player.append(controls, speedRow, status);
    root.appendChild(player);

    if (Array.isArray(c.key) && c.key.length) {
      const keys = el('section', 'lc-keys');
      keys.appendChild(el('h5', 'lc-h3', 'Key phrases'));
      keys.appendChild(el('p', 'lc-note', 'Tap a phrase to hear it on its own.'));
      const kgrid = el('div', 'lc-keygrid');
      c.key.forEach((k) => {
        if (!k || !k.en) return;
        const b = el('button', 'lc-key');
        b.type = 'button';
        b.setAttribute('aria-label', 'Hear the phrase: ' + k.en);
        b.append(el('span', 'lc-key-en', '🔊 ' + k.en));
        if (k.fa) b.appendChild(faLine(k.fa, 'lc-key-fa'));
        b.onclick = () => {
          pauseTalk();
          statusText = '';
          statusErr = false;
          sync();
          if (typeof Player !== 'undefined' && Player.speak) {
            Player.speak(k.en, null, {rate, kind: 'Phrase', title: k.en});
          } else {
            Speech.speak(k.en, null, {rate});
          }
        };
        kgrid.appendChild(b);
      });
      keys.appendChild(kgrid);
      root.appendChild(keys);
    }

    if (Array.isArray(c.notes) && c.notes.length) {
      const notes = el('details', 'lc-notes');
      notes.appendChild(el('summary', '', 'Language notes'));
      const ul = el('ul', 'lc-notelist');
      c.notes.forEach((n) => {
        if (!n || !n.en) return;
        const li = el('li', '');
        li.appendChild(el('span', '', n.en));
        if (n.fa) li.appendChild(faLine(n.fa, 'lc-note-fa'));
        ul.appendChild(li);
      });
      notes.appendChild(ul);
      root.appendChild(notes);
    }

    const trans = el('div', 'lc-transcript');
    trans.setAttribute('aria-label', 'Transcript');
    const rows = [];
    turns.forEach((turn, i) => {
      const r = el('button', 'lc-turn');
      r.type = 'button';
      r.dataset.spk = String(Math.max(0, speakers.indexOf(turn.who)) % 4);
      r.setAttribute('aria-label', 'Line ' + (i + 1) + (turn.who ? ', ' + turn.who : ''));
      const av = el('span', 'lc-av', initials(turn.who));
      av.setAttribute('aria-hidden', 'true');
      const text = el('span', 'lc-line');
      const top = el('span', 'lc-turn-top');
      top.appendChild(el('span', 'lc-who', turn.who || 'Speaker'));
      top.appendChild(el('span', 'lc-num', String(i + 1)));
      text.appendChild(top);
      text.appendChild(el('span', 'lc-en', turn.en || ''));
      if (turn.fa) text.appendChild(faLine(turn.fa, 'lc-turn-fa'));
      r.append(av, text);
      r.onclick = () => {
        if (playing && line === i) {
          if (typeof Player !== 'undefined' && Player.playing) Player.toggle();
          return;
        }
        playFrom(i);
      };
      trans.appendChild(r);
      rows.push(r);
    });
    root.appendChild(trans);
    box.appendChild(root);

    parts = {play, status, transBtn, faBtn, trans, rows,
             label: play.querySelector('.lc-play-label'), icon: play.querySelector('.lc-ico')};

    play.onclick = () => {
      if (playing) {
        if (typeof Player !== 'undefined' && Player.playing) Player.toggle();
        else { playing = false; sync(); }
        return;
      }
      playFrom(line < 0 ? 0 : line);
    };
    sync();
  }

  function playFrom(i) {
    if (!parts || !turns.length) return;
    if (i < 0) i = 0;
    if (i >= turns.length) i = turns.length - 1;
    if (!turns[i] || !turns[i].en) return;
    const my = ++token;
    line = i;
    playing = true;
    statusText = '';
    statusErr = false;
    sync();
    const items = turns.map((t, k) => ({
      text: t.en,
      title: 'Line ' + (k + 1) + (t.who ? ' · ' + t.who : ''),
      kind: 'Conversation',
    }));
    let reached = false;
    startingQueue = true;
    const ok = (typeof Player !== 'undefined' && Player.playList)
      ? Player.playList(items, {
          start: i,
          rate,
          title: talkName || 'Conversation',
          kind: 'Conversation',
          onLine: (idx) => {
            if (my !== token) return;
            reached = true;
            line = idx;
            playing = true;
            statusText = '';
            statusErr = false;
            sync();
          },
          onEnd: () => {
            if (my !== token) return;
            playing = false;
            if (!reached) {
              statusText = 'No speech engine is available on this device. The transcript is still here to read.';
              statusErr = true;
            } else if (line >= turns.length - 1) {
              markHeard(talkId);
              statusText = 'Finished — play again or tap any line.';
            } else {
              statusText = '';
            }
            sync();
          },
        })
      : false;
    startingQueue = false;
    if (ok === false) {
      playing = false;
      statusText = 'No speech engine is available on this device. The transcript is still here to read.';
      statusErr = true;
      sync();
    }
  }

  function pauseTalk() {
    if (!parts) return;
    token += 1;
    const was = playing;
    playing = false;
    if (typeof Player !== 'undefined' && Player.playing) Player.stop();
    else if (typeof Speech !== 'undefined') Speech.stop();
    statusText = was && line >= 0 ? 'Stopped at line ' + (line + 1) + '.' : '';
    statusErr = false;
    sync();
  }

  function sync() {
    if (!parts || !map) return;
    const p = parts;
    p.label.textContent = playing ? 'Pause' : (line >= 0 ? 'Resume' : 'Play conversation');
    p.icon.textContent = playing ? '❚❚' : '▶';
    p.play.setAttribute('aria-pressed', playing ? 'true' : 'false');
    p.status.textContent = statusText;
    p.status.classList.toggle('err', !!statusErr);
    p.trans.hidden = !showTrans;
    p.trans.classList.toggle('nofa', !showFa);
    p.trans.classList.toggle('playing', playing);
    p.transBtn.textContent = showTrans ? 'Hide transcript' : 'Show transcript';
    p.transBtn.setAttribute('aria-expanded', showTrans ? 'true' : 'false');
    p.faBtn.classList.toggle('on', showFa);
    p.faBtn.setAttribute('aria-pressed', showFa ? 'true' : 'false');
    p.rows.forEach((r, i) => {
      const on = i === line;
      r.classList.toggle('on', on);
      if (on) r.setAttribute('aria-current', 'true');
      else r.removeAttribute('aria-current');
    });
    /* Keep the active line visible inside the transcript only. scrollIntoView
       also moves ancestor scrollers, which pulled the whole page and panel to
       the top on every spoken line. */
    if (playing && line >= 0 && p.rows[line] && !p.trans.hidden) {
      const row = p.rows[line];
      const box = p.trans;
      const boxRect = box.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      const rowTop = rowRect.top - boxRect.top + box.scrollTop;
      const rowBottom = rowTop + rowRect.height;
      if (rowTop < box.scrollTop) {
        box.scrollTop = Math.max(0, rowTop - 6);
      } else if (rowBottom > box.scrollTop + box.clientHeight) {
        box.scrollTop = rowBottom - box.clientHeight + 6;
      }
    }
  }

  /* The magnifier under the Listen banner writes here. A search always ends
     on the catalog, because a conversation page has nothing to filter and the
     learner came to the panel to find one. */
  function search(value) {
    query = String(value || '').trim().toLowerCase();
    if (!map) return;
    if (view === 'home' && repaintGrid) repaintGrid();
    else paintHome();
  }

  async function open() {
    box = document.getElementById('llevels');
    if (!box) return;
    /* No header search in Listen: the toggle sits under the banner in the
       tools row (paintHome), like the banners of the other sections put
       their picture first and the controls after it. */
    if (map) {
      // Re-entering from BBC leaves its DOM in this box while the Listen view
      // is still "home"; only a real .lc tree is a painted home.
      if (view === 'home' && !box.querySelector('.lc')) paintHome();
      return;
    }
    box.innerHTML = '<div class="lc-loading">Loading conversations…</div>';
    try {
      await load();
    } catch (e) {
      console.warn('listen conversations:', e);
      box.innerHTML = '';
      box.appendChild(el('p', 'lc-note', 'The conversation catalog could not be read. ' +
        'BBC audio is still available.'));
      return;
    }
    paintHome();
  }

  function closed() {
    stop();
    view = 'home';
    query = '';
    repaintGrid = null;
    const boxEl = document.querySelector('#lpanel .psearch');
    if (boxEl) {
      const input = boxEl.querySelector('input');
      if (input) input.value = '';
      boxEl.classList.remove('open');
      boxEl.querySelector('.pstoggle')?.setAttribute('aria-expanded', 'false');
    }
    topicId = null;
    talkId = null;
    parts = null;
    turns = [];
    if (map && boxEl) paintHome();
  }

  return {open, closed, stop, paintHome, paintTopic, paintTalk,
          view: () => view, search};
})();

/* Closing the section, switching to another one, or the Escape key already
   stops Speech in the panel shell; this also clears the player state so a
   reopened section cannot show a stale line as playing. */
Panels.onClose('lpanel', () => Listen.closed());

async function loadListening() {
  await Listen.open();
}

/* ---------- Effortless English · Dr. A.J. Hoge ----------------------------
   The seven rules from the Effortless English folder on the media bucket.
   Each card carries the original lesson audio and PDF plus a short guide in
   English and Persian, inside the same panel chrome as Conversations and BBC.
   Audio plays through the shared Player, so one bar controls everything. */
const EE_BASE = 'https://s3.ir-central1.arvanstorage.ir/fluentify-bbc/Effortless%20English/';
const EE_KEY = 'fluentify.effortless.v1';
const EE_FILES = (n) => n === 7
  ? 'Rule%207%20To%20Learn%20English%20Fast'
  : 'Rule%20' + n;
const EE_RULES = [
  {
    n: 1,
    title: 'Always study and review phrases',
    fa: 'همیشه عبارت‌ها را یاد بگیر و مرور کن',
    summary: 'Learn whole phrases, not single words. A phrase carries the meaning, the grammar and the sound together.',
    summaryFa: 'عبارت کامل را یاد بگیر، نه کلمهٔ تنها. عبارت، معنا، گرامر و صدا را با هم به تو می‌دهد.',
    points: [
      {en: 'When you find a new word, write the whole sentence or phrase around it.', fa: 'وقتی کلمهٔ تازه‌ای پیدا کردی، جمله یا عبارتِ کاملِ دور آن را بنویس.'},
      {en: 'Review the phrases out loud. Your brain keeps the chunk, not the word.', fa: 'عبارت‌ها را با صدای بلند مرور کن. مغزت دستهٔ معنا را نگه می‌دارد، نه کلمه را.'},
      {en: 'Phrases give you grammar for free.', fa: 'عبارت‌ها گرامر را رایگان به تو می‌دهند.'},
    ],
    practice: 'Next time you meet a new word, write it in a phrase: “heavy rain”, not “heavy”.',
    practiceFa: 'دفعهٔ بعد که کلمهٔ تازه‌ای دیدی، آن را در یک عبارت بنویس: «heavy rain»، نه فقط «heavy».',
  },
  {
    n: 2,
    title: 'Never study grammar rules',
    fa: 'قوانین گرامر را مطالعه نکن',
    summary: 'Stop memorizing rules. Listen to correct English and let your brain find the pattern.',
    summaryFa: 'حفظ کردن قانون‌ها را کنار بگذار. به انگلیسیِ درست گوش کن تا مغزت الگو را پیدا کند.',
    points: [
      {en: 'Grammar rules make you think about English while you speak.', fa: 'قوانین گرامر باعث می‌شوند هنگام حرف زدن به انگلیسی فکر کنی.'},
      {en: 'You learn grammar naturally by hearing many correct sentences.', fa: 'گرامر را با شنیدن جمله‌های درستِ زیاد، طبیعی یاد می‌گیری.'},
      {en: 'The goal is to speak automatically, without translating.', fa: 'هدف این است که خودکار حرف بزنی، بدون ترجمه کردن.'},
    ],
    practice: 'Instead of solving a tense exercise, listen to one short story and repeat its sentences.',
    practiceFa: 'به جای حل تمرین زمان‌ها، یک داستان کوتاه گوش کن و جمله‌هایش را تکرار کن.',
  },
  {
    n: 3,
    title: 'Learn with your ears, not your eyes',
    fa: 'با گوش یاد بگیر، نه با چشم',
    summary: 'The most important rule. Listen to understandable English every day, even when you understand only a little.',
    summaryFa: 'مهم‌ترین قانون. هر روز به انگلیسیِ قابل‌فهم گوش کن، حتی اگر فقط کمی می‌فهمی.',
    points: [
      {en: 'Listening builds speaking. Reading textbooks does not.', fa: 'شنیدن، مهارت حرف زدن را می‌سازد. خواندن کتاب درسی این کار را نمی‌کند.'},
      {en: 'Use audio, stories and real voices as your main teacher.', fa: 'صدا، داستان و صدای واقعی را معلم اصلی خودت قرار بده.'},
      {en: 'A little every day beats a lot once a week.', fa: 'کمی هر روز، از زیادِ یک بار در هفته بهتر است.'},
    ],
    practice: 'Listen for 20–30 minutes today. Replay one lesson until it feels easy.',
    practiceFa: 'امروز ۲۰ تا ۳۰ دقیقه گوش کن. یک درس را آن‌قدر تکرار کن تا آسان به نظر برسد.',
  },
  {
    n: 4,
    title: 'Learn deeply',
    fa: 'عمیق یاد بگیر',
    summary: 'Repetition, not speed, makes English automatic. Stay with one lesson until it lives in you.',
    summaryFa: 'تکرار، نه سرعت، انگلیسی را خودکار می‌کند. با یک درس بمان تا در وجودت جا بیفتد.',
    points: [
      {en: 'Listen to the same lesson many times over many days.', fa: 'یک درس را در روزهای زیاد، بارها و بارها گوش کن.'},
      {en: 'Do not rush to new material. Depth beats variety.', fa: 'برای محتوای تازه عجله نکن. عمق از تنوع مهم‌تر است.'},
      {en: 'Deep learning moves English from memory to reflex.', fa: 'یادگیری عمیق، انگلیسی را از حافظه به واکنش خودکار می‌رساند.'},
    ],
    practice: 'Choose one rule audio and listen to it for a week before you move on.',
    practiceFa: 'یک فایل صوتی از قانون‌ها را انتخاب کن و یک هفته گوش بده، بعد سراغ بعدی برو.',
  },
  {
    n: 5,
    title: 'Use point of view stories',
    fa: 'از داستان‌های «دیدگاه» استفاده کن',
    summary: 'Hear the same story in different tenses. You learn grammar from meaning, not from rules.',
    summaryFa: 'یک داستان را در زمان‌های مختلف بشنو. گرامر را از معنا یاد می‌گیری، نه از قانون.',
    points: [
      {en: 'The same story is told in the present, the past and the future.', fa: 'همان داستان در زمان حال، گذشته و آینده تعریف می‌شود.'},
      {en: 'Notice how the meaning changes when the grammar changes.', fa: 'ببین وقتی گرامر عوض می‌شود، معنا چطور تغییر می‌کند.'},
      {en: 'Your ear learns the pattern before your brain names it.', fa: 'گوشت الگو را قبل از اینکه مغزت اسمش را بگذارد یاد می‌گیرد.'},
    ],
    practice: 'Tell a small story about today. Then tell the same story about yesterday.',
    practiceFa: 'یک داستان کوچک دربارهٔ امروز تعریف کن. بعد همان داستان را دربارهٔ دیروز بگو.',
  },
  {
    n: 6,
    title: 'Use only real English materials',
    fa: 'فقط از انگلیسیِ واقعی استفاده کن',
    summary: 'Use English made for native speakers: podcasts, audiobooks, movies, articles and real conversations.',
    summaryFa: 'از انگلیسی‌ای استفاده کن که برای خودِ انگلیسی‌زبان‌ها ساخته شده: پادکست، کتاب صوتی، فیلم، مقاله و گفت‌وگوی واقعی.',
    points: [
      {en: 'Put away textbooks and artificial classroom dialogues.', fa: 'کتاب‌های درسی و دیالوگ‌های مصنوعی کلاس را کنار بگذار.'},
      {en: 'Choose material you actually enjoy.', fa: 'محتوایی را انتخاب کن که واقعاً از آن لذت می‌بری.'},
      {en: 'Start with real audio you can mostly follow.', fa: 'با صدای واقعی‌ای شروع کن که بیشترش را می‌فهمی.'},
    ],
    practice: 'Pick a podcast or short video you like. Listen to one short part again and again.',
    practiceFa: 'یک پادکست یا ویدئوی کوتاه که دوست داری انتخاب کن. یک بخش کوتاه از آن را چند بار گوش کن.',
  },
  {
    n: 7,
    title: 'Use listen-and-answer mini-stories',
    fa: 'از داستان‌های کوتاهِ «بشنو و پاسخ بده» استفاده کن',
    summary: 'Answer questions while you listen. Fast answers teach your mouth to speak without thinking.',
    summaryFa: 'هنگام گوش دادن به سؤال‌ها پاسخ بده. پاسخ سریع به دهانت یاد می‌دهد بدون فکر حرف بزند.',
    points: [
      {en: 'Mini-stories are told as questions, not as a lecture.', fa: 'داستان‌های کوتاه به شکل سؤال گفته می‌شوند، نه سخنرانی.'},
      {en: 'Answer out loud, quickly, even with one word.', fa: 'با صدای بلند و سریع جواب بده، حتی با یک کلمه.'},
      {en: 'Repeat until the answers come out automatically.', fa: 'آن‌قدر تکرار کن تا پاسخ‌ها خودکار بیرون بیایند.'},
    ],
    practice: 'Ask yourself questions about a short story and answer in one or two words, out loud.',
    practiceFa: 'از خودت دربارهٔ یک داستان کوتاه سؤال بپرس و با صدای بلند در یک یا دو کلمه جواب بده.',
  },
];
EE_RULES.forEach((rule) => {
  rule.audio = EE_BASE + EE_FILES(rule.n) + '.mp3';
  rule.pdf = EE_BASE + EE_FILES(rule.n) + '.pdf';
});
let eeDone = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(EE_KEY) || '[]');
  if (Array.isArray(saved)) saved.forEach((n) => {
    n = Number(n);
    if (n >= 1 && n <= EE_RULES.length) eeDone.add(n);
  });
} catch (e) { /* private mode: progress still works for this visit */ }
const eeRemember = () => {
  try { localStorage.setItem(EE_KEY, JSON.stringify([...eeDone].sort((a, b) => a - b))); } catch (e) { /* private mode */ }
};

function loadEffortless() {
  const box = document.getElementById('llevels');
  if (!box) return;
  const el2 = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const fa2 = (text, cls) => {
    const n = el2('span', cls, text);
    n.lang = 'fa';
    n.dir = 'rtl';
    return n;
  };
  const en2 = (tag, cls, text) => {
    const n = el2(tag, cls, text);
    n.lang = 'en';
    n.dir = 'ltr';
    return n;
  };

  box.innerHTML = '';
  const wrap = el2('div', 'ee');

  const backBtn = el2('button', 'lc-back', '\u2190 Conversations');
  backBtn.type = 'button';
  backBtn.onclick = () => {
    if (typeof Player !== 'undefined' && Player.playing) Player.stop();
    loadListening();
  };
  wrap.appendChild(backBtn);

  const hero = el2('section', 'ee-hero');
  const heroTop = el2('div', 'ee-hero-top');
  heroTop.append(el2('span', 'ee-chip', '7 Rules'), el2('span', 'ee-kicker', 'Dr. A.J. Hoge · Effortless English'));
  hero.appendChild(heroTop);
  hero.appendChild(en2('h2', 'ee-hero-title', '7 Rules for Excellent English'));
  hero.appendChild(fa2('۷ قانون برای انگلیسیِ بی‌دردسر', 'ee-hero-fa'));
  hero.appendChild(en2('p', 'ee-hero-lead', 'Listen first. Read after. Repeat every day — the Effortless English system in seven short lessons.'));
  const stats = el2('div', 'ee-stats');
  [['7', 'audio lessons'], ['7', 'PDF guides'], ['7', 'simple rules']].forEach(([n, label]) => {
    const s = el2('span', 'ee-stat');
    s.append(el2('b', '', n), el2('span', '', label));
    stats.appendChild(s);
  });
  hero.appendChild(stats);

  const prog = el2('div', 'ee-progress');
  const progTop = el2('div', 'ee-progress-top');
  progTop.append(el2('span', 'ee-progress-label', 'Your progress'), el2('b', 'ee-progress-count', '0 of 7 listened'));
  const track = el2('div', 'ee-track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', 'Effortless English progress');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', String(EE_RULES.length));
  const fill = el2('i', 'ee-fill');
  track.appendChild(fill);
  prog.append(progTop, track);
  hero.appendChild(prog);
  wrap.appendChild(hero);

  const rulesHost = el2('div', 'ee-rules');
  const cards = [];

  const paintDone = () => {
    const done = cards.filter((c) => eeDone.has(c.n)).length;
    fill.style.width = (done / EE_RULES.length * 100).toFixed(1) + '%';
    const countEl = hero.querySelector('.ee-progress-count');
    if (countEl) countEl.textContent = done + ' of ' + EE_RULES.length + ' listened';
    track.setAttribute('aria-valuenow', String(done));
    cards.forEach((c) => {
      const on = eeDone.has(c.n);
      c.card.classList.toggle('is-done', on);
      c.check.classList.toggle('on', on);
      c.check.textContent = on ? '✓ Listened' : 'Mark done';
      c.check.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  };
  const setDone = (n, on) => {
    if (on) eeDone.add(n); else eeDone.delete(n);
    eeRemember();
    paintDone();
  };

  EE_RULES.forEach((rule) => {
    const card = el2('article', 'ee-rule');
    card.dataset.rule = String(rule.n);

    const top = el2('div', 'ee-top');
    const num = el2('span', 'ee-num', String(rule.n).padStart(2, '0'));
    num.setAttribute('aria-hidden', 'true');
    const heading = el2('div', 'ee-heading');
    heading.append(
      en2('h3', 'ee-title', rule.title),
      fa2(rule.fa, 'ee-title-fa'),
      en2('p', 'ee-summary', rule.summary),
      fa2(rule.summaryFa, 'ee-summary-fa'),
    );
    top.append(num, heading);
    card.appendChild(top);

    const actions = el2('div', 'ee-actions');
    const play = el2('button', 'ee-play');
    play.type = 'button';
    play.setAttribute('aria-label', 'Play Rule ' + rule.n + ': ' + rule.title);
    const ico = el2('span', 'ee-play-ico', '▶');
    const lab = el2('span', 'ee-play-label', 'Play lesson');
    play.append(ico, lab);
    const owner = (on) => {
      play.classList.toggle('on', !!on);
      play.setAttribute('aria-pressed', on ? 'true' : 'false');
      ico.textContent = on ? '❚❚' : '▶';
      lab.textContent = on ? 'Pause' : 'Play lesson';
      card.classList.toggle('is-active', !!on);
    };
    play.onclick = () => {
      if (typeof Player === 'undefined' || !Player.clip) {
        toast('The audio player is not ready on this page.', 2600);
        return;
      }
      if (Player.currentSrc === rule.audio && Player.playing) {
        Player.toggle();
        return;
      }
      Player.clip(rule.audio, rule.title, owner, {
        kind: 'Effortless English',
        onEnd: () => setDone(rule.n, true),
      });
    };

    const guide = el2('button', 'ee-btn ee-guide', 'Show guide');
    guide.type = 'button';
    guide.setAttribute('aria-expanded', 'false');

    const pdf = el2('a', 'ee-btn ee-pdf', 'PDF ↗');
    pdf.href = rule.pdf;
    pdf.target = '_blank';
    pdf.rel = 'noopener';
    pdf.setAttribute('aria-label', 'Open the PDF guide for Rule ' + rule.n + ' in a new tab');

    const check = el2('button', 'ee-btn ee-check', 'Mark done');
    check.type = 'button';
    check.setAttribute('aria-pressed', 'false');
    check.onclick = () => setDone(rule.n, !eeDone.has(rule.n));

    actions.append(play, guide, pdf, check);
    card.appendChild(actions);

    const body = el2('div', 'ee-body');
    body.hidden = true;
    const points = el2('ul', 'ee-points');
    rule.points.forEach((p) => {
      const li = el2('li', 'ee-point');
      li.append(en2('span', 'ee-point-en', p.en), fa2(p.fa, 'ee-point-fa'));
      points.appendChild(li);
    });
    body.appendChild(points);
    const practice = el2('div', 'ee-practice');
    practice.append(
      el2('span', 'ee-practice-k', 'Try it today'),
      en2('p', 'ee-practice-en', rule.practice),
      fa2(rule.practiceFa, 'ee-practice-fa'),
    );
    body.appendChild(practice);
    card.appendChild(body);

    guide.onclick = () => {
      const opening = body.hidden;
      body.hidden = !opening;
      guide.textContent = opening ? 'Hide guide' : 'Show guide';
      guide.setAttribute('aria-expanded', opening ? 'true' : 'false');
      card.classList.toggle('is-open', opening);
    };

    cards.push({n: rule.n, card, check});
    rulesHost.appendChild(card);
  });

  wrap.appendChild(rulesHost);
  box.appendChild(wrap);
  paintDone();
}

/* ---------- BBC 6 Minute English ----------
   An audio catalog: the mirrored clips and the episode links are what this
   section offers. The transcript PDFs are not shown at all - BBC's download
   links are unreliable from a WebView and several have been retired, so a
   "Transcript" control that opens a dead PDF is worse than no control.

   Each episode is graded A2→C1 by tools/fetch_bbc_6min.py, which reads the
   official transcript and blends vocabulary stretch, the share of B2+ words,
   sentence length, clause density and speaking rate. The grade still comes
   from the transcript, so the band is what you actually hear, not the topic;
   the transcript is simply not surfaced as a download. */
let bbcDocCache = null;
/* The graded catalog, cached. It is about a megabyte, and the boot warms it
   so the first tap on the Listen tab is not the thing that discovers it. */
async function bbcDoc() {
  bbcDocCache ||= loadJSON('bbc');
  return bbcDocCache;
}

async function loadBBC() {
  const box = document.getElementById('llevels');
  if (!box) return;
  try {
    const doc = await bbcDoc();
    // Audio first, and only audio. An episode with no stream has nothing this
    // section can play, and its transcript link is exactly the dead PDF the
    // section no longer offers - so it is not listed at all.
    const all = doc.episodes || [];
    try {
      const plan = lessonPlan('bbc');
      all.forEach((e, i) => {
        if (!e) return;
        const locked = !plan.all && (plan.none || i >= plan.n);
        if (locked) { e.locked = true; e.audio = null; }
        else if (plan.all) { delete e.locked; }
      });
    } catch (e) {}
    try { if (window.__offlineBbcLocked && typeof Premium !== 'undefined' && !Premium.isPremium()) all.forEach((e) => { e.locked = true; e.audio = null; }); } catch (e) {}
    const episodes = all.filter((e) => e.audio || e.locked);
    if (!episodes.length) return;

    const wrap = document.createElement('div');
    wrap.className = 'bbc';

    const head = document.createElement('div');
    head.className = 'bbc-head';
    const badge = document.createElement('button');
    badge.className = 'bbc-back';
    badge.textContent = '🎧  Conversations';
    badge.title = 'Back to conversation listening';
    badge.onclick = () => loadListening();
    head.appendChild(badge);

    wrap.appendChild(head);

    // Level filter. Episodes without a grade get their own tab rather than
    // being silently lumped into "All" as if they were A2.
    const levels = [...new Set(episodes.map((e) => e.level).filter(Boolean))].sort();
    const ungraded = episodes.filter((e) => !e.level).length;
    const bar = document.createElement('div');
    bar.className = 'bbc-tabs';
    let current = 'all';
    const list = document.createElement('div');
    list.className = 'bbc-list';

    /* 1126 episodes is too many to render at once, and a hard cap with no
       way past it is worse than a slow one: "Showing 80 of 1126" with no
       button just tells the user the rest is unreachable. So it pages - 80 at
       a time, more on request, and the count stays honest throughout. */
    const PAGE = 80;
    let shown = PAGE;
    const matching = () => episodes
      // an ungraded episode has level === null, not '?', so normalize
      // before comparing or the "Not graded" tab comes back empty
      .filter((e) => current === 'all' || (e.level || '?') === current);

    const paint = () => {
      list.innerHTML = '';
      const all = matching();
      const rows = all.slice(0, shown);
      if (!rows.length) {
        const empty = document.createElement('div');
        empty.className = 'bbc-empty';
        empty.textContent = 'Nothing at this level yet.';
        list.appendChild(empty);
        return;
      }
      for (const ep of rows) {
        const card = document.createElement('div');
        card.className = 'bbc-row' + (ep.locked ? ' is-locked' : '');
        if (ep.locked) card.dataset.locked = 'true';

        const head2 = document.createElement('div');
        head2.className = 'bbc-row-head';
        const lvl = document.createElement('span');
        lvl.className = 'bbc-lvl lvl-' + (ep.level || 'none');
        lvl.textContent = ep.level || '–';
        if (!ep.level) lvl.title = 'Not graded yet';
        const title = document.createElement('span');
        title.className = 'bbc-title';
        title.textContent = ep.title;
        head2.append(lvl, title);
        if (ep.locked) {
          const lk = document.createElement('span');
          lk.className = 'lockbadge';
          lk.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/></svg><span>Premium</span>';
          card.setAttribute('aria-label', (ep.title || 'BBC episode') + ' — Premium');
          head2.appendChild(lk);
        }
        card.appendChild(head2);

        if (ep.blurb) {
          const blurb = document.createElement('div');
          blurb.className = 'bbc-blurb';
          blurb.textContent = ep.blurb;
          card.appendChild(blurb);
        }

        const meta = document.createElement('div');
        meta.className = 'bbc-meta';
        const bits = [];
        if (ep.year) bits.push(ep.year);
        if (ep.duration) bits.push(Math.round(ep.duration / 60) + ' min');
        const st = ep.stats || {};
        if (!ep.level) bits.push('not graded yet');
        if (st.avg_sentence) bits.push('sentences ~' + st.avg_sentence + ' words');
        if (st.challenge_pct != null) bits.push(st.challenge_pct + '% B2+');
        if (st.c1c2_pct) bits.push(st.c1c2_pct + '% C1');
        meta.textContent = bits.join(' · ');
        card.appendChild(meta);

        const bar2 = document.createElement('div');
        bar2.className = 'bbc-actions';
        if (ep.locked) {
          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'bbc-play';
          /* One language on the button: a mixed Latin/Persian run broke at
             the button's edge and read as a cut-off word. The card's seal
             already names Premium; this says what pressing it does. */
          openBtn.textContent = 'Unlock with Premium';
          openBtn.onclick = () => { try { if (typeof Premium !== 'undefined') Premium.openMarket('bbc', 'tokens'); } catch (e) {} };
          bar2.appendChild(openBtn);
          card.appendChild(bar2);
          list.appendChild(card);
          continue;
        }

        const play = document.createElement('button');
        play.className = 'bbc-play';
        play.textContent = '▶  Play';
        const label = (on) => {
          play.textContent = on ? '❚❚  Pause' : '▶  Play';
          play.classList.toggle('on', !!on);
        };
        // The bar under the header owns the audio; the card only says where
        // to start it and mirrors what came back, so a six-minute episode can
        // be paused or stopped from anywhere without hunting for its card.
        play.onclick = () => {
          // Pressing the card that is already playing pauses or resumes it,
          // exactly as the bar does. Treating any playing clip as "stop"
          // meant the button said Play while pressing it wound up the audio.
          if (Player.currentSrc === ep.audio) { Player.toggle(); return; }
          Player.clip(ep.audio, ep.title || ep.url, label, {kind: 'Listening · BBC'});
        };
        bar2.appendChild(play);

        const page = document.createElement('a');
        page.className = 'bbc-link';
        page.href = ep.url;
        page.target = '_blank';
        page.rel = 'noopener noreferrer';
        page.textContent = 'Episode';
        bar2.appendChild(page);

        if (ep.worksheet_url) {
          const ws = document.createElement('a');
          ws.className = 'bbc-link';
          ws.href = ep.worksheet_url;
          ws.target = '_blank';
          ws.rel = 'noopener noreferrer';
          ws.textContent = 'Worksheet';
          bar2.appendChild(ws);
        }
        card.appendChild(bar2);
        list.appendChild(card);
      }
      if (all.length > rows.length) {
        const more = document.createElement('button');
        more.className = 'bbc-more';
        const left = all.length - rows.length;
        more.textContent = `Show ${Math.min(PAGE, left)} more · ` +
                           `${rows.length} of ${all.length} shown`;
        more.onclick = () => { shown += PAGE; paint(); };
        list.appendChild(more);
      }
    };

    const addTab = (id, label) => {
      const b = document.createElement('button');
      b.className = 'bbc-tab';
      b.textContent = label;
      b.dataset.level = id;
      b.onclick = () => {
        current = id;
        shown = PAGE;              // a new level starts at one page again
        [...bar.children].forEach((c) => c.classList.toggle('on', c === b));
        paint();
      };
      bar.appendChild(b);
    };
    addTab('all', `All (${episodes.length})`);
    levels.forEach((lv) => {
      const n = episodes.filter((e) => e.level === lv).length;
      addTab(lv, `${lv} (${n})`);
    });
    if (ungraded) addTab('?', `Not graded (${ungraded})`);
    bar.firstChild.classList.add('on');

    wrap.append(bar, list);
    box.innerHTML = '';
    box.appendChild(wrap);
    paint();
  } catch (e) { /* panel stays empty offline */ }
}

/* phrases panel (fetched from phrases.json via the server) */
/* ---------- word architecture ----------
   Every vocabulary word carries its form family (decide → decides · decided ·
   deciding). The chips live inside each CEFR level of the Sentences panel;
   tapping one opens its detail card. */
const POS_FA = {noun: 'اسم', verb: 'فعل', adj: 'صفت', adv: 'قید', prep: 'حرف اضافه',
  adjective: 'صفت', adverb: 'قید', preposition: 'حرف اضافه',
  conjunction: 'حرف ربط', pronoun: 'ضمیر', determiner: 'حرف تعریف',
  number: 'عدد', interjection: 'حرف ندا', phrase: 'عبارت'};
const wordArch = {};          // level -> array of entries
let wordArchLoaded = false;

function showWord(entry) {
  const card = document.getElementById('wdetail');
  card.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'wd-head';

  const title = document.createElement('div');
  title.className = 'wd-word';
  title.textContent = entry.en;

  const pos = document.createElement('span');
  pos.className = 'wd-pos';
  pos.textContent = (POS_FA[entry.pos] || entry.pos);
  title.appendChild(pos);

  const say = document.createElement('button');
  say.className = 'pplay';
  say.textContent = '▶';
  say.title = 'Listen — گوش بده';
  say.onclick = () => {
    if (Speech.isPlaying(entry.en)) { Speech.stop(); say.textContent = '▶'; return; }
    say.textContent = '❚❚';
    Speech.speak(entry.en, () => (say.textContent = '▶'), {kind: 'Word', title: entry.en});
  };
  say.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); say.click(); } };

  const close = document.createElement('button');
  close.className = 'wd-close';
  close.textContent = '✕';
  close.setAttribute('aria-label', 'Close');
  close.onclick = () => card.classList.remove('open');

  head.append(title, say, close);

  const mean = document.createElement('div');
  mean.className = 'wd-mean';
  // One line, two scripts: the word is English, the meaning is Persian. The
  // meaning is its own island, so its letters read right to left and its full
  // stop stays at its end instead of jumping to the line's start.
  mean.setAttribute('dir', 'ltr');
  mean.innerHTML = '<b>' + escapeHtml(entry.en) + '</b> — ' +
    '<bdi class="fa" lang="fa" dir="rtl">' + escapeHtml(entry.fa) + '</bdi>';

  /* Everything else the word means. The card opens on the sense the lesson
     taught - a beginner's first look at "book" should be a book - and the rest
     of the word is one tap away, grouped by part of speech. It is deliberately
     not loaded until asked for: 674 KB of senses is not what a word chip
     should cost, and five meanings on first sight is a dictionary, not a
     lesson. */
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'wd-all';
  allBtn.setAttribute('aria-expanded', 'false');
  allBtn.innerHTML = 'All meanings <span class="n" hidden></span> / '
    + '<bdi class="fa" lang="fa" dir="rtl">همهٔ معانی</bdi>';

  const allBox = document.createElement('div');
  allBox.className = 'wd-senses';
  allBox.hidden = true;

  allBtn.onclick = async () => {
    const opening = allBox.hidden;
    allBox.hidden = !opening;
    allBtn.setAttribute('aria-expanded', String(opening));
    if (!opening || allBox.dataset.done) return;
    allBox.innerHTML = '<div class="wd-more">Looking up the other meanings… / '
      + '<bdi class="fa" lang="fa" dir="rtl">در حال جست‌وجو</bdi></div>';
    try {
      const senses = await sensesFor(entry.en);
      allBox.innerHTML = '';
      const list = (senses && senses.senses) || [];
      if (!list.length) {
        /* The honest answer, in both languages: this word has no recorded
           senses here, so the one meaning above is all there is. */
        allBox.innerHTML = '<div class="wd-more">No other meanings are recorded for '
          + 'this word yet. / <bdi class="fa" lang="fa" dir="rtl">معنی دیگری برای این '
          + 'واژه ثبت نشده است.</bdi></div>';
        allBox.dataset.done = '1';
        return;
      }
      const badge = allBtn.querySelector('.n');
      badge.textContent = '· ' + list.length;
      badge.hidden = false;
      let shownPos = '';
      list.forEach((sense, i) => {
        if (sense[0] !== shownPos) {
          shownPos = sense[0];
          const head_ = document.createElement('div');
          head_.className = 'wd-sense-pos';
          head_.textContent = (POS_FA[shownPos] || shownPos) + ' — ' + shownPos;
          allBox.appendChild(head_);
        }
        const row = document.createElement('div');
        row.className = 'wd-sense' + (senses.primary === i ? ' on' : '');
        const num = document.createElement('span');
        num.className = 'num';
        num.textContent = String(i + 1);
        const fa = document.createElement('b');
        fa.className = 'fa';
        fa.lang = 'fa';
        fa.dir = 'rtl';
        fa.textContent = sense[2] || '';
        const def = document.createElement('span');
        def.className = 'd';
        def.dir = 'ltr';
        def.textContent = sense[1] || '';
        row.append(num, fa, def);
        if (sense[3]) {
          const ex = document.createElement('span');
          ex.className = 'e';
          ex.dir = 'ltr';
          ex.textContent = sense[3];
          row.appendChild(ex);
        }
        if (!sense[2]) {
          /* The dictionary holds the English meaning but no Persian for it.
             Saying that is the answer; printing an empty line where the
             translation goes reads as a fault, and inventing one is worse. */
          const note = document.createElement('span');
          note.className = 'tag';
          note.innerHTML = 'English definition only \u2014 no Persian gloss recorded / '
            + '<bdi class="fa" lang="fa" dir="rtl">معنی فارسی ثبت نشده</bdi>';
          row.appendChild(note);
        }
        if (senses.primary === i) {
          /* Said in words, not only in colour: the star means "the one your
             course teaches", and a child who cannot see the tint still reads
             that. */
          const tag = document.createElement('span');
          tag.className = 'tag';
          tag.innerHTML = '★ the meaning you learned / <bdi class="fa" lang="fa" dir="rtl">'
            + 'همان معنایی که آموختی</bdi>';
          row.appendChild(tag);
        }
        allBox.appendChild(row);
      });
      allBox.dataset.done = '1';
    } catch (e) {
      allBox.innerHTML = '<div class="wd-more">Other meanings are unavailable '
        + 'offline. / <bdi class="fa" lang="fa" dir="rtl">معانی دیگر در دسترس نیست.</bdi></div>';
    }
  };

  card.append(head, mean, allBtn, allBox);

  if (entry.forms && entry.forms.length) {
    const lab = document.createElement('div');
    lab.className = 'wd-lab';
    lab.innerHTML = 'Word architecture / <bdi class="fa" lang="fa" dir="rtl">ساختار واژه</bdi>';
    const grid = document.createElement('div');
    grid.className = 'wd-forms';
    entry.forms.forEach((f) => {
      const chip = document.createElement('span');
      chip.className = 'wd-form';
      chip.innerHTML = '<b>' + escapeHtml(f.f) + '</b><i>' + escapeHtml(f.n) + '</i>';
      grid.appendChild(chip);
    });
    card.append(lab, grid);
  }

  const meta = document.createElement('div');
  meta.className = 'wd-meta';
  meta.textContent = 'CEFR ' + entry.level + ' · ' + (entry.domains || []).length +
    ' domain' + ((entry.domains || []).length === 1 ? '' : 's');
  card.appendChild(meta);

  /* The card's save control is the deck's own bookmark: one icon, one saved
     state, shared with the shelf card and the word page - tapping it here
     marks the word everywhere, and unsaving it anywhere clears it here. */
  const starWrap = document.createElement('div');
  starWrap.className = 'wd-star';
  const mark = (typeof Review !== 'undefined' && Review.button)
    ? Review.button({en: entry.en, fa: entry.fa || '', level: entry.level || ''})
    : null;
  if (mark) starWrap.append(mark);
  const hint = document.createElement('span');
  hint.className = 'why';
  hint.textContent = mark ? 'saved words wait in Review, in the top bar' : '';
  if (mark) starWrap.append(hint);
  if (starWrap.childElementCount) card.appendChild(starWrap);

  card.classList.add('open');
  card.scrollIntoView({block: 'nearest', behavior: 'smooth'});
}

/* Word details are fetched one word at a time. The full senses (0.5 MB) and
   examples (1.2 MB) files are never sent when a section opens. */
const wordDetailCache = new Map();
async function wordDetail(name, word) {
  const key = String(word || '').trim().toLowerCase();
  if (!key) return null;
  const cacheKey = String(name) + '|' + key;
  if (wordDetailCache.has(cacheKey)) return wordDetailCache.get(cacheKey);
  /* Offline APK: the bundled use file still has the examples. */
  if (name === 'vocab_examples' && window.FluentifyOfflineUseFull) {
    const doc = window.FluentifyOfflineUseFull;
    const map = doc.words || doc || {};
    let rec = map[key] || null;
    if (rec && !window.FluentifyOfflinePremium && !document.body.classList.contains('kids')) {
      const open = window.__offlineOpenWords || {};
      if (!open[key]) rec = null;
    }
    wordDetailCache.set(cacheKey, rec);
    return rec;
  }
  try {
    const r = await fetch('/api/word_detail?name=' + encodeURIComponent(String(name))
      + '&word=' + encodeURIComponent(key), {headers: authHeaders(), cache: 'no-store'});
    if (!r.ok) return null;
    const data = await r.json();
    const rec = ((data && data.words) || {})[key] || null;
    wordDetailCache.set(cacheKey, rec);
    return rec;
  } catch (e) {
    return null;
  }
}
async function sensesFor(word) {
  return wordDetail('senses', word);
}

/* word_arch.json is 302 KB and is read for one thing now: the review
   command looks a word up in it ("save apple to review") to find the forms a
   learner is saving. It is fetched on first use, and the promise is kept so
   two callers cannot start two downloads. */
let wordArchPromise = null;
async function loadWordArch() {
  if (wordArchLoaded) return;
  if (wordArchPromise) return wordArchPromise;
  wordArchPromise = (async () => {
    try {
    const bands = await loadJSON('wordarch');
    Object.assign(wordArch, bands);
    wordArchLoaded = true;
    } catch (e) {
      /* Offline there is no archive: the review command falls back to the
         word it was given, which is still a correct thing to save. */
    }
  })().finally(() => {
    wordArchPromise = null;
  });
  return wordArchPromise;
}

async function loadPhrases() {
  const box = document.getElementById('ftopics');
  if (!box) return;
  /* The panel is five journeys and nothing else. It used to list 39 sentence
     banks under A1..C2 headings, each with a row of word-form chips beneath it:
     a second, older architecture that taught a handful of canned sentences per
     topic and repeated what the journeys already teach in stages. That list is
     gone, so the five cards below are the whole panel. */
  box.innerHTML = '';
  /* Travel is a journey of this panel, not a second app: the first card in
     the same list, drawn by the same builder, opening the same stage page. */
  box.appendChild(Journey.card('travel', false));
  box.appendChild(Journey.card('sports', false));
  /* Makeup is an adult journey: it is offered here, in the adult sentence
     panel, and nowhere in the kid experience. */
  box.appendChild(Journey.card('makeup', false));
  /* Food, cooking and restaurants: the everyday subject of a kitchen, a
     market and a table, in the same adult panel. */
  box.appendChild(Journey.card('food', false));
  /* Technology is adult material too: it teaches password, scam and
     privacy vocabulary that belongs with the grown-up panel. */
  box.appendChild(Journey.card('tech', false));
  /* Entertainment: films, series, music, books, games and the opinions
     that go with them, in the same adult panel. */
  box.appendChild(Journey.card('entertainment', false));
  /* Social life: introductions, friends and family, parties, feelings and
     the polite phrases that hold a conversation together. */
  box.appendChild(Journey.card('social', false));
  /* Nature, animals and the environment: the fifth everyday subject the
     brief names, taught stage by stage from a pet in the park to a river
     that needs protecting, and adult-only like the rest of the extra
     journeys. */
  box.appendChild(Journey.card('nature', false));
  /* Fashion and lifestyle: clothes, shoes and accessories, the shop and the
     fitting room, fabrics, sizes, trends and personal style, adult-only like
     the other extra journeys. */
  box.appendChild(Journey.card('fashion', false));
  /* Health and well-being: symptoms, appointments and pharmacies, exercise
     and sleep, mental well-being, and the words for pain and for asking for
     help. Adult-only, like the journeys above it. */
  box.appendChild(Journey.card('health', false));
  /* Home and everyday life: the rooms and the furniture, cleaning and repairs,
     renting and moving, the daily routine, and the people next door. */
  box.appendChild(Journey.card('home', false));
  /* Work, careers and business: professions, interviews and CVs, meetings and
     presentations, negotiation, finance and the etiquette of an office. */
  box.appendChild(Journey.card('work', false));
  /* Banking, money management and financial services: accounts and payments,
     cards, loans and credit, saving, online security, and statements and
     invoices. Adult-only, like the journeys above it. */
  box.appendChild(Journey.card('money', false));
  /* The header magnifier filters these journey cards. Attached after the
     cards exist, and re-attached on every open because loadPhrases rebuilds
     the list, so the search can never hold nodes that left the document. */
  if (typeof PanelSearch !== 'undefined') {
    PanelSearch.attach('fpanel', '.jn-entry', 'Search sentence journeys…');
  }
}

/* vocabulary panel — grouped, one compact pill per domain */
/* The CEFR ladder, shared by the vocabulary and sentence panels so a learner
   can always see which band they are looking at. */
const LEVELS = [
  ['A1', 'Beginner', 'مبتدی'],
  ['A2', 'Elementary', 'پایه'],
  ['B1', 'Intermediate', 'متوسط'],
  ['B2', 'Upper-interm.', 'پیشرفته'],
  ['C1', 'Advanced', 'پیشرفتهٔ بالا'],
  ['C2', 'Mastery', 'تسلط'],
];




/* ============================================================================
 * READING, MINI STORIES AND BOOKS
 * The strategies panel (#rdpanel), the mini stories (#stpanel) and the book
 * shelf (#bpanel) are the TypeScript app's now: web/app/src/reading/
 * {types,dom,Reading,Stories,Books,mount}.ts, mounted by main.tsx through
 * the reading ports above. One shared shelf card draws all three, and the
 * bridges window.Reading / Stories / Books keep the public shapes the panel
 * hooks, Home and the level check call. The markup, ids, classes, CSS,
 * storage keys and data shapes are unchanged.
 * ==========================================================================*/

/* ==========================================================================
   Level check: a CEFR placement test that runs in the page.

   The bank (level_test.json) is banded A1..C1. A band is *passed* at two
   thirds of its items; a skill's level is the highest band passed after every
   band below it, and the overall level is the median of the five skills. That
   is why one bad section cannot sink a strong reader, and one lucky section
   cannot lift a weak one.

   Writing and speaking cannot be marked offline, so they are rated by the
   learner against a rubric - and every screen that shows a level says which
   skills were machine-marked and which were not. The check is sat once: a
   second sitting would reassess the same bank and spend the same model budget
   for a number the learner already has, so a saved result closes the paper for
   good. Earlier results stay in the history so an old sitting is still visible.
   ==========================================================================*/

/* ==========================================================================
   Account, session and certificate.

   Fluentify runs offline, so there is no server to hold a password. What it
   can do honestly is keep the credential on the device: a random salt and a
   PBKDF2-SHA256 hash of the password (150,000 iterations), never the password
   itself, and a session that stays open for seven days after the last time
   the app was used. The overlay sits under the boot screen, so signing in is
   the first thing after loading and never in front of a spinner.

   What this is not: an account that follows you to another device, or one
   that can be recovered by email. Both limits are written on the card, because
   a learner who thinks this is a server login will one day lose a password and
   blame the app.
   ==========================================================================*/
/* ---- appearance ---------------------------------------------------------
   Two themes, one switch, and the switch lives where the learner's settings
   already live. The mechanism is deliberately small: the whole palette is
   custom properties, so a theme is one attribute on <html>, and every rule
   downstream of it - including the ones written months ago - follows without
   knowing a theme exists.

   What is stored is the *choice*, not the resolved color: "dark" stays dark
   after the device switches to light at sunrise, which is what someone who
   picked a theme is asking for. A learner who has never chosen gets whatever
   the device is set to, and gets it without a flash (the head script). */
const Theme = (() => {
  const KEY = 'fluentify.theme';
  const META = {light: '#f7f1e0', dark: '#0B0D12'};

  function current() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function paint() {
    const now = current();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', META[now]);
    /* The theme switch lives in the account panel: its buttons say which
       theme is on. There is no header tile any more. */
    document.querySelectorAll('[data-theme-set]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.themeSet === now ? 'true' : 'false');
    });
  }

  /* `remember` is false for the first paint, which is applying a decision that
     was already made - writing it back would turn "follow the device" into "this
     device chose light" on the very first visit. */
  /* A child's app has one theme. The switch is not on their toolbar and this
     is the second lock: nothing in the app can hand them the night palette. */
  function kidsOnly() {
    if (document.body && document.body.classList.contains('kids')) return true;
    try {
      const acc = localStorage.getItem('fluentify.auth.account');
      const who = acc ? JSON.parse(acc) : null;
      return !!(who && (who.band === 'kids' || (who.age && who.age < 15)));
    } catch (e) { return false; }
  }

  function apply(name, remember) {
    const next = (name === 'dark' && !kidsOnly()) ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    if (remember) {
      try { localStorage.setItem(KEY, next); } catch (e) {}
    }
    /* The APK's window paints itself before this page runs, and it reads this
       copy: without it a light page opened on a night-mode phone through a
       dark window - a dark screen for the seconds the page takes to draw. */
    try {
      if (window.AndroidTheme && window.AndroidTheme.set) window.AndroidTheme.set(next);
    } catch (e) {}
    paint();
    document.dispatchEvent(new CustomEvent('fluentify:theme', {detail: {theme: next}}));
    return next;
  }

  function init() {
    paint();
    /* The head script already set the attribute; this keeps the control honest
       if the page was cached with a different attribute. */
    return apply(current(), false);
  }

  return {KEY, current, apply, init, paint};
})();

/* ==========================================================================
   How long the learner has studied.

   "Studied" here means the app was open and being used: a heartbeat adds
   fifteen seconds while the page is visible and something was touched in the
   last three minutes. A tab left open overnight therefore adds nothing after
   the first three minutes, and a phone in a pocket adds nothing at all - a
   timer that runs while nobody is looking would report a number that is not
   about learning.

   Kept per day, because the streak and the week's bars are the same data read
   two ways, and a day counts toward a streak once it holds a full minute.
   ==========================================================================*/
const Study = (() => {
  const KEY = 'fluentify.time.v1';
  const TICK = 15;          // seconds added per heartbeat
  const IDLE = 180;         // no input for three minutes = not studying
  const FLUSH = 60;         // write to storage once a minute, not every tick
  let pending = 0;          // seconds not yet written
  const MIN_DAY = 60;       // a minute is what makes a day count
  let state = null, timer = null, last = Date.now();

  const dayKey = (when) => {
    const d = new Date(when);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  };

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      const s = raw ? JSON.parse(raw) : null;
      if (s && typeof s.total === 'number' && s.days && typeof s.days === 'object') {
        return {total: s.total, days: s.days};
      }
    } catch (e) { /* a corrupt record is simply a new one */ }
    return {total: 0, days: {}};
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(
        {total: Math.round(state.total), days: state.days}));
    } catch (e) { /* private mode: the minutes just do not persist */ }
    pending = 0;
  }

  function flush() {
    if (pending > 0) save();
  }

  function add(sec) {
    if (!state) state = read();
    state.total += sec;
    const k = dayKey(Date.now());
    state.days[k] = Math.round((state.days[k] || 0) + sec);
    pending += sec;
    /* Every write is also a sync candidate. One write a minute is enough for
       a clock; one every fifteen seconds kept the app talking to the server
       while the learner was reading. */
    if (pending >= FLUSH) save();
  }

  function mount() {
    if (timer) return;
    state = read();
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((evt) =>
      document.addEventListener(evt, () => { last = Date.now(); }, {passive: true}));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flush();
      else last = Date.now();
    });
    window.addEventListener('pagehide', flush);
    timer = setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - last > IDLE * 1000) return;
      add(TICK);
    }, TICK * 1000);
  }

  function stats(now) {
    const s = state || (state = read());
    const t = now || Date.now();
    let streak = 0;
    for (let i = 0; i < 500; i++) {
      const d = new Date(t);
      d.setDate(d.getDate() - i);
      const sec = s.days[dayKey(d)] || 0;
      if (sec >= MIN_DAY) { streak++; continue; }
      if (i === 0) continue;      // today can still be earned before midnight
      break;
    }
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(t);
      d.setDate(d.getDate() - i);
      week.push({sec: s.days[dayKey(d)] || 0, day: d.getDay()});
    }
    return {
      total: s.total,
      today: s.days[dayKey(t)] || 0,
      streak,
      week,
      activeDays: Object.keys(s.days).filter((k) => (s.days[k] || 0) >= MIN_DAY).length,
      // the longest single day, which is what the account's record reads as
      best: Object.keys(s.days).reduce((m, k) => Math.max(m, s.days[k] || 0), 0),
    };
  }

  /* The last `count` days, oldest first, with a zero entry for every day the
     learner did not open the app. The progress chart needs a complete axis. */
  function history(count, now) {
    const s = state || (state = read());
    const total = Math.max(1, Math.min(366, Math.round(Number(count) || 90)));
    const t = now || Date.now();
    const out = [];
    for (let i = total - 1; i >= 0; i--) {
      const d = new Date(t);
      d.setDate(d.getDate() - i);
      const key = dayKey(d);
      out.push({date: key, sec: s.days[key] || 0});
    }
    return out;
  }

  function clear() {
    state = {total: 0, days: {}};
    save();
  }

  return {mount, stats, history, add, clear, KEY, dayKey};
})();

/* --- the account section moved --------------------------------------
   The sign-in gate, the password rules and the session clock, the account
   panel, the kids/adults band switch and the certificate sheet that used to
   be built here are TypeScript now: web/app/src/account/, mounted by the app
   bundle as window.Auth / window.Experience / window.Cert. The records, the
   storage keys (fluentify.auth.account, fluentify.auth.session,
   fluentify.switching), the password rules and every id and class in the
   markup are unchanged.
   --- end account ---------------------------------------------------- */

/* ============================================================================
 * FLUENTIFY KIDS
 * The kids layer: a home page, a kid word bank, six mini grammar lessons,
 * three stories, three reading passages, four listening clips and four sets of
 * everyday sentences - all of it in kids.json, in English and Persian, and all
 * of it drawn into the panels the adult app already has. Nothing here runs for
 * an adult account: every entry point starts with `if (!Experience.kids())`.
 * ==========================================================================*/


/* ==========================================================================
 * TRAVEL ENGLISH
 * The travel curriculum, shared by both experiences: the same travel.json,
 * the same sentences, words and dialogues, drawn into the Sentences panel the
 * adult app and the kids app already have. Nothing here fetches at boot - the
 * bank is read the first time Travel is opened - and every part of it works
 * with no network, because it is read through loadJSON like the kids bank.
 * ==========================================================================*/
const Travel = (() => {
  const FAV = 'fluentify.travel.fav.v1';
  const LAST = 'fluentify.travel.last.v1';
  const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const POLITE = { n: ['neutral', 'خنثی'], p: ['polite', 'مؤدبانه'], i: ['informal', 'خودی'] };

  let doc = null, pending = null, host = null, kids = false;
  let view = { q: '', level: '', favOnly: false };

  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const faLine = (text, cls) => {
    const n = el('div', cls || 'tr-fa');
    n.dir = 'rtl';
    n.lang = 'fa';
    n.textContent = text || '';
    return n;
  };

  function load() {
    if (!pending) pending = loadJSON('travel').then((d) => { doc = d; return d; });
    return pending;
  }
  const cats = () => (doc && doc.categories) || [];
  const meta = () => (doc && doc._meta) || {};

  /* Favorites are per sentence id, on this device, and survive a restart. */
  function favs() {
    try { return new Set(JSON.parse(localStorage.getItem(FAV) || '[]')); }
    catch (e) { return new Set(); }
  }
  function saveFavs(set) {
    try { localStorage.setItem(FAV, JSON.stringify(Array.from(set))); } catch (e) { /* private */ }
  }
  function isFav(id) { return favs().has(id); }
  function toggleFav(id, star) {
    const set = favs();
    const on = !set.has(id);
    if (on) set.add(id); else set.delete(id);
    saveFavs(set);
    if (star) {
      star.classList.toggle('on', on);
      star.textContent = on ? '★' : '☆';
      star.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    return on;
  }
  function lastCat() { try { return localStorage.getItem(LAST) || ''; } catch (e) { return ''; } }
  function remember(id) { try { localStorage.setItem(LAST, id); } catch (e) { /* private */ } }

  /* Search: folded text, substring first, then prefix, then a small edit
     distance, so "فرودگاه", "airprot" and "Where is my luggage?" all land on
     something sensible. */
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[\u064a\u0649]/g, '\u06cc').replace(/[\u0643]/g, '\u06a9')
      .replace(/[^0-9a-z\u0600-\u06ff]+/g, ' ').trim();
  }
  function edit(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 9;
    const m = a.length, n = b.length;
    if (!m || !n) return Math.max(m, n);
    let prev = [], cur = [];
    for (let j = 0; j <= n; j += 1) prev[j] = j;
    for (let i = 1; i <= m; i += 1) {
      cur[0] = i;
      for (let j = 1; j <= n; j += 1) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
          prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
      const swap = prev; prev = cur; cur = swap;
    }
    return prev[n];
  }
  function score(text, q) {
    const t = norm(text);
    if (!t || !q) return 0;
    if (t.indexOf(q) >= 0) return 3;
    const words = t.split(' ');
    for (let i = 0; i < words.length; i += 1) {
      if (words[i].indexOf(q) === 0) return 2;
    }
    const limit = q.length > 6 ? 2 : 1;
    for (let i = 0; i < words.length; i += 1) {
      if (edit(words[i], q) <= limit) return 1;
    }
    return 0;
  }

  /* A query is matched word by word: "flight delayed" has to find the
     sentence with both words in it, which a single-string substring test
     never does. One word may be missing from a sentence (people forget the
     article), and every word has to be somewhere in a category for the
     category to count. */
  function hitCount(text, words) {
    const t = norm(text);
    let hits = 0;
    words.forEach((w) => { if (score(t, w)) hits += 1; });
    return hits;
  }

  function search(q) {
    const words = norm(q).split(' ').filter(Boolean);
    const out = { cats: [], sentences: [] };
    if (!words.length) return out;
    const need = words.length;
    cats().forEach((cat) => {
      let best = hitCount([cat.title_en, cat.title_fa, cat.desc_en, cat.desc_fa].join(' '), words);
      (cat.sentences || []).forEach((s) => {
        const hits = hitCount([s.en, s.fa, s.use_en, s.use_fa].join(' '), words);
        if (hits === need || (need > 1 && hits === need - 1)) {
          out.sentences.push({ cat: cat, s: s, score: hits * 10 + (hits === need ? 5 : 0) });
        }
        best = Math.max(best, hits);
      });
      (cat.vocab || []).forEach((w) => {
        best = Math.max(best, hitCount([w.en, w.fa, w.def_en].join(' '), words));
      });
      const d = cat.dialogue || {};
      (d.lines || []).forEach((line) => {
        best = Math.max(best, hitCount([line.en, line.fa].join(' '), words));
      });
      if (best >= (need > 1 ? need - 1 : 1)) out.cats.push({ cat: cat, score: best });
    });
    out.cats.sort((a, b) => b.score - a.score);
    out.sentences.sort((a, b) => b.score - a.score);
    return out;
  }

  function say(text, btn) {
    const done = () => { if (btn) btn.classList.remove('on'); };
    if (btn) btn.classList.add('on');
    if (!Speech.speak(text, done, {kind: 'Sentence', title: text})) done();
  }

  /* Travel has no entry card of its own any more. It is a journey like the
     others, so the Sentences panel draws it with Journey.card('travel'), and
     this module is only the bank behind it: the categories, the sentences and
     the flat list below. One builder means one card - the same square photo,
     the same title, description, Persian line and stage count as every other
     journey - instead of the one card that had a slogan where the others had
     a description. */

  /* The flat list is still here, one tap from the journey: it is the reference
     view for a learner who wants every sentence of a category in one place. */
  function openBrowse(kidsFlag) {
    kids = !!kidsFlag;
    host = document.getElementById('ftopics');
    if (!host) return;
    view = { q: '', level: '', favOnly: false };
    host.innerHTML = '<div class="tr-empty">Loading Travel…</div>';
    load().then(renderList).catch(() => {
      host.innerHTML = '<div class="tr-empty">The travel bank could not be read. / ' +
        '<bdi dir="rtl" lang="fa">بانک سفر خوانده نشد.</bdi></div>';
    });
  }

  function backToSentences() {
    if (kids && typeof Kids !== 'undefined') { Kids.phrases(); return; }
    if (typeof loadPhrases === 'function') { loadPhrases(); }
  }

  /* ---- the list page --------------------------------------------------- */
  function renderList() {
    if (!host) return;
    host.innerHTML = '';
    const wrap = el('div', 'tr-wrap');
    const head = el('div', 'tr-head');
    head.append(el('h4', null, meta().title_en || 'Travel English'));
    head.append(faLine(meta().title_fa || 'انگلیسی سفر', 'tr-fa'));
    head.append(el('p', null, meta().intro_en || ''));
    head.append(faLine(meta().intro_fa || '', 'tr-fa'));
    wrap.append(el('button', 'tr-back', '← ' + (kids ? 'Sentences' : 'Everyday sentences')));
    wrap.lastChild.onclick = backToSentences;
    wrap.append(head);
    if (meta().note_en) {
      const note = el('div', 'tr-note', meta().note_en);
      note.append(faLine(meta().note_fa || '', 'tr-fa'));
      wrap.append(note);
    }

    const tools = el('div', 'tr-tools');
    const searchBox = el('div', 'tr-search');
    const input = el('input');
    input.type = 'search';
    input.value = view.q;
    input.placeholder = 'Search in English or Persian… / جست‌وجو';
    input.setAttribute('aria-label', 'Search travel sentences in English or Persian');
    input.oninput = () => { view.q = input.value; renderBody(body); };
    searchBox.append(input);
    tools.append(searchBox);

    const levelChips = [];
    const mkChip = (label, key, value) => {
      const c = el('button', 'tr-chip' + ((view[key] === value) ? ' on' : ''), label);
      c.type = 'button';
      c.onclick = () => { view[key] = (view[key] === value) ? '' : value; renderBody(body); };
      levelChips.push(c);
      return c;
    };
    (meta().levels || LEVELS).forEach((lv) => tools.append(mkChip(lv, 'level', lv)));
    const favChip = el('button', 'tr-chip' + (view.favOnly ? ' on' : ''), '★ Saved');
    favChip.type = 'button';
    favChip.onclick = () => { view.favOnly = !view.favOnly; renderBody(body); };
    tools.append(favChip);
    wrap.append(tools);

    const body = el('div', 'tr-body');
    wrap.append(body);
    host.append(wrap);
    renderBody(body);
    input.focus({ preventScroll: true });
  }

  function renderBody(body) {
    body.innerHTML = '';
    const searchOn = !!norm(view.q);
    if (searchOn) {
      const found = search(view.q);
      if (!found.cats.length) {
        body.append(el('div', 'tr-empty',
          'Nothing matched "' + view.q + '". / چیزی پیدا نشد.'));
        return;
      }
      body.append(el('div', 'tr-sub', 'Topics · موضوع‌ها'));
      body.append(catGrid(found.cats.map((x) => x.cat)));
      const shown = found.sentences.slice(0, 12);
      if (shown.length) {
        body.append(el('div', 'tr-sub', 'Sentences · جمله‌ها'));
        const list = el('div', 'tr-list');
        shown.forEach((hit) => list.append(sentenceCard(hit.cat, hit.s)));
        body.append(list);
      }
      return;
    }
    const favOnly = view.favOnly;
    const level = view.level;
    const pool = cats().filter((cat) => {
      if (level && cat.level !== level &&
          !(cat.sentences || []).some((s) => s.level === level)) return false;
      if (favOnly && !(cat.sentences || []).some((s) => isFav(s.id))) return false;
      return true;
    });
    const last = lastCat();
    if (last && !level && !favOnly) {
      const cat = cats().find((c) => c.id === last);
      if (cat) {
        const again = el('button', 'tr-card tr-resume');
        again.type = 'button';
        again.append(el('span', 'tr-emoji', cat.emoji || '🧳'));
        const ct = el('span', 'tr-ct');
        ct.append(el('b', null, 'Continue: ' + cat.title_en));
        ct.append(faLine('ادامه: ' + cat.title_fa, 'tr-fa'));
        again.append(ct, el('span', 'tr-go', 'Open →'));
        again.onclick = () => openCat(cat.id);
        body.append(again);
      }
    }
    if (favOnly) {
      const ids = favs();
      const saved = [];
      cats().forEach((cat) => (cat.sentences || []).forEach((s) => {
        if (ids.has(s.id)) saved.push({ cat: cat, s: s });
      }));
      body.append(el('div', 'tr-sub', saved.length + ' saved · ذخیره‌شده'));
      if (!saved.length) {
        body.append(el('div', 'tr-empty',
          'Tap the star on a sentence to keep it here. / روی ستاره بزن تا جمله اینجا بماند.'));
        return;
      }
      const list = el('div', 'tr-list');
      saved.forEach((hit) => list.append(sentenceCard(hit.cat, hit.s)));
      body.append(list);
      return;
    }
    if (!pool.length) {
      body.append(el('div', 'tr-empty', 'No topics at this level yet. / در این سطح موضوعی نیست.'));
      return;
    }
    body.append(el('div', 'tr-sub', pool.length + ' topics · ' + pool.length + ' موضوع'));
    body.append(catGrid(pool));
  }

  function catGrid(list) {
    const grid = el('div', 'tr-grid');
    list.forEach((cat, i) => {
      const b = el('button', 'tr-cat');
      b.type = 'button';
      b.style.animationDelay = Math.min(i * 30, 240) + 'ms';
      b.append(el('span', 'tr-emoji', cat.emoji || '🧳'));
      b.append(el('b', null, cat.title_en));
      b.append(faLine(cat.title_fa, 'tr-fa'));
      b.append(el('span', 'tr-n',
        (cat.sentences || []).length + ' sentences · ' + (cat.vocab || []).length + ' words'));
      b.onclick = () => openCat(cat.id);
      grid.append(b);
    });
    return grid;
  }

  /* ---- one category ---------------------------------------------------- */
  function openCat(id) {
    const cat = cats().find((c) => c.id === id);
    if (!cat || !host) return;
    remember(id);
    const kidsBack = kids;
    host.innerHTML = '';
    const wrap = el('div', 'tr-wrap');
    const back = el('button', 'tr-back', '← All travel topics');
    back.type = 'button';
    back.onclick = renderList;
    wrap.append(back);
    const head = el('div', 'tr-head');
    head.append(el('h4', null, (cat.emoji || '') + ' ' + cat.title_en));
    head.append(faLine(cat.title_fa, 'tr-fa'));
    head.append(el('p', null, cat.desc_en));
    head.append(faLine(cat.desc_fa, 'tr-fa'));
    head.append(el('span', 'tr-tag', cat.level));
    wrap.append(head);

    wrap.append(el('div', 'tr-sub', 'Sentences · جمله‌ها'));
    const list = el('div', 'tr-list');
    (cat.sentences || []).forEach((s) => list.append(sentenceCard(cat, s)));
    wrap.append(list);

    if (cat.dialogue) wrap.append(dialogueCard(cat.dialogue));
    if (cat.pattern) wrap.append(patternCard(cat.pattern));
    if ((cat.vocab || []).length) wrap.append(vocabCard(cat, kidsBack));
    wrap.append(practice(cat));
    host.append(wrap);
    host.scrollTop = 0;
    const panel = host.closest('.panel, [id$="panel"]');
    if (panel && panel.scrollTo) panel.scrollTo(0, 0);
  }

  function sentenceCard(cat, s) {
    const card = el('article', 'tr-s');
    const top = el('div', 'tr-s-top');
    top.append(el('p', 'tr-en', s.en));
    const play = el('button', 'tr-play', '▶');
    play.type = 'button';
    play.title = 'Hear it — بشنو';
    play.setAttribute('aria-label', 'Hear: ' + s.en);
    play.onclick = () => say(s.en, play);
    const star = el('button', 'tr-star' + (isFav(s.id) ? ' on' : ''), isFav(s.id) ? '★' : '☆');
    star.type = 'button';
    star.title = 'Save — ذخیره';
    star.setAttribute('aria-label', 'Save this sentence');
    star.setAttribute('aria-pressed', isFav(s.id) ? 'true' : 'false');
    star.onclick = () => toggleFav(s.id, star);
    top.append(play, star);
    card.append(top, faLine(s.fa));

    const marks = el('div', 'tr-meta');
    marks.append(el('span', 'tr-tag', s.level));
    marks.append(el('span', 'tr-tag tr-' + s.polite, (POLITE[s.polite] || ['', ''])[0]));
    card.append(marks);

    if (kids) {
      const more = el('details');
      const sum = el('summary', 'tr-use', 'More · بیشتر');
      more.append(sum);
      more.append(el('p', 'tr-use', s.use_en));
      more.append(faLine(s.use_fa, 'tr-fa'));
      if ((s.alt || []).length) more.append(altRow(s.alt[0]));
      card.append(more);
    } else {
      card.append(el('p', 'tr-use', s.use_en));
      card.append(faLine(s.use_fa, 'tr-fa'));
      if ((s.alt || []).length) card.append(altRow(s.alt[0]));
      const link = el('button', 'tr-back', 'Open ' + cat.title_en + ' →');
      link.type = 'button';
      link.style.padding = '6px 0 0';
      link.onclick = () => openCat(cat.id);
      card.append(link);
    }
    return card;
  }

  function altRow(alt) {
    const row = el('div', 'tr-alt');
    row.append(el('span', 'tr-alt-k', 'Also'));
    row.append(el('span', 'tr-alt-en', alt.en));
    row.append(faLine(alt.fa, 'tr-alt-fa'));
    return row;
  }

  function dialogueCard(d) {
    const card = el('section', 'tr-card');
    card.append(el('h4', 'tr-sub', 'Dialogue · گفت‌وگو — ' + d.title_en));
    card.append(faLine(d.title_fa, 'tr-fa'));
    const box = el('div', 'tr-d');
    const lines = d.lines || [];
    let i = 0;
    lines.forEach((line) => {
      const row = el('div', 'tr-dline');
      row.append(el('span', 'tr-who', line.who));
      const body = el('div');
      body.append(el('div', null, line.en));
      body.append(faLine(line.fa, 'tr-fa'));
      row.append(body);
      box.append(row);
    });
    const playAll = el('button', 'tr-chip', '▶ Play the dialogue');
    playAll.type = 'button';
    playAll.onclick = () => {
      if (!lines.length) return;
      const items = lines.map((line) => ({
        text: line.en,
        title: 'Dialogue · ' + (d.title_en || ''),
        kind: 'Dialogue',
      }));
      playAll.classList.add('on');
      if (typeof Player !== 'undefined' && Player.playList) {
        Player.playList(items, {
          title: d.title_en || 'Dialogue', kind: 'Dialogue',
          onEnd: () => playAll.classList.remove('on'),
        });
        return;
      }
      i = 0;
      const next = () => {
        if (i >= lines.length) { playAll.classList.remove('on'); return; }
        const line = lines[i];
        i += 1;
        Speech.speak(line.en, () => setTimeout(next, 280), {kind: 'Dialogue', title: line.en});
      };
      next();
    };
    box.append(playAll);
    card.append(box);
    return card;
  }

  function patternCard(p) {
    const card = el('section', 'tr-card');
    card.append(el('h4', 'tr-sub', 'Pattern · ساختار'));
    card.append(el('div', 'tr-en', p.frame));
    card.append(el('p', 'tr-use', p.example_en));
    card.append(el('p', 'tr-use', p.note_en));
    card.append(faLine(p.note_fa, 'tr-fa'));
    return card;
  }

  function vocabCard(cat, kidsView) {
    const card = el('section', 'tr-card');
    card.append(el('h4', 'tr-sub', 'Words · واژه‌ها'));
    const list = el('div', 'tr-list');
    (cat.vocab || []).forEach((w) => {
      const row = el('div', 'tr-v');
      row.append(el('b', null, w.en));
      row.append(el('span', 'tr-pos', w.pos));
      row.append(faLine(w.fa));
      row.append(el('span', 'tr-def', w.def_en));
      row.append(el('span', 'tr-ex', w.example_en));
      const sayBtn = el('button', 'tr-play', '▶');
      sayBtn.type = 'button';
      sayBtn.setAttribute('aria-label', 'Hear: ' + w.en);
      sayBtn.onclick = () => say(w.en, sayBtn);
      row.append(sayBtn);
      if (!kidsView && typeof showWord === 'function') {
        const more = el('button', 'tr-chip', 'All meanings');
        more.type = 'button';
        more.onclick = () => showWord({ en: w.en, fa: w.fa, pos: w.pos });
        row.append(more);
      }
      list.append(row);
    });
    card.append(list);
    return card;
  }

  /* ---- practice -------------------------------------------------------- */
  function optionQuiz(hostBox, prompt, options, answer, whyEn, whyFa) {
    const q = el('div', 'tr-q');
    q.append(el('p', null, prompt));
    const opts = el('div', 'tr-opts');
    const why = el('div', 'tr-why');
    why.hidden = true;
    options.forEach((option) => {
      const b = el('button', 'tr-opt', option);
      b.type = 'button';
      b.onclick = () => {
        if (opts.dataset.done) return;
        opts.dataset.done = '1';
        const right = option === answer;
        Array.from(opts.children).forEach((o) => {
          o.disabled = true;
          if (o.textContent === answer) {
            o.classList.add('ok');
            o.textContent = '✓ ' + o.textContent;
          } else if (o === b) {
            o.classList.add('no');
            o.textContent = '✗ ' + o.textContent;
          }
        });
        why.hidden = false;
        why.textContent = (right ? '✓ ' : '') + whyEn;
        why.append(faLine(whyFa));
      };
      opts.append(b);
    });
    q.append(opts, why);
    hostBox.append(q);
  }

  function orderExercise(hostBox, sentence, translation) {
    const words = String(sentence).trim().split(/\s+/);
    if (words.length < 3) return;
    const block = el('div', 'tr-q');
    block.append(el('p', null, 'Put the words in order. / واژه‌ها را مرتب کن.'));
    const picked = el('div', 'tr-picked');
    const bank = el('div', 'tr-bank');
    const why = el('div', 'tr-why');
    why.hidden = true;
    const order = words.map((w, i) => ({ w: w, k: (i * 7 + w.length * 3) % 11, i: i }))
      .sort((a, b) => (a.k - b.k) || (a.i - b.i));
    const check = () => {
      const said = Array.from(picked.children).map((c) => c.textContent).join(' ');
      if (said.toLowerCase() !== words.join(' ').toLowerCase()) return;
      why.hidden = false;
      why.textContent = '✓ ' + words.join(' ');
      why.append(faLine(translation));
    };
    order.forEach((x) => {
      const b = el('button', 'tr-word', x.w);
      b.type = 'button';
      b.onclick = () => {
        if (b.hidden) return;
        b.hidden = true;
        const chip = el('button', 'tr-word', x.w);
        chip.type = 'button';
        chip.onclick = () => { chip.remove(); b.hidden = false; why.hidden = true; };
        picked.append(chip);
        if (!bank.querySelector('.tr-word:not([hidden])')) check();
      };
      bank.append(b);
    });
    block.append(picked, bank, why);
    hostBox.append(block);
  }

  function practice(cat) {
    const box = el('section', 'tr-card tr-practice');
    box.append(el('h4', 'tr-sub', 'Try it · یک تمرین'));
    box.append(el('p', 'tr-use', 'Three short activities from this category. Nothing is scored.'));
    box.append(faLine('سه تمرین کوتاه از همین بخش. نمره‌ای ثبت نمی‌شود.', 'tr-fa'));
    const sentences = (cat.sentences || []).slice(0, 4);
    if (!sentences.length) return box;
    const first = sentences[0];
    const others = sentences.slice(1, 3).map((s) => s.fa);
    optionQuiz(box,
      'What does "' + first.en + '" mean?',
      [first.fa].concat(others.filter((x) => x !== first.fa)).slice(0, 3),
      first.fa, first.en + ' — ' + first.use_en, first.use_fa);
    const gap = sentences[1] || first;
    const words = gap.en.split(/\s+/);
    if (words.length > 3) {
      const at = Math.min(2, words.length - 1);
      const answer = words[at].replace(/[.,!?]$/, '');
      const blank = words.slice();
      blank[at] = '____';
      const decoys = ['please', 'where', 'could', 'ticket'].filter((x) => x !== answer).slice(0, 2);
      optionQuiz(box, 'Complete: ' + blank.join(' '),
        [answer].concat(decoys).sort(), answer, gap.fa, gap.use_fa);
    }
    orderExercise(box, (sentences[2] || first).en, (sentences[2] || first).fa);
    return box;
  }

  return { open: openBrowse, openBrowse, openCat, renderList, practice, search, load, favs };
})();

/* ============================================================================
 * JOURNEY — a topic taught in stages
 *
 * One topic, one page, twelve stages, in the order the thing actually happens:
 * what it is, the words, the expressions people use, the sentences, a
 * conversation, a situation to answer yourself, and a check. The stages come
 * from journeys.json; the words, sentences and dialogues come from travel.json
 * by category id, so there is one copy of the bank and one set of ids.
 *
 * Nothing here is travel-specific. A new topic is a new entry in
 * journeys.json: the overview, the stage page, the quick reference, the search
 * and the practice all read the same shape.
 * ========================================================================= */
/* One-tap save to the review line. Returns null when the Review bridge has not
   loaded yet, so every caller can append the button when it exists. */
function reviewMark(en, fa, level) {
  try {
    if (typeof Review === 'undefined' || !Review || !Review.button) return null;
    const b = Review.button({ en: String(en || ''), fa: String(fa || ''), level: String(level || '') });
    if (!b) return null;
    b.classList.add('rv-inline');
    return b;
  } catch (e) { return null; }
}
function appendReview(parent, en, fa, level) {
  const mark = reviewMark(en, fa, level);
  if (mark) parent.appendChild(mark);
  return mark;
}

const Journey = (() => {
  const PROG = 'fluentify.journey.v1';
  const FAV = 'fluentify.journey.fav.v1';
  const KIND_LABEL = {
    expression: ['expression', 'عبارت'],
    idiom: ['idiom', 'اصطلاح'],
    phrasal_verb: ['phrasal verb', 'فعل عبارتی'],
    collocation: ['collocation', 'هم‌نشینی'],
  };

  let kids = false, doc = null, bank = null, ready = null;
  const detailIds = new Set();
  let stageId = '', query = '', mode = 'home';
  let currentId = 'travel';

  /* The shelf index has no stages. Fetch one journey's stages the first time
     it is opened and merge it into the loaded copy. */
  function loadDetail(id) {
    if (!id || detailIds.has(id)) return Promise.resolve();
    const list = (doc && doc.journeys) || [];
    const hit = list.find((j) => j.id === id);
    if (hit && Array.isArray(hit.stages) && hit.stages.length) {
      detailIds.add(id);
      return Promise.resolve();
    }
    return fetch('/api/journeys?id=' + encodeURIComponent(String(id)), {
      headers: typeof authHeaders === 'function' ? authHeaders() : {},
      cache: 'no-store',
    }).then((r) => (r.ok ? r.json() : null)).then((data) => {
      const one = data && data.journeys && data.journeys[0];
      if (!one) return;
      const arr = (doc && doc.journeys) || (doc.journeys = []);
      const at = arr.findIndex((j) => j.id === id);
      if (at >= 0) arr[at] = one; else arr.push(one);
      detailIds.add(id);
      /* The next journey is the next likely open; let the worker keep its
         chunk during idle time. */
      const next = arr.find((j) => j && j.id && j.id !== id && !detailIds.has(j.id));
      if (next && typeof IdlePrefetch !== 'undefined') {
        IdlePrefetch.add(['api/journeys?id=' + encodeURIComponent(next.id)]);
      }
    }).catch(() => {});
  }

  const host = () => document.getElementById('ftopics');

  /* ---- the pictures -----------------------------------------------------
     Every pictogram is drawn here as line art: it is the same on the web,
     offline and in the APK, it costs no request and carries no licence. One
     style for the whole app - 32x32, 1.8 stroke, currentColor, no fills - so a
     picture takes the colour of the theme it sits in. A key that is not drawn
     is shown as plain text, which is how the travel stages keep their emoji
     without a second code path. */
  const ART = {
    /* makeup: a bottle, a tube, a wand and a mirror cover every product the
       makeup journey names, so no word has to borrow a picture of a ball. */
    bottle: '<rect x="12" y="10" width="8" height="18" rx="2"/><path d="M14 10V7h4v3"/><path d="M16 7V4h5"/><path d="M13 16h6"/>',
    jar: '<ellipse cx="16" cy="9" rx="8" ry="3"/><path d="M8 9v13c0 2 3.6 4 8 4s8-2 8-4V9"/><path d="M12 16h8"/>',
    serum: '<rect x="12" y="13" width="8" height="15" rx="2"/><path d="M14 13V8h4v5"/><path d="M16 4v4"/><path d="M13 20h6"/>',
    foundation: '<rect x="11" y="13" width="10" height="15" rx="2"/><path d="M14 13V9h4v4"/><path d="M14 9V5h6"/>',
    primer: '<path d="M12 7h8l-1 8v13h-6V15z"/><path d="M14 7V4h4v3"/><path d="M13 18h6"/>',
    concealer: '<rect x="13" y="15" width="6" height="13" rx="2"/><path d="M16 15V9"/><circle cx="16" cy="6" r="2.2"/>',
    powder: '<circle cx="16" cy="16" r="10"/><path d="M6 16h20"/><path d="M10 11h12"/>',
    blush: '<circle cx="16" cy="16" r="9"/><path d="M10 12c3 2 3 6 0 8M22 12c-3 2-3 6 0 8"/>',
    bronzer: '<circle cx="16" cy="16" r="9"/><path d="M8 12h16M8 20h16"/>',
    highlighter: '<path d="M16 4l2.6 7.4L26 14l-7.4 2.6L16 24l-2.6-7.4L6 14l7.4-2.6z"/>',
    palette: '<rect x="5" y="9" width="22" height="14" rx="3"/><path d="M12 9v14M20 9v14"/>',
    liner: '<path d="M20 6l6 6-14 14H6v-6z"/><path d="M17 9l6 6"/><path d="M6 26l4-4"/>',
    mascara: '<rect x="7" y="17" width="7" height="11" rx="2"/><path d="M10.5 17V9"/><path d="M8 9h5M8.6 6h3.8"/>',
    curler: '<path d="M7 23c0-6 4-11 9-11s9 5 9 11"/><path d="M7 23h18"/><path d="M16 12V5"/><path d="M13 5h6"/>',
    lipstick: '<rect x="11" y="19" width="10" height="8" rx="1.5"/><path d="M13 19V9l4-5 2 5v10"/><path d="M13 23h6"/>',
    lipgloss: '<rect x="12" y="13" width="8" height="15" rx="2"/><path d="M16 13V7"/><path d="M13 7h6"/><path d="M14 19h4"/>',
    brush: '<path d="M8 22l9-9"/><path d="M17 13l4-4 3 3-4 4z"/><path d="M8 22l-3 4 4-1z"/>',
    sponge: '<path d="M6 19c0-5 4-9 10-11 6 2 10 6 10 11s-5 6-10 6-10-1-10-6z"/><circle cx="13" cy="18" r="1"/><circle cx="19" cy="16" r="1"/>',
    mirror: '<ellipse cx="16" cy="13" rx="8" ry="10"/><path d="M16 23v6"/><path d="M11 29h10"/><path d="M12 10c1-2 3-3 5-3"/>',
    tweezers: '<path d="M9 4l7 14M23 4l-7 14"/><path d="M16 18v10"/><path d="M13 28h6"/>',
    swatch: '<path d="M5 13h22v6H5z"/><path d="M10 19v7M16 19v7M22 19v7"/>',
    sun: '<circle cx="16" cy="16" r="6"/><path d="M16 3v3M16 26v3M3 16h3M26 16h3M7 7l2 2M23 7l-2 2M7 25l2-2M23 25l-2-2"/>',
    /* technology: devices, network, security and media, one drawing each so
       a tech word never borrows a picture from another topic. */
    phone: '<rect x="9" y="4" width="14" height="24" rx="3"/><path d="M14 7h4"/><circle cx="16" cy="24" r="1"/>',
    laptop: '<rect x="6" y="7" width="20" height="13" rx="2"/><path d="M4 24h24l-2 3H6z"/>',
    tablet: '<rect x="6" y="4" width="20" height="24" rx="3"/><path d="M14 24h4"/>',
    screen: '<rect x="4" y="6" width="24" height="16" rx="2"/><path d="M12 26h8M16 22v4"/>',
    plug: '<path d="M11 4v6M21 4v6"/><path d="M8 10h16v4a8 8 0 0 1-16 0z"/><path d="M16 22v6"/>',
    battery: '<rect x="3" y="10" width="22" height="12" rx="3"/><path d="M28 14v4"/><path d="M7 14v4M12 14v4"/>',
    wifi: '<path d="M4 13a17 17 0 0 1 24 0"/><path d="M8 18a11 11 0 0 1 16 0"/><path d="M12 22a6 6 0 0 1 8 0"/><circle cx="16" cy="26" r="1.4"/>',
    router: '<rect x="4" y="17" width="24" height="9" rx="2"/><path d="M9 21h.01M13 21h.01"/><path d="M10 13l-2-4M22 13l2-4"/>',
    browser: '<rect x="4" y="6" width="24" height="20" rx="3"/><path d="M4 12h24"/><path d="M8 9h.01M11 9h.01"/>',
    link: '<path d="M13 19l-2 2a4 4 0 0 1-6-6l3-3"/><path d="M19 13l2-2a4 4 0 0 0-6-6l-3 3"/><path d="M12 20l8-8"/>',
    lock: '<rect x="7" y="14" width="18" height="13" rx="3"/><path d="M11 14V9a5 5 0 0 1 10 0v5"/><path d="M16 19v3"/>',
    key: '<circle cx="11" cy="11" r="5"/><path d="M15 15l10 10"/><path d="M22 22l3-3M19 19l3-3"/>',
    shield: '<path d="M16 3l11 4v9c0 6-5 10-11 13-6-3-11-7-11-13V7z"/><path d="M11 16l4 4 6-7"/>',
    bug: '<rect x="9" y="10" width="14" height="14" rx="7"/><path d="M16 4v6M6 14h3M23 14h3M6 22h3M23 22h3M9 7l2 2M23 7l-2 2"/>',
    folder: '<path d="M4 9h9l2 3h13v14H4z"/>',
    cloud: '<path d="M9 22a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8z"/>',
    mail: '<rect x="3" y="7" width="26" height="18" rx="3"/><path d="M4 9l12 9 12-9"/>',
    camera: '<rect x="3" y="9" width="26" height="16" rx="3"/><circle cx="16" cy="17" r="5"/><path d="M11 9l2-3h6l2 3"/>',
    robot: '<rect x="6" y="10" width="20" height="15" rx="4"/><circle cx="12" cy="17" r="1.6"/><circle cx="20" cy="17" r="1.6"/><path d="M16 10V5M12 22h8"/>',
    clock: '<circle cx="16" cy="16" r="12"/><path d="M16 9v7l5 3"/>',
    chip: '<rect x="8" y="8" width="16" height="16" rx="2"/><path d="M13 8V4M19 8V4M13 28v-4M19 28v-4M8 13H4M8 19H4M28 13h-4M28 19h-4"/>',
    bell: '<path d="M8 22V15a8 8 0 0 1 16 0v7l2 3H6z"/><path d="M13 27c1.5 2 4.5 2 6 0"/>',
    speaker: '<rect x="7" y="4" width="18" height="24" rx="3"/><circle cx="16" cy="18" r="5"/><circle cx="16" cy="9" r="1.4"/>',
    watch: '<rect x="9" y="9" width="14" height="14" rx="4"/><path d="M12 9V4h8v5M12 23v5h8v-5"/><path d="M16 13v3l2 2"/>',
    usb: '<path d="M16 4v20"/><path d="M12 10h8l-4-6z"/><circle cx="16" cy="26" r="2"/><path d="M10 18h12"/>',
    download: '<path d="M16 4v16"/><path d="M10 14l6 6 6-6"/><path d="M5 26h22"/>',
    bluetooth: '<path d="M10 8l12 16M22 8L10 24"/><path d="M16 4v24l6-4-12-16 12 16"/>',
    video: '<rect x="3" y="9" width="18" height="14" rx="3"/><path d="M21 14l7-4v12l-7-4z"/>',
    /* entertainment: screens, stages, shelves and hands. One drawing per
       word, so a films stage never shows a football where a screen belongs. */
    film: '<rect x="3" y="7" width="26" height="18" rx="3"/><path d="M9 7v18M23 7v18"/><path d="M3 12h6M3 20h6M23 12h6M23 20h6"/>',
    story: '<path d="M6 5h20v22H6z"/><path d="M10 11h12M10 16h12M10 21h7"/>',
    mask: '<path d="M4 8c4 3 20 3 24 0 0 8-2 14-6 16-4 2-8 2-12 0-4-2-6-8-6-16z"/><path d="M10 14c1-2 3-2 4 0M18 14c1-2 3-2 4 0"/><path d="M12 22c2 1 6 1 8 0"/>',
    clapper: '<rect x="4" y="12" width="24" height="16" rx="2"/><path d="M4 12l4-6 24 4-4 6z"/><path d="M10 10l2 3M16 11l2 3M22 12l2 3"/>',
    tv: '<rect x="3" y="8" width="26" height="16" rx="3"/><path d="M11 28h10M16 24v4"/><path d="M13 8l3-4 3 4"/>',
    calendar: '<rect x="4" y="6" width="24" height="22" rx="3"/><path d="M4 12h24M10 3v6M22 3v6"/><path d="M9 17h.01M16 17h.01M23 17h.01"/>',
    cliff: '<path d="M3 28V10h8v6h6v12z"/><path d="M22 6v8"/>',
    branch: '<path d="M8 28V16c0-6 8-6 8-12"/><path d="M24 28V16c0-6-8-6-8-12"/>',
    ticket: '<path d="M3 9h9a4 4 0 0 0 8 0h9v14h-9a4 4 0 0 0-8 0H3z"/><path d="M14 9v14"/>',
    popcorn: '<path d="M6 12h20l-2 16H8z"/><path d="M6 12c-2-3 1-6 4-5 0-3 4-4 6-2 2-2 6-1 6 2 3-1 6 2 4 5"/><path d="M11 18h.01M16 22h.01M21 18h.01"/>',
    seat: '<path d="M9 18V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v10"/><path d="M6 18h20v6H6z"/><path d="M9 24v5M23 24v5"/>',
    music: '<circle cx="11" cy="24" r="4"/><circle cx="24" cy="20" r="4"/><path d="M15 24V7l13-3v16"/>',
    disc: '<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="3"/><path d="M16 4a12 12 0 0 1 10 6"/>',
    drum: '<ellipse cx="16" cy="10" rx="10" ry="4"/><path d="M6 10v10c0 2 4 4 10 4s10-2 10-4V10"/><path d="M6 14c0 2 4 4 10 4s10-2 10-4"/>',
    guitar: '<path d="M6 26a6 6 0 0 1 0-9c2-2 3-1 4-3l5-5 4 4-5 5c-2 1-1 2-3 4a6 6 0 0 1-5 4z"/><path d="M17 11l8-8"/><path d="M20 5l4 4"/>',
    piano: '<rect x="4" y="9" width="24" height="17" rx="2"/><path d="M9 9v10M14 9v10M19 9v10M24 9v10M4 19h24"/>',
    violin: '<path d="M10 24a7 7 0 0 1 0-11c2-2 3-1 5-3l6-6"/><path d="M21 4l7 7"/><path d="M13 17h6"/>',
    trumpet: '<path d="M4 13h14l8-4v14l-8-4H4z"/><path d="M8 15v4M12 14v6"/><path d="M26 11v10"/>',
    mic: '<rect x="12" y="4" width="8" height="14" rx="4"/><path d="M7 15a9 9 0 0 0 18 0M16 24v5M12 29h8"/>',
    stage: '<path d="M3 5h26"/><path d="M6 5c2 6 2 12 0 18M26 5c-2 6-2 12 0 18"/><path d="M11 5c1 5 1 9 0 13M21 5c-1 5-1 9 0 13"/><path d="M4 28h24"/>',
    audience: '<circle cx="8" cy="12" r="3"/><circle cx="16" cy="10" r="3"/><circle cx="24" cy="12" r="3"/><path d="M3 26c0-4 2-6 5-6s5 2 5 6M11 26c0-4 2-6 5-6s5 2 5 6M19 26c0-4 2-6 5-6"/>',
    pin: '<path d="M16 28s10-9 10-16a10 10 0 0 0-20 0c0 7 10 16 10 16z"/><circle cx="16" cy="12" r="3.5"/>',
    tent: '<path d="M16 5L3 28h26z"/><path d="M16 12l-6 16M16 12l6 16"/>',
    pen: '<path d="M6 26l2-6 14-14 4 4-14 14z"/><path d="M19 9l4 4M8 20l4 4"/>',
    bookmark: '<path d="M9 4h14v24l-7-5-7 5z"/>',
    shelf: '<path d="M4 8h24M4 20h24M4 28V4M28 28V4"/><path d="M9 8v6M13 8v6M17 8v6"/>',
    castle: '<path d="M6 28V12h4V8h4v4h4V8h4v4h4v16z"/><path d="M13 28v-6h6v6"/>',
    moon: '<path d="M20 4a12 12 0 1 0 8 20A13 13 0 0 1 20 4z"/>',
    spiral: '<path d="M16 16c0-2 2-3 4-2s2 4 0 6-6 2-8-1-1-7 3-9 9-1 11 4"/>',
    quote: '<path d="M9 8c-3 1-5 4-5 8v6h7v-8H7c0-2 1-4 3-5zM24 8c-3 1-5 4-5 8v6h7v-8h-4c0-2 1-4 3-5z"/>',
    gamepad: '<path d="M9 11h14a5 5 0 0 1 5 5v3a4 4 0 0 1-7 2l-1-1h-8l-1 1a4 4 0 0 1-7-2v-3a5 5 0 0 1 5-5z"/><path d="M11 16h4M13 14v4"/><circle cx="21" cy="16" r="1.6"/>',
    console: '<rect x="5" y="9" width="22" height="16" rx="3"/><path d="M10 17h4M12 15v4"/><circle cx="21" cy="17" r="1.6"/><path d="M9 29h14"/>',
    stairs: '<path d="M4 28h7v-7h7v-7h7V7h7"/>',
    person: '<circle cx="16" cy="10" r="5"/><path d="M6 28c0-6 4-10 10-10s10 4 10 10"/>',
    dice: '<rect x="5" y="5" width="22" height="22" rx="4"/><circle cx="11" cy="11" r="1.6"/><circle cx="21" cy="11" r="1.6"/><circle cx="16" cy="16" r="1.6"/><circle cx="11" cy="21" r="1.6"/><circle cx="21" cy="21" r="1.6"/>',
    box: '<path d="M4 12l12-6 12 6v12l-12 6-12-6z"/><path d="M4 12l12 6 12-6M16 18v12"/>',
    puzzle: '<path d="M6 6h6a3 3 0 0 1 6 0h6v6a3 3 0 0 0 0 6v6h-6a3 3 0 0 1-6 0H6v-6a3 3 0 0 0 0-6z"/>',
    group: '<circle cx="11" cy="10" r="3.5"/><circle cx="21" cy="10" r="3.5"/><path d="M4 26c0-5 3-8 7-8s7 3 7 8M14 26c0-5 3-8 7-8s7 3 7 8"/>',
    thumb: '<path d="M10 14v14H5V14z"/><path d="M10 14l5-9c2 0 3 1 3 3v5h6a3 3 0 0 1 3 3l-2 9a3 3 0 0 1-3 2h-9z"/>',
    alert: '<path d="M16 4l12 22H4z"/><path d="M16 12v6M16 22h.01"/>',
    arrow: '<path d="M16 27V6"/><path d="M8 14l8-8 8 8"/>',
    gem: '<path d="M10 6h12l6 8-12 14L4 14z"/><path d="M4 14h24M10 6l6 8 6-8M16 14v14"/>',
    wave: '<path d="M12 26V14a2.5 2.5 0 0 1 5 0v6M17 20v-9a2.5 2.5 0 0 1 5 0v9"/><path d="M22 20v-5a2.5 2.5 0 0 1 5 0v9c0 4-3 7-7 7h-2c-3 0-5-2-7-4"/><path d="M5 6l2 2M3 12h3M8 2l1 2"/>',
    handshake: '<path d="M3 16l6-6 5 5 3-2 3 2 5-5 6 6"/><path d="M9 10v9a3 3 0 0 0 6 0M23 10v9a3 3 0 0 1-6 0"/>',
    nod: '<circle cx="16" cy="8" r="4"/><path d="M6 28c0-5 4-8 10-8s10 3 10 8"/><path d="M13 13l3 4 3-4"/>',
    shrug: '<circle cx="16" cy="8" r="4"/><path d="M9 28c0-6 3-9 7-9s7 3 7 9"/><path d="M3 16l3-3 3 3M23 16l3-3 3 3"/>',
    smile: '<circle cx="16" cy="16" r="12"/><path d="M11 13h.01M21 13h.01"/><path d="M11 20c1 2 3 3 5 3s4-1 5-3"/>',
    frown: '<circle cx="16" cy="16" r="12"/><path d="M11 13h.01M21 13h.01"/><path d="M11 23c1-2 3-3 5-3s4 1 5 3"/>',
    quiet: '<path d="M4 12h4l6-5v18l-6-5H4z"/><path d="M20 11l6 10M26 11l-6 10"/>',
    door: '<path d="M8 28V5h13v23"/><path d="M4 28h24"/><circle cx="16.5" cy="17" r="1.2"/>',
    family: '<circle cx="16" cy="7" r="3"/><circle cx="7" cy="12" r="2.5"/><circle cx="25" cy="12" r="2.5"/><path d="M10 27c0-4 3-6 6-6s6 2 6 6"/><path d="M2 27c0-3 2-5 5-5M30 27c0-3-2-5-5-5"/>',
    hug: '<path d="M16 27s-9-6-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 12-9 12z"/><path d="M4 10l4 3M28 10l-4 3"/>',
    heartbreak: '<path d="M16 27s-9-6-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 12-9 12z"/><path d="M16 12l-2 4 4 2-2 4"/>',
    argue: '<path d="M3 6h14v10H9l-4 4v-4H3z"/><path d="M15 16h14v10h-4l-4 4v-4h-6z"/>',
    hand: '<path d="M10 20V11a2.5 2.5 0 0 1 5 0v5M15 16V8a2.5 2.5 0 0 1 5 0v8M20 16v-5a2.5 2.5 0 0 1 5 0v9c0 5-3 7-7 7s-7-3-9-6l-2-3a2.5 2.5 0 0 1 4-3l2 3"/>',
    shirt: '<path d="M12 4l4 3 4-3 6 4-3 6-3-2v16H12V12l-3 2-3-6z"/>',
    balloon: '<path d="M16 4a7 7 0 0 1 7 7c0 5-4 8-7 8s-7-3-7-8a7 7 0 0 1 7-7z"/><path d="M16 19v3c0 3 3 4 3 7"/>',
    gift: '<rect x="4" y="12" width="24" height="15" rx="2"/><path d="M4 18h24M16 12v15"/><path d="M16 12c-2-4-8-5-8-1s8 1 8 1zM16 12c2-4 8-5 8-1s-8 1-8 1z"/>',
    candle: '<rect x="12" y="12" width="8" height="16" rx="2"/><path d="M16 12V7"/><path d="M16 3c2 2 2 3 0 4-2-1-2-2 0-4z"/><path d="M8 28h16"/>',
    confetti: '<path d="M5 27l6-10 10 6-10 6z"/><path d="M18 6l2 3M24 9h3M22 14l3 2M12 4v3M6 10l-2 2"/>',
    sorry: '<path d="M22 6a11 11 0 1 0-8 17"/><circle cx="12" cy="13" r=".8"/><circle cx="20" cy="13" r=".8"/><path d="M12 19c1-2 3-3 4-3s3 1 4 3"/><path d="M25 4l3 3M3 27l3-3"/>',
    chat: '<path d="M4 6h24v16H12l-6 5v-5H4z"/><path d="M10 12h12M10 17h8"/>',
    basket: '<path d="M4 14h24l-3 12H7z"/><path d="M10 14l3-8M22 14l-3-8"/><path d="M4 14h24"/>',
    bowl: '<path d="M4 14h24c0 7-5 11-12 11S4 21 4 14z"/><path d="M2 14h28"/>',
    plate: '<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="7"/><path d="M16 9v14"/>',
    /* food: the produce, the pantry, the tools, the table. One drawing per
       word, so a food stage never shows a football where a pot should be. */
    apple: '<path d="M16 11c-4-3-9-1-9 5 0 6 4 10 6 10 1 0 2-1 3-1s2 1 3 1c2 0 6-4 6-10 0-6-5-8-9-5z"/><path d="M16 11V6"/><path d="M16 6c2-3 5-3 6-2-1 3-3 4-6 2z"/>',
    tomato: '<circle cx="16" cy="20" r="9"/><path d="M16 11V6"/><path d="M11 10l5-3 5 3"/>',
    onion: '<path d="M16 7c5 0 8 5 8 10s-4 8-8 8-8-3-8-8 3-10 8-10z"/><path d="M16 7V3"/><path d="M12 21c2-4 2-9 0-12M20 21c-2-4-2-9 0-12"/>',
    garlic: '<path d="M16 5c3 3 3 6 2 8 3 1 5 4 5 7 0 4-3 6-7 6s-7-2-7-6c0-3 2-6 5-7-1-2-1-5 2-8z"/><path d="M16 14v6"/>',
    carrot: '<path d="M20 8l4 4-12 12-4-4z"/><path d="M20 8c0-3 2-5 5-5-1 3-2 4-5 5z"/><path d="M15 13l4 4"/>',
    leaf: '<path d="M6 26c0-11 7-18 20-19 1 13-6 20-17 20"/><path d="M9 23c4-5 8-8 13-10"/>',
    bag: '<path d="M7 11h18l-2 17H9z"/><path d="M12 11V8a4 4 0 0 1 8 0v3"/>',
    sugar: '<rect x="7" y="7" width="18" height="18" rx="3"/><path d="M12 13h.01M20 13h.01M12 20h.01M20 20h.01M16 16h.01"/>',
    salt: '<path d="M11 4h10l-2 8H13z"/><path d="M10 12h12l2 16H8z"/><path d="M13 18h.01M19 18h.01M16 23h.01"/>',
    rice: '<path d="M4 19h24c0 6-5 9-12 9S4 25 4 19z"/><path d="M9 15l2-3M16 14l1-4M23 15l-1-3"/>',
    egg: '<path d="M16 4c5 6 7 10 7 14a7 7 0 0 1-14 0c0-4 2-8 7-14z"/>',
    butter: '<path d="M4 14l10-6 14 4-10 7z"/><path d="M4 14v5l14 6 10-7v-5"/><path d="M14 8v11"/>',
    pot: '<path d="M6 12h20v9a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z"/><path d="M4 12h24"/><path d="M12 8V5M20 8V5"/>',
    pan: '<circle cx="13" cy="19" r="8"/><path d="M20 15l9-4"/>',
    oven: '<rect x="4" y="6" width="24" height="22" rx="3"/><path d="M4 13h24"/><circle cx="9" cy="9.5" r="1"/><path d="M10 20h12"/>',
    knife: '<path d="M4 22L22 4l6 6-18 18H4z"/><path d="M11 15l6 6"/>',
    cutting: '<rect x="3" y="8" width="26" height="16" rx="3"/><circle cx="24" cy="16" r="1.6"/><path d="M8 14h10M8 18h7"/>',
    whisk: '<path d="M16 3v6"/><path d="M11 9c-1 8 2 13 5 20 3-7 6-12 5-20"/><path d="M13 12c0 6 1 10 3 17M19 12c0 6-1 10-3 17"/>',
    book: '<path d="M5 6h9a4 4 0 0 1 4 4v18a4 4 0 0 0-4-4H5z"/><path d="M27 6h-9a4 4 0 0 0-4 4v18a4 4 0 0 1 4-4h9z"/>',
    spoon: '<ellipse cx="11" cy="9" rx="4" ry="6"/><path d="M13 14l8 14"/>',
    cup: '<path d="M7 9h16v9a6 6 0 0 1-12 0z"/><path d="M23 11h3a3 3 0 0 1 0 6h-3"/><path d="M6 27h20"/>',
    lemon: '<ellipse cx="16" cy="16" rx="10" ry="7" transform="rotate(-25 16 16)"/><path d="M9 9l2 2"/>',
    chili: '<path d="M21 5c4 3 4 9 0 13-4 4-10 6-14 5 6-2 10-5 12-9"/><path d="M21 5l2-2"/>',
    milk: '<path d="M10 4h8l3 6v18H7V10z"/><path d="M7 12h14"/><path d="M13 18h4"/>',
    meat: '<path d="M9 13c0-4 3-6 7-6s7 2 7 6-3 8-7 8-7-4-7-8z"/><path d="M6 24l6-6"/><circle cx="10" cy="20" r="3"/>',
    bread: '<path d="M5 14c0-4 3-6 11-6s11 2 11 6v8a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M10 12v14M16 11v15M22 12v14"/>',
    cart: '<path d="M4 6h4l4 14h13"/><circle cx="11" cy="25" r="2"/><circle cx="23" cy="25" r="2"/><path d="M9 10h18l-2 8H11"/>',
    receipt: '<path d="M8 4h16v24l-4-3-4 3-4-3-4 3z"/><path d="M12 10h8M12 15h8M12 20h5"/>',
    tag: '<path d="M4 16L16 4h10v10L14 26z"/><circle cx="21" cy="9" r="2"/>',
    cake: '<path d="M6 18c0-3 2-5 10-5s10 2 10 5v8H6z"/><path d="M6 18h20"/><path d="M16 13V8"/><path d="M16 6c2 0 2 2 0 2"/>',
    coin: '<circle cx="16" cy="16" r="11"/><path d="M16 10v12M13 13h6M13 19h6"/>',
    menu: '<rect x="6" y="4" width="20" height="24" rx="3"/><path d="M11 11h10M11 16h10M11 21h6"/>',
    bill: '<path d="M6 5h20v22H6z"/><path d="M10 11h12M10 16h8M10 21h12"/>',
    flame: '<path d="M16 4c5 5 7 8 7 12a7 7 0 0 1-14 0c0-3 2-5 4-7 0 3 1 4 2 4 0-3 0-6 1-9z"/>',
    ball: '<circle cx="16" cy="16" r="11"/><path d="M5 12c6 3 16 3 22 0"/><path d="M5 20c6-3 16-3 22 0"/>',
    soccer: '<circle cx="16" cy="16" r="12"/><path d="M16 9l6 4-2.3 7h-7.4L10 13z"/><path d="M16 4v5M4.5 13H10M8 26l3.7-6M24.5 26l-4-6M27.5 13h-5"/>',
    football: '<ellipse cx="16" cy="16" rx="12" ry="7.5" transform="rotate(-20 16 16)"/><path d="M12 18l8-4M11 15l1 1M14 13l1 1M17 19l1 1"/>',
    basketball: '<circle cx="16" cy="16" r="11"/><path d="M5 16h22M16 5v22"/><path d="M8.5 8.5c5 4 5 11 0 15"/><path d="M23.5 8.5c-5 4-5 11 0 15"/>',
    volleyball: '<circle cx="16" cy="16" r="11"/><path d="M6 12c6 6 13 8 20 8"/><path d="M12 5c-2 8 0 14 6 20"/><path d="M24 8c-6 6-10 10-13 18"/>',
    rugby: '<ellipse cx="16" cy="16" rx="12" ry="7.5" transform="rotate(25 16 16)"/><path d="M13 16h6M16 13v6"/>',
    cricket: '<path d="M20 5l5 3-9 18-5-3z"/><circle cx="9" cy="9" r="2.4"/>',
    baseball: '<circle cx="16" cy="16" r="11"/><path d="M9 7c4 5 4 13 0 18"/><path d="M23 7c-4 5-4 13 0 18"/>',
    handball: '<circle cx="16" cy="15" r="6"/><path d="M5 9c3 4 7 6 11 6s8-2 11-6"/><path d="M5 23c3-4 7-6 11-6s8 2 11 6"/>',
    stick: '<path d="M8 6l8 20"/><path d="M8 26h6"/><circle cx="23" cy="24" r="2.4"/>',
    tennis: '<ellipse cx="14" cy="12" rx="7" ry="8"/><path d="M14 20v9"/><circle cx="24" cy="24" r="2.4"/>',
    racket: '<ellipse cx="16" cy="11" rx="6" ry="8"/><path d="M16 19v9M12 11h8M16 6v10"/>',
    paddle: '<ellipse cx="16" cy="11" rx="6" ry="7"/><path d="M16 18v9"/>',
    bat: '<path d="M22 4l6 6-14 14-6-6z"/><path d="M10 20l-4 8 8-4"/>',
    net: '<path d="M6 8v18M26 8v18M6 8h20"/><path d="M6 14h20M6 20h20M11 8v18M16 8v18M21 8v18"/>',
    goal: '<path d="M5 24V10h22v14"/><path d="M9 24V14h14v10M9 14h14"/>',
    hoop: '<rect x="4" y="5" width="12" height="9" rx="1"/><path d="M16 11h4"/><circle cx="22" cy="13" r="4"/>',
    gloves: '<path d="M11 14V9a2 2 0 0 1 4 0v4M15 13V7a2 2 0 0 1 4 0v6M19 14v-3a2 2 0 0 1 4 0v9a7 7 0 0 1-7 7h-1a7 7 0 0 1-7-7v-5a2 2 0 0 1 4 0"/>',
    helmet: '<path d="M6 18a10 10 0 0 1 20 0v3H6z"/><path d="M6 21h20"/>',
    goggles: '<circle cx="11" cy="16" r="4"/><circle cx="21" cy="16" r="4"/><path d="M15 16h2M7 16H5M25 16h2"/>',
    jersey: '<path d="M11 6l5 3 5-3 5 4-3 5-2-1v12H11V14l-2 1-3-5z"/>',
    shoes: '<path d="M4 21v-6l7 1 4 4h9a4 4 0 0 1 4 4v1H4z"/><path d="M11 15l-1 4M15 16l-1 4"/>',
    whistle: '<rect x="4" y="12" width="14" height="8" rx="4"/><circle cx="22" cy="20" r="4"/><path d="M18 12l7-3"/>',
    stopwatch: '<circle cx="16" cy="18" r="9"/><path d="M16 13v5l3 2M13 6h6M16 6v3"/>',
    medal: '<circle cx="16" cy="20" r="7"/><path d="M10 4l4 8M22 4l-4 8"/>',
    trophy: '<path d="M10 6h12v7a6 6 0 0 1-12 0z"/><path d="M10 8H6a4 4 0 0 0 4 4M22 8h4a4 4 0 0 1-4 4"/><path d="M16 19v6M11 26h10"/>',
    board: '<rect x="4" y="7" width="24" height="16" rx="2"/><path d="M8 18v-4M13 18v-7M18 18v-5M23 18v-8"/>',
    chart: '<path d="M6 26V8M6 26h20"/><rect x="10" y="16" width="4" height="7"/><rect x="17" y="12" width="4" height="11"/><rect x="24" y="19" width="3" height="4"/>',
    dumbbell: '<path d="M10 16h12"/><rect x="5" y="11" width="4" height="10" rx="1"/><rect x="23" y="11" width="4" height="10" rx="1"/>',
    team: '<circle cx="11" cy="12" r="4"/><circle cx="21" cy="12" r="4"/><path d="M4 24a7 7 0 0 1 14 0"/><path d="M14 24a7 7 0 0 1 14 0"/>',
    speech: '<path d="M6 8h20v12H14l-6 5v-5H6z"/>',
    heart: '<path d="M16 26S5 19 5 12a6 6 0 0 1 11-3 6 6 0 0 1 11 3c0 7-11 14-11 14z"/>',
    star: '<path d="M16 5l3.4 7 7.6 1-5.5 5.4 1.3 7.6L16 22l-6.8 3.6L10.5 18 5 13l7.6-1z"/>',
    target: '<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="6"/><circle cx="16" cy="16" r="1.6"/>',
    case: '<rect x="7" y="10" width="18" height="14" rx="3"/><path d="M12 10V8h8v2M7 17h18"/>',
    plane: '<path d="M28 5L4 14l9 3 3 9z"/><path d="M13 17l7-7"/>',
    passport: '<rect x="7" y="3" width="18" height="26" rx="3"/><circle cx="16" cy="12" r="4"/><path d="M11 22h10"/>',
    hotel: '<path d="M5 26V8h11v18"/><path d="M16 26V15h11v11"/><path d="M2 26h28"/><path d="M9 12h4M9 17h4M21 19h3M21 23h3"/>',
    map: '<path d="M4 8l8-4 8 4 8-4v20l-8 4-8-4-8 4z"/><path d="M12 4v20M20 8v20"/>',
    house: '<path d="M4 26V14L16 5l12 9v12z"/><path d="M12 26v-8h8v8"/>',
    body: '<circle cx="16" cy="7" r="3.4"/><path d="M16 11v9M11 15l5 2 5-2M12 29l4-9 4 9"/>',
    chair: '<path d="M9 4v13h14V4"/><path d="M9 17h14M10 17v11M22 17v11"/><path d="M9 22h14"/>',
    broom: '<path d="M22 4L12 16"/><path d="M12 15l-6 8 8-4z"/><path d="M9 21l-2 3M12 22l-1 3"/>',
    hammer: '<path d="M6 12l10-6 3 5-10 6z"/><path d="M10 16l-5 11"/>',
    drop: '<path d="M16 4s-8 9-8 14a8 8 0 0 0 16 0c0-5-8-14-8-14z"/>',
    fence: '<path d="M6 6v22M13 6v22M20 6v22M26 6v22"/><path d="M4 12h24M4 21h24"/>',
    stethoscope: '<path d="M9 5v8a5 5 0 0 0 10 0V5"/><path d="M9 5h2M17 5h2"/><path d="M14 18v5a4 4 0 0 0 8 0v-4"/><circle cx="22" cy="15" r="3"/>',
    pill: '<rect x="4" y="12" width="24" height="9" rx="4.5" transform="rotate(-35 16 16)"/><path d="M13 9l6 14"/>',
    mind: '<path d="M12 6a6 6 0 0 0-5 9 5 5 0 0 0 4 8h6a5 5 0 0 0 4-8 6 6 0 0 0-5-9z"/><path d="M16 6v17"/><path d="M12 12h4M16 17h4"/>',
    compass: '<circle cx="16" cy="16" r="11"/><path d="M20 12l-3 7-7 3 3-7z"/>',
    court: '<rect x="5" y="8" width="22" height="16"/><path d="M16 8v16"/><circle cx="16" cy="16" r="3"/>',
    pitch: '<rect x="4" y="9" width="24" height="14"/><path d="M16 9v14"/><circle cx="16" cy="16" r="2.6"/><path d="M4 12h4v8H4M28 12h-4v8h4"/>',
    track: '<ellipse cx="16" cy="16" rx="13" ry="9"/><ellipse cx="16" cy="16" rx="8" ry="5"/>',
    pool: '<path d="M4 12c4-3 8-3 12 0s8 3 12 0"/><path d="M4 20c4-3 8-3 12 0s8 3 12 0"/>',
    gym: '<rect x="5" y="7" width="22" height="18" rx="2"/><path d="M10 21v-6M15 21v-9M20 21v-4"/>',
    locker: '<rect x="6" y="5" width="20" height="22" rx="2"/><path d="M16 5v22M11 14h1M20 14h1"/>',
    stadium: '<ellipse cx="16" cy="16" rx="13" ry="9"/><ellipse cx="16" cy="16" rx="7" ry="4"/>',
    ring: '<rect x="5" y="9" width="22" height="16"/><path d="M5 14h22M5 19h22"/>',
    golf: '<path d="M10 26V6"/><path d="M10 6l9 3-9 3"/><ellipse cx="20" cy="25" rx="7" ry="2.5"/><circle cx="18" cy="23" r="1.6"/>',
    archery: '<path d="M9 4a14 14 0 0 1 0 24"/><path d="M6 16h20"/><path d="M23 12l4 4-4 4"/>',
    bowling: '<path d="M14 8a4 4 0 1 1 8 0c0 3-3 5-3 9 0 4 3 6 3 9a4 4 0 0 1-8 0c0-3 3-5 3-9 0-4-3-6-3-9z"/><circle cx="8" cy="22" r="4"/>',
    swimming: '<circle cx="9" cy="14" r="2.6"/><path d="M11 16c4-2 8-2 12 0"/><path d="M4 22c4-3 8-3 12 0s8 3 12 0"/>',
    diving: '<path d="M4 10h7l-2 4H4z"/><path d="M13 8c3 0 4 3 6 5l2 3"/><path d="M5 22h22"/>',
    surfing: '<path d="M4 19c4-6 8-6 12 0"/><path d="M16 19l4-8"/><rect x="7" y="24" width="19" height="3" rx="1.5" transform="rotate(-15 16 25)"/>',
    sailing: '<path d="M16 5v15"/><path d="M16 6l9 12h-9z"/><path d="M6 22h20l-3 5H9z"/>',
    rowing: '<path d="M4 20h24l-4 6H8z"/><path d="M18 20l6-12"/><circle cx="24" cy="6" r="2"/>',
    kayak: '<path d="M4 20c8 5 16 5 24 0"/><path d="M4 20c8-4 16-4 24 0"/><path d="M16 6v14M11 12h10"/>',
    boxing: '<path d="M11 6h6a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5h-2v6h-4v-6h-1a4 4 0 0 1-4-4v-6a4 4 0 0 1 4-4z"/>',
    fencing: '<path d="M6 26l14-14"/><path d="M22 8l4 4"/><path d="M16 12l4 4"/><circle cx="26" cy="6" r="2"/>',
    bike: '<circle cx="9" cy="22" r="5"/><circle cx="23" cy="22" r="5"/><path d="M9 22l5-7h6l3 7M14 15l-2-4h4"/>',
    climbing: '<path d="M5 4v24h22"/><circle cx="20" cy="10" r="2"/><path d="M20 12v6M17 15h6M20 18l-3 6M20 18l3 6"/>',
    skiing: '<path d="M4 25l20-7"/><path d="M9 28l20-7"/><circle cx="20" cy="8" r="2.4"/><path d="M19 11l-4 7 4 3M15 18l-3 5M19 15l5 4"/>',
    snowboard: '<rect x="4" y="17" width="24" height="5" rx="2.5" transform="rotate(-12 16 19)"/><circle cx="18" cy="8" r="2.2"/><path d="M18 10l-2 6M16 16l4 2"/>',
    skate: '<rect x="6" y="14" width="20" height="4" rx="2"/><circle cx="11" cy="22" r="2"/><circle cx="21" cy="22" r="2"/><path d="M10 14l3-4h6l3 4"/>',
    iceskating: '<path d="M11 5v13l7 4"/><path d="M6 24h20"/><path d="M11 18l-4 6"/>',
    horse: '<path d="M8 24l3-8 5-4 6 1 3 4-2 7"/><circle cx="21" cy="9" r="2.4"/><path d="M14 24v4M22 24v4"/>',
    replay: '<path d="M26 16a10 10 0 1 1-3-7"/><path d="M26 6v6h-6"/>',
    stretch: '<circle cx="10" cy="8" r="2.6"/><path d="M10 11v7"/><path d="M4 14l6-2 6 3 5-2"/><path d="M10 18l-4 8M10 18l5 8"/>',
    running: '<circle cx="19" cy="7" r="3"/><path d="M17 11l-3 6 4 3 2-5 4 1"/><path d="M14 17l-5 3M18 20l-2 6M18 20l4 5"/>',
    gymnastics: '<circle cx="16" cy="9" r="2.6"/><path d="M16 12c-5 2-5 8 0 10 5-2 5-8 0-10z"/><path d="M10 26c3-2 9-2 12 0"/>',
    /* nature: the living world, drawn in the same one-stroke style as the
       rest, so a leaf, a river and a paw read at 16px and take the theme's
       colour instead of carrying a flat photograph into a line-art panel. */
    paw: '<circle cx="11" cy="10" r="2.4"/><circle cx="16" cy="7.6" r="2.4"/><circle cx="21" cy="10" r="2.4"/><path d="M8.5 17c0-3 3.6-6 7.5-6s7.5 3 7.5 6-3.4 6-7.5 6-7.5-3-7.5-6z"/>',
    bird: '<path d="M4 20c4 1 7-1 9-5l3-6 3 4h5"/><path d="M12 19c1 3 4 5 8 4-2 2-6 3-9 1"/><circle cx="23" cy="11" r=".9"/>',
    fish: '<path d="M4 16c4-5 10-6 14-3 2 1 4 1 6-1-1 3-1 5 0 8-2-2-4-2-6-1-4 3-10 2-14-3z"/><circle cx="9" cy="15" r=".9"/>',
    tree: '<path d="M16 4l7 10h-4l5 7H8l5-7h-4z"/><path d="M16 21v7"/>',
    rain: '<path d="M9 15a4.5 4.5 0 0 1 0-9 6.5 6.5 0 0 1 12 1.6A3.6 3.6 0 0 1 23 15z"/><path d="M10 19l-2 5M16 19l-2 5M22 19l-2 5"/>',
    snow: '<path d="M16 4v24M5.5 10l21 12M26.5 10l-21 12"/><path d="M13 6l3 3 3-3M13 26l3-3 3 3"/>',
    thermometer: '<path d="M14 4h4v15a4 4 0 1 1-4 0z"/><circle cx="16" cy="24" r="2"/><path d="M16 19V9"/>',
    mountain: '<path d="M3 26l8-14 5 8 4-6 8 12z"/><path d="M8 18l3-2 3 3"/>',
    river: '<path d="M3 8c5 0 5 5 10 5s5-5 10-5"/><path d="M3 16c5 0 5 5 10 5s5-5 10-5"/><path d="M3 24c5 0 5 5 10 5"/>',
    recycle: '<path d="M8 20l-3-5 4-7 3 5"/><path d="M20 8l5 3-4 8-4-2"/><path d="M12 26h9l3-5"/><path d="M8 20l4 1"/>',
    sprout: '<path d="M16 28V13"/><path d="M16 16c-6 0-9-3-9-8 5 0 9 3 9 8z"/><path d="M16 20c6 0 9-3 9-8-5 0-9 3-9 8z"/>',
    tractor: '<circle cx="9" cy="22" r="4"/><circle cx="23" cy="24" r="3"/><path d="M5 18v-5h8l3 6"/><path d="M16 13V7h5v5"/><path d="M13 13h9"/>',
    factory: '<path d="M4 26V13l7 4v-4l7 4V9h6v17z"/><path d="M8 21h.01M13 21h.01M18 21h.01"/><path d="M24 9V4"/>',
    trash: '<path d="M6 9h20"/><path d="M10 9V6h12v3"/><path d="M8 9l2 17h12l2-17"/><path d="M13 13v9M19 13v9"/>',
    globe: '<circle cx="16" cy="16" r="11"/><path d="M5 16h22"/><path d="M16 5c4 4 4 18 0 22M16 5c-4 4-4 18 0 22"/>',
    quake: '<path d="M3 20h6l3-6 4 12 3-8 3 2h6"/><path d="M8 8l3 3M21 8l-3 3"/>',
    /* fashion: garments, shoes, the shop and the wardrobe, one drawing each so
       a shirt, a boot and a care label never borrow another topic's picture. */
    trousers: '<path d="M9 4h14l1 24h-6l-2-14-2 14H8z"/><path d="M9 8h14"/>',
    skirt: '<path d="M10 6h12l4 20H6z"/><path d="M10 10h12"/>',
    dress: '<path d="M11 4h10l-1 6 5 16H7l5-16z"/><path d="M12 12h8"/>',
    jacket: '<path d="M12 5L7 8v18h5V5z"/><path d="M20 5l5 3v18h-5V5z"/><path d="M12 5h8"/>',
    coat: '<path d="M12 4h8l4 4v20h-6V11h-4v17H8V8z"/><path d="M16 4v7"/>',
    belt: '<rect x="4" y="12" width="24" height="8" rx="2"/><rect x="13" y="10" width="6" height="12" rx="1"/>',
    scarf: '<path d="M9 5h14v6H9z"/><path d="M12 11v14l4 3 4-3V11"/>',
    hat: '<path d="M10 14l2-8h8l2 8"/><path d="M4 20c0-3 5-6 12-6s12 3 12 6-5 4-12 4S4 23 4 20z"/>',
    sunglasses: '<circle cx="10" cy="16" r="5"/><circle cx="22" cy="16" r="5"/><path d="M15 15h2M5 13l-2-2M27 13l2-2"/>',
    handbag: '<path d="M6 13h20l-2 15H8z"/><path d="M12 13V9a4 4 0 0 1 8 0v4"/>',
    boot: '<path d="M10 4h6v14h8v8H10z"/><path d="M10 18h14"/><path d="M12 4v14"/>',
    sneaker: '<path d="M4 20l2-8 6 2 4-4 8 6 4 4v4H6z"/><path d="M4 22h24"/><path d="M12 14l2 4"/>',
    sandal: '<path d="M5 22c0-6 4-10 11-10s11 4 11 10"/><path d="M8 18l8-4 8 4"/><path d="M5 24h22"/>',
    heel: '<path d="M5 24c0-8 6-14 14-14l4 12"/><path d="M5 24h16"/><path d="M23 22l3 3"/>',
    lace: '<path d="M4 20c4-8 10-8 12 0 2-8 8-8 12 0"/><path d="M4 20l-1 4M28 20l1 4"/><path d="M9 16l2 3M23 16l-2 3"/>',
    sole: '<path d="M4 20c0-4 3-6 8-7l8-2c4-1 7 1 8 5v4H4z"/><path d="M4 22h24"/>',
    fitting: '<path d="M8 5h16v22H8z"/><path d="M8 5c0 4-3 4-3 8h3M24 5c0 4 3 4 3 8h-3"/><path d="M14 12h4"/>',
    rack: '<path d="M5 26V9a4 4 0 0 1 4-4h14"/><path d="M5 26h24"/><path d="M12 9v5M18 9v5"/>',
    tape: '<path d="M6 22l10-10"/><circle cx="10" cy="8" r="5"/><path d="M14 22h12"/>',
    needle: '<path d="M26 4L8 22"/><path d="M8 22l-3 6 6-3"/><circle cx="24" cy="6" r="2"/>',
    thread: '<circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="3"/><path d="M16 6c4 6-4 10 0 20"/>',
    stripe: '<path d="M9 4L5 28M17 4l-4 24M25 4l-4 24M33 4l-4 24"/>',
    check: '<path d="M4 10h24M4 20h24"/><path d="M10 4v24M20 4v24"/>',
    floral: '<circle cx="16" cy="12" r="3"/><path d="M16 9c2-4 6-3 6 1s-4 4-6 2M16 9c-2-4-6-3-6 1s4 4 6 2M16 15c2 4 6 3 6-1s-4-4-6-2M16 15c-2 4-6 3-6-1s4-4 6-2"/><path d="M16 15v13"/>',
    trend: '<path d="M4 24l7-8 5 4 8-11 4 3"/><path d="M24 9h4v4"/>',
    hanger: '<path d="M16 8a3 3 0 1 1 3 3c-2 0-3 1-3 3"/><path d="M16 14L4 23h24z"/>',
    washer: '<rect x="5" y="4" width="22" height="24" rx="3"/><circle cx="16" cy="18" r="6"/><path d="M9 8h.01M13 8h.01"/>',
    iron: '<path d="M5 24h22l-2-8H12l-2 4H5z"/><path d="M12 16c0-5 4-8 9-8h3"/><path d="M22 20h4"/>',
    stain: '<path d="M16 4c5 7 8 10 8 14a8 8 0 0 1-16 0c0-4 3-7 8-14z"/><path d="M13 19a3 3 0 0 0 3 3"/>',
    suit: '<path d="M11 4h10l-2 7 4 15H9l4-15z"/><path d="M13 11l3 4 3-4"/><path d="M16 15v9"/>',
    tie: '<path d="M13 4h6l-1 4-2 2-2-2z"/><path d="M16 10l3 12-3 6-3-6z"/>',
    secondhand: '<path d="M9 14l-4 3 4 3"/><path d="M5 17h9a5 5 0 0 1 5 5"/><path d="M23 18l4-3-4-3"/><path d="M27 15h-9a5 5 0 0 0-5 5"/>',
    exchange: '<path d="M6 12h13a4 4 0 0 1 4 4"/><path d="M19 8l4 4-4 4"/><path d="M26 20H13a4 4 0 0 1-4-4"/><path d="M13 24l-4-4 4-4"/>',
    refund: '<circle cx="16" cy="16" r="11"/><path d="M16 10v12"/><path d="M20 12.5c-1-1.4-2.4-2-4-2-2.2 0-4 1.2-4 3s1.8 2.6 4 3.2 4 1.4 4 3.2-1.8 3.1-4 3.1c-1.6 0-3-.6-4-2"/>',
  };
  /* A picture is content, so it has a name: the label is what a screen reader
     says and what the caption beside the card states. */
  function art(key, label) {
    const d = document.createElement('span');
    d.className = 'jn-art';
    if (ART[key]) {
      d.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" ' +
        'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
        'role="img" aria-label="' + String(label || key).replace(/"/g, '') + '">' +
        ART[key] + '</svg>';
    } else {
      d.classList.add('jn-emoji');
      d.textContent = key || '*';
      d.setAttribute('aria-hidden', 'true');
    }
    return d;
  }


  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function faLine(text, cls) {
    const n = el('span', (cls ? cls + ' ' : '') + 'jn-fa', text);
    n.dir = 'rtl';
    n.lang = 'fa';
    return n;
  }
  function fold(text) {
    return String(text == null ? '' : text).toLowerCase()
      .replace(/[\u064A\u0649]/g, '\u06CC')
      .replace(/\u0643/g, '\u06A9')
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[\u200C\u200D]/g, '')
      .replace(/[.,!?;:'"\u00AB\u00BB()\u2019\u060C\u061B\u061F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function read(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function write(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private */ }
  }

  /* A phrase is heard, not admired: one button, on then off. */
  function say(text, btn) {
    if (!text) return;
    if (btn) btn.classList.add('on');
    const done = () => { if (btn) btn.classList.remove('on'); };
    if (typeof Speech !== 'undefined' && Speech.speak) {
      if (!Speech.speak(text, done, {kind: 'Sentence', title: text})) done();
    } else { done(); }
  }
  function playButton(text) {
    const b = el('button', 'jn-play', '▶');
    b.type = 'button';
    b.title = 'Hear it — بشنو';
    b.setAttribute('aria-label', 'Hear: ' + text);
    b.onclick = () => say(text, b);
    return b;
  }

  const prog = () => read(PROG, {});
  const isDone = (id) => !!(prog()[id] || {}).done;
  function markDone(id, on) {
    const p = prog();
    p[id] = Object.assign({}, p[id] || {}, { done: !!on, at: Date.now() });
    write(PROG, p);
  }
  const favSet = () => new Set(read(FAV, []));
  function star(id, label) {
    const b = el('button', 'jn-star' + (favSet().has(id) ? ' on' : ''), favSet().has(id) ? '★' : '☆');
    b.type = 'button';
    b.title = 'Save — ذخیره';
    b.setAttribute('aria-pressed', favSet().has(id) ? 'true' : 'false');
    b.setAttribute('aria-label', 'Save ' + (label || 'this'));
    b.onclick = () => {
      const set = favSet();
      const on = !set.has(id);
      if (on) set.add(id); else set.delete(id);
      write(FAV, Array.from(set));
      b.classList.toggle('on', on);
      b.textContent = on ? '★' : '☆';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    return b;
  }

  function load() {
    if (!ready) {
      /* The boot loader's own Promise.all is found by a suite that reads the
         page text, so this one is built from a list and never shadows it. */
      const waits = [loadJSON('journeys'), loadJSON('travel')];
      ready = Promise.all(waits).then((res) => {
        doc = res[0];
        bank = res[1];
      });
    }
    return ready;
  }
  const allJourneys = () => ((doc && doc.journeys) || []);
  const journey = () => allJourneys().find((j) => j.id === currentId) || allJourneys()[0] || null;
  const stages = () => ((journey() || {}).stages) || [];
  const stage = (id) => stages().find((s) => s.id === id) || null;
  const catOf = (id) => (((bank || {}).categories) || []).find((c) => c.id === id) || null;

  /* The stage a bank category belongs to, so a search result can offer the
     stage it teaches rather than only the sentence. */
  const stageOfCat = {};
  function indexStages() {
    Object.keys(stageOfCat).forEach((k) => { delete stageOfCat[k]; });
    stages().forEach((s) => (s.refs || []).forEach((c) => {
      if (!stageOfCat[c]) stageOfCat[c] = s.id;
    }));
  }

  function back() {
    if (kids && typeof Kids !== 'undefined') { Kids.phrases(); return; }
    if (typeof loadPhrases === 'function') loadPhrases();
  }
  function paint(node) {
    const h = host();
    if (!h) return;
    h.innerHTML = '';
    h.append(node);
    h.scrollTop = 0;
    const panel = h.closest('.panel, [id$="panel"]');
    if (panel && panel.scrollTo) panel.scrollTo(0, 0);
  }
  function backBar(label, onclick) {
    const b = el('button', 'jn-back', '← ' + label);
    b.type = 'button';
    b.onclick = onclick;
    return b;
  }

  /* ---- the overview ---------------------------------------------------- */
  function overview() {
    const j = journey();
    if (!j) return;
    try { Panels.note('fpanel', j.title_en, j.title_fa); } catch (e) {}
    indexStages();
    const list = stages();
    const total = list.length;
    const finished = list.filter((s) => isDone(s.id)).length;
    const st8 = j.stats || {};
    /* Words taught, not words written on the stages. Travel writes none of its
       own: its twelve stages point at travel.json's categories, so stats.words
       there is 0 while the bank it joins holds 64 - and the panel printed "0
       words" for the largest word bank in the app. The count is its own words
       plus the joined bank, with the bank still counted once. */
    const words = (st8.words || 0) +
      (st8.bank_words != null ? st8.bank_words : bankWords());
    const exprs = st8.expressions != null
      ? st8.expressions : list.reduce((n, s) => n + (s.expressions || []).length, 0);

    const wrap = el('div', 'jn-wrap');
    wrap.append(backBar(kids ? 'Sentences' : 'Everyday sentences', back));

    const hero = el('div', 'jn-hero');
    const heroArt = art(j.art || j.icon, j.title_en);
    heroArt.classList.add('jn-heroicon');
    hero.append(heroArt);
    const copy = el('div', 'jn-herocopy');
    copy.append(el('h4', null, j.title_en));
    copy.append(faLine(j.title_fa));
    hero.append(copy);
    wrap.append(hero);

    const stats = el('div', 'jn-stats');
    const cells = [['stages', String(total)], ['words', String(words)]];
    if (st8.sports) cells.push(['sports', String(st8.sports)]);
    cells.push(['expressions', String(exprs)], ['done', finished + '/' + total]);
    cells.forEach(([k, v]) => {
      const cell = el('div', 'jn-stat');
      cell.append(el('b', null, v), el('span', null, k));
      stats.append(cell);
    });
    wrap.append(stats);

    const bar = el('div', 'jn-bar');
    const fill = el('i');
    fill.style.width = total ? Math.round((finished / total) * 100) + '%' : '0%';
    bar.append(fill);
    wrap.append(bar);

    const next = list.find((s) => !isDone(s.id)) || list[0];
    const tools = el('div', 'jn-tools');
    const go = el('button', 'jn-primary',
      finished ? 'Continue: ' + next.title_en : 'Start the journey');
    go.type = 'button';
    go.onclick = () => stagePage(next.id);
    const fast = el('button', 'jn-quickbtn', '⚡ Quick reference');
    fast.type = 'button';
    fast.onclick = quick;
    tools.append(go, fast);
    /* Every journey has one, not only the journey that names travel bank
       categories: the list is built from the journey's own stages, so travel
       is not the special case it used to be. */
    const browse = el('button', 'jn-ghost', 'Every sentence in one list');
    browse.type = 'button';
    browse.onclick = flat;
    tools.append(browse);
    wrap.append(tools);

    const grid = el('div', 'jn-stages');
    list.forEach((s, i) => {
      const done = isDone(s.id);
      const card = el('button', 'jn-stage' + (done ? ' done' : ''));
      card.type = 'button';
      const num = el('span', 'jn-num', String(s.order || i + 1));
      const icon = art(s.icon || '•', s.title_en);
      icon.classList.add('jn-sicon');
      const body = el('span', 'jn-sbody');
      body.append(el('b', null, s.title_en));
      const f = faLine(s.title_fa, 'jn-sfa');
      body.append(f);
      body.append(el('span', 'jn-smeta',
        (s.objectives || []).length + (s.objectives && s.objectives.length === 1 ? ' goal' : ' goals') +
        ' · ' + (s.expressions || []).length + ' expressions'));
      const tick = el('span', 'jn-tick', done ? '✓' : '');
      card.append(num, icon, body, tick);
      card.onclick = () => stagePage(s.id);
      card.setAttribute('aria-label', 'Stage ' + (s.order || i + 1) + ': ' + s.title_en + (done ? ', finished' : ''));
      grid.append(card);
    });
    wrap.append(grid);

    paint(wrap);
    mode = 'home';
  }

  function bankWords() {
    const seen = new Set();
    stages().forEach((s) => (s.refs || []).forEach((id) => {
      const c = catOf(id);
      if (c) (c.vocab || []).forEach((w) => seen.add(id + ':' + w.en));
    }));
    return seen.size;
  }

  /* ---- every sentence in one list --------------------------------------
     One page for every journey, built from the same stage records the stage
     pages read: the sentences a stage teaches, the bank sentences behind a
     stage that points at the travel bank, and the expressions. The button
     used to exist only on travel, because travel was the one journey with a
     bank to flatten; now the list is the journey's own, so all nine journeys
     open the same page and no journey is a special case. */
  let flatQ = '';

  function flatRows() {
    const seen = new Set();
    const rows = [];
    const add = (row) => {
      const key = row.en + '|' + row.fa;
      if (!row.en || seen.has(key)) return;
      seen.add(key);
      rows.push(row);
    };
    stages().forEach((s) => {
      const where = s.title_en || '';
      (s.refs || []).forEach((id) => {
        const c = catOf(id);
        if (!c) return;
        (c.sentences || []).forEach((x) => add({
          en: x.en, fa: x.fa, level: x.level || '',
          use: x.use_en || '', useFa: x.use_fa || '',
          kind: 'sentence', where: where,
        }));
      });
      (s.sentences || []).forEach((x) => add({
        en: x.en, fa: x.fa, level: x.level || '',
        use: x.use_en || '', useFa: x.use_fa || '',
        kind: 'sentence', where: where,
      }));
      (s.expressions || []).forEach((x) => add({
        en: x.en, fa: x.fa, level: '',
        use: x.example_en || '',
        useFa: x.meaning_fa || '',
        kind: x.kind || 'expression', where: where,
      }));
    });
    return rows;
  }

  function flatCard(row) {
    const card = el('article', 'jn-card jn-flatcard');
    const top = el('div', 'jn-cardtop');
    const label = KIND_LABEL[row.kind] || KIND_LABEL.expression;
    top.append(el('span', 'jn-kind k-' + row.kind, label[0]));
    top.append(faLine(label[1], 'jn-kindfa'));
    if (row.level) top.append(el('span', 'jn-lvl', row.level));
    top.append(playButton(row.en));
    card.append(top);
    card.append(el('p', 'jn-en', row.en));
    card.append(faLine(row.fa));
    if (row.where) card.append(el('em', 'jn-flatstage', row.where));
    if (row.useFa) card.append(faLine(row.useFa, 'jn-deffa'));
    if (row.use) card.append(el('p', 'jn-ex', row.use));
    return card;
  }

  function flat() {
    const j = journey();
    if (!j) return;
    const wrap = el('div', 'jn-wrap');
    wrap.append(backBar(j.title_en, overview));

    const head = el('div', 'jn-hero');
    const icon = art(j.art || j.icon, j.title_en);
    icon.classList.add('jn-heroicon');
    const copy = el('div', 'jn-herocopy');
    copy.append(el('h4', null, 'Every sentence in one list'));
    copy.append(faLine('همهٔ جمله‌های این مسیر در یک فهرست'));
    copy.append(el('p', null,
      'The sentences and expressions this journey teaches, in one place.'));
    head.append(icon, copy);
    wrap.append(head);

    const search = el('div', 'jn-search');
    const input = el('input');
    input.type = 'search';
    input.value = flatQ;
    input.placeholder = 'Search in English or Persian… / جست‌وجو';
    input.setAttribute('aria-label', 'Search this journey in English or Persian');
    search.append(input);
    wrap.append(search);

    /* Two lines in two directions: an English count and a Persian one, each
       in its own element, because one text node carrying «165 از 165» beside
       English digits reads backwards. */
    const count = el('div', 'jn-count');
    const countEn = el('span');
    const countFa = faLine('', 'jn-countfa');
    count.append(countEn, countFa);
    const list = el('div', 'jn-flat');
    wrap.append(count, list);

    const paintList = () => {
      const rows = flatRows();
      const terms = fold(flatQ).split(' ').filter(Boolean);
      const shown = rows.filter((r) => !terms.length || terms.every((t) =>
        fold([r.en, r.fa, r.use, r.useFa, r.where].join(' ')).includes(t)));
      countEn.textContent = shown.length + ' of ' + rows.length +
        ' sentences and expressions in this journey';
      countFa.textContent = shown.length + ' از ' + rows.length + ' جمله و عبارت این مسیر';
      list.innerHTML = '';
      if (!shown.length) {
        list.append(el('p', 'jn-empty',
          'Nothing matched “' + flatQ + '”. / چیزی پیدا نشد.'));
        return;
      }
      shown.forEach((r) => list.append(flatCard(r)));
    };
    input.oninput = () => { flatQ = input.value; paintList(); };
    paintList();
    paint(wrap);
    mode = 'flat';
    input.focus({ preventScroll: true });
  }

  /* ---- one stage ------------------------------------------------------- */
  function section(titleEn, titleFa) {
    const sec = el('section', 'jn-sec');
    const h = el('div', 'jn-sech');
    h.append(el('h5', null, titleEn));
    h.append(faLine(titleFa, 'jn-secfa'));
    sec.append(h);
    return sec;
  }

  function stagePage(id) {
    const st = stage(id);
    if (!st) { overview(); return; }
    stageId = id;
    try { Panels.note('fpanel', st.title_en, st.title_fa); } catch (e) {}
    const list = stages();
    const at = list.indexOf(st);
    const wrap = el('div', 'jn-wrap');

    wrap.append(backBar('Journey', overview));

    const hero = el('div', 'jn-hero');
    const stageArt = art(st.icon, st.title_en);
    stageArt.classList.add('jn-heroicon');
    hero.append(stageArt);
    const copy = el('div', 'jn-herocopy');
    copy.append(el('span', 'jn-kicker', 'Stage ' + (st.order || at + 1) + ' of ' + list.length));
    copy.append(el('h4', null, st.title_en));
    copy.append(faLine(st.title_fa));
    copy.append(faLine(st.blurb_fa));
    hero.append(copy);
    wrap.append(hero);

    if ((st.objectives || []).length) {
      const obj = section('By the end you can', 'در پایان این مرحله می‌توانی');
      const ul = el('ul', 'jn-goals');
      st.objectives.forEach((o) => {
        const li = el('li');
        li.append(el('span', null, o.en));
        li.append(faLine(o.fa, 'jn-goalfa'));
        ul.append(li);
      });
      obj.append(ul);
      wrap.append(obj);
    }

    const cats = (st.refs || []).map(catOf).filter(Boolean);
    const wordsSec = wordsSection(st, cats);
    if (wordsSec) wrap.append(wordsSec);
    const sportsSec = sportsSection(st);
    if (sportsSec) wrap.append(sportsSec);
    if ((st.expressions || []).length) wrap.append(expressionsSection(st));
    if ((st.patterns || []).length) wrap.append(patternsSection(st));
    const sent = sentencesSection(st, cats);
    if (sent) wrap.append(sent);
    const talk = dialogueSection(st, cats);
    if (talk) wrap.append(talk);
    if ((st.scenarios || []).length) wrap.append(scenariosSection(st));
    if ((st.practice || []).length) wrap.append(practiceSection(st, () => stagePage(id)));

    const nav = el('div', 'jn-tools');
    if (at > 0) {
      const prev = el('button', 'jn-ghost', '← ' + list[at - 1].title_en);
      prev.type = 'button';
      prev.onclick = () => stagePage(list[at - 1].id);
      nav.append(prev);
    }
    const fin = el('button', isDone(id) ? 'jn-ghost' : 'jn-primary',
      isDone(id) ? 'Mark as unfinished' : 'Mark this stage done');
    fin.type = 'button';
    fin.onclick = () => { markDone(id, !isDone(id)); stagePage(id); };
    nav.append(fin);
    if (at < list.length - 1) {
      const next = el('button', 'jn-ghost', list[at + 1].title_en + ' →');
      next.type = 'button';
      next.onclick = () => stagePage(list[at + 1].id);
      nav.append(next);
    }
    wrap.append(nav);
    paint(wrap);
    mode = 'stage';
  }

  /* ---- one word ---------------------------------------------------------
     A sports word is more than a translation: it has a reading, a job in the
     sentence, a level, the sport it belongs to and a picture. The picture is
     the first thing in the row, because a racket drawn next to the word racket
     is the explanation. */
  function wordRow(w) {
    const row = el('div', 'jn-word');
    const head = el('div', 'jn-wordhead');
    head.append(art(w.icon, w.en + (w.sport && w.sport !== 'general' ? ', ' + w.sport : '')));
    const body = el('div', 'jn-wordbody');
    const top = el('div', 'jn-wordtop');
    top.append(el('b', null, w.en));
    if (w.ipa) top.append(el('span', 'jn-ipa', w.ipa));
    if (w.pos) top.append(el('span', 'jn-pos', w.pos));
    if (w.level) top.append(el('span', 'jn-lvl', w.level));
    body.append(top);
    body.append(faLine(w.fa));
    /* no English definition and no example in Say journeys: the word
       stands with its Persian meaning only */
    if (w.sport && w.sport !== 'general') {
      body.append(el('span', 'jn-sporttag', w.sport));
    }
    head.append(body);
    const tools = el('div', 'jn-wordtools');
    tools.append(playButton(w.en), star(w.id, w.en));
    appendReview(tools, w.en, w.fa || '', w.level || '');
    head.append(tools);
    row.append(head);
    return row;
  }

  function wordsSection(st, cats) {
    const own = st.words || [];
    const lists = (cats || []).filter((c) => (c.vocab || []).length);
    if (!own.length && !lists.length) return null;
    const sec = section('The words', 'واژه‌ها');
    own.forEach((w) => sec.append(wordRow(w)));
    lists.forEach((cat) => {
      (cat.vocab || []).forEach((w, i) => {
        const id = 'v:' + cat.id + ':' + i;
        const row = el('div', 'jn-word');
        const top = el('div', 'jn-wordtop');
        top.append(el('b', null, w.en));
        if (w.pos) top.append(el('span', 'jn-pos', w.pos));
        top.append(playButton(w.en), star(id, w.en));
        appendReview(top, w.en, w.fa || '', w.level || '');
        row.append(top);
        row.append(faLine(w.fa));
        sec.append(row);
      });
    });
    return sec;
  }

  /* ---- one sport --------------------------------------------------------
     Name, reading, what kind of sport it is, where it happens, what it needs,
     what you do, the words only that sport uses, and one exchange you could
     actually say. That is the language environment the name lives in. */
  function sportCard(sp) {
    const card = el('div', 'jn-sport');
    const head = el('div', 'jn-sporthead');
    head.append(art(sp.icon, sp.en + ', ' + sp.category.join(', ')));
    const copy = el('div', 'jn-sportcopy');
    copy.append(el('b', null, sp.en));
    if (sp.ipa) copy.append(el('span', 'jn-ipa', sp.ipa));
    copy.append(faLine(sp.fa));
    head.append(copy);
    head.append(star('sp:' + sp.id, sp.en));
    card.append(head);

    const chips = el('div', 'jn-chips');
    (sp.category || []).forEach((c) => chips.append(el('span', 'jn-kind', c)));
    if (sp.level) chips.append(el('span', 'jn-lvl', sp.level));
    card.append(chips);

    card.append(el('p', 'jn-meta', 'Where: ' + sp.venue));
    if ((sp.equipment || []).length) {
      card.append(el('p', 'jn-meta', 'Gear: ' + sp.equipment.join(', ')));
    }
    if ((sp.actions || []).length) {
      card.append(el('p', 'jn-meta', 'Actions: ' + sp.actions.join(', ')));
    }

    if ((sp.terms || []).length) {
      const more = el('details', 'jn-more');
      more.append(el('summary', null, sp.terms.length + ' words this sport needs'));
      const ul = el('ul', 'jn-terms');
      sp.terms.forEach((t) => {
        const li = el('li');
        li.append(el('b', null, t.term));
        li.append(faLine(t.fa, 'jn-deffa'));
        ul.append(li);
      });
      more.append(ul);
      card.append(more);
    }

    const say = el('div', 'jn-ex');
    say.append(el('span', null, sp.sentence_en));
    say.append(playButton(sp.sentence_en));
    card.append(say);
    card.append(faLine(sp.sentence_fa, 'jn-deffa'));

    const talk = el('div', 'jn-sporttalk');
    talk.append(el('span', 'jn-en', sp.exchange_en));
    talk.append(faLine(sp.exchange_fa, 'jn-deffa'));
    talk.append(playButton(sp.exchange_en));
    card.append(talk);
    return card;
  }

  function sportsSection(st) {
    const ids = st.sportRefs || [];
    if (!ids.length) return null;
    const all = (journey() || {}).sports || [];
    const list = ids.map((id) => all.find((sp) => sp.id === id)).filter(Boolean);
    if (!list.length) return null;
    const sec = section('The sports', 'ورزش‌ها');
    const grid = el('div', 'jn-sports');
    list.forEach((sp) => grid.append(sportCard(sp)));
    sec.append(grid);
    return sec;
  }

  /* ---- the entry card --------------------------------------------------
     One card per journey, in the same list as the topic cards, opening the
     same panel. It does not need the data to be loaded to be drawn: the counts
     arrive when they arrive. */
  const CARD_WORDS = {
    travel: { en: 'Travel', fa: 'سفر', art: 'case', photo: 'travel' },
    sports: { en: 'Sports', fa: 'ورزش', art: 'soccer', photo: 'sports' },
    tech: { en: 'Technology', fa: 'فناوری', art: 'chip', photo: 'tech' },
    makeup: { en: 'Makeup', fa: 'آرایش', art: 'lipstick', photo: 'makeup' },
    food: { en: 'Food, Cooking & Restaurants', fa: 'غذا، آشپزی و رستوران', art: 'pot', photo: 'food' },
    entertainment: { en: 'Entertainment, Movies & Music', fa: 'سرگرمی، فیلم و موسیقی', art: 'video', photo: 'entertainment' },
    social: { en: 'Social Life & Relationships', fa: 'زندگی اجتماعی و روابط', art: 'handshake', photo: 'social' },
    fashion: { en: 'Fashion & Lifestyle', fa: 'مد و سبک زندگی', art: 'hanger', photo: 'fashion' },
    nature: { en: 'Nature, Animals & Environment', fa: 'طبیعت، جانوران و محیط زیست', art: 'leaf', photo: 'nature' },
    health: { en: 'Health & Well-being', fa: 'سلامت و تندرستی', art: 'heart', photo: 'health' },
    home: { en: 'Home & Everyday Life', fa: 'خانه و زندگی روزمره', art: 'house', photo: 'home' },
    work: { en: 'Work, Careers & Business', fa: 'کار، حرفه و کسب‌وکار', art: 'suit', photo: 'work' },
    money: { en: 'Banking, Money Management & Financial Services', fa: 'بانک، مدیریت پول و خدمات مالی', art: 'receipt', photo: 'money' },
  };
  /* A photograph where the adult card leads with a picture of the subject.
     Empty alt: the card's own aria-label already names the journey, and a
     screen reader should not hear the description twice. */
  const PHOTO_VERSION = 2;
  function photo(key, label) {
    const img = el('img', 'jn-photo');
    /* The photograph is served under a name that does not change, so a
       phone that loaded the old picture would keep it for a week. The
       version makes the address new when the pictures are redrawn; the
       server drops it before the whitelist looks at the name. */
    img.src = 'brand/journey-' + key + '.webp?v=' + PHOTO_VERSION;
    img.alt = '';
    img.width = 58;
    img.height = 58;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.setAttribute('aria-hidden', 'true');
    img.dataset.journey = label;
    return img;
  }
  function card(id, kidsFlag) {
    const isKid = !!kidsFlag;
    const info = CARD_WORDS[id] || { en: id, fa: '', art: 'ball' };
    const b = el('button', (isKid ? 'kbtn kc-blue ' : '') + 'tr-card jn-entry');
    b.type = 'button';
    b.append(isKid || !info.photo ? art(info.art, info.en) : photo(info.photo, info.en));
    const ct = el('span', 'tr-ct');
    ct.append(el('b', null, info.en));
    const go = el('span', isKid ? 'kgo' : 'tr-go', 'Open');
    b.append(ct);
    if (isKid) b.append(el('span', 'kfa', info.fa), go); else b.append(go);
    b.setAttribute('aria-label', info.en + ' journey - ' + info.fa);
    b.onclick = () => open(isKid, id);
    load().then(() => {
      const j = allJourneys().find((x) => x.id === id);
      if (!j || !j.stats) return;
      const st = j.stats;
      const bits = [st.stages + ' stages'];
      /* the bank words are words this journey teaches too: travel's stages
         join travel.json instead of carrying a list of their own */
      const words = (st.words || 0) + (st.bank_words || 0);
      if (words) bits.push(words + ' words');
      if (st.sports) bits.push(st.sports + ' sports');
      bits.push(st.expressions + ' expressions');
      go.textContent = bits.join(' - ') + (isKid ? '' : ' >');
    }).catch(() => { /* the card still opens and shows the error itself */ });
    return b;
  }



  function expressionsSection(st) {
    const sec = section('Expressions and idioms', 'عبارت‌ها و اصطلاح‌ها');
    st.expressions.forEach((x) => {
      const card = el('div', 'jn-card');
      const top = el('div', 'jn-cardtop');
      const lab = KIND_LABEL[x.kind] || ['expression', 'عبارت'];
      top.append(el('span', 'jn-kind k-' + x.kind, lab[0]));
      if (x.register) top.append(el('span', 'jn-reg', x.register));
      top.append(playButton(x.en), star('x:' + x.id, x.en));
      appendReview(top, x.en, x.fa || '', x.level || '');
      card.append(top);
      card.append(el('b', 'jn-en', x.en));
      card.append(faLine(x.fa));
      const detail = el('details', 'jn-more');
      detail.append(el('summary', null, kids ? 'What it means' : 'What it means in Persian'));
      detail.append(faLine(x.meaning_fa, 'jn-deffa'));
      if (x.example_en) {
        detail.append(el('p', 'jn-ex', x.example_en));
        detail.append(faLine(x.example_fa));
      }
      if (x.alt) detail.append(el('p', 'jn-alt', 'More direct: ' + x.alt));
      card.append(detail);
      sec.append(card);
    });
    return sec;
  }

  function patternsSection(st) {
    const sec = section('Patterns you can reuse', 'الگوهایی که می‌توانی تغییر دهی');
    st.patterns.forEach((pt) => {
      const card = el('div', 'jn-card');
      card.append(el('code', 'jn-frame', pt.frame));
      card.append(el('p', 'jn-ex', pt.example_en));
      card.append(faLine(pt.example_fa));
      if (pt.note_fa) card.append(faLine(pt.note_fa, 'jn-deffa'));
      card.append(playButton(pt.example_en));
      sec.append(card);
    });
    return sec;
  }

  function sentenceRow(s, id) {
    const card = el('div', 'jn-card jn-sentence');
    const top = el('div', 'jn-cardtop');
    if (s.level) top.append(el('span', 'jn-lvl', s.level));
    if (s.polite && s.polite !== 'neutral') top.append(el('span', 'jn-reg', s.polite));
    top.append(playButton(s.en), star(id, s.en));
    appendReview(top, s.en, s.fa || '', s.level || '');
    card.append(top);
    card.append(el('b', 'jn-en', s.en));
    card.append(faLine(s.fa));
    if (s.use_fa || s.alt) {
      const d = el('details', 'jn-more');
      d.append(el('summary', null, 'When to say it'));
      if (s.use_fa) d.append(faLine(s.use_fa, 'jn-deffa'));
      if (s.alt) d.append(el('p', 'jn-alt', 'Also: ' + s.alt));
      card.append(d);
    }
    return card;
  }

  function sentencesSection(st, cats) {
    const sec = section('Sentences', 'جمله‌ها');
    (st.sentences || []).forEach((s) => sec.append(sentenceRow(s, 's:' + s.id)));
    cats.forEach((cat) => (cat.sentences || []).forEach((s) => {
      sec.append(sentenceRow(s, 'b:' + s.id));
    }));
    return sec.children.length > 1 ? sec : null;
  }

  function dialogueSection(st, cats) {
    const talks = [];
    if (st.dialogue) talks.push(st.dialogue);
    cats.forEach((c) => { if (c.dialogue) talks.push(c.dialogue); });
    if (!talks.length) return null;
    const sec = section('Conversations', 'گفت‌وگوها');
    talks.forEach((d) => {
      const box = el('div', 'jn-dlg');
      box.append(el('b', 'jn-dlgt', d.title_en));
      box.append(faLine(d.title_fa || ''));
      (d.lines || []).forEach((line) => {
        const row = el('div', 'jn-line');
        row.append(el('span', 'jn-who', line.who));
        const body = el('div', 'jn-linebody');
        body.append(el('span', 'jn-en', line.en));
        body.append(faLine(line.fa || ''));
        row.append(body, playButton(line.en));
        box.append(row);
      });
      const all = el('button', 'jn-ghost', '▶ Play the conversation');
      all.type = 'button';
      all.onclick = () => {
        const lines = (d.lines || []).map((l) => l.en);
        let i = 0;
        const next = () => {
          if (i >= lines.length) return;
          say(lines[i]);
          i += 1;
          setTimeout(next, 2600);
        };
        next();
      };
      box.append(all);
      sec.append(box);
    });
    return sec;
  }

  function scenariosSection(st) {
    const sec = section('Try it yourself', 'خودت امتحان کن');
    st.scenarios.forEach((c) => {
      const card = el('div', 'jn-card jn-scn');
      card.append(el('b', 'jn-en', c.title_en));
      card.append(faLine(c.title_fa));
      card.append(faLine(c.situation_fa, 'jn-deffa'));
      card.append(el('p', 'jn-task', 'You: ' + c.task_en));
      card.append(faLine(c.task_fa, 'jn-deffa'));
      const d = el('details', 'jn-more');
      d.append(el('summary', null, 'Show one good answer'));
      d.append(el('p', 'jn-ex', c.answer_en));
      d.append(faLine(c.answer_fa));
      d.append(playButton(c.answer_en));
      card.append(d);
      sec.append(card);
    });
    return sec;
  }

  function practiceSection(st, again) {
    const sec = section('Check yourself', 'خودت را بسنج');
    const items = st.practice;
    let at = 0, right = 0;
    const body = el('div', 'jn-prac');
    sec.append(body);

    function draw() {
      body.innerHTML = '';
      if (at >= items.length) {
        const score = el('p', 'jn-score', 'You answered ' + right + ' of ' + items.length + ' correctly.');
        const retry = el('button', 'jn-ghost', 'Try again');
        retry.type = 'button';
        retry.onclick = () => { at = 0; right = 0; draw(); };
        body.append(score);
        if (right === items.length) {
          markDone(st.id, true);
          body.append(el('p', 'jn-ok', 'Stage complete. / این مرحله تمام شد.'));
        }
        body.append(retry);
        return;
      }
      const item = items[at];
      body.append(el('p', 'jn-kicker', 'Question ' + (at + 1) + ' of ' + items.length));
      body.append(el('p', 'jn-q', item.q_en));
      body.append(faLine(item.q_fa, 'jn-deffa'));
      const opts = el('div', 'jn-opts');
      item.options.forEach((o) => {
        const b = el('button', 'jn-opt', o);
        b.type = 'button';
        b.onclick = () => {
          const ok = o === item.answer;
          recordQuestionResult({
            exercise_id: 'journey:' + st.id,
            question_id: st.id + ':' + at + ':' + Drills.hash(String(item.q_en || '')),
            topic: st.title_en || st.id,
            skill: 'vocabulary_usage',
            submitted_answer: String(o),
            correct: ok,
            evaluation: { stage: st.id, order: at, kind: 'choice' },
          });
          if (ok) right += 1;
          [...opts.children].forEach((x) => {
            x.disabled = true;
            if (x.textContent === item.answer) x.classList.add('ok');
            else if (x === b) x.classList.add('no');
          });
          const why = el('div', 'jn-why');
          why.append(el('p', null, item.why_en));
          why.append(faLine(item.why_fa, 'jn-deffa'));
          const nextBtn = el('button', 'jn-primary', at + 1 < items.length ? 'Next' : 'See the result');
          nextBtn.type = 'button';
          nextBtn.onclick = () => { at += 1; draw(); };
          why.append(nextBtn);
          body.append(why);
        };
        opts.append(b);
      });
      body.append(opts);
    }
    draw();
    const redo = el('button', 'jn-ghost', 'Reset this check');
    redo.type = 'button';
    redo.onclick = () => { at = 0; right = 0; draw(); };
    sec.append(redo);
    return sec;
  }

  /* ---- quick reference: the airport case ------------------------------- */
  /* A search index over the whole journey, built once. Someone typing "I lost
     my luggage" at a counter does not want a lesson; they want the sentence,
     its Persian, how it is said, and what to do next. */
  let index = null;
  function buildIndex() {
    const rows = [];
    stages().forEach((st) => {
      (st.words || []).forEach((w) => rows.push({
        kind: 'word', en: w.en, fa: w.fa, id: w.id, stage: st.id,
        ipa: w.ipa, pos: w.pos, level: w.level, use: w.def_en,
        example: w.example_en, sport: w.sport, art: w.icon,
      }));
      (st.sentences || []).forEach((s) => rows.push({
        kind: 'sentence', en: s.en, fa: s.fa, level: s.level, id: 's:' + s.id,
        stage: st.id, use: s.use_en, useFa: s.use_fa, alt: s.alt,
      }));
      (st.expressions || []).forEach((x) => rows.push({
        kind: x.kind, en: x.en, fa: x.fa, id: 'x:' + x.id, stage: st.id,
        use: x.meaning_en, useFa: x.meaning_fa, register: x.register, alt: x.alt,
        example: x.example_en,
      }));
      (st.patterns || []).forEach((pt, i) => rows.push({
        kind: 'pattern', en: pt.frame, fa: pt.example_fa, id: 'p:' + st.id + ':' + i,
        stage: st.id, use: pt.note_en, example: pt.example_en,
      }));
      (st.scenarios || []).forEach((c, i) => rows.push({
        kind: 'scenario', en: c.task_en, fa: c.task_fa, id: 'c:' + st.id + ':' + i,
        stage: st.id, use: c.situation_en, next: c.answer_en, nextFa: c.answer_fa,
      }));
    });
    (((journey() || {}).sports) || []).forEach((sp) => {
      const where = stages().find((s) => (s.sportRefs || []).includes(sp.id));
      rows.push({
        kind: 'sport', en: sp.en, fa: sp.fa, id: 'sp:' + sp.id,
        stage: where ? where.id : '', ipa: sp.ipa, level: sp.level,
        example: sp.sentence_en, sport: sp.category.join(' '),
        terms: (sp.terms || []).map((t) => t.term + ' ' + t.fa).join(' '),
        art: sp.icon,
      });
      (sp.terms || []).forEach((t, i) => rows.push({
        kind: 'term', en: t.term, fa: t.fa, id: 'st:' + sp.id + ':' + i,
        stage: where ? where.id : '', sport: sp.en,
      }));
    });
    (((bank || {}).categories) || []).forEach((cat) => {
      (cat.sentences || []).forEach((s) => rows.push({
        kind: 'sentence', en: s.en, fa: s.fa, level: s.level, id: 'b:' + s.id,
        stage: stageOfCat[cat.id] || '', useFa: s.use_fa, alt: s.alt,
      }));
      (cat.vocab || []).forEach((w, i) => rows.push({
        kind: 'word', en: w.en, fa: w.fa, id: 'v:' + cat.id + ':' + i,
        stage: stageOfCat[cat.id] || '', pos: w.pos,
        example: w.example_en,
      }));
    });
    index = rows;
    return rows;
  }
  /* A person at a counter types what happened, not what the bank says:
     "I lost my luggage" has to find the desk sentence even though no row
     contains all four words. Every row that shares a word is a candidate and
     the ones that share the most words come first; a row that holds the whole
     phrase still wins outright. Single letters are dropped, or "I" would match
     the entire file and rank nothing. */
  function searchRows(q, stageFilter, levelFilter) {
    const words = fold(q).split(' ').filter((w) => w.length > 1);
    if (!words.length) return [];
    const rows = index || buildIndex();
    const scored = [];
    rows.forEach((r) => {
      if (stageFilter && r.stage !== stageFilter) return;
      if (levelFilter && r.level !== levelFilter) return;
      const hay = fold([r.en, r.fa, r.use, r.useFa, r.alt, r.example, r.pos,
        r.ipa, r.sport, r.terms].join(' '));
      const hit = words.filter((w) => hay.includes(w)).length;
      if (!hit) return;
      const en = fold(r.en);
      let score = hit * 4;
      if (hit === words.length) score += 8;
      if (words.every((w) => en.includes(w))) score += 8;
      if (en.startsWith(words[0])) score += 2;
      if (r.kind === 'sentence') score += 1;
      scored.push({ r, score });
    });
    scored.sort((a, b) => b.score - a.score);
    /* One word shared with ten old rows is noise at a counter, so only the
       results close to the best one survive, and never more than a dozen. */
    const best = scored.length ? scored[0].score : 0;
    /* A row whose own headword is one of the words typed is never noise: a
       Persian "basketball ball" search must still reach the sport itself. */
    const named = (x) => words.includes(fold(x.r.en)) || words.includes(fold(x.r.fa));
    let keep = scored.filter((x) => x.score >= best * 0.6 || named(x));
    if (keep.length < 6) keep = scored.slice(0, 6);
    return keep.slice(0, 12).map((x) => x.r);
  }

  function quick() {
    mode = 'quick';
    const wrap = el('div', 'jn-wrap');
    wrap.append(backBar('Journey', overview));
    const hero = el('div', 'jn-hero');
    hero.append(el('span', 'jn-heroicon', '⚡'));
    const copy = el('div', 'jn-herocopy');
    copy.append(el('h4', null, 'Quick reference'));
    copy.append(faLine('مرجع سریع'));
    copy.append(el('p', null,
      'At the counter, not in the classroom: type what you need and take the sentence.'));
    copy.append(faLine('پشت باجه، نه در کلاس: آنچه لازم داری بنویس و جمله را بردار.'));
    hero.append(copy);
    wrap.append(hero);

    const box = el('div', 'jn-search');
    const input = el('input');
    input.type = 'search';
    input.placeholder = 'A word, a sentence, an idiom — جست‌وجو';
    input.setAttribute('aria-label', 'Search the journey');
    input.value = query;
    box.append(input);
    wrap.append(box);

    /* The two filters the journey can answer for: which stage, and which
       level. Both start open so the list is never unexpectedly empty. */
    const filters = el('div', 'jn-filters');
    const stageSel = el('select');
    stageSel.setAttribute('aria-label', 'Filter by stage');
    stageSel.append(new Option('All stages', ''));
    stages().forEach((s) => stageSel.append(new Option(String(s.order) + '. ' + s.title_en, s.id)));
    const lvlSel = el('select');
    lvlSel.setAttribute('aria-label', 'Filter by level');
    lvlSel.append(new Option('All levels', ''));
    ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].forEach((l) => lvlSel.append(new Option(l, l)));
    filters.append(stageSel, lvlSel);
    wrap.append(filters);

    const results = el('div', 'jn-results');
    wrap.append(results);
    const hint = el('p', 'jn-empty', 'Type an English or Persian phrase.');
    wrap.append(hint);

    function paintResults() {
      results.innerHTML = '';
      const q = input.value.trim();
      query = q;
      if (!q) { hint.hidden = false; hint.textContent = 'Type an English or Persian phrase.'; return; }
      const rows = searchRows(q, stageSel.value, lvlSel.value);
      hint.hidden = rows.length > 0;
      if (!rows.length) hint.textContent = 'Nothing matches. Try fewer words. / چیزی پیدا نشد؛ کلمه‌های کمتری بنویس.';
      rows.forEach((r) => results.append(resultCard(r)));
    }
    input.addEventListener('input', paintResults);
    stageSel.addEventListener('change', paintResults);
    lvlSel.addEventListener('change', paintResults);
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; paintResults(); } });
    paint(wrap);
    paintResults();
    setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (e) { /* ok */ } }, 30);
  }

  function resultCard(r) {
    const card = el('div', 'jn-card jn-result');
    const top = el('div', 'jn-cardtop');
    top.append(el('span', 'jn-kind', r.kind === 'phrasal_verb' ? 'phrasal verb' : r.kind));
    if (r.level) top.append(el('span', 'jn-lvl', r.level));
    if (r.register) top.append(el('span', 'jn-reg', r.register));
    if (r.pos) top.append(el('span', 'jn-pos', r.pos));
    if (r.ipa) top.append(el('span', 'jn-ipa', r.ipa));
    if (r.sport && r.kind === 'word') top.append(el('span', 'jn-sporttag', r.sport));
    top.append(playButton(r.en), star(r.id, r.en));
    appendReview(top, r.en, r.fa || '', r.level || '');
    card.append(top);
    if (r.art) {
      const pic = art(r.art, r.en);
      pic.classList.add('jn-resultart');
      card.append(pic);
    }
    card.append(el('b', 'jn-en', r.en));
    if (r.fa) card.append(faLine(r.fa));
    if (r.example) card.append(el('p', 'jn-ex', r.example));
    if (r.next) {
      const next = el('div', 'jn-next');
      next.append(el('b', null, 'Next step: '));
      next.append(el('span', null, r.next));
      if (r.nextFa) next.append(faLine(r.nextFa, 'jn-deffa'));
      card.append(next);
    }
    if (r.stage && stage(r.stage)) {
      const go = el('button', 'jn-ghost', 'Go to this stage');
      go.type = 'button';
      go.onclick = () => stagePage(r.stage);
      card.append(go);
    }
    return card;
  }

  function open(kidsFlag, id) {
    kids = !!kidsFlag;
    /* The travel card opens without an id: travel is the first journey. */
    currentId = id || 'travel';
    stageId = '';
    query = '';
    index = null;
    mode = 'home';
    const h = host();
    if (!h) return;
    h.innerHTML = '<div class="jn-empty">Loading the journey…</div>';
    load().then(() => loadDetail(currentId)).then(() => { index = null; overview(); }).catch(() => {
      h.innerHTML = '<div class="jn-empty">The journey could not be read. / ' +
        '<bdi dir="rtl" lang="fa">سفر خوانده نشد.</bdi></div>';
    });
  }

  return { open, card, openStage: (id, kidsFlag) => {
    kids = !!kidsFlag;
    currentId = id || currentId;
    load().then(() => loadDetail(currentId)).then(() => { index = null; indexStages(); stagePage(id); });
  } };
})();


/* ==========================================================================
 * KIDS MOTION
 * The character, the sound wave, the word pictures and the scene headers
 * that every kid section shares. Drawn here rather than loaded, so it is the
 * same offline, in the APK and on the web, and it costs no request.
 *
 * Nothing in this module runs for an adult account: every entry point is
 * called from the Kids layer, which is itself behind Experience.kids().
 * ==========================================================================*/
const KAnim = (() => {
  const CALM = 'fluentify.kids.calm';
  const calmQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /* The child's own switch wins over the system setting once they touch it:
     a child on a quiet phone may still want the fox to wave. */
  function calm() {
    try {
      const saved = localStorage.getItem(CALM);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch (e) { /* private mode */ }
    return !!(calmQuery && calmQuery.matches);
  }

  function apply() {
    const on = calm();
    document.body.classList.toggle('kids-calm', on);
    document.querySelectorAll('.ac-calm').forEach((b) => {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    return on;
  }

  function toggle() {
    const next = !calm();
    try { localStorage.setItem(CALM, next ? '1' : '0'); } catch (e) { /* private */ }
    apply();
    return next;
  }

  /* The fox: the same orange friend as the app's mascot, drawn as parts so a
     tail, an ear, an arm and a mouth can each carry one motion.

     A circle with two dots is a teddy bear in orange, so this is drawn as a
     fox: pointed ears with dark tips and cream inside, fur points on both
     cheeks, a cream muzzle with the black nose at the end of it, eyes with a
     shine in them, one brow up, the tongue out of the corner of her grin, dark
     front paws, and the white-tipped brush every fox carries. The tail, legs,
     ears, head, mouth and waving arm keep their class names, so every mood in
     the CSS still moves the piece it was written for. */
  /* ------------------------------------------------------------------------
     THE FOX
     One character, drawn once, here. Every Kids surface asks for this same
     geometry with a mood and a size: the home greeting, Fox says, the lesson
     comics and tiles, the reading shelf, the map token and the chat avatar.
     Nothing else in the app draws a fox, so no two screens can disagree
     about how many legs she has.

     Anatomy is fixed in the source and never in a pose: one head, two ears,
     two eyes, one nose, one mouth, one muzzle, one torso, two arms with two
     paws, two legs with two feet, one tail. A mood may rotate an arm, a leg,
     an ear, the tail or the head; no mood adds, hides or duplicates a limb.
     The tail leaves the hip to the right and stays clear of the legs, which
     is what stops it reading as a third leg at 48px.

     viewBox 0 0 120 112. The parts are named so CSS can move them:
       fox-tail, fox-leg-a, fox-leg-b, fox-body, fox-arm-l, fox-arm-r,
       fox-head, fox-ear-l, fox-ear-r, fox-mouth-happy, fox-mouth-flat.
     tools/build_kids_fox.py exports brand/kids-fox.svg and
     brand/kids-fox-face.svg from this same text and fails if the anatomy
     stops adding up, so the drawn character and the shipped files cannot
     drift apart.
     ------------------------------------------------------------------------ */
  const FOX_GEOMETRY = {
    shadow:
      '<ellipse cx="60" cy="104" rx="23" ry="3.2" fill="rgba(30,20,10,.13)"/>',
    tail:
      '<g class="fox-tail">'
      + '<path d="M84 86 C 100 92, 114 80, 110 60" fill="none" stroke="var(--k-fox-ink)" stroke-width="23" stroke-linecap="round"/>'
      + '<path d="M84 86 C 100 92, 114 80, 110 60" fill="none" stroke="var(--k-fox)" stroke-width="18" stroke-linecap="round"/>'
      + '<path d="M111 72 C 111 68, 110.5 64, 110 60" fill="none" stroke="var(--k-fox-2)" stroke-width="13" stroke-linecap="round"/>'
      + '</g>',
    legs:
      '<path class="fox-leg-a" d="M46 76 h12 v16 q0 6 -6 6 q-6 0 -6 -6 z" fill="var(--k-fox-2)" stroke="var(--k-fox-ink)" stroke-width="2" stroke-linejoin="round"/>'
      + '<path class="fox-leg-b" d="M62 76 h12 v16 q0 6 -6 6 q-6 0 -6 -6 z" fill="var(--k-fox-2)" stroke="var(--k-fox-ink)" stroke-width="2" stroke-linejoin="round"/>'
      + '<path d="M49.5 95 v2 M53 95 v2 M65.5 95 v2 M69 95 v2" fill="none" stroke="var(--k-fox-ink)" stroke-width="1.4" stroke-linecap="round"/>',
    body:
      '<path class="fox-body" d="M60 50 C 78 50, 87 61, 87 73 C 87 83, 76 88, 60 88 C 44 88, 33 83, 33 73 C 33 61, 42 50, 60 50 Z" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2.4"/>'
      + '<path d="M60 61 C 73 61, 81 70, 80 77 C 79 84, 70 87, 60 87 C 50 87, 41 84, 40 77 C 39 70, 47 61, 60 61 Z" fill="var(--k-fox-2)"/>',
    arms:
      '<g class="fox-arm-l">'
      + '<path d="M37 62 C 33 69, 30 75, 29 80" fill="none" stroke="var(--k-fox-ink)" stroke-width="11" stroke-linecap="round"/>'
      + '<path d="M37 62 C 33 69, 30 75, 29 80" fill="none" stroke="var(--k-fox)" stroke-width="7.5" stroke-linecap="round"/>'
      + '<circle cx="28.5" cy="82" r="5.6" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2"/>'
      + '<path d="M26.8 81 v2.2 M29.6 81 v2.2" fill="none" stroke="var(--k-fox-ink)" stroke-width="1.3" stroke-linecap="round"/>'
      + '</g>'
      + '<g class="fox-arm-r">'
      + '<path d="M83 62 C 87 69, 90 75, 91 80" fill="none" stroke="var(--k-fox-ink)" stroke-width="11" stroke-linecap="round"/>'
      + '<path d="M83 62 C 87 69, 90 75, 91 80" fill="none" stroke="var(--k-fox)" stroke-width="7.5" stroke-linecap="round"/>'
      + '<circle cx="91.5" cy="82" r="5.6" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2"/>'
      + '<path d="M89.8 81 v2.2 M92.6 81 v2.2" fill="none" stroke="var(--k-fox-ink)" stroke-width="1.3" stroke-linecap="round"/>'
      + '</g>',
    head:
      '<g class="fox-head">'
      + '<path class="fox-ear-l" d="M44 31 L33 5 L64 24 Z" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2.2" stroke-linejoin="round"/>'
      + '<path d="M44 28 L38 12 L56 23 Z" fill="var(--k-fox-2)"/>'
      + '<path d="M33 5 L36.5 12 L41 9.5 Z" fill="var(--k-fox-ink)"/>'
      + '<path class="fox-ear-r" d="M76 31 L87 5 L56 24 Z" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2.2" stroke-linejoin="round"/>'
      + '<path d="M76 28 L82 12 L64 23 Z" fill="var(--k-fox-2)"/>'
      + '<path d="M87 5 L83.5 12 L79 9.5 Z" fill="var(--k-fox-ink)"/>'
      + '<path d="M34 45 L24 48.5 L34 53 Z" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2" stroke-linejoin="round"/>'
      + '<path d="M86 45 L96 48.5 L86 53 Z" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2" stroke-linejoin="round"/>'
      + '<path d="M60 20 C 81 20, 89 31, 89 44 C 89 56, 77 64, 60 64 C 43 64, 31 56, 31 44 C 31 31, 39 20, 60 20 Z" fill="var(--k-fox)" stroke="var(--k-fox-ink)" stroke-width="2.4"/>'
      + '<path d="M60 64 C 51 64, 40 59, 40 50 C 40 43, 48 41, 60 49 C 72 41, 80 43, 80 50 C 80 59, 69 64, 60 64 Z" fill="var(--k-fox-2)"/>'
      + '<ellipse cx="47" cy="38.5" rx="6.4" ry="7.2" fill="#fff" stroke="var(--k-fox-ink)" stroke-width="2"/>'
      + '<ellipse cx="73" cy="38.5" rx="6.4" ry="7.2" fill="#fff" stroke="var(--k-fox-ink)" stroke-width="2"/>'
      + '<circle cx="47.8" cy="39.5" r="3.4" fill="var(--k-fox-ink)"/>'
      + '<circle cx="72.2" cy="39.5" r="3.4" fill="var(--k-fox-ink)"/>'
      + '<circle cx="49.2" cy="37.6" r="1.5" fill="#fff"/>'
      + '<circle cx="70.8" cy="37.6" r="1.5" fill="#fff"/>'
      + '<path d="M40 28 Q46 24.5 52 27" fill="none" stroke="var(--k-fox-ink)" stroke-width="1.9" stroke-linecap="round"/>'
      + '<path d="M68 26.5 Q74 23 80 27" fill="none" stroke="var(--k-fox-ink)" stroke-width="1.9" stroke-linecap="round"/>'
      + '<path d="M55 47 Q60 43.5 65 47 Q65 51 60 53.5 Q55 51 55 47 Z" fill="var(--k-fox-ink)"/>'
      + '<path class="fox-mouth-happy" d="M52 56 Q60 63 68 56" fill="none" stroke="var(--k-fox-ink)" stroke-width="2.5" stroke-linecap="round"/>'
      + '<path class="fox-mouth-flat" d="M53.5 59.5 H66.5" fill="none" stroke="var(--k-fox-ink)" stroke-width="2.5" stroke-linecap="round"/>'
      + '<circle cx="37.5" cy="52" r="4.2" fill="var(--k-fox-cheek)" opacity=".45"/>'
      + '<circle cx="82.5" cy="52" r="4.2" fill="var(--k-fox-cheek)" opacity=".45"/>'
      + '</g>',
  };

  /* Draw order: shadow, then what is behind the body, then the body, then the
     arms in front of it, then the head over everything. */
  const FOX_ORDER = ['shadow', 'tail', 'legs', 'body', 'arms', 'head'];
  /* A face-only viewBox for the avatars: the same head, cropped, so an avatar
     is not a second drawing of the character. */
  const FOX_FACE_VIEWBOX = '26 4 68 63';

  function foxSVGMarkup(opts) {
    const o = opts || {};
    const face = o.face === true;
    const parts = (face ? ['head'] : FOX_ORDER).map((k) => FOX_GEOMETRY[k]).join('');
    return '<svg class="kchar" viewBox="' + (face ? FOX_FACE_VIEWBOX : '0 0 120 112') +
      '" aria-hidden="true" focusable="false">' + parts + '</svg>';
  }

  /* The moods that actually exist in the UI. 'teaching' and 'greeting' are
     named the way the brief names them and resolve to point/wave, so a caller
     can ask for the job rather than for the motion. */
  const FOX_MOODS = {
    welcome: 1, idle: 1, greeting: 1, wave: 1, listen: 1, speak: 1, think: 1,
    teaching: 1, point: 1, cheer: 1, read: 1, try: 1, walking: 1, walk: 1, sad: 1,
  };
  const FOX_MOOD_ALIAS = { greeting: 'wave', teaching: 'point', walking: 'walk' };

  function fox(mood, size) {
    const wrap = document.createElement('span');
    wrap.className = 'kfox';
    wrap.innerHTML = foxSVGMarkup();
    const svg = wrap.firstChild;
    const want = FOX_MOODS[mood] ? mood : 'idle';
    svg.setAttribute('data-mood', FOX_MOOD_ALIAS[want] || want);
    if (size) svg.style.width = size + 'px';
    wrap.setAttribute('aria-hidden', 'true');
    return wrap;
  }

  function hint(mood, en, fa) {
    const row = document.createElement('div');
    row.className = 'khintfox';
    const text = document.createElement('div');
    text.className = 'kht';
    const b = document.createElement('b');
    b.textContent = en;
    const i = document.createElement('i');
    i.dir = 'rtl';
    i.lang = 'fa';
    i.textContent = fa;
    text.append(b, i);
    row.append(fox(mood), text);
    return row;
  }

  const KID_ART = {
    'book': '<path d="M4 8c4-2 8-2 12 1 4-3 8-3 12-1v17c-4-2-8-2-12 1-4-3-8-3-12-1z"/><path d="M16 9v18"/>',
    'pencil': '<path d="M7 25l2-6L21 7l4 4L13 23z"/><path d="M21 7l4 4M9 19l4 4"/>',
    'teacher': '<circle cx="12" cy="9" r="3.4"/><path d="M5 26c0-4 3-7 7-7s7 3 7 7"/><rect x="21" y="5" width="8" height="10" rx="1"/><path d="M23 9h4M23 12h3"/>',
    'desk': '<path d="M4 11h24v3H4z"/><path d="M7 14v14M25 14v14M7 21h18"/><path d="M11 17h10"/>',
    'bag': '<path d="M6 12h20v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><path d="M12 12V9a4 4 0 0 1 8 0v3"/><path d="M6 18h20"/>',
    'class': '<rect x="3" y="5" width="26" height="19" rx="2"/><path d="M3 11h26"/><circle cx="9" cy="17" r="1.7"/><circle cx="16" cy="17" r="1.7"/><circle cx="23" cy="17" r="1.7"/><path d="M9 21v3M16 21v3M23 21v3"/>',
    'mother': '<circle cx="16" cy="11" r="4"/><path d="M6 27c0-5 4.4-9 10-9s10 4 10 9"/><path d="M10 8c3-4 9-4 12 0"/>',
    'father': '<circle cx="16" cy="11" r="4"/><path d="M6 27c0-5 4.4-9 10-9s10 4 10 9"/><path d="M13 14h6"/>',
    'sister': '<circle cx="16" cy="12" r="3.6"/><path d="M8 27c0-4.4 3.6-8 8-8s8 3.6 8 8"/><path d="M12 9l-2-2M20 9l2-2"/>',
    'brother': '<circle cx="16" cy="12" r="3.6"/><path d="M8 27c0-4.4 3.6-8 8-8s8 3.6 8 8"/><path d="M12 7.5h8"/>',
    'grandmother': '<circle cx="16" cy="12" r="4"/><path d="M6 27c0-5 4.4-9 10-9s10 4 10 9"/><circle cx="13.4" cy="11.4" r="1.1"/><circle cx="18.6" cy="11.4" r="1.1"/><path d="M14 15c1.3 1 2.7 1 4 0"/>',
    'cousin': '<circle cx="10" cy="12" r="3.2"/><circle cx="22" cy="12" r="3.2"/><path d="M3 27c0-3.6 3-6.5 7-6.5s7 2.9 7 6.5"/><path d="M15 27c0-3.6 3-6.5 7-6.5s7 2.9 7 6.5"/>',
    'cat': '<circle cx="16" cy="18" r="8"/><path d="M9.5 12L7.5 5l6 3M22.5 12l2-7-6 3"/><circle cx="13" cy="17" r="1.1"/><circle cx="19" cy="17" r="1.1"/><path d="M16 20l-2 1.6M16 20l2 1.6"/>',
    'dog': '<circle cx="16" cy="18" r="7.5"/><path d="M9.5 12c-3 0-4.2 4-3 7"/><path d="M22.5 12c3 0 4.2 4 3 7"/><circle cx="13" cy="17" r="1.1"/><circle cx="19" cy="17" r="1.1"/><path d="M13.6 21h4.8"/>',
    'bird': '<path class="w-wing" d="M4 20c6 1 9-3 12-6 3-3 9-4 11 0 1 4-3 9-9 11-6 2-11-1-14-5z"/><circle cx="21" cy="15" r="1.1"/><path d="M26 18l4-2-3 5"/>',
    'rabbit': '<circle cx="16" cy="20" r="7"/><path d="M11.5 14c-1-6 0-9 2-9s2.6 4 1.8 9"/><path d="M20.5 14c1-6 0-9-2-9s-2.6 4-1.8 9"/><circle cx="13.4" cy="19" r="1.1"/><circle cx="18.6" cy="19" r="1.1"/><path d="M16 22v2"/>',
    'horse': '<path d="M7 27V15l3-7 5-1 4 2 4 7-2 4v7"/><path d="M7 20h12"/><path d="M11 27v-5M24 27v-6"/><path d="M12 8l-1-3 3 2"/>',
    'fish': '<path d="M5 16c4-6 12-6 16 0-4 6-12 6-16 0z"/><path d="M21 16l6-5v10z"/><circle cx="10.5" cy="15" r="1.1"/>',
    'apple': '<path d="M16 10c-4-3-10-1-10 6s6 11 10 11 10-4 10-11-6-9-10-6z"/><path d="M16 10V6c0-1 .8-2 2-2"/>',
    'bread': '<path d="M6 15c0-4 4-6 10-6s10 2 10 6v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><path d="M6 15c0 2.4 4.4 3.4 10 3.4S26 17.4 26 15"/>',
    'milk': '<path d="M11 5h10l2 6v15a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2V11z"/><path d="M9 12h14"/>',
    'rice': '<path d="M5 16h22c0 6-5 10-11 10S5 22 5 16z"/><path d="M9 12c1-2 3-2 4 0M15 10c1-2 3-2 4 0M21 12c1-2 3-2 4 0"/>',
    'egg': '<path d="M16 5c5 0 9 8 9 13a9 9 0 0 1-18 0c0-5 4-13 9-13z"/><circle cx="16" cy="18" r="4"/>',
    'cake': '<path d="M6 22h20v5H6z"/><path d="M6 22c0-3 4-5 10-5s10 2 10 5"/><path d="M11 17v-3M16 16v-3M21 17v-3"/>',
    'ball': '<circle cx="16" cy="16" r="11"/><path d="M5 13c7 3 15 3 22 0M5 19c7-3 15-3 22 0"/>',
    'game': '<rect x="6" y="6" width="20" height="20" rx="4"/><circle cx="12" cy="12" r="1.4"/><circle cx="20" cy="12" r="1.4"/><circle cx="16" cy="16" r="1.4"/><circle cx="12" cy="20" r="1.4"/><circle cx="20" cy="20" r="1.4"/>',
    'jump': '<circle cx="16" cy="7" r="3"/><path d="M16 10v8M16 18l-4 7M16 18l4 7M16 12l-6-2M16 12l6-2"/><path d="M4 27c4-9 20-9 24 0"/>',
    'run': '<circle cx="19" cy="8" r="3"/><path d="M18 11l-3 7M15 18l-6 6M15 18l5 6M15 12l-6 2M18 13l6-1"/>',
    'swim': '<circle cx="9" cy="14" r="3"/><path d="M12 15l6 2 6-2"/><path d="M3 23c3-2 6-2 9 0s6 2 9 0 3-2 5-1"/>',
    'ride': '<circle cx="9" cy="21" r="5"/><circle cx="23" cy="21" r="5"/><path d="M9 21l4-8h6l4 8M13 13h6M16 13l-3 8"/>',
    'sun': '<circle cx="16" cy="16" r="6"/><path d="M16 3v4M16 25v4M3 16h4M25 16h4M7 7l3 3M22 22l3 3M25 7l-3 3M10 22l-3 3"/>',
    'rain': '<path d="M9 18a5 5 0 0 1 1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8z"/><path class="w-drop" d="M11 22l-1 4M17 21l-1 4M23 22l-1 4"/>',
    'cloud': '<path d="M8 22a5 5 0 0 1 1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8z"/>',
    'wind': '<path d="M4 12h14a3 3 0 1 0-3-3"/><path d="M4 18h18a3 3 0 1 1-3 3"/><path d="M4 24h8"/>',
    'snow': '<path d="M16 4v24M6 10l20 12M26 10L6 22"/><path d="M16 8l-3-3M16 8l3-3M16 24l-3 3M16 24l3 3"/>',
    'star': '<path d="M16 4l3.6 7.4 8.4 1.1-6 5.9 1.4 8.2L16 22.7l-7.4 3.9L10 18.4 4 12.5l8.4-1.1z"/>',
    'tired': '<circle cx="16" cy="17" r="10"/><path d="M11 15h3M18 15h3"/><path d="M13 22c2-1.4 4-1.4 6 0"/><path d="M24 5h4l-4 4h4"/>',
    'excited': '<circle cx="16" cy="17" r="10"/><path d="M11 14l2.5 2.5M21 14l-2.5 2.5"/><path d="M11 20c3 4 7 4 10 0"/><path d="M26 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
    'scared': '<circle cx="16" cy="16" r="11"/><circle cx="12" cy="14" r="2.2"/><circle cx="20" cy="14" r="2.2"/><ellipse cx="16" cy="21" rx="2.6" ry="3.2"/>',
    'proud': '<circle cx="16" cy="18" r="9.5"/><path d="M12 16h3M18 16h3"/><path d="M11.5 21c3 3.5 6 3.5 9 0"/><path d="M16 3l1.2 2.4 2.8.3-2 2 .5 2.8-2.5-1.4-2.5 1.4.5-2.8-2-2 2.8-.3z"/>',
    'calm': '<circle cx="16" cy="16" r="11"/><path d="M11 14c1.2 1.4 2.4 1.4 3.6 0M17.4 14c1.2 1.4 2.4 1.4 3.6 0"/><path d="M13 20c2 2 4 2 6 0"/>',
    'lonely': '<circle cx="16" cy="16" r="11"/><path d="M11 14h3.4M18 14h3"/><path d="M12 22c3-2.4 5-2.4 8 0"/><path d="M21 18c0 2.4-1 3.6-1 3.6s-1-1.2-1-3.6a1 1 0 0 1 2 0z"/>',
    'tree': '<path d="M16 30V18"/><path d="M16 20l5 4M16 24l-4 3"/><circle cx="16" cy="11" r="7"/><circle cx="9" cy="16" r="5"/><circle cx="23" cy="16" r="5"/>',
    'flower': '<path d="M16 29V16"/><path d="M16 23c-4 0-6-2.4-6-4.4"/><circle cx="16" cy="12" r="3.2"/><circle cx="16" cy="6" r="2.6"/><circle cx="10" cy="10" r="2.6"/><circle cx="22" cy="10" r="2.6"/><circle cx="12" cy="16" r="2.6"/><circle cx="20" cy="16" r="2.6"/>',
    'leaf': '<path d="M7 25c0-9 6.5-15 18-15 0 11-6.5 17-15 17z"/><path d="M7 25L23 9"/>',
    'river': '<path d="M5 7c5 3 5 7 0 10s-4 7 2 9"/><path d="M13 5c7 4 7 10 2 13s-3 7 4 9"/><path d="M22 4c5 4 5 9 1 12s-2 7 4 9"/>',
    'mountain': '<path d="M3 26l9-15 6 9 4-5 7 11z"/><path d="M10 16l2-3 2 3"/>',
    'grass': '<path d="M6 27c1-9 3-13 5-15M12 27c0-10 1-14 2-17M18 27c0-9-1-13-2-16M24 27c-1-8-3-12-5-14"/><path d="M3 27h26"/>',
    'head': '<circle cx="16" cy="13" r="8"/><path d="M9 21c0 4 3 6 7 6s7-2 7-6"/>',
    'hand': '<path d="M11 28V14a2 2 0 0 1 4 0v6M15 20V11a2 2 0 0 1 4 0v9M19 20v-6a2 2 0 0 1 4 0v10a8 8 0 0 1-8 8h-1a8 8 0 0 1-7-5l-2-5a2 2 0 0 1 3.6-1.6L11 22"/>',
    'eye': '<path d="M4 16c4-6 8-8 12-8s8 2 12 8c-4 6-8 8-12 8s-8-2-12-8z"/><circle cx="16" cy="16" r="4"/><circle cx="16" cy="16" r="1.4"/>',
    'ear': '<path d="M9 14a7 7 0 0 1 14 0c0 5-6 6-6 11a3 3 0 0 1-6 0"/><path d="M12 14a4 4 0 0 1 6 3"/>',
    'mouth': '<path d="M5 14c4-4 7-5.4 11-5.4S23 10 27 14c-4 6-8 8-11 8s-7-2-11-8z"/><path d="M8 14h16"/>',
    'tooth': '<path d="M9 8c4-2 10-2 14 0 2.4 6 .6 17-2.6 17-2 0-2-5-4.4-5s-2.4 5-4.4 5C8.4 25 6.6 14 9 8z"/>',
    'shirt': '<path d="M11 6l5 3 5-3 6 4-3 6-3-2v14H11V14l-3 2-3-6z"/>',
    'shoes': '<path d="M4 22v-6l7 1 4 4h9a4 4 0 0 1 4 4v1H4z"/><path d="M11 16l-1 4"/>',
    'hat': '<path d="M5 22h22"/><path d="M9 22V13a7 7 0 0 1 14 0v9"/>',
    'socks': '<path d="M10 6h8v12c0 4-3 7-7 7H8a3 3 0 0 1 0-6h2z"/><path d="M10 10h8"/>',
    'coat': '<path d="M11 6l5 4 5-4 5 4-2 7h-3v13H11V17H8L6 10z"/><path d="M16 10v20"/>',
    'dress': '<path d="M12 6h8l-1 6 6 14H7l6-14z"/><path d="M12 6l4 4 4-4"/>',
    'room': '<path d="M6 27V7h20v20"/><path d="M4 27h24"/><path d="M16 7v20"/><path d="M12 17H8M24 17h-4"/>',
    'door': '<rect x="7" y="4" width="18" height="24" rx="1"/><circle cx="20" cy="16" r="1.4"/>',
    'window': '<rect x="5" y="5" width="22" height="22" rx="1"/><path d="M16 5v22M5 16h22"/>',
    'bed': '<path d="M4 24V13h3V9h11a4 4 0 0 1 4 4v4h6v7"/><path d="M4 24v4M28 24v4"/><path d="M10 9h6v4"/>',
    'chair': '<path d="M9 6h14v12H9z"/><path d="M9 18v9M23 18v9"/><path d="M9 22h14"/>',
    'kitchen': '<rect x="5" y="9" width="22" height="17" rx="2"/><path d="M5 16h22"/><circle cx="11" cy="12.5" r="1.3"/><circle cx="21" cy="12.5" r="1.3"/><path d="M10 9V6h12v3"/>',
    'moon': '<path d="M20 4a12 12 0 1 0 0 24 9.5 9.5 0 1 1 0-24z"/><circle cx="13" cy="12" r="1.6"/><circle cx="11" cy="20" r="1.2"/>',
    'planet': '<circle cx="16" cy="16" r="8"/><ellipse cx="16" cy="16" rx="14" ry="4.4" transform="rotate(-20 16 16)"/>',
    'rocket': '<path d="M16 3c4 3.4 6 8.4 6 12.6l-3 4.4h-6l-3-4.4C10 11.4 12 6.4 16 3z"/><path d="M10 18l-4 5 4 1M22 18l4 5-4 1"/><circle cx="16" cy="12" r="2"/><path class="w-flame" d="M14 22l2 6 2-6"/>',
    'astronaut': '<circle cx="16" cy="12" r="6.5"/><path d="M12 11a4 4 0 0 1 8 0"/><path d="M7 28c0-6 4-9.5 9-9.5S25 22 25 28"/>',
    'spaceship': '<ellipse cx="16" cy="18" rx="12" ry="4.6"/><path d="M10 14c2-3.4 10-3.4 12 0"/><path d="M8 22l-2 4M24 22l2 4"/>',
    'telescope': '<path d="M6 21l14-12 4 5-14 12z"/><path d="M9 24l-2 5M17 26l2 5M13 17l3 3"/>',
    'computer': '<rect x="4" y="6" width="24" height="15" rx="2"/><path d="M12 26h8M16 21v5"/>',
    'phone': '<rect x="10" y="4" width="12" height="24" rx="3"/><path d="M14 7.5h4"/><circle cx="16" cy="24" r="1.2"/>',
    'tablet': '<rect x="6" y="4" width="20" height="24" rx="2"/><path d="M10 8h12v16H10z"/>',
    'screen': '<rect x="3" y="7" width="26" height="16" rx="2"/><path d="M16 7v16M3 15h26"/>',
    'button': '<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="5"/>',
    'robot': '<rect x="8" y="10" width="16" height="12" rx="3"/><circle cx="13" cy="16" r="1.5"/><circle cx="19" cy="16" r="1.5"/><path d="M16 10V5M16 5h4M12 22v5M20 22v5"/>',
    'shop': '<path d="M4 12h24v14H4z"/><path d="M4 12l3-6h18l3 6"/><path d="M10 26v-7h5v7"/>',
    'park': '<circle cx="10" cy="10" r="5.4"/><path d="M10 15.4V24"/><path d="M18 19h10M19.5 19v7M26.5 19v7"/>',
    'library': '<path d="M4 26h24"/><path d="M6 26V8h6v18M14 26V8h6v18M22 26V8h6v18"/><path d="M8 12h2M16 12h2M24 12h2"/>',
    'hospital': '<path d="M6 28V11l10-5 10 5v17z"/><path d="M16 13v8M12 17h8"/>',
    'bus': '<rect x="4" y="6" width="24" height="16" rx="3"/><path d="M4 14h24"/><circle cx="10" cy="25" r="2.2"/><circle cx="22" cy="25" r="2.2"/>',
    'street': '<path d="M4 29L10 5M28 29L22 5"/><path d="M16 10v4M16 18v4"/>',
    'big': '<path d="M12 20L4 28M4 21v7h7"/><path d="M20 12l8-8M20 4h8v8"/>',
    'small': '<path d="M4 4l6 6M4 10V4h6"/><path d="M28 28l-6-6M28 22v6h-6"/>',
    'happy': '<circle cx="16" cy="16" r="11"/><circle cx="12" cy="13" r="1.6"/><circle cx="20" cy="13" r="1.6"/><path d="M10 19c3 4 7 4 10 0"/>',
    'sad': '<circle cx="16" cy="16" r="11"/><circle cx="12" cy="13" r="1.6"/><circle cx="20" cy="13" r="1.6"/><path d="M10 22c3-3 7-3 10 0"/>',
    'hot': '<circle cx="16" cy="13" r="6"/><path d="M16 2v3M3 13h3M26 13h3M7 4l2 2M25 4l-2 2"/><path d="M10 24c2 3 10 3 12 0"/>',
    'cold': '<path d="M16 4v24M6 10l20 12M26 10L6 22"/><path d="M16 8l-3-3M16 8l3-3"/>',
  };

  const KID_GENERIC = '<rect x="5" y="7" width="22" height="18" rx="2"/><path d="M10 13h8M10 17h6"/>';

  /* The motion is the definition: a bird flies, a fish swims, rain falls,
     a rocket launches. Reduced motion turns all of it off; the drawing stays. */
  const KID_MOVES = new Set(['bob', 'hop', 'tilt', 'wiggle', 'sway', 'fly',
    'swim', 'fall', 'twinkle', 'bounce', 'droop', 'breathe', 'spin', 'launch']);

  function art(word, fallback, move) {
    const key = String(word || '').trim().toLowerCase();
    const el = document.createElement('span');
    el.className = 'kwa';
    const drawn = KID_ART[key] || KID_GENERIC;
    const m = String(move || '').trim();
    el.dataset.move = KID_MOVES.has(m) ? m : 'bob';
    el.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor"'
      + ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'
      + ' aria-hidden="true" focusable="false">' + drawn + '</svg>';
    el.setAttribute('aria-hidden', 'true');
    return el;
  }

  function wave() {
    const w = document.createElement('span');
    w.className = 'kwave';
    w.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 5; i += 1) w.appendChild(document.createElement('i'));
    return w;
  }

  /* Say it, and let the wave show that a voice is running. The end callback
     is the one Speech already calls on both engines, so the bars stop when
     the voice does - including after a stop. */
  function say(text, waveEl, btn) {
    if (waveEl) waveEl.classList.add('on');
    if (btn) btn.classList.add('on');
    const done = () => {
      if (waveEl) waveEl.classList.remove('on');
      if (btn) btn.classList.remove('on');
    };
    if (typeof KidsVoice !== 'undefined' && KidsVoice.play(text, {onend: done})) return;
    if (!Speech.speak(text, done, {kind: 'Kids', title: text})) done();
  }

  function celebrate(host) {
    if (!host || calm()) return;
    const box = document.createElement('span');
    box.className = 'kcelebrate';
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 6; i += 1) {
      const s = document.createElement('i');
      s.textContent = i % 2 ? '⭐' : '✨';
      s.style.setProperty('--a', (i * 60) + 'deg');
      s.style.animationDelay = (i * 30) + 'ms';
      box.appendChild(s);
    }
    host.appendChild(box);
    setTimeout(() => { box.remove(); }, 1400);
  }

  /* A scene behind a story or a passage: sky, two hills, a tree. Static
     shapes; the only movement is the fox at the corner, and only if the
     character is visible. */
  function scene(en, fa, mood) {
    const el = document.createElement('div');
    el.className = 'kstage';
    el.innerHTML = '<svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
      + '<circle cx="332" cy="26" r="17" fill="#ffd76a"/>'
      + '<ellipse cx="90" cy="150" rx="150" ry="62" fill="#bfe6a8"/>'
      + '<ellipse cx="320" cy="164" rx="170" ry="70" fill="#a8dcae"/>'
      + '<path d="M150 120 L150 84" stroke="#8a6a45" stroke-width="6" stroke-linecap="round"/>'
      + '<circle cx="150" cy="72" r="20" fill="#7fc98d"/>'
      + '<circle cx="134" cy="82" r="14" fill="#6fbd7e"/>'
      + '</svg>';
    const t = document.createElement('div');
    t.className = 'kstage-t';
    t.textContent = en;
    if (fa) {
      const i = document.createElement('i');
      i.dir = 'rtl';
      i.lang = 'fa';
      i.textContent = fa;
      t.appendChild(i);
    }
    el.append(t, fox(mood || 'read'));
    return el;
  }

  function stagger(el) {
    if (el) el.classList.add('kstagger');
    return el;
  }

  /* Read a list of lines in order, lighting each one as it is spoken. The
     highlight is the visual half of the audio: a child who cannot hear it
     still sees which line is being read. */
  let playing = null;
  function playLines(rows, texts, onDone) {
    if (playing) { playing.stop = true; playing = null; }
    const state = { stop: false };
    playing = state;
    let i = 0;
    const next = () => {
      rows.forEach((r) => r.classList.remove('now'));
      if (state.stop || i >= texts.length) {
        if (playing === state) playing = null;
        if (onDone) onDone();
        return;
      }
      const row = rows[i];
      const text = texts[i];
      i += 1;
      if (row) row.classList.add('now');
      Speech.speak(text, () => {
        setTimeout(() => {
          if (state.stop) return;
          next();
        }, 240);
      }, {kind: 'Sentences', title: text});
    };
    next();
    return () => { state.stop = true; rows.forEach((r) => r.classList.remove('now')); };
  }

  function stopLines() {
    if (playing) { playing.stop = true; playing = null; }
    Speech.stop();
  }

  /* Off-screen pieces stop. A story's fox should not keep bobbing while the
     child is three sections away. */
  let watched = false;
  function watch() {
    if (watched || typeof IntersectionObserver !== 'function') return;
    watched = true;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle('koff', !entry.isIntersecting);
      });
    }, { rootMargin: '80px' });
    document.querySelectorAll('.kwa, .kchar, .kwave').forEach((el) => io.observe(el));
  }

  function boot() {
    apply();
    watch();
    document.addEventListener('visibilitychange', () => {
      document.body.classList.toggle('koff', document.hidden);
    });
  }

  return { calm, apply, toggle, fox, markup: foxSVGMarkup, hint, art, wave, say,
           celebrate, scene, stagger, playLines, stopLines, watch, boot };
})();

/* ==========================================================================
   THE CHEER
   One place for every "well done" in the kids app, so a win looks the same
   wherever it happens: confetti thrown from the thing that was won, a warm
   flash, a gold ring around it, a chime, and - for a whole stage - a round of
   applause under it.

   Three rules keep it a reward rather than noise:

     1. It comes from the child's own action. Every burst starts at the button
        they pressed or the card they finished, never at the middle of the
        screen, so the confetti says "that was it" and not "something happened".
     2. It is over in a second. Pieces live 1.2s and are removed; nothing loops,
        nothing is left behind for the next frame to paint.
     3. Calm mode silences it completely. A child who asked for less motion
        gets the green tick and the words, which are the actual feedback - the
        confetti is the party, not the answer.

   Only transform and opacity animate, and the sound is synthesised, so the
   whole thing costs no file and no layout.
   ========================================================================== */
const Cheer = (() => {
  const calm = () => document.body.classList.contains('kids-calm');
  let ctx = null;

  function ac() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { ctx = new C(); } catch (e) { return null; }
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* fine */ } }
    return ctx;
  }

  function tone(freq, at, dur, gain, type) {
    const a = ac();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'triangle';
    o.frequency.value = freq;
    const t0 = a.currentTime + at;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain == null ? 0.07 : gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  /* A round of applause, made of noise rather than a recording: ten small
     claps over one second, band-passed so it reads as hands, not as static. */
  function applause() {
    if (calm()) return;
    const a = ac();
    if (!a) return;
    const dur = 1.2;
    const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) {
      const t = i / a.sampleRate;
      const beat = (t * 9) % 1;
      const clap = Math.max(0, Math.sin(Math.PI * beat) - 0.15);
      const fade = Math.min(1, t * 24) * Math.pow(1 - t / dur, 1.5);
      d[i] = (Math.random() * 2 - 1) * clap * fade;
    }
    const src = a.createBufferSource();
    src.buffer = buf;
    const bp = a.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 0.8;
    const g = a.createGain();
    g.gain.value = 0.5;
    src.connect(bp); bp.connect(g); g.connect(a.destination);
    src.start();
  }

  function chime() {
    if (calm()) return;
    [784, 988, 1319].forEach((f, i) => tone(f, i * 0.07, 0.34, 0.06));
  }

  /* A wrong answer: two notes falling, on a duller wave than the rising chime,
     so a child hears "not this one" before reading the cross. It is a nudge,
     not a buzzer - the next try is one tap away, and the sound is quieter than
     the one that celebrates. */
  function nope() {
    if (calm()) return;
    tone(392, 0, 0.16, 0.055, 'sine');
    tone(294, 0.12, 0.26, 0.045, 'sine');
  }

  function centre(el) {
    if (el && el.getBoundingClientRect) {
      const r = el.getBoundingClientRect();
      if (r.width || r.height) {
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
    }
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }

  /* ---- the confetti -------------------------------------------------- */
  function burst(el, opts) {
    if (calm()) return;
    const o = opts || {};
    const p = el && el.x != null ? el : centre(el);
    const n = o.n || 22;
    const spread = o.spread || 130;
    const layer = document.createElement('div');
    layer.className = 'kcheer-layer';
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < n; i += 1) {
      const bit = document.createElement('i');
      bit.className = 'c' + ((i % 8) + 1);
      const angle = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * spread;
      bit.style.left = p.x + 'px';
      bit.style.top = p.y + 'px';
      bit.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
      bit.style.setProperty('--dy', (Math.sin(angle) * dist + 90 + Math.random() * 110) + 'px');
      bit.style.setProperty('--rot', Math.round(Math.random() * 680 - 340) + 'deg');
      bit.style.animationDelay = Math.round(Math.random() * 90) + 'ms';
      bit.style.animationDuration = (o.dur || 1150) + 'ms';
      layer.appendChild(bit);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), (o.dur || 1150) + 420);
  }

  function flash(el) {
    if (calm()) return;
    const p = centre(el);
    const f = document.createElement('div');
    f.className = 'kcheer-flash';
    f.setAttribute('aria-hidden', 'true');
    f.style.setProperty('--x', p.x + 'px');
    f.style.setProperty('--y', p.y + 'px');
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 620);
  }

  function pop(el, glyph) {
    if (calm()) return;
    const p = centre(el);
    const s = document.createElement('span');
    s.className = 'kcheer-pop';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = glyph || '⭐';
    s.style.left = p.x + 'px';
    s.style.top = p.y + 'px';
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 950);
  }

  function glow(el) {
    if (!el || !el.classList || calm()) return;
    el.classList.remove('kcheer-glow');
    void el.offsetWidth;
    el.classList.add('kcheer-glow');
    setTimeout(() => el.classList.remove('kcheer-glow'), 950);
  }

  /* A right answer: confetti at the button, a chime, a gold ring on it. */
  function from(el) {
    burst(el, { n: 22, spread: 120 });
    flash(el);
    glow(el);
    chime();
  }

  /* A finished stage: everything, bigger - two bursts, the applause, the pop,
     and the ring, because this is the one that ends with a star. */
  function win(el) {
    burst(el, { n: 46, spread: 210 });
    flash(el);
    glow(el);
    pop(el, '🎉');
    chime();
    applause();
    setTimeout(() => burst(el, { n: 18, spread: 260, dur: 900 }), 220);
  }

  return { from, win, glow, burst, pop, applause, chime, no: nope };
})();


/* ----------------------------------------------------------------------------
 * KIDS VOICE
 * The first word bank has real recorded audio in kids/audio/<word>.mp3 so a
 * child hears the same clear voice every time and offline. Any other text,
 * or a word whose file fails, falls back to the device voice through Speech.
 * -------------------------------------------------------------------------- */
const KidsVoice = (() => {
  const slug = (s) => String(s == null ? '' : s).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  let sound = null;
  let wordSet = null;
  function watch(doc) {
    if (!doc || !Array.isArray(doc.words)) return;
    const set = new Set();
    doc.words.forEach((theme) => (theme.words || []).forEach((w) => {
      if (w && w.word) set.add(slug(w.word));
    }));
    wordSet = set;
  }
  function words() {
    if (!wordSet) {
      try {
        if (typeof Kids !== 'undefined' && Kids.data && Kids.data()) watch(Kids.data());
      } catch (e) { /* not loaded yet */ }
    }
    return wordSet || new Set();
  }
  const has = (text) => words().has(slug(text));
  function stop() {
    if (sound) {
      const old = sound;
      sound = null;
      try { old.unload(); } catch (e) { /* no audio */ }
    }
    try { if (typeof Speech !== 'undefined' && Speech.stop) Speech.stop(); } catch (e) { /* no voice */ }
  }
  function play(text, opts) {
    const t = String(text == null ? '' : text).trim();
    if (!t) return false;
    const o = opts || {};
    stop();
    const speak = () => {
      try {
        if (typeof Speech !== 'undefined' && Speech.speak) {
          if (!Speech.speak(t, o.onend || null, Object.assign({kind: 'Kids', title: t}, o)) && o.onend) o.onend();
        } else if (o.onend) o.onend();
      } catch (e) { if (o.onend) o.onend(); }
    };
    if (!has(t)) { speak(); return true; }
    if (typeof Howl === 'undefined') { speak(); return true; }
    try {
      const h = new Howl({
        src: ['kids/audio/' + slug(t) + '.mp3'],
        html5: true,
        onend: () => {
          if (sound === h) sound = null;
          try { h.unload(); } catch (e) { /* already gone */ }
          if (o.onend) o.onend();
        },
        onloaderror: () => {
          if (sound !== h) return;
          sound = null;
          try { h.unload(); } catch (e) { /* already gone */ }
          speak();
        },
        onplayerror: () => {
          if (sound !== h) return;
          sound = null;
          try { h.unload(); } catch (e) { /* already gone */ }
          speak();
        },
      });
      sound = h;
      const id = h.play();
      if (id == null) { sound = null; speak(); }
      return true;
    } catch (e) { sound = null; speak(); return true; }
  }
  return {play, watch};
})();
window.KidsVoice = KidsVoice;

const Kids = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  /* What the toolbar says in the kids app. The wording is the same idea as
     the adult label, shorter, because a child reads the icon first. */
  /* The tile says what it is in Persian, because that is the language the
     child reading it already has. English sits in the tooltip and the label
     for anyone who wants both - a nine-pixel tile cannot carry two lines, and
     a child who cannot read the word cannot use the section. */
  const LABELS = {
    hometoggle: 'خانه', chattoggle: 'گفتگو', kidstoggle: 'خانه', hqtoggle: 'سفر', wrqtoggle: 'حروف', cwtoggle: 'جدول', vtoggle: 'واژه‌ها',
    gtoggle: 'گرامر', ltoggle: 'شنیدن', rdtoggle: 'خواندن', stoggle: 'داستان',
    ntoggle: 'کارآگاه',
    actoggle: 'حساب',
    /* the tools behind More are mostly the adult ones, but a child who opens
       that drawer still has to be able to read what is in it */
    ftoggle: 'تلفظ', btoggle: 'کتاب‌ها',
    lvltoggle: 'سطح', pathtoggle: 'مسیر',
  };
  const LABELS_EN = {
    hometoggle: 'Home', chattoggle: 'Chat', kidstoggle: 'Home', hqtoggle: 'Quest', wrqtoggle: 'Letters', cwtoggle: 'Puzzle', vtoggle: 'Words',
    gtoggle: 'Grammar', ltoggle: 'Listening', rdtoggle: 'Read', stoggle: 'Stories',
    ntoggle: 'Detective', actoggle: 'Account',
    ftoggle: 'Say', btoggle: 'Books',
    lvltoggle: 'Level', pathtoggle: 'Path',
  };
  /* Tools that need a sentence of explanation: they wait behind More. The
     level check, the learning path and the course-book
     library are not on this list and not behind More either - they are gone
     from the child's copy of the app, because a seven-level placement exam,
     a path built from one and a book shelf are the adult
     course, not what a child opens to learn a word. */
  const ADVANCED = ['ftoggle', 'ntoggle',
    'hqtoggle', 'wrqtoggle', 'cwtoggle'];

  let doc = null, pending = null, labeled = false, moreBound = false;
  let landed = false;

  /* Where the child was last, so the home page can offer one tap back into it
     instead of making them find the tile again. It is a section id only: no
     answer, no score, nothing that could go stale. */
  const LAST = 'fluentify.kids.last';
  const KID_SECTIONS = {
    vpanel: ['Words', 'واژه‌ها', '🎨'], gpanel: ['Grammar', 'گرامر', '📘'],
    rdpanel: ['Reading', 'خواندن', '📖'], lpanel: ['Listening', 'شنیدن', '🎧'],
    hqpanel: ['Hero Quest', 'سفر قهرمان', '🗺️'],
    wrqpanel: ['Word Quest', 'جست‌وجوی واژه', '🔤'],
    cwpanel: ['Crossword', 'جدول کلمات', '🧩'],
    krpanel: ['Review', 'مرور ۵ واژه', '⭐'],
    sbpanel: ['Sentence builder', 'جمله‌ساز', '🧱'],
    ksaypanel: ['Say it', 'بگو و بشنو', '🎙️'],
    kppanel: ['Parent report', 'گزارش پدر و مادر', '👨‍👩‍👧'],
    stpanel: ['Stories', 'داستان‌ها', '📚'], fpanel: ['Sentences', 'جمله‌ها', '💬'],
    kpanel: ['Home', 'خانه', '🏠'],
  };
  function remember(id) {
    try { localStorage.setItem(LAST, id); } catch (e) { /* private */ }
  }
  function lastSection() {
    try {
      const id = localStorage.getItem(LAST);
      return id && KID_SECTIONS[id] && id !== 'kpanel' ? id : '';
    } catch (e) { return ''; }
  }

  function load() {
    if (!pending) pending = loadJSON('kids').then((d) => {
      doc = d;
      if (typeof KidsVoice !== 'undefined') KidsVoice.watch(d);
      return d;
    });
    return pending;
  }
  const data = () => doc;

  /* The predicate every kid entry point starts with. It reads the account,
     so it is true only while a child is signed in. */
  function on() {
    return typeof Experience !== 'undefined' && Experience.kids();
  }

  /* ---- the toolbar ----------------------------------------------------- */
  function enable() {
    ensureKidsCss();
    loadKidsTools();
    KAnim.apply();
    const tools = document.querySelector('.tools');
    if (tools) tools.classList.add('kidtools');
    if (!labeled) {
      labeled = true;
      Object.keys(LABELS).forEach((id) => {
        const btn = $(id);
        if (!btn) return;
        const span = btn.querySelector('span');
        if (span && !span.dataset.adultLabel) {
          span.dataset.adultLabel = span.textContent;
          span.textContent = LABELS[id];
          span.dir = 'rtl';
          span.lang = 'fa';
          /* the tile is the only place both words can live: the face says it
             in Persian, the name and the tooltip repeat it with the English */
          btn.dataset.adultName = btn.getAttribute('aria-label') || '';
          btn.setAttribute('aria-label', LABELS_EN[id] + ' — ' + LABELS[id]);
          btn.title = LABELS_EN[id] + ' / ' + LABELS[id];
        }
      });
      ADVANCED.forEach((id) => { const b = $(id); if (b) b.classList.add('kadv'); });
    }
    /* Today's English belongs to the adult shell. A child already has the
       words of the day on their home tile, so the toolbar drops the section
       altogether instead of parking it behind More, and a panel left open
       from a previous session is closed rather than shown. */
    const today = $('dtoggle');
    if (today) today.hidden = true;
    if (Panels.isOpen() === 'dpanel') Panels.set('dpanel', false);
    /* The adult Review list is not part of the kids app: it is filled from
       words saved in the adult word cards, so in this band it is always
       empty. Hide its tile and close its panel rather than show a blank
       section. */
    const review = $('rtoggle');
    if (review) review.hidden = true;
    if (Panels.isOpen() === 'rpanel') Panels.set('rpanel', false);
    /* The card mounts itself into the conversation, not into the panel, so
       hiding the tile was never enough: a child's chat still carried "Today's
       English" at the top of it. The card comes out here, the badge goes with
       it, and the panel is hidden for this band as well. */
    try { Weekly.removeCard(); } catch (e) { /* weekly not built yet */ }
    const dbadge = $('dbadge');
    if (dbadge) { dbadge.hidden = true; dbadge.textContent = ''; }
    /* The composer is the one place a child must understand to start: it asks
       for a word in Persian first, then repeats it in English. */
    const composer = $('input');
    if (composer && !composer.dataset.kidAsk) {
      composer.dataset.kidAsk = '1';
      composer.dataset.adultPlaceholder = composer.placeholder;
      composer.placeholder = 'یک واژه به فارسی بنویس… مثل «سیب» / write a word';
      composer.setAttribute('aria-label', 'Your question / پرسش تو: یک واژه یا جمله');
    }
    /* The fox on the home card listens while the child is typing and waves
       again when they leave. Nothing is stored: it follows the field. */
    const field = $('input');
    if (field && !field.dataset.kfox) {
      field.dataset.kfox = '1';
      const face = () => document.querySelector('.khero .kface .kchar');
      field.addEventListener('focus', () => {
        const f = face();
        if (f) f.setAttribute('data-mood', 'listen');
      });
      field.addEventListener('blur', () => {
        const f = face();
        if (f) f.setAttribute('data-mood', 'wave');
      });
    }
    KAnim.apply();
    const more = $('kidsmore');
    if (more) {
      more.hidden = false;
      const moreLabel = more.querySelector('span');
      if (moreLabel && !moreLabel.dataset.adultLabel) {
        moreLabel.dataset.adultLabel = moreLabel.textContent;
        moreLabel.textContent = 'بیشتر';
        more.title = 'More / بیشتر';
      }
      if (!moreBound) {
        moreBound = true;
        more.onclick = () => {
          const list = document.querySelector('.tools');
          const open = !list.classList.contains('moreopen');
          list.classList.toggle('moreopen', open);
          more.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
      }
    }
  }

  function off() {
    /* Calm mode is a child's setting, and the class it toggles styles the kids
       drawings. Leaving it on the body after the switch would keep an adult
       page in a state its own account panel has no switch for. */
    document.body.classList.remove('kids-calm');
    const tools = document.querySelector('.tools');
    if (tools) tools.classList.remove('kidtools', 'moreopen');
    document.querySelectorAll('.kadv').forEach((b) => b.classList.remove('kadv'));
    if (labeled) {
      Object.keys(LABELS).forEach((id) => {
        const btn = $(id);
        const span = btn && btn.querySelector('span[data-adult-label]');
        if (span) {
          span.textContent = span.dataset.adultLabel;
          delete span.dataset.adultLabel;
          span.removeAttribute('dir');
          span.removeAttribute('lang');
        }
        if (btn && btn.dataset.adultName != null) {
          btn.setAttribute('aria-label', btn.dataset.adultName);
          delete btn.dataset.adultName;
          btn.removeAttribute('title');
        }
      });
      labeled = false;
    }
    const more = $('kidsmore');
    if (more) {
      more.hidden = true;
      more.setAttribute('aria-expanded', 'false');
      const moreLabel = more.querySelector('span');
      if (moreLabel && moreLabel.dataset.adultLabel) {
        moreLabel.textContent = moreLabel.dataset.adultLabel;
        delete moreLabel.dataset.adultLabel;
        more.removeAttribute('title');
      }
    }
    const today = $('dtoggle');
    if (today) today.hidden = false;
    const review = $('rtoggle');
    if (review) review.hidden = false;
    const composer = $('input');
    if (composer && composer.dataset.kidAsk) {
      delete composer.dataset.kidAsk;
      if (composer.dataset.adultPlaceholder) composer.placeholder = composer.dataset.adultPlaceholder;
      delete composer.dataset.adultPlaceholder;
      composer.setAttribute('aria-label', 'Message / پیام');
    }
    if (Panels.isOpen() === 'kpanel') Panels.set('kpanel', false);
    if (Panels.isOpen() === 'hqpanel') Panels.set('hqpanel', false);
    landed = false;
  }

  /* ---- small shared pieces -------------------------------------------- */
  function praise() {
    const c = (doc && doc.chat) || {};
    return c.praise_en || 'You are doing great! 🌟';
  }

  /* A say button and the wave that shows a voice is running. The wave is
     decoration over a control that already says what it does. */
  function sayButton(text) {
    const wrap = document.createElement('span');
    wrap.className = 'ksaywrap';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ksay';
    b.textContent = '🔊';
    b.title = 'Hear it — بشنو';
    b.setAttribute('aria-label', 'Hear ' + text);
    const wv = KAnim.wave();
    b.onclick = () => KAnim.say(text, wv, b);
    wrap.append(b, wv);
    return wrap;
  }

  /* A labelled line: what it is, then what it says. A definition and the
     example that shows the definition in use are painted from here, so the two
     can never end up looking like the same paragraph. The label row is handed
     back on __labrow, which is where a speaker button belongs. */
  function kidLine(text, label, cls) {
    const box = document.createElement('div');
    box.className = cls;
    if (label) {
      const row = document.createElement('div');
      row.className = 'klabrow';
      const lab = document.createElement('span');
      lab.className = 'klab';
      lab.textContent = label;
      row.appendChild(lab);
      box.appendChild(row);
      box.__labrow = row;
    }
    const t = document.createElement('span');
    t.className = 'klinetext';
    t.textContent = text || '';
    box.appendChild(t);
    return box;
  }

  function fa(text, cls) {
    const el = document.createElement('div');
    el.className = cls || 'kfa';
    el.dir = 'rtl';
    el.lang = 'fa';
    el.textContent = text || '';
    return el;
  }

  /* A title as a beginner reads it: the Persian name first and bold, the
     English name underneath. Two elements, because one text node carrying both
     directions is the bug the dictionary panel already paid for. A row with no
     Persian title yet still shows its English name rather than an empty line. */
  function kTitle(en, faText) {
    const wrap = document.createElement('span');
    const f = document.createElement('b');
    f.className = 'kfa-lead';
    f.dir = 'rtl';
    f.lang = 'fa';
    f.textContent = faText || en;
    wrap.appendChild(f);
    if (faText && en) {
      const e = document.createElement('i');
      e.className = 'ken-sub';
      e.textContent = en;
      wrap.appendChild(e);
    }
    return wrap;
  }

  /* Counts a child reads: "4 lines" is «۴ خط». */
  function kDigits(n) {
    return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  }

  /* A quiz of three-option questions. Options are buttons, never a select: a
     child taps the word, and the row says why as soon as the tap lands. */
  function quiz(container, items) {
    (items || []).forEach((item, index) => {
      const wrap = document.createElement('div');
      wrap.className = 'kq';
      const q = document.createElement('div');
      q.className = 'kqq';
      q.textContent = (index + 1) + '. ' + item.q;
      wrap.appendChild(q);
      const opts = document.createElement('div');
      opts.className = 'kopts';
      const why = document.createElement('div');
      why.className = 'kwhy';
      why.hidden = true;
      (item.options || []).forEach((option) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'kopt';
        b.textContent = option;
        b.dataset.val = option;
        b.onclick = () => {
          if (opts.dataset.done) return;
          opts.dataset.done = '1';
          const right = option === item.answer;
          b.classList.add(right ? 'ok' : 'no');
          /* A tick or a cross on the option itself, so the answer is not left
             to colour alone - the same reason the row spells out why. */
          [...opts.children].forEach((o) => {
            o.disabled = true;
            const answer = o.dataset.val === item.answer;
            if (answer) o.classList.add('ok');
            o.textContent = (answer ? '✓ ' : (o === b ? '✗ ' : '')) + o.dataset.val;
          });
          why.hidden = false;
          why.innerHTML = '<div class="ken">' + (right ? '✓ ' : '') + esc(item.why_en) + '</div>' +
            '<div class="kfa" dir="rtl" lang="fa">' + esc(item.why_fa) + '</div>';
          if (right) {
            wrap.classList.add('kspark');
            KAnim.celebrate(wrap);
            Cheer.from(b);
            const win = document.createElement('div');
            win.className = 'kwin';
            win.innerHTML = '⭐ ' + esc(praise()) +
              ' <span class="kfa" dir="rtl" lang="fa">آفرین!</span>';
            wrap.appendChild(win);
          } else {
            wrap.classList.add('knudge');
            Cheer.no(b);
            setTimeout(() => wrap.classList.remove('knudge'), 400);
          }
        };
        opts.appendChild(b);
      });
      wrap.append(opts, why);
      container.appendChild(wrap);
    });
  }

  function back(label, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'kback';
    b.textContent = '← ' + label;
    b.onclick = fn;
    return b;
  }

  function listButton(kind, item, fn, count) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'krowbtn';
    const ico = document.createElement('span');
    ico.className = 'kico';
    ico.textContent = item.emoji || '⭐';
    const body = document.createElement('span');
    body.appendChild(kTitle(item.title_en, item.title_fa));
    const n = document.createElement('span');
    n.className = 'kn';
    n.textContent = count || '';
    b.append(ico, body, n);
    b.onclick = fn;
    return b;
  }

  /* ---- the home page --------------------------------------------------- */
  function minutesToday() {
    try { return Study.stats().today || 0; } catch (e) { return 0; }
  }

  function starCount(sec) { return Math.max(0, Math.min(5, Math.floor(sec / 180))); }

  function hero(name, sec) {
    const el = document.createElement('section');
    el.className = 'khero';
    const face = document.createElement('div');
    face.className = 'kface';
    /* The mascot herself: the welcome pose, standing, smiling, one paw ready
       to wave. It is the same master character every other card draws. */
    face.appendChild(KAnim.fox('welcome', 56));
    const greet = document.createElement('div');
    greet.className = 'kgreet';
    const hi = document.createElement('b');
    hi.textContent = 'Hi' + (name ? ', ' + name.split(' ')[0] : '') + '! 👋';
    /* One sentence per register: a six-year-old wants an invitation to play,
       a thirteen-year-old wants to be asked what they can do, and neither one
       should be reading the other's greeting. */
    const tier = (typeof Experience !== 'undefined' && Experience.tier()) || 'mid';
    const GREETING = {
      young: ['Let us play with English today!', 'بیا امروز با انگلیسی بازی کنیم!'],
      mid: ['Let us learn something fun today.', 'بیا امروز یک چیز بامزه یاد بگیریم.'],
      older: ['Ready for today\u2019s English?', 'برای انگلیسی امروز آماده‌ای؟'],
    };
    const pair = GREETING[tier] || GREETING.mid;
    const line = document.createElement('span');
    line.textContent = pair[0];
    const lineFa = document.createElement('span');
    lineFa.className = 'kfa';
    lineFa.dir = 'rtl';
    lineFa.lang = 'fa';
    lineFa.textContent = pair[1];
    const stars = document.createElement('div');
    stars.className = 'kstars';
    stars.setAttribute('aria-label', 'Stars today');
    const got = starCount(sec);
    for (let i = 0; i < 5; i += 1) {
      const s = document.createElement('i');
      if (i < got) s.className = 'on';
      stars.appendChild(s);
    }
    /* One progress readout instead of three. The stars were always the thing a
       child understood; the bar under them said the same thing again in a
       language about goals, and "23 min today / goal 15 min" said it a third
       time as arithmetic. The stars stay, with one line under them that names
       the count in words - so the number is readable, not only countable. */
    const row = document.createElement('div');
    row.className = 'kstars-row';
    const count = document.createElement('span');
    count.className = 'kstars-n';
    count.textContent = got + ' of 5 stars';
    const countFa = document.createElement('span');
    countFa.className = 'kstars-fa';
    countFa.dir = 'rtl';
    countFa.lang = 'fa';
    countFa.textContent = got + ' ستاره از ۵';
    row.append(stars, count, countFa);
    greet.append(hi, line, lineFa, row);
    el.append(face, greet);
    el.setAttribute('aria-label', 'Hi' + (name ? ', ' + name.split(' ')[0] : '') + ' · ' + got + ' of 5 stars today');
    return el;
  }

  function openPanel(id) {
    if (KID_SECTIONS[id] && id !== 'kpanel') remember(id);
    if (Panels.isOpen() === id) return;
    Panels.set(id, true, PANEL_ON_OPEN[id]);
  }

  /* One tap back to the section the child was using. It is a section id, so
     there is nothing here that can go stale, and a first visit gets the word
     bank, which is where a kid account should start. */
  function continueCard() {
    const last = lastSection();
    const id = last || 'vpanel';
    const meta = KID_SECTIONS[id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'kcont';
    b.innerHTML = '<span class="kico">' + meta[2] + '</span>' +
      '<span class="kct"><b>' + (last ? 'Continue: ' + esc(meta[0]) : 'Start with ' + esc(meta[0])) +
      '</b><i>' + (last ? 'ادامه: ' : 'شروع با ') + esc(meta[1]) + '</i></span>' +
      '<span class="kgo">Go →</span>';
    b.onclick = () => openPanel(id);
    return b;
  }

  async function home() {
    const panel = $('kbody');
    if (!panel) return;
    const account = Auth.profile();
    let d = null;
    try { d = await load(); } catch (e) { d = null; }
    panel.innerHTML = '';
    KAnim.boot();
    if (!d) {
      panel.innerHTML = '<p class="kcard">The games could not be read. / ' +
        '<bdi dir="rtl" lang="fa">بازی‌ها خوانده نشدند.</bdi></p>';
      return;
    }
    panel.appendChild(hero(account ? account.name : '', minutesToday()));
    /* A short home: the welcome card, one continue button, and four big doors
       to the things to do. The extra cards that used to sit between them are
       gone so the page reads as one column, not a stack of boxes. */
    panel.appendChild(continueCard());
    const links = document.createElement('div');
    links.className = 'khome-links';
    const door = (cls, icon, title, sub, panelId) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'kcard khlink ' + cls;
      b.innerHTML = '<span aria-hidden="true">' + icon + '</span><b>' + title +
        '</b><i lang="en">' + sub + '</i>';
      b.onclick = () => Panels.set(panelId, true, PANEL_ON_OPEN[panelId]);
      return b;
    };
    links.append(
      door('kc-sun', '⭐', 'مرور ۵ واژه', 'Daily review', 'krpanel'),
      door('kc-purple', '🧱', 'جمله‌ساز', 'Sentence builder', 'sbpanel'),
      door('kc-green', '📖', 'داستان‌ساز', 'Story maker', 'kspanel'),
      door('kc-blue', '🎙️', 'بگو و بشنو', 'Say the word', 'ksaypanel')
    );
    panel.appendChild(links);
  }

  /* ---- Me: the child's own page ----------------------------------------
     The account panel is an adult document: a certificate name, a session
     clock, "stored on this device only", a password form with three fields.
     Every one of those is a real thing a parent may need, and none of them is
     a thing a seven-year-old can read. A child opening "Me" wants to know who
     they are, what they have collected, and how to make the fox stop moving.

     So the kids band gets the same facts in the shape a child reads: a face
     that looks back, one big number of stars, three small counts, one switch,
     and a door marked for grown-ups. Nothing has been removed - the full
     account (name, password, sign out) is one tap away on a page that says it
     is for adults, which is also the honest place for it. */
  function me() {
    const body = $('acbody');
    if (!body) return;
    const panel = document.getElementById('acpanel');
    const keep = panel ? panel.scrollTop : 0;
    const account = (typeof Auth !== 'undefined' && Auth.profile) ? Auth.profile() : null;
    const hd = panel ? panel.querySelector('h3') : null;
    if (hd) {
      hd.textContent = '';
      const b = document.createElement('bdi');
      b.className = 'fa';
      b.lang = 'fa';
      b.dir = 'rtl';
      b.textContent = 'من';
      hd.appendChild(b);
    }
    const faNum = (n) => String(n == null ? 0 : n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
    let study = {};
    try { study = Study.stats() || {}; } catch (e) { study = {}; }
    const cw = (typeof Crossword !== 'undefined' && Crossword.summary)
      ? Crossword.summary() : {done: 0, stars: 0};
    const wq = (typeof WordQuest !== 'undefined' && WordQuest.summary)
      ? WordQuest.summary() : {done: 0, stars: 0};
    const hq = (typeof Quest !== 'undefined' && Quest.summary)
      ? Quest.summary() : {done: 0, stars: 0};
    const stars = (cw.stars || 0) + (wq.stars || 0) + (hq.stars || 0);
    const puzzles = (cw.done || 0) + (wq.done || 0) + (hq.done || 0);
    const today = Math.max(0, Math.round((study.today || 0) / 60));
    const streak = study.streak || 0;
    const name = account && account.name ? String(account.name).split(' ')[0] : '';
    const quiet = KAnim.calm();
    const word = quiet ? 'آرام' : 'پرتحرک';
    let missionsHtml = '';
    let badgesHtml = '';
    let badgeCount = 0;
    let badgeTotal = 0;
    try {
      const kp = (typeof KidsProgress !== 'undefined' && KidsProgress) ||
        (typeof KidsTools !== 'undefined' && KidsTools.progress) || null;
      const ms = kp && kp.missions ? kp.missions() : [];
      missionsHtml = ms.map((m) => '<div class="kme-mission' + (m.done ? ' done' : '') + '">' +
        '<span aria-hidden="true">' + m.icon + '</span><div><b>' + esc(m.title) + '</b>' +
        '<small>' + faNum(Math.min(m.now, m.goal)) + ' از ' + faNum(m.goal) + '</small></div>' +
        '<i aria-hidden="true">' + (m.done ? '✅' : '⭕') + '</i></div>').join('');
      const bs = kp && kp.badges ? kp.badges() : [];
      badgeTotal = bs.length;
      badgeCount = bs.filter((b) => b.owned).length;
      badgesHtml = bs.map((b) => '<span class="kme-badge' + (b.owned ? ' owned' : '') +
        '" title="' + esc(b.title) + '"><span aria-hidden="true">' + (b.owned ? b.icon : '🔒') +
        '</span><small>' + esc(b.title) + '</small></span>').join('');
    } catch (e) { /* progress not ready yet */ }

    body.className = 'kme';
    body.innerHTML = `
      <section class="khero kme-hero">
        <div class="kface"></div>
        <div class="kgreet">
          <b>سلام${name ? '، ' + esc(name) : ''}! 👋</b>
          <span class="kfa">این صفحه مال خودت است.</span>
        </div>
      </section>

      <section class="kcard kc-sun kme-stars" aria-label="ستاره‌های من">
        <div class="kme-head"><span class="kme-emoji kme-star-emblem" aria-hidden="true">⭐</span>
          <div><b>ستاره‌های من</b></div></div>
        <div class="kme-big"><b>${faNum(stars)}</b>
          <span>ستاره برای بازی</span></div>
      </section>

      <div class="kme-grid">
        <section class="kcard kc-blue kme-tile">
          <span class="kme-emoji" aria-hidden="true">⏱️</span>
          <b>${faNum(today)}<small> دقیقه</small></b>
          <span>امروز بازی کردی</span>
        </section>
        <section class="kcard kc-coral kme-tile">
          <span class="kme-emoji" aria-hidden="true">🔥</span>
          <b>${faNum(streak)}</b>
          <span>روز پشت سر هم</span>
        </section>
        <section class="kcard kc-teal kme-tile">
          <span class="kme-emoji" aria-hidden="true">🧩</span>
          <b>${faNum(puzzles)}</b>
          <span>معما حل شده</span>
        </section>
      </div>

      <section class="kcard kc-purple kme-missions" aria-label="ماموریت‌های امروز">
        <div class="kme-head"><span class="kme-emoji" aria-hidden="true">🎯</span>
          <div><b>ماموریت‌های امروز</b>
            <small>با بازی کردن کامل می‌شوند.</small></div>
        </div>
        <div class="kme-mission-list">${missionsHtml || '<p class="kme-empty">امروز ماموریتی نیست.</p>'}</div>
      </section>

      <section class="kcard kc-purple kme-badges" aria-label="برچسب‌های من">
        <div class="kme-head"><span class="kme-emoji" aria-hidden="true">🏅</span>
          <div><b>برچسب‌های من</b>
            <small>${faNum(badgeCount)} از ${faNum(badgeTotal)} برچسب</small></div>
        </div>
        <div class="kme-badge-grid">${badgesHtml || '<p class="kme-empty">هنوز برچسبی نیست.</p>'}</div>
      </section>

      <section class="kcard kc-purple kme-calm">
        <div class="kme-head"><span class="kme-emoji" aria-hidden="true">🧸</span>
          <div><b>تصویرهای آرام</b>
            <small>وقتی می‌خواهی آرام باشد، حرکت‌ها را خاموش کن.</small></div>
        </div>
        <button type="button" class="kme-switch" aria-pressed="${quiet ? 'true' : 'false'}">
          <span class="kme-switch-dot" aria-hidden="true"></span><b>${word}</b>
        </button>
      </section>

      <details class="kme-grown">
        <summary><span aria-hidden="true">👨‍👩‍👧</span> برای بزرگ‌ترها</summary>
        <p>از یک بزرگ‌تر بخواه این صفحه را باز کند. نام، ایمیل و گذرواژهٔ تو آنجاست.</p>
        <button type="button" class="kme-open">باز کردن حساب کامل</button>
        <button type="button" class="kme-parent">گزارش پیشرفت برای پدر و مادر</button>
      </details>

      <button type="button" class="kme-back">ادامهٔ بازی <span aria-hidden="true">←</span></button>`;

    const face = body.querySelector('.kme-hero .kface');
    if (face) face.appendChild(KAnim.fox('wave', 54));

    /* The switch changes one thing and shows that it changed: repainting the
       whole page to move a pill would take the child's place in it, which is
       the same mistake the adult panel's scroll restore exists to undo. */
    const sw = body.querySelector('.kme-switch');
    if (sw) {
      sw.onclick = () => {
        const on = KAnim.toggle();
        sw.setAttribute('aria-pressed', on ? 'true' : 'false');
        const b = sw.querySelector('b');
        if (b) b.textContent = on ? 'آرام' : 'پرتحرک';
      };
    }
    const open = body.querySelector('.kme-open');
    if (open) open.onclick = () => { if (Auth.paintAccount) Auth.paintAccount({full: true}); };
    const pbtn = body.querySelector('.kme-parent');
    if (pbtn) pbtn.onclick = () => Panels.set('kppanel', true, PANEL_ON_OPEN.kppanel);
    const back = body.querySelector('.kme-back');
    if (back) back.onclick = () => openPanel('kpanel');

    if (panel && keep) panel.scrollTop = keep;
  }

  /* ---- the word detective ----------------------------------------------
     Analyze is a linguistics panel: a sentence, then a table of words with
     tags, lemmas and grammatical roles, then structure cards and a list of
     the tagger's own caveats. It is good at what it does and it is written
     for someone who already knows what "lemma" means.

     A child gets the same analysis read a different way: the sentence as
     coloured word tiles, one colour per kind of word, each tile naming that
     kind in plain words ("🍎 thing") in both languages, and the whole table
     kept behind a fold marked for grown-ups. Nothing is hidden from a parent
     - it is one tap down - and nothing on the surface needs a grammar term. */
  /* [emoji, plain name, Persian name, colour, what that kind of word does in
     Persian] — the fifth slot is the part a child is actually learning: not
     what the word is called, but what it does in the sentence. */
  const KID_POS = {
    NOUN: ['🍎', 'thing', 'چیز', 1, 'چیز، جا یا ایده‌ای را نام می‌برد'],
    PROPN: ['🏷️', 'name', 'نام', 2, 'نام یک شخص یا یک جا'],
    VERB: ['🏃', 'action', 'کار', 3, 'کاری را که انجام می‌شود می‌گوید'],
    AUX: ['🔧', 'helper word', 'واژهٔ کمکی', 4, 'به فعل کمک می‌کند تا زمانش را بسازد'],
    ADJ: ['🎨', 'describing word', 'صفت', 5, 'چیزی را توصیف می‌کند'],
    ADV: ['💨', 'how or when', 'قید', 6, 'می‌گوید چطور یا کِی'],
    PRON: ['👤', 'someone', 'ضمیر', 7, 'جانشین اسم می‌شود'],
    DET: ['👉', 'which one', 'حرف تعریف', 8, 'نشان می‌دهد کدام یکی'],
    ADP: ['🔗', 'linking word', 'حرف اضافه', 1, 'یک اسم را به بقیهٔ جمله وصل می‌کند'],
    CCONJ: ['➕', 'joining word', 'حرف ربط', 2, 'دو چیز هم‌ارز را به هم وصل می‌کند'],
    SCONJ: ['🔀', 'joining word', 'حرف ربط', 3, 'دو جمله را به هم وصل می‌کند'],
    NUM: ['🔢', 'number', 'عدد', 4, 'یک عدد را می‌گوید'],
    PART: ['✨', 'little word', 'واژهٔ کوچک', 6, 'واژهٔ کوچکی که به ساخت جمله کمک می‌کند'],
    INTJ: ['😮', 'a feeling', 'احساس', 5, 'یک احساس را نشان می‌دهد'],
    X: ['❓', 'word', 'واژه', 7, 'واژه‌ای که دسته‌اش روشن نیست'],
  };
  const KID_SENTENCES = [
    'I have a dog.',
    'She is very happy.',
    'We play football in the park.',
    'My cat sleeps on the bed.',
    'The birds are singing.',
    'Can you help me?',
  ];

  function analysisHtml(r) {
    const toks = (r.tokens || []).filter((t) => ['PUNCT', 'SYM'].indexOf(t.pos) === -1);
    const chips = toks.map((t) => {
      const meta = KID_POS[t.pos] || KID_POS.X;
      return '<li class="kpos k-c' + meta[3] + '">' + sayBtn(t.text, 'ksay') +
        '<b>' + esc(t.text) + '</b>' +
        '<span aria-hidden="true">' + meta[0] + '</span>' +
        '<small>' + esc(meta[1]) + '<i lang="fa" dir="rtl">' + esc(meta[2]) + '</i>' +
        '<em lang="fa" dir="rtl">' + esc(meta[4]) + '</em></small></li>';
    }).join('');
    const shapes = (r.structureDetails || []).filter((d) => d.label_en).slice(0, 3).map((d) =>
      '<div class="kshape"><b>✨ ' + esc(d.label_en) + '</b>' +
      '<i lang="fa" dir="rtl">' + esc(d.label_fa || '') + '</i>' +
      (d.note_fa ? '<p lang="fa" dir="rtl">' + esc(d.note_fa) + '</p>' : '') + '</div>').join('');

    return '<div class="kan">' +
      '<p class="kan-lead">' + sayBtn(r.analysedSentence || r.originalSentence, 'kan-say') +
        'I found <b>' + toks.length + '</b> word' + (toks.length === 1 ? '' : 's') +
        '. One colour means one kind of word, and every card says what that kind does. ' +
        '<i lang="fa" dir="rtl">' + toks.length + ' واژه پیدا کردم. هر رنگ یعنی یک نوع واژه؛ ' +
        'هر کارت می‌گوید آن نوع واژه چه کاری می‌کند.</i></p>' +
      '<ul class="kwl">' + chips + '</ul>' +
      (shapes ? '<div class="kan-lead">What kind of sentence? ' +
        '<i lang="fa" dir="rtl">این جمله چه شکلی است؟</i></div><div class="kshapes">' + shapes + '</div>' : '') +
      '<details class="kan-more"><summary>More for grown-ups — برای بزرگ‌ترها</summary>' +
        '<div class="kan-table">' + renderAnalysis(r) + '</div></details>' +
      '</div>';
  }

  function analyze() {
    const panel = $('npanel');
    if (!panel || typeof Analyser === 'undefined') return;
    Analyser.mount();
    panel.classList.add('kdet');
    panelTitle('npanel', 'Word detective', 'کارآگاه واژه‌ها');
    const input = $('ninput');
    if (input) {
      input.placeholder = 'Write an English sentence… / یک جملهٔ انگلیسی بنویس…';
      input.setAttribute('aria-label', 'The sentence for the word detective');
    }
    const go = $('ngo');
    if (go) {
      go.textContent = 'Look at it 🔍';
      go.setAttribute('aria-label', 'Look at my sentence · جمله‌ام را نگاه کن');
    }
    const row = $('nexamples');
    if (row) {
      row.textContent = '';
      dailyExamples(KID_SENTENCES, 4).forEach((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'nex kex';
        b.textContent = s;
        b.onclick = () => Analyser.run(s);
        row.appendChild(b);
      });
    }
    const res = $('nresult');
    if (res && !res.dataset.kid) {
      res.dataset.kid = '1';
      res.innerHTML = '<div class="kan-empty"><span aria-hidden="true">🕵️</span>' +
        '<b>Write a sentence, or tap one above.</b>' +
        '<i lang="fa" dir="rtl">یک جمله بنویس یا یکی از بالا را بزن.</i>' +
        '<small>I will show you what every word is doing. ' +
        '<i lang="fa" dir="rtl">نشان می‌دهم هر واژه چه کاری می‌کند.</i></small></div>';
    }
  }

  function land() {
    if (landed) return;
    landed = true;
    Panels.set('kpanel', true, () => home());
  }

  /* The register is read from the age, so entering the age on the gate (or
     switching it) has to repaint the page that is already open - otherwise a
     child sees the greeting of whichever register they had a moment ago. */
  function repaint() {
    if (on() && Panels.isOpen() === 'kpanel') home();
  }

  /* ---- the panels ------------------------------------------------------ */
  async function panelTitle(id, en, faText) {
    const panel = $(id);
    const h = panel ? panel.querySelector('h3') : null;
    if (h) {
      h.textContent = en + ' — ';
      const b = document.createElement('bdi');
      b.className = 'fa';
      b.lang = 'fa';
      b.dir = 'rtl';
      b.textContent = faText;
      h.appendChild(b);
    }
  }

  async function vocab() {
    const box = $('domains');
    if (!box) return;
    const d = await load().catch(() => null);
    /* The one search box the panels already share, now aimed at the word bank
       as well: an English word, a Persian meaning, or part of either. */
    const search = $('vsearch');
    if (search) {
      search.hidden = false;
      search.placeholder = 'Search words… / جست‌وجوی واژه‌ها…';
    }
    window.__kidsVocab = vocab;
    panelTitle('vpanel', 'Words', 'واژه‌ها');
    box.innerHTML = '';
    if (!d) { box.textContent = 'Words could not be read.'; return; }
    const typed = window.__vFilter != null ? window.__vFilter : (search ? search.value : '');
    const terms = PanelSearch.fold(String(typed || '')).split(' ').filter(Boolean);
    const wrap = document.createElement('div');
    wrap.className = 'klist';
    const shown = (d.words || []).filter((theme) => {
      if (!terms.length) return true;
      const hay = PanelSearch.fold([theme.title_en, theme.title_fa].concat(
        (theme.words || []).map((w) => [w.word, w.fa, w.def_en].join(' '))).join(' '));
      return terms.every((t) => hay.includes(t));
    });
    shown.forEach((theme) => {
      const count = terms.length
        ? kDigits((theme.words || []).filter((w) => terms.every((t) =>
            PanelSearch.fold([w.word, w.fa, w.def_en].join(' ')).includes(t))).length) + ' پیدا شد'
        : kDigits((theme.words || []).length) + ' واژه';
      wrap.appendChild(listButton('theme', theme,
        () => themeWords(d, theme, terms), count));
    });
    if (terms.length && !shown.length) {
      const none = document.createElement('p');
      none.className = 'kempty';
      none.textContent = 'No word here yet — واژه‌ای پیدا نشد';
      wrap.appendChild(none);
    }
    box.appendChild(wrap);
    KAnim.stagger(wrap);
  }

  /* The picture a word is taught with.

     Every taught word carries a photograph of the thing it names - a real
     apple, a real horse, a real bedroom - because a child who has the word
     and the thing in front of them at the same moment learns the pair, not a
     definition. The files are bundled: kids/words/<word>.webp, fetched once by
     tools/fetch_kids_word_images.py from CC0/public-domain photographs and
     credited in kids/words/credits.json. The drawn glyph stays as the
     fallback, so a word whose picture failed to decode still has art instead
     of an empty box. */
  function wordPicture(w, theme) {
    if (!w.img) return KAnim.art(w.word, theme.emoji, w.move);
    const im = document.createElement('img');
    im.className = 'kwimg';
    im.src = w.img;
    if (/^kids\/words\/[a-z0-9-]+\.webp$/.test(w.img)) {
      im.srcset = w.img.replace(/\.webp$/, '-sm.webp') + ' 200w, ' + w.img + ' 480w';
      im.sizes = '(max-width: 520px) 84px, 120px';
    }
    im.alt = w.word;
    im.width = 480;
    im.height = 360;
    im.loading = 'lazy';
    im.decoding = 'async';
    im.onerror = () => {
      const art = KAnim.art(w.word, theme.emoji, w.move);
      if (art && im.parentNode) im.replaceWith(art);
    };
    return im;
  }

  function themeWords(d, theme, terms) {
    const box = $('domains');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(back('All words', vocab));
    const card = document.createElement('section');
    card.className = 'kcard';
    const h = document.createElement('h4');
    h.textContent = (theme.emoji || '') + ' ' + theme.title_en;
    card.appendChild(h);
    card.appendChild(fa(theme.title_fa, 'kfa-h'));
    const wanted = Array.isArray(terms) ? terms : [];
    const shownWords = (theme.words || []).filter((w) => !wanted.length || wanted.every((t) =>
      PanelSearch.fold([w.word, w.fa, w.def_en].join(' ')).includes(t)));
    shownWords.forEach((w) => {
      const row = document.createElement('div');
      row.className = 'kwordrow';
      row.dataset.word = w.word;
      const body = document.createElement('div');
      body.className = 'kbody';
      const head = document.createElement('div');
      head.className = 'khead';
      const b = document.createElement('b');
      b.textContent = w.word;
      head.appendChild(b);
      if (w.ipa) {
        const ipa = document.createElement('span');
        ipa.className = 'kipa';
        ipa.textContent = w.ipa;
        head.appendChild(ipa);
      }
      const chips = document.createElement('div');
      chips.className = 'kchips';
      [[w.pos, ''], [w.level, ' lvl']].forEach((pair) => {
        if (!pair[0]) return;
        const chip = document.createElement('span');
        chip.className = 'kchip' + pair[1];
        chip.textContent = pair[0];
        chips.appendChild(chip);
      });
      const def = kidLine(w.def_en, 'Meaning · معنی', 'kdef');
      const ex = kidLine(w.example_en, 'Example · مثال', 'kex');
      /* The speaker goes on the example, because the example is the script it
         reads: the label says so before the child presses it. */
      const hear = sayButton(w.word + '. ' + w.example_en);
      const hearBtn = hear.querySelector('.ksay');
      if (hearBtn) hearBtn.title = 'Hear the example — مثال را بشنو';
      if (ex.__labrow) ex.__labrow.appendChild(hear);
      /* The picture takes the first column, so everything a word has to say
         lives in the second: the word and its speaker on one line, then the
         definition, the example and the Persian across the full width. It used
         to be a single flex row, which left the definition a thumb's width of
         text once a 92px photograph joined it. */
      body.append(head, chips, def, ex, fa(w.fa, 'kfa'));
      if (Array.isArray(w.senses) && w.senses.length) {
        const more = document.createElement('details');
        more.className = 'ksenses';
        const sum = document.createElement('summary');
        sum.textContent = w.senses.length > 1
          ? 'More meanings (' + w.senses.length + ')' : 'Another meaning';
        more.appendChild(sum);
        w.senses.forEach((s) => {
          const box = document.createElement('div');
          box.className = 'ksense';
          const tag = document.createElement('span');
          tag.className = 'kchip';
          tag.textContent = s.pos + (s.level ? ' · ' + s.level : '');
          const d = kidLine(s.def_en, 'Meaning · معنی', 'kdef');
          const e = kidLine(s.example_en, 'Example · مثال', 'kex');
          if (e.__labrow) e.__labrow.appendChild(sayButton(s.example_en));
          box.append(tag, d, e);
          if (s.fa) box.appendChild(fa(s.fa, 'kfa'));
          if (s.example_fa) box.appendChild(fa(s.example_fa, 'kpara-fa'));
          more.appendChild(box);
        });
        body.appendChild(more);
      }
      row.append(wordPicture(w, theme), body);
      card.appendChild(row);
      card.appendChild(fa(w.example_fa, 'kpara-fa'));
    });
    box.appendChild(card);
    const built = buildExercise(theme.words || []);
    if (built) box.appendChild(built);
  }

  /* ---- build a sentence ------------------------------------------------ */
  /* The example sentences in kids.json are already the model a child should
     copy, so the exercise reuses them: the words arrive shuffled, the child
     taps them back into order, and the finished line is a sentence they have
     read a moment earlier. Nothing here is generated at runtime, and it works
     the same offline, because it is the same three strings. */
  function sentenceBank(word) {
    return String(word.example_en || '').trim().split(/\s+/).filter(Boolean);
  }

  function buildExercise(words) {
    const picks = words.filter((w) => sentenceBank(w).length >= 3).slice(0, 3);
    if (!picks.length) return null;
    const card = document.createElement('section');
    card.className = 'kcard kbuild';
    const h = document.createElement('h4');
    h.textContent = 'Build a sentence 🧱';
    card.appendChild(h);
    card.appendChild(fa('یک جمله بساز', 'kfa-h'));
    const intro = document.createElement('p');
    intro.className = 'khint';
    intro.textContent = 'Tap the words in the right order.';
    card.appendChild(intro);

    picks.forEach((word) => {
      const target = sentenceBank(word);
      const wrap = document.createElement('div');
      wrap.className = 'kq';
      const picked = document.createElement('div');
      picked.className = 'kpicked';
      picked.setAttribute('aria-live', 'polite');
      const bank = document.createElement('div');
      bank.className = 'kbank';
      const verdict = document.createElement('div');
      verdict.className = 'kwhy';
      verdict.hidden = true;

      /* a fixed shuffle, so the same sentence is asked the same way each time
         and the first word is not always on the left */
      const order = target.map((w, i) => ({w, k: (i * 7 + w.length * 3) % 11, i}))
        .sort((a, b) => (a.k - b.k) || (a.i - b.i))
        .map((x) => x.w);

      const reset = () => {
        picked.innerHTML = '';
        bank.innerHTML = '';
        verdict.hidden = true;
        wrap.classList.remove('kshake');
        order.forEach((w, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'kword';
          b.textContent = w;
          b.dataset.at = String(i);
          b.onclick = () => {
            if (b.hidden) return;
            b.hidden = true;
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'kword on';
            chip.textContent = w;
            chip.onclick = () => {
              chip.remove();
              b.hidden = false;
              verdict.hidden = true;
            };
            picked.appendChild(chip);
            if (!bank.querySelector('.kword:not([hidden])')) check();
          };
          bank.appendChild(b);
        });
      };

      const check = () => {
        const said = [...picked.children].map((c) => c.textContent).join(' ');
        const want = target.join(' ');
        const ok = said.toLowerCase() === want.toLowerCase();
        verdict.hidden = false;
        if (ok) {
          wrap.classList.add('kspark');
          Cheer.win(wrap);
          verdict.innerHTML = '<div class="ken">⭐ ' + esc(want) + '</div>' +
            '<div class="kfa" dir="rtl" lang="fa">' + esc(word.example_fa || '') + '</div>' +
            '<div class="kwin">' + esc(praise()) + '</div>';
          picked.querySelectorAll('.kword').forEach((c) => { c.disabled = true; });
        } else {
          wrap.classList.add('kshake');
          Cheer.no(wrap);
          verdict.innerHTML = '<div class="ken">Not yet. Tap a word to put it back.</div>' +
            '<div class="kfa" dir="rtl" lang="fa">هنوز نه. روی یک واژه بزن تا برگردد.</div>';
          setTimeout(() => wrap.classList.remove('kshake'), 500);
        }
      };

      reset();
      wrap.append(picked, bank, verdict);
      card.appendChild(wrap);
    });
    return card;
  }

  /* ---- grammar, drawn as eight comics --------------------------------

     The lesson text stays in kids.json, where a translator can reach it and
     where check_kids already proves every example uses its own word. What
     lives here is the cartoon half: the line the fox says, the pairs on the
     chalkboard and the chant a child repeats. It is hardcoded per lesson id on
     purpose - a chant is a written joke, not a field, and "I am, you are, he
     is" has to land with the picture above it. A lesson with no entry still
     opens, with the ordinary card and its own examples. */
  const GRAMMAR_COMIC = {
    'to-be': {
      mood: 'wave',
      chant: ['I am happy!', 'You are my friend!', 'She is here!'],
      chantFa: ['من خوشحالم!', 'تو دوست منی!', 'او اینجاست!'],
      rule: [['I', 'am'], ['you', 'are'], ['he', 'is'], ['she', 'is'],
             ['it', 'is'], ['we', 'are'], ['they', 'are']],
      ruleEn: 'Find the friend, then the little word that goes with them.',
      ruleFa: 'دوست را پیدا کن، بعد واژهٔ کوچکی که با او می‌آید.',
    },
    'this-that': {
      mood: 'think',
      chant: ['This is my ball.', 'That is the moon.', 'This is near, that is far.'],
      chantFa: ['این توپ من است.', 'آن ماه است.', 'این نزدیک است، آن دور.'],
      rule: [['this', 'ball'], ['that', 'moon']],
      ruleEn: 'This is the thing in your hand. That is the thing over there.',
      ruleFa: 'this چیزی است در دستت. that چیزی است آن‌طرف.',
    },
    'plurals': {
      mood: 'cheer',
      chant: ['One cat, two cats!', 'One dog, three dogs!', 'One box, many boxes!'],
      chantFa: ['یک گربه، دو گربه!', 'یک سگ، سه سگ!', 'یک جعبه، جعبه‌های زیاد!'],
      rule: [['cat', 'cats'], ['dog', 'dogs'], ['star', 'stars'], ['box', 'boxes']],
      ruleEn: 'Add s to make two. Box takes es, so you can still hear it.',
      ruleFa: 'برای دو تا s اضافه کن. به box هم es می‌آید تا شنیده شود.',
    },
    'can': {
      mood: 'cheer',
      chant: ['I can jump!', 'She can sing!', 'Can you swim?'],
      chantFa: ['می‌توانم بپرم!', 'او می‌تواند آواز بخواند!', 'می‌توانی شنا کنی؟'],
      rule: [['I can', 'jump'], ['you can', 'run'], ['she can', 'sing'],
             ['we can', 'swim']],
      ruleEn: 'Can never changes. One word for everybody.',
      ruleFa: 'can هیچ‌وقت عوض نمی‌شود. یک واژه برای همه.',
    },
    'like': {
      mood: 'cheer',
      chant: ['I like apples.', "I don't like rain.", 'Do you like cake?'],
      chantFa: ['سیب دوست دارم.', 'باران را دوست ندارم.', 'کیک دوست داری؟'],
      rule: [['I like', 'apples'], ["I don't like", 'rain'], ['Do you like', 'cake?']],
      ruleEn: "Like says what makes you happy. Don't like says what does not.",
      ruleFa: "like می‌گوید چه چیزی خوشحالت می‌کند. don't like می‌گوید چه چیزی نه.",
    },
    'present': {
      mood: 'read',
      chant: ['Every day I play.', 'Every day he plays.', 'Every day she reads.'],
      chantFa: ['هر روز بازی می‌کنم.', 'هر روز او بازی می‌کند.', 'هر روز او کتاب می‌خواند.'],
      rule: [['I', 'play'], ['he', 'plays'], ['she', 'reads'], ['we', 'play']],
      ruleEn: 'He, she and it take an s. I, you, we and they do not.',
      ruleFa: 'he و she و it یک s می‌گیرند. I و you و we و they نه.',
    },
    'present-continuous': {
      mood: 'cheer',
      chant: ['I am running now!', 'You are jumping now!', 'She is singing now!'],
      chantFa: ['الان می‌دوم!', 'الان می‌پری!', 'الان آواز می‌خواند!'],
      rule: [['I am', 'running'], ['you are', 'jumping'], ['she is', 'singing']],
      ruleEn: 'am, are or is first, then the verb wearing ing. It happens now.',
      ruleFa: 'اول am یا are یا is، بعد فعل با ing. همین حالا در جریان است.',
    },
    'past-simple': {
      mood: 'read',
      chant: ['Yesterday I walked.', 'Yesterday I played.', 'Yesterday I went home.'],
      chantFa: ['دیروز راه رفتم.', 'دیروز بازی کردم.', 'دیروز به خانه رفتم.'],
      rule: [['walk', 'walked'], ['play', 'played'], ['go', 'went'], ['see', 'saw']],
      ruleEn: 'Most verbs add ed. A few old ones change their coat: go went.',
      ruleFa: 'بیشتر فعل‌ها ed می‌گیرند. چند تای قدیمی عوض می‌شوند: go ← went.',
    },
  };

  function comicFor(lesson) {
    return (lesson && GRAMMAR_COMIC[lesson.id]) || null;
  }

  /* Eight lessons, eight colours, in order: no two rows side by side share
     one, and the colour follows the lesson into its own page. */
  function tintFor(index) {
    return 'kg' + (((index || 0) % 8) + 1);
  }

  function chantRow(line, faLine, index) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'kchant-row';
    row.setAttribute('aria-label', 'Hear: ' + line);
    const n = document.createElement('span');
    n.className = 'kchant-n';
    n.textContent = String(index + 1);
    const body = document.createElement('span');
    body.className = 'kchant-b';
    const en = document.createElement('b');
    en.textContent = line;
    body.appendChild(en);
    if (faLine) {
      const faLineEl = document.createElement('i');
      faLineEl.dir = 'rtl';
      faLineEl.lang = 'fa';
      faLineEl.textContent = faLine;
      body.appendChild(faLineEl);
    }
    row.append(n, body);
    row.onclick = () => Speech.speak(line, null, {kind: 'Sentence', title: line});
    return row;
  }

  /* The rule as a chalkboard: two words per chip, a tap hears the pair. A
     list of grammar rules is what makes this subject feel like homework, so
     there is one rule per lesson and it fits in a paw. */
  function ruleBoard(c) {
    if (!c || !(c.rule || []).length) return null;
    const board = document.createElement('div');
    board.className = 'krule';
    const head = document.createElement('div');
    head.className = 'krule-h';
    head.textContent = 'Magic rule · قانون جادویی';
    const chips = document.createElement('div');
    chips.className = 'krule-chips';
    c.rule.forEach((pair) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'krchip';
      const a = document.createElement('span');
      a.textContent = pair[0];
      const b = document.createElement('b');
      b.textContent = pair[1];
      chip.append(a, b);
      const said = (pair[0] + ' ' + pair[1]).trim();
      chip.setAttribute('aria-label', 'Hear ' + said);
      chip.onclick = () => Speech.speak(said, null, {kind: 'Pattern', title: said});
      chips.appendChild(chip);
    });
    board.append(head, chips);
    if (c.ruleEn) {
      const p = document.createElement('p');
      p.className = 'krule-note';
      p.textContent = c.ruleEn;
      board.appendChild(p);
    }
    if (c.ruleFa) {
      const p = document.createElement('p');
      p.className = 'krule-note kfa';
      p.dir = 'rtl';
      p.lang = 'fa';
      p.textContent = c.ruleFa;
      board.appendChild(p);
    }
    return board;
  }

  /* Three chant lines, one at a time. The rows light up in the order the voice
     reaches them, so a child hears the rhythm and sees where they are. */
  function chantStrip(c) {
    if (!c || !(c.chant || []).length) return null;
    const wrap = document.createElement('div');
    wrap.className = 'kchant';
    const label = document.createElement('div');
    label.className = 'klabel';
    label.textContent = 'Say it with the fox · با روباه بگو';
    const list = document.createElement('div');
    list.className = 'kchant-list';
    const rows = c.chant.map((line, i) => chantRow(line, (c.chantFa || [])[i], i));
    rows.forEach((row) => list.appendChild(row));
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'kchant-play';
    play.textContent = '▶ Say all three · هر سه را بگو';
    /* A device with no voice installed - a stripped WebView, a phone with its
       engine muted - never ends an utterance, so the sequencer would sit on a
       line for ever with the button pulsing. The strip puts itself back after
       the slowest reading the chant could take, which is every word at half
       the usual pace. */
    let guard = null;
    const settle = () => {
      if (guard) { clearTimeout(guard); guard = null; }
      play.classList.remove('on');
      rows.forEach((row) => row.classList.remove('now'));
    };
    play.onclick = () => {
      if (guard) clearTimeout(guard);
      play.classList.add('on');
      const words = c.chant.join(' ').split(/\s+/).filter(Boolean).length;
      guard = setTimeout(() => {
        KAnim.stopLines();
        settle();
      }, words * 700 + 3500);
      KAnim.playLines(rows, c.chant, settle);
    };
    wrap.append(label, list, play);
    return wrap;
  }

  /* The adult grammar app draws #gtopics inside #gbody. Kids never load that
     app, so make the same shelf container here when it is missing. */
  function grammarBox() {
    let box = $('gtopics');
    if (box) return box;
    const body = $('gbody');
    if (!body) return null;
    box = document.createElement('div');
    box.className = 'domains';
    box.id = 'gtopics';
    body.appendChild(box);
    return box;
  }

  async function grammar() {
    const box = grammarBox();
    if (!box) return;
    const d = await load().catch(() => null);
    panelTitle('gpanel', 'Grammar comics', 'کمیک‌های گرامر');
    box.innerHTML = '';
    if (!d) { box.textContent = 'Lessons could not be read.'; return; }
    KAnim.stopLines();

    const intro = document.createElement('div');
    intro.className = 'kgintro';
    const face = document.createElement('span');
    face.className = 'kgintro-fox';
    face.appendChild(KAnim.fox('read', 46));
    const text = document.createElement('div');
    text.className = 'kgintro-t';
    const b = document.createElement('b');
    b.dir = 'rtl';
    b.lang = 'fa';
    b.textContent = 'هشت کمیک کوچک دربارهٔ واژه‌ها';
    const i = document.createElement('i');
    i.textContent = 'Eight tiny comics about words';
    const p = document.createElement('span');
    p.dir = 'rtl';
    p.lang = 'fa';
    p.textContent = 'یکی را بزن، روباه را بشنو، بعد خودت بگو.';
    const pEn = document.createElement('span');
    pEn.className = 'ken-sub';
    pEn.textContent = 'Tap one, hear the fox, say it back.';
    text.append(b, i, p, pEn);
    intro.append(face, text);
    box.appendChild(intro);

    const wrap = document.createElement('div');
    wrap.className = 'klist';
    (d.grammar || []).forEach((lesson, index) => {
      const c = comicFor(lesson);
      const games = (lesson.quiz || []).length;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'kgl ' + tintFor(index);
      const num = document.createElement('span');
      num.className = 'kgl-n';
      num.textContent = String(index + 1);
      const foxFace = document.createElement('span');
      foxFace.className = 'kgl-face';
      foxFace.appendChild(KAnim.fox(c ? c.mood : 'wave', 38));
      const body = document.createElement('span');
      body.className = 'kgl-body';
      /* Persian first, English under it, and no one-line English chant: the
         sentence belongs in the lesson, where it is shown with its Persian. */
      body.appendChild(kTitle((lesson.emoji || '') + ' ' + lesson.title_en, lesson.title_fa));
      const go = document.createElement('span');
      go.className = 'kgl-go';
      go.textContent = kDigits(games) + ' ▶';
      tile.append(num, foxFace, body, go);
      tile.setAttribute('aria-label', (lesson.title_fa || lesson.title_en) + ' — ' +
        kDigits(games) + ' بازی');
      tile.onclick = () => grammarLesson(d, lesson);
      wrap.appendChild(tile);
    });
    box.appendChild(wrap);
    KAnim.stagger(wrap);
  }

  function grammarLesson(d, lesson) {
    const box = grammarBox();
    if (!box) return;
    const c = comicFor(lesson);
    const index = (d.grammar || []).indexOf(lesson);
    box.innerHTML = '';
    box.appendChild(back('All lessons', grammar));
    const card = document.createElement('section');
    card.className = 'kcard kcomic ' + tintFor(index < 0 ? 0 : index);
    const h = document.createElement('h4');
    h.textContent = (lesson.emoji || '') + ' ' + lesson.title_en;
    card.appendChild(h);
    card.appendChild(fa(lesson.title_fa, 'kfa-h'));

    /* The fox opens the lesson, so the first thing a child meets is a face and
       a voice. Its bubble is the first chant line, and tapping it says it
       again. */
    if (c && c.chant && c.chant.length) {
      const hero = document.createElement('div');
      hero.className = 'kghero';
      const foxFace = document.createElement('span');
      foxFace.className = 'kghero-fox';
      foxFace.appendChild(KAnim.fox(c.mood || 'wave', 74));
      const bubble = document.createElement('button');
      bubble.type = 'button';
      bubble.className = 'kbub';
      bubble.setAttribute('aria-label', 'Hear the fox: ' + c.chant[0]);
      const said = document.createElement('b');
      said.textContent = c.chant[0];
      const saidFa = document.createElement('i');
      saidFa.dir = 'rtl';
      saidFa.lang = 'fa';
      saidFa.textContent = (c.chantFa || [])[0] || '';
      bubble.append(said, saidFa);
      bubble.onclick = () => Speech.speak(c.chant[0], null, {kind: 'Kids', title: c.chant[0]});
      hero.append(foxFace, bubble);
      card.appendChild(hero);
    }

    card.appendChild(KAnim.hint('think',
      'Tap the rule, then say the chant out loud.',
      'روی قانون بزن، بعد آواز را بلند بخوان.'));
    const use = document.createElement('p');
    use.textContent = lesson.use_en;
    card.appendChild(use);
    card.appendChild(fa(lesson.use_fa, 'kpara-fa'));

    const board = ruleBoard(c);
    if (board) card.appendChild(board);
    const strip = chantStrip(c);
    if (strip) card.appendChild(strip);

    const label = document.createElement('div');
    label.className = 'klabel';
    label.textContent = 'Examples · نمونه‌ها';
    card.appendChild(label);
    const ex = document.createElement('div');
    ex.className = 'kex';
    (lesson.examples || []).forEach((e) => {
      const row = document.createElement('div');
      row.className = 'krow';
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'kplay';
      play.textContent = '▶';
      play.setAttribute('aria-label', 'Hear: ' + e.en);
      play.onclick = () => Speech.speak(e.en, null, {kind: 'Kids', title: e.en});
      const body = document.createElement('div');
      const en = document.createElement('div');
      en.className = 'ken kseq';
      String(e.en || '').split(/\s+/).forEach((word) => {
        const tile = document.createElement('i');
        tile.textContent = word;
        en.appendChild(tile);
      });
      body.append(en, fa(e.fa, 'kfa'));
      row.append(play, body);
      ex.appendChild(row);
    });
    card.appendChild(ex);
    const gl = document.createElement('div');
    gl.className = 'klabel';
    gl.textContent = 'Try it · امتحان کن';
    card.appendChild(gl);
    quiz(card, lesson.quiz);
    box.appendChild(card);
    KAnim.stagger(card);
  }
  function reduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* The panel shell ends narration here when a section closes. The story and
     grammar players light their lines through KAnim, so the only jobs left
     are to stop the voice and clear the lit classes. */
  function stopNarration() {
    Speech.stop();
    try { KAnim.stopLines(); } catch (e) { /* an older build */ }
    document.querySelectorAll('.kex.playing, .kex .krow.now')
      .forEach((el) => el.classList.remove('now', 'playing'));
  }

  /* ---- one book, shared by Read and Stories ---------------------------

     Both sections hand this component a list of leaves and get the same paper,
     spine, page number, corner and 3D turn. It exists because the second
     section to want a book should not get a second implementation of the
     flick: the first one took three passes to get the timing right (the leaf
     must be face down before its text is replaced, and the animation must not
     outlive a closed panel).

     opts: { host, title, titleFa, leaves, backLabel, onBack }
       leaves   array of functions; each is handed the leaf's inner box and
                fills it. Index 0..n-1, one per page. */
  function turnBook(opts) {
    let at = 0;
    let turning = false;
    let closed = false;
    const total = opts.leaves.length;

    opts.host.innerHTML = '';
    if (opts.backLabel && opts.onBack) opts.host.appendChild(back(opts.backLabel, opts.onBack));

    const book = document.createElement('section');
    book.className = 'kbook tw-flex tw-flex-col tw-gap-2';
    book.setAttribute('aria-label', opts.title + ' — ' + total + ' pages');

    const head = document.createElement('div');
    head.className = 'kbook-h';
    const titles = document.createElement('div');
    titles.className = 'kbook-title';
    const h = document.createElement('b');
    h.textContent = opts.title;
    const titleFa = document.createElement('i');
    titleFa.dir = 'rtl';
    titleFa.lang = 'fa';
    titleFa.textContent = opts.titleFa || '';
    titles.append(h, titleFa);
    const meter = document.createElement('span');
    meter.className = 'kbook-meter';
    head.append(titles, meter);

    const stage = document.createElement('div');
    stage.className = 'kbook-stage';
    stage.tabIndex = 0;
    const leaf = document.createElement('article');
    leaf.className = 'kpage';
    stage.appendChild(leaf);
    book.append(head, stage);

    const nav = document.createElement('div');
    nav.className = 'kbook-nav';
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'kbook-btn kbook-prev';
    prev.setAttribute('aria-label', 'The page before — صفحهٔ قبل');
    prev.append(Object.assign(document.createElement('span'), { textContent: '‹' }),
      Object.assign(document.createElement('span'), { textContent: 'Previous' }));
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'kbook-btn kbook-next';
    next.setAttribute('aria-label', 'The next page — صفحهٔ بعد');
    next.append(Object.assign(document.createElement('span'), { textContent: 'Next' }),
      Object.assign(document.createElement('span'), { textContent: '›' }));
    const dots = document.createElement('div');
    dots.className = 'kbook-dots';
    nav.append(prev, dots, next);
    book.appendChild(nav);
    opts.host.appendChild(book);

    const paint = () => {
      if (closed) return;
      leaf.innerHTML = '';
      meter.textContent = (at + 1) + ' / ' + total;
      prev.disabled = at === 0;
      next.disabled = at === total - 1;
      [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i === at));
      const inner = document.createElement('div');
      inner.className = 'kpage-in';
      leaf.appendChild(inner);
      opts.leaves[at](inner, { go: (i) => jump(i) });

      const num = document.createElement('span');
      num.className = 'kpage-num';
      num.textContent = at + 1;
      leaf.appendChild(num);

      const curl = document.createElement('button');
      curl.type = 'button';
      curl.className = 'kpage-curl';
      curl.setAttribute('aria-label', 'Turn the page — صفحه را برگردان');
      curl.onclick = () => turn(1);
      leaf.appendChild(curl);
    };

    const jump = (i) => {
      if (turning || i === at || i < 0 || i >= total) return;
      at = i;
      paint();
      leaf.classList.add('kflip-in-next');
    };

    const buildDots = () => {
      dots.innerHTML = '';
      for (let i = 0; i < total; i += 1) {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'kbook-dot';
        dot.setAttribute('aria-label', 'Page ' + (i + 1) + ' — صفحهٔ ' + (i + 1));
        dot.onclick = () => jump(i);
        dots.appendChild(dot);
      }
    };

    /* The turn: the leaf swings away on its spine, the next one is written
       while it is face down, and it comes back up from the other side. Only
       transform and opacity move. A child who asked for calm gets the next
       page with no motion at all. */
    const turn = (dir) => {
      const target = at + dir;
      if (turning) return;
      if (target < 0 || target >= total) {
        stage.classList.remove('knudge');
        void stage.offsetWidth;
        stage.classList.add('knudge');
        return;
      }
      if (KAnim.calm()) {
        at = target;
        paint();
        return;
      }
      turning = true;
      leaf.classList.add(dir > 0 ? 'kflip-out-next' : 'kflip-out-prev');
      window.setTimeout(() => {
        at = target;
        paint();
        leaf.classList.remove('kflip-out-next', 'kflip-out-prev');
        leaf.classList.add(dir > 0 ? 'kflip-in-next' : 'kflip-in-prev');
        window.setTimeout(() => {
          leaf.classList.remove('kflip-in-next', 'kflip-in-prev');
          turning = false;
        }, 300);
      }, 340);
    };

    prev.onclick = () => turn(-1);
    next.onclick = () => turn(1);

    let startX = null;
    stage.addEventListener('touchstart', (e) => {
      startX = e.touches[0] ? e.touches[0].clientX : null;
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (startX == null || !e.changedTouches[0]) { startX = null; return; }
      const dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 42) turn(dx < 0 ? 1 : -1);
      startX = null;
    }, { passive: true });
    stage.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); turn(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); turn(-1); }
    });

    buildDots();
    paint();
    return {
      close: () => { closed = true; KAnim.stopLines(); },
      go: jump,
      turn,
    };
  }

  /* The last leaf of both sections: the questions, on paper, with the way
     back to the beginning. */
  function endLeaf(questions, againLabel) {
    return (inner, api) => {
      inner.classList.add('kpage-end');
      const head = document.createElement('div');
      head.className = 'kpage-end-h tw-flex tw-items-baseline tw-gap-2';
      const cheer = document.createElement('b');
      cheer.textContent = 'The end 🎉';
      const cheerFa = document.createElement('i');
      cheerFa.dir = 'rtl';
      cheerFa.lang = 'fa';
      cheerFa.textContent = 'پایان داستان';
      head.append(cheer, cheerFa);
      const ask = document.createElement('p');
      ask.className = 'kpage-ask tw-text-sm';
      ask.textContent = 'Three little questions about what you just read.';
      const askFa = document.createElement('p');
      askFa.className = 'kpage-ask kfa tw-text-sm';
      askFa.dir = 'rtl';
      askFa.lang = 'fa';
      askFa.textContent = 'سه پرسش کوچک دربارهٔ چیزی که خواندی.';
      inner.append(head, ask, askFa);
      const quizBox = document.createElement('div');
      quizBox.className = 'kpage-quiz';
      inner.appendChild(quizBox);
      quiz(quizBox, questions);
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'kbook-again';
      again.textContent = againLabel || '↻ Read it again · دوباره بخوان';
      again.onclick = () => api.go(0);
      inner.appendChild(again);
    };
  }

  /* ---- stories: a picture book, drawn rather than photographed ---------

     A story page needs a picture that says exactly what the line says, and a
     search for "cat pushes red ball with nose" returns a photograph of a cat
     on a sofa. So the pictures here are drawn: flat shapes with a thick ink
     outline, in the app's own colours, one scene per page, composed from a
     handful of parts (cat, bird, tree, child, sun, cloud, boat, puddle). They
     cost no download, work inside the APK with the network off, and cannot
     arrive as the wrong animal.

     Each story is cut into leaves of two lines, the way the reading section
     is, and the leaves turn with the same book: paper, spine, corner, 3D
     flick. The picture and its two-word caption per leaf are hardcoded, keyed
     by story id and page number, so a story gains a page by gaining lines. */
  const INK = '#3b3226';

  const svgScene = (label, body) =>
    '<svg class="kscene-svg" viewBox="0 0 320 200" role="img" aria-label="' +
    label + '" preserveAspectRatio="xMidYMid slice">' + body + '</svg>';

  /* sky and ground, the two fills every outdoor scene starts with */
  function backdrop(top, ground, groundY) {
    return `<rect width="320" height="200" fill="${top}"/>` +
      `<rect y="${groundY}" width="320" height="${200 - groundY}" fill="${ground}"/>`;
  }

  function sun(x, y, r, color) {
    let rays = '';
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI / 4) * i;
      rays += `<line x1="${(x + Math.cos(a) * (r + 6)).toFixed(1)}" y1="${(y + Math.sin(a) * (r + 6)).toFixed(1)}"` +
        ` x2="${(x + Math.cos(a) * (r + 14)).toFixed(1)}" y2="${(y + Math.sin(a) * (r + 14)).toFixed(1)}"` +
        ` stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
    }
    return rays + `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
  }

  function starShape(x, y, r, fill) {
    const pts = [];
    for (let i = 0; i < 10; i += 1) {
      const ang = -Math.PI / 2 + (Math.PI / 5) * i;
      const rad = i % 2 ? r * 0.46 : r;
      pts.push((x + Math.cos(ang) * rad).toFixed(1) + ',' + (y + Math.sin(ang) * rad).toFixed(1));
    }
    return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
  }

  const cloud = (x, y, s = 1, fill = '#ffffff') =>
    `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="-16" cy="2" rx="16" ry="11" fill="${fill}"/>` +
    `<ellipse cx="16" cy="2" rx="18" ry="12" fill="${fill}"/><ellipse cx="0" cy="-6" rx="20" ry="14" fill="${fill}"/></g>`;

  const tree = (x, y, s = 1) =>
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    `<rect x="-8" y="-58" width="16" height="58" rx="5" fill="#a5713c" stroke="${INK}" stroke-width="2.5"/>` +
    `<circle cx="0" cy="-72" r="28" fill="#67b74a" stroke="${INK}" stroke-width="2.5"/>` +
    `<circle cx="-22" cy="-56" r="18" fill="#7bc95c" stroke="${INK}" stroke-width="2.5"/>` +
    `<circle cx="22" cy="-56" r="18" fill="#7bc95c" stroke="${INK}" stroke-width="2.5"/>` +
    `<circle cx="-8" cy="-84" r="4" fill="#e2453e"/><circle cx="12" cy="-70" r="4" fill="#e2453e"/></g>`;

  const cat = (x, y, s = 1, fill = '#f0a24a') =>
    `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">` +
    `<path d="M-20 -10 q-20 4 -14 -14" fill="none"/>` +
    `<ellipse cx="0" cy="-12" rx="21" ry="13" fill="${fill}"/>` +
    `<circle cx="16" cy="-30" r="13" fill="${fill}"/>` +
    `<path d="M6 -38 l-2 -12 l11 6 z" fill="${fill}"/>` +
    `<path d="M26 -38 l2 -12 l-11 6 z" fill="${fill}"/>` +
    `<circle cx="12" cy="-32" r="1.8" fill="${INK}" stroke="none"/>` +
    `<circle cx="21" cy="-32" r="1.8" fill="${INK}" stroke="none"/>` +
    `<path d="M15 -26 q2.5 2.5 5 0" fill="none" stroke-width="2"/>` +
    `<path d="M9 -27 h-7 M9 -24 h-7 M26 -27 h7 M26 -24 h7" stroke-width="1.4"/></g>`;

  const bird = (x, y, s = 1, fill = '#5aa9e6') =>
    `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">` +
    `<path d="M-6 -4 l0 6 M5 -4 l0 6"/>` +
    `<ellipse cx="0" cy="-15" rx="15" ry="12" fill="${fill}"/>` +
    `<circle cx="11" cy="-28" r="9.5" fill="${fill}"/>` +
    `<path d="M19 -29 l9 3 l-9 3 z" fill="#ffb020"/>` +
    `<circle cx="13" cy="-30" r="1.7" fill="${INK}" stroke="none"/>` +
    `<path d="M-8 -17 q7 6 14 0" fill="none" stroke="#fff" stroke-width="3"/></g>`;

  const ball = (x, y, r = 13, fill = '#e2453e') =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="2.5"/>` +
    `<path d="M${x - r * 0.7} ${y - r * 0.35} q${r * 0.7} ${r * 0.85} ${r * 1.4} 0"` +
    ` fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`;

  function kid(x, y, s, o) {
    const skin = (o && o.skin) || '#f6c9a0';
    const hair = (o && o.hair) || '#3b3226';
    const coat = (o && o.coat) || '#4f8ef7';
    return `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK}" stroke-width="2.5"` +
      ' stroke-linejoin="round" stroke-linecap="round">' +
      `<path d="M-7 -20 l-2 -14 M7 -20 l2 -14"/>` +
      `<rect x="-13" y="-56" width="26" height="38" rx="10" fill="${coat}"/>` +
      `<path d="M-13 -50 l-9 13 M13 -50 l9 13"/>` +
      `<circle cx="0" cy="-68" r="14" fill="${skin}"/>` +
      `<path d="M-14 -70 a14 14 0 0 1 28 0 q-14 -9 -28 0z" fill="${hair}"/>` +
      `<circle cx="-5" cy="-66" r="1.9" fill="${INK}" stroke="none"/>` +
      `<circle cx="5" cy="-66" r="1.9" fill="${INK}" stroke="none"/>` +
      `<path d="M-4 -60 q4 3 8 0" fill="none" stroke-width="2"/></g>`;
  }

  const backpack = (x, y) =>
    `<g transform="translate(${x} ${y})"><rect x="-11" y="-24" width="22" height="26" rx="7"` +
    ` fill="#7bc95c" stroke="${INK}" stroke-width="2.5"/><rect x="-7" y="-16" width="14" height="10"` +
    ` rx="3" fill="#e8f6ee" stroke="${INK}" stroke-width="2"/></g>`;

  const houseRow = (y) =>
    `<g stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">` +
    `<rect x="18" y="${y - 74}" width="70" height="74" rx="6" fill="#ffd9a8"/>` +
    `<path d="M12 ${y - 74} l41 -30 l41 30 z" fill="#e2453e"/>` +
    `<rect x="42" y="${y - 46}" width="22" height="20" rx="3" fill="#bfe4ff"/>` +
    `<rect x="112" y="${y - 58}" width="58" height="58" rx="6" fill="#cfe9c9"/>` +
    `<path d="M106 ${y - 58} l35 -26 l35 26 z" fill="#8b6ce8"/>` +
    `<rect x="132" y="${y - 40}" width="18" height="18" rx="3" fill="#ffe9a8"/>` +
    `<rect x="196" y="${y - 66}" width="66" height="66" rx="6" fill="#ffd9a8"/>` +
    `<path d="M190 ${y - 66} l39 -28 l39 28 z" fill="#3478f6"/>` +
    `<rect x="218" y="${y - 42}" width="22" height="20" rx="3" fill="#bfe4ff"/></g>`;

  const mug = (x, y, s = 1) =>
    `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">` +
    `<rect x="-11" y="-20" width="22" height="20" rx="5" fill="#fff8dc"/>` +
    `<path d="M11 -16 q9 4 0 10" fill="none"/>` +
    `<path d="M-4 -26 q4 -5 0 -10 M4 -26 q4 -5 0 -10" fill="none" stroke="#b9b1a1" stroke-width="2.2"/>` +
    `<rect x="-11" y="-20" width="22" height="7" rx="3" fill="#e8c7a0" stroke="none"/></g>`;

  const apple = (x, y, s = 1) =>
    `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">` +
    `<circle cx="0" cy="0" r="11" fill="#e2453e"/>` +
    `<path d="M0 -11 q1 -7 7 -8" fill="none"/>` +
    `<path d="M2 -16 q9 -4 11 4 q-8 3 -11 -4z" fill="#67b74a"/></g>`;

  const boat = (x, y, s = 1, flag = true) =>
    `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">` +
    `<path d="M-24 0 l48 0 l-12 12 l-24 0 z" fill="#ffffff"/>` +
    `<path d="M-14 -14 l28 0 l-14 14 z" fill="#eef2ff"/>` +
    (flag ? `<path d="M0 -14 v-16" stroke="${INK}" stroke-width="2"/><path d="M0 -30 l12 5 l-12 5 z" fill="#e2453e"/>` : '') +
    `</g>`;

  const puddle = (x, y, rx, ry) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#7fc4f0" stroke="${INK}" stroke-width="2.5"/>` +
    `<ellipse cx="${x - rx * 0.25}" cy="${y - ry * 0.35}" rx="${rx * 0.35}" ry="${ry * 0.25}" fill="#bfe4ff" stroke="none"/>`;

  function rain(x, y, n) {
    let out = '';
    for (let i = 0; i < n; i += 1) {
      const px = x + (i * 23) % 300;
      const py = y + ((i * 37) % 120);
      out += `<line x1="${px}" y1="${py}" x2="${px - 5}" y2="${py + 12}" stroke="#5aa9e6"` +
        ' stroke-width="2.5" stroke-linecap="round"/>';
    }
    return out;
  }

  const grassTufts = (y) =>
    `<path d="M20 ${y} q4 -12 10 -14 M30 ${y} q3 -10 8 -12 M60 ${y} q4 -12 10 -14` +
    ` M250 ${y} q4 -12 10 -14 M270 ${y} q3 -10 8 -12" stroke="#4a9c36" stroke-width="3"` +
    ' fill="none" stroke-linecap="round"/>';

  const flowers = (y) =>
    `<g stroke="${INK}" stroke-width="2"><path d="M96 ${y} v-10" stroke="#4a9c36" stroke-width="2.5"/>` +
    `<circle cx="96" cy="${y - 14}" r="5" fill="#ff8fb1"/><circle cx="96" cy="${y - 14}" r="2" fill="#ffd34f"/>` +
    `<path d="M232 ${y} v-10" stroke="#4a9c36" stroke-width="2.5"/>` +
    `<circle cx="232" cy="${y - 14}" r="5" fill="#ffd34f"/><circle cx="232" cy="${y - 14}" r="2" fill="#e2453e"/></g>`;

  const hearts = (list) => list.map(([x, y, s]) =>
    `<path d="M0 0 c-6 -8 -16 -2 -10 6 c3 4 10 9 10 9 c0 0 7 -5 10 -9 c6 -8 -4 -14 -10 -6z"` +
    ` transform="translate(${x} ${y}) scale(${s})" fill="#ff6b8a" stroke="${INK}" stroke-width="2"/>`).join('');

  const notes = (list) => list.map(([x, y]) =>
    `<g transform="translate(${x} ${y})" fill="${INK}"><circle cx="0" cy="0" r="4"/><path d="M4 0 v-16"` +
    ' stroke="' + INK + '" stroke-width="2.5"/><path d="M4 -16 q9 2 9 8" fill="none" stroke="' + INK +
    '" stroke-width="2.5"/></g>').join('');

  const desk = (x, y) =>
    `<g stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">` +
    `<rect x="${x}" y="${y}" width="76" height="10" rx="3" fill="#e8b97a"/>` +
    `<path d="M${x + 8} ${y + 10} v18 M${x + 68} ${y + 10} v18"/></g>`;

  /* One drawing per story page, keyed "<story>-<page>". */
  const STORY_SCENES = {
    'red-ball-1': () => svgScene('A little cat finds a red ball in the garden',
      backdrop('#cfeeff', '#8fd36a', 132) + sun(272, 38, 20, '#ffd34f') + cloud(70, 40, 0.9) +
      tree(52, 132, 0.8) + grassTufts(150) + flowers(150) +
      cat(120, 150, 1.15) + ball(190, 152, 15)),

    'red-ball-2': () => svgScene('The red ball rolls under a big tree, where a small bird sits',
      backdrop('#cfeeff', '#8fd36a', 128) + cloud(250, 36, 0.85) +
      tree(196, 168, 1.15) + grassTufts(168) +
      ball(150, 176, 14) + bird(258, 176, 1.1)),

    'red-ball-3': () => svgScene('The cat and the bird play until the sun goes down',
      backdrop('#ffd9a8', '#7bbf5a', 138) + sun(160, 118, 30, '#ff9f43') +
      cloud(56, 40, 0.8, '#ffe8c9') + cloud(268, 48, 0.7, '#ffe8c9') +
      cat(78, 158, 1.1) + bird(238, 158, 1.1) + ball(160, 168, 13) +
      hearts([[120, 96, 1.1], [200, 84, 1]])),

    'first-day-1': () => svgScene('Mina puts on her new bag and her mother smiles at the gate',
      backdrop('#cfeeff', '#9ad97a', 140) + sun(268, 40, 19, '#ffd34f') + cloud(64, 42, 0.8) +
      houseRow(140) + backpack(104, 132) + kid(96, 168, 1.1, { coat: '#ff8fb1', hair: '#5b3a1e' }) +
      kid(196, 168, 1.25, { coat: '#8b6ce8', hair: '#3b3226' }) +
      `<path d="M206 -6 q6 -6 12 0" transform="translate(0 150)" fill="none" stroke="${INK}" stroke-width="2.5"/>`),

    'first-day-2': () => svgScene('In the classroom a girl says "sit here with me", and they learn a rain song',
      `<rect width="320" height="200" fill="#fff3d6"/>` +
      `<rect y="164" width="320" height="36" fill="#e8b97a"/>` +
      `<rect x="186" y="22" width="112" height="76" rx="8" fill="#bfe4ff" stroke="${INK}" stroke-width="3"/>` +
      `<path d="M242 22 v76 M186 60 h112" stroke="${INK}" stroke-width="3"/>` +
      rain(196, 30, 9) +
      kid(96, 164, 1.15, { coat: '#ff8fb1', hair: '#5b3a1e' }) +
      kid(196, 164, 1.15, { coat: '#8b6ce8' }) +
      `<rect x="16" y="160" width="288" height="12" rx="4" fill="#e8b97a" stroke="${INK}" stroke-width="2.5"/>` +
      `<path d="M40 172 v16 M280 172 v16" stroke="${INK}" stroke-width="3"/>` +
      `<rect x="128" y="152" width="34" height="7" rx="2" fill="#ffffff" stroke="${INK}" stroke-width="2"/>` +
      notes([[132, 132], [150, 110], [172, 134]])),

    'first-day-3': () => svgScene('At break time Mina shares her apple, and at home she says school was fun',
      backdrop('#ffe9b8', '#9ad97a', 142) + sun(58, 42, 18, '#ffd34f') +
      kid(96, 168, 1.1, { coat: '#ff8fb1', hair: '#5b3a1e' }) + kid(176, 168, 1.1, { coat: '#8b6ce8' }) +
      apple(136, 132, 1.2) + hearts([[136, 104, 1.2], [210, 116, 0.9], [70, 116, 0.9]])),

    'star-1': () => svgScene('Every night Sam looks out of his window at one star above the apple tree',
      backdrop('#12203c', '#2c3f5e', 158) + starShape(74, 40, 13, '#ffd34f') +
      starShape(300, 24, 5, '#fff2b0') + starShape(198, 16, 5, '#fff2b0') +
      `<rect x="152" y="20" width="152" height="110" rx="6" fill="#1b2d4d" stroke="${INK}" stroke-width="3"/>` +
      `<path d="M228 20 v110 M152 75 h152" stroke="${INK}" stroke-width="3"/>` +
      `<rect x="144" y="128" width="168" height="11" rx="4" fill="#a5713c" stroke="${INK}" stroke-width="2.5"/>` +
      tree(60, 196, 0.85) +
      kid(236, 196, 1.3, { coat: '#4f8ef7', hair: '#3b3226' }) +
      `<path d="M152 128 h152" stroke="${INK}" stroke-width="3"/>`),

    'star-2': () => svgScene('One evening the sky is cloudy and the star is hiding',
      backdrop('#4a5f80', '#3d5170', 150) + cloud(90, 62, 1.5, '#cfd8e6') +
      cloud(214, 46, 1.3, '#b9c6d9') + cloud(160, 104, 1.2, '#dbe3ee') +
      starShape(238, 30, 9, '#fff2b0') +
      tree(56, 182, 1) + kid(196, 186, 1.1, { coat: '#4f8ef7' })),

    'star-3': () => svgScene('Sam waits with his warm milk, the clouds move, and his star says hello',
      backdrop('#12203c', '#2c3f5e', 158) + starShape(232, 52, 17, '#ffd34f') +
      starShape(160, 30, 6, '#fff2b0') + starShape(288, 30, 6, '#fff2b0') +
      cloud(84, 40, 1.1, '#8fa3bf') + mug(74, 176, 1.3) +
      kid(52, 182, 1.15, { coat: '#4f8ef7' }) + tree(282, 184, 0.9)),

    'paper-boat-1': () => svgScene('On a rainy afternoon Amir folds a paper boat',
      backdrop('#a9c6dd', '#7fa7c4', 150) + rain(10, 6, 26) +
      kid(240, 162, 1.25, { coat: '#4f8ef7', hair: '#2f2418' }) +
      `<path d="M188 130 l22 14 M210 130 l-22 14" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>` +
      `<rect x="184" y="124" width="30" height="24" rx="3" fill="#ffffff" stroke="${INK}" stroke-width="2.5"/>` +
      `<path d="M190 136 h18 M190 141 h18" stroke="#c9d6de" stroke-width="2"/>` +
      puddle(104, 178, 86, 16) + boat(104, 172, 1.25)),

    'paper-boat-2': () => svgScene('He draws a flag and the wind pushes the boat across the puddle',
      backdrop('#a9c6dd', '#8fb3cc', 148) + rain(40, 4, 16) +
      puddle(160, 174, 126, 22) + boat(112, 166, 1.3) +
      `<path d="M214 92 q22 -14 44 -2" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M248 84 l12 6 l-13 4z" fill="${INK}"/>` +
      `<path d="M28 128 q18 -12 36 -1" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M54 120 l11 6 l-12 4z" fill="${INK}"/>`),

    'paper-boat-3': () => svgScene('A girl in a yellow coat waits on the other side, and they race their boats',
      backdrop('#cfe4f2', '#9cc0d6', 150) + sun(284, 38, 16, '#ffd34f') +
      puddle(160, 166, 126, 28) + boat(96, 160, 1.15) + boat(214, 168, 1.15) +
      kid(48, 150, 1.2, { coat: '#ffd34f', hair: '#3b3226' }) +
      kid(268, 150, 1.2, { coat: '#4f8ef7', hair: '#2f2418' }) +
      hearts([[160, 96, 1]])),
  };

  /* story id -> one caption per page, in reading order */
  const STORY_PAGES = {
    'red-ball': [
      ['red-ball-1', 'A cat and a red ball', 'گربه و توپ قرمز'],
      ['red-ball-2', 'Under the big tree', 'زیر درخت بزرگ'],
      ['red-ball-3', 'Friends at sunset', 'دوستان هنگام غروب'],
    ],
    'first-day': [
      ['first-day-1', 'Bag on, off to school', 'کیف به دوش، راهی مدرسه'],
      ['first-day-2', 'A new friend in class', 'یک دوست تازه در کلاس'],
      ['first-day-3', 'Apple and a smile', 'سیب و لبخند'],
    ],
    'star': [
      ['star-1', 'Sam at his window', 'سام کنار پنجره'],
      ['star-2', 'The clouds are hiding it', 'ابرها ستاره را پنهان کرده‌اند'],
      ['star-3', 'Hello again, star', 'سلام دوباره، ستاره'],
    ],
    'paper-boat': [
      ['paper-boat-1', 'A boat on a rainy day', 'یک قایق در روز بارانی'],
      ['paper-boat-2', 'The wind pushes it', 'باد آن را هل می‌دهد'],
      ['paper-boat-3', 'Two boats, two friends', 'دو قایق، دو دوست'],
    ],
  };

  /** One story page as a leaf: the drawing, the caption, the two lines. */
  function storyLeaf(page, lines, faLines) {
    const inner = document.createElement('figure');
    inner.className = 'kscene';
    const scene = STORY_SCENES[page[0]];
    inner.innerHTML = scene ? scene() : '';
    inner.setAttribute('role', 'group');
    const cap = document.createElement('figcaption');
    cap.className = 'kscene-cap tw-flex tw-items-center tw-justify-between tw-gap-2';
    const en = document.createElement('b');
    en.textContent = page[1];
    const faLine = document.createElement('i');
    faLine.dir = 'rtl';
    faLine.lang = 'fa';
    faLine.textContent = page[2];
    cap.append(en, faLine);
    inner.appendChild(cap);
    return { fig: inner };
  }

  async function stories() {
    stopNarration();
    const box = $('stbody');
    if (!box) return;
    const d = await load().catch(() => null);
    panelTitle('stpanel', 'Story books', 'کتاب‌های داستان');
    box.innerHTML = '';
    if (!d) { box.textContent = 'Stories could not be read.'; return; }

    const shelf = document.createElement('div');
    shelf.className = 'kbooks';
    (d.stories || []).forEach((item, index) => {
      const pages = STORY_PAGES[item.id] || [];
      const cover = document.createElement('button');
      cover.type = 'button';
      cover.className = 'kbc kg' + ((index % 8) + 1);
      const art = document.createElement('span');
      art.className = 'kbc-art kbc-art-scene';
      const first = pages[0] && STORY_SCENES[pages[0][0]];
      art.innerHTML = first ? first() : (item.emoji || '📖');
      const body = document.createElement('span');
      body.className = 'kbc-body';
      const meta = document.createElement('span');
      meta.className = 'kbc-meta';
      meta.textContent = kDigits(pages.length + 1) + ' صفحه · ' +
        kDigits((item.questions || []).length) + ' پرسش';
      body.append(kTitle((item.emoji ? item.emoji + ' ' : '') + item.title_en, item.title_fa), meta);
      const go = document.createElement('span');
      go.className = 'kbc-go';
      go.textContent = '▶';
      cover.append(art, body, go);
      cover.setAttribute('aria-label', item.title_en + ' — ' + (pages.length + 1) + ' pages to turn');
      cover.onclick = () => storyView(item);
      shelf.appendChild(cover);
    });
    box.appendChild(shelf);
    KAnim.stagger(shelf);
  }

  function storyView(st) {
    stopNarration();
    const box = $('stbody');
    if (!box) return;
    const pages = STORY_PAGES[st.id] || [];
    const lines = st.lines || [];
    const leaves = pages.map((page, index) => (inner) => {
      const pair = lines.slice(index * PER_LEAF, index * PER_LEAF + PER_LEAF);
      if (!pair.length) return;
      const leaf = storyLeaf(page, pair.map((l) => l.en), pair.map((l) => l.fa));
      inner.appendChild(leaf.fig);
      const list = document.createElement('ol');
      list.className = 'kpage-lines kstory-lines';
      pair.forEach((line) => {
        const li = document.createElement('li');
        const en = document.createElement('b');
        en.textContent = line.en;
        const faLine = document.createElement('i');
        faLine.dir = 'rtl';
        faLine.lang = 'fa';
        faLine.textContent = line.fa || '';
        li.append(en, faLine);
        list.appendChild(li);
      });
      inner.appendChild(list);
      const hear = sayButton(pair.map((l) => l.en).join(' '));
      hear.classList.add('kpage-hear');
      inner.appendChild(hear);
    });
    if (!leaves.length) { box.textContent = 'This story has no pages.'; return; }
    leaves.push(endLeaf(st.questions));
    turnBook({
      host: box,
      title: (st.emoji || '') + ' ' + st.title_en,
      titleFa: st.title_fa,
      leaves,
      backLabel: 'All stories',
      onBack: stories,
    });
  }

  /* ---- read: a little book you turn with your hands -------------------

     A passage used to be one tall paragraph with a play button: a wall of
     text with a speaker beside it, and nothing to look at while reading it.
     Now a passage is a book. Two sentences and a photograph share each leaf,
     the leaf has a numbered foot and a corner that flicks over, and the
     questions wait on the last page like the end of a story rather than as a
     test bolted underneath it.

     The split is computed from the passage itself - two sentences a page,
     Persian zipped sentence to sentence - so adding a sentence to kids.json
     adds a leaf, and the pairs cannot drift apart. What is hardcoded here is
     the picture and its two-word caption for each leaf, because a caption is
     a written line ("Rain on the glass") and not something a splitter can
     infer. A page with no entry still prints; it just has no picture. */
  const READING_PAGES = {
    'school-bag': [
      ['school-bag-1', 'A blue bag', 'یک کیف آبی'],
      ['school-bag-2', 'Books and pencils', 'کتاب و مدادها'],
      ['school-bag-3', 'Lunch inside', 'ناهار داخلش'],
      ['school-bag-4', 'Ready by the desk', 'آماده کنار میز'],
    ],
    'rainy-day': [
      ['rainy-day-1', 'Rain on the glass', 'باران روی شیشه'],
      ['rainy-day-2', 'Drawing a boat', 'کشیدن یک قایق'],
      ['rainy-day-3', 'The garden after rain', 'باغچه بعد از باران'],
      ['rainy-day-4', 'A puddle to jump', 'یک آبگیر برای پریدن'],
    ],
    'park': [
      ['park-1', 'Swings and a slide', 'تاب و سرسره'],
      ['park-2', 'Higher and higher', 'بالاتر و بالاتر'],
      ['park-3', 'Dad reads on the bench', 'بابا روی نیمکت می‌خواند'],
      ['park-4', 'A grey cat', 'یک گربهٔ خاکستری'],
    ],
    'library-card': [
      ['library-card-1', 'Tall shelves', 'قفسه‌های بلند'],
      ['library-card-2', 'Reading by the window', 'خواندن کنار پنجره'],
      ['library-card-3', 'A book about volcanoes', 'کتابی دربارهٔ آتشفشان'],
      ['library-card-4', 'Borrowed for two weeks', 'دو هفته امانت'],
      ['library-card-5', 'Telling a friend', 'گفتن به یک دوست'],
    ],
  };

  /* Where a passage's pictures live, relative to the page - the same
     folder over http and inside the APK bundle. */
  const READING_PIC_DIR = 'kids/reading/';

  const SENTENCE_EN = /(?<=[.!?])\s+/;
  const SENTENCE_FA = /(?<=[.!?؟])\s+/;
  const PER_LEAF = 2;

  /* A passage cut into leaves. When the two languages do not split into the
     same number of sentences the whole passage goes on one leaf with no
     picture: a book that silently dropped a sentence would be worse than a
     long page, and this is the only way they can disagree. */
  function bookPages(p) {
    const en = String(p.text_en || '').trim().split(SENTENCE_EN).filter(Boolean);
    const fa = String(p.text_fa || '').trim().split(SENTENCE_FA).filter(Boolean);
    const pics = READING_PAGES[p.id] || [];
    if (!en.length) return [];
    if (en.length !== fa.length) {
      return [{ en, fa: [String(p.text_fa || '')], pic: pics[0] || null }];
    }
    const pages = [];
    for (let i = 0; i < en.length; i += PER_LEAF) {
      pages.push({
        en: en.slice(i, i + PER_LEAF),
        fa: fa.slice(i, i + PER_LEAF),
        pic: pics[pages.length] || null,
      });
    }
    return pages;
  }

  function pagePicture(pic) {
    const fig = document.createElement('figure');
    fig.className = 'kpage-pic';
    const img = document.createElement('img');
    img.src = READING_PIC_DIR + pic[0] + '.webp';
    img.alt = pic[1];
    img.loading = 'lazy';
    img.decoding = 'async';
    img.onerror = () => fig.remove();
    const cap = document.createElement('figcaption');
    const en = document.createElement('b');
    en.textContent = pic[1];
    const faLine = document.createElement('i');
    faLine.dir = 'rtl';
    faLine.lang = 'fa';
    faLine.textContent = pic[2] || '';
    cap.append(en, faLine);
    fig.append(img, cap);
    return fig;
  }

  async function reading() {
    const box = $('rdbody');
    if (!box) return;
    const d = await load().catch(() => null);
    panelTitle('rdpanel', 'Read a little book', 'یک کتاب کوچک بخوان');
    box.innerHTML = '';
    if (!d) { box.textContent = 'Passages could not be read.'; return; }

    const shelf = document.createElement('div');
    shelf.className = 'kbooks';
    (d.reading || []).forEach((passage, index) => {
      const leaves = bookPages(passage).length + 1;
      const first = (READING_PAGES[passage.id] || [])[0];
      const cover = document.createElement('button');
      cover.type = 'button';
      cover.className = 'kbc kg' + ((index % 8) + 1);
      cover.setAttribute('aria-label',
        passage.title_en + ' — ' + leaves + ' pages to turn');
      const art = document.createElement('span');
      art.className = 'kbc-art';
      if (first) {
        const img = document.createElement('img');
        img.src = READING_PIC_DIR + first[0] + '.webp';
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = () => { img.remove(); art.textContent = passage.emoji || '📖'; };
        art.appendChild(img);
      } else {
        art.textContent = passage.emoji || '📖';
      }
      const body = document.createElement('span');
      body.className = 'kbc-body';
      const meta = document.createElement('span');
      meta.className = 'kbc-meta';
      meta.textContent = kDigits(leaves) + ' صفحه · ' +
        kDigits((passage.questions || []).length) + ' پرسش';
      body.append(kTitle((passage.emoji ? passage.emoji + ' ' : '') + passage.title_en,
                         passage.title_fa), meta);
      const turn = document.createElement('span');
      turn.className = 'kbc-go';
      turn.textContent = '▶';
      cover.append(art, body, turn);
      cover.onclick = () => passageView(passage);
      shelf.appendChild(cover);
    });
    box.appendChild(shelf);
    KAnim.stagger(shelf);
  }

  function passageView(p) {
    const box = $('rdbody');
    if (!box) return;
    const pages = bookPages(p);
    const leaves = pages.map((page) => (inner) => {
      if (page.pic) inner.appendChild(pagePicture(page.pic));
      const lines = document.createElement('ol');
      lines.className = 'kpage-lines';
      page.en.forEach((sentence, i) => {
        const li = document.createElement('li');
        const en = document.createElement('b');
        en.textContent = sentence;
        const faLine = document.createElement('i');
        faLine.dir = 'rtl';
        faLine.lang = 'fa';
        faLine.textContent = page.fa[i] || '';
        li.append(en, faLine);
        lines.appendChild(li);
      });
      inner.appendChild(lines);
      const hear = sayButton(page.en.join(' '));
      hear.classList.add('kpage-hear');
      inner.appendChild(hear);
    });
    leaves.push(endLeaf(p.questions));
    turnBook({
      host: box,
      title: (p.emoji || '') + ' ' + p.title_en,
      titleFa: p.title_fa,
      leaves,
      backLabel: 'All books',
      onBack: reading,
    });
  }

  async function listening() {
    const box = $('llevels');
    if (!box) return;
    const d = await load().catch(() => null);
    panelTitle('lpanel', 'Listen and answer', 'بشنو و پاسخ بده');
    box.innerHTML = '';
    if (!d) { box.textContent = 'Clips could not be read.'; return; }
    const wrap = document.createElement('div');
    wrap.className = 'klist';
    (d.listening || []).forEach((clip) => {
      wrap.appendChild(listButton('listening', clip,
        () => clipView(clip), kDigits((clip.lines || []).length) + ' خط'));
    });
    box.appendChild(wrap);
    KAnim.stagger(wrap);
  }

  function clipView(clip) {
    stopNarration();
    const box = $('llevels');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(back('All clips', listening));
    box.appendChild(KAnim.scene('Listen closely', 'خوب گوش کن', 'listen'));
    const card = document.createElement('section');
    card.className = 'kcard';
    const h = document.createElement('h4');
    h.textContent = (clip.emoji || '') + ' ' + clip.title_en;
    card.appendChild(h);
    card.appendChild(fa(clip.title_fa, 'kfa-h'));
    const playAll = document.createElement('button');
    playAll.type = 'button';
    playAll.className = 'kbtn kc-sky';
    playAll.innerHTML = '<span class="kico">🔊</span><b>Play the clip</b><span class="kfa" dir="rtl" lang="fa">کلیپ را پخش کن</span>';
    const allWave = KAnim.wave();
    card.append(playAll, allWave);
    /* The script is the visual half of the clip: the line being read is lit
       and the others step back, so the transcript moves with the voice. The
       clock is the engine's own end-of-line callback - the same one the
       grammar strips use - never a timer guessed from the line's length. */
    const script = document.createElement('div');
    script.className = 'kex kcliplines';
    const rows = [];
    const texts = (clip.lines || []).map((line) => String(line));
    const settle = () => {
      if (!script.querySelector('.krow.now')) script.classList.remove('playing');
    };
    playAll.onclick = () => {
      if (playAll.classList.contains('on')) { KAnim.stopLines(); return; }
      allWave.classList.add('on');
      playAll.classList.add('on');
      script.classList.add('playing');
      KAnim.playLines(rows, texts, () => {
        allWave.classList.remove('on');
        playAll.classList.remove('on');
        script.classList.remove('playing');
      });
    };
    texts.forEach((line) => {
      const row = document.createElement('div');
      row.className = 'krow';
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'kplay';
      play.textContent = '▶';
      play.setAttribute('aria-label', 'Hear: ' + line);
      /* One line at a time: a tap on a line takes the voice from the clip and
         lights that line, so the highlight never points at another row. */
      play.onclick = () => {
        /* The clip's own run may be at another line: only one line is lit. */
        rows.forEach((other) => other.classList.remove('now'));
        script.classList.add('playing');
        KAnim.playLines([row], [line], settle);
      };
      const body = document.createElement('div');
      const en = document.createElement('div');
      en.className = 'ken';
      en.textContent = line;
      body.appendChild(en);
      row.append(play, body);
      script.appendChild(row);
      rows.push(row);
    });
    card.appendChild(script);
    const label = document.createElement('div');
    label.className = 'klabel';
    label.textContent = 'Questions · پرسش‌ها';
    card.appendChild(label);
    quiz(card, clip.questions);
    box.appendChild(card);
  }

  /* ---- things you can say ---------------------------------------------
     The one kind of English a child can use on the first day is a sentence,
     so the section is a picture book of them: five tinted cards that bob, and
     four speech bubbles inside each, every one with a picture, the English
     line, the Persian line and a button that says it out loud. A tick marks
     what has been heard and the set hands out a star when all four are done.
     The two journey cards that open the adult panel - Sports and Travel - are
     not built here: a child has no use for a 14-stage course or a trip abroad,
     and both stay in their own panels for the grown-ups. */
  const PHR_ART = {
    friends: ['😊', '🙏', '⚽', '👋'],
    classroom: ['🪟', '🤔', '🔁', '🙋'],
    playtime: ['🔁', '⚽', '👏', '🤝'],
    home: ['🏠', '💧', '🤝', '🌙'],
    'asking-help': ['🙋', '🤔', '🔁', '💖'],
  };
  /* five tints, one per card, in the order the sets arrive */
  const PHR_TINTS = ['', 'kphr-blue', 'kphr-pink', 'kphr-orange', 'kphr-purple'];
  /* what has been heard in this visit, set by set. A star is the reward, not a
     score, and nothing is stored: the sound is the point. */
  const heard = {};

  function phrArt(set, i) {
    const list = PHR_ART[set.id] || [];
    return list[i] || set.emoji || '💬';
  }

  async function phrases() {
    const box = $('ftopics');
    if (!box) return;
    const d = await load().catch(() => null);
    panelTitle('fpanel', 'Things you can say', 'چیزهایی که می‌توانی بگویی');
    box.innerHTML = '';
    if (!d) { box.textContent = 'جمله‌ها خوانده نشدند. / Sentences could not be read.'; return; }

    /* the fox, the title, and the three moves this whole section is made of,
       as pictures instead of a paragraph to read */
    const hero = document.createElement('section');
    hero.className = 'kcard kc-sun kphr-hero';
    const sky = document.createElement('div');
    sky.className = 'kphr-sky';
    sky.setAttribute('aria-hidden', 'true');
    ['☁️', '✨', '☁️'].forEach((bit, i) => {
      const cloud = document.createElement('i');
      cloud.textContent = bit;
      cloud.style.top = (6 + i * 20) + 'px';
      cloud.style.animationDelay = (i * 4) + 's';
      cloud.style.animationDuration = (16 + i * 5) + 's';
      sky.appendChild(cloud);
    });
    const lead = document.createElement('div');
    lead.className = 'kphr-lead';
    lead.appendChild(KAnim.fox('wave', 46));
    const names = document.createElement('div');
    names.className = 'kphr-names';
    const title = document.createElement('b');
    title.className = 'kphr-title';
    title.dir = 'rtl';
    title.lang = 'fa';
    title.textContent = 'چیزهایی که می‌توانی بگویی';
    const titleEn = document.createElement('span');
    titleEn.className = 'kphr-en';
    titleEn.textContent = 'Things you can say';
    names.append(title, titleEn);
    lead.appendChild(names);
    const steps = document.createElement('div');
    steps.className = 'kphr-steps';
    [['👂', 'بشنو'], ['🗣️', 'بگو'], ['⭐', 'آفرین']].forEach(([icon, word]) => {
      const pill = document.createElement('span');
      pill.className = 'kphr-step';
      const emoji = document.createElement('span');
      emoji.textContent = icon;
      emoji.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.dir = 'rtl';
      label.lang = 'fa';
      label.textContent = word;
      pill.append(emoji, label);
      steps.appendChild(pill);
    });
    hero.append(sky, lead, steps);
    box.appendChild(hero);

    const grid = document.createElement('div');
    grid.className = 'kphr-grid';
    (d.phrases || []).forEach((set, i) => {
      const items = set.items || [];
      const done = (heard[set.id] || []).length >= items.length;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'kphr-set ' + PHR_TINTS[i % PHR_TINTS.length];
      if (done) tile.classList.add('done');
      const medal = document.createElement('span');
      medal.className = 'kphr-medal';
      medal.setAttribute('aria-hidden', 'true');
      medal.textContent = set.emoji || '💬';
      const names = document.createElement('span');
      names.className = 'kphr-names';
      const fa = document.createElement('span');
      fa.className = 'kphr-name';
      fa.dir = 'rtl';
      fa.lang = 'fa';
      fa.textContent = set.title_fa || set.title_en;
      const en = document.createElement('span');
      en.className = 'kphr-en';
      en.textContent = set.title_en;
      names.append(fa, en);
      const chip = document.createElement('span');
      chip.className = 'kphr-chip';
      chip.textContent = kDigits(items.length) + ' جمله';
      const go = document.createElement('span');
      go.className = 'kphr-go';
      go.setAttribute('aria-hidden', 'true');
      go.textContent = done ? '⭐' : '›';
      tile.append(medal, names, chip, go);
      tile.setAttribute('aria-label', (set.title_fa || set.title_en) + ' — ' + set.title_en);
      tile.onclick = () => phraseSet(set);
      grid.appendChild(tile);
    });
    box.appendChild(grid);
    KAnim.stagger(grid);
  }

  function phraseSet(set) {
    const box = $('ftopics');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(back('همهٔ جمله‌ها', phrases));

    const items = set.items || [];
    const head = document.createElement('div');
    head.className = 'kphr-head';
    const medal = document.createElement('span');
    medal.className = 'kphr-medal';
    medal.setAttribute('aria-hidden', 'true');
    medal.textContent = set.emoji || '💬';
    const names = document.createElement('div');
    names.className = 'kphr-names';
    const title = document.createElement('b');
    title.className = 'kphr-title';
    title.dir = 'rtl';
    title.lang = 'fa';
    title.textContent = set.title_fa || set.title_en;
    const titleEn = document.createElement('span');
    titleEn.className = 'kphr-en';
    titleEn.textContent = set.title_en;
    names.append(title, titleEn);
    const count = document.createElement('span');
    count.className = 'kphr-count';
    count.dir = 'rtl';
    count.lang = 'fa';
    head.append(medal, names, count);
    box.appendChild(head);
    box.appendChild(KAnim.hint('speak', 'Tap a picture and it says the line. Say it back!',
      'روی تصویر بزن تا جمله را بشنو. تو هم بگو!'));

    const list = document.createElement('div');
    list.className = 'kphr-list';
    const heardSet = heard[set.id] || (heard[set.id] = []);
    const refresh = () => {
      count.textContent = kDigits(heardSet.length) + ' از ' + kDigits(items.length) + ' شنیده شد';
      if (heardSet.length < items.length || list.querySelector('.kphr-yay')) return;
      const yay = document.createElement('div');
      yay.className = 'kphr-yay';
      yay.dir = 'rtl';
      yay.lang = 'fa';
      yay.textContent = '⭐ همه را شنیدی! حالا خودت بگو.';
      list.appendChild(yay);
      KAnim.celebrate(list);
    };

    items.forEach((item, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'kphr-bubble' + (heardSet.includes(i) ? ' said' : '');
      const pic = document.createElement('span');
      pic.className = 'kphr-pic';
      pic.setAttribute('aria-hidden', 'true');
      pic.textContent = phrArt(set, i);
      const lines = document.createElement('span');
      lines.className = 'kphr-lines';
      const said = document.createElement('span');
      said.className = 'kphr-said';
      said.dir = 'ltr';
      said.lang = 'en';
      said.textContent = item.en;
      const faLine = document.createElement('span');
      faLine.className = 'kphr-fa-line';
      faLine.dir = 'rtl';
      faLine.lang = 'fa';
      faLine.textContent = item.fa || '';
      lines.append(said, faLine);
      const play = document.createElement('span');
      play.className = 'kphr-play';
      play.setAttribute('aria-hidden', 'true');
      play.textContent = '🔊';
      const wv = KAnim.wave();
      b.append(pic, lines, play, wv);
      b.setAttribute('aria-label', 'Hear it: ' + item.en);
      b.onclick = () => {
        /* restart the squash on a second tap: the animation has to be taken
           off and put back for the browser to play it again */
        b.classList.remove('pop');
        void b.offsetWidth;
        b.classList.add('pop');
        KAnim.say(item.en, wv, b);
        b.classList.add('said');
        if (!heardSet.includes(i)) { heardSet.push(i); refresh(); }
      };
      const row = document.createElement('div');
      row.className = 'kphr-row';
      row.appendChild(b);
      const mark = reviewMark(item.en, item.fa || '', set.level || '');
      if (mark) row.appendChild(mark);
      list.appendChild(row);
    });

    box.appendChild(list);
    refresh();
    KAnim.stagger(list);
  }

  /* ---- the chat -------------------------------------------------------- */
  /* What a child must never be asked for, and what the tutor says instead.
     The check is on the learner's own message, because that is the only place
     a phone number or a home address can arrive from; the reply never asks
     for one. */
  const PRIVATE = /(\+?\d[\d\s\-()]{7,}\d)|([\w.\-]+@[\w.\-]+\.[a-z]{2,})|\b(my address is|i live at|my school is|شماره‌ام|آدرسم|مدرسه‌ام)\b/i;

  function safety() {
    const c = (doc && doc.chat) || {};
    return (c.safety_en || 'I do not need your address or phone number. Let us learn English instead!') +
      '\n' + (c.safety_fa || 'من نشانی یا شمارهٔ تلفن تو را لازم ندارم. بیا انگلیسی یاد بگیریم!');
  }

  /* ---- how an answer looks to a child --------------------------------
     The knowledge is the adult engine's, word for word; what changes is the
     shape around it. A child needs a friendly first line, a middle short
     enough to hold in their head, a cheer, and then a door: hear it again, or
     one of the cards below. All of it is hardcoded here rather than fetched,
     so an answer is the same shape in the browser and inside the APK. */
  const EMOJI_ANY = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const KID_OPENERS = [
    ['Ooh, good question! 🦊', 'اوه، پرسش خوبی! 🦊'],
    ['Let us learn it together! 🌟', 'بیا با هم یادش بگیریم! 🌟'],
    ['Yay, here we go! 🎈', 'آفرین، شروع کنیم! 🎈'],
    ['Nice one — listen closely! 👂', 'خوب بود — خوب گوش کن! 👂'],
  ];
  const KID_CHEERS = [
    ['You did it! ⭐', 'آفرین! ⭐'],
    ['High five! 🙌', 'دستت را بده! 🙌'],
    ['You are a star! 🌟', 'تو یک ستاره‌ای! 🌟'],
  ];
  const KID_STICKERS = ['🦊', '🌟', '🎈', '🐣', '🍎', '🚀', '🌈'];
  const KID_DOOR = 'Tap 🔊 to hear it, or tap a card below! 🎈\n' +
    'برای شنیدن 🔊 را بزن یا یکی از کارت‌های پایین را انتخاب کن! 🎈';
  /* Three cards under every answer, and no fourth: each one does something a
     child can predict, and none of them needs the network. */
  const KID_CHIPS = [
    {key: 'hear', icon: '🔊', label: 'Hear it', fa: 'بشنو'},
    {key: 'slow', icon: '🐢', label: 'Slowly', fa: 'آهسته'},
    {key: 'got', icon: '⭐', label: 'I got it!', fa: 'یاد گرفتم'},
  ];

  /* ---- the child's own knowledge base ----------------------------------
     The engine behind the chat was written for an adult who knows what a
     synonym is and can read phonetic script. A seven-year-old asks a
     different question in a different way - "سیب", "گربه به انگلیسی",
     "رنگ‌ها" - and needs three things the adult answer never had: the word in
     Persian, how to say it with Persian letters, and one short sentence with
     a picture beside it.

     So the child gets a small, friendly bank that answers before the adult
     engine does, in one shape every time: emoji, English, Persian, how to
     say it, one example. It is hardcoded here rather than fetched, so it is
     identical in the browser and inside the offline APK, and a word that is
     not in it still falls through to the engine and comes back shaped by
     kinder(). Nothing in this bank needs a dictionary, an accent or a
     grammar term to understand. */
  const KID_KB = [
    {en: 'cat', fa: 'گربه', say: 'کَت', e: '🐱', t: 'animal'},
    {en: 'dog', fa: 'سگ', say: 'داگ', e: '🐶', t: 'animal'},
    {en: 'bird', fa: 'پرنده', say: 'بِرد', e: '🐦', t: 'animal'},
    {en: 'fish', fa: 'ماهی', say: 'فیش', e: '🐟', t: 'animal'},
    {en: 'cow', fa: 'گاو', say: 'کاو', e: '🐄', t: 'animal'},
    {en: 'horse', fa: 'اسب', say: 'هُرس', e: '🐴', t: 'animal'},
    {en: 'lion', fa: 'شیر (جانور)', say: 'لایِن', e: '🦁', t: 'animal'},
    {en: 'mouse', fa: 'موش', say: 'ماوس', e: '🐭', t: 'animal'},
    {en: 'rabbit', fa: 'خرگوش', say: 'رَبیت', e: '🐰', t: 'animal'},
    {en: 'monkey', fa: 'میمون', say: 'مانکی', e: '🐵', t: 'animal'},
    {en: 'red', fa: 'قرمز', say: 'رِد', e: '🔴', t: 'color'},
    {en: 'blue', fa: 'آبی', say: 'بلو', e: '🔵', t: 'color'},
    {en: 'green', fa: 'سبز', say: 'گرین', e: '🟢', t: 'color'},
    {en: 'yellow', fa: 'زرد', say: 'یِلو', e: '🟡', t: 'color'},
    {en: 'black', fa: 'سیاه', say: 'بلک', e: '⚫', t: 'color'},
    {en: 'white', fa: 'سفید', say: 'وایت', e: '⚪', t: 'color'},
    {en: 'pink', fa: 'صورتی', say: 'پینک', e: '🌸', t: 'color'},
    {en: 'orange', fa: 'نارنجی', say: 'اورِنج', e: '🟠', t: 'color'},
    {en: 'mother', fa: 'مادر', say: 'مادِر', e: '👩', t: 'family'},
    {en: 'father', fa: 'پدر', say: 'فادِر', e: '👨', t: 'family'},
    {en: 'sister', fa: 'خواهر', say: 'سیستِر', e: '👧', t: 'family'},
    {en: 'brother', fa: 'برادر', say: 'برادِر', e: '👦', t: 'family'},
    {en: 'baby', fa: 'نوزاد', say: 'بِیبی', e: '👶', t: 'family'},
    {en: 'grandmother', fa: 'مادربزرگ', say: 'گِرَندمادِر', e: '👵', t: 'family'},
    {en: 'apple', fa: 'سیب', say: 'اَپِل', e: '🍎', t: 'food'},
    {en: 'bread', fa: 'نان', say: 'برِد', e: '🍞', t: 'food'},
    {en: 'milk', fa: 'شیر (نوشیدنی)', say: 'مِلک', e: '🥛', t: 'food'},
    {en: 'water', fa: 'آب', say: 'واتِر', e: '💧', t: 'food'},
    {en: 'rice', fa: 'برنج', say: 'رایس', e: '🍚', t: 'food'},
    {en: 'egg', fa: 'تخم‌مرغ', say: 'اِگ', e: '🥚', t: 'food'},
    {en: 'banana', fa: 'موز', say: 'بَنانا', e: '🍌', t: 'food'},
    {en: 'cake', fa: 'کیک', say: 'کِیک', e: '🎂', t: 'food'},
    {en: 'cheese', fa: 'پنیر', say: 'چیز', e: '🧀', t: 'food'},
    {en: 'book', fa: 'کتاب', say: 'بوک', e: '📕', t: 'school'},
    {en: 'pen', fa: 'خودکار', say: 'پِن', e: '🖊️', t: 'school'},
    {en: 'pencil', fa: 'مداد', say: 'پِنسِل', e: '✏️', t: 'school'},
    {en: 'bag', fa: 'کیف', say: 'بَگ', e: '🎒', t: 'school'},
    {en: 'teacher', fa: 'معلم', say: 'تیچِر', e: '🧑‍🏫', t: 'school'},
    {en: 'school', fa: 'مدرسه', say: 'اِسکول', e: '🏫', t: 'school'},
    {en: 'friend', fa: 'دوست', say: 'فرِند', e: '🤝', t: 'school'},
    {en: 'head', fa: 'سر', say: 'هِد', e: '🙂', t: 'body'},
    {en: 'hand', fa: 'دست', say: 'هَند', e: '✋', t: 'body'},
    {en: 'eye', fa: 'چشم', say: 'آی', e: '👁️', t: 'body'},
    {en: 'ear', fa: 'گوش', say: 'ایر', e: '👂', t: 'body'},
    {en: 'nose', fa: 'بینی', say: 'نوز', e: '👃', t: 'body'},
    {en: 'mouth', fa: 'دهان', say: 'ماوث', e: '👄', t: 'body'},
    {en: 'door', fa: 'در', say: 'دور', e: '🚪', t: 'home'},
    {en: 'window', fa: 'پنجره', say: 'ویندو', e: '🪟', t: 'home'},
    {en: 'table', fa: 'میز', say: 'تِیبِل', e: '🍽️', t: 'home'},
    {en: 'chair', fa: 'صندلی', say: 'چِر', e: '🪑', t: 'home'},
    {en: 'bed', fa: 'تخت', say: 'بِد', e: '🛏️', t: 'home'},
    {en: 'cup', fa: 'فنجان', say: 'کاپ', e: '🥤', t: 'home'},
    {en: 'ball', fa: 'توپ', say: 'بال', e: '⚽', t: 'toy'},
    {en: 'doll', fa: 'عروسک', say: 'دال', e: '🧸', t: 'toy'},
    {en: 'kite', fa: 'بادبادک', say: 'کایت', e: '🪁', t: 'toy'},
    {en: 'bike', fa: 'دوچرخه', say: 'بایک', e: '🚲', t: 'toy'},
    {en: 'car', fa: 'ماشین', say: 'کار', e: '🚗', t: 'toy'},
    {en: 'sun', fa: 'خورشید', say: 'سان', e: '☀️', t: 'nature'},
    {en: 'moon', fa: 'ماه', say: 'مون', e: '🌙', t: 'nature'},
    {en: 'star', fa: 'ستاره', say: 'اِستار', e: '⭐', t: 'nature'},
    {en: 'rain', fa: 'باران', say: 'رِین', e: '🌧️', t: 'nature'},
    {en: 'tree', fa: 'درخت', say: 'تری', e: '🌳', t: 'nature'},
    {en: 'flower', fa: 'گل', say: 'فلاوِر', e: '🌷', t: 'nature'},
    {en: 'sky', fa: 'آسمان', say: 'اِسکای', e: '🌌', t: 'nature'},
  ];

  /* The picture-first ways in: a child who cannot read "Colors" can tap a
     palette. Keys are matched inside the folded question, so «رنگ‌ها», "colors"
     and «چه رنگ‌هایی» all land on the same card. */
  const KID_TOPICS = [
    {id: 'animal', keys: ['حیوان', 'جانور', 'animal', 'animals'], e: '🐾', fa: 'جانوران', en: 'Animals', say: 'I like cats. — من گربه‌ها را دوست دارم.'},
    {id: 'color', keys: ['رنگ', 'color', 'colors', 'colour'], e: '🎨', fa: 'رنگ‌ها', en: 'Colors', say: 'I like blue. — من آبی را دوست دارم.'},
    {id: 'food', keys: ['خوراک', 'غذا', 'میوه', 'food', 'fruit', 'eat'], e: '🍎', fa: 'خوراکی‌ها', en: 'Food', say: 'I want water. — من آب می‌خواهم.'},
    {id: 'family', keys: ['خانواده', 'family', 'mother', 'مادر'], e: '👨‍👩‍👧', fa: 'خانواده', en: 'Family', say: 'This is my mother. — این مادر من است.'},
    {id: 'school', keys: ['مدرسه', 'school', 'کلاس', 'class'], e: '🎒', fa: 'مدرسه', en: 'School', say: 'This is my book. — این کتاب من است.'},
    {id: 'body', keys: ['بدن', 'body', 'صورت', 'face'], e: '🙂', fa: 'بدن', en: 'Body', say: 'This is my hand. — این دست من است.'},
    {id: 'home', keys: ['خانه', 'home', 'room', 'اتاق'], e: '🏠', fa: 'خانه', en: 'Home', say: 'This is my bed. — این تخت من است.'},
    {id: 'toy', keys: ['اسباب', 'بازی', 'toy', 'toys', 'game'], e: '🧸', fa: 'اسباب‌بازی‌ها', en: 'Toys', say: 'I want the ball. — من توپ را می‌خواهم.'},
    {id: 'nature', keys: ['طبیعت', 'آسمان', 'nature', 'weather', 'آب‌وهوا'], e: '🌳', fa: 'طبیعت', en: 'Nature', say: 'I see the sun. — من خورشید را می‌بینم.'},
  ];

  /* The sentences a child says fifty times a day. Each one is short enough to
     repeat out loud, and the Persian letters say how it sounds, so a child can
     try it without knowing what a vowel is. */
  const KID_SAYS = [
    {keys: ['سلام', 'درود', 'hello', 'hi'], en: 'Hello!', fa: 'سلام!', say: 'هَلو', e: '👋'},
    {keys: ['خداحافظ', 'خدافظ', 'goodbye', 'bye'], en: 'Goodbye!', fa: 'خداحافظ!', say: 'گودبای', e: '👋'},
    {keys: ['ممنون', 'مرسی', 'تشکر', 'thank'], en: 'Thank you!', fa: 'ممنون!', say: 'تَنک یو', e: '🙏'},
    {keys: ['لطفا', 'لطفاً', 'please'], en: 'Please.', fa: 'لطفاً.', say: 'پلیز', e: '🥺'},
    {keys: ['اسم من', 'نام من', 'my name'], en: 'My name is …', fa: 'اسم من … است.', say: 'مای نِیم ایز', e: '📛'},
    {keys: ['حالت', 'چطوری', 'how are you'], en: 'How are you?', fa: 'چطوری؟', say: 'هاو آر یو', e: '🙂'},
    {keys: ['خوبم', 'خوب هستم', 'i am fine', 'i am good'], en: 'I am fine, thank you.', fa: 'خوبم، ممنون.', say: 'آی اَم فاین', e: '😊'},
    {keys: ['دوستت دارم', 'i love you'], en: 'I love you.', fa: 'دوستت دارم.', say: 'آی لاڤ یو', e: '❤️'},
    {keys: ['شب بخیر', 'good night'], en: 'Good night!', fa: 'شب بخیر!', say: 'گود نایت', e: '🌙'},
    {keys: ['ببخشید', 'معذرت', 'sorry'], en: 'I am sorry.', fa: 'ببخشید.', say: 'آی اَم سوری', e: '😔'},
    {keys: ['بله', 'yes'], en: 'Yes.', fa: 'بله.', say: 'یِس', e: '✅'},
    {keys: ['نه', 'no'], en: 'No.', fa: 'نه.', say: 'نو', e: '❌'},
    {keys: ['کمک', 'help me', 'help'], en: 'Help me, please.', fa: 'کمکم کن، لطفاً.', say: 'هِلپ می', e: '🆘'},
    {keys: ['خوشحالم', 'خوشحال', 'happy'], en: 'I am happy.', fa: 'خوشحالم.', say: 'آی اَم هَپی', e: '😄'},
    {keys: ['ناراحتم', 'غمگین', 'sad'], en: 'I am sad.', fa: 'ناراحتم.', say: 'آی اَم سَد', e: '😢'},
    {keys: ['گرسنه', 'hungry'], en: 'I am hungry.', fa: 'گرسنه‌ام.', say: 'آی اَم هَنگری', e: '🍽️'},
    {keys: ['تشنه', 'thirsty'], en: 'I am thirsty.', fa: 'تشنه‌ام.', say: 'آی اَم تِرستی', e: '💧'},
    {keys: ['خسته', 'tired'], en: 'I am tired.', fa: 'خسته‌ام.', say: 'آی اَم تایِرد', e: '😴'},
  ];

  /* Zero to twenty, then the tens, spelled the way a Persian speaker reads
     them. A child counting in English gets the word, not a number name he has
     to decode from a dictionary entry. */
  const KID_NUM = [
    ['0', 'zero', 'زیرو'], ['1', 'one', 'وان'], ['2', 'two', 'تو'], ['3', 'three', 'ثری'],
    ['4', 'four', 'فور'], ['5', 'five', 'فایو'], ['6', 'six', 'سیکس'], ['7', 'seven', 'سِوِن'],
    ['8', 'eight', 'اِیت'], ['9', 'nine', 'ناین'], ['10', 'ten', 'تِن'], ['11', 'eleven', 'اِلِوِن'],
    ['12', 'twelve', 'تِلو'], ['13', 'thirteen', 'ثِرتیِن'], ['14', 'fourteen', 'فورتیِن'],
    ['15', 'fifteen', 'فیفتیِن'], ['16', 'sixteen', 'سیکستیِن'], ['17', 'seventeen', 'سِوِنتیِن'],
    ['18', 'eighteen', 'اِیتیِن'], ['19', 'nineteen', 'نایِ نتیِن'], ['20', 'twenty', 'تِوِنتی'],
    ['30', 'thirty', 'ثِرتی'], ['40', 'forty', 'فورتی'], ['50', 'fifty', 'فیفتی'],
    ['60', 'sixty', 'سیکستی'], ['70', 'seventy', 'سِوِنتی'], ['80', 'eighty', 'اِیتی'],
    ['90', 'ninety', 'ناینتی'], ['100', 'one hundred', 'وان هَندِرِد'],
  ];
  const KID_NUM_FA = ['صفر', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده'];

  /* The week, starting on Saturday the way a Persian child counts it. English
     names the days after gods and planets; a child only needs the order and
     the sound, so both are given and nothing else is explained. */
  const KID_DAYS = [
    ['شنبه', 'Saturday', 'سَتِردِی'], ['یکشنبه', 'Sunday', 'سَندِی'],
    ['دوشنبه', 'Monday', 'مَندِی'], ['سه‌شنبه', 'Tuesday', 'تیوزدِی'],
    ['چهارشنبه', 'Wednesday', 'وِنزدِی'], ['پنجشنبه', 'Thursday', 'ثِرزدِی'],
    ['جمعه', 'Friday', 'فرایدِی'],
  ];
  const KID_DAY_KEYS = ['روز', 'روزها', 'هفته', 'day', 'days', 'week'];
  const KID_NUM_KEYS = ['عدد', 'اعداد', 'شماره', 'number', 'numbers', 'count', 'بشمار', 'چند تا'];

  /* What a child should never be handed even if the adult engine has a good
     answer for it: money, exams, jobs, contracts. Asking for one is not a
     mistake to correct, it is a door to close kindly. */
  const KID_GROWN = /(قیمت|اشتراک|پرداخت|فاکتور|پول|تومان|درآمد|حقوق|وام|بیمه|مالیات|سرمایه|بورس|ارز|مصاحبه|رزومه|استخدام|شرکت|قرارداد|مدرک|گواهی|سرتیفیکیت|آیلتس|تافل|تعیین سطح|آزمون|کنکور|دانشگاه|certificate|pricing|price|subscription|payment|invoice|refund|salary|income|mortgage|insurance|tax|invest|stock|resume|interview|job|contract|ielts|toefl|cefr|placement|exam)/i;
  /* The same subjects, seen in a reply rather than in a question. A child can
     reach an answer about a subscription without having typed any of those
     words - "what can I do here", "help" - so the answer itself is checked
     before it is shown, not only the question that produced it. */
  const KID_ADULT = /(subscription|pricing|price list|refund|invoice|payment (plan|method)|ielts|toefl|cefr|placement test|certificate|resume|résumé|salary|interview|mortgage|insurance|contract|اشتراک|قیمت|پرداخت|فاکتور|آیلتس|تافل|تعیین سطح|گواهی|مدرک|رزومه|مصاحبه|وام|بیمه|قرارداد)/i;

  /* Folding: what counts as the same word when a child types it. Arabic yeh
     and kaf arrive from every phone keyboard, the ZWNJ splits «می‌خواهم», and
     a question mark is not part of the word. */
  function kFold(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[يﻯ]/g, 'ی').replace(/ك/g, 'ک')
      .replace(/[\u200c\u200f\u200e]/g, ' ')
      /* a child types ۵ on a Persian keyboard as often as 5 */
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[.،,!?؟:;"'«»()\[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* One matcher per keyword, compiled once. A Latin term is matched on both of
     its edges ("cat" must not fire inside "catch"); a Persian one at the start
     of a word, because Persian glues its endings on - «خانه‌ها» has to find
     «خانه» - while a short word must not fire in the middle of a longer one:
     «نه» lives inside «خانه», and a house must not answer "No". */
  function kMatch(term) {
    const t = kFold(term);
    if (!t) return () => false;
    const lit = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(/^[a-z ]+$/.test(t) ? '(^|[^a-z])' + lit + '([^a-z]|$)' : '(^| )' + lit);
    return (hay) => re.test(hay);
  }

  /* ---- what a child can look up -----------------------------------------
     kids.json is the curriculum: ninety words, each with its part of speech,
     its English definition and one example both ways. It used to live only in
     the Vocabulary cards while the chat answered from a second, hand-written
     list of sixty - so the same word could be defined twice, once in each,
     and the chat knew less than the panel beside it. The curriculum is the
     source now, and the hand-written bank fills in only the words it does not
     hold (its "say" line, the Persian letters for how a word sounds, is why
     it is kept at all). */
  const KID_THEME_ALIAS = {animals: 'animal', colors: 'color', play: 'toy',
                           weather: 'nature'};
  let kWordsCache = null;
  function kWords() {
    if (kWordsCache) return kWordsCache;
    const list = [];
    const seen = Object.create(null);
    ((doc && doc.words) || []).forEach((theme) => {
      const tid = KID_THEME_ALIAS[theme.id] || theme.id || '';
      (theme.words || []).forEach((w) => {
        const en = String((w && w.word) || '').trim();
        const key = en.toLowerCase();
        if (!en || seen[key]) return;
        seen[key] = true;
        list.push({en, fa: w.fa || '', t: tid, e: theme.emoji || '📘',
                   def: w.def_en || '', ex: w.example_en || '',
                   exFa: w.example_fa || '', pos: w.pos || '', ipa: w.ipa || ''});
      });
    });
    KID_KB.forEach((w) => {
      const key = String(w.en || '').toLowerCase();
      if (!key || seen[key]) return;   // the curriculum already owns it
      seen[key] = true;
      list.push({en: w.en, fa: w.fa, t: w.t, e: w.e, say: w.say,
                 def: '', ex: '', exFa: '', pos: '', ipa: ''});
    });
    kWordsCache = list;
    return list;
  }

  /* The bank as matchers, built the first time a child asks something and kept
     for the session: the same question then costs one regex test per keyword
     instead of one RegExp object per keyword per message. */
  let kIndex = null;
  const kAny = (keys) => {
    const all = keys.map(kMatch);
    return (hay) => all.some((hit) => hit(hay));
  };
  function kBank() {
    if (kIndex) return kIndex;
    kIndex = {
      /* the parenthesised half of a Persian gloss ("شیر (نوشیدنی)") is for the
         card, not for matching, or both meanings of شیر would collide */
      says: KID_SAYS.map((p) => ({ p, hit: kAny(p.keys) })),
      words: kWords().map((w) => ({ w, hit: kAny([w.en, w.fa.replace(/\s*\(.*\)$/, '')]) })),
      topics: KID_TOPICS.map((x) => ({ x, hit: kAny(x.keys) })),
      numbers: kAny(KID_NUM_KEYS),
      days: kAny(KID_DAY_KEYS),
    };
    return kIndex;
  }

  function kArticle(word) {
    return /^[aeiou]/.test(String(word || '')) ? 'an' : 'a';
  }

  function kWordCard(w) {
    const line = w.t === 'color'
      ? 'The ball is ' + w.en + '.'
      : 'This is ' + kArticle(w.en) + ' ' + w.en + '.';
    const lineFa = w.t === 'color' ? 'توپ ' + w.fa + ' است.' : 'این یک ' + w.fa + ' است.';
    let out = w.e + ' ' + w.en + '\n' +
      w.fa + (w.say ? ' — بگو: ' + w.say : '') + '\n\n' +
      line + '\n' + lineFa;
    /* One language per line, so each line keeps its own direction: a line
       that starts in English and ends in Persian is laid out left to right
       and the Persian reads backwards. */
    if (w.def) out += '\n' + w.def;
    if (w.ex) out += '\n▸ ' + w.ex;
    if (w.exFa) out += '\n▸ ' + w.exFa;
    return out;
  }

  function kTopicCard(topic) {
    const rows = kWords().filter((w) => w.t === topic.id).slice(0, 6);
    let h = topic.e + ' ' + topic.fa + ' — ' + topic.en + '\n';
    rows.forEach((w) => {
      h += w.e + ' ' + w.en + ' = ' + w.fa + (w.say ? ' (' + w.say + ')' : '') + '\n';
    });
    return h + '\n' + topic.say;
  }

  function kSayCard(p) {
    return p.e + ' ' + p.en + '\n' + p.fa + ' — بگو: ' + p.say;
  }

  function kNumberCard(folded, askedForNumbers) {
    /* read from the folded text, so ۵ typed on a Persian keyboard is a five */
    const digits = folded.match(/\d{1,3}/);
    if (digits) {
      const n = Number(digits[0]);
      const row = KID_NUM.find((x) => Number(x[0]) === n);
      if (row) {
        const fa = n <= 10 ? KID_NUM_FA[n] : 'عدد ' + n;
        return '🔢 ' + row[1] + ' = ' + fa + '\nبگو: ' + row[2];
      }
    }
    if (!askedForNumbers) return '';
    let h = '🔢 عدد‌ها — Numbers\n';
    KID_NUM.slice(0, 11).forEach((x) => { h += x[0] + ' = ' + x[1] + ' (' + x[2] + ')\n'; });
    return h + '\nیک عدد بپرس: «عدد ۱۵»';
  }

  function kDaysCard() {
    let h = '📅 روزهای هفته — Days of the week\n';
    KID_DAYS.forEach((d) => { h += d[1] + ' = ' + d[0] + ' (' + d[2] + ')\n'; });
    return h + '\nبپرس: «امروز چندشنبه است؟» — what day is it today?';
  }

  /* The four things a child can always do, offered when the question landed
     nowhere. It replaces the adult menu of "translate a word / vocabulary /
     grammar / pronunciation", which is a vocabulary lesson about the tutor. */
  function kMenu() {
    return '🤔 متوجه نشدم، اشکالی ندارد!\n' +
      'Ask me like this — این‌طوری بپرس:\n' +
      '🍎 «سیب»\n🎨 «رنگ‌ها»\n🐱 «گربه به انگلیسی»\n🔢 «عدد ۵»\n' +
      '👋 «سلام»';
  }

  function kGrownUp() {
    return '🙈 این یکی مال بزرگ‌ترهاست.\n' +
      'That question is for grown-ups.\n\n' +
      'بیا با هم یک چیز قشنگ یاد بگیریم: بنویس «حیوانات» یا «رنگ‌ها» یا «سیب».';
  }

  /* The child's answer, or '' when the bank has nothing to say and the engine
     should answer instead. It never throws and never reaches the network. */
  function kidAnswer(text) {
    const folded = kFold(text);
    if (!folded) return '';
    if (KID_GROWN.test(String(text || ''))) return kGrownUp();
    const bank = kBank();
    /* A sentence first: "how are you" contains "are" but names no thing, and
       «سلام» must never be read as the noun in some longer word. */
    const said = bank.says.find((x) => x.hit(folded));
    if (said) return kSayCard(said.p);
    /* then a word: "سیب", "apple", "گربه به انگلیسی" all name one thing */
    const word = bank.words.find((x) => x.hit(folded));
    if (word) return kWordCard(word.w);
    const num = kNumberCard(folded, bank.numbers(folded));
    if (num) return num;
    if (bank.days(folded)) return kDaysCard();
    const topic = bank.topics.find((x) => x.hit(folded));
    if (topic) return kTopicCard(topic.x);
    return '';
  }

  /* An adult answer with the adult scaffolding taken out: the asterisks, the
     CEFR band codes, the phonetic slashes and the double spaces. A child does
     not need to know that a word is "B2", and a slash sandwich is not a
     pronunciation to a seven-year-old. */
  function soften(body) {
    return String(body || '')
      .replace(/\*\*/g, '')
      .replace(/\(?\s*(?:Pre-A1|[ABC][12])\s*\)?\s*[-–—:]?\s*/g, '')
      .replace(/\/[^\/\n]{1,28}\//g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /* A stable number from the question, so the same question always gets the
     same opener and cheer - a screen that shuffles every time feels broken. */
  function seedOf(text) {
    const s = String(text || '');
    let h = 7;
    for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }
  const pickOne = (list, text) => list[seedOf(text) % list.length];

  function kinder(body, text) {
    let core = String(body || '').trim();
    if (!core) return core;
    /* A child gives up on a wall of text. A list is the worst case - "colors"
       came back as forty-one lines - so a long list keeps its first six and
       says there are more, and a long paragraph is cut at the last sentence
       that fits. Both cuts are honest (an ellipsis) and never land inside a
       word. */
    const lines = core.split('\n');
    if (lines.length > 7) {
      const kept = [];
      let used = 0;
      for (const line of lines) {
        if (kept.length >= 6 || (kept.length && used + line.length > 340)) break;
        kept.push(line);
        used += line.length;
      }
      core = kept.join('\n') + '\n…';
    } else if (core.length > 700) {
      const head = core.slice(0, 700);
      const at = Math.max(head.lastIndexOf('. '), head.lastIndexOf('؟ '), head.lastIndexOf('\n'));
      core = (at > 240 ? head.slice(0, at + 1) : head).trim() + ' …';
    }
    if (!EMOJI_ANY.test(core)) core += ' 🎈';
    const open = pickOne(KID_OPENERS, text);
    const cheer = pickOne(KID_CHEERS, text);
    /* The opener and the cheer are two languages, so they are two lines.
       "You did it! ⭐ آفرین! ⭐" on one line is English to the layout engine,
       and the Persian at its end reads backwards. */
    return open[0] + '\n' + open[1] + '\n\n' + core + '\n\n' +
      cheer[0] + '\n' + cheer[1] + '\n\n' + KID_DOOR;
  }

  /* The page-level half of the kids tutor: the same engine, the same
     knowledge base, a friendlier frame around it. It runs on the reply, so it
     behaves the same online and inside the offline APK. */
  function says(text, reply) {
    if (!on()) return reply;
    if (PRIVATE.test(String(text || ''))) return safety();
    /* The child's own bank answers first: it knows the shape a beginner needs,
       and it is the only layer that can promise a Persian meaning and a
       readable pronunciation for every word it holds. */
    const own = kidAnswer(text);
    if (own) return own;
    const body = soften(String(reply || ''));
    if (!body.trim()) return body;
    /* the last gate: an answer about money, exams or grown-up paperwork is not
       a thing a child should be handed, whatever question brought it here */
    if (KID_ADULT.test(body)) return kGrownUp();
    /* The engine's own "I do not understand" menu is written for an adult who
       knows what a synonym is. A child gets four things he can actually tap. */
    if (/I'm not sure I understand|متوجه نشدم/.test(body)) return kMenu();
    /* A short answer stays short: one already-friendly line does not need an
       opener and a speech on top of it, only the door. */
    if (body.length < 120) return body + '\n\n' + KID_DOOR;
    return kinder(body, text);
  }

  const kidChips = () => KID_CHIPS.slice();
  const kidSticker = (text) => pickOne(KID_STICKERS, text);
  const kidCheer = (text) => {
    const c = pickOne(KID_CHEERS, text);
    return c[0] + '\n' + c[1] + '\n\n' + KID_DOOR;
  };

  /* The first line and the four chips are drawn before kids.json has been
     read - the transcript is on screen at boot - so the same strings live here
     as constants and the file is what a teacher can edit later. */
  const KID_WELCOME = 'Hi! I am Fluenty, your English friend. 🦊\n' +
    /* The brand is a Latin word and stays one: spelled in Persian it stops
       being the same name, and the welcome is the first thing a child reads. */
    'سلام! من دوست انگلیسی تو هستم. 🦊\n\n' +
    'یک واژه به فارسی بنویس تا انگلیسی‌اش را یاد بگیری: «سیب»\n' +
    'Write one word, like apple, and I will teach it to you.';
  /* A child's week, the same way the adult one works: a pool read four at a
     time, a different window each day and a new order each week. The four the
     file names come first, so a teacher's choice still leads. */
  const KID_STARTERS = [
    ['colors', 'Colors', 'واژگان رنگ‌ها'],
    ['animals', 'Animals', 'جانوران'],
    ['how are you', 'Say hello', 'سلام و احوال‌پرسی'],
    ['days of the week', 'Days', 'روزهای هفته'],
    ['numbers', 'Numbers', 'عددها'],
    ['family', 'Family', 'خانواده'],
    ['food', 'Food', 'خوراکی‌ها'],
    ['school', 'School', 'مدرسه'],
    ['body', 'Body', 'بدن'],
    ['home', 'Home', 'خانه'],
    ['toys', 'Toys', 'اسباب‌بازی‌ها'],
    ['nature', 'Nature', 'طبیعت'],
    ['thank you', 'Thank you', 'ممنون'],
    ['good night', 'Good night', 'شب بخیر'],
  ];

  function welcome() {
    if (!on()) return WELCOME;
    const c = (doc && doc.chat) || {};
    return c.welcome_en ? c.welcome_en + '\n' + c.welcome_fa : KID_WELCOME;
  }

  /* The pool the day's four are drawn from: whatever kids.json names, then the
     rest of the bank, so the week is fourteen drills wide and not four. */
  function starters() {
    if (!on()) return STARTERS;
    const c = (doc && doc.chat) || {};
    const own = (c.starters && c.starters.length) ? c.starters : KID_STARTERS;
    const seen = new Set();
    return own.concat(KID_STARTERS).filter(([q]) => {
      const key = String(q || '').toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  return {on, enable, off, load, land, repaint, home, me, analyze, analysisHtml,
          vocab, grammar, stories,
          reading, listening, phrases, says, welcome, starters, data,
          kidChips, kidSticker, kidCheer,
          // the panel lifecycle and the page lifecycle both end narration
          // through here; nothing may keep talking in a closed section
          stopNarration};
})();


/* --- the certificate moved ------------------------------------------
   The sheet's markup, the serial and verification id, the signature and the
   print path are TypeScript now: web/app/src/account/Cert.ts, mounted by the
   app bundle as window.Cert. The page still opens it through window.Cert.
   --- end certificate ------------------------------------------------ */

/* only one panel open at a time; the active header button is highlighted */
function togglePanel(panelId, btnId) {
  // All of the book-keeping - the open class, the tile, aria-expanded, focus -
  // lives in Panels. This stays the entry point every caller already uses.
  Panels.toggle(panelId, PANEL_ON_OPEN[panelId]);
}

/* Panels that must rebuild their contents each time they are opened.
   Declared before togglePanel so the lookup is never undefined; the functions
   themselves are only called on click, long after they are defined. */
const GAME_SOURCES = {
  crossword: {file: 'app/crossword.js', ready: () => typeof Crossword !== 'undefined'},
  wordquest: {file: 'app/wordquest.js', ready: () => typeof WordQuest !== 'undefined'},
  heroquest: {file: 'app/heroquest.js', ready: () => typeof Quest !== 'undefined'},
};
const gamePromises = {};
function loadGame(name) {
  const src = GAME_SOURCES[name];
  if (!src) return Promise.reject(new Error('unknown game: ' + name));
  if (src.ready()) return Promise.resolve();
  if (!gamePromises[name]) {
    gamePromises[name] = new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = src.file;
      tag.async = true;
      tag.onload = () => { if (src.ready()) resolve(); else reject(new Error(name + ' failed')); };
      tag.onerror = () => { gamePromises[name] = null; reject(new Error(name + ' failed')); };
      document.head.appendChild(tag);
    });
  }
  return gamePromises[name];
}
let kidsToolsPromise = null;
function loadKidsTools() {
  if (window.KidsTools) return Promise.resolve(window.KidsTools);
  if (!kidsToolsPromise) {
    kidsToolsPromise = new Promise((resolve, reject) => {
      const existing = Array.from(document.scripts || []).find((s) =>
        String(s.getAttribute('src') || '').indexOf('kids-tools.js') !== -1);
      if (existing) {
        const done = () => {
          if (window.KidsTools) resolve(window.KidsTools);
          else reject(new Error('kids tools failed'));
        };
        if (existing.readyState === 'complete' || existing.dataset.loaded === '1') { done(); return; }
        existing.addEventListener('load', done);
        existing.addEventListener('error', () => { kidsToolsPromise = null; reject(new Error('kids tools failed')); });
        return;
      }
      const tag = document.createElement('script');
      tag.src = 'app/kids-tools.js';
      tag.async = true;
      tag.onload = () => { if (window.KidsTools) resolve(window.KidsTools); else reject(new Error('kids tools failed')); };
      tag.onerror = () => { kidsToolsPromise = null; reject(new Error('kids tools failed')); };
      document.head.appendChild(tag);
    });
  }
  return kidsToolsPromise;
}
function ensureKidsCss() {
  if (document.getElementById('kids-css')) return;
  const link = document.createElement('link');
  link.id = 'kids-css';
  link.rel = 'stylesheet';
  link.href = 'app/kids.css';
  document.head.appendChild(link);
}
const PANEL_ON_OPEN = {
  // the day's three items: repaint on every open, because the date may have
  // moved on since the panel was last looked at (an overnight session)
  dpanel: () => { if (window.AdultsUI && window.AdultsUI.today) window.AdultsUI.today.open(); },
  // the analyser mounts its input handler and examples on first open, and
  // keeps whatever analysis is already on screen
  npanel: () => { if (Experience.kids()) Kids.analyze(); else Analyser.mount(); },
  // the deck lives in the TypeScript app; opening asks it to repaint, because
  // the Due line can have moved on since the panel was last looked at
  rpanel: () => { if (!Experience.kids() && window.AdultsUI) window.AdultsUI.review.open(); },
  // the account panel is a settings page: opening it always shows the eight
  // destinations, never the one that was left open last time
  acpanel: () => { if (window.Auth && window.Auth.openSettings) window.Auth.openSettings(); },
  // seven level spaces, one course and its examination: read path.json on the
  // first open, then paint the level list
  pathpanel: () => { if (!Experience.kids()) Path.open(); },
  // search is attached on first open rather than at boot, because the panels
  // are filled asynchronously and a search with nothing to filter is useless
  // Kids draw their own six mini lessons; adults keep the topic pills
  gpanel: () => {
    if (Experience.kids()) { Kids.grammar(); return; }
    /* adults: read the grammar shelf on first open, not at boot */
    if (window.AdultsUI && window.AdultsUI.grammar && window.AdultsUI.grammar.load)
      window.AdultsUI.grammar.load();
  },
  // kids replace the boot-time domain list with their own word themes. An
  // adult hook does nothing at all: the Vocabulary panel is filled at boot and
  // has never had a search box of its own.
  vpanel: () => {
    if (Experience.kids()) { Kids.vocab(); return; }
    if (window.AdultsUI && window.AdultsUI.vocab) window.AdultsUI.vocab.mount();
  },
  // Five journey cards, and no list to filter: the panel builds its cards and
  // stops. The word archive is read on demand by the review command, not here.
  fpanel: () => {
    if (Experience.kids()) { Kids.phrases(); return; }
    loadPhrases();
  },
  // Kids get four short clips with questions; adults the conversation catalog.
  // It is drawn at boot, so an open only has to rebuild it if that read failed.
  lpanel: () => {
    if (Experience.kids()) { Kids.listening(); return; }
    const box = document.getElementById('llevels');
    if (box && !box.firstChild) loadListening();
  },
  // the library loads its catalog on first open, then remembers where the
  // reader was, so reopening the panel does not walk them back to the shelf
  bpanel: () => { if (!Experience.kids()) Books.load(); },
  // six strategies and their questions, 83 KB, read on the first open
  rdpanel: () => (Experience.kids() ? Kids.reading() : Reading.mount()),
  // the story library is fetched the first time the panel opens
  stpanel: () => (Experience.kids() ? Kids.stories() : Stories.mount()),
  // the one-time level check: a banded item bank, read the first time it opens
  lvlpanel: () => { if (!Experience.kids() && window.Level) window.Level.mount(); },
  // the account panel is local: a name, a session clock, and the exit
  acpanel: () => Auth.paintAccount({full: false}),
  // the drills read their data on first open and then keep it
  prpanel: () => Practice.open(),
  // the kids home page is rebuilt on every open: the stars and the word of
  // the day both move
  kpanel: () => Kids.home(),
  // the adventure reads heroquest.json and kids.json on first open, then
  // draws the map from the local progress; adults never reach this panel
  hqpanel: () => { if (Experience.kids()) loadGame('heroquest').then(() => Quest.open()).catch(() => {}); },
  // the word game reads wordquest.json on first open and keeps its own progress;
  // like the adventure, an adult never reaches it
  wrqpanel: () => { if (Experience.kids()) loadGame('wordquest').then(() => WordQuest.open()).catch(() => {}); },
  // the crossword is hardcoded in this page: no fetch, no server, so it opens
  // in the APK with the same seven puzzles it has online
  cwpanel: () => { if (Experience.kids()) loadGame('crossword').then(() => Crossword.open()).catch(() => {}); },
  krpanel: () => { if (Experience.kids()) loadKidsTools().then((t) => t.review.open()).catch(() => {}); },
  sbpanel: () => { if (Experience.kids()) loadKidsTools().then((t) => t.sentence.open()).catch(() => {}); },
  ksaypanel: () => { if (Experience.kids()) loadKidsTools().then((t) => t.say.open()).catch(() => {}); },
  kspanel: () => { if (Experience.kids()) loadKidsTools().then((t) => t.story.open()).catch(() => {}); },
  kppanel: () => { if (Experience.kids()) loadKidsTools().then((t) => t.parent.open()).catch(() => {}); },
};
/* ---- the header strip, rearranged by hand --------------------------------
   Pick a section up with a press that stays still, then tap the tile whose
   seat it should take: the held tile lands there and the tile that was in it
   moves down one. The order is kept on this device.

   It is two gestures because it has to be. The strip scrolls, and a WebView
   gives a row that scrolls to the scroll: measured on the phone, a finger that
   travelled eleven pixels had its pointer cancelled, so a tile carried under
   the finger was dropped before it had moved anywhere. A hold that only picks
   asks the finger to do nothing, which is the one thing the browser never
   takes away, and the next tap is the same tap that opens a section today.

   The tiles are moved, never rebuilt - a reorder is insertBefore and nothing
   else - so every onclick, every shortcut and every badge on them keeps
   working from the new place. The order is stored in localStorage because it
   is a preference about this toolbar, not a property of the account: signing
   in on another phone should not send that phone's Grammar tile somewhere it
   never was. Alt+Left / Alt+Right do the same thing from the keyboard. */
const HeaderOrder = (function () {
  const KEY = 'fluentify.header.order.v1';
  /* long enough that a tap is never a pickup, short enough to feel deliberate */
  const HOLD = 170;
  /* past this the touch was a scroll, not a hold, and the browser is already
     doing what the finger asked for */
  const SLOP = 22;
  /* how long the click that ends a hold keeps from opening a panel */
  const LEAVE = 420;
  const list = document.querySelector('.tools');
  let timer = 0;
  let down = null;      /* the press, while it is still down */
  let picked = null;    /* the tile in the learner's hand */
  let pickedAt = 0;

  function tiles() {
    return list ? Array.prototype.slice.call(list.querySelectorAll('.hbtn')) : [];
  }
  /* A tile hidden for this band (the kids tools, the path) still holds its
     place in the saved order: it comes back where the learner put it. */
  function shown() {
    return tiles().filter(function (b) { return b.offsetParent !== null; });
  }
  function read() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(function (id) { return typeof id === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify(
        tiles().map(function (b) { return b.id; }).filter(Boolean)));
    } catch (e) { /* private mode: the order lasts the session */ }
  }
  /* Saved ids first, in saved order; anything the page has gained since then
     follows in its own order rather than being dropped. */
  function apply() {
    const kept = read();
    if (!list || !kept.length) return;
    const rest = new Map();
    tiles().forEach(function (b) { rest.set(b.id, b); });
    const head = [];
    kept.forEach(function (id) {
      const b = rest.get(id);
      if (b) { head.push(b); rest.delete(id); }
    });
    head.concat(Array.from(rest.values())).forEach(function (b) { list.appendChild(b); });
  }
  /* The two states the strip draws: the tile in the hand, and the seats it can
     be put into. Both are classes on the tile, so the buttons are never rebuilt
     and never lose a handler; aria-pressed says the same thing out loud. */
  function mark() {
    tiles().forEach(function (b) {
      const held = b === picked;
      b.classList.toggle('ho-lift', held);
      b.classList.toggle('ho-target', !!picked && !held && b.offsetParent !== null);
      if (held) b.setAttribute('aria-pressed', 'true');
      else b.removeAttribute('aria-pressed');
    });
    list.classList.toggle('ho-pick', !!picked);
  }
  function lift(el) {
    if (picked === el) return;
    picked = el;
    pickedAt = Date.now();
    mark();
    try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) { /* no motor */ }
  }
  function putBack() {
    if (!picked) return;
    picked = null;
    mark();
  }
  /* The seat of the tile that was tapped is the seat the held tile takes; the
     tile that was in it moves down one. Tapping the held tile puts it back. */
  function place(target) {
    const el = picked;
    if (!el) return;
    if (target === el) { putBack(); return; }
    const order = Array.prototype.slice.call(list.children);
    if (order.indexOf(el) < order.indexOf(target)) target.after(el);
    else list.insertBefore(el, target);
    keep();
    picked = null;
    pickedAt = Date.now();
    mark();
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  }
  function tileAt(target) {
    return target && target.closest ? target.closest('.hbtn') : null;
  }

  if (list) {
    /* A press that stays put picks a tile up; a press that travels is the strip
       scrolling, and the browser is more than capable of that on its own. No
       capture, no preventDefault on a move: scrolling this row is untouched. */
    list.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      clearTimeout(timer);
      down = null;
      const el = tileAt(e.target);
      if (!el || !list.contains(el)) return;
      down = { el: el, x: e.clientX, y: e.clientY };
      timer = setTimeout(function () {
        timer = 0;
        if (down) lift(down.el);
      }, HOLD);
    }, { passive: true });

    list.addEventListener('pointermove', function (e) {
      if (!down) return;
      if (Math.abs(e.clientX - down.x) > SLOP || Math.abs(e.clientY - down.y) > SLOP) {
        clearTimeout(timer);
        timer = 0;
        down = null;
      }
    }, { passive: true });

    ['pointerup', 'pointercancel'].forEach(function (name) {
      list.addEventListener(name, function () {
        clearTimeout(timer);
        timer = 0;
        down = null;
      }, { passive: true });
    });
    window.addEventListener('blur', function () {
      clearTimeout(timer);
      timer = 0;
      down = null;
    });

    /* With a tile in hand the strip's taps place it and never open a section;
       with nothing in hand a tap is the tap it always was, so every section
       still opens its own panel from wherever it now sits. Captured, so a tile
       whose own handler stops propagation cannot open a panel mid-move. */
    list.addEventListener('click', function (e) {
      const el = tileAt(e.target);
      if (!el) return;
      if (!picked) {
        /* The click that ends a hold is that hold's, not a request to open. */
        if (Date.now() - pickedAt < LEAVE) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (el === picked && Date.now() - pickedAt < LEAVE) return;
      place(el);
    }, true);

    list.addEventListener('keydown', function (e) {
      const el = tileAt(e.target);
      if (!el) return;
      /* A tile in hand takes the arrows on their own: it is already picked, so
         nothing is ambiguous about where the learner wants it to go. */
      if (picked && el === picked && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const to = e.key === 'ArrowLeft' ? el.previousElementSibling : el.nextElementSibling;
        if (!to) return;
        if (e.key === 'ArrowLeft') list.insertBefore(el, to);
        else to.after(el);
        keep();
        el.focus();
        return;
      }
      if (!e.altKey) return;
      if (e.key === 'ArrowLeft' && el.previousElementSibling) {
        e.preventDefault();
        list.insertBefore(el, el.previousElementSibling);
      } else if (e.key === 'ArrowRight' && el.nextElementSibling) {
        e.preventDefault();
        el.nextElementSibling.after(el);
      } else { return; }
      el.focus();
      keep();
    });

    /* Escape puts a held tile back where it was. */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !picked) return;
      e.preventDefault();
      putBack();
    });

    apply();
  }
  return { apply: apply, key: KEY };
})();

/* Home is a destination, not a fold: clicking it always opens the dashboard,
   even when it is already behind an open section. Chat is the transcript
   itself, so its control closes whatever section is covering it. */
document.getElementById('hometoggle').onclick = () => {
  if (typeof Experience !== 'undefined' && Experience.kids()) {
    togglePanel('kpanel', 'hometoggle');
  } else if (window.Home && window.Home.open) {
    window.Home.open();
  } else {
    togglePanel('hpanel', 'hometoggle');
  }
};
document.getElementById('chattoggle').onclick = () => {
  if (window.Home && window.Home.openChat) window.Home.openChat();
  else Panels.closeAll();
};
document.getElementById('kidstoggle').onclick = () => togglePanel('kpanel', 'kidstoggle');
document.getElementById('hqtoggle').onclick = () => togglePanel('hqpanel', 'hqtoggle');
document.getElementById('wrqtoggle').onclick = () => togglePanel('wrqpanel', 'wrqtoggle');
document.getElementById('cwtoggle').onclick = () => togglePanel('cwpanel', 'cwtoggle');
document.getElementById('dtoggle').onclick = () => togglePanel('dpanel', 'dtoggle');
document.getElementById('ntoggle').onclick = () => togglePanel('npanel', 'ntoggle');
document.getElementById('vtoggle').onclick = () => togglePanel('vpanel', 'vtoggle');
document.getElementById('gtoggle').onclick = () => togglePanel('gpanel', 'gtoggle');
document.getElementById('ftoggle').onclick = () => togglePanel('fpanel', 'ftoggle');
document.getElementById('ltoggle').onclick = () => togglePanel('lpanel', 'ltoggle');
document.getElementById('btoggle').onclick = () => togglePanel('bpanel', 'btoggle');
document.getElementById('rdtoggle').onclick = () => togglePanel('rdpanel', 'rdtoggle');
document.getElementById('stoggle').onclick = () => togglePanel('stpanel', 'stoggle');
document.getElementById('lvltoggle').onclick = () => togglePanel('lvlpanel', 'lvltoggle');
document.getElementById('actoggle').onclick = () => togglePanel('acpanel', 'actoggle');
/* The learning path: hidden until a level check has placed the learner, and
   the panel reads path.json on its first open. */
document.getElementById('pathtoggle').onclick = () => togglePanel('pathpanel', 'pathtoggle');
/* The theme switch is in the account panel now (Auth.ts paints it and calls
   Theme.apply through its port). No header tile remains. */
/* The age gate: one button, one field, and Enter works because a number pad
   has a go key and a child will press it. */
document.getElementById('agesubmit').onclick = () => {
  if (window.Experience) window.Experience.submitAge();
};
document.getElementById('ageinput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); Experience.submitAge(); }
});
/* The sign-up field learns its band while it is typed, so the adult already
   knows which app they are about to open. */
document.getElementById('authage').addEventListener('input', () => {
  const age = Experience.cleanAge(document.getElementById('authage').value);
  const hint = document.querySelector('#authage + .hint');
  if (!hint) return;
  hint.dataset.base = hint.dataset.base || hint.textContent;
  hint.textContent = age == null ? hint.dataset.base
    : (age < Experience.kidsUnder()
        ? 'Fluentify Kids — the colorful one, for under 15. — نسخهٔ کودکان برای زیر ۱۵ سال.'
        : 'The full Fluentify — for 15 and over. — نسخهٔ کامل برای ۱۵ سال به بالا.');
});
/* The tile carries the level from the last check, which is only a localStorage
   read, so it can be painted before the bank is ever fetched. */
if (window.Level) window.Level.paintBadge();
/* The gate: a stored credential and a session younger than seven days go
   straight through; anything else meets the sign-in card when the loader
   lifts, because the overlay sits under the boot screen. */
Study.mount();
/* The central service starts opportunistically: a slow or missing server must
   never hold up the local app, so nothing awaits this. */
try { if (window.Cloud) Cloud.start(); } catch (e) { /* offline build */ }
/* Reading, Stories and Books are normal scroll panels now; their shared
   shelf card is built by the TypeScript reading module. */
document.getElementById('rtoggle').onclick = () => togglePanel('rpanel', 'rtoggle');

/* ============================================================================
 * DAILY ENGLISH
 * One word, one expression and one conversation, changing at local midnight.
 *
 * The selection is a pure function of the local calendar date, so this page,
 * the CLI and the offline APK all show the same three items on the same day
 * and none of them has to ask a server for the day's choice. The rotation
 * below is deliberately a second copy of daily_index() in chatbot.py and
 * dailyIndex() in bot.js; tools/check_daily.py runs all three copies over a
 * year of dates and fails on any disagreement, which is what keeps three
 * copies honest instead of three drifting apart.
 * ==========================================================================*/

/* --- daily rotation: pure, executed by tools/check_daily.py ------------- */
const DAY_EPOCH = Date.UTC(2024, 0, 1);
const DAY_SALTS = {words: 3, expressions: 11, conversations: 5};

/* The device's own local calendar date as YYYY-MM-DD. Not toISOString(), which
   converts to UTC first - east of Greenwich that answers with yesterday's date
   every morning until the offset catches up. */
function dayKey(d) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

/* The card's date line. The ISO key was shown raw next to a Persian phrase,
   and the bidi run flipped the two around - the day read as
   "28-10-2026 · انگلیسی امروز". Plain English and a written-out month, so there
   is nothing for the direction algorithm to reorder. */
const dayLabel = (key) => {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
                  'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
                'Saturday'];
  const [y, m, d] = String(key).split('-').map(Number);
  const at = new Date(y, m - 1, d);
  return DAYS[at.getDay()] + ', ' + MONTHS[m - 1] + ' ' + d + ', ' + y;
};

/* Whole calendar days since the epoch, counted in UTC arithmetic so a 23- or
   25-hour day across a daylight-saving change still counts as one day. */
function dayNumber(key) {
  const parts = String(key).split('-').map(Number);
  return Math.round((Date.UTC(parts[0], parts[1] - 1, parts[2]) - DAY_EPOCH) / 86400000);
}

function dayGcd(a, b) {
  while (b) { const t = a % b; a = b; b = t; }
  return Math.abs(a);
}

/* A step coprime with the catalog size, so `day * step % size` walks every
   entry before it repeats one, whatever the size happens to be. */
function dayStep(size, salt) {
  if (size <= 1) return 1;
  let step = 1 + (salt % 9);
  while (dayGcd(step, size) !== 1) {
    step += 1;
    if (step > size + 1) return 1;
  }
  return step;
}

const dayIndex = (day, size, salt) =>
  (size <= 0 ? 0 : (day * dayStep(size, salt) + salt) % size);

/* Milliseconds until the next local midnight, plus a second of slack. Asked of
   the Date object rather than by adding 24 hours, so the night the clocks
   change is not an hour early or an hour late. */
function untilLocalMidnight(now) {
  const next = new Date(now.getTime());
  next.setHours(24, 0, 1, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}
/* --- end daily rotation ------------------------------------------------- */

/* --- daily store: pure, executed by tools/check_daily.py ----------------
   Completion lives beside the date it belongs to and is never cleared, so
   yesterday's record survives and "today" simply has no entries yet. Keyed on
   the content id rather than the position, so extending the catalog cannot
   move a tick onto a different word. */
const DailyStore = {
  KEY: 'fluentify.daily.v1',
  read() {
    try {
      const raw = localStorage.getItem(this.KEY);
      const state = raw ? JSON.parse(raw) : null;
      const days = state && state.days && typeof state.days === 'object'
        ? state.days : {};
      const clean = {};
      Object.keys(days).forEach((k) => {
        if (Array.isArray(days[k])) clean[k] = days[k].filter((x) => typeof x === 'string');
      });
      return {days: clean};
    } catch (e) {
      return {days: {}};   // a corrupt record must not take the panel down
    }
  },
  write(state) {
    try { localStorage.setItem(this.KEY, JSON.stringify({days: state.days})); }
    catch (e) { /* private mode, full disk: the tick just does not persist */ }
  },
  isDone(state, date, id) {
    return !!(state.days[date] || []).includes(id);
  },
  setDone(state, date, id, done) {
    const list = (state.days[date] = state.days[date] || []);
    const at = list.indexOf(id);
    if (done && at === -1) list.push(id);
    if (!done && at !== -1) list.splice(at, 1);
    if (!list.length) delete state.days[date];
    return state;
  },
  /* Counted against the ids on screen, so an id left over from an older
     catalog can never make a card look finished or the day look complete. */
  count(state, date, ids) {
    return ids.filter((id) => this.isDone(state, date, id)).length;
  },

};
/* --- end daily store ---------------------------------------------------- */

/* --- essay: one paragraph of real writing, marked by a rubric -----------
   Two places ask a learner to write: the Friday review, where the paragraph
   has to use the words that week actually taught, and every level of the
   learning path, where it has a task of its own. Both are marked here, by one
   rubric and one way of counting, because a learner should never be told two
   different things about what a paragraph is.

   What this can do: count words, sentences and paragraphs, see which target
   words were really used, and name a handful of slips that are visible in the
   text itself. What it cannot do: hear whether a sentence is natural. It never
   claims to, and the screen calls the result "rubric points", which is what it
   is. Nothing here reads the clock, touches the network or stores anything. */
const Essay = {
  /* The weekly paragraph: short, and it has to use three of the week's words.
     Six targets is enough to choose from without turning the card into a list. */
  WEEK: {minWords: 40, minSentences: 3, need: 3, cap: 6},

  /* One task per level. The length rises with the level, and so does the
     thinking the prompt asks for: describe a day at Pre-A1, defend a position
     at C1. Every target is a word or a phrase the level's own course teaches,
     so the essay is the place the course's vocabulary has to come back out. */
  LEVELS: {
    PRE: {
      title_en: 'My day', title_fa: 'روز من',
      prompt_en: 'Write a short paragraph about your day. Say what you did, who you were with, and how you felt.',
      prompt_fa: 'یک بند کوتاه دربارهٔ روزت بنویس: چه کار کردی، با چه کسی بودی و چه حسی داشتی.',
      hints_en: ['Three short sentences are enough.', 'Start with "I" and keep the verbs simple.'],
      hints_fa: ['سه جملهٔ کوتاه کافی است.', 'با «I» شروع کن و فعل‌ها را ساده نگه دار.'],
      targets: [
        {en: 'happy', fa: 'خوشحال'}, {en: 'family', fa: 'خانواده'},
        {en: 'eat', fa: 'خوردن'}, {en: 'home', fa: 'خانه'},
        {en: 'play', fa: 'بازی کردن'}, {en: 'friend', fa: 'دوست'},
      ],
      minWords: 25, minSentences: 3, need: 3,
    },
    A1: {
      title_en: 'My week', title_fa: 'هفتهٔ من',
      prompt_en: 'Write about your week. What do you usually do, and what was different this week?',
      prompt_fa: 'دربارهٔ هفته‌ات بنویس: معمولاً چه کار می‌کنی و این هفته چه چیزی متفاوت بود؟',
      hints_en: ['Use the present simple for habits.', 'One sentence about a day you liked.'],
      hints_fa: ['برای عادت‌ها از حال ساده استفاده کن.', 'یک جمله دربارهٔ روزی که دوست داشتی بنویس.'],
      targets: [
        {en: 'every day', fa: 'هر روز'}, {en: 'usually', fa: 'معمولاً'},
        {en: 'friend', fa: 'دوست'}, {en: 'favourite', fa: 'محبوب'},
        {en: 'study', fa: 'درس خواندن'}, {en: 'together', fa: 'با هم'},
      ],
      minWords: 40, minSentences: 4, need: 3,
    },
    A2: {
      title_en: 'A place I know', title_fa: 'جایی که می‌شناسم',
      prompt_en: 'Describe a place you know well. Where is it, what does it look like, and why do you go there?',
      prompt_fa: 'جایی را که خوب می‌شناسی توصیف کن: کجاست، چه شکلی است و چرا به آنجا می‌روی؟',
      hints_en: ['Give one reason with "because".', 'Say what is near it.'],
      hints_fa: ['یک دلیل با «because» بیاور.', 'بگو چه چیزی نزدیک آن است.'],
      targets: [
        {en: 'although', fa: 'هرچند'}, {en: 'because', fa: 'چون'},
        {en: 'journey', fa: 'سفر'}, {en: 'interesting', fa: 'جالب'},
        {en: 'visit', fa: 'دیدن کردن'}, {en: 'near', fa: 'نزدیک'},
      ],
      minWords: 60, minSentences: 4, need: 3,
    },
    B1: {
      title_en: 'A decision that mattered', title_fa: 'تصمیمی که مهم بود',
      prompt_en: 'Write about a decision you made. What were the choices, what did you decide, and what changed afterwards?',
      prompt_fa: 'دربارهٔ تصمیمی که گرفتی بنویس: گزینه‌ها چه بودند، چه تصمیمی گرفتی و بعدش چه تغییر کرد؟',
      hints_en: ['Use "although" or "however" to show the other side.', 'End with what you learned.'],
      hints_fa: ['برای نشان‌دادن طرف دیگر از «although» یا «however» استفاده کن.', 'در پایان بگو چه یاد گرفتی.'],
      targets: [
        {en: 'although', fa: 'هرچند'}, {en: 'however', fa: 'با این حال'},
        {en: 'decision', fa: 'تصمیم'}, {en: 'experience', fa: 'تجربه'},
        {en: 'improve', fa: 'بهتر شدن'}, {en: 'responsible', fa: 'مسئول'},
      ],
      minWords: 80, minSentences: 5, need: 3,
    },
    B2: {
      title_en: 'A problem in my city', title_fa: 'یک مشکل در شهر من',
      prompt_en: 'Describe one problem in your city. What causes it, who is affected, and what would you do about it?',
      prompt_fa: 'یک مشکل در شهرت را توصیف کن: علتش چیست، چه کسانی آسیب می‌بینند و تو چه می‌کردی؟',
      hints_en: ['Name a cause and a result.', 'Offer one concrete solution.'],
      hints_fa: ['یک علت و یک نتیجه را نام ببر.', 'یک راه‌حل مشخص پیشنهاد بده.'],
      targets: [
        {en: 'however', fa: 'با این حال'}, {en: 'therefore', fa: 'بنابراین'},
        {en: 'solution', fa: 'راه‌حل'}, {en: 'benefit', fa: 'سود'},
        {en: 'community', fa: 'جامعه'}, {en: 'significant', fa: 'چشمگیر'},
      ],
      minWords: 100, minSentences: 5, need: 3,
    },
    C1: {
      title_en: 'One side of a debate', title_fa: 'یک طرف یک بحث',
      prompt_en: 'Take one side of a question people disagree about. Argue for it, answer the strongest objection, and say what would change your mind.',
      prompt_fa: 'یک طرف پرسشی را که مردم درباره‌اش اختلاف دارند بگیر. از آن دفاع کن، قوی‌ترین مخالفت را پاسخ بده و بگو چه چیزی نظرت را عوض می‌کند.',
      hints_en: ['Concede one point before you answer it.', 'Keep the register formal throughout.'],
      hints_fa: ['پیش از پاسخ، یک نکته را بپذیر.', 'لحن را در تمام متن رسمی نگه دار.'],
      targets: [
        {en: 'nevertheless', fa: 'با این وجود'}, {en: 'consequently', fa: 'در نتیجه'},
        {en: 'evidence', fa: 'شواهد'}, {en: 'perspective', fa: 'دیدگاه'},
        {en: 'substantial', fa: 'قابل‌توجه'}, {en: 'arguably', fa: 'به‌احتمال زیاد'},
      ],
      minWords: 120, minSentences: 6, need: 3,
    },
    C2: {
      title_en: 'An idea I changed my mind about', title_fa: 'اندیشه‌ای که نظرم را عوض کرد',
      prompt_en: 'Describe a belief you used to hold and no longer do. What convinced you, what is left of it, and what does that say about how you decide?',
      prompt_fa: 'باورى را که قبلاً داشتی و دیگر نداری توصیف کن: چه چیزی متقاعدت کرد، چه چیزی از آن مانده و این دربارهٔ شیوهٔ تصمیم‌گیری‌ات چه می‌گوید؟',
      hints_en: ['Distinguish what changed from what survived.', 'Qualify at least one claim.'],
      hints_fa: ['آنچه عوض شد را از آنچه ماند جدا کن.', 'دست‌کم یک ادعا را مشروط بیان کن.'],
      targets: [
        {en: 'arguably', fa: 'به‌احتمال زیاد'}, {en: 'compelling', fa: 'متقاعدکننده'},
        {en: 'nuance', fa: 'تفاوت ظریف'}, {en: 'implication', fa: 'پیامد'},
        {en: 'notwithstanding', fa: 'با وجود'}, {en: 'refine', fa: 'پیراستن'},
      ],
      minWords: 140, minSentences: 6, need: 3,
    },
  },

  /* The slips that can be seen without understanding the sentence. A list of
     eight is not a grammar checker; it is the handful of mistakes that are
     visible in the letters, and the screen says so. */
  SLIPS: [
    [/\b(he|she|it)\s+don'?t\b/i, "he/she/it with don't"],
    [/\b(i|you|we|they)\s+doesn'?t\b/i, "doesn't after a plural subject"],
    [/\b(i|you|we|they)\s+(is|was)\b/i, 'is/was after a plural subject'],
    [/\b(he|she|it)\s+(are|were)\b/i, 'are/were after a singular subject'],
    [/\ba\s+(?!(user|university|useful|usual|one|euro))[aeiou]\w*/i, 'a before a vowel'],
    [/\ban\s+(?!(hour|honest|honor|heir))[^aeiou\s]\w*/i, 'an before a consonant'],
    [/\bmore\s+\w+er\b/i, 'double comparative'],
    [/\bmost\s+\w+est\b/i, 'double superlative'],
  ],

  words(text) {
    return (String(text == null ? '' : text).match(/[A-Za-z][A-Za-z'’-]*/g) || []).length;
  },
  sentences(text) {
    return String(text == null ? '' : text).split(/[.!?]+/)
      .filter((x) => x.trim().length > 1).length;
  },
  paragraphs(text) {
    return String(text == null ? '' : text).trim().split(/\n\s*\n/)
      .filter((x) => x.trim().length > 1).length;
  },
  slips(text) {
    const t = String(text == null ? '' : text).trim();
    if (!t) return ['nothing written yet'];
    const out = [];
    if (/^[a-z]/.test(t)) out.push('the first word is not capitalised');
    if (!/[.!?]\s*$/.test(t)) out.push('no full stop at the end');
    if (/(^|\s)i(\s|$|[,.])/.test(t)) out.push('"i" in lower case');
    if (/ {2,}/.test(t)) out.push('double spaces');
    if (/\s+[,.!?;:]/.test(t)) out.push('a space before punctuation');
    this.SLIPS.forEach(([re, label]) => { if (re.test(t)) out.push(label); });
    return out;
  },

  /* A target counts only when it is there as a whole word or a whole phrase:
     "art" inside "start" is not the word "art", and "every day" split across
     two lines still is the phrase. */
  has(text, target) {
    const clean = (x) => ' ' + String(x == null ? '' : x).toLowerCase()
      .replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    const want = clean(target);
    return want.length > 2 && clean(text).indexOf(want) >= 0;
  },

  spec(level) {
    const id = String(level == null ? '' : level).toUpperCase();
    const row = this.LEVELS[id];
    return row ? Object.assign({level: id}, row) : null;
  },

  /* The week's own paper: the paragraph has to use three of the words the
     learner ticked off, and the longest targets are the ones shown, because a
     phrase is harder to place than a single word and deserves the practice. */
  forWeek(items, cat) {
    const rows = (cat && cat.words) || [];
    const exprs = (cat && cat.expressions) || [];
    const targets = [];
    const seen = new Set();
    (items || []).forEach((item) => {
      const pool = item.kind === 'expression' ? exprs : rows;
      const row = pool.find((r) => r && r.id === item.id);
      const en = row && row.en ? String(row.en) : '';
      if (!en || seen.has(en.toLowerCase())) return;
      seen.add(en.toLowerCase());
      targets.push({en: en, fa: (row && row.fa) || '', kind: item.kind || 'word'});
    });
    targets.sort((a, b) => b.en.length - a.en.length || a.en.localeCompare(b.en));
    const cut = targets.slice(0, this.WEEK.cap);
    return {
      kind: 'week',
      title_en: 'Your week in a paragraph', title_fa: 'هفتهٔ تو در یک بند',
      prompt_en: 'Write one paragraph about your week, using at least ' +
        Math.min(this.WEEK.need, cut.length) + ' of the words you learned. ' +
        'Say what happened, and use the words in a sentence of their own.',
      prompt_fa: 'یک بند دربارهٔ هفته‌ات بنویس و دست‌کم ' +
        Math.min(this.WEEK.need, cut.length) + ' واژه از واژه‌هایی را که یاد گرفتی به کار ببر. ' +
        'بگو چه شد و هر واژه را در جملهٔ خودش بیاور.',
      hints_en: ['Three to five sentences is a paragraph.', 'Do not list the words: put them in sentences.'],
      hints_fa: ['سه تا پنج جمله یک بند است.', 'واژه‌ها را فهرست نکن؛ در جمله به کارشان ببر.'],
      targets: cut,
      minWords: this.WEEK.minWords,
      minSentences: this.WEEK.minSentences,
      need: Math.min(this.WEEK.need, cut.length),
    };
  },

  /* The rubric. Four of the five points are requirements; accuracy is advice,
     never a gate, because the app cannot honestly judge a sentence it does not
     understand - and a learner who has written the paragraph has done the work
     the exercise asked for. */
  mark(text, spec) {
    const body = String(text == null ? '' : text);
    const words = this.words(body);
    const sentences = this.sentences(body);
    const paragraphs = this.paragraphs(body);
    const targets = (spec && spec.targets) || [];
    const used = targets.filter((t) => this.has(body, t.en)).map((t) => t.en);
    const missing = targets.filter((t) => !this.has(body, t.en)).map((t) => t.en);
    const slips = this.slips(body);
    const need = Math.max(1, Math.min(Number(spec && spec.need) || 1, targets.length || 1));
    const parts = [
      {id: 'length', ok: words >= (spec.minWords || 0),
       note: words + '/' + (spec.minWords || 0) + ' words'},
      {id: 'paragraph', ok: paragraphs >= 1, note: paragraphs + ' paragraph' + (paragraphs === 1 ? '' : 's')},
      {id: 'sentences', ok: sentences >= (spec.minSentences || 0),
       note: sentences + '/' + (spec.minSentences || 0) + ' sentences'},
      {id: 'vocabulary', ok: targets.length ? used.length >= need : true,
       note: targets.length ? used.length + '/' + need + ' target words' : 'no target words'},
      {id: 'accuracy', ok: words > 0 && slips.length <= 2,
       note: words ? (slips.length ? slips[0] : 'no slips found') : 'nothing to check'},
    ];
    const points = parts.filter((x) => x.ok).length;
    return {
      words: words, sentences: sentences, paragraphs: paragraphs,
      used: used, missing: missing, slips: slips, parts: parts,
      points: points, total: parts.length,
      percent: Math.round((points / parts.length) * 100),
      passed: parts.filter((x) => x.id !== 'accuracy').every((x) => x.ok),
    };
  },
};
/* --- end essay ---------------------------------------------------------- */

/* --- weekly quiz: pure, executed by tools/check_weekly.py ---------------
   The quiz reviews what the learner actually ticked off in the last seven
   days, so its only content source is the daily store. Everything in here is
   arithmetic over that record and the daily catalog: no clock of its own, no
   network, no randomness that is not seeded by the period - the same week and
   the same ticks must always give the same paper, or a refresh would rewrite
   the questions under the reader.

   The week here is the Iranian one, Friday to Thursday, and the clock is
   Tehran's rather than the device's: this is an app for Iranian learners, and
   a quiz that opens at a different hour in Dubai than in Tehran is a quiz two
   people cannot talk about. Iran has had no daylight saving since 2022, so
   the offset is a constant 3:30, not a table.

   The paper is offered on Friday from 09:00 Tehran (05:30 UTC) until midnight
   (20:30 UTC): the Friday morning after the week's learning, which is the
   weekend morning people actually have. What it asks is the seven days that
   ended on Thursday - the Friday-to-Thursday week that just closed - so a
   word met on Friday is not asked on that same Friday but on the next one.
   One paper per Friday, frozen when built, so reopening cannot redraw it. */
/* A word from the catalog is put into a regular expression to find the
   sentence it belongs in, so its own punctuation must not become a pattern. */
const weeklyEscapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const WeeklyQuiz = {
  KEY: 'fluentify.weekly.quiz.v1',
  MIN_ITEMS: 5,
  MAX_QUESTIONS: 10,
  WINDOW: 7,
  KEEP: 12,
  /* Tehran is UTC+3:30 all year. Written as hours so the shift is one number:
     9:00 in Tehran is 5:30 UTC and midnight is 20:30 UTC. */
  TZ_HOURS: 3.5,
  OPEN_HOUR: 9,
  FRIDAY: 5,
  /* A word can be asked three ways; an expression is a whole sentence, so it
     is asked what it means and when it fits rather than with a blank in it. */
  TYPES: {
    word: ['meaning', 'reverse', 'cloze'],
    expression: ['situation', 'meaning'],
  },

  pad(n) { return String(n).padStart(2, '0'); },

  /* The device's local calendar date as YYYY-MM-DD, the same shape the daily
     store is keyed on. Not toISOString(), which answers with yesterday's date
     all morning east of Greenwich. */
  keyOf(date) {
    return date.getFullYear() + '-' + this.pad(date.getMonth() + 1) + '-' +
      this.pad(date.getDate());
  },

  /* A date key back to the local midnight it names. */
  dateOf(key) {
    const p = String(key).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  },

  addDays(key, n) {
    const d = this.dateOf(key);
    return this.keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  },

  /* The device's clock, moved to Tehran. Every getter below reads this the way
     it would read a local date, so the calendar arithmetic never has to know
     which zone the phone is in. */
  tehran(now) { return new Date(now.getTime() + this.TZ_HOURS * 3600000); },

  /* Today's date in Tehran, which is the date the week and the quiz key on.
     Read through the UTC fields of the shifted date: the shift already put the
     wall clock in the hours, so reading the *local* hours as well would add the
     device's offset a second time - which on a Tehran phone is a quiz that
     opens three and a half hours early. */
  tehranKey(now) {
    const t = this.tehran(now);
    return t.getUTCFullYear() + '-' + this.pad(t.getUTCMonth() + 1) + '-' +
      this.pad(t.getUTCDate());
  },

  weekday(key) {
    const p = String(key).split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  },

  /* The most recent Friday, today included: the identity of one quiz. It stays
     the same all week, so a paper opened on Friday evening and looked at again
     on Monday is still the same paper - the card is simply not offered after
     the Friday. */
  periodStart(now) {
    const key = this.tehranKey(now);
    return this.addDays(key, -(((this.weekday(key) - this.FRIDAY) + 7) % 7));
  },

  /* The seven dates the paper is drawn from: the week that ended on the
     Thursday before this Friday. That is the Friday-to-Thursday week Iranian
     learners just finished, and it is why a word met on the quiz Friday waits
     for the next quiz instead of being asked the same morning. */
  contentWindow(period) {
    const out = [];
    for (let i = this.WINDOW; i >= 1; i -= 1) out.push(this.addDays(period, -i));
    return out;
  },

  /* Offered on Friday only, from 09:00 Tehran until midnight. Before nine the
     week is not over for anyone who is still asleep; after midnight the day
     has turned and the next paper is the one that matters. */
  isOpen(now) {
    const t = this.tehran(now);
    return t.getUTCDay() === this.FRIDAY && t.getUTCHours() >= this.OPEN_HOUR;
  },

  /* When the card next becomes available, as a Date in the device's clock. The
     page uses it to set one timer instead of polling, so the card appears in
     the window it belongs to without a reload. */
  opensAt(now) {
    const t = this.tehran(now);
    const key = this.tehranKey(now);
    let at;
    if (t.getUTCDay() === this.FRIDAY && t.getUTCHours() < this.OPEN_HOUR) {
      at = key;
    } else {
      at = this.addDays(key, (this.FRIDAY - this.weekday(key) + 7) % 7 || 7);
    }
    const p = at.split('-').map(Number);
    const wall = Date.UTC(p[0], p[1] - 1, p[2], this.OPEN_HOUR, 0, 0);
    return new Date(wall - this.TZ_HOURS * 3600000);
  },

  /* The kind of a daily-store id: w001 is a word, e001 an expression, c001 a
     conversation. A conversation is not quizzed, so it drops out here. */
  kindOf(id) {
    const s = String(id || '');
    if (/^w\d+$/.test(s)) return 'word';
    if (/^e\d+$/.test(s)) return 'expression';
    return null;
  },

  /* Every distinct item ticked off inside the week, oldest first. The daily
     store is keyed by date, so this is also the only place the days are read:
     a tick outside the week is a tick from last month and is not reviewed. */
  eligible(days, now) {
    const out = [];
    const seen = new Set();
    const store = days && typeof days === 'object' ? days : {};
    this.contentWindow(this.periodStart(now)).forEach((day) => {
      const list = Array.isArray(store[day]) ? store[day] : [];
      list.forEach((id) => {
        const kind = this.kindOf(id);
        if (!kind || seen.has(id)) return;
        seen.add(id);
        out.push({id: id, kind: kind, day: day});
      });
    });
    return out;
  },

  /* FNV-1a: the seed for one period, so the paper is a function of the week
     and its items and of nothing else. */
  hash(text) {
    let h = 2166136261;
    const s = String(text);
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  },

  /* mulberry32, seeded: small, deterministic, and good enough to shuffle ten
     options without looking like a pattern. */
  rand(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  shuffle(list, rand) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const t = out[i];
      out[i] = out[j];
      out[j] = t;
    }
    return out;
  },

  rows(cat, kind) {
    const rows = (cat || {})[kind === 'word' ? 'words' : 'expressions'];
    return Array.isArray(rows) ? rows : [];
  },

  find(cat, kind, id) {
    return this.rows(cat, kind).find((r) => r && r.id === id) || null;
  },

  /* The answer plus up to three wrong ones drawn from the same kind, all
     distinct: two options that both read as right would make the question
     unanswerable, and the key is the item's own translation, never invented. */
  options(answer, others, rand) {
    if (!answer) return null;
    const texts = [answer];
    const seen = new Set(texts);
    this.shuffle(others, rand).forEach((t) => {
      if (texts.length >= 4) return;
      if (typeof t !== 'string' || !t.trim() || seen.has(t)) return;
      seen.add(t);
      texts.push(t);
    });
    if (texts.length < 3) return null;
    const order = this.shuffle(texts, rand);
    return {options: order, answer: order.indexOf(answer)};
  },

  /* One question, or null when the entry cannot carry this format - a word
     with no example sentence cannot be asked with a blank in it. */
  make(cat, item, type, rand) {
    const row = this.find(cat, item.kind, item.id);
    if (!row) return null;
    const others = this.rows(cat, item.kind).filter((r) => r && r.id !== row.id);
    const word = item.kind === 'word';
    const fa = (t) => String(t || '');

    if (type === 'meaning') {
      const answer = row.fa;
      if (!answer) return null;
      const set = this.options(answer, others.map((r) => r.fa), rand);
      if (!set) return null;
      return {
        id: row.id + ':meaning',
        item: row.id,
        kind: item.kind,
        type: 'meaning',
        prompt: {
          en: 'What does \u201c' + row.en + '\u201d mean?',
          fa: '\u00ab' + row.en + '\u00bb چه معنایی دارد؟',
        },
        options: set.options,
        answer: set.answer,
        detail: {
          en: row.en + ' \u2014 ' + fa(row.fa) +
            (row.def && row.def.en ? '. ' + row.def.en : ''),
          fa: fa(row.fa) + (row.def && row.def.fa ? ' \u2014 ' + row.def.fa : ''),
        },
      };
    }

    if (type === 'reverse') {
      if (!row.en || !row.fa) return null;
      const set = this.options(row.en, others.map((r) => r.en), rand);
      if (!set) return null;
      return {
        id: row.id + ':reverse',
        item: row.id,
        kind: item.kind,
        type: 'reverse',
        prompt: {
          en: 'Which word means \u201c' + row.fa + '\u201d?',
          fa: '\u00ab' + row.fa + '\u00bb کدام واژه است؟',
        },
        options: set.options,
        answer: set.answer,
        detail: {
          en: row.en + ' \u2014 ' + row.fa,
          fa: row.fa + ' \u2014 ' + row.en,
        },
      };
    }

    if (type === 'cloze') {
      const examples = word ? (row.examples || []) : [];
      const example = examples.find((ex) => ex && typeof ex.en === 'string' &&
        new RegExp('(^|[^A-Za-z])' + weeklyEscapeRe(row.en) + '([^A-Za-z]|$)', 'i')
          .test(ex.en));
      if (!example) return null;
      const re = new RegExp('(^|[^A-Za-z])(' + weeklyEscapeRe(row.en) + ')([^A-Za-z]|$)', 'i');
      const blank = example.en.replace(re, (m, a, b, c) => a + '____' + c);
      const set = this.options(row.en, others.map((r) => r.en), rand);
      if (!set) return null;
      return {
        id: row.id + ':cloze',
        item: row.id,
        kind: item.kind,
        type: 'cloze',
        prompt: {
          en: 'Choose the word that fills the gap: ' + blank,
          fa: 'واژه‌ای که جای خالی را پر می‌کند انتخاب کن: ' + blank,
        },
        options: set.options,
        answer: set.answer,
        detail: {
          en: example.en + ' (' + row.en + ' \u2014 ' + row.fa + ')',
          fa: (example.fa || '') + ' (' + row.en + ' \u2014 ' + row.fa + ')',
        },
      };
    }

    if (type === 'situation') {
      const when = row.when && row.when.en ? row.when.en : '';
      if (!when || !row.en) return null;
      const set = this.options(row.en, others.map((r) => r.en), rand);
      if (!set) return null;
      return {
        id: row.id + ':situation',
        item: row.id,
        kind: item.kind,
        type: 'situation',
        prompt: {
          en: 'Which expression fits? ' + when,
          fa: 'کدام عبارت مناسب است؟ ' + ((row.when && row.when.fa) || ''),
        },
        options: set.options,
        answer: set.answer,
        detail: {
          en: row.en + ' \u2014 ' + fa(row.fa),
          fa: fa(row.fa),
        },
      };
    }

    return null;
  },

  /* The paper for one period: at most ten items, words and expressions taken
     in turn so one kind cannot crowd the other out, each item asked once, and
     the format rotated so ten questions are not ten of the same shape. */
  build(cat, items, period, todayKey) {
    /* Sorted before anything else: the paper is a function of the set of
       items, not of the order the store happened to hand them over, so a
       record rewritten from a different path cannot reword the week. */
    const list = Array.isArray(items)
      ? items.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      : [];
    if (list.length < this.MIN_ITEMS) return null;

    const seed = this.hash(period + '|' +
      list.map((i) => i.id).sort().join(','));
    const rand = this.rand(seed);

    let words = this.shuffle(list.filter((i) => i.kind === 'word'), rand);
    let exprs = this.shuffle(list.filter((i) => i.kind === 'expression'), rand);
    const order = [];
    while (words.length || exprs.length) {
      const tail = order.slice(-2);
      let pick;
      if (words.length && exprs.length) {
        const stuck = tail.length === 2 && tail[0].kind === tail[1].kind;
        if (stuck && tail[0].kind === 'word') pick = exprs.shift();
        else if (stuck) pick = words.shift();
        else pick = words.length >= exprs.length ? words.shift() : exprs.shift();
      } else {
        pick = words.length ? words.shift() : exprs.shift();
      }
      order.push(pick);
    }

    const chosen = order.slice(0, this.MAX_QUESTIONS);
    const questions = [];
    chosen.forEach((item, n) => {
      const types = this.TYPES[item.kind] || [];
      for (let k = 0; k < types.length; k += 1) {
        const type = types[(n + k) % types.length];
        const q = this.make(cat, item, type, rand);
        if (q) { questions.push(q); break; }
      }
    });
    if (questions.length < this.MIN_ITEMS) return null;

    return {
      period: period,
      made: todayKey,
      items: chosen.map((i) => ({id: i.id, kind: i.kind, day: i.day})),
      questions: questions,
    };
  },

  /* Every answer checked against the key, never against the reader's own
     memory of what they chose. */
  grade(quiz, answers) {
    const qs = (quiz && quiz.questions) || [];
    const picked = answers && typeof answers === 'object' ? answers : {};
    const missed = [];
    let right = 0;
    qs.forEach((q, i) => {
      const pick = picked[i] != null ? Number(picked[i]) : null;
      if (pick != null && pick === q.answer) right += 1;
      else missed.push(i);
    });
    return {total: qs.length, right: right, missed: missed,
            percent: qs.length ? Math.round((right / qs.length) * 100) : 0};
  },

  /* ---- the record of the periods ------------------------------------- */

  read() {
    try {
      const raw = localStorage.getItem(this.KEY);
      const state = raw ? JSON.parse(raw) : null;
      const periods = state && state.periods && typeof state.periods === 'object'
        ? state.periods : {};
      const clean = {};
      Object.keys(periods).forEach((k) => {
        const p = periods[k];
        if (!p || typeof p !== 'object') return;
        const status = ['available', 'started', 'completed', 'skipped'].includes(p.status)
          ? p.status : 'available';
        const essay = p.essay && typeof p.essay.text === 'string' ? p.essay : null;
        clean[k] = {
          status: status,
          quiz: p.quiz && Array.isArray(p.quiz.questions) ? p.quiz : null,
          answers: p.answers && typeof p.answers === 'object' ? p.answers : {},
          result: p.result && typeof p.result === 'object' ? p.result : null,
          /* the paragraph is part of the week's work, so it is part of the
             week's record: text, when, and the mark it earned */
          essay: essay ? {
            text: essay.text.slice(0, 4000),
            at: typeof essay.at === 'string' ? essay.at : '',
            words: Number(essay.words) || 0,
            percent: Number(essay.percent) || 0,
            passed: !!essay.passed,
            used: Array.isArray(essay.used) ? essay.used.slice(0, 12).map(String) : [],
          } : null,
          cursor: typeof p.cursor === 'number' && p.cursor >= 0 ? p.cursor : 0,
          at: typeof p.at === 'string' ? p.at : '',
        };
      });
      return {periods: clean};
    } catch (e) {
      return {periods: {}};      // a corrupt record must not take the page down
    }
  },

  write(state) {
    const periods = (state && state.periods) || {};
    const kept = {};
    Object.keys(periods).sort().reverse().slice(0, this.KEEP)
      .forEach((k) => { kept[k] = periods[k]; });
    try {
      localStorage.setItem(this.KEY, JSON.stringify({periods: kept}));
    } catch (e) { /* private mode or a full disk: the paper still plays */ }
    return {periods: kept};
  },

  record(state, period) {
    return (state.periods && state.periods[period]) || null;
  },

  isSkipped(state, period) {
    const rec = this.record(state, period);
    return !!rec && rec.status === 'skipped';
  },

  /* One way: there is no argument that takes a learner back out of a
     finished week, because the paper is over and its score is history. */
  setSkipped(state, period) {
    state.periods = state.periods || {};
    state.periods[period] = {
      status: 'skipped', quiz: null, answers: {}, result: null,
      at: this.keyOf(new Date()),
    };
    return state;
  },

  setStarted(state, period, quiz) {
    state.periods = state.periods || {};
    const prev = state.periods[period] || {};
    state.periods[period] = {
      status: 'started', quiz: quiz || prev.quiz || null,
      answers: prev.answers || {}, result: prev.result || null,
      essay: prev.essay || null,
      at: prev.at || this.keyOf(new Date()),
    };
    return state;
  },

  /* A finished week carries the paragraph it was finished with. The essay is
     required, so setCompleted without one is a bug rather than a week that
     happened not to write: the mark is recomputed from the text on the way in,
     which is the only place both are known together. */
  setCompleted(state, period, quiz, answers, result, essay) {
    state.periods = state.periods || {};
    const text = essay && typeof essay.text === 'string' ? essay.text : '';
    state.periods[period] = {
      status: 'completed', quiz: quiz, answers: answers || {},
      result: result,
      essay: text ? {
        text: text.slice(0, 4000),
        at: this.keyOf(new Date()),
        words: Essay.words(text),
        percent: Number(essay.percent) || 0,
        passed: !!essay.passed,
        used: Array.isArray(essay.used) ? essay.used.slice(0, 12) : [],
      } : null,
      at: this.keyOf(new Date()),
    };
    return state;
  },

  /* Draft text, kept while the learner is still writing: a reload in the middle
     of a paragraph must not delete it. Only the text and the day are stored. */
  setDraft(state, period, text) {
    state.periods = state.periods || {};
    const prev = state.periods[period];
    if (!prev) return state;
    const body = String(text == null ? '' : text).slice(0, 4000);
    prev.essay = body ? {
      text: body, at: this.keyOf(new Date()), words: Essay.words(body),
      percent: 0, passed: false, used: [],
    } : null;
    return state;
  },
};
/* --- end weekly quiz ---------------------------------------------------- */

/* --- the mastery ledger moved ----------------------------------
   The spaced-repetition schedule that used to live here is TypeScript now:
   web/app/src/review/mastery.ts, installed as window.Mastery by the app
   bundle before this page's own modules run their first graded answer.
   The stored record (fluentify.mastery.v1) and every rule are unchanged.
   --- end mastery --------------------------------------------------- */

/* --- error log: pure, executed by tools/check_errors.py -----------------
   The app already diagnoses mistakes and then throws the diagnosis away: a
   level-check item knows its subskill, the weekly quiz knows which word it
   asked, a drill knows which partner it wanted - and each one shows a line and
   forgets it. This is the smallest structure that lets those diagnoses add up:
   an event per miss (class, item, day) and the card itself so the drill can ask
   it again without a second copy of the content.

   Nothing here scores the learner. It counts what the app has already been
   told, ranks it, and hands the same questions back. */
const ErrorLog = {
  KEY: 'fluentify.errors.v1',
  EVENTS: 400,
  CARDS: 80,

  read() {
    try {
      const raw = localStorage.getItem(this.KEY);
      const s = raw ? JSON.parse(raw) : null;
      const events = Array.isArray(s && s.events) ? s.events : [];
      const cardsIn = s && s.cards && typeof s.cards === 'object' ? s.cards : {};
      const events_ = [], cards = {};
      events.forEach((e) => {
        if (!e || typeof e !== 'object' || typeof e.c !== 'string') return;
        events_.push({c: e.c, e: typeof e.e === 'string' ? e.e : '',
                      f: typeof e.f === 'string' ? e.f : '',
                      d: typeof e.d === 'string' ? e.d : ''});
      });
      Object.keys(cardsIn).forEach((k) => {
        const c = cardsIn[k];
        if (!c || typeof c !== 'object' || !c.prompt) return;
        cards[k] = {
          id: typeof c.id === 'string' ? c.id : k,
          c: typeof c.c === 'string' ? c.c : '',
          kind: c.kind === 'type' ? 'type' : 'choice',
          prompt: {en: String((c.prompt || {}).en || ''),
                   fa: String((c.prompt || {}).fa || '')},
          options: Array.isArray(c.options) ? c.options.filter((o) => typeof o === 'string') : [],
          answer: typeof c.answer === 'string' || typeof c.answer === 'number'
            ? c.answer : 0,
          why: {en: String((c.why || {}).en || ''), fa: String((c.why || {}).fa || '')},
          detail: {en: String((c.detail || {}).en || ''),
                   fa: String((c.detail || {}).fa || '')},
          d: typeof c.d === 'string' ? c.d : '',
          seq: Number(c.seq) || 0,
        };
      });
      return {events: events_.slice(-this.EVENTS), cards: cards,
              seq: Number(s && s.seq) || 0};
    } catch (e) {
      return {events: [], cards: {}, seq: 0};
    }
  },

  write(state) {
    const events = (state.events || []).slice(-this.EVENTS);
    const all = Object.keys(state.cards || {}).map((k) => state.cards[k]);
    /* Newest cards kept: an item answered correctly later is not deleted, it
       just stops being the newest, and the cap keeps the record writable. */
    all.sort((a, b) => (b.seq || 0) - (a.seq || 0));
    const keep = all.slice(0, this.CARDS);
    const cards = {};
    keep.forEach((c) => { cards[c.c + '|' + c.id] = c; });
    const out = {events: events, cards: cards, seq: Number(state.seq) || 0};
    try {
      localStorage.setItem(this.KEY, JSON.stringify(out));
    } catch (e) { /* private mode: the profile just does not grow */ }
    return out;
  },

  /* One miss. A card with the same class and id replaces the older copy, so
     the drill always shows the most recent wording of the same question. */
  note(state, cls, card, today) {
    const key = String((cls && cls.key) || 'other');
    const st = state || {events: [], cards: {}, seq: 0};
    st.events = Array.isArray(st.events) ? st.events : [];
    st.cards = st.cards && typeof st.cards === 'object' ? st.cards : {};
    st.seq = Number(st.seq) || 0;
    st.events.push({c: key, e: (cls && cls.en) || key, f: (cls && cls.fa) || '',
                    d: today || ''});
    if (st.events.length > this.EVENTS) st.events = st.events.slice(-this.EVENTS);
    if (card && card.id) {
      st.seq += 1;
      st.cards[key + '|' + card.id] = {
        id: String(card.id), c: key,
        kind: card.kind === 'type' ? 'type' : 'choice',
        prompt: card.prompt || {en: '', fa: ''},
        options: Array.isArray(card.options) ? card.options : [],
        answer: card.answer, why: card.why || {en: '', fa: ''},
        detail: card.detail || {en: '', fa: ''},
        d: today || '', seq: st.seq,
      };
    }
    return st;
  },

  /* Classes, most frequent first, then most recent. This is the whole profile:
     a count the learner can check against their own memory of the month. */
  rank(state) {
    const events = (state && state.events) || [];
    const seen = {};
    const order = [];
    events.forEach((e) => {
      if (!e || !e.c) return;
      if (!seen[e.c]) {
        seen[e.c] = {key: e.c, en: e.e || e.c, fa: e.f || '', count: 0, last: ''};
        order.push(e.c);
      }
      seen[e.c].count += 1;
      if (!seen[e.c].last || e.d > seen[e.c].last) seen[e.c].last = e.d;
    });
    return order.map((k) => seen[k]).sort((a, b) =>
      b.count - a.count || (a.last < b.last ? 1 : -1));
  },

  /* The questions behind one class, newest first, so "practice this" asks the
     exact items that were missed rather than an invented set. */
  drill(state, key, limit) {
    const cards = (state && state.cards) || {};
    const out = Object.keys(cards)
      .map((k) => cards[k])
      .filter((c) => c && c.c === key && c.prompt && c.prompt.en)
      .sort((a, b) => (b.seq || 0) - (a.seq || 0));
    return out.slice(0, Math.max(1, Number(limit) || 5));
  },

  total(state) { return ((state && state.events) || []).length; },

  clear() {
    try { localStorage.removeItem(this.KEY); } catch (e) { /* private */ }
    return {events: [], cards: {}, seq: 0};
  },
};
/* --- end error log ------------------------------------------------------ */

/* --- say match: pure, executed by tools/check_speech.py -----------------
   Comparing what the app asked the learner to say with what the recogniser
   heard. This is not a phoneme score and must never be shown as one: it is a
   word-level report of which words came back, and a missing word is a real
   signal about intelligibility rather than a grade.

   Order matters, so the alignment is longest-common-subsequence rather than a
   position-by-position zip: a recogniser that drops one word would otherwise
   mark every word after it wrong. */
/* Written out, not compared as strings: "don't" and "do not" are the same
   words, and calling one of them missing would be the app's mistake rather
   than the speaker's. */
const SAY_CONTRACTIONS = {
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not',
  "can't": 'cannot', "won't": 'will not', "isn't": 'is not',
  "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
  "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
  "i'm": 'i am', "i've": 'i have', "i'll": 'i will', "i'd": 'i would',
  "you're": 'you are', "we're": 'we are', "they're": 'they are',
  "it's": 'it is', "that's": 'that is', "there's": 'there is',
  "he's": 'he is', "she's": 'she is', "let's": 'let us',
  "you'll": 'you will', "we'll": 'we will', "they'll": 'they will',
  "you've": 'you have', "we've": 'we have', "they've": 'they have',
};

const SayMatch = {
  clean(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[^a-z0-9'\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter((w) => w)
      .map((w) => SAY_CONTRACTIONS[w] || w)
      .join(' ');
  },

  words(s) { const c = this.clean(s); return c ? c.split(' ') : []; },

  /* The same tolerance the chat drill uses for contractions, applied here so
     "do not" and "don't" are not called a missed word. */
  same(a, b) {
    if (a === b) return true;
    const flat = (w) => w.replace(/'/g, '');
    if (flat(a) === flat(b)) return true;
    return false;
  },

  compare(target, said) {
    const t = this.words(target);
    const s = this.words(said);
    const n = t.length, m = s.length;
    const lcs = [];
    for (let i = 0; i <= n; i += 1) lcs.push(new Array(m + 1).fill(0));
    for (let i = 1; i <= n; i += 1) {
      for (let j = 1; j <= m; j += 1) {
        lcs[i][j] = this.same(t[i - 1], s[j - 1])
          ? lcs[i - 1][j - 1] + 1
          : Math.max(lcs[i - 1][j], lcs[i][j - 1]);
      }
    }
    const hit = new Array(n).fill(false);
    let i = n, j = m;
    while (i > 0 && j > 0) {
      if (this.same(t[i - 1], s[j - 1])) { hit[i - 1] = true; i -= 1; j -= 1; }
      else if (lcs[i - 1][j] >= lcs[i][j - 1]) i -= 1;
      else j -= 1;
    }
    const words = t.map((w, k) => ({w: w, ok: hit[k]}));
    const right = words.filter((x) => x.ok).length;
    const matched = new Set(t.map((w, k) => (hit[k] ? w : null)).filter(Boolean));
    const extra = s.filter((w) => !matched.has(w));
    return {
      total: n, right: right,
      percent: n ? Math.round((right / n) * 100) : 0,
      words: words, missing: words.filter((x) => !x.ok).map((x) => x.w),
      extra: extra, empty: s.length === 0,
    };
  },
};
/* --- end say match ------------------------------------------------------ */

/* --- drills: pure, executed by tools/check_speech.py --------------------
   Two mini-drills over data the app already ships: word partners from
   collocations.json and register from register.json. Seeded, so the same
   day asks the same question and a test can check the answer key. */
const Drills = {
  rand(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  hash(text) {
    let h = 2166136261;
    const s = String(text);
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  },

  shuffle(list, rand) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  },

  pick(list, seed) {
    if (!Array.isArray(list) || !list.length) return null;
    return list[Math.abs(seed) % list.length];
  },

  /* The listening bank is one object - {levels: [...]} - and every reader of
     it has to unwrap the same way. The chat engine writes that unwrap inline
     ((data.listening && data.listening.levels) || data.listening); the practice
     sheet read the file as though it were already the array, so both dictation
     and say-it found no sentences and told the learner the bank was missing.
     One unwrapper, and the tests feed it the real file. */
  levels(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.levels)) return raw.levels;
    return [];
  },

  /* A word partner. The blank is authored, the alternatives are authored -
     grammatical but not English - so the question teaches the difference and
     not merely which string is in a file. */
  collocation(cat, seed) {
    const entries = (cat && Array.isArray(cat.entries) ? cat.entries : [])
      .filter((e) => e && e.blank && e.answer && Array.isArray(e.wrong) && e.wrong.length);
    const e = this.pick(entries, seed);
    if (!e) return null;
    const rand = this.rand(seed + 1);
    const opts = this.shuffle([e.answer].concat(e.wrong.slice(0, 2)), rand);
    return {
      id: 'coll:' + e.id,
      cls: {key: 'collocation', en: 'Word partners', fa: 'هم‌نشینی واژه‌ها'},
      kind: 'choice',
      prompt: {
        en: 'Which word completes it? ' + e.blank,
        fa: 'کدام واژه کامل می‌کند؟ ' + e.blank,
      },
      options: opts,
      answer: opts.indexOf(e.answer),
      why: {
        en: "'" + e.phrase + "' is the pairing English uses.",
        fa: 'در انگلیسی همین ترکیب به کار می‌رود: «' + e.phrase + '».',
      },
      detail: {
        en: e.phrase + ' — ' + (e.fa || '') + (e.example && e.example.en
          ? ' · ' + e.example.en : ''),
        fa: (e.example && e.example.fa) || e.fa || '',
      },
    };
  },

  /* Register: one meaning, three ways to say it. Asking which one is formal is
     the only question here that has one right answer, so it is the one asked. */
  register(cat, seed) {
    const pairs = (cat && Array.isArray(cat.pairs) ? cat.pairs : [])
      .filter((p) => p && p.formal && p.formal.en && p.casual && p.consultative);
    const p = this.pick(pairs, seed);
    if (!p) return null;
    const rand = this.rand(seed + 7);
    const want = p.formal.en;
    const asc = Math.abs(seed) % 2 === 1;
    if (asc) {
      const opts = this.shuffle([p.formal.en, p.consultative.en, p.casual.en], rand);
      return {
        id: 'reg:' + p.id,
        cls: {key: 'register', en: 'Register', fa: 'لحن و رسمیت'},
        kind: 'choice',
        prompt: {
          en: 'Which one would you put in a formal email? ' +
            ((p.meaning || {}).en || ''),
          fa: 'کدام را در یک ایمیل رسمی می‌نویسی؟ ' +
            ((p.meaning || {}).fa || ''),
        },
        options: opts, answer: opts.indexOf(want),
        why: {
          en: 'That is the formal register. The other two are consultative and ' +
            'casual - both correct, both wrong for an email you sign.',
          fa: 'این لحن رسمی است. دو گزینهٔ دیگر نیمه‌رسمی و محاوره‌ای‌اند: هر دو درست‌اند، ' +
            'ولی برای ایمیل رسمی نه.',
        },
        detail: {
          en: p.formal.en + ' · ' + p.consultative.en + ' · ' + p.casual.en,
          fa: ((p.note || {}).fa || p.formal.fa || ''),
        },
      };
    }
    const opts = ['Formal', 'Consultative', 'Casual'];
    return {
      id: 'reg:' + p.id + ':casual',
      cls: {key: 'register', en: 'Register', fa: 'لحن و رسمیت'},
      kind: 'choice',
      prompt: {
        en: 'Which register is this? “' + p.casual.en + '”',
        fa: 'این جمله در چه لحنی است؟ «' + p.casual.en + '»',
      },
      options: opts, answer: 2,
      why: {
        en: 'It is the casual form of: ' + ((p.meaning || {}).en || ''),
        fa: 'این شکل محاوره‌ای «' + ((p.meaning || {}).fa || '') + '» است.',
      },
      detail: {
        en: p.formal.en + ' (formal) · ' + p.consultative.en + ' (consultative) · ' +
          p.casual.en + ' (casual)',
        fa: ((p.note || {}).fa || ''),
      },
    };
  },

};
/* --- end drills --------------------------------------------------------- */

/* Every checked question in the plain-script drills hands one record to the
   shared ExerciseResults door (main-core.js), which posts it to
   /intelligence/exercise-results for Phase 4 weakness detection. */
function recordQuestionResult(item) {
  try {
    if (window.ExerciseResults && typeof window.ExerciseResults.record === 'function') {
      window.ExerciseResults.record(item);
    }
  } catch (e) { /* never break a drill */ }
}

function practiceSkill(clsKey) {
  if (clsKey === 'grammar') return 'grammar';
  if (clsKey === 'dictation') return 'listening';
  if (clsKey === 'speaking') return 'speaking';
  if (clsKey === 'collocation' || clsKey === 'register') return 'vocabulary_usage';
  return 'vocabulary_recognition';
}

/* ============================================================================
 * WEEKLY QUIZ
 * The daily set is what you meet today; this is what you met this week. It
 * draws on nothing but the ticks the daily store already keeps, so there is no
 * second vocabulary list, no second progress record and no network: the paper
 * is frozen into the same record the moment it is built, which is what stops a
 * refresh from drawing a new one and what makes it survive a restart.
 * ==========================================================================*/
const Weekly = (() => {
  const PANEL = 'wqpanel';
  let cat = null;
  let picks = {};
  let view = 'quiz';
  let warned = false;
  let essayText = '';
  let essayNote = '';

  /* The week's review is an adult habit too: it asks about the words and
     expressions taken from Today's English, which Fluentify Kids no longer
     has. With the daily set gone the quiz had nothing left to ask about, and
     a Friday card in a child's conversation is one more thing to read before
     they can play. It is not built, not mounted, not armed and not opened for
     this band. */
  function off() {
    try { return typeof Kids !== 'undefined' && Kids.on(); } catch (e) { return false; }
  }

  function removeCard() {
    const el = document.getElementById('weeklyquiz');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  const body = () => document.getElementById('wqbody');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g,
    (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  /* The week as the page sees it right now: the period, the record already
     kept for it, and the items learned inside the trailing seven days. */
  function snapshot() {
    const now = new Date();
    const state = WeeklyQuiz.read();
    const period = WeeklyQuiz.periodStart(now);
    const days = DailyStore.read().days;
    const items = WeeklyQuiz.eligible(days, now);
    return {now: now, state: state, period: period, items: items,
            rec: WeeklyQuiz.record(state, period)};
  }

  function counts(items) {
    const words = items.filter((i) => i.kind === 'word').length;
    return {words: words, expressions: items.length - words};
  }

  /* ---- the card in the landing page ----------------------------------- */

  function cardHtml(snap) {
    const c = counts(snap.items);
    const rec = snap.rec;
    const status = rec ? rec.status : 'available';
    const enough = snap.items.length >= WeeklyQuiz.MIN_ITEMS;
    const lead = rec && rec.result
      ? 'You scored <b>' + rec.result.right + ' of ' + rec.result.total + '</b> (' +
        rec.result.percent + '%) on this week&rsquo;s review.'
      : 'Ten questions on the words and expressions you learned in the week '
        + 'that ended on Thursday, then one paragraph that uses them. It is '
        + 'offered on Friday and it is optional: skip it and nothing changes.';
    const meta = enough
      ? c.words + ' word' + (c.words === 1 ? '' : 's') + ' · ' +
        c.expressions + ' expression' + (c.expressions === 1 ? '' : 's') +
        ' · up to ' + WeeklyQuiz.MAX_QUESTIONS + ' questions · one paragraph'
      : snap.items.length + ' of ' + WeeklyQuiz.MIN_ITEMS + ' learned this week';
    const actions = !enough
      ? ''
      : status === 'completed'
        ? '<button type="button" class="wqbtn" data-wq="review">See the review' +
          '<bdi class="fa" lang="fa" dir="rtl">مرور پاسخ‌ها</bdi></button>'
        : '<button type="button" class="wqbtn" data-wq="start">' +
          (status === 'started' ? 'Resume the quiz' : 'Start quiz') +
          '<bdi class="fa" lang="fa" dir="rtl">' +
          (status === 'started' ? 'ادامهٔ آزمون' : 'شروع آزمون') + '</bdi></button>' +
          '<button type="button" class="wqbtn ghost" data-wq="skip">Skip' +
          '<bdi class="fa" lang="fa" dir="rtl">رد کردن</bdi></button>';
    const note = !enough
      ? '<p class="wqnote" dir="ltr">Keep learning! Your weekly quiz will be ready ' +
        'once you&rsquo;ve learned enough new words and expressions.</p>' +
        '<p class="wqnote fa" dir="rtl" lang="fa">به یادگیری ادامه بده! آزمون هفتگی ' +
        'وقتی به اندازهٔ کافی واژه و عبارت تازه یاد بگیری آماده می‌شود.</p>'
      : '';
    return '<div class="wqhead">' +
        '<span class="wqico" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
        'stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M4.6 5.6h14.8v12.8H4.6z"/><path d="M8 3.4v4.4M16 3.4v4.4"/>' +
        '<path d="m8.6 13.4 2 2 4.4-4.4"/></svg></span>' +
        '<span class="wqtitle">Weekly quiz<small dir="rtl" lang="fa">آزمون هفتگی</small></span>' +
        '<span class="spacer"></span>' +
        (status === 'completed'
          ? '<span class="wqscore">' + rec.result.right + '/' + rec.result.total + '</span>'
          : '') +
        '</div>' +
      '<p class="wqline" dir="ltr">' + lead + '</p>' +
      '<p class="wqfa" dir="rtl" lang="fa">' +
        (rec && rec.result
          ? 'در مرور این هفته ' + rec.result.right + ' از ' + rec.result.total +
            ' پاسخ درست بود.'
          : 'حداکثر ده پرسش از واژه‌ها و عبارت‌هایی که تا پنجشنبهٔ همین هفته یاد گرفته‌ای. ' +
            'اختیاری است: اگر رد کنی هیچ چیز تغییر نمی‌کند.') + '</p>' +
      '<div class="wqmeta" dir="ltr">' + meta + '</div>' + note +
      (actions ? '<div class="wqacts">' + actions + '</div>' : '');
  }

  function mountWeek() {
    /* The week's review is offered by Home now, not laid over the tutor. */
    removeCard();
    return;
    const chatEl = document.getElementById('chat');
    const old = document.getElementById('weeklyquiz');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!chatEl || !cat) return;
    /* Friday only, from nine in the morning Tehran time. Outside that window
       the card does not exist at all - not grayed out, not counting down: the
       week's review is a Friday morning, and a disabled card sitting in the
       transcript all week is a nag. */
    if (!WeeklyQuiz.isOpen(new Date())) return;
    const snap = snapshot();
    /* A week turned down stays turned down: the card is gone until the next
       period, and no repaint brings it back. */
    if (WeeklyQuiz.isSkipped(WeeklyQuiz.read(), snap.period)) return;
    const node = document.createElement('div');
    node.className = 'wqcard';
    node.id = 'weeklyquiz';
    node.setAttribute('role', 'region');
    node.setAttribute('aria-label', 'Weekly quiz — آزمون هفتگی');
    node.innerHTML = cardHtml(snap);
    chatEl.appendChild(node);
    bindCard(node);
  }

  function bindCard(root) {
    root.querySelectorAll('[data-wq]').forEach((b) => {
      b.addEventListener('click', () => {
        const act = b.dataset.wq;
        if (act === 'skip') skip();
        else if (act === 'review') open('result');
        else open('quiz');
      });
    });
  }

  function skip() {
    const snap = snapshot();
    WeeklyQuiz.write(WeeklyQuiz.setSkipped(snap.state, snap.period));
    mountWeek();
  }

  /* ---- opening the paper ---------------------------------------------- */

  function start() {
    const snap = snapshot();
    if (snap.items.length < WeeklyQuiz.MIN_ITEMS) return null;
    const existing = snap.rec && snap.rec.quiz;
    const quiz = existing || (cat ? WeeklyQuiz.build(cat, snap.items, snap.period,
      WeeklyQuiz.keyOf(snap.now)) : null);
    if (!quiz) return null;
    const state = WeeklyQuiz.setStarted(snap.state, snap.period, quiz);
    WeeklyQuiz.write(state);
    return quiz;
  }

  async function ensureCatalog() {
    if (cat) return cat;
    try {
      cat = await loadJSON('daily');
    } catch (e) {
      cat = null;
    }
    return cat;
  }

  async function open(which) {
    if (!cat) await ensureCatalog();
    const snap = snapshot();
    const quiz = (snap.rec && snap.rec.quiz) || start();
    if (!quiz) { Panels.set(PANEL, true); renderInsufficient(snap); return; }
    picks = Object.assign({}, (snap.rec && snap.rec.answers) || {});
    essayText = (snap.rec && snap.rec.essay && snap.rec.essay.text) || '';
    essayNote = '';
    view = which === 'result' || (snap.rec && snap.rec.status === 'completed')
      ? 'result' : 'quiz';
    warned = false;
    Panels.set(PANEL, true, render);
  }

  function renderInsufficient(snap) {
    const c = counts(snap.items);
    body().innerHTML = '<div class="wq-wrap"><section class="wq-hero">' +
      '<div class="wq-eyebrow">Weekly quiz · <bdi class="fa" lang="fa" dir="rtl">آزمون هفتگی</bdi></div>' +
      '<h2 class="wq-h">Not enough learned yet</h2>' +
      '<p class="wq-sub" dir="ltr">You have learned ' + snap.items.length + ' of the ' +
      WeeklyQuiz.MIN_ITEMS + ' items a review needs (' + c.words + ' words, ' +
      c.expressions + ' expressions).</p>' +
      '<p class="wq-fa" dir="rtl" lang="fa">از ' + WeeklyQuiz.MIN_ITEMS +
      ' مورد لازم، ' + snap.items.length + ' مورد را یاد گرفته‌ای. به یادگیری ادامه بده؛ ' +
      'آزمون هفتگی وقتی آماده می‌شود که به اندازهٔ کافی یاد گرفته باشی.</p>' +
      '<div class="wq-actions"><button type="button" class="lv-btn ghost" data-wq-close="1">' +
      'Close</button></div></section></div>';
    bindPanel();
  }

  /* ---- the questions --------------------------------------------------- */

  function render() {
    const snap = snapshot();
    const rec = snap.rec;
    if (!rec || !rec.quiz) { renderInsufficient(snap); return; }
    if (view === 'result') renderResult(rec);
    else if (view === 'essay') renderEssay(rec);
    else renderQuiz(rec);
    bindPanel();
  }

  function renderQuiz(rec) {
    const quiz = rec.quiz;
    const i = Math.min(Math.max(0, Number(rec.cursor || 0)), quiz.questions.length - 1);
    const q = quiz.questions[i];
    const last = i === quiz.questions.length - 1;
    body().innerHTML = '<div class="wq-wrap">' +
      '<div class="wq-top">' +
        '<div class="wq-toprow"><span class="wq-chip">Question ' + (i + 1) + ' of ' +
          quiz.questions.length + '</span><span class="wq-chip ghost">' +
          (q.kind === 'word' ? 'Word' : 'Expression') + '</span>' +
        '</div>' +
        '<div class="wq-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' +
          quiz.questions.length + '" aria-valuenow="' + (i + 1) + '">' +
          '<i style="width:' + Math.round(((i + 1) / quiz.questions.length) * 100) + '%"></i></div>' +
      '</div>' +
      '<div class="wq-q" dir="ltr"><p class="wq-prompt">' + esc(q.prompt.en) + '</p>' +
        '<p class="wq-prompt fa" dir="rtl" lang="fa">' + esc(q.prompt.fa) + '</p>' +
        '<div class="wq-opts" role="radiogroup" aria-label="Answer options">' +
        q.options.map((t, n) =>
          '<button type="button" class="wq-opt' + (picks[i] === n ? ' on' : '') +
          '" data-wq-pick="' + n + '" role="radio" aria-checked="' +
          (picks[i] === n ? 'true' : 'false') + '">' +
          '<span class="wq-letter">' + 'ABCD'[n] + '</span>' +
          '<span class="wq-text"' + (/[\u0600-\u06FF]/.test(t) ? ' dir="rtl" lang="fa"' : '') +
          '>' + esc(t) + '</span></button>').join('') +
        '</div></div>' +
      '<div class="wq-foot">' +
        '<button type="button" class="lv-btn ghost" data-wq-go="-1"' +
          (i === 0 ? ' disabled' : '') + '>Back</button>' +
        '<span class="wq-note">' + Object.keys(picks).length + ' of ' +
          quiz.questions.length + ' answered</span>' +
        '<button type="button" class="lv-btn" data-wq-go="1">' +
          (last ? 'Write the paragraph' : 'Next') + '</button>' +
      '</div></div>';
  }

  /* ---- the paragraph the week has to end with ------------------------- */

  /* The prompt is built from the paper's own items, so the words the learner is
     asked to use are exactly the ones this week taught - not a generic list.
     Every rule is on screen before a word is typed, and the same rules are what
     the mark is computed from, so nothing is a surprise after submitting. */
  function essaySpec(rec) {
    const items = (rec && rec.quiz && rec.quiz.items) || [];
    /* The catalog is read once at boot for the card; a learner who opens the
       paper before that read has landed would get a prompt with no words in it,
       so it is fetched here rather than trusted. */
    if (!cat) {
      loadJSON('daily').then((d) => { cat = d; render(); }).catch(() => {});
    }
    return Essay.forWeek(items, cat || {});
  }

  function rubricHtml(mark, spec) {
    const rows = mark.parts.map((part) =>
      '<li class="ess-rule' + (part.ok ? ' ok' : '') + '" data-rule="' + part.id + '">' +
        '<span class="ess-tick" aria-hidden="true">' + (part.ok ? '✓' : '○') + '</span>' +
        '<span class="ess-rule-t" dir="ltr">' + esc(part.id === 'length' ? 'At least ' + spec.minWords + ' words'
          : part.id === 'paragraph' ? 'One paragraph'
          : part.id === 'sentences' ? 'At least ' + spec.minSentences + ' sentences'
          : part.id === 'vocabulary' ? 'Use ' + spec.need + ' of the week\'s words'
          : 'Few or no slips') + '</span>' +
        '<span class="ess-rule-n" dir="ltr">' + esc(part.note) + '</span>' +
      '</li>').join('');
    return '<ul class="ess-rubric">' + rows + '</ul>';
  }

  function targetsHtml(spec, mark) {
    return '<div class="ess-words" dir="ltr">' + (spec.targets || []).map((t) => {
      const used = (mark.used || []).indexOf(t.en) >= 0;
      return '<span class="ess-word' + (used ? ' used' : '') + '">' +
        (used ? '✓ ' : '') + esc(t.en) +
        (t.fa ? '<bdi class="fa" lang="fa" dir="rtl">' + esc(t.fa) + '</bdi>' : '') +
      '</span>';
    }).join('') + '</div>';
  }

  function renderEssay(rec) {
    const spec = essaySpec(rec);
    const mark = Essay.mark(essayText, spec);
    body().innerHTML = '<div class="wq-wrap">' +
      '<div class="wq-top"><div class="wq-toprow">' +
        '<span class="wq-chip">Last step</span>' +
        '<span class="wq-chip ghost">One paragraph</span>' +
      '</div></div>' +
      '<section class="ess-card">' +
        '<h3 class="ess-h" dir="ltr">' + esc(spec.title_en) + '</h3>' +
        '<p class="ess-prompt" dir="ltr">' + esc(spec.prompt_en) + '</p>' +
        '<p class="ess-prompt fa" dir="rtl" lang="fa">' + esc(spec.prompt_fa) + '</p>' +
        targetsHtml(spec, mark) +
        '<label class="ess-label" for="wqessay" dir="ltr">Your paragraph — <span class="fa" dir="rtl" lang="fa">بند تو</span></label>' +
        '<textarea id="wqessay" class="ess-area" data-wq-essay dir="ltr" lang="en" ' +
          'spellcheck="true" rows="7" placeholder="' + esc(spec.hints_en[0]) + '">' +
          esc(essayText) + '</textarea>' +
        '<div class="ess-meter"><span data-wq-meter dir="ltr">' + mark.words + ' / ' +
          spec.minWords + ' words</span><span class="ess-hint" dir="ltr">' +
          esc(spec.hints_en.join(' ')) + '</span></div>' +
        rubricHtml(mark, spec) +
        '<p class="ess-note" data-wq-essaynote dir="ltr"' + (essayNote ? '' : ' hidden') + '>' +
          esc(essayNote) + '</p>' +
        '<div class="wq-foot">' +
          '<button type="button" class="lv-btn ghost" data-wq-exit="1">Later</button>' +
          '<button type="button" class="lv-btn" data-wq-submit="1">Submit the week</button>' +
        '</div>' +
      '</section></div>';
  }

  function renderResult(rec) {
    const quiz = rec.quiz;
    const result = rec.result || WeeklyQuiz.grade(quiz, rec.answers);
    const missed = result.missed || [];
    const rows = missed.map((i) => {
      const q = quiz.questions[i];
      const said = q.options[rec.answers[i]] || 'no answer';
      return '<div class="wq-miss"><p class="wq-missq" dir="ltr">' + esc(q.prompt.en) + '</p>' +
        '<p class="wq-said" dir="ltr">You chose: ' + esc(said) + '</p>' +
        '<p class="wq-right" dir="ltr">Answer: ' + esc(q.options[q.answer]) + '</p>' +
        '<p class="wq-detail" dir="ltr">' + esc(q.detail.en) + '</p>' +
        (q.detail.fa ? '<p class="wq-detail fa" dir="rtl" lang="fa">' +
          esc(q.detail.fa) + '</p>' : '') + '</div>';
    }).join('');
    const line = result.percent >= 80
      ? 'Strong week. These are staying with you.'
      : result.percent >= 50
        ? 'A good week. The ones that slipped are below, with their meanings.'
        : 'A hard week, and that is all right: every miss below is a word you have already met.';
    body().innerHTML = '<div class="wq-wrap">' +
      '<section class="wq-hero">' +
        '<div class="wq-eyebrow">This week&rsquo;s review</div>' +
        '<div class="wq-score"><b>' + result.right + '</b><span>of ' + result.total + '</span>' +
          '<em>' + result.percent + '%</em></div>' +
        '<p class="wq-sub" dir="ltr">' + esc(line) + '</p>' +
        '<p class="wq-fa" dir="rtl" lang="fa">' +
          (result.percent >= 80 ? 'هفتهٔ خوبی بود؛ این‌ها در ذهنت می‌مانند.'
            : result.percent >= 50 ? 'هفتهٔ خوبی بود؛ مواردی که از دست رفت پایین‌تر آمده‌اند.'
            : 'هفتهٔ سختی بود و اشکالی ندارد؛ هر پاسخ نادرست واژه‌ای است که قبلاً دیده‌ای.') +
        '</p>' +
        '<p class="wq-sub" dir="ltr">' + result.right + ' correct · ' +
          (result.total - result.right) + ' to review</p>' +
      '</section>' +
      (rows ? '<h4 class="wq-h4" dir="ltr">Words to look at again</h4>' + rows : '') +
      essayBlock(rec) +
      '<div class="wq-actions"><button type="button" class="lv-btn ghost" data-wq-exit="1">' +
        'Back to the chat</button></div></div>';
  }

  /* What the paragraph earned, on the result screen: the mark, the words that
     made it in, and the text itself, so the learner can read back what they
     wrote a week ago without leaving the page. */
  function essayBlock(rec) {
    const essay = rec && rec.essay;
    if (!essay || !essay.text) return '';
    const spec = Essay.forWeek((rec.quiz && rec.quiz.items) || [], cat);
    const mark = Essay.mark(essay.text, spec);
    return '<section class="ess-card ess-done">' +
      '<h4 class="ess-h" dir="ltr">Your paragraph <span class="ess-badge" dir="ltr">' +
        mark.percent + '% · rubric</span></h4>' +
      '<p class="ess-prompt fa" dir="rtl" lang="fa">بندی که برای این هفته نوشتی</p>' +
      '</section>' +
      '<blockquote class="ess-quote" dir="ltr" lang="en">' + esc(essay.text) + '</blockquote>' +
      '<div class="ess-words" dir="ltr">' + (mark.used || []).map((w) =>
        '<span class="ess-word used">✓ ' + esc(w) + '</span>').join('') +
      (mark.missing || []).map((w) =>
        '<span class="ess-word">' + esc(w) + '</span>').join('') + '</div>';
  }

  function bindPanel() {
    const box = body();
    if (!box) return;
    box.querySelectorAll('[data-wq-close]').forEach((b) => {
      b.addEventListener('click', () => Panels.set(PANEL, false));
    });
    box.querySelectorAll('[data-wq-exit]').forEach((b) => {
      b.addEventListener('click', () => Panels.set(PANEL, false));
    });
    const area = box.querySelector('[data-wq-essay]');
    if (area) {
      /* The draft is kept as it is typed, so a reload in the middle of the
         paragraph does not delete it. The rubric and the word count are
         recomputed here rather than on a rerender: a rerender on every
         keystroke would take the caret out of the field. */
      area.addEventListener('input', () => {
        essayText = area.value;
        essayNote = '';
        const snap = snapshot();
        const spec = Essay.forWeek((snap.rec && snap.rec.quiz && snap.rec.quiz.items) || [], cat);
        const mark = Essay.mark(essayText, spec);
        const meter = box.querySelector('[data-wq-meter]');
        if (meter) meter.textContent = mark.words + ' / ' + spec.minWords + ' words';
        mark.parts.forEach((part) => {
          const row = box.querySelector('[data-rule="' + part.id + '"]');
          if (!row) return;
          row.classList.toggle('ok', part.ok);
          const tick = row.querySelector('.ess-tick');
          if (tick) tick.textContent = part.ok ? '✓' : '○';
          const note = row.querySelector('.ess-rule-n');
          if (note) note.textContent = part.note;
        });
        (spec.targets || []).forEach((t, i) => {
          const chip = box.querySelectorAll('.ess-word')[i];
          if (!chip) return;
          const used = mark.used.indexOf(t.en) >= 0;
          chip.classList.toggle('used', used);
          chip.firstChild.textContent = used ? '✓ ' + t.en : t.en;
        });
        if (snap.rec) WeeklyQuiz.write(WeeklyQuiz.setDraft(snap.state, snap.period, essayText));
      });
    }
    box.querySelectorAll('[data-wq-submit]').forEach((b) => {
      b.addEventListener('click', () => {
        const snap = snapshot();
        if (!snap.rec || !snap.rec.quiz) return;
        submit(snap, snap.rec.quiz);
      });
    });
    box.querySelectorAll('[data-wq-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        const snap = snapshot();
        if (!snap.rec || !snap.rec.quiz) return;
        const cursor = Number(snap.rec.cursor || 0);
        picks[cursor] = Number(b.dataset.wqPick);
        warned = false;
        const state = snap.state;
        state.periods[snap.period].answers = picks;
        WeeklyQuiz.write(state);
        render();
      });
    });
    box.querySelectorAll('[data-wq-go]').forEach((b) => {
      b.addEventListener('click', () => {
        const snap = snapshot();
        if (!snap.rec || !snap.rec.quiz) return;
        const quiz = snap.rec.quiz;
        const step = Number(b.dataset.wqGo);
        const cursor = Number(snap.rec.cursor || 0);
        if (step > 0 && cursor === quiz.questions.length - 1) {
      essayText = (snap.rec.essay && snap.rec.essay.text) || essayText || '';
      essayNote = '';
      view = 'essay';
      render();
      body().scrollTop = 0;
      return;
    }
        const next = Math.min(Math.max(0, cursor + step), quiz.questions.length - 1);
        snap.state.periods[snap.period].cursor = next;
        WeeklyQuiz.write(snap.state);
        render();
        body().scrollTop = 0;
      });
    });
  }

  /* The week's answers are also the best evidence the app will ever have about
     what is still in memory: a right answer is a recall after at least a day,
     a wrong one is a lapse. So the paper feeds the mastery ledger, and each
     miss is handed to the error log as a recall question the drill can ask
     again. Nothing here is scored twice - Mastery reads the verdict, ErrorLog
     reads the card. */
  function recordWeek(quiz, answers) {
    const today = WeeklyQuiz.tehranKey(new Date());
    /* The ledger is the TypeScript app's (window.Mastery). */
    const M = window.Mastery;
    let state = M ? M.seedDaily(M.read(), cat, DailyStore.read().days, today) : null;
    let log = ErrorLog.read();
    quiz.questions.forEach((q, i) => {
      const right = answers[i] != null && Number(answers[i]) === q.answer;
      recordQuestionResult({
        exercise_id: 'weekly_quiz',
        question_id: q.id || ('weekly:' + i + ':' + Drills.hash(String((q.prompt && q.prompt.en) || ''))),
        topic: q.kind === 'word' ? 'weekly words' : 'weekly expressions',
        skill: 'vocabulary_recognition',
        submitted_answer: answers[i] != null && q.options[Number(answers[i])] != null
          ? String(q.options[Number(answers[i])]) : '',
        correct: right,
        difficulty: '',
        evaluation: { kind: q.kind, quiz: 'weekly' },
      });
      if (!M || !state) return;
      const key = M.itemKey(q.kind, q.item);
      if (!state.items[key]) return;
      state = M.grade(state, key, right ? 2 : 0, today);
      if (!right) {
        log = ErrorLog.note(log,
          {key: 'recall', en: 'Vocabulary recall', fa: 'یادآوری واژه'},
          {id: q.id, kind: 'choice', prompt: q.prompt, options: q.options,
           answer: q.answer, why: q.detail, detail: q.detail}, today);
      }
    });
    if (M && state) M.write(state);
    ErrorLog.write(log);
    if (typeof Slip !== 'undefined') Slip.refresh();
  }

  /* One submission per week. The record holds the status, so a double tap, a
     reload or a second tab lands on the same result rather than two. */
  function submit(snap, quiz) {
    if (snap.rec && snap.rec.status === 'completed') { view = 'result'; render(); return; }
    const answered = quiz.questions.filter((q, i) => picks[i] != null).length;
    if (answered < quiz.questions.length && !warned) {
      warned = true;
      essayNote = (quiz.questions.length - answered) +
        ' question' + ((quiz.questions.length - answered) === 1 ? '' : 's') +
        ' still unanswered - tap again to finish anyway';
      note();
      return;
    }
    /* The paragraph is part of the quiz, not an extra: a week with the
       questions answered and nothing written is not submitted, and the note
       says which rule is standing in the way rather than just refusing. */
    const spec = Essay.forWeek((quiz && quiz.items) || [], cat || {});
    const mark = Essay.mark(essayText, spec);
    if (!spec.targets.length) {
      /* No catalog, no target words: the paragraph cannot be judged, so the
         week is not closed on a technicality. */
      essayNote = 'The word list for this week could not be read. Reopen the quiz and try again.';
      note();
      return;
    }
    if (!mark.passed) {
      const short = mark.parts.filter((x) => !x.ok && x.id !== 'accuracy')
        .map((x) => x.note).join(' · ');
      essayNote = 'The paragraph is not ready yet: ' + short + '.';
      note();
      return;
    }
    const result = WeeklyQuiz.grade(quiz, picks);
    result.at = WeeklyQuiz.keyOf(new Date());
    WeeklyQuiz.write(WeeklyQuiz.setCompleted(snap.state, snap.period, quiz, picks, result, {
      text: essayText, percent: mark.percent, passed: mark.passed, used: mark.used,
    }));
    recordWeek(quiz, picks);
    view = 'result';
    essayNote = '';
    render();
    body().scrollTop = 0;
  }

  /* The refusal is written into the note under the rubric, in place, so the
     caret and the scroll position both stay where the learner left them. */
  function note() {
    const box = body();
    const p = box && box.querySelector('[data-wq-essaynote]');
    if (!p) return;
    p.textContent = essayNote;
    p.hidden = !essayNote;
  }

  /* Today's card is mounted by Daily; the week's card goes right after it, and
     is rebuilt with it when the day turns over. One timer is set for the next
     Friday 09:00, so the card appears in the window it belongs to without the
     learner reloading the page. */
  async function init() {
    if (off()) { removeCard(); return; }
    arm();
  }

  let timer = 0;
  function arm() {
    clearTimeout(timer);
    const wait = WeeklyQuiz.opensAt(new Date()).getTime() - Date.now();
    // a long wait is left to the next launch: setTimeout is signed 32-bit and
    // overflows at about 24 days, and a week-long timer adds nothing here
    if (!(wait > 0) || wait > 6 * 86400000) return;
    timer = setTimeout(() => { mountWeek(); arm(); }, wait + 1000);
  }

  /* The Home dashboard's week: the same period, eligible items and saved
     record the quiz uses, without opening the paper. */
  function summary() {
    const snap = snapshot();
    const c = counts(snap.items);
    return {
      period: snap.period,
      items: snap.items.length, words: c.words, expressions: c.expressions,
      minimum: WeeklyQuiz.MIN_ITEMS,
      enough: snap.items.length >= WeeklyQuiz.MIN_ITEMS,
      open: WeeklyQuiz.isOpen(new Date()),
      status: snap.rec ? snap.rec.status : 'available',
      result: snap.rec && snap.rec.result ? snap.rec.result : null,
    };
  }

  return {init, mountCard: mountWeek, start, open, skip, refresh: mountWeek,
          removeCard, summary, PANEL: PANEL};
})();
/* ============================================================================
 * PRACTICE
 * Four drills that use content the app already ships, in one sheet, reached
 * from one card in the transcript. Each of them tests something the app could
 * not test before:
 *
 *   Word partners  collocations.json - "heavy rain", not "strong rain"
 *   Register       register.json - one meaning, three levels of formality
 *   Dictation      hearing a sentence and writing it, word by word
 *   Say it         reading a sentence aloud and seeing which words the
 *                  recogniser did not hear
 *
 * None of it is generated and none of it needs the network: the questions are
 * drawn from the files, seeded by the local date so a day asks the same four
 * questions twice, and every miss is handed to the error log so the account
 * panel can show what keeps slipping.
 * ==========================================================================*/
const Practice = (() => {
  const PANEL = 'prpanel';
  /* key, English, Persian, and one line saying what the drill asks - the last
     of which is what the drawer's rows are built from. */
  const TABS = [
    ['coll', 'Word partners', 'هم‌نشینی',
      'Which word goes with which — heavy rain, not strong rain.'],
    ['reg', 'Register', 'لحن',
      'One meaning at three levels of formality.'],
    ['dict', 'Dictation', 'دیکته',
      'Hear a sentence, type it, marked word by word.'],
    ['say', 'Say it', 'بگو',
      'Read aloud; see which words were heard.'],
    ['slip', 'What slips', 'اشتباه‌ها',
      'The questions you missed, asked again.'],
  ];
  const cls = (key, en, fa) => ({key: key, en: en, fa: fa});

  let loaded = false;
  let data = {coll: null, reg: null, listen: null};
  let tab = 'coll';
  let idx = 0;
  let picked = null;
  let typed = '';
  let checked = null;
  let said = '';
  let level = 0;
  let slipKey = null;
  let slipAt = 0;

  const body = () => document.getElementById('prbody');
  /* Practice is an adult section. Its control, its list and its panel are not
     on a child's page, and nothing else may route into it from there. */
  const kid = () => !!(document.body && document.body.classList.contains('kids'));
  const today = () => window.Mastery.keyOf(new Date());
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g,
    (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const seed = (salt) => window.Mastery.dayOf(today()) + idx * 13 + salt;

  async function load() {
    if (loaded) return;
    loaded = true;
    try { data.coll = await loadJSON('collocations'); } catch (e) { data.coll = {entries: []}; }
    try { data.reg = await loadJSON('register'); } catch (e) { data.reg = {pairs: []}; }
    try { data.listen = Drills.levels(await loadJSON('listening')); } catch (e) { data.listen = []; }
  }

  /* ---- the sheet ------------------------------------------------------- */

  function setTab(which) {
    if (!TABS.some((t) => t[0] === which)) return;
    tab = which;
    idx = 0; picked = null; typed = ''; checked = null; said = '';
  }

  async function open(which, key) {
    if (kid()) return;
    await load();
    /* coming back to the drill that is already selected keeps what was typed,
       answered or heard; choosing a different one starts it clean */
    if (which && which !== tab) setTab(which);
    if (key) {
      slipKey = key;
      slipAt = 0;
      tab = 'slip';
      // the class changed, so an answer given to the last one is not this one's
      picked = null; checked = null; typed = '';
    }
    Panels.set(PANEL, true, render);
  }

  function listeningSet() {
    const levels = Drills.levels(data.listen);
    if (!levels.length) return [];
    /* the chosen level first, then the nearest one that actually has lines, so
       a level that was emptied cannot take dictation down with it */
    const at = Math.min(level, levels.length - 1);
    const order = [at].concat(levels.map((_, n) => n).filter((n) => n !== at));
    for (const n of order) {
      const lv = levels[n];
      if (lv && Array.isArray(lv.sentences) && lv.sentences.length) return lv.sentences;
    }
    return [];
  }

  function sentenceFor(salt) {
    const list = listeningSet();
    if (!list.length) return null;
    return list[window.Mastery.dayOf(today()) * 7 % list.length + (idx * 3 + salt) % list.length];
  }

  /* The section's mark, the same disc the drawer's head carries. */
  const MARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><circle cx="12" cy="12" r="7.6"/>' +
    '<circle cx="12" cy="12" r="3.1"/>' +
    '<path d="M12 1.9v2.6M12 19.5v2.6M1.9 12h2.6M19.5 12h2.6"/></svg>';

  const row = () => TABS.find((t) => t[0] === tab) || TABS[0];

  /* The head names the drill that is open and says what it asks - the drawer's
     row, printed again at the top of its own page, so the page can be read
     without remembering which row was tapped. */
  function headHtml() {
    const r = row();
    return '<div class="prhead">' +
      '<p class="prkick"><span class="prmark">' + MARK + '</span>' +
        'Practice <span class="fa" dir="rtl" lang="fa">تمرین</span></p>' +
      '<h2 class="pr-h">' + esc(r[1]) +
        '<span class="fa" dir="rtl" lang="fa">' + esc(r[2]) + '</span></h2>' +
      '<p class="pr-sub" dir="ltr">' + esc(r[3]) + '</p>' +
    '</div>';
  }

  /* Three numbers the page can stand behind: which of the drills this is, how
     much the error log has kept, and the band the listening drills draw from.
     Nothing here is a score - the drills have none. */
  function factsHtml() {
    const at = TABS.findIndex((t) => t[0] === tab) + 1;
    const logged = ErrorLog.rank(ErrorLog.read())
      .reduce((n, r) => n + (Number(r.count) || 0), 0);
    const ids = (Array.isArray(data.listen) ? data.listen : [])
      .map((lv) => lv && lv.id).filter(Boolean);
    const band = !ids.length ? 'A1–C2'
      : (ids.length === 1 ? ids[0] : ids[0] + '–' + ids[ids.length - 1]);
    return '<div class="prfacts">' +
      '<div><b>' + at + ' / ' + TABS.length + '</b><span>Drill · تمرین</span></div>' +
      '<div><b>' + logged + '</b><span>Kept in the log · در فهرست</span></div>' +
      '<div><b>' + esc(band) + '</b><span>Listening band · سطح</span></div>' +
    '</div>';
  }

  /* The drill is the page now, and the list of drills is the drawer - so the
     page carries the way back rather than a second row of tabs. */
  function backRow() {
    return '<button type="button" class="prback" data-pr-back="1" ' +
      'aria-label="Back to the practice list — بازگشت به فهرست تمرین">' +
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M9.5 3.5 5 8l4.5 4.5"/></svg>' +
      'All drills<span class="fa" dir="rtl" lang="fa">همهٔ تمرین‌ها</span></button>';
  }

  const optionsHtml = (q, choice) =>
    '<div class="wq-opts" role="radiogroup">' + q.options.map((t, n) => {
      let state = '';
      if (choice != null) {
        if (n === q.answer) state = ' right';
        else if (n === choice) state = ' wrong';
      }
      return '<button type="button" class="wq-opt' + (choice === n ? ' on' : '') +
        state + '" data-pr-opt="' + n + '" role="radio">' +
        '<span class="wq-letter">' + 'ABCD'[n] + '</span>' +
        '<span class="wq-text"' + (/[\u0600-\u06FF]/.test(t) ? ' dir="rtl" lang="fa"' : '') +
        '>' + esc(t) + '</span></button>';
    }).join('') + '</div>';

  function feedbackHtml(q, choice) {
    if (choice == null) return '';
    const ok = choice === q.answer;
    return '<div class="wq-miss" style="margin-top:10px">' +
      '<p class="wq-said" dir="ltr">' + (ok ? '✓ Correct' : '✗ The answer is ' +
        esc(q.options[q.answer])) + '</p>' +
      '<p class="wq-detail" dir="ltr">' + esc(q.why && q.why.en ? q.why.en : '') + '</p>' +
      (q.detail && q.detail.en ? '<p class="wq-detail" dir="ltr">' + esc(q.detail.en) + '</p>' : '') +
      (q.detail && q.detail.fa ? '<p class="wq-detail fa" dir="rtl" lang="fa">' +
        esc(q.detail.fa) + '</p>' : '') + '</div>';
  }

  function questionHtml(q, choice, playLabel) {
    return '<div class="wq-q">' +
      '<p class="wq-prompt" dir="ltr">' + esc(q.prompt.en) + '</p>' +
      '<p class="wq-prompt fa" dir="rtl" lang="fa">' + esc(q.prompt.fa) + '</p>' +
      (playLabel ? '<div class="wq-foot" style="border:0;padding:8px 0 0">' +
        '<button type="button" class="prmic" data-pr-play="1">🔊 ' + playLabel +
        '</button></div>' : '') +
      optionsHtml(q, choice) + feedbackHtml(q, choice) + '</div>';
  }

  function dictationHtml() {
    const s = sentenceFor(1);
    if (!s) return '<p class="prnote">The listening bank is not on this device.</p>';
    return '<div class="wq-q">' +
      '<p class="wq-prompt" dir="ltr">Type the sentence you hear.</p>' +
      '<p class="wq-prompt fa" dir="rtl" lang="fa">جمله‌ای را که می‌شنوی بنویس.</p>' +
      '<button type="button" class="prmic" data-pr-play="1">🔊 Play again · دوباره</button>' +
      '<textarea class="prtype" data-pr-type="1" dir="ltr" spellcheck="false" ' +
        'placeholder="Type what you heard…">' + esc(typed) + '</textarea>' +
      (checked ? '<div class="prdiff">' + checked.words.map((w) =>
        '<span class="w' + (w.ok ? '' : ' miss') + '">' +
        esc(w.w) + '</span>').join('') + '</div>' +
        '<p class="wq-detail" dir="ltr">' + checked.right + ' of ' + checked.total +
        ' words (' + checked.percent + '%)</p>' +
        '<p class="wq-detail" dir="ltr">' + esc(s.en) + '</p>' +
        '<p class="wq-detail fa" dir="rtl" lang="fa">' + esc(s.fa || '') + '</p>' : '') +
      '<div class="wq-actions">' +
        (checked ? '<button type="button" class="lv-btn" data-pr-next="1">Next</button>'
          : '<button type="button" class="lv-btn" data-pr-check="1">Check</button>') +
      '</div></div>';
  }

  function sayHtml() {
    const s = sentenceFor(2);
    if (!s) return '<p class="prnote">The listening bank is not on this device.</p>';
    const diff = said ? SayMatch.compare(s.en, said) : null;
    return '<div class="wq-q">' +
      '<p class="wq-prompt" dir="ltr">' + esc(s.en) + '</p>' +
      '<p class="wq-prompt fa" dir="rtl" lang="fa">' + esc(s.fa || '') + '</p>' +
      '<p class="prnote" dir="ltr">Read it aloud. The app compares the words it '
      + 'heard with the words on screen - it is not a phoneme score.</p>' +
      '<p class="prnote fa" dir="rtl" lang="fa">بلند بخوان. برنامه واژه‌هایی را که '
      + 'شنیده با واژه‌های روی صفحه مقایسه می‌کند، نه امتیاز تک‌تک صداها را.</p>' +
      '<div class="wq-actions" style="margin-top:8px">' +
        '<button type="button" class="prmic" data-pr-play="1">🔊 Listen · گوش بده</button>' +
        '<button type="button" class="prmic' + (STT.listening ? ' rec' : '') +
        '" data-pr-mic="1">🎙 ' + (STT.listening ? 'Listening…' : 'Say it') + '</button>' +
      '</div>' +
      (diff ? '<p class="wq-detail" dir="ltr"><b>Pronunciation feedback — بازخورد تلفظ</b></p>' +
        '<div class="prdiff">' + diff.words.map((w) =>
        '<span class="w' + (w.ok ? '' : ' miss') + '">' + esc(w.w) + '</span>').join('') +
        '</div>' +
        '<p class="wq-detail" dir="ltr">' + diff.right + ' of ' + diff.total +
        ' words heard (' + diff.percent + '%)' +
        (diff.missing.length ? ' · missed: ' + esc(diff.missing.join(', ')) : ' · all words heard') +
        '</p>' : '') +
      '<div class="wq-actions">' +
        '<button type="button" class="lv-btn" data-pr-next="1">Next sentence</button>' +
      '</div></div>';
  }

  function slipHtml() {
    const log = ErrorLog.read();
    const ranked = ErrorLog.rank(log);
    if (!ranked.length) {
      return '<p class="prnote" dir="ltr">Nothing has been missed yet. The level '
        + 'check, the weekly quiz and these drills all feed this list.</p>' +
        '<p class="prnote fa" dir="rtl" lang="fa">هنوز چیزی از دست نرفته است. سنجش سطح، '
        + 'آزمون هفتگی و همین تمرین‌ها این فهرست را می‌سازند.</p>';
    }
    const key = slipKey && ranked.some((r) => r.key === slipKey) ? slipKey : ranked[0].key;
    const cardsNow = ErrorLog.drill(log, key, 6);
    const head = ranked.map((r) =>
      '<button type="button" class="prtab' + (r.key === key ? ' on' : '') +
      '" data-pr-class="' + esc(r.key) + '">' + esc(r.en) + ' · ' + r.count + '</button>').join('');
    const card = cardsNow[Math.min(slipAt, cardsNow.length - 1)];
    if (!card) {
      return '<div class="prtabs">' + head + '</div>' +
        '<p class="prnote">No question was kept for this class.</p>';
    }
    const isType = card.kind === 'type';
    const diff = checked && isType ? checked : null;
    return '<div class="prtabs">' + head + '</div>' +
      '<div class="wq-q" style="margin-top:10px">' +
        '<p class="wq-prompt" dir="ltr">' + esc(card.prompt.en) + '</p>' +
        (card.prompt.fa ? '<p class="wq-prompt fa" dir="rtl" lang="fa">' +
          esc(card.prompt.fa) + '</p>' : '') +
        (isType
          ? '<textarea class="prtype" data-pr-type="1" dir="ltr" spellcheck="false">' +
            esc(typed) + '</textarea>' +
            (diff ? '<div class="prdiff">' + diff.words.map((w) =>
              '<span class="w' + (w.ok ? '' : ' miss') + '">' + esc(w.w) +
              '</span>').join('') + '</div>' +
              '<p class="wq-detail" dir="ltr">' + esc(String(card.answer)) + '</p>' : '')
          : (picked == null ? '' : optionsHtml({
              options: card.options, answer: Number(card.answer)}, picked))) +
        (picked != null && !isType
          ? '<div class="wq-miss" style="margin-top:10px"><p class="wq-said" dir="ltr">' +
            (picked === Number(card.answer) ? '✓ Correct' : '✗ The answer is ' +
              esc(String(card.options[Number(card.answer)] || ''))) + '</p>' +
            '<p class="wq-detail" dir="ltr">' + esc(card.why.en || '') + '</p>' +
            (card.detail.en ? '<p class="wq-detail" dir="ltr">' + esc(card.detail.en) +
              '</p>' : '') + '</div>'
          : '') +
        (picked == null && !isType ? optionsHtml({
            options: card.options, answer: Number(card.answer)}, null) : '') +
        '<div class="wq-actions">' +
          ((isType && !diff)
            ? '<button type="button" class="lv-btn" data-pr-check="1">Check</button>'
            : '<button type="button" class="lv-btn" data-pr-next="1">Next</button>') +
        '</div></div>';
  }

  function levelRow() {
    const levels = Array.isArray(data.listen) ? data.listen : [];
    if (!levels.length || (tab !== 'dict' && tab !== 'say')) return '';
    return '<div class="prtabs">' + levels.map((lv, n) =>
      '<button type="button" class="prtab' + (n === level ? ' on' : '') +
      '" data-pr-level="' + n + '">' + esc(lv.id) + '</button>').join('') + '</div>';
  }

  /* The sheet, as markup - the page's own body. The drawer only lists the
     drills, so this string is drawn in exactly one place: #prbody. */
  function sheetHtml() {
    let inner = '';
    if (tab === 'coll') {
      const q = Drills.collocation(data.coll, seed(1));
      inner = q ? questionHtml(q, picked) : '<p class="prnote">No word partners are on this device.</p>';
    } else if (tab === 'reg') {
      const q = Drills.register(data.reg, seed(2));
      inner = q ? questionHtml(q, picked) : '<p class="prnote">Register data is not on this device.</p>';
    } else if (tab === 'dict') {
      inner = dictationHtml();
    } else if (tab === 'say') {
      inner = sayHtml();
    } else {
      inner = slipHtml();
    }
    return '<div class="prwrap">' + backRow() + headHtml() + factsHtml() +
      '<section class="prcard">' + levelRow() + inner + '</section>' +
      '</div>';
  }

  function render() {
    const box = body();
    if (box) box.innerHTML = sheetHtml();
    /* the drawer is navigation only: nothing of the drill is drawn there */
  }

  /* ---- answers --------------------------------------------------------- */

  function currentQuestion() {
    if (tab === 'coll') return Drills.collocation(data.coll, seed(1));
    if (tab === 'reg') return Drills.register(data.reg, seed(2));
    return null;
  }

  function note(clsObj, card) {
    ErrorLog.write(ErrorLog.note(ErrorLog.read(), clsObj, card, today()));
    if (typeof Slip !== 'undefined') Slip.refresh();
  }

  function choose(n) {
    if (tab === 'slip') {
      const log = ErrorLog.read();
      const ranked = ErrorLog.rank(log);
      const key = slipKey && ranked.some((r) => r.key === slipKey) ? slipKey : (ranked[0] || {}).key;
      const cards = ErrorLog.drill(log, key, 6);
      const card = cards[Math.min(slipAt, cards.length - 1)];
      if (!card) return;
      picked = n;
      recordQuestionResult({
        exercise_id: 'practice:slip',
        question_id: card.id,
        topic: card.c || 'practice',
        skill: practiceSkill(card.c),
        submitted_answer: card.options && card.options[n] != null ? String(card.options[n]) : '',
        correct: n === Number(card.answer),
        evaluation: { kind: 'choice', drill: 'slip' },
      });
      render();
      return;
    }
    const q = currentQuestion();
    if (!q) return;
    picked = n;
    recordQuestionResult({
      exercise_id: 'practice:' + tab,
      question_id: q.id,
      topic: q.cls.key,
      skill: 'vocabulary_usage',
      submitted_answer: q.options && q.options[n] != null ? String(q.options[n]) : '',
      correct: n === q.answer,
      evaluation: { kind: 'choice', drill: tab },
    });
    if (n !== q.answer) {
      note(q.cls, {id: q.id, kind: 'choice', prompt: q.prompt, options: q.options,
                   answer: q.answer, why: q.why, detail: q.detail});
    }
    render();
  }

  function check() {
    if (tab === 'slip') {
      const log = ErrorLog.read();
      const ranked = ErrorLog.rank(log);
      const key = slipKey && ranked.some((r) => r.key === slipKey) ? slipKey : (ranked[0] || {}).key;
      const cards = ErrorLog.drill(log, key, 6);
      const card = cards[Math.min(slipAt, cards.length - 1)];
      if (!card || card.kind !== 'type') return;
      checked = SayMatch.compare(String(card.answer), typed);
      recordQuestionResult({
        exercise_id: 'practice:slip',
        question_id: card.id,
        topic: card.c || 'practice',
        skill: practiceSkill(card.c),
        submitted_answer: typed,
        correct: checked.percent >= 80,
        evaluation: { kind: 'type', percent: checked.percent, drill: 'slip' },
      });
      if (checked.percent < 80) {
        note(cls(card.c || 'recall', 'Recall', 'یادآوری'),
          {id: card.id, kind: 'type', prompt: card.prompt, answer: String(card.answer),
           why: card.why, detail: card.detail});
      }
      render();
      return;
    }
    const s = sentenceFor(tab === 'dict' ? 1 : 2);
    if (!s) return;
    const heard = tab === 'dict' ? typed : said;
    checked = SayMatch.compare(s.en, heard);
    recordQuestionResult({
      exercise_id: 'practice:' + tab,
      question_id: (tab === 'dict' ? 'dict:' : 'say:') + Drills.hash(s.en),
      topic: tab === 'dict' ? 'dictation' : 'pronunciation',
      skill: tab === 'dict' ? 'listening' : 'speaking',
      submitted_answer: heard,
      correct: checked.percent >= 80,
      difficulty: s.level || '',
      evaluation: { kind: 'type', percent: checked.percent, drill: tab },
    });
    if (checked.percent < 80) {
      note(tab === 'dict' ? cls('dictation', 'Dictation', 'دیکته')
                          : cls('speaking', 'Speaking', 'گفتار'),
        {id: (tab === 'dict' ? 'dict:' : 'say:') + Drills.hash(s.en),
         kind: 'type', prompt: {en: s.en, fa: s.fa || ''}, answer: s.en,
         why: {en: 'Hear it again and say it in one breath.', fa: ''},
         detail: {en: s.en, fa: s.fa || ''}});
    }
    render();
  }

  function next() {
    idx += 1;
    picked = null; typed = ''; checked = null; said = '';
    if (tab === 'slip') slipAt += 1;
    render();
  }

  function play() {
    if (tab === 'dict') { const s = sentenceFor(1); if (s) Speech.speak(s.en, null, {kind: 'Analyzer', title: s.en}); return; }
    if (tab === 'say') { const s = sentenceFor(2); if (s) Speech.speak(s.en, null, {kind: 'Analyzer', title: s.en}); }
  }

  function mic() {
    if (STT.listening) { STT.stop(); render(); return; }
    if (!STT.supported()) {
      toast('This device has no speech recognition — dictation ' +
        'work without a microphone. / این دستگاه تشخیص گفتار ندارد.', 4200);
      return;
    }
    STT.sink = (text) => {
      said = text || '';
      STT.sink = null;
      if (tab === 'say' && said) check();
      else render();
    };
    if (!STT.begin()) {
      STT.sink = null;
      toast('Could not start the microphone — check the permission.', 3600);
    }
    render();
  }

  /* One set of handlers, bound to whichever box is showing the sheet: the
     section's body, the drawer's, or both. */
  function bindTo(el) {
    const box = el;
    if (!box || box.dataset.prBound) return;
    box.dataset.prBound = '1';
    box.addEventListener('click', (e) => {
      const t = e.target.closest('[data-pr-back],[data-pr-tab],[data-pr-opt],[data-pr-next],[data-pr-play],' +
        '[data-pr-check],[data-pr-level],[data-pr-mic],[data-pr-class]');
      if (!t) return;
      if (t.dataset.prBack != null) { Panels.set(PANEL, false); return; }
      if (t.dataset.prTab != null) { setTab(t.dataset.prTab); render(); return; }
      if (t.dataset.prOpt != null) { choose(Number(t.dataset.prOpt)); return; }
      if (t.dataset.prNext != null) { next(); return; }
      if (t.dataset.prPlay != null) { play(); return; }
      if (t.dataset.prCheck != null) { check(); return; }
      if (t.dataset.prLevel != null) { level = Number(t.dataset.prLevel); idx = 0; typed = ''; said = ''; checked = null; render(); return; }
      if (t.dataset.prMic != null) { mic(); return; }
      if (t.dataset.prClass != null) { slipKey = t.dataset.prClass; slipAt = 0; picked = null; checked = null; typed = ''; render(); }
    });
    box.addEventListener('input', (e) => {
      if (!e.target || e.target.dataset.prType == null) return;
      typed = e.target.value;
    });
  }

  function bind() { bindTo(body()); }

  async function init() {
    /* nothing to draw for a page that cannot show it; the drill banks load on
       first open (Practice.open / Practice.ensure), not at boot */
    if (kid()) return;
    bind();
  }

  return {init, open, setTab, bindTo, sheetHtml, ensure: load, PANEL: PANEL, TABS: TABS};
})();

/* ============================================================================
 * PRACTICE DRAWER
 *
 * The only way into Practice: a circular control in the corner of the
 * transcript that unfolds the list of activities. It is navigation, not a
 * second sheet - choosing an item opens that drill as a full page, the same
 * #prpanel every other section uses, and closing the page folds the list back
 * open. The rows are built from Practice.TABS, so the navigation and the sheet
 * cannot drift into two different sets of drills.
 *
 * Closed, the drawer is visibility:hidden and takes no pointer events, so it
 * is neither a tab stop nor an invisible target over the transcript.
 * ==========================================================================*/
const PracticeDrawer = (() => {
  let open = false;
  let bound = false;
  /* true while the panel on screen was opened from this list, which is what
     makes closing it come back here rather than drop to the transcript */
  let fromList = false;

  const root = () => document.getElementById('prdrawer');
  const fab = () => document.getElementById('prfab');
  const nav = () => document.getElementById('prdnav');

  const ICONS = {
    coll: '<circle cx="9.2" cy="12" r="5.2"/><circle cx="14.8" cy="12" r="5.2"/>',
    reg: '<path d="M5 19V9.5M12 19V5M19 19v-6.5"/><path d="M3 19h18"/>',
    ear: '<path d="M3.4 10.6v2.8M7.6 7.4v9.2M12 4.2v15.6M16.4 7.4v9.2M20.6 10.6v2.8"/>',
    dict: '<path d="M3.8 20.2h16.4"/><path d="M6.4 16.4l9-9a1.9 1.9 0 0 1 2.7 2.7l-9 9-3.6.9z"/>',
    say: '<rect x="9" y="3" width="6" height="10.5" rx="3"/><path d="M5.6 11.4a6.4 6.4 0 0 0 12.8 0"/><path d="M12 17.8V21"/>',
    slip: '<path d="M5.4 21V3.4"/><path d="M5.4 4.4h11.2l-2.4 4 2.4 4H5.4z"/>',
  };

  /* Built once, from the sheet's own list: an activity added to Practice.TABS
     appears here without a second edit. */
  function rowsHtml() {
    return Practice.TABS.map(([k, en, fa, sub], i) =>
      '<button type="button" class="prditem" data-pr-open="' + k + '" ' +
      'style="--i:' + i + '" title="' + escAttr(en + ' — ' + fa) + '">' +
        '<span class="prdico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" ' +
          'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" ' +
          'stroke-linejoin="round">' + (ICONS[k] || '') + '</svg></span>' +
        '<span class="prdtxt">' +
          '<span class="prden">' + en +
            '<span class="fa" dir="rtl" lang="fa">' + fa + '</span></span>' +
          '<span class="prdsub">' + (sub || '') + '</span>' +
        '</span>' +
        '<svg class="prdchev" viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
          'stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
          '<path d="M6 3.5 10.5 8 6 12.5"/></svg>' +
      '</button>').join('');
  }

  const escAttr = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  function setOpen(on, refocus) {
    const r = root(), f = fab();
    if (!r || !f) return;
    /* no list on a child's page to unfold, whatever asks for it */
    if (on && document.body && document.body.classList.contains('kids')) return;
    open = !!on;
    r.classList.toggle('on', open);
    r.setAttribute('aria-hidden', open ? 'false' : 'true');
    f.setAttribute('aria-expanded', open ? 'true' : 'false');
    f.setAttribute('aria-label', open ? 'Close practice — بستن تمرین'
                                       : 'Practice — تمرین');
    f.title = f.getAttribute('aria-label');
    if (open) {
      const first = nav() && nav().querySelector('.prditem');
      if (first) first.focus({preventScroll: true});
    } else if (refocus) {
      f.focus({preventScroll: true});
    }
  }

  function toggle() { setOpen(!open, true); }

  /* Choosing an item: the list folds away and the drill takes the page. */
  async function choose(which) {
    await Practice.ensure();
    fromList = true;
    setOpen(false);
    Practice.open(which);
  }

  function bind() {
    if (bound) return;
    /* adults only: a child's page has no control to unfold this */
    if (document.body && document.body.classList.contains('kids')) return;
    const r = root(), f = fab(), n = nav();
    if (!r || !f || !n) return;
    bound = true;
    n.innerHTML = rowsHtml();
    f.addEventListener('click', toggle);
    r.addEventListener('click', (e) => {
      if (e.target.closest('[data-pr-drawer="close"]')) { setOpen(false, true); return; }
      const item = e.target.closest('[data-pr-open]');
      if (item) choose(item.dataset.prOpen);
    });
    /* Captured, and before the panel shell's own Escape: closing a drill
       reopens this list, and an Escape that then reached the shell would be
       the second handler to act on one keypress. */
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !open) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false, true);
    }, true);
    document.addEventListener('click', (e) => {
      if (!open) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      /* the drawer, the control - and the page itself, because closing a drill
         reopens this list from inside the panel's own close button, and that
         same click must not then read as a click outside */
      if (path.includes(r) || path.includes(f)) return;
      if (path.some((el) => el && el.id === Practice.PANEL)) return;
      if (e.target && e.target.closest &&
          (e.target.closest('#prdrawer') || e.target.closest('#prfab'))) return;
      setOpen(false);
    });
    /* Closing a drill returns to the list it was chosen from. */
    Panels.onClose(Practice.PANEL, () => {
      if (!fromList) return;
      fromList = false;
      setOpen(true);
    });
  }

  async function init() {
    bind();
    /* the drill banks load on first open (Practice.open / Practice.ensure),
       not at boot */
  }

  /* Bound at definition, not at boot: the control is on screen the moment the
     transcript is, and waiting for the banks to load before it answers a tap
     made the first tap of a cold start do nothing. */
  bind();

  return {init, toggle, setOpen, choose, isOpen: () => open};
})();

/* The account panel's "what keeps slipping" list. It is a view of one file,
   the error log, and it routes straight into the drill for a class. */
const Slip = (() => {
  function ranked() { return ErrorLog.rank(ErrorLog.read()); }

  function html() {
    const rows = ranked().slice(0, 4);
    if (!rows.length) {
      return '<div class="hslip"><p class="empty fa" dir="rtl" lang="fa">هنوز چیزی ثبت نشده؛ سنجش سطح، ' +
        'آزمون هفتگی و تمرین‌ها این فهرست را می‌سازند.</p></div>';
    }
    return '<div class="hslip">' + rows.map((r) =>
      '<div class="hsliprow"><span class="n">' + escapeHtml(r.en) +
      '<i lang="fa" dir="rtl">' + escapeHtml(r.fa || '') + '</i></span>' +
      '<span class="c">' + r.count + '×</span>' +
      '<button type="button" data-slip="' + escapeHtml(r.key) + '">تمرین</button></div>')
      .join('') + '</div>';
  }

  /* Only the page that is on screen needs repainting; this is called from a
     drill on a tab Home cannot see. */
  function refresh() {
    const host = document.getElementById('hslip');
    if (host) host.innerHTML = html();
  }

  /* The rows are inside Home, which repaints itself on every change, so the
     routing is delegated from the document rather than bound to the buttons
     that are about to be replaced. */
  function init() {
    document.addEventListener('click', (e) => {
      if (!e.target || !e.target.closest) return;
      const btn = e.target.closest('[data-slip]');
      if (!btn) return;
      Practice.open('slip', btn.dataset.slip);
    });
  }

  return {html, refresh, ranked, init};
})();

/* --- learning path: pure, executed by tools/check_path.py ---------------
   One structure for every CEFR level, filled in for one of them. A level is a
   course, a course is units, a unit is lessons, a lesson is explanation,
   examples, guided practice and exercises. Nothing here knows the letter A1:
   the page reads path.json, and the next level is a second entry in
   `courses` with the same shape.

   What the model does and the view does not:
     - where the learner starts, read from the level check's own result
     - what a level's status is (current, done, locked, awaiting)
     - lesson and skill progress over a course
     - the exam paper: the same questions the same way for every skill
     - marking: objective answers, the writing rubric the level check already
       uses, and the recogniser's word match for speaking
   ==========================================================================*/
const PathModel = {
  ORDER: ['PRE', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
  SKILLS: ['grammar', 'vocabulary', 'reading', 'listening', 'writing', 'speaking'],
  PASS: 0.6,
  FLOOR: 0.5,

  /* The starting level is the level check's own overall band, never a guess and
     never a default of A1. A paper that scored below the first band is
     reported as 'Pre-A1' and opens on the PRE card - the name and the id are
     both accepted, because the assessment writes one and path.json the other. */
  startLevel(result) {
    const raw = result && (result.overall || result.band);
    const id = raw == null ? '' : String(raw).trim().toUpperCase();
    if (id === 'PRE' || id === 'PRE-A1' || id === 'PRE A1') return 'PRE';
    return this.ORDER.indexOf(id) >= 0 ? id : 'PRE';
  },

  /* done     - its final exam has been passed
     current  - the learner's assessed level, and there is a course for it
     awaiting - a level whose curriculum is not written: the assessed level
                itself, or the level that follows one the learner has passed
     available- a lower level with a course, open to revisit
     past     - a lower level with no course: behind them, nothing to open
     locked   - above the learner, and nothing has been passed to reach it

     `nearest` is the level a learner who has nothing to start should be
     offered: when the assessed level's own course is not written yet (Pre-A1
     today) the nearest written level above it is open, under its own name and
     with its own button - an offer, not a redirect. Everything else above the
     learner stays locked. */
  status(id, start, hasCourse, passed, belowPassed, nearest = null) {
    if (passed) return 'done';
    const at = this.ORDER.indexOf(id);
    const from = this.ORDER.indexOf(start);
    if (at < 0 || from < 0) return 'locked';
    if (id === start) return hasCourse ? 'current' : 'awaiting';
    if (at < from) return hasCourse ? 'available' : 'past';
    /* Passing the level directly below opens this one: with a course it is
       open to start, and without one it is the next space, waiting for its
       curriculum. Only the level immediately below counts, so a pass at A1
       never opens B1. */
    if (belowPassed && hasCourse) return 'available';
    if (!hasCourse && belowPassed) return 'awaiting';
    if (hasCourse && nearest && id === nearest) return 'available';
    return 'locked';
  },

  /* Flat lesson list with its unit attached, in curriculum order. */
  lessons(course) {
    const out = [];
    (course && course.units ? course.units : []).forEach((u) => {
      (u.lessons || []).forEach((l) => out.push({unit: u, lesson: l}));
    });
    return out;
  },

  /* A lesson counts as done when its record says so; the record is written by
     the lesson page only after its exercises are checked and passed. */
  done(prog, lessonId) {
    const lv = prog && prog.lessons ? prog.lessons[lessonId] : null;
    return !!(lv && lv.done);
  },

  stats(course, prog) {
    const rows = this.lessons(course);
    const bySkill = {};
    this.SKILLS.forEach((s) => { bySkill[s] = {done: 0, total: 0}; });
    let done = 0;
    rows.forEach((row) => {
      const s = row.lesson.skill === 'review' ? null : row.lesson.skill;
      if (s && bySkill[s]) bySkill[s].total += 1;
      if (this.done(prog, row.lesson.id)) {
        done += 1;
        if (s && bySkill[s]) bySkill[s].done += 1;
      }
    });
    return {
      total: rows.length, done: done,
      share: rows.length ? done / rows.length : 0,
      bySkill: bySkill,
      complete: rows.length > 0 && done === rows.length,
    };
  },

  /* Every exam question, flattened, with a stable id and the skill it belongs
     to. Reading questions live inside a passage group; listening items carry
     their own sentence to speak. */
  paper(exam) {
    const out = [];
    ((exam && exam.sections) || []).forEach((section) => {
      (section.items || []).forEach((item, i) => {
        if (section.skill === 'reading') {
          (item.questions || []).forEach((q, k) => out.push({
            id: 'reading.' + i + '.' + k, skill: 'reading', kind: 'mcq',
            item: q, passage: item,
          }));
        } else {
          out.push({id: section.skill + '.' + i, skill: section.skill,
                    kind: item.kind, item: item});
        }
      });
    });
    return out;
  },

  answerRight(item, value) {
    if (!item) return false;
    if (item.kind === 'gap') {
      const norm = (x) => SayMatch.clean(String(x == null ? '' : x));
      const wanted = (item.answer || []).map(norm);
      return wanted.indexOf(norm(value)) >= 0;
    }
    return Number(value) === Number(item.answer);
  },

  /* The writing rubric is the level check's own: length, sentences, one
     required link, and fewer than two slips. Reusing it keeps one standard for
     writing in the whole app instead of two. The sentence count rises with the
     level, so a B1 task is not marked as if it were A1. */
  SENTENCES: {PRE: 3, A1: 3, A2: 4, B1: 5, B2: 6, C1: 6, C2: 6},

  writingScore(item, text, level) {
    const band = item.band || level || 'A1';
    const sentences = this.SENTENCES[band] || 3;
    const bank = {writingScale: {[band]: {words: item.words || 30, sentences: sentences}}};
    return (window.Level && window.Level.markWriting)
      ? window.Level.markWriting(bank, {band: band, needs: item.needs || []}, text || '')
      : {points: 0, total: 4, parts: [], words: 0, sentences: 0, slips: []};
  },

  /* Speaking is marked only from words the device actually heard. An empty
     transcript is not a zero - it is no evidence at all. */
  speakingScore(items, heard) {
    const marks = items.map((item, i) => {
      const said = (heard || {})[i] || '';
      const cmp = SayMatch.compare(item.say, said);
      return {id: 'speaking.' + i, said: said, percent: cmp.percent,
              right: cmp.right, total: cmp.total, missing: cmp.missing,
              empty: cmp.empty};
    });
    const assessed = marks.length > 0 && marks.every((m) => !m.empty);
    const share = marks.length
      ? marks.reduce((n, m) => n + m.percent, 0) / (marks.length * 100) : 0;
    return {assessed: assessed, share: share, marks: marks};
  },

  /* One number per skill, then the paper's own rule: 60% overall, 50% in every
     skill, and speaking actually measured. */
  grade(exam, answers, texts, heard, level) {
    const out = {skills: {}, missing: []};
    const paper = this.paper(exam);
    const objective = (skill) => {
      const rows = paper.filter((q) => q.skill === skill);
      const right = rows.filter((q) => this.answerRight(q.item, (answers || {})[q.id])).length;
      return {right: right, total: rows.length,
              share: rows.length ? right / rows.length : 0, assessed: true};
    };
    ['grammar', 'vocabulary', 'reading', 'listening'].forEach((s) => {
      out.skills[s] = objective(s);
    });
    const writing = (exam.sections.find((x) => x.skill === 'writing') || {}).items || [];
    const wMarks = writing.map((item, i) => this.writingScore(item, (texts || {})[i], level));
    const wRight = wMarks.reduce((n, m) => n + m.points, 0);
    const wTotal = wMarks.reduce((n, m) => n + m.total, 0);
    out.skills.writing = {right: wRight, total: wTotal,
                          share: wTotal ? wRight / wTotal : 0, assessed: true,
                          marks: wMarks};
    const sayItems = (exam.sections.find((x) => x.skill === 'speaking') || {}).items || [];
    const sp = this.speakingScore(sayItems, heard);
    out.skills.speaking = {right: 0, total: sayItems.length,
                           share: sp.share, assessed: sp.assessed, marks: sp.marks};
    const shares = this.SKILLS.map((s) => out.skills[s].share);
    out.overall = shares.reduce((n, x) => n + x, 0) / shares.length;
    this.SKILLS.forEach((s) => {
      const r = out.skills[s];
      r.passed = r.assessed && r.share >= this.FLOOR;
      if (!r.assessed) out.missing.push(s);
    });
    out.pass = out.overall >= this.PASS && out.missing.length === 0 &&
      this.SKILLS.every((s) => out.skills[s].passed);
    return out;
  },

  /* Which lessons to send someone back to, given the skills they missed. */
  recommend(course, prog, weak) {
    const wants = weak && weak.length ? weak : [];
    if (!wants.length) return [];
    const rows = this.lessons(course).filter((r) => wants.indexOf(r.lesson.skill) >= 0);
    /* Lessons not done yet first. When the weak skill's lessons are all done,
       the advice is still the right one - go back to them - so an empty list
       is only for a skill the course does not teach. */
    const open = rows.filter((r) => !this.done(prog, r.lesson.id));
    return (open.length ? open : rows).slice(0, 4).map((r) => r.lesson);
  },
};

/* The Learning Path page: seven level spaces, one written course, and the
   final examination that closes it. The markup it draws is generated from
   path.json, so the page has no A1 in it - adding A2 is adding a course. */
const Path = (() => {
  const PANEL = 'pathpanel';
  const KEY = 'fluentify.path.v1';
  const LEVEL_KEY = 'fluentify.level.v2.result';
  const SKILL = {
    grammar: ['Grammar', 'گرامر'], vocabulary: ['Vocabulary', 'واژگان'],
    reading: ['Reading', 'خواندن'], listening: ['Listening', 'شنیدن'],
    writing: ['Writing', 'نوشتن'], speaking: ['Speaking', 'گفتن'],
    review: ['Review', 'مرور'],
  };
  const STATE = {
    done: ['Passed', 'قبول‌شده'], current: ['Your level', 'سطح تو'],
    awaiting: ['Curriculum not written yet', 'برنامهٔ درسی هنوز نوشته نشده'],
    available: ['Open to revisit', 'برای مرور باز است'],
    past: ['Below your level', 'پایین‌تر از سطح تو'],
    locked: ['Opens later', 'بعداً باز می‌شود'],
  };

  let bank = null, loading = null, failed = '';
  let screen = 'levels', levelId = null, unitId = null, lessonId = null;
  let draft = null, examDraft = null, report = null, checked = false;
  /* The level's essay lives in path progress; this is only the text while it
     is being typed, so a rerender does not fight the caret. */
  let essayDraft = null;

  const body = () => document.getElementById('pathbody');
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const fa = (s) => '<span class="fa" dir="rtl" lang="fa">' + esc(s) + '</span>';
  /* The route's own glyph: a path from a dot at the foot to a dot at the top,
     drawn beside the kicker so this page opens the way the others do. */
  const MARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5.2 18.6c0-4.4 3.6-5 7.3-5 3.5 0 6.3-.9 6.3-4.2"/>' +
    '<circle cx="5.2" cy="18.6" r="1.7"/><circle cx="18.8" cy="9.4" r="1.7"/></svg>';
  const read = (k, d) => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }
    catch (e) { return d; }
  };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private */ } };
  const pct = (x) => Math.round((x || 0) * 100) + '%';
  const bar = (share, extra) => '<span class="path-bar' + (extra ? ' ' + extra : '') +
    '" role="presentation"><i style="width:' + pct(share) + '"></i></span>';

  /* ------------------------------------------------------------ progress */

  function all() {
    const raw = read(KEY, null);
    const out = raw && typeof raw === 'object' ? raw : {};
    out.v = 1;
    out.levels = out.levels && typeof out.levels === 'object' ? out.levels : {};
    out.exams = Array.isArray(out.exams) ? out.exams : [];
    return out;
  }

  function prog(id) {
    const a = all();
    const p = a.levels[id] || (a.levels[id] = {lessons: {}, passed: false, at: 0});
    p.lessons = p.lessons && typeof p.lessons === 'object' ? p.lessons : {};
    return p;
  }

  function patch(id, fn) {
    const a = all();
    const p = a.levels[id] || (a.levels[id] = {lessons: {}, passed: false});
    fn(p, a);
    a.levels[id] = p;
    save(KEY, a);
  }

  function placement() { return read(LEVEL_KEY, null); }
  function start() { return PathModel.startLevel(placement()); }

  /* --------------------------------------------------------------- data */

  /* The shelf reads the level index only. Each course's full text (units,
     explanations, practice, exam) is fetched the first time that level is
     opened and kept for the rest of the run. */
  const fullCourses = new Set();
  const courseRequests = new Map();

  function load() {
    if (bank) return Promise.resolve(bank);
    if (loading) return loading;
    /* Through loadJSON, because that is the one call the offline build
       rewrites: on the web it is a request for /api/path, in the APK it is the
       same file out of data/. */
    loading = loadJSON('path').then((data) => {
      if (!data || !(data.levels || []).length) throw new Error('path.json is empty');
      bank = data;
      /* An older whole-file copy (offline package) already carries every
         course; do not ask for a chunk that is already here. */
      Object.keys(data.courses || {}).forEach((id) => {
        const c = data.courses[id];
        if (c && c.exam && Array.isArray(c.exam.sections) && c.exam.sections.length) fullCourses.add(id);
      });
      failed = '';
      return data;
    }).catch((e) => {
      failed = String((e && e.message) || e);
      loading = null;
      return null;
    });
    return loading;
  }

  const course = (id) => (bank && bank.courses ? bank.courses[id] : null) || null;
  const levelRow = (id) => ((bank && bank.levels) || []).find((l) => l.id === id) || null;

  function loadCourse(id) {
    if (!id) return Promise.resolve(null);
    if (fullCourses.has(id)) return Promise.resolve(course(id));
    if (courseRequests.has(id)) return courseRequests.get(id);
    const request = fetch('/api/path?id=' + encodeURIComponent(String(id)), {
      headers: typeof authHeaders === 'function' ? authHeaders() : {},
    }).then((r) => (r.ok ? r.json() : null)).then((data) => {
      const c = data && data.course;
      if (!c || !bank) return null;
      bank.courses = bank.courses || {};
      bank.courses[id] = c;
      fullCourses.add(id);
      /* The next level in the path is the next likely open: let the worker
         keep it during idle time. */
      const at = PathModel.ORDER.indexOf(id);
      const next = at >= 0 ? PathModel.ORDER[at + 1] : '';
      if (next && course(next) && typeof IdlePrefetch !== 'undefined') {
        IdlePrefetch.add(['api/path?id=' + encodeURIComponent(next)]);
      }
      return c;
    }).catch(() => null).finally(() => { courseRequests.delete(id); });
    courseRequests.set(id, request);
    return request;
  }

  /* A learner placed on a level whose course is not written yet (Pre-A1 today)
     has nothing to open there. The nearest written level above is offered, by
     name and with its own button - the assessed card is not replaced, and the
     learner is not moved without being told. */
  const nearestOffer = (here) => {
    const from = PathModel.ORDER.indexOf(here);
    if (!here || from < 0 || course(here)) return null;
    const above = ((bank && bank.levels) || [])
      .filter((l) => PathModel.ORDER.indexOf(l.id) > from && course(l.id));
    above.sort((a, b) => PathModel.ORDER.indexOf(a.id) - PathModel.ORDER.indexOf(b.id));
    return above.length ? above[0].id : null;
  };

  /* ------------------------------------------------------------- chrome */

  /* The tile exists only after the level check has been taken: a learning path
     with no placement would be a path from nowhere. */
  function sync() {
    const tile = document.getElementById('pathtoggle');
    if (!tile) return;
    const result = placement();
    tile.hidden = !(result && result.overall !== undefined);
    const badge = document.getElementById('pathbadge');
    if (badge && result) {
      badge.textContent = PathModel.startLevel(result);
      badge.hidden = false;
    }
  }

  function open() {
    load().then(() => {
      if (failed) return paintFailed();
      screen = 'levels';
      render();
    });
  }

  /* -------------------------------------------------------------- pages */

  function render() {
    const host = body();
    if (!host) return;
    if (failed) { paintFailed(); return; }
    /* A level page needs that level's course chunk. The shelf has only a
       skeleton, so the full course is read before the first paint of it. */
    if (screen !== 'levels' && levelId && !fullCourses.has(levelId)) {
      if (courseRequests.has(levelId)) return;
      const want = levelId;
      host.innerHTML = '<div class="path-wrap"><p class="path-empty">Opening the course… ' +
        '<span class="fa" dir="rtl" lang="fa">درس‌ها باز می‌شوند…</span></p></div>';
      loadCourse(want).then((c) => {
        if (!c) {
          failed = 'The course could not be read.';
          paintFailed();
          return;
        }
        if (levelId !== want) return;
        render();
      });
      return;
    }
    if (screen === 'essay') return paintEssay();
    if (screen === 'lesson') return paintLesson();
    if (screen === 'exam') return paintExam();
    if (screen === 'report') return paintReport();
    if (screen === 'level') return paintLevel();
    return paintLevels();
  }

  function paintFailed() {
    const host = body();
    if (host) {
      host.innerHTML = '<div class="path-wrap"><p class="path-empty">' +
        'The learning path could not be read: ' + esc(failed) + '</p></div>';
    }
  }

  function paintLevels() {
    faFirst = false;
    const host = body();
    const here = start();
    const offer = nearestOffer(here);
    const cards = ((bank && bank.levels) || []).map((lv) => {
      const c = course(lv.id);
      const p = prog(lv.id);
      const below = PathModel.ORDER[PathModel.ORDER.indexOf(lv.id) - 1];
      const state = PathModel.status(lv.id, here, !!c, !!p.passed,
        !!(below && prog(below).passed), offer);
      const st = PathModel.stats(c, p);
      /* A course below the learner is open to revisit; one above the learner
         was opened by passing the level below it, so it is next in the path
         rather than something being revisited. */
      const ahead = PathModel.ORDER.indexOf(lv.id) > PathModel.ORDER.indexOf(here);
      const stateText = state === 'available' && ahead
        ? ['Next in the path', 'قدم بعدی مسیر'] : STATE[state];
      const action = state === 'current' || state === 'available'
        ? '<button type="button" class="path-btn" data-path="level" data-id="' + lv.id + '">' +
          (state === 'current' ? 'Start learning'
            : ahead ? 'Start this level' : 'Open this level') + '</button>'
        : state === 'done'
          ? '<button type="button" class="path-btn ghost" data-path="level" data-id="' +
            lv.id + '">Review the course</button>'
          : '<button type="button" class="path-btn" disabled>' +
            (state === 'awaiting' ? 'Coming soon'
              : state === 'past' ? 'Not available' : 'Locked') + '</button>';
      const note = state === 'awaiting'
        ? (lv.id === here
          ? '<p class="plv-note">Your assessed level. Its curriculum has not been written yet — ' +
            'the courses below are the ones that exist today.</p>'
          : '<p class="plv-note">Next level: the one below is passed. Its curriculum is not ' +
            'written yet.</p>')
        : state === 'locked'
          ? '<p class="plv-note">Opens after the level below is passed.</p>'
          : state === 'past'
            ? '<p class="plv-note">Below the level this assessment placed you at.</p>'
            : state === 'available' && lv.id === offer
              ? '<p class="plv-note">The written course to start with; your own '
                + 'level\u2019s curriculum is still being written.</p>'
              : '';
      return '<article class="plv plv-' + state + '">' +
          '<div class="plv-top"><span class="plv-badge">' + esc(lv.label) + '</span>' +
            '<span class="plv-state">' + esc(stateText[0]) + ' ' + fa(stateText[1]) + '</span>' +
          '</div>' +
          '<h4 class="plv-name" dir="ltr">' + esc(lv.name.en) +
            '<span class="plv-fa">' + esc(lv.name.fa) + '</span></h4>' +
          (earlyFa(lv.id, null)
            ? '<p class="plv-can fa" dir="rtl" lang="fa">' + esc(lv.can.fa) + '</p>' +
              '<p class="plv-can" dir="ltr">' + esc(lv.can.en) + '</p>'
            : '<p class="plv-can" dir="ltr">' + esc(lv.can.en) + '</p>' +
              '<p class="plv-can fa" dir="rtl" lang="fa">' + esc(lv.can.fa) + '</p>') +
          note +
          (c ? '<div class="plv-prog">' + bar(st.share) + '</div>' +
            '<p class="plv-foot" dir="ltr">' + (c.units || []).length + ' units · ' +
            st.total + ' lessons · six skills</p>' +
            '<p class="plv-foot" dir="ltr">' + st.done + ' done' +
            (p.passed ? ' · passed' : '') + '</p>' : '') +
          '<div class="plv-actions">' + action + '</div>' +
        '</article>';
    }).join('');

    /* The band answers the one question the grid cannot: what should I open
       now? It names the level the learner is on - or, when that curriculum is
       not written, the written level offered instead - and gives the single
       next action. */
    const target = course(here) ? here : offer;
    const tRow = target ? levelRow(target) : null;
    const tC = target ? course(target) : null;
    const tP = target ? prog(target) : null;
    const tSt = PathModel.stats(tC, tP);
    const band = (tRow && tC)
      ? '<div class="path-band">' +
          '<div class="path-band-l">' +
            '<p class="path-band-k">Your level · ' +
              '<span class="fa" dir="rtl" lang="fa">سطح تو</span></p>' +
            '<p class="path-band-v" dir="ltr">' + esc(tRow.label) + ' · ' +
              esc(tRow.name.en) + '</p>' +
            '<p class="path-band-s" dir="ltr">' + tSt.done + ' of ' + tSt.total +
              ' lessons · ' + (tP.passed ? 'examination passed' : 'examination not yet passed') +
            '</p>' +
          '</div>' +
          '<div class="path-band-m">' + bar(tSt.share, 'big') +
            '<p class="path-band-p" dir="ltr">' + pct(tSt.share) + ' of the course complete</p>' +
          '</div>' +
          '<div class="path-band-r"><button type="button" class="path-btn" ' +
            'data-path="level" data-id="' + tRow.id + '">' +
            (tP.passed ? 'Review the course' : tSt.done ? 'Continue' : 'Start learning') +
          '</button></div>' +
        '</div>'
      : '';

    /* C2 is the last course in the path, so passing it is the one thing that
       leaves nothing above the learner. Say so instead of letting the grid
       simply end. */
    const endBand = prog('C2').passed
      ? '<div class="path-done" dir="ltr">' +
          '<b>You have finished the learning path — Pre-A1 through C2.</b>' +
          '<p>Every course is open to revisit, and your final examination result ' +
          'stays on the C2 level page. ' +
          '<span class="fa" dir="rtl" lang="fa">مسیر یادگیری را تمام کردی — از ' +
          'Pre-A1 تا C2. همهٔ دوره‌ها برای مرور باز می‌مانند و نتیجهٔ آزمون پایانی ' +
          'در صفحهٔ C2 می‌ماند.</span></p>' +
        '</div>'
      : '';

    host.innerHTML = '<div class="path-wrap">' +
      '<div class="path-head">' +
        '<p class="path-kicker"><span class="path-mark">' + MARK + '</span>' +
          '<span>Learning path · <bdi class="fa" dir="rtl" lang="fa">مسیر یادگیری</bdi></span></p>' +
        '<div class="path-facts">' +
          '<div><b>' + ((bank && bank.levels) || []).length + '</b><span>levels in the path</span></div>' +
          '<div><b>' + PathModel.SKILLS.length + '</b><span>skills in every examination</span></div>' +
          '<div><b>33</b><span>marks, 60% to pass</span></div>' +
          '<div><b>50%</b><span>needed in each skill</span></div>' +
        '</div>' +
      '</div>' +
      band +
      endBand +
      '<div class="plv-grid">' + cards + '</div>' +
    '</div>';
  }

  /* Persian first for the first steps: a Pre-A1 learner knows no English
     yet, and about the first third of A1 is still that learner. Persian
     leads and English follows as the small learning line - not the other
     way round, and never Persian only: the English is the lesson. */
  function earlyFa(lid, idx) {
    if (lid === 'PRE') return true;
    if (lid !== 'A1') return false;
    const c = course('A1');
    const flat = c ? PathModel.lessons(c) : [];
    return idx == null || idx < Math.ceil(flat.length * 0.3);
  }

  /* One en/fa pair, ordered for the learner: faFirst puts the Persian line
     first and the English second. */
  /* A learner who knows no English yet needs the voice slow. Pre-A1 and
     the first part of A1 — the same lessons that read Persian first — play
     at 0.72, about a quarter slower than the normal 0.95. Later levels
     keep the normal speed. */
  function playRate() {
    return faFirst ? 0.72 : 0.95;
  }

  function pairHtml(enHtml, faHtml) {
    return faFirst ? faHtml + enHtml : enHtml + faHtml;
  }
  let faFirst = false;

  function paintLevel() {
    const host = body();
    const lv = levelRow(levelId);
    const c = course(levelId);
    if (!lv || !c) { screen = 'levels'; return paintLevels(); }
    const p = prog(levelId);
    const st = PathModel.stats(c, p);
    const passed = !!p.passed;
    const last = (p.exams || []).slice(-1)[0];

    const skills = PathModel.SKILLS.map((s) => {
      const row = st.bySkill[s];
      const share = row.total ? row.done / row.total : 0;
      return '<div class="psk"><div class="psk-top"><span class="psk-name">' +
          esc(SKILL[s][0]) + ' · ' + esc(SKILL[s][1]) + '</span>' +
        '<span class="psk-num" dir="ltr">' + row.done + '/' + row.total + ' lessons</span></div>' +
        bar(share) + '</div>';
    }).join('');

    const flatAll = PathModel.lessons(c);
    const units = (c.units || []).map((u, ui) => {
      const rows = (u.lessons || []).map((l, li) => {
        faFirst = earlyFa(levelId, flatAll.findIndex((r) => r.lesson.id === l.id));
        const done = PathModel.done(p, l.id);
        const rec = p.lessons[l.id];
        return '<li class="plesson' + (done ? ' done' : '') + '">' +
          '<span class="pdot" aria-hidden="true">' + (done ? '✓' : (ui * 3 + li + 1)) + '</span>' +
          '<button type="button" class="plesson-main" data-path="lesson" data-id="' + l.id + '">' +
            pairHtml('<span class="plesson-title" dir="ltr">' + esc(l.title.en) + '</span>',
              '<span class="plesson-fa">' + esc(l.title.fa) + '</span>') +
          '</button>' +
          '<span class="pskill pskill-' + l.skill + '">' + esc(SKILL[l.skill][0]) + '</span>' +
          '<span class="plesson-score" dir="ltr">' +
            (rec && rec.done ? Math.round((rec.right / Math.max(1, rec.total)) * 100) + '%' : '') +
          '</span>' +
        '</li>';
      }).join('');
      const unitDone = (u.lessons || []).filter((l) => PathModel.done(p, l.id)).length;
      const unitAll = (u.lessons || []).length;
      return '<section class="punit">' +
        '<header class="punit-head">' +
          '<span class="punit-badge" aria-hidden="true">' + (ui + 1) + '</span>' +
          '<div class="punit-head-t">' +
            '<span class="punit-n">Unit ' + (ui + 1) + '</span>' +
            '<h4 class="punit-title" dir="ltr">' + esc(u.title.en) +
            '<span class="punit-fa">' + esc(u.title.fa) + '</span></h4>' +
            (earlyFa(levelId, flatAll.findIndex((r) => r.lesson.id === (u.lessons[0] || {}).id))
              ? '<p class="punit-goal fa" dir="rtl" lang="fa">' + esc(u.goal.fa) + '</p>' +
                '<p class="punit-goal" dir="ltr">' + esc(u.goal.en) + '</p>'
              : '<p class="punit-goal" dir="ltr">' + esc(u.goal.en) + '</p>' +
                '<p class="punit-goal fa" dir="rtl" lang="fa">' + esc(u.goal.fa) + '</p>') +
          '</div>' +
          '<span class="punit-count" dir="ltr">' + unitDone + '/' + unitAll + ' done</span>' +
        '</header>' +
        '<ol class="plessons">' + rows + '</ol></section>';
    }).join('');

    const exam = c.exam || {};
    const left = st.total - st.done;
    const examCard = passed
      ? '<div class="pexam pexam-done">' +
          '<div><p class="pexam-k">Final examination</p>' +
          '<p class="pexam-t" dir="ltr">Passed' + (last ? ' at ' + pct(last.overall) : '') + '</p></div>' +
          '<button type="button" class="path-btn ghost" data-path="exam" data-id="' + levelId + '">Retake</button>' +
        '</div>'
      : left > 0
        ? '<div class="pexam">' +
            '<div><p class="pexam-k">Final examination</p>' +
            '<p class="pexam-t" dir="ltr">' + left + ' lesson' + (left === 1 ? '' : 's') +
              ' left before the examination opens</p></div>' +
            '<span class="pexam-lock" aria-hidden="true">🔒</span>' +
          '</div>'
        : '<div class="pexam pexam-ready">' +
            '<div><p class="pexam-k">Final examination</p>' +
            '<p class="pexam-t" dir="ltr">All lessons done. Six skills, one paper.</p></div>' +
            '<button type="button" class="path-btn" data-path="exam" data-id="' + levelId + '">Open the exam</button>' +
          '</div>';

    /* The level's own essay. It is not another lesson - it is the one place
       the level's vocabulary and its grammar have to come out together, in the
       learner's own sentences - so it sits beside the examination rather than
       inside the unit list, and writing it is offered from the moment the
       level opens. */
    const essaySpec = Essay.spec(levelId);
    const essayRec = p.essay && typeof p.essay.text === 'string' ? p.essay : null;
    const essayMark = essayRec ? Essay.mark(essayRec.text, essaySpec) : null;
    const essayCard = '<div class="pcard pessay-card">' +
      '<p class="pcard-h">Essay · <span class="fa" dir="rtl" lang="fa">انشا</span></p>' +
      '<p class="pnext-u" dir="ltr">' + esc(essaySpec.title_en) + '</p>' +
      (essayMark
        ? '<p class="pnext-s" dir="ltr">' + essayMark.words + ' words · ' + essayMark.percent +
            '% rubric' + (essayMark.passed ? ' · complete' : ' · not finished') + '</p>' +
          '<button type="button" class="path-btn ghost" data-path="essay" data-id="' + levelId +
            '">Read and rewrite</button>'
        : '<p class="pnext-s" dir="ltr">One paragraph of your own, at least ' + essaySpec.minWords +
            ' words, using this level\'s words.</p>' +
          '<button type="button" class="path-btn" data-path="essay" data-id="' + levelId +
            '">Write the essay</button>') +
      '<p class="pnext-s fa" dir="rtl" lang="fa">یک بند با واژه‌های همین سطح بنویس.</p></div>';

    /* The one thing to do next: the first lesson not yet marked, and the
       examination once every lesson is. A dashboard that lists twenty-four
       lessons without saying which one to open is a table of contents, not a
       dashboard. */
    const rows = PathModel.lessons(c);
    const nextRow = rows.find((r) => !PathModel.done(p, r.lesson.id)) || null;
    const nextUnit = nextRow
      ? (c.units || []).indexOf(nextRow.unit) + 1 : 0;
    const nextCard = '<div class="pcard">' +
      '<p class="pcard-h">Recommended next · <span class="fa" dir="rtl" lang="fa">' +
        'قدم بعدی</span></p>' +
      (nextRow
        ? '<p class="pnext-u">Unit ' + nextUnit + ' · ' + esc(SKILL[nextRow.lesson.skill][0]) + '</p>' +
          '<p class="pnext-t" dir="ltr">' + esc(nextRow.lesson.title.en) + '</p>' +
          '<p class="pnext-s" dir="ltr">' + esc(nextRow.lesson.goal.en) + '</p>' +
          '<button type="button" class="path-btn" data-path="lesson" data-id="' +
            nextRow.lesson.id + '">Open the lesson</button>'
        : '<p class="pnext-t" dir="ltr">' +
            (passed ? 'Every lesson is done and the examination is passed.'
              : 'Every lesson is done. The paper is waiting.') + '</p>' +
          '<p class="pnext-s" dir="ltr">' +
            (passed ? 'You can retake it whenever you want a higher mark.'
              : 'The final examination covers all six skills at this level.') + '</p>' +
          '<button type="button" class="path-btn" data-path="exam" data-id="' + levelId + '">' +
            (passed ? 'Retake the exam' : 'Open the exam') + '</button>') +
      '</div>';

    host.innerHTML = '<div class="path-wrap">' +
      '<button type="button" class="path-back" data-path="home">← All levels</button>' +
      '<div class="path-head">' +
        '<p class="path-kicker">' + esc(lv.label) + ' · ' + esc(lv.name.en) + '</p>' +
        '<h2 class="path-h">' + esc(c.title.en) + ' <span class="path-h-fa">' + esc(c.title.fa) + '</span></h2>' +
        (earlyFa(levelId, null)
          ? '<p class="path-sub fa" dir="rtl" lang="fa">' + esc(c.blurb.fa) + '</p>' +
            '<p class="path-sub" dir="ltr">' + esc(c.blurb.en) + '</p>'
          : '<p class="path-sub" dir="ltr">' + esc(c.blurb.en) + '</p>' +
            '<p class="path-sub fa" dir="rtl" lang="fa">' + esc(c.blurb.fa) + '</p>') +
        '<div class="path-total"><div class="path-total-top"><span dir="ltr">Course progress</span>' +
          '<b dir="ltr">' + st.done + '/' + st.total + ' lessons · ' + pct(st.share) + '</b></div>' +
          bar(st.share, 'big') + '</div>' +
      '</div>' +
      '<div class="pldash">' +
        '<div class="pldash-main">' + units + '</div>' +
        '<aside class="pldash-side">' +
          '<div class="pcard"><p class="pcard-h">Six skills · ' +
            '<span class="fa" dir="rtl" lang="fa">شش مهارت</span></p>' + skills + '</div>' +
          examCard +
          essayCard +
          nextCard +
        '</aside>' +
      '</div>' +
    '</div>';
  }

  /* --------------------------------------------------------------- essay */

  /* One paragraph per level, drawn from the level's own task table. The rules
     are printed before a word is typed and are the same rules the mark uses,
     so the screen never moves the goalposts after the writing is done. */
  function paintEssay() {
    const host = body();
    const lv = levelRow(levelId);
    const spec = Essay.spec(levelId);
    if (!lv || !spec) { screen = 'level'; return paintLevel(); }
    const p = prog(levelId);
    const saved = p.essay && typeof p.essay.text === 'string' ? p.essay : null;
    const text = essayDraft != null ? essayDraft : (saved ? saved.text : '');
    const mark = Essay.mark(text, spec);
    const rules = mark.parts.map((part) =>
      '<li class="ess-rule' + (part.ok ? ' ok' : '') + '" data-essay-rule="' + part.id + '">' +
        '<span class="ess-tick" aria-hidden="true">' + (part.ok ? '✓' : '○') + '</span>' +
        '<span class="ess-rule-t" dir="ltr">' + esc(part.id === 'length' ? 'At least ' + spec.minWords + ' words'
          : part.id === 'paragraph' ? 'One paragraph'
          : part.id === 'sentences' ? 'At least ' + spec.minSentences + ' sentences'
          : part.id === 'vocabulary' ? 'Use ' + spec.need + ' of these words'
          : 'Few or no slips') + '</span>' +
        '<span class="ess-rule-n" dir="ltr">' + esc(part.note) + '</span>' +
      '</li>').join('');
    const words = (spec.targets || []).map((t) => {
      const used = mark.used.indexOf(t.en) >= 0;
      return '<span class="ess-word' + (used ? ' used' : '') + '">' + (used ? '✓ ' : '') +
        esc(t.en) + '<bdi class="fa" lang="fa" dir="rtl">' + esc(t.fa) + '</bdi></span>';
    }).join('');
    host.innerHTML = '<div class="path-wrap">' +
      '<button type="button" class="path-back" data-path="level" data-id="' + levelId +
        '">← ' + esc(lv.label) + '</button>' +
      '<div class="path-head"><p class="path-kicker">' + esc(lv.label) + ' · writing · ' +
        '<span class="fa" dir="rtl" lang="fa">نوشتن</span></p>' +
        '<h2 class="path-h">' + esc(spec.title_en) + ' <span class="path-h-fa">' +
          esc(spec.title_fa) + '</span></h2></div>' +
      '<section class="ess-card">' +
        '<p class="ess-prompt" dir="ltr">' + esc(spec.prompt_en) + '</p>' +
        '<p class="ess-prompt fa" dir="rtl" lang="fa">' + esc(spec.prompt_fa) + '</p>' +
        '<div class="ess-words">' + words + '</div>' +
        '<label class="ess-label" for="pathessay" dir="ltr">Your paragraph — ' +
          '<span class="fa" dir="rtl" lang="fa">بند تو</span></label>' +
        '<textarea id="pathessay" class="ess-area" data-essay dir="ltr" lang="en" rows="8" ' +
          'spellcheck="true" placeholder="' + esc(spec.hints_en[0]) + '">' + esc(text) + '</textarea>' +
        '<div class="ess-meter"><span data-essay-meter dir="ltr">' + mark.words + ' / ' +
          spec.minWords + ' words</span><span class="ess-hint" dir="ltr">' +
          esc(spec.hints_en.join(' ')) + '</span></div>' +
        '<ul class="ess-rubric">' + rules + '</ul>' +
        (mark.slips.length > 2 && mark.words
          ? '<p class="ess-note" dir="ltr">Slips visible in the text: ' +
            esc(mark.slips.slice(0, 3).join('; ')) + '</p>' : '') +
        '<div class="pfoot"><button type="button" class="path-btn" data-path="essay-save">' +
          'Save and mark</button>' +
          '<button type="button" class="path-btn ghost" data-path="level" data-id="' + levelId +
          '">Back to the course</button></div>' +
        (saved && mark.passed
          ? '<p class="ess-done-line" dir="ltr">Saved at ' + mark.words + ' words, ' +
            mark.percent + '% of the rubric. — <span class="fa" dir="rtl" lang="fa">' +
            'ذخیره شد.</span></p>' : '') +
      '</section></div>';
  }

  /* The essay is practice, not a gate: it saves whatever is written, and marks
     it. Only a paragraph that meets every rule is called complete, and the
     level card says which of the two it is. */
  function saveEssay() {
    if (!levelId) return;
    const spec = Essay.spec(levelId);
    const p = prog(levelId);
    const text = essayDraft != null ? essayDraft : ((p.essay && p.essay.text) || '');
    const mark = Essay.mark(text, spec);
    patch(levelId, (progRow) => {
      progRow.essay = {
        text: String(text).slice(0, 4000), at: Date.now(),
        words: mark.words, percent: mark.percent,
        passed: mark.passed, used: mark.used,
      };
    });
    essayDraft = null;
    render();
  }

  /* -------------------------------------------------------------- lesson */

  function begin(lid) {
    lessonId = lid;
    checked = false;
    draft = {answers: {}, texts: {}, heard: {}, say: {}};
    screen = 'lesson';
    render();
  }

  function currentLesson() {
    if (!levelId) return null;
    return PathModel.lessons(course(levelId)).find((r) => r.lesson.id === lessonId) || null;
  }

  function paintLesson() {
    const host = body();
    const row = currentLesson();
    if (!row) { screen = 'level'; return paintLevel(); }
    const l = row.lesson;
    const c = course(levelId);
    const idx = PathModel.lessons(c).findIndex((r) => r.lesson.id === lessonId);
    const rec = prog(levelId).lessons[lessonId];

    faFirst = earlyFa(levelId, PathModel.lessons(course(levelId)).findIndex((r) => r.lesson.id === lessonId));
    const explain = (l.explain || []).map((p) =>
      pairHtml('<p class="plx-en" dir="ltr">' + esc(p.en) + '</p>',
        '<p class="plx-fa fa" dir="rtl" lang="fa">' + esc(p.fa) + '</p>')).join('');

    const examples = (l.examples || []).map((e, i) =>
      '<li class="plex"><span class="plex-en" dir="ltr">' + esc(e.en) + '</span>' +
      '<span class="plex-fa">' + esc(e.fa) + '</span>' +
      '<button type="button" class="path-play" data-path="play" data-id="' + i +
        '" aria-label="Play this example">🔊</button></li>').join('');

    const passage = l.passage
      ? '<div class="ppass"><p class="ppass-t" dir="ltr">' + esc(l.passage.title.en) +
        '</p><p class="ppass-en" dir="ltr">' + esc(l.passage.text.en) + '</p>' +
        '<p class="ppass-fa fa" dir="rtl" lang="fa">' + esc(l.passage.text.fa) + '</p></div>'
      : '';

    const dialogue = l.dialogue
      ? '<div class="pdia"><p class="pdia-k" dir="ltr">Role-play · نقش‌بازی</p>' +
        l.dialogue.map((d) => '<div class="pdia-row"><span class="pdia-who">' + esc(d.who) +
          '</span><span class="pdia-en" dir="ltr">' + esc(d.en) + '</span>' +
          '<button type="button" class="path-play" data-path="dialogue" data-id="' +
          esc(d.en) + '" aria-label="Play this line">🔊</button>' +
          '<span class="pdia-fa">' + esc(d.fa) + '</span></div>').join('') + '</div>'
      : '';

    const guided = (l.guided || []).map((q, i) =>
      '<div class="pguide" data-guide="' + i + '"><p class="pq" dir="ltr">' +
      esc(q.prompt.en) + '</p><p class="pq-fa fa" dir="rtl" lang="fa">' + esc(q.prompt.fa) +
      '</p><div class="pops">' + q.options.map((o, k) =>
        '<button type="button" class="popt" data-guide-opt="' + i + '" data-k="' + k + '">' +
        '<span class="popt-k">' + 'ABCD'[k] + '</span>' + esc(o) + '</button>').join('') +
      '</div><p class="pwhy" hidden dir="ltr">' + esc(q.why.en) + ' <span class="fa" dir="rtl" ' +
      'lang="fa">' + esc(q.why.fa) + '</span></p></div>').join('');

    const exercises = (l.exercises || []).map((e, i) => exerciseHtml(e, i)).join('');

    const done = rec && rec.done;
    const flat = PathModel.lessons(c);
    const after = flat[idx + 1] || null;
    const unitNo = (c.units || []).indexOf(row.unit) + 1;
    const rail = '<aside class="plesson-rail">' +
      '<div class="pcard">' +
        '<p class="pcard-h">This lesson · <span class="fa" dir="rtl" lang="fa">این درس</span></p>' +
        '<p class="pnext-u">Unit ' + unitNo + ' · ' + esc(SKILL[l.skill][0]) + '</p>' +
        '<p class="pnext-t" dir="ltr">' + (idx + 1) + ' of ' + flat.length + ' in this level</p>' +
        '<p class="pnext-s" dir="ltr">' + (l.exercises || []).length + ' exercises · ' +
          (done ? 'marked done' : 'not yet done') + '</p>' +
      '</div>' +
      (after
        ? '<div class="pcard">' +
            '<p class="pcard-h">Next lesson · <span class="fa" dir="rtl" lang="fa">درس بعد</span></p>' +
            '<p class="pnext-t" dir="ltr">' + esc(after.lesson.title.en) + '</p>' +
            '<p class="pnext-s" dir="ltr">' + esc(SKILL[after.lesson.skill][0]) + ' · ' +
              esc(after.unit.title.en) + '</p>' +
            '<button type="button" class="path-btn ghost" data-path="lesson" data-id="' +
              after.lesson.id + '">Go to it</button>' +
          '</div>'
        : '<div class="pcard">' +
            '<p class="pcard-h">After this · <span class="fa" dir="rtl" lang="fa">بعد از این</span></p>' +
            '<p class="pnext-t" dir="ltr">The final examination</p>' +
            '<p class="pnext-s" dir="ltr">Six skills, thirty-three marks, one pass rule.</p>' +
            '<button type="button" class="path-btn ghost" data-path="exam" data-id="' +
              levelId + '">See the paper</button>' +
          '</div>') +
    '</aside>';

    host.innerHTML = '<div class="path-wrap pwide">' +
      '<button type="button" class="path-back" data-path="level" data-id="' + levelId +
        '">← ' + esc((levelRow(levelId) || {label: levelId}).label) + ' course</button>' +
      '<div class="path-head">' +
        '<p class="path-kicker">Lesson ' + (idx + 1) + ' of ' + flat.length +
          ' · ' + esc(SKILL[l.skill][0]) + '</p>' +
        '<h2 class="path-h" dir="ltr">' + esc(l.title.en) + '</h2>' +
        '<p class="path-h-fa">' + esc(l.title.fa) + '</p>' +
        pairHtml('<p class="path-sub" dir="ltr"><b>Goal:</b> ' + esc(l.goal.en) + '</p>',
          '<p class="path-sub fa" dir="rtl" lang="fa">' + esc(l.goal.fa) + '</p>') +
      '</div>' +
      '<div class="plesson-cols">' +
        '<div class="plesson-main">' +
          passage +
          '<section class="pblock"><h3 class="pblock-h" dir="ltr">Explanation</h3>' + explain + '</section>' +
          '<section class="pblock"><h3 class="pblock-h" dir="ltr">Examples</h3>' +
            '<ul class="plexs">' + examples + '</ul></section>' +
          dialogue +
          '<section class="pblock"><h3 class="pblock-h" dir="ltr">Guided practice</h3>' + guided + '</section>' +
          '<section class="pblock"><h3 class="pblock-h" dir="ltr">Exercises</h3>' +
            '<p class="pblock-sub" dir="ltr">Answer all of them, then check. 60% or more and ' +
            'the lesson is done.</p>' + exercises + '</section>' +
          '<div class="pfoot" id="pfoot">' +
            (done ? '<p class="pok-line">Done · ' + Math.round((rec.right / Math.max(1, rec.total)) * 100) +
              '% on the exercises</p>' : '') +
            '<button type="button" class="path-btn" data-path="check">Check my answers</button>' +
            (done ? '' : '<button type="button" class="path-btn ghost" data-path="finish" hidden>' +
              'Finish the lesson</button><button type="button" class="path-btn ghost" data-path="retry" ' +
              'hidden>Try again</button>') +
          '</div>' +
          '<div class="presult" id="presult" hidden></div>' +
        '</div>' +
        rail +
      '</div>' +
    '</div>';
    if (checked) checkLesson(false);
  }

  function exerciseHtml(e, i) {
    const head = '<div class="pex" data-ex="' + i + '"><div class="pex-top">' +
      '<span class="pex-n">' + (i + 1) + '</span>' +
      '<span class="pex-kind">' + esc({mcq: 'Choose', gap: 'Fill the gap', listen: 'Listen',
        write: 'Write', say: 'Say it'}[e.kind] || 'Exercise') + '</span></div>';
    if (e.kind === 'mcq') {
      return head + '<p class="pq" dir="ltr">' + esc(e.prompt.en) + '</p>' +
        '<p class="pq-fa fa" dir="rtl" lang="fa">' + esc(e.prompt.fa) + '</p><div class="pops">' +
        e.options.map((o, k) => '<button type="button" class="popt" data-ex-opt="' + i +
          '" data-k="' + k + '"><span class="popt-k">' + 'ABCD'[k] + '</span>' + esc(o) +
          '</button>').join('') + '</div><p class="pwhy" hidden dir="ltr">' + esc(e.why.en) +
        ' <span class="fa" dir="rtl" lang="fa">' + esc(e.why.fa) + '</span></p></div>';
    }
    if (e.kind === 'listen') {
      return head + '<button type="button" class="path-play big" data-path="playsay" data-id="' +
        i + '">🔊 Play</button><p class="pq" dir="ltr">' + esc(e.prompt.en) + '</p>' +
        '<p class="pq-fa fa" dir="rtl" lang="fa">' + esc(e.prompt.fa) + '</p><div class="pops">' +
        e.options.map((o, k) => '<button type="button" class="popt" data-ex-opt="' + i +
          '" data-k="' + k + '"><span class="popt-k">' + 'ABCD'[k] + '</span>' + esc(o) +
          '</button>').join('') + '</div><p class="pwhy" hidden dir="ltr">' + esc(e.why.en) +
        ' <span class="fa" dir="rtl" lang="fa">' + esc(e.why.fa) + '</span></p></div>';
    }
    if (e.kind === 'gap') {
      const parts = String(e.text).split('___');
      return head + '<p class="pq gapq" dir="ltr">' +
        esc(parts[0]) + '<input type="text" class="pgap" data-ex-gap="' + i +
        '" autocomplete="off" spellcheck="false" aria-label="Missing word">' +
        esc(parts.slice(1).join('___')) + '</p>' +
        (e.hint ? '<p class="phint" dir="ltr">' + esc(e.hint) + '</p>' : '') +
        '<p class="pwhy" hidden dir="ltr">' + esc(e.why.en) + ' <span class="fa" dir="rtl" ' +
        'lang="fa">' + esc(e.why.fa) + '</span></p></div>';
    }
    if (e.kind === 'write') {
      return head + '<p class="pq" dir="ltr">' + esc(e.task.en) + '</p>' +
        '<p class="pq-fa fa" dir="rtl" lang="fa">' + esc(e.task.fa) + '</p>' +
        '<p class="phint" dir="ltr">' + esc(e.tips.en) + ' · at least ' + e.words + ' words' +
        '</p><textarea class="pwrite" data-ex-write="' + i + '" rows="5" dir="ltr" ' +
        'aria-label="Your answer"></textarea>' +
        '<p class="pcount" data-count="' + i + '">0 words</p>' +
        '<p class="pwhy" hidden dir="ltr"></p></div>';
    }
    /* say */
    return head + '<p class="pq" dir="ltr">Say this aloud:</p>' +
      '<p class="psay" dir="ltr">' + esc(e.say) + '</p>' +
      '<p class="psay-fa fa" dir="rtl" lang="fa">' + esc(e.fa) + '</p>' +
      '<div class="prow"><button type="button" class="path-btn ghost" data-path="playsay" ' +
      'data-id="' + i + '">🔊 Hear it</button>' +
      '<button type="button" class="path-btn" data-path="say" data-id="' + i + '">🎤 Say it</button></div>' +
      '<p class="pheard" data-heard="' + i + '" dir="ltr"></p><p class="pwhy" hidden></p></div>';
  }

  /* ----------------------------------------------------------- checking */

  function exScore(e, i) {
    if (e.kind === 'write') {
      const m = PathModel.writingScore(e, draft.texts[i] || '', levelId);
      return m.total ? m.points / m.total : 0;
    }
    if (e.kind === 'say') {
      const c = SayMatch.compare(e.say, draft.heard[i] || '');
      return c.empty ? 0 : c.percent / 100;
    }
    return PathModel.answerRight(e, draft.answers[i]) ? 1 : 0;
  }

  function checkLesson(record) {
    const row = currentLesson();
    if (!row) return;
    const ex = row.lesson.exercises || [];
    /* A speaking exercise on a device with no recogniser is not a failed
       exercise - there is no way to hear the answer. It comes out of the
       denominator rather than out of the score, and the paper says so. The
       exam still requires the skill: this is only a lesson. */
    const canSay = typeof STT !== 'undefined' && STT.supported();
    const counted = ex.filter((e) => !(e.kind === 'say' && !canSay));
    let sum = 0, answered = 0;
    ex.forEach((e, i) => {
      const sc = exScore(e, i);
      if (counted.indexOf(e) >= 0) sum += sc;
      if (e.kind === 'write' || e.kind === 'say' ? !!(draft.texts[i] || draft.heard[i]) : draft.answers[i] != null) answered += 1;
      const node = document.querySelector('[data-ex="' + i + '"]');
      if (!node) return;
      node.classList.toggle('ok', sc >= 0.6);
      node.classList.toggle('bad', sc < 0.6);
      const why = node.querySelector('.pwhy');
      if (why) {
        why.hidden = false;
        if (e.kind === 'write') {
          const m = PathModel.writingScore(e, draft.texts[i] || '', levelId);
          why.innerHTML = m.parts.map((p) => (p.ok ? '✓ ' : '✗ ') + esc(p.note)).join(' · ');
        } else if (e.kind === 'say') {
          const c = SayMatch.compare(e.say, draft.heard[i] || '');
          why.textContent = c.empty ? 'Nothing was heard — try again or move on.'
            : c.right + ' of ' + c.total + ' words heard' +
              (c.missing.length ? ' · missing: ' + c.missing.join(', ') : '');
        }
      }
      const gaps = node.querySelector('.pgap');
      if (gaps && e.kind === 'gap') gaps.disabled = true;
      if (e.kind === 'mcq' || e.kind === 'listen') {
        [...node.querySelectorAll('[data-ex-opt]')].forEach((b) => {
          b.disabled = true;
          const k = Number(b.dataset.k);
          if (k === Number(e.answer)) b.classList.add('right');
          else if (Number(draft.answers[i]) === k) b.classList.add('wrong');
        });
      }
    });
    const total = counted.length || 1;
    const share = sum / total;
    const out = document.getElementById('presult');
    if (out) {
      out.hidden = false;
      out.innerHTML = '<p class="pres-h" dir="ltr">' + Math.round(share * 100) + '% · ' +
        answered + ' of ' + counted.length + ' answered</p>' +
        (counted.length < ex.length
          ? '<p class="pres-s" dir="ltr">The speaking exercise is not counted on this ' +
            'device: there is no speech recogniser to hear it.</p>' : '') +
        '<p class="pres-s" dir="ltr">' + (share >= 0.6
          ? 'That is enough to finish the lesson. The ones marked in red come back in the review line.'
          : 'Not yet: 60% finishes a lesson. Read the explanation again and try the red ones.') + '</p>';
    }
    const fin = document.querySelector('[data-path="finish"]');
    if (fin) fin.hidden = share < 0.6;
    const again = document.querySelector('[data-path="retry"]');
    if (again) again.hidden = false;
    checked = true;

    if (record && share >= 0.6) {
      const right = ex.reduce((n, e, i) =>
        n + (counted.indexOf(e) >= 0 && exScore(e, i) >= 0.6 ? 1 : 0), 0);
      patch(levelId, (p) => {
        p.lessons[lessonId] = {done: true, at: new Date().toISOString(),
                               right: right, total: counted.length};
      });
      screen = 'level';
      render();
      toast('Lesson complete · درس کامل شد', 2600);
    }
  }

  /* ----------------------------------------------------------- exam page */

  function startExam() {
    examDraft = {answers: {}, texts: {}, heard: {}};
    report = null;
    screen = 'exam';
    render();
  }

  function paintExam() {
    const host = body();
    const c = course(levelId) || {};
    const lv = levelRow(levelId) || {};
    const label = lv.label || levelId || '';
    const exam = c.exam || {};
    const paper = PathModel.paper(exam);
    const objective = paper.filter((q) => q.kind !== 'write' && q.kind !== 'say');
    const count = (skill) => (((exam.sections || []).find((s) => s.skill === skill) || {}).items || []).length;
    const tasks = count('writing') + ' writing ' + (count('writing') === 1 ? 'task · ' : 'tasks · ');
    const sections = (exam.sections || []).map((section) => {
      if (section.skill === 'reading') {
        return section.items.map((g, gi) =>
          '<div class="pexam-pass"><p class="ppass-t" dir="ltr">' + esc(g.passage.en) + '</p>' +
          '<p class="ppass-en" dir="ltr">' + esc(g.text.en) + '</p>' +
          '<p class="ppass-fa fa" dir="rtl" lang="fa">' + esc(g.text.fa) + '</p>' +
          (g.questions || []).map((q, k) => examQuestion(q, 'reading.' + gi + '.' + k, 'r' + gi + k)).join('') +
          '</div>').join('');
      }
      return (section.items || []).map((item, i) =>
        examQuestion(item, section.skill + '.' + i, section.skill + i, section.skill)).join('');
    }).join('');

    host.innerHTML = '<div class="path-wrap pwide">' +
      '<button type="button" class="path-back" data-path="level" data-id="' + levelId +
        '">← Back to the course</button>' +
      '<div class="path-head">' +
        '<p class="path-kicker">' + esc(label) + ' final examination · آزمون پایانی ' +
          esc(label) + '</p>' +
        '<h2 class="path-h">Six skills, one paper</h2>' +
        '<p class="path-sub" dir="ltr">' + esc(exam.blurb.en) + '</p>' +
        '<p class="path-sub fa" dir="rtl" lang="fa">' + esc(exam.blurb.fa) + '</p>' +
        '<p class="path-meta" dir="ltr">' + objective.length + ' marked questions · ' + tasks +
          count('speaking') + ' speaking ' + (count('speaking') === 1 ? 'task' : 'tasks') +
          ' · about ' + (exam.minutes || 35) + ' minutes</p>' +
      '</div>' +
      '<div class="pexam-paper">' + sections + '</div>' +
      '<div class="pfoot"><button type="button" class="path-btn" data-path="exam-submit">' +
        'Submit the paper</button></div>' +
    '</div>';
  }

  function examQuestion(item, id, key, skill) {
    const label = skill === 'listening'
      ? '<button type="button" class="path-play" data-path="playsay" data-id="' + id +
        '">🔊 Play</button>' : '';
    const kind = item.kind;
    if (kind === 'write') {
      return '<div class="pex" data-exam="' + id + '"><div class="pex-top"><span class="pex-n">' +
        '✎</span><span class="pex-kind">Write</span></div><p class="pq" dir="ltr">' +
        esc(item.task.en) + '</p><p class="pq-fa fa" dir="rtl" lang="fa">' + esc(item.task.fa) +
        '</p><p class="phint" dir="ltr">' + esc(item.tips.en) + ' · at least ' + item.words +
        ' words</p><textarea class="pwrite" data-exam-write="' + id + '" rows="5" dir="ltr" ' +
        'aria-label="Your answer"></textarea><p class="pcount" data-count="' + id + '">0 words</p></div>';
    }
    if (kind === 'say') {
      return '<div class="pex" data-exam="' + id + '"><div class="pex-top"><span class="pex-n">' +
        '🎤</span><span class="pex-kind">Speak</span></div><p class="pq" dir="ltr">' +
        esc(item.say) + '</p><p class="pq-fa fa" dir="rtl" lang="fa">' + esc(item.fa) + '</p>' +
        '<div class="prow"><button type="button" class="path-btn ghost" data-path="playsay" ' +
        'data-id="say:' + id + '">🔊 Hear it</button>' +
        '<button type="button" class="path-btn" data-path="exam-say" data-id="' + id +
        '">🎤 Say it</button></div><p class="pheard" data-exam-heard="' + id + '" dir="ltr"></p></div>';
    }
    const prompt = kind === 'listen' ? item.prompt : item.prompt;
    return '<div class="pex" data-exam="' + id + '"><div class="pex-top"><span class="pex-n">' +
      '?</span><span class="pex-kind">' + esc(SKILL[skill] ? SKILL[skill][0] : 'Question') +
      '</span></div>' + label + '<p class="pq" dir="ltr">' + esc(prompt.en) + '</p>' +
      '<p class="pq-fa fa" dir="rtl" lang="fa">' + esc(prompt.fa) + '</p><div class="pops">' +
      item.options.map((o, k) => '<button type="button" class="popt" data-exam-opt="' + id +
        '" data-k="' + k + '"><span class="popt-k">' + 'ABCD'[k] + '</span>' + esc(o) +
        '</button>').join('') + '</div></div>';
  }

  function submitExam() {
    const c = course(levelId) || {};
    const exam = c.exam || {};
    const result = PathModel.grade(exam, examDraft.answers, examDraft.texts,
      examDraft.heard, levelId);
    const weak = PathModel.SKILLS.filter((s) => !result.skills[s].passed);
    const advice = PathModel.recommend(c, prog(levelId), weak);
    const record = {
      at: new Date().toISOString(), overall: result.overall, pass: result.pass,
      missing: result.missing,
      skills: Object.fromEntries(PathModel.SKILLS.map((s) => [s, {
        share: result.skills[s].share, assessed: result.skills[s].assessed,
        right: result.skills[s].right, total: result.skills[s].total,
      }])),
      advice: advice.map((l) => l.id),
    };
    patch(levelId, (p) => {
      p.exams = (p.exams || []).concat([record]).slice(-8);
      if (result.pass) { p.passed = true; p.passedAt = record.at; }
    });
    report = {result: result, advice: advice, record: record};
    screen = 'report';
    render();
  }

  function paintReport() {
    const host = body();
    if (!report) { screen = 'level'; return paintLevel(); }
    const r = report.result;
    const passed = r.pass;
    const lv = levelRow(levelId) || {};
    const label = lv.label || levelId || '';
    /* What passing this paper opens next, named from the path itself. */
    const up = PathModel.ORDER[PathModel.ORDER.indexOf(levelId) + 1];
    const upLv = up ? levelRow(up) : null;
    const above = upLv && upLv.label ? upLv.label : up;
    const next = !up
      ? 'That is the end of the path.'
      : upLv && course(up)
        ? label + ' is complete; ' + above + ' is the next level.'
        : label + ' is complete. The next level, ' + above + ', has no course yet.';
    const rows = PathModel.SKILLS.map((s) => {
      const row = r.skills[s];
      const share = row.share;
      const state = !row.assessed ? 'not assessed' : (share >= 0.5 ? 'ok' : 'weak');
      return '<div class="prep-row prep-' + state + '"><span class="prep-name">' +
        esc(SKILL[s][0]) + ' · ' + esc(SKILL[s][1]) + '</span>' +
        bar(share) +
        '<span class="prep-num" dir="ltr">' + (row.assessed ? pct(share) : '—') + '</span></div>';
    }).join('');
    const advice = report.advice.length
      ? '<div class="pblock"><h3 class="pblock-h" dir="ltr">Lessons to go back to</h3><ul class="plexs">' +
        report.advice.map((l) => '<li class="prec"><button type="button" class="path-link" ' +
          'data-path="lesson" data-id="' + l.id + '">' + esc(l.title.en) + '</button>' +
          '<span class="prec-fa">' + esc(l.title.fa) + '</span></li>').join('') + '</ul></div>'
      : '';
    const missing = r.missing.length
      ? '<p class="pnote" dir="ltr">Not assessed: ' + r.missing.map((s) => esc(SKILL[s][0])).join(', ') +
        '. Speaking needs the device\'s speech recogniser — without it the paper cannot claim ' +
        'the skill, and it is not reported as passed.</p>'
      : '';
    host.innerHTML = '<div class="path-wrap pwide">' +
      '<button type="button" class="path-back" data-path="level" data-id="' + levelId +
        '">← Back to the course</button>' +
      '<div class="prep ' + (passed ? 'prep-pass' : 'prep-fail') + '">' +
        '<p class="prep-k">' + esc(label) + ' final examination</p>' +
        '<p class="prep-score" dir="ltr">' + pct(r.overall) + '</p>' +
        '<p class="prep-verdict">' + (passed ? 'Passed · قبول شدی' : 'Not passed yet · هنوز قبول نشدی') + '</p>' +
        '<p class="prep-line" dir="ltr">' + (passed
          ? 'Every skill is at or above 50% and the paper is above 60%. ' + next
          : 'A pass needs 60% overall, 50% in every skill, and every skill assessed.') + '</p>' +
      '</div>' + missing +
      '<div class="preps">' + rows + '</div>' + advice +
      '<div class="pfoot">' +
        '<button type="button" class="path-btn ghost" data-path="exam-retake">Retake the exam</button>' +
        '<button type="button" class="path-btn" data-path="level" data-id="' + levelId +
          '">Back to the course</button>' +
      '</div>' +
    '</div>';
  }

  /* -------------------------------------------------------------- events */

  function bind() {
    const host = body();
    if (!host || host._bound) return;
    host._bound = true;

    host.addEventListener('click', (ev) => {
      const g = ev.target.closest('[data-guide-opt]');
      if (g) return guide(g);
      const o = ev.target.closest('[data-ex-opt]');
      if (o) return pickExercise(o);
      const eo = ev.target.closest('[data-exam-opt]');
      if (eo) return pickExamOption(eo);
      const act = ev.target.closest('[data-path]');
      if (!act) return;
      const id = act.dataset.id;
      switch (act.dataset.path) {
        case 'home': screen = 'levels'; return render();
        case 'level': levelId = act.dataset.id || levelId; screen = 'level'; return render();
        case 'lesson': screen = 'lesson'; begin(act.dataset.id); return;
        case 'check': return checkLesson(false);
        case 'finish': return checkLesson(true);
        // checking locks the answers, so a lesson under 60% needs a way back
        // into its own exercises that is not reopening it from the course
        case 'retry': return begin(lessonId);
        case 'essay':
          levelId = act.dataset.id || levelId;
          essayDraft = null;
          screen = 'essay';
          return render();
        case 'essay-save': return saveEssay();
        case 'exam': levelId = act.dataset.id || levelId; startExam(); return;
        case 'exam-retake': startExam(); return;
        case 'exam-submit': return submitExam();
        case 'play': return playExample(id);
        case 'dialogue': return Speech.speak(String(id), null, {rate: playRate(), kind: 'Dialogue', title: String(id)});
        case 'playsay': return playSay(id);
        case 'say': return captureSay(id, false);
        case 'exam-say': return captureSay(id, true);
        default: return;
      }
    });

    host.addEventListener('input', (ev) => {
      const es = ev.target.closest('[data-essay]');
      if (es) {
        essayDraft = es.value;
        const spec = Essay.spec(levelId);
        const mark = Essay.mark(essayDraft, spec);
        const meter = host.querySelector('[data-essay-meter]');
        if (meter) meter.textContent = mark.words + ' / ' + spec.minWords + ' words';
        mark.parts.forEach((part) => {
          const row = host.querySelector('[data-essay-rule="' + part.id + '"]');
          if (!row) return;
          row.classList.toggle('ok', part.ok);
          const tick = row.querySelector('.ess-tick');
          if (tick) tick.textContent = part.ok ? '✓' : '○';
          const n = row.querySelector('.ess-rule-n');
          if (n) n.textContent = part.note;
        });
        (spec.targets || []).forEach((t, i) => {
          const chip = host.querySelectorAll('.ess-word')[i];
          if (!chip) return;
          const used = mark.used.indexOf(t.en) >= 0;
          chip.classList.toggle('used', used);
          chip.firstChild.textContent = (used ? '✓ ' : '') + t.en;
        });
        return;
      }
      const gapIn = ev.target.closest('[data-ex-gap]');
      if (gapIn) { draft.answers[Number(gapIn.dataset.exGap)] = gapIn.value; return; }
      const wr = ev.target.closest('[data-ex-write]');
      if (wr) {
        const i = Number(wr.dataset.exWrite);
        draft.texts[i] = wr.value;
        const c = host.querySelector('[data-count="' + i + '"]');
        if (c) c.textContent = countWords(wr.value) + ' words';
        return;
      }
      const ew = ev.target.closest('[data-exam-write]');
      if (ew) {
        const id2 = ew.dataset.examWrite;
        examDraft.texts[Number(String(id2).split('.').pop())] = ew.value;
        const c2 = host.querySelector('[data-count="' + id2 + '"]');
        if (c2) c2.textContent = countWords(ew.value) + ' words';
      }
    });
  }

  function countWords(s) {
    return (String(s || '').match(/[A-Za-z][A-Za-z'’-]*/g) || []).length;
  }

  function guide(btn) {
    const i = Number(btn.dataset.guideOpt);
    const block = btn.closest('[data-guide]');
    const row = currentLesson();
    const q = row && row.lesson.guided[i];
    if (!q || !block) return;
    [...block.querySelectorAll('[data-guide-opt]')].forEach((b) => {
      b.disabled = true;
      const k = Number(b.dataset.k);
      if (k === Number(q.answer)) b.classList.add('right');
      else if (b === btn) b.classList.add('wrong');
    });
    const why = block.querySelector('.pwhy');
    if (why) why.hidden = false;
  }

  function pickExercise(btn) {
    const i = Number(btn.dataset.exOpt);
    draft.answers[i] = Number(btn.dataset.k);
    [...document.querySelectorAll('[data-ex-opt="' + i + '"]')].forEach((b) => {
      b.classList.toggle('on', b === btn);
    });
  }

  function pickExamOption(btn) {
    const id = btn.dataset.examOpt;
    examDraft.answers[id] = Number(btn.dataset.k);
    document.querySelectorAll('[data-exam-opt="' + id + '"]').forEach((b) => {
      b.classList.toggle('on', b === btn);
    });
  }

  function playExample(i) {
    const row = currentLesson();
    const ex = row && row.lesson.examples && row.lesson.examples[Number(i)];
    if (ex && typeof Speech !== 'undefined') Speech.speak(ex.en, null, {rate: playRate(), kind: 'Level', title: ex.en});
  }

  function examItem(id) {
    const c = course(levelId) || {};
    const row = PathModel.paper(c.exam || {}).find((q) => q.id === String(id));
    return row ? (row.skill === 'reading' ? row.passage : row.item) : null;
  }

  function playSay(id) {
    if (typeof Speech === 'undefined') return;
    const want = String(id).indexOf('say:') === 0 ? String(id).slice(4) : String(id);
    if (screen === 'exam') {
      const item = examItem(want);
      if (item && item.say) Speech.speak(item.say, null, {rate: playRate(), kind: 'Level', title: item.say});
      return;
    }
    const row = currentLesson();
    const e = row && row.lesson.exercises[Number(want)];
    if (e && e.say) Speech.speak(e.say, null, {rate: playRate(), kind: 'Level', title: e.say});
  }

  function captureSay(id, isExam) {
    if (typeof STT === 'undefined' || !STT.supported()) {
      toast('This device has no speech recognition — the paper cannot assess speaking here. ' +
        'Try Chrome or the Android app. / این دستگاه تشخیص گفتار ندارد.', 4800);
      return;
    }
    STT.sink = (text) => {
      STT.sink = null;
      if (isExam) {
        examDraft.heard[Number(String(id).split('.').pop())] = text || '';
        const out = document.querySelector('[data-exam-heard="' + id + '"]');
        const item = examItem(id);
        if (out && item) {
          const cmp = SayMatch.compare(item.say, text || '');
          out.textContent = cmp.empty ? 'Nothing was heard. Try again.'
            : cmp.right + ' of ' + cmp.total + ' words heard';
        }
      } else {
        const i = Number(id);
        draft.heard[i] = text || '';
        const row = currentLesson();
        const item = row && row.lesson.exercises[i];
        const out = document.querySelector('[data-heard="' + i + '"]');
        if (out && item && item.say) {
          const cmp = SayMatch.compare(item.say, text || '');
          out.textContent = cmp.empty ? 'Nothing was heard. Try again.'
            : cmp.right + ' of ' + cmp.total + ' words heard' +
              (cmp.missing.length ? ' · missing: ' + cmp.missing.join(', ') : '');
        }
      }
    };
    if (!STT.begin()) {
      STT.sink = null;
      toast('The microphone did not start. / میکروفون شروع نشد.', 3200);
    }
  }

  /* ------------------------------------------------------------ Home ---- */

  /* The dashboard's read of the course: every lesson record with its date,
     the most recent one, and what was practised in the last seven days. It
     reads the same path progress the course writes, so Home cannot invent a
     lesson the learner never finished. */
  async function homeSummary() {
    await load();
    return cachedSummary();
  }

  /* The summary from whatever path.json is already in memory. Home calls
     this at boot, and must not pull the 1.4 MB course file for a panel the
     learner has not opened. */
  function cachedSummary() {
    if (!bank) return null;
    const a = all();
    const flat = [];
    ((bank.levels) || []).forEach((lv) => {
      const c = course(lv.id);
      if (!c) return;
      const p = a.levels[lv.id] || {};
      PathModel.lessons(c).forEach((row) => {
        const rec = p.lessons && p.lessons[row.lesson.id];
        if (!rec || !rec.done) return;
        const at = rec.at ? Date.parse(rec.at) : 0;
        flat.push({
          id: row.lesson.id, level: lv.id, levelLabel: lv.label || lv.id,
          skill: row.lesson.skill || '', unit: (row.unit.title || {}).en || '',
          title: (row.lesson.title || {}).en || row.lesson.id,
          at: Number.isFinite(at) ? at : 0,
        });
      });
    });
    flat.sort((x, y) => y.at - x.at);
    const cutoff = Date.now() - 7 * 86400000;
    const bySkill = {};
    flat.forEach((r) => {
      if (!r.at || r.at < cutoff || !r.skill) return;
      bySkill[r.skill] = (bySkill[r.skill] || 0) + 1;
    });

    /* Where Continue Learning goes: the assessed level's course, or the
       nearest written one above it, and the first lesson not yet passed. */
    const here = start();
    const target = course(here) ? here : (nearestOffer(here) || here);
    const c = course(target);
    let resume = null;
    if (c) {
      const rows = PathModel.lessons(c);
      const p = a.levels[target] || {};
      const next = rows.find((row) => !(p.lessons && p.lessons[row.lesson.id] &&
        p.lessons[row.lesson.id].done)) || rows[0];
      if (next) {
        resume = {
          levelId: target, levelLabel: (levelRow(target) || {}).label || target,
          lessonId: next.lesson.id, title: (next.lesson.title || {}).en ||
            next.lesson.id, unit: (next.unit.title || {}).en || '',
          skill: next.lesson.skill || '',
          done: rows.filter((row) => PathModel.done(p, row.lesson.id)).length,
          total: rows.length,
        };
      }
    }
    return {lessons: flat, bySkill, resume};
  }

  /* Open the course at the lesson Home offered. The panel is opened first so
     the shell's own level screen is painted, then the lesson replaces it. */
  async function resume() {
    Panels.set(PANEL, true);
    const sum = await homeSummary();
    if (!sum || !sum.resume) return false;
    levelId = sum.resume.levelId;
    begin(sum.resume.lessonId);
    return true;
  }

  /* --------------------------------------------------------------- boot */

  function init() {
    bind();
    sync();
  }

  return {init, open, sync, render, PANEL: PANEL, begin: begin,
          homeSummary, cachedSummary, resume};
})();


async function loadDaily() {
  // Today's English is the TypeScript app's now: it reads daily.json through
  // the port below when the panel opens, so nothing here fetches it at boot.
  // The weekly review reads the same catalog on demand in Weekly.open().
  await Practice.init();
  // and the circular control in the transcript folds the same sheet out
  await PracticeDrawer.init();
  Slip.init();
}

/* --- the grammar panel moved --------------------------------------
   The shelf, the lessons, the practice, the exam and the dashboard that
   used to be built here are TypeScript now: web/app/src/grammar/, mounted
   by the app bundle as window.Grammar / window.loadGrammar. The stored
   record (fluentify.grammar.v1) and every rule are unchanged.
   --- end grammar --------------------------------------------------- */
/* --- the Home dashboard moved --------------------------------------
   The dashboard, its bilingual dictionary, the study-plan card and the
   plan engine that used to be built here are TypeScript now:
   web/app/src/home/, mounted by the app bundle as window.Home /
   window.StudyPlan. The stored records, the storage keys and every rule
   are unchanged. The stylesheet (web/home.css) stays inlined below.
   --- end home --------------------------------------------------------- */
/* The page's own modules, handed to the TypeScript app explicitly.
   A top-level `const` in a classic script is a lexical binding, not a property
   of window, so a bundle that looked up window.Speech finds nothing - the
   panels then had no voice. Passing them here is also the whole of the
   coupling: when a module moves, so does this line. The mastery ledger has
   moved the other way: it is the app's, installed as window.Mastery, and the
   page's modules below reach it there. */
window.FluentifyPorts = {
  /* The mastery ledger is the TypeScript app's (window.Mastery, installed by
     the bundle); the page's own modules below reach it there, not here. */
  speech: Speech,
  /* Today's English: the catalog, the calendar arithmetic and the completion
     record. The panel and the ledger are the TypeScript app's; these are the
     page's, and they are shared with the chat, the week's review and Home. */
  today: {
    bookmark: (entry) => (typeof Review !== 'undefined' && Review && Review.button)
      ? Review.button(entry) : null,
    catalog: () => loadJSON('daily'),
    dayKey: dayKey,
    dayLabel: dayLabel,
    dayNumber: dayNumber,
    dayIndex: dayIndex,
    salts: DAY_SALTS,
    untilLocalMidnight: untilLocalMidnight,
    store: DailyStore,
    kids: () => typeof Kids !== 'undefined' && Kids.on(),
    /* A tick is the proof an item was met, so the ledger takes it here
       rather than on a schedule: today's word enters the review line due
       today. */
    seedMastery: (cat, days) => {
      try {
        /* The ledger is the TypeScript app's now (window.Mastery); before the
           bundle runs there is nothing to seed into, and the tick stands. */
        const M = window.Mastery;
        if (!M) return;
        const today = M.keyOf(new Date());
        M.write(M.seedDaily(M.read(), cat, days, today));
      } catch (e) { /* the tick is worth more than the schedule */ }
    },
  },
  grammar: {
    /* The panel, the lessons and the drill are the TypeScript app's; these are
       the page's doors into it: open the panel, the chat line a child sends,
       the offline bot's practice flag, and the shelf's lessons and search
       fold. The search field itself is #gsearch in the markup above, adopted
       by ensureShell; the port below hands the app that field and the header
       row it must hide the count in. */
    openPanel: () => { if (typeof Panels !== 'undefined') Panels.set('gpanel', true); },
    /* The shelf's lessons, read through the page's one cached JSON door, so
       the offline build's data/*.json rewrite serves this panel too.
       Online, /api/grammar serves a flat list. Offline, data/grammar.json
       resolves to its {topics} map, so flatten it to the same form; without
       this the store filed no topic (no id) and the shelf stayed empty. */
    topics: async () => {
      const doc = await loadJSON('grammar');
      /* Offline the bundled grammar.json carries every lesson, so the free
         gate runs here too: first two per level open, the rest are title
         shells. Premium and kids read the full list. */
      if (window.__offlineGrammarFull && !window.FluentifyOfflinePremium
          && !document.body.classList.contains('kids')) {
        return window.__offlineGrammarFull;
      }
      if (window.__offlineGrammarFull && (window.FluentifyOfflinePremium
          || document.body.classList.contains('kids'))) {
        return window.__offlineGrammarFullAll;
      }
      const list = Array.isArray(doc) ? doc
        : Object.entries((doc && doc.topics) || {}).map(([id, t]) => ({ id, ...t }));
      const first = (xs) => (Array.isArray(xs) ? xs[0] : undefined) || '';
      const mapped = list.map((t) => {
        const kw = t.keywords || {};
        const en = t.query_en || first(kw.en);
        const fa = t.query_fa || first(kw.fa);
        return {
          ...t,
          title_en: t.title_en || (t.title && t.title.en) || '',
          title_fa: t.title_fa || (t.title && t.title.fa) || '',
          query_en: en, query_fa: fa,
          practice_en: t.practice_en || (en ? en + ' exercises' : ''),
          practice_fa: t.practice_fa || (fa ? 'تمرین ' + fa : ''),
          exam_en: t.exam_en || (en ? en + ' exam' : ''),
          exam_fa: t.exam_fa || (fa ? 'آزمون ' + fa : ''),
          practice_n: t.practice_n != null ? t.practice_n : (t.practice || []).length,
          exam_n: t.exam_n != null ? t.exam_n : (t.exam || []).length,
        };
      });
      return applyGrammarGate(mapped);
    },
    /* The shelf search's fold: the one normalisation PanelSearch always used,
       so "ميرود" still finds "می‌رود". */
    fold: (text) => PanelSearch.fold(String(text == null ? '' : text)),
    sendToChat: (text) => { if (typeof send === 'function') send(String(text)); },
    isKids: () => document.body.classList.contains('kids'),
    botPracticeDone: (id) => (typeof bot !== 'undefined' && bot && bot.practiceDone)
      ? bot.practiceDone.has(String(id)) : false,
  },
  vocab: {
    /* The offline app builds the same grouped list from its bundled glossary
       while the loading screen is up, so the panel reads that instead of a
       file the APK does not carry. The free gates run here, at the door the
       panel reads through: a free reader gets locked domains with no words
       and an open-words-only word book; premium and kids get everything.
       The full copies stay on window.Fluentify*Full for a tiered reload. */
    json: async (name) => {
      const key = String(name);
      /* The offline copy is whole, so the same index + theme shapes are cut
         from it here. A locked domain never gives its words away. */
      if (key === 'vocabulary_index' && window.FluentifyOfflineVocab) {
        const off = window.FluentifyOfflineVocab;
        return (off || []).map((g) => ({
          en: g.en, fa: g.fa,
          items: (g.items || []).map((it) => {
            const copy = Object.assign({}, it);
            delete copy.words;
            return copy;
          }),
        }));
      }
      if (key.indexOf('vocabulary_theme') === 0) {
        const off = (window.FluentifyOfflinePremium || document.body.classList.contains('kids'))
          ? (window.FluentifyOfflineVocabFull || window.FluentifyOfflineVocab)
          : window.FluentifyOfflineVocab;
        if (off) {
          const m = /[?&]id=([^&]*)/.exec(key);
          const id = m ? decodeURIComponent(m[1]) : '';
          for (const g of off) {
            for (const it of (g.items || [])) {
              if (it.id === id) {
                const locked = !!it.locked;
                const words = locked ? [] : (it.words || []);
                return { id, locked, words, count: it.count || words.length };
              }
            }
          }
          return { id, locked: true, words: [] };
        }
      }
      if (key.indexOf('vocabulary_search') === 0) {
        const off = (window.FluentifyOfflinePremium || document.body.classList.contains('kids'))
          ? (window.FluentifyOfflineVocabFull || window.FluentifyOfflineVocab)
          : window.FluentifyOfflineVocab;
        if (off) {
          const m = /[?&]q=([^&]*)/.exec(key);
          const q = decodeURIComponent(m ? m[1] : '').trim().toLowerCase();
          const terms = q.split(/\s+/).filter(Boolean);
          const hits = [];
          let total = 0;
          for (const g of off) {
            for (const it of (g.items || [])) {
              if (it.locked || !it.id) continue;
              const title = (String(it.title_en || '') + ' ' + String(it.title_fa || '')).toLowerCase();
              for (const pair of (it.words || [])) {
                if (!pair || !pair[0]) continue;
                const hay = (String(pair[0]) + ' ' + String(pair[1] || '') + ' ' + title).toLowerCase();
                if (!terms.every((t) => hay.includes(t))) continue;
                total += 1;
                if (hits.length < 120) hits.push({ dom: it.id, pair: [pair[0], pair[1] || ''] });
              }
            }
          }
          return { hits, total };
        }
      }
      if (key === 'vocabulary' && window.FluentifyOfflineVocab) {
        if (window.FluentifyOfflinePremium || document.body.classList.contains('kids')) {
          return applyVocabGate(window.FluentifyOfflineVocabFull || window.FluentifyOfflineVocab);
        }
        return applyVocabGate(window.FluentifyOfflineVocab);
      }
      if ((key === 'vocab_use' || key === 'vocab_examples')
          && window.FluentifyOfflineUseFull
          && !window.FluentifyOfflinePremium
          && !document.body.classList.contains('kids')) {
        const open = new Set(Object.keys(window.__offlineOpenWords || {}));
        const doc = window.FluentifyOfflineUseFull;
        if (key === 'vocab_use') {
          const words = {};
          Object.keys(doc.words || {}).forEach((k) => {
            if (open.has(String(k).toLowerCase())) {
              const e = { ...doc.words[k] };
              e.glosses = (e.glosses || []).filter((g) => !(g && g.domain)
                || (window.__offlineOpenDoms || {})[g.domain]);
              words[k] = e;
            }
          });
          const dialogues = {};
          Object.keys(doc.dialogues || {}).forEach((k) => {
            if ((window.__offlineOpenDoms || {})[k]) dialogues[k] = doc.dialogues[k];
          });
          const wild = (doc.wild || []).filter((pas) => {
            const gives = pas.gives || [];
            return gives.length && gives.every((g) => open.has(String(g).toLowerCase()));
          });
          return { ...doc, words, dialogues, wild };
        }
        const words = {};
        Object.keys((doc.words || doc) || {}).forEach((k) => {
          if (open.has(String(k).toLowerCase())) words[k] = (doc.words || doc)[k];
        });
        return doc.words ? { ...doc, words } : words;
      }
      if (window.FluentifyOfflineUseFull && (key === 'vocab_use' || key === 'vocab_examples')
          && (window.FluentifyOfflinePremium || document.body.classList.contains('kids'))) {
        return window.FluentifyOfflineUseFull;
      }
      const doc = await loadJSON(key);
      return key === 'vocabulary' ? applyVocabGate(doc) : doc;
    },
    clearJsonCache: (names) => clearJsonCache(names),
    detail: (name, word) => wordDetail(String(name), String(word)),
    senses: (word) => sensesFor(word),
    /* mastery: handed over by the TypeScript app (window.Mastery) in main.tsx,
       so Vocab grades into the one ledger Review owns. */
    speak: (text) => Speech.speak(String(text), null, {kind: 'Vocabulary', title: String(text)}),
    fold: (text) => PanelSearch.fold(String(text == null ? '' : text)),
    /* the day key is the panel's own calendar now (vocab/progress.ts) */
    dayKey: () => { const d = new Date(); const pad = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); },
    kids: () => document.body.classList.contains('kids'),
    /* One bookmark for every word card, built by the deck that owns it. */
    bookmark: (entry) => (typeof Review !== 'undefined' && Review.button)
      ? Review.button(entry) : null,
  },
  /* Reading: the strategies panel, the mini stories and the book shelf are
     the TypeScript app's now (web/app/src/reading). These are the page's
     doors into them: the one cached JSON reader, the panel switcher, the
     header search wiring, the speech engine, the kids flag, and the Grammar
     bridge its story notes open. window.Reading / Stories / Books are
     installed by the bundle, and the panel hooks below still call them. */
  reading: {
    bookmark: (entry) => (typeof Review !== 'undefined' && Review && Review.button)
      ? Review.button(entry) : null,
    remember: (panel, en, fa) => { try { Panels.note(String(panel), String(en || ''), String(fa || '')); } catch (e) {} },
    /* The server already gates these reads. Repeat the same policy for a
       bundled content package or a stale cache, so a free account gets only
       the first strategy, its loop passage, and the first lesson of each
       book. */
    json: async (name) => {
      const key = String(name);
      const data = await loadJSON(key);
      if (key === 'reading') return applyReadingGate(data);
      if (key === 'reading_loop') return applyReadingLoopGate(data);
      if (key === 'books') return applyBooksGate(data);
      return data;
    },
    clearCache: (names) => clearJsonCache(names),
    askPremium: (section) => { try { if (typeof Premium !== 'undefined' && Premium.open) Premium.open(String(section || 'reading')); } catch (e) {} },
    openPanel: (id) => { if (typeof Panels !== 'undefined') Panels.set(String(id), true); },
    isKids: () => document.body.classList.contains('kids'),
    speak: (text, done, opts) => Speech.speak(String(text), done, opts),
    playList: (items, opts) => Player.playList(items, opts),
    stopSpeech: () => { if (Player.playing) Player.stop(); else Speech.stop(); },
    /* The 70,392-word lexicon, read one shard at a time, so a tap on any word
       in a story can show its meaning. Returns null when no entry exists. */
    define: async (word) => {
      try {
        if (typeof LocalTutor === 'undefined' || !LocalTutor.define) return null;
        const raw = await LocalTutor.define(String(word));
        if (!raw) return null;
        return {
          head: raw.head || String(word),
          ipa: raw.ipa || '',
          pos: raw.pos || [],
          senses: (raw.senses || []).map((s) => ({
            pos: (s && s[0]) || '', en: (s && s[1]) || '', fa: (s && s[2]) || '',
          })),
        };
      } catch (e) { return null; }
    },
    wireSearch: (row) => { if (typeof Panels !== 'undefined') Panels.wireSearch(row); },
  },
  /* Home: the adults landing dashboard, its goal, the study-plan card above
     it and the plan engine are the TypeScript app's now (web/app/src/home).
     These are the page's doors into it: every record Home paints is read
     here, lazily, at call time, because the modules behind the doors (Path,
     Grammar, Stories, Weekly, Level) mount around the same
     bundle. window.Home / window.StudyPlan are installed by the bundle. */
  home: {
    isKids: () => typeof Experience !== 'undefined' && !!Experience.kids(),
    study: () => Study,
    openPanel: (id, hook) => {
      if (typeof Panels !== 'undefined') Panels.set(String(id), true, hook || null);
    },
    panelsOpen: () => (typeof Panels !== 'undefined' ? Panels.isOpen() : null),
    panelHook: (id) => (typeof PANEL_ON_OPEN !== 'undefined' ? (PANEL_ON_OPEN[String(id)] || null) : null),
    onPanelClose: (id, fn) => {
      if (typeof Panels !== 'undefined') Panels.onClose(String(id), fn);
    },
    closeAllPanels: () => { if (typeof Panels !== 'undefined') Panels.closeAll(); },
    pathSummary: () => (typeof Path !== 'undefined' && Path.cachedSummary)
      ? Path.cachedSummary() : Promise.resolve(null),
    pathResume: () => {
      if (typeof Path !== 'undefined' && Path.resume) Path.resume();
      else if (typeof Panels !== 'undefined') Panels.set('pathpanel', true);
    },
    grammarList: () => (typeof window.Grammar !== 'undefined' && window.Grammar.list)
      ? window.Grammar.list() : [],
    grammarDone: (id) => (typeof window.Grammar !== 'undefined' && window.Grammar.done)
      ? window.Grammar.done(String(id)) : false,
    grammarOpen: (id) => {
      /* Home opens the panel first, then asks for the lesson: the same two
         steps the page took, in the same order. */
      if (typeof window.Grammar !== 'undefined' && window.Grammar.openById)
        window.Grammar.openById(String(id));
    },
    storiesCatalog: () => (typeof window.Stories !== 'undefined' && window.Stories.catalog)
      ? window.Stories.catalog() : [],
    storiesOpen: (id) => {
      if (typeof window.Stories !== 'undefined' && window.Stories.openStory)
        return !!window.Stories.openStory(String(id));
      return false;
    },
    weeklySummary: () => (typeof Weekly !== 'undefined' && Weekly.summary)
      ? Weekly.summary() : null,
    weeklyOpen: (view) => { if (typeof Weekly !== 'undefined' && Weekly.open) Weekly.open(String(view)); },
    /* The sheet and its drill moved to Home: it is about the day's practice. */
    slip: () => Slip,
    startCheck: () => { if (window.Level && window.Level.startCheck) window.Level.startCheck(); },
  },
  /* Level: the one-time placement paper, its adaptive route, its writing
     rubric and its report are the TypeScript app's now (web/app/src/level).
     These are the page's doors into it, resolved lazily at call time because
     the modules behind them (Stories, the ledger, StudyPlan, Path, Cert,
     Auth, ErrorLog, Slip) mount around the same bundle. window.Level is
     installed by the bundle; the tile hook, the badge paint and the
     practice writer above call it there. */
  level: {
    loadBank: () => loadJSON('level_test'),
    speak: (text, done) => Speech.speak(String(text), done, {kind: 'Level check', title: String(text)}),
    storiesOpenLevel: (band) => {
      if (typeof window.Stories !== 'undefined' && window.Stories.openLevel)
        window.Stories.openLevel(String(band));
    },
    dayKey: () => (window.Mastery ? window.Mastery.keyOf(new Date()) : ''),
    deviceKey: () => {
      try { return (window.StudyPlan && window.StudyPlan.deviceKey()) || ''; }
      catch (e) { return ''; }
    },
    pathSync: () => { if (typeof Path !== 'undefined' && Path.sync) Path.sync(); },
    togglePanel: (panel, btn) => togglePanel(String(panel), String(btn)),
    certificate: (data) => { if (typeof Cert !== 'undefined' && Cert.open) Cert.open(data); },
    profileName: () => {
      try { return ((typeof Auth !== 'undefined' && Auth.profile()) || {}).name || ''; }
      catch (e) { return ''; }
    },
    errorLog: {
      read: () => (typeof ErrorLog !== 'undefined' && ErrorLog.read) ? ErrorLog.read() : null,
      note: (log, cls, card, today) => ErrorLog.note(log, cls, card, today),
      write: (log) => ErrorLog.write(log),
      refresh: () => { if (typeof Slip !== 'undefined' && Slip.refresh) Slip.refresh(); },
    },
  },
  /* The account section: the gate, the panel, the band switch and the
     certificate sheet are the TypeScript app's now (web/app/src/account).
     These are the page's own modules it reads and the doors it opens: the
     network client, the kids layer, the Home sheet behind the gate, the
     avatar picker, the study record, the voice, the mistake log, the calm
     switch, the theme painter and Android's print adapter. window.Auth /
     window.Experience / window.Cert are installed by the bundle. */
  account: {
    cloud: () => window.Cloud,
    kids: () => Kids,
    home: () => window.Home,
    /* The avatar picker's own map, key and painter, so the panel's faces are
       the ones the header and the chat already use. */
    faces: () => ({
      list: AVATARS,
      key: AVATAR_KEY,
      current: avatarId,
      svg: avatarSVG,
      choose: (id) => { applyAvatarSkin(String(id)); repaintAvatarTiles(); },
    }),
    study: () => Study,
    speech: () => (typeof Speech !== 'undefined' ? Speech : undefined),
    anim: () => KAnim,
    theme: () => Theme,
    androidPrint: () => window.AndroidPrint,
    /* The panel switcher, for the market's way back to the page that opened
       it: the previous section is restored instead of always landing Home. */
    panels: () => ({
      isOpen: () => (typeof Panels !== 'undefined' ? Panels.isOpen() : null),
      open: (id) => {
        if (typeof Panels === 'undefined') return;
        const hook = (typeof PANEL_ON_OPEN !== 'undefined' && PANEL_ON_OPEN[String(id)]) || null;
        Panels.set(String(id), true, hook);
      },
      close: () => { if (typeof Panels !== 'undefined') Panels.closeAll(); },
    }),
  },
};
/* The grammar shelf's search field: the app is handed the field itself (the
   markup above, #gsearch), so its magnifier is the page's own, and the count
   line it writes goes after the header row, where PanelSearch put it. */
window.FluentifyGrammarSearch = {
  ensure() {
    const panel = document.getElementById('gpanel');
    if (!panel) return null;
    const box = panel.querySelector('.psearch');
    const input = document.getElementById('gsearch');
    if (!box || !input) return null;
    /* Adopt when ensureShell has not run yet, and wire the magnifier when it
       has: addSearch is a no-op once a .psearch exists, so the field is
       adopted by calling it only if it is still a direct child. */
    Panels.ensureShell('gpanel');
    return input;
  },
  countHost() {
    return document.getElementById('gpanelcount');
  },
};
