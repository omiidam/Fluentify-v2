/* ---- shared listening player and active-word reader ---------------------
 * Stories and Reading both need the same two things: a player that reads the
 * text aloud with the script under it, and a word card that shows a word's
 * meaning, hears the sentence and saves the word to Review. The script is a
 * flowing paragraph, not a numbered list, and the voice lights each word as
 * it is spoken. The speech token, dictionary cache and word card live here
 * once, so the two panels cannot drift apart.
 */
import { fa, h } from './dom';
import type { ReadingPorts, SpeakBoundary, WordLookup } from './types';

export interface ListenLine { en: string; fa?: string; }
export interface ListenParagraph { lines: ListenLine[]; }
export interface ListenChapter { title?: { en: string; fa: string }; paragraphs: ListenParagraph[]; }
export interface KnownMeaning { fa?: string; pos?: string; }

export interface WordCardOptions {
  word: string;
  ports: ReadingPorts;
  level: string;
  known?: KnownMeaning | undefined;
  onHearSentence: () => void;
  onSpeakWord?: () => void;
  onResolved?: ((faText: string) => void) | undefined;
}

export interface ListenOptions {
  chapters: ListenChapter[];
  ports: ReadingPorts;
  level: string;
  persian?: boolean;
  known?: (word: string, key: string) => KnownMeaning | undefined;
  onTap?: (word: string, key: string, faText: string) => void;
  playLabel?: string;
  /** Title and kind shown in the shared voice bar. */
  title?: string;
  kind?: string;
}

export interface ListenHandle {
  el: HTMLElement;
  player: HTMLElement;
  script: HTMLElement;
  stop(): void;
  destroy(): void;
}

const wordCache = new Map<string, Promise<WordLookup | null>>();

/* The shared speech engine can be stopped from the main player bar. These
   callbacks reset every open reader so no button or word stays lit. */
const externalStops = new Set<() => void>();
let stopBound = false;
function bindExternalStop(): void {
  if (stopBound || typeof document === 'undefined') return;
  stopBound = true;
  document.addEventListener('fluentify:speech-stop', () => {
    Array.from(externalStops).forEach((fn) => { try { fn(); } catch (e) { /* gone */ } });
  });
}

export function cancelSpeech(ports: ReadingPorts): void {
  try { ports.stopSpeech?.(); } catch (e) { /* no voice on this device */ }
}



function lookupWord(ports: ReadingPorts, word: string): Promise<WordLookup | null> {
  const key = word.toLowerCase();
  let job = wordCache.get(key);
  if (!job) {
    job = ports.define ? ports.define(word).catch(() => null) : Promise.resolve(null);
    wordCache.set(key, job);
  }
  return job;
}

interface WordToken { btn: HTMLElement; start: number; end: number; }
interface Tokenized { nodes: (Node | string)[]; words: WordToken[]; }

/* A sentence as text runs and word buttons, with punctuation kept as text.
   The character offsets let the voice's word events find the right button. */
function tokenize(text: string, onWord: (word: string, btn: HTMLElement) => void): Tokenized {
  const nodes: (Node | string)[] = [];
  const words: WordToken[] = [];
  const re = /[A-Za-z][A-Za-z'\u2019\-]*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const word = m[0];
    const b = h('button', {type: 'button', class: 'stw', lang: 'en', dir: 'ltr'}, word);
    b.addEventListener('click', (ev: MouseEvent) => {
      ev.stopPropagation();
      onWord(word, b);
    });
    nodes.push(b);
    words.push({btn: b, start: m.index, end: m.index + word.length});
    last = m.index + word.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return {nodes, words};
}

/* A sentence as text runs and word buttons, with punctuation kept as text. */
export function wordsIn(text: string, onWord: (word: string, btn: HTMLElement) => void): (Node | string)[] {
  return tokenize(text, onWord).nodes;
}

/* Split one paragraph into the sentences a player reads, keeping the ending
   punctuation and any closing quote with its sentence. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  const src = String(text || '');
  let start = 0;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '.' || ch === '!' || ch === '?') {
      let j = i + 1;
      while (j < src.length && (src[j] === '.' || src[j] === '!' || src[j] === '?')) j += 1;
      while (j < src.length && /["'\u201d\u2019)\]]/.test(src[j] || '')) j += 1;
      let k = j;
      while (k < src.length && /\s/.test(src[k] || '')) k += 1;
      const seg = src.slice(start, k).trim();
      if (seg) out.push(seg);
      start = k;
      i = k;
      continue;
    }
    i += 1;
  }
  const tail = src.slice(start).trim();
  if (tail) out.push(tail);
  return out.length ? out : [src.trim()].filter(Boolean);
}

/* The word card: meaning from the preferred source first (a story's own
   vocabulary or the passage gloss), then the dictionary. It hears the word,
   hears the sentence it came from, and carries the shared Review bookmark. */
export function openWordCard(host: HTMLElement, o: WordCardOptions): HTMLElement {
  const card = h('div', {class: 'stwcard', role: 'region', 'aria-label': 'Meaning of ' + o.word});
  const head = h('div', {class: 'stwhead'}, h('b', {lang: 'en', dir: 'ltr'}, o.word));
  const mean = h('div', {class: 'stwmean'}, 'Looking up the meaning…');
  card.append(head, mean);
  host.append(card);
  lookupWord(o.ports, o.word).then((def) => {
    if (!card.isConnected) return;
    const senses = (def && def.senses) || [];
    const senseFa = senses.map((x) => String(x.fa || '').trim()).find(Boolean) || '';
    const senseEn = senses.map((x) => String(x.en || '').trim()).find(Boolean) || '';
    const faText = (o.known && o.known.fa) || senseFa;
    const posText = (o.known && o.known.pos) || ((def && def.pos) || []).join(', ');
    if (def && def.ipa) head.append(h('span', {class: 'stwipa', lang: 'en'}, '/' + def.ipa + '/'));
    const sayBtn = h('button', {type: 'button', class: 'stwsay',
      title: 'Hear the word — شنیدن واژه', 'aria-label': 'Hear ' + o.word}, '🔊');
    sayBtn.addEventListener('click', () => {
      if (o.onSpeakWord) o.onSpeakWord();
      else cancelSpeech(o.ports);
      o.ports.speak(o.word, undefined, {kind: 'Word', title: o.word});
    });
    head.append(sayBtn);
    mean.replaceChildren();
    if (faText) mean.append(h('span', {class: 'stwfa fa', dir: 'rtl', lang: 'fa'}, faText));
    if (posText) mean.append(h('span', {class: 'stwpos'}, posText));
    if (!faText && !senseEn) {
      mean.append(h('span', {}, 'No meaning is recorded for this word yet.'));
    }
    if (senseEn) mean.append(h('div', {class: 'stwdef', dir: 'ltr', lang: 'en'}, senseEn));
    const acts = h('div', {class: 'stwacts'});
    const hear = h('button', {type: 'button', class: 'stwaud'}, '▶ Hear the sentence');
    hear.addEventListener('click', () => o.onHearSentence());
    acts.append(hear);
    if (o.ports.bookmark) {
      const mark = o.ports.bookmark({en: o.word, fa: faText, level: o.level});
      if (mark) {
        mark.classList.add('rv-inline');
        acts.append(h('span', {class: 'stwsave'}, mark, 'Save to Review'));
      }
    }
    card.append(acts);
    if (o.onResolved) o.onResolved(faText);
  });
  return card;
}

interface SentenceRow {
  sentence: string;
  el: HTMLElement;
  host: HTMLElement;
  words: WordToken[];
}

/* Player + script. The script is a flowing paragraph per chapter or passage
   paragraph; the player reads the sentences aloud and lights each word as
   the voice reaches it. Tapping any word opens its card. */
export function createListen(o: ListenOptions): ListenHandle {
  const script = h('div', {class: 'stscript'});
  const rows: SentenceRow[] = [];
  let playing = false;
  let current = -1;
  let rate = 1;
  let selectedBtn: HTMLElement | null = null;
  let openCard: HTMLElement | null = null;
  let wordClock = 0;
  let startGate = 0;
  let boundarySeen = false;
  let startingQueue = false;
  /* One token per player: each utterance bumps it, so a stopped passage can
     never walk on to the next sentence. */
  let speechToken = 0;

  const playLabel = o.playLabel || 'Listen to the story';
  const playBtn = h('button', {type: 'button', class: 'stplaybig'}, '▶ ' + playLabel);
  const status = h('span', {class: 'ststatus'});

  function updateStatus() {
    status.textContent = current >= 0
      ? (current + 1) + ' / ' + rows.length
      : rows.length + ' sentences';
  }

  function reveal(el: HTMLElement) {
    const panel = el.closest('#stpanel, #rdpanel') as HTMLElement | null;
    if (!panel) return;
    const pr = panel.getBoundingClientRect();
    const rr = el.getBoundingClientRect();
    if (rr.top < pr.top + 70) panel.scrollTop += rr.top - pr.top - 90;
    else if (rr.bottom > pr.bottom - 20) panel.scrollTop += rr.bottom - pr.bottom + 40;
  }

  function stopClock() {
    if (wordClock) { window.clearInterval(wordClock); wordClock = 0; }
    if (startGate) { window.clearTimeout(startGate); startGate = 0; }
  }

  function clearWordMarks() {
    rows.forEach((r) => r.words.forEach((w) => w.btn.classList.remove('say')));
  }

  function lightWord(at: number, index: number) {
    const row = rows[at];
    if (!row) return;
    row.words.forEach((w, k) => w.btn.classList.toggle('say', k === index));
  }

  /* The fallback clock: when the engine reports no word boundaries, the
     words still light in order at the pace of the sentence. */
  function startClock(at: number) {
    stopClock();
    const row = rows[at];
    if (!row || !row.words.length) return;
    const total = Math.max(400, (row.sentence.length * 62) / rate);
    const started = Date.now();
    let lit = -1;
    const step = () => {
      if (boundarySeen) { stopClock(); return; }
      const elapsed = Date.now() - started;
      let next = 0;
      row.words.forEach((w, k) => {
        if ((w.start / Math.max(1, row.sentence.length)) * total <= elapsed) next = k;
      });
      if (next !== lit) { lit = next; lightWord(at, next); }
    };
    step();
    wordClock = window.setInterval(step, 40);
  }

  function onBoundary(at: number, e: SpeakBoundary) {
    const row = rows[at];
    if (!row) return;
    boundarySeen = true;
    stopClock();
    const ci = Number(e && e.charIndex) || 0;
    let index = row.words.findIndex((w) => ci >= w.start && ci < w.end);
    if (index < 0) index = row.words.findIndex((w) => w.start >= ci);
    if (index < 0) index = row.words.length - 1;
    if (index >= 0) lightWord(at, index);
  }

  function markRow(i: number) {
    rows.forEach((r, j) => r.el.classList.toggle('on', j === i));
    current = i;
    updateStatus();
    const hit = rows[i];
    if (i >= 0 && hit) reveal(hit.el);
  }

  function resetPlayer() {
    playing = false;
    playBtn.classList.remove('on');
    playBtn.textContent = '▶ ' + playLabel;
    stopClock();
    boundarySeen = false;
    clearWordMarks();
    markRow(-1);
  }

  function stop() {
    speechToken += 1;
    cancelSpeech(o.ports);
    resetPlayer();
  }

  function speakRow(at: number, my: number, done: (err: unknown) => void) {
    const item = rows[at];
    if (!item) { done(null); return; }
    boundarySeen = false;
    stopClock();
    clearWordMarks();
    markRow(at);
    let started = false;
    const begin = () => {
      if (my !== speechToken || started) return;
      started = true;
      if (startGate) { window.clearTimeout(startGate); startGate = 0; }
      startClock(at);
    };
    const ok = o.ports.speak(item.sentence, (err?: unknown) => {
      if (my !== speechToken) return;
      done(err || null);
    }, {
      rate,
      boundary: true,
      kind: o.kind || 'Reading',
      title: o.title || playLabel,
      onStart: begin,
      onBoundary: (e: SpeakBoundary) => { if (my === speechToken) onBoundary(at, e); },
    });
    if (ok === false) { done({error: 'speech'}); return; }
    /* Engines that never fire onStart still get the fallback clock, but only
       after a short grace period so the first word does not light early. */
    if (!started) {
      startGate = window.setTimeout(() => {
        startGate = 0;
        if (my === speechToken) begin();
      }, 450);
    }
  }

  function playFrom(i: number) {
    const item = rows[i];
    if (!item) { resetPlayer(); return; }
    playing = true;
    playBtn.classList.add('on');
    playBtn.textContent = '■ Stop';
    const my = ++speechToken;
    if (o.ports.playList) {
      /* The shared voice bar owns the transport: play/pause, speed and
         previous/next live there, while this panel keeps the script, the
         active sentence and the word highlight. */
      const items = rows.map((r, at) => ({
        text: r.sentence,
        title: o.title || playLabel,
        kind: o.kind || 'Reading',
        boundary: true,
        onBoundary: (e: SpeakBoundary) => {
          if (my === speechToken) onBoundary(at, e);
        },
      }));
      startingQueue = true;
      const ok = o.ports.playList(items, {
        start: i,
        rate,
        title: o.title || playLabel,
        kind: o.kind || 'Reading',
        onLine: (idx: number) => {
          if (my !== speechToken) return;
          boundarySeen = false;
          stopClock();
          clearWordMarks();
          markRow(idx);
          startGate = window.setTimeout(() => {
            startGate = 0;
            if (my === speechToken && !boundarySeen) startClock(idx);
          }, 320);
        },
        onEnd: () => {
          if (my !== speechToken) return;
          playing = false;
          playBtn.classList.remove('on');
          playBtn.textContent = '▶ ' + playLabel;
          stopClock();
          boundarySeen = false;
          clearWordMarks();
          updateStatus();
        },
      });
      startingQueue = false;
      if (ok === false) resetPlayer();
      return;
    }
    speakRow(i, my, (err) => {
      if (my !== speechToken || !playing) return;
      if (err) { resetPlayer(); return; }
      playFrom(i + 1);
    });
  }

  function saySentence(i: number) {
    const item = rows[i];
    if (!item) return;
    playing = false;
    playBtn.classList.remove('on');
    playBtn.textContent = '▶ ' + playLabel;
    const my = ++speechToken;
    speakRow(i, my, (err) => {
      if (my !== speechToken) return;
      stopClock();
      boundarySeen = false;
      clearWordMarks();
      markRow(-1);
      if (err) resetPlayer();
    });
  }

  function closeWordCard() {
    if (openCard) { openCard.remove(); openCard = null; }
    if (selectedBtn) { selectedBtn.classList.remove('on'); selectedBtn = null; }
  }

  function openWord(word: string, btn: HTMLElement, at: number) {
    if (selectedBtn === btn) { closeWordCard(); return; }
    stop();
    closeWordCard();
    selectedBtn = btn;
    btn.classList.add('on');
    const target = rows[at];
    if (!target) return;
    const key = word.toLowerCase().replace(/[\u2019]/g, "'");
    const known = o.known ? o.known(word, key) : undefined;
    openCard = openWordCard(target.host, {
      word,
      ports: o.ports,
      level: o.level,
      known,
      onHearSentence: () => saySentence(at),
      onSpeakWord: () => {
        speechToken += 1;
        cancelSpeech(o.ports);
        playing = false;
        playBtn.classList.remove('on');
        playBtn.textContent = '▶ ' + playLabel;
        stopClock();
        boundarySeen = false;
        clearWordMarks();
        markRow(-1);
      },
      onResolved: (faText) => {
        if (faText && o.onTap) o.onTap(word, key, faText);
      },
    });
  }

  playBtn.addEventListener('click', () => {
    if (playing) { stop(); return; }
    playFrom(0);
  });

  bindExternalStop();
  const onExternalStop = () => {
    if (startingQueue) return;
    speechToken += 1;
    resetPlayer();
  };
  externalStops.add(onExternalStop);

  const player = h('div', {class: 'stlaunch'},
    playBtn,
    h('div', {class: 'stlaunch-meta'},
      h('span', {class: 'stlaunch-hint'}, 'Plays in the voice bar above · speed and line controls there'),
      status));

  o.chapters.forEach((ch) => {
    if (ch.title) {
      script.append(h('div', {class: 'stch'},
        h('span', {}, ch.title.en), fa(ch.title.fa)));
    }
    ch.paragraphs.forEach((p) => {
      const para = h('div', {class: 'stpara'});
      const en = h('p', {class: 'stpara-en', dir: 'ltr', lang: 'en'});
      p.lines.forEach((line) => {
        const at = rows.length;
        const el = h('span', {class: 'sts'});
        const tok = tokenize(line.en, (word, btn) => openWord(word, btn, at));
        el.append(...tok.nodes);
        en.append(el, ' ');
        rows.push({sentence: line.en, el, host: para, words: tok.words});
      });
      para.append(en);
      if (o.persian) {
        const faText = p.lines.map((l) => String(l.fa || '').trim()).filter(Boolean).join(' ');
        if (faText) para.append(h('p', {class: 'stpara-fa fa', dir: 'rtl', lang: 'fa'}, faText));
      }
      script.append(para);
    });
  });
  updateStatus();

  return {
    el: h('div', {class: 'stlistenwrap'}, player, script),
    player,
    script,
    stop,
    destroy: () => { externalStops.delete(onExternalStop); },
  };
}
