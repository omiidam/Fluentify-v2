/* ---- shared listening player and active-word reader ---------------------
 * Stories and Reading both need the same two things: a player that reads the
 * text sentence by sentence with the script under it, and a word card that
 * shows a word's meaning, hears the sentence and saves the word to Review.
 * The speech token, dictionary cache and word card live here once, so the two
 * panels cannot drift apart.
 */
import { fa, h } from './dom';
import type { ReadingPorts, WordLookup } from './types';

export interface ListenLine { en: string; fa?: string; }
export interface ListenChapter { title?: { en: string; fa: string }; lines: ListenLine[]; }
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
}

export interface ListenHandle {
  el: HTMLElement;
  player: HTMLElement;
  script: HTMLElement;
  stop(): void;
}

/* One token guards every speech callback: each new utterance bumps it, so a
   stopped passage can never walk on to the next sentence. */
let speechToken = 0;
const wordCache = new Map<string, Promise<WordLookup | null>>();

export function cancelSpeech(ports: ReadingPorts): void {
  speechToken += 1;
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

/* A sentence as text runs and word buttons, with punctuation kept as text. */
export function wordsIn(text: string, onWord: (word: string, btn: HTMLElement) => void): (Node | string)[] {
  const out: (Node | string)[] = [];
  const re = /[A-Za-z][A-Za-z'\u2019\-]*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const word = m[0];
    const b = h('button', {type: 'button', class: 'stw', lang: 'en', dir: 'ltr'}, word);
    b.addEventListener('click', (ev: MouseEvent) => {
      ev.stopPropagation();
      onWord(word, b);
    });
    out.push(b);
    last = m.index + word.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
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
      o.ports.speak(o.word);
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

/* Player + script. Every sentence gets a play button and word buttons; the
   player walks the sentences aloud and highlights the one being spoken. */
export function createListen(o: ListenOptions): ListenHandle {
  const script = h('div', {class: 'stscript'});
  const rows: {row: HTMLElement; sentence: string; line: HTMLElement}[] = [];
  let seq = 0;
  let playing = false;
  let current = -1;
  let rate = 1;
  let selectedBtn: HTMLElement | null = null;
  let openCard: HTMLElement | null = null;

  const playLabel = o.playLabel || 'Listen to the story';
  const playBtn = h('button', {type: 'button', class: 'stplaybig'}, '▶ ' + playLabel);
  const status = h('span', {class: 'ststatus'});
  const rateBox = h('div', {class: 'strates', role: 'group', 'aria-label': 'Listening speed'});
  const rateBtns: HTMLButtonElement[] = [];
  const rates: [number, string][] = [[0.75, 'Slow'], [1, 'Normal']];

  function updateStatus() {
    status.textContent = current >= 0
      ? (current + 1) + ' / ' + rows.length
      : rows.length + ' sentences';
  }

  function reveal(row: HTMLElement) {
    const panel = row.closest('#stpanel, #rdpanel') as HTMLElement | null;
    if (!panel) return;
    const pr = panel.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    if (rr.top < pr.top + 70) panel.scrollTop += rr.top - pr.top - 90;
    else if (rr.bottom > pr.bottom - 20) panel.scrollTop += rr.bottom - pr.bottom + 40;
  }

  function markRow(i: number) {
    rows.forEach((r, j) => r.line.classList.toggle('on', j === i));
    current = i;
    updateStatus();
    const hit = rows[i];
    if (i >= 0 && hit) reveal(hit.row);
  }

  function resetPlayer() {
    playing = false;
    playBtn.classList.remove('on');
    playBtn.textContent = '▶ ' + playLabel;
    markRow(-1);
  }

  function stop() {
    cancelSpeech(o.ports);
    resetPlayer();
  }

  function playFrom(i: number) {
    const item = rows[i];
    if (!item) { resetPlayer(); return; }
    playing = true;
    playBtn.classList.add('on');
    playBtn.textContent = '■ Stop';
    const my = ++speechToken;
    markRow(i);
    o.ports.speak(item.sentence, (err?: unknown) => {
      if (my !== speechToken || !playing) return;
      if (err) { resetPlayer(); return; }
      playFrom(i + 1);
    }, {rate});
  }

  function saySentence(i: number) {
    const item = rows[i];
    if (!item) return;
    playing = false;
    playBtn.classList.remove('on');
    playBtn.textContent = '▶ ' + playLabel;
    const my = ++speechToken;
    markRow(i);
    o.ports.speak(item.sentence, () => {
      if (my !== speechToken) return;
      markRow(-1);
    }, {rate});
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
    openCard = openWordCard(target.line, {
      word,
      ports: o.ports,
      level: o.level,
      known,
      onHearSentence: () => saySentence(at),
      onSpeakWord: () => {
        cancelSpeech(o.ports);
        playing = false;
        playBtn.classList.remove('on');
        playBtn.textContent = '▶ ' + playLabel;
        markRow(-1);
      },
      onResolved: (faText) => {
        if (faText && o.onTap) o.onTap(word, key, faText);
      },
    });
  }

  rates.forEach(([value, label]) => {
    const b = h('button', {type: 'button', class: 'strbtn' + (value === rate ? ' on' : '')}, label) as HTMLButtonElement;
    b.addEventListener('click', () => {
      rate = value;
      rateBtns.forEach((x, k) => { const pair = rates[k]; x.classList.toggle('on', !!pair && pair[0] === rate); });
      if (playing && current >= 0) {
        const at = current;
        resetPlayer();
        cancelSpeech(o.ports);
        playFrom(at);
      }
    });
    rateBtns.push(b);
    rateBox.append(b);
  });

  playBtn.addEventListener('click', () => {
    if (playing) { stop(); return; }
    playFrom(0);
  });

  const player = h('div', {class: 'stplayer'}, playBtn, rateBox, status);

  o.chapters.forEach((ch) => {
    if (ch.title) {
      script.append(h('div', {class: 'stch'},
        h('span', {}, ch.title.en), fa(ch.title.fa)));
    }
    ch.lines.forEach((p) => {
      seq += 1;
      const at = rows.length;
      const en = h('span', {class: 'en', dir: 'ltr', lang: 'en'});
      en.append(...wordsIn(p.en, (word, btn) => openWord(word, btn, at)));
      const spk = h('button', {type: 'button', class: 'stspk',
        title: 'Hear this sentence — شنیدن جمله',
        'aria-label': 'Hear this sentence: ' + p.en}, '▶');
      spk.addEventListener('click', () => saySentence(at));
      const tx = h('span', {class: 'tx'}, en,
        o.persian && p.fa ? fa(p.fa) : null);
      const row = h('div', {class: 'sts'},
        h('span', {class: 'n', 'aria-hidden': 'true'}, String(seq)),
        tx, spk);
      const line = h('div', {class: 'stline'}, row);
      rows.push({row, sentence: p.en, line});
      script.append(line);
    });
  });
  updateStatus();

  return {
    el: h('div', {class: 'stlistenwrap'}, player, script),
    player,
    script,
    stop,
  };
}
