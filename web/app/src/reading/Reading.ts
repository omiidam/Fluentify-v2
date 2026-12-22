/* ---- reading strategies and passages (#rdpanel / #rdbody), in TS -------
 * The Python-owned Reading module, moved whole: the strategy shelf, the
 * passage reader with Persian under each paragraph, the four-phase loop
 * (purpose, gist, words, writing) before the questions may open, and the
 * marked sets with their 80% gate. It keeps its public shape (mount, load,
 * open, renderList) and its storage (fluentify.reading.v1,
 * fluentify.readloop.v1). The JSON door, the panel switcher and the header
 * search wiring arrive through the reading ports.
 */
import { fa, faP, h, shelfCard, skeleton } from './dom';
import { cancelSpeech, createListen, openWordCard, splitSentences, wordsIn, type ListenHandle } from './listen';
import type { BlankQ, EssayQ, LoopDoc, LoopProfile, LoopEntry, LoopPassageState, LoopStore, McqQ, Passage, PassageState, ReadingDoc, ReadingPorts, ReadingStore, Strategy, TfQ } from './types';

export interface ReadingApi {
  mount(): Promise<void>;
  load(): Promise<ReadingDoc>;
  open(id: string): void;
  renderList(): void;
}

export function createReading(ports: ReadingPorts): ReadingApi {

const KEY = 'fluentify.reading.v1';
const body = (): HTMLElement => document.getElementById('rdbody') as HTMLElement;
const docOr = (): ReadingDoc => doc as ReadingDoc;
const loopDocOr = (): LoopDoc => loopDoc as LoopDoc;
let doc: ReadingDoc | null = null;          // reading.json, once
let pending: Promise<ReadingDoc> | null = null;      // the in-flight fetch
let view: 'list' | string = 'list';       // 'list' | a strategy id
let activeListen: ListenHandle | null = null;

function stopListening() {
  if (activeListen) { activeListen.stop(); activeListen = null; }
}

/* --- state, one entry per strategy, under the plain strategy id. That is
   the key passage 1 always used, so every saved answer stays where it was.
   {id: {picks:{qid:value}, checked:{group:true}, essays:{qid:text}, models:{qid:true}}} */
function read(): ReadingStore {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
}
function write(all: ReadingStore) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* private mode */ }
}
function state(id: string): PassageState {
  const all = read();
  all[id] = all[id] || {picks: {}, checked: {}, essays: {}, models: {}};
  return all[id];
}
function patch(id: string, fn: (one: PassageState) => void) {
  const all = read();
  all[id] = all[id] || {picks: {}, checked: {}, essays: {}, models: {}};
  fn(all[id]);
  write(all);
}
const patchCur = (fn: (one: PassageState) => void) => patch(_current, fn);
const stateCur = () => state(_current);


/* One press, one ring from where the finger landed; skipped when the system
   asks for less motion. The reader opens a beat later so it is seen. */

const opening = (r: Passage) => r.counts.blanks + r.counts.mcq + r.counts.truefalse;
const total = (s: Strategy) => s.counts.blanks + s.counts.mcq + s.counts.truefalse;
const label = (n: number) => n === 1 ? 'question' : 'questions';

/* The three groups that can be marked. An essay is read against a model,
   so it never counts as checked - pretending otherwise would be a lie. */
const GROUPS = ['blanks', 'mcq', 'truefalse'] as const;

/* How far through the one passage a learner is: 0-3 groups marked. */
function marked(id: string) {
  const st: PassageState = read()[id] || {picks: {}, checked: {}, essays: {}, models: {}};
  return GROUPS.filter((g) => st.checked && st.checked[g]).length;
}
function passageCounts(s: Strategy) {
  const got = marked(s.id);
  return {full: got === GROUPS.length ? 1 : 0, markedGroups: got};
}

/* Marking a blank: case, full stops and stray spaces are not the skill
   being tested, so they are folded away before the comparison. */
const tidy = (x: string) => String(x).toLowerCase()
  .replace(/[.,!?;:'"«»()\u00a3\u20ac$]/g, ' ')
  .replace(/\s+/g, ' ').trim();
const accepts = (item: BlankQ, given: string) =>
  [item.answer].concat(item.also || []).some((a: string) => tidy(a) === tidy(given));

/* Feedback says which paragraph answers the question, and the button takes
   the reader there instead of asking them to count paragraphs. */
function showPara(n: number) {
  const ps = body().querySelectorAll('.rdpassage .rdpara');
  const p = ps[n - 1];
  if (!p) return;
  p.scrollIntoView({block: 'center', behavior: 'smooth'});
  p.classList.add('flash');
  setTimeout(() => p.classList.remove('flash'), 1400);
}
function evidence(n: number | undefined) {
  if (!n) return null;
  return h('button', {type: 'button', class: 'rdev', onclick: () => showPara(n)},
    'See paragraph ' + n + ' in the passage');
}

/* ---------------------------------------------------------------- list -- */
/* One card per strategy: number, level label above the title, what the
   lesson is, a divider, how far in it is, and a ghost Start. */
function rdCard(s: Strategy, i: number) {
  const pc = passageCounts(s);
  const done = pc.full === 1;
  const status = done ? 'finished'
    : pc.markedGroups ? 'in progress' : 'not started';
  return shelfCard({
    index: i,
    level: s.level,
    titleEn: s.title.en,
    titleFa: s.title.fa,
    meta: s.minutes + ' min · ' + total(s) + ' ' + label(total(s)),
    state: status,
    cta: 'Listen',
    done,
    ariaLabel: s.title.en + ' - ' + s.title.fa + ' - listen and read' + (done ? ' - finished' : ''),
    onOpen: () => open(s.id),
  });
}

function renderList() {
  stopListening();
  const wrap = body();
  wrap.replaceChildren();
  /* the six-stage loop sits above the ten strategies it wraps: it is the
     order to read in, the cards below are the material */
  const place = calibCard();
  if (place) wrap.append(place);
  wrap.append(bankCard());
  /* A recommendation is the end of a cycle, not the entrance: before the
     first word is tapped there is nothing to recommend from. */
  if (Object.keys(bank()).length) {
    const rec = recCard(null, 'Stage 6 · the text to read next');
    if (rec) wrap.append(rec);
  }

  const list = h('div', {class: 'rdlist'});
  docOr().strategies.forEach((s: Strategy, i: number) => list.append(rdCard(s, i)));
  wrap.append(list);
}

/* ------------------------------------------------------------ question -- */
/* One blank: the sentence is split on ___ so the input sits inside it. */
function blankItem(_s: Strategy, q: BlankQ, i: number, st: PassageState, _repaint?: unknown) {
  const id = 'b' + i;
  const card = h('div', {class: 'rditem'}, h('div', {class: 'rdstem'}));
  const stem = card.firstChild as HTMLElement;
  stem.append(h('span', {class: 'rdnum2'}, String(i + 1)));
  q.sentence.split('___').forEach((part: string, k: number) => {
    if (k) {
      // a narrow field: the gap is one word or a short phrase, and a
      // 180px box breaks the sentence into two unreadable halves
      const input = h('input', {
        type: 'text', class: 'rdblank', inputmode: 'text', size: '10',
        autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Answer ' + (i + 1),
      });
      (input as HTMLInputElement).value = (st.picks[id] as string) || '';
      input.addEventListener('input', () => {
        st.picks[id] = (input as HTMLInputElement).value;
        patchCur((s: PassageState) => { s.picks[id] = (input as HTMLInputElement).value; });
        card.classList.remove('right', 'wrong');
        input.classList.remove('right', 'wrong');
        const fb = card.querySelector('.rdfb');
        if (fb) fb.remove();
      });
      input.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); check('blanks'); }
      });
      stem.append(input);
    }
    stem.append(document.createTextNode(part));
  });
  card.append(h('div', {class: 'rdhint'}, q.hint.en, fa(q.hint.fa)));
  return card;
}

function mcqItem(q: McqQ, i: number, st: PassageState) {
  const id = 'm' + i;
  const card = h('div', {class: 'rditem'});
  const stem = h('div', {class: 'rdstem'}, h('span', {class: 'rdnum2'}, String(i + 1)));
  stem.append(document.createTextNode(q.q));
  card.append(stem);
  q.options.forEach((opt: string, k: number) => {
    const btn = h('button', {
      type: 'button', class: 'rdopt' + (st.picks[id] === k ? ' on' : ''),
      'aria-pressed': st.picks[id] === k ? 'true' : 'false',
    }, h('span', {class: 'k'}, 'ABCD'[k]), h('span', {}, opt));
    btn.addEventListener('click', () => {
      patchCur((s: PassageState) => { s.picks[id] = k; if (s.checked) delete s.checked.mcq; });
      card.querySelectorAll('.rdopt').forEach((b) => {
        b.classList.remove('on', 'right', 'wrong');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('on');
      btn.setAttribute('aria-pressed', 'true');
      card.classList.remove('right', 'wrong');
      const fb = card.querySelector('.rdfb');
      if (fb) fb.remove();
      refreshScore();
    });
    card.append(btn);
  });
  card.dataset.key = id;
  return card;
}

function tfItem(q: TfQ, i: number, st: PassageState) {
  const id = 't' + i;
  const card = h('div', {class: 'rditem'});
  const stem = h('div', {class: 'rdstem'}, h('span', {class: 'rdnum2'}, String(i + 1)));
  stem.append(document.createTextNode(q.statement));
  const row = h('div', {class: 'rdtf', style: 'margin-top:7px'});
  ([['True', true], ['False', false]] as [string, boolean][]).forEach(([txt, val]) => {
    const b = h('button', {
      type: 'button', class: st.picks[id] === val ? 'on' : '',
      'aria-pressed': st.picks[id] === val ? 'true' : 'false',
    }, txt);
    b.addEventListener('click', () => {
      patchCur((s: PassageState) => { s.picks[id] = val; if (s.checked) delete s.checked.truefalse; });
      row.querySelectorAll('button').forEach((x) => {
        x.classList.remove('on', 'right', 'wrong');
        x.setAttribute('aria-pressed', 'false');
      });
      b.classList.add('on');
      b.setAttribute('aria-pressed', 'true');
      card.classList.remove('right', 'wrong');
      const fb = card.querySelector('.rdfb');
      if (fb) fb.remove();
      refreshScore();
    });
    row.append(b);
  });
  card.append(stem, row);
  card.dataset.key = id;
  return card;
}

function essayItem(_s: Strategy, q: EssayQ, i: number, st: PassageState) {
  const id = 'e' + i;
  const card = h('div', {class: 'rditem'});
  const stem = h('div', {class: 'rdstem'}, h('span', {class: 'rdnum2'}, String(i + 1)));
  stem.append(document.createTextNode(q.prompt.en));
  card.append(stem, h('div', {class: 'rdhint'}, fa(q.prompt.fa)));

  const area = h('textarea', {
    class: 'rdarea', rows: '4', spellcheck: 'true',
    'aria-label': 'Your answer to question ' + (i + 1),
    placeholder: 'Write here…',
  });
  (area as HTMLTextAreaElement).value = (st.essays[id] as string) || '';
  const count = h('span', {class: 'rdcount'});
  const aim = q.min_words || 50;
  const tick = () => {
    const n = ((area as HTMLTextAreaElement).value.trim().match(/\S+/g) || []).length;
    count.textContent = n + ' words' +
      (n >= aim ? ' ✓' : ' · aim for ' + aim + '-' + (aim + 30));
    count.classList.toggle('ok', n >= aim);
  };
  area.addEventListener('input', () => {
    patchCur((x: PassageState) => { x.essays[id] = (area as HTMLTextAreaElement).value; });
    tick();
  });
  tick();

  const showBtn = h('button', {type: 'button', class: 'rdsmall'}, 'Show a model answer');
  const bar = h('div', {class: 'rdessaybar'}, count, showBtn);
  const tips = h('div', {},
    h('div', {class: 'rdlabel', style: 'margin:4px 0 2px'},
      'What a good answer does', fa('جواب خوب چه می‌کند')),
    h('ul', {class: 'rdtips'}));
  q.tips.forEach((t) => {
    (tips.lastChild as HTMLElement).append(h('li', {},
      h('span', {class: 'ten'}, t.en),
      fa(t.fa, 'tfa')));
  });

  const model = h('div', {class: 'rdmodel', hidden: true},
    h('div', {class: 'lbl'}, 'Model answer'),
    h('p', {}, q.model.en), faP(q.model.fa));

  showBtn.addEventListener('click', () => {
    const open = model.hidden;
    model.hidden = !open;
    showBtn.textContent = open ? 'Hide the model answer' : 'Show a model answer';
    patchCur((x) => { x.models[id] = open; });
  });
  if (st.models[id]) {
    model.hidden = false;
    showBtn.textContent = 'Hide the model answer';
  }

  card.append(h('div', {class: 'rdessay', style: 'margin-top:8px'},
    area, bar, tips, model));
  return card;
}

/* ======================= the reading loop ================================
   The section already had ten strategies and thirty passages. What it did
   not have is the part around them that the evidence asks for, and this is
   it - six stages, in order, for one passage:

     1. place    a cold-start level from two questions, plus the goal and the
                 pressure the learner is reading under
     2. prepare  a purpose, one background question, three essential words -
                 not every unknown word
     3. read     twice: with Persian help, then the same passage with none
     4. check    the passage's own questions, with a reread prompt and an
                 80% gate before the level goes up
     5. write    one or two sentences back, and the tapped words saved
     6. next     a recommendation that recycles those words in a new text

   The loop never replaces what was there: the strategy lesson, the passage,
   the questions and their answer keys are untouched, and a learner who never
   opens the loop still gets the old section. */
const LOOP_KEY = 'fluentify.readloop.v1';
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
let loopDoc: LoopDoc | null = null;
let loopPending: Promise<LoopDoc | null> | null = null;

function loopAll() {
  try { return (JSON.parse(localStorage.getItem(LOOP_KEY) || '{}') || {}) as LoopStore; }
  catch (e) { return {}; }
}
function loopWrite(all: LoopStore) {
  try { localStorage.setItem(LOOP_KEY, JSON.stringify(all)); } catch (e) { /* private */ }
}
function loopPatch(fn: (all: LoopStore) => void): LoopStore {
  const all = loopAll();
  fn(all);
  loopWrite(all);
  return all;
}
const myProfile = (): LoopProfile => loopAll().profile || {};
const levelOf = (name: string) => {
  const i = LEVELS.indexOf(String(name || '').toUpperCase());
  return i < 0 ? 2 : i;
};
const loopKey = () => _current;
function loopState(): LoopPassageState {
  const all = loopAll();
  all.passages = all.passages || {};
  all.passages[loopKey()] = all.passages[loopKey()]
    || {phase: 0, taps: {}, done: {}};
  return all.passages[loopKey()] as LoopPassageState;
}
function loopSet(fn: (one: LoopPassageState, all: LoopStore) => void) {
  loopPatch((all) => {
    all.passages = all.passages || {};
    const k = loopKey();
    all.passages[k] = all.passages[k] || {phase: 0, taps: {}, done: {}};
    fn(all.passages[k], all);
  });
}
const loopEntry = (id: string): LoopEntry | null => (loopDoc && loopDoc.passages[id]) || null;
const bank = () => loopAll().bank || {};
function bankAdd(word: string, faText: string, from: string) {
  loopPatch((all) => {
    all.bank = all.bank || {};
    const key = String(word).toLowerCase();
    const row = all.bank[key] || {fa: faText, n: 0, from: []};
    row.fa = row.fa || faText;
    row.n += 1;
    if (from && row.from.indexOf(from) < 0) row.from.push(from);
    all.bank[key] = row;
  });
}

/* --- stage 1: placing the reader ----------------------------------------
   Two questions, not a test: the middle band first, up when the answer is
   right, down when it is wrong. A learner who is placed too high gets a
   text that frightens them; one placed too low gets bored and stops. */
function calibCard() {
  const prof = myProfile();
  if (!loopDoc || !(loopDocOr().calibration || []).length) return null;
  if (!prof.level) return calibForm();
  return h('div', {class: 'rdplace'},
    h('div', {class: 'rdplacerow'},
      h('span', {class: 'rdlevel'}, 'Your reading level: ', h('b', {}, prof.level)),
      prof.goal ? h('span', {class: 'rdgoal'}, 'goal: ' + prof.goal) : null,
      prof.pressure ? h('span', {class: 'rdgoal'}, 'pressure: ' + prof.pressure) : null,
      h('button', {type: 'button', class: 'rdsmall', onclick: () => {
        loopPatch((all) => { all.profile = {}; });
        renderList();
      }}, 'Check again')));
}

/* The untaken placement: goal, pressure, then the two questions. */
function calibForm() {
  const card = h('div', {class: 'rdcalib'});
  const draft: {goal: string; pressure: string; step: number; level: string; q: number; done?: boolean} = {goal: '', pressure: '', step: 0, level: '', q: -1};
  const goals = [['reading news', 'news'], ['passing an exam', 'exam'],
                 ['reading for study', 'study'], ['reading for pleasure', 'pleasure']];
  const pressures = [['relaxed', 'low'], ['a bit of time pressure', 'mid'],
                     ['exam and deadline pressure', 'high']];

  function finish(level: string) {
    loopPatch((all) => {
      all.profile = {goal: draft.goal, pressure: draft.pressure,
                     level, at: Date.now()};
    });
    renderList();
  }

  function ask(index: number) {
    const item = (loopDocOr().calibration || [])[index];
    if (!item) { finish('B1'); return; }
    draft.q = index;
    card.replaceChildren(
      h('div', {class: 'rdcalibstep'}, 'Question ' + (index === 1 ? '1' : '2') + ' of 2'),
      h('p', {class: 'rdcalibq'}, item.q),
      h('div', {class: 'rdcalibopts'}, item.options.map((opt: string, k: number) =>
        h('button', {type: 'button', class: 'rdopt', onclick: () => {
          const right = k === item.answer;
          /* start at the middle question; right goes up, wrong goes down,
             and the second answer is the level. Two questions place most
             readers without a test they can fail. */
          const levelAt = (idx: number, ok: boolean) => idx === 0 ? (ok ? 'A2' : 'A1')
            : idx === 1 ? (ok ? 'B1' : 'A2')
            : (ok ? 'B2' : 'B1');
          const next = index === 1 ? (right ? 2 : 0) : null;
          const level = levelAt(index, right);
          if (next === null) { finish(level); return; }
          draft.step += 1;
          draft.level = level;
          ask(next);
        }}, opt))));
  }

  function stepGoal() {
    card.replaceChildren(
      h('div', {class: 'rdcalibstep'}, 'Stage 1 · before any text'),
      h('p', {class: 'rdcalibq'},
        'Why are you reading? It decides which texts you get first.'),
      faP('چرا می‌خوانی؟ همین تعیین می‌کند اول چه متن‌هایی به تو برسد.'),
      h('div', {class: 'rdcalibopts'}, (goals as [string, string][]).map(([label, _value]) =>
        h('button', {type: 'button', class: 'rdopt', onclick: () => {
          draft.goal = label;
          stepPressure();
        }}, label))));
  }

  function stepPressure() {
    card.replaceChildren(
      h('div', {class: 'rdcalibstep'}, 'Stage 1 · before any text'),
      h('p', {class: 'rdcalibq'}, 'How much pressure are you reading under?'),
      faP('برای خواندن چقدر فشار داری؟'),
      h('div', {class: 'rdcalibopts'}, (pressures as [string, string][]).map(([label, _value]) =>
        h('button', {type: 'button', class: 'rdopt', onclick: () => {
          draft.pressure = label;
          draft.level = _value;
          ask(1);
        }}, label))),
      h('p', {class: 'rdhints'},
        'A tense reader gets more Persian at first, and more time. ',
        fa('خوانندهٔ مضطرب اولش فارسی بیشتر و وقت بیشتری می‌گیرد.')));
  }

  stepGoal();
  return card;
}

/* --- stage 6: the next text --------------------------------------------
   Level keeps the passage readable; the word bank decides *which* passage,
   so the words a learner tapped come back inside a new text instead of on
   a flashcard. Behaviour is the third signal: a passage whose questions are
   already answered is a poor recommendation. */
function recommend(exceptKey: string | null): { id: string; r: Passage; s: Strategy; score: number; overlap: number; dist: number; finished: boolean } | null {
  const prof = myProfile();
  const level = levelOf(prof.level || 'B1');
  const wish = String(prof.goal || '').toLowerCase();
  const words = Object.keys(bank());
  const all = loopAll();
  let best: { id: string; r: Passage; s: Strategy; score: number; overlap: number; dist: number; finished: boolean } | null = null;
  docOr().strategies.forEach((s: Strategy) => {
    const r = s.readings[0] as Passage;
    if (!r) return;
    if (exceptKey && s.id === exceptKey) return;
    const e = loopEntry(s.id);
    const overlap = words.filter((w) => e && e.gloss && e.gloss[w]).length;
    const seen = (all.passages || {})[s.id] || {};
    const finished = !!(seen.done && (seen.done.read2 || seen.done.quiz));
    const dist = Math.abs(levelOf(r.level) - level);
    let score = overlap * 5 - dist * 4 - (finished ? 6 : 0);
    if (wish && e && e.purpose && e.purpose.en.toLowerCase().indexOf((wish.split(' ')[0] || '')) >= 0) score += 1;
    if (!best || score > best.score) {
      best = {id: s.id, r, s, score, overlap, dist, finished};
    }
  });
  return best;
}

function recCard(key: string | null, why?: string) {
  const rec = recommend(key);
  if (!rec) return null;
  const reasons: string[] = [];
  if (rec.overlap) reasons.push(rec.overlap + ' word' + (rec.overlap > 1 ? 's' : '') + ' from your bank');
  if (rec.dist === 0) reasons.push('your level');
  else if (rec.dist === 1) reasons.push('one step from your level');
  if (!rec.finished) reasons.push('not read yet');
  return h('div', {class: 'rdrec'},
    h('div', {class: 'rdrecstep'}, why || 'Stage 6 · your next text'),
    h('p', {class: 'rdrectitle'}, rec.r.title.en),
    fa(rec.s.title.fa, 'rdrecfa'),
    h('p', {class: 'rdrecwhy'}, reasons.join(' · ')),
    h('button', {type: 'button', class: 'rdgo', onclick: () => open(rec.id)},
      'Open it ›'));
}

/* --- the word bank ------------------------------------------------------ */
function bankCard() {
  const rows = Object.keys(bank());
  const card = h('div', {class: 'rdbank'});
  const head = h('div', {class: 'rdbankhead'},
    h('b', {}, 'Your words'),
    h('span', {class: 'n'}, rows.length
      ? rows.length + ' kept · they come back in the next texts'
      : 'words you tap while reading land here'));
  card.append(head);
  if (rows.length) {
    const list = h('div', {class: 'rdbanklist'});
    rows.slice(0, 6).forEach((w) => {
      const row = bank()[w] || ({fa: '', n: 0, from: []} as const);
      list.append(h('span', {class: 'rdbankword'}, h('b', {}, w), fa(row.fa || '', 'rdbankfa')));
    });
    card.append(list);
  }
  return card;
}

/* --- stage 3: the two reads --------------------------------------------
   Phase one is the passage with a Persian meaning behind the words that
   carry it - not behind every word, which turns reading into translation.
   Phase two is the same passage with no help at all, and it is the read that
   does the work: the learner reconstructs the meaning instead of looking it
   up a second time. */
function readBody(s: Strategy, r: Passage, entry: LoopEntry | null, phase: number) {
  const box = h('div', {class: 'rdread' + (phase === 2 ? ' bare' : '')});
  if (phase !== 1 || !entry) {
    r.paragraphs.forEach((text: string, i: number) => {
      box.append(h('div', {class: 'rdpara', dir: 'ltr', lang: 'en',
        'data-para': String(i + 1)}, text));
    });
    return box;
  }
  const gloss = entry.gloss || {};
  r.paragraphs.forEach((text: string, i: number) => {
    const para = h('div', {class: 'rdpara', dir: 'ltr', lang: 'en',
      'data-para': String(i + 1)});
    splitSentences(text).forEach((sentence) => {
      const line = h('span', {class: 'rdsent'});
      line.append(...wordsIn(sentence, (word: string, btn: HTMLElement) => {
        const key = word.toLowerCase().replace(/\u2019/g, "'");
        const open = para.querySelector('.stwcard') as HTMLElement | null;
        const same = !!open && open.dataset.word === key;
        para.querySelectorAll('.stwcard').forEach((x) => x.remove());
        para.querySelectorAll('.stw.on').forEach((x) => x.classList.remove('on'));
        if (same) return;
        btn.classList.add('on');
        if (gloss[key]) btn.classList.add('tapped');
        const card = openWordCard(para, {
          word, ports, level: r.level,
          known: gloss[key] ? {fa: gloss[key] as string} : undefined,
          onHearSentence: () => { cancelSpeech(ports); ports.speak(sentence); },
          onResolved: (faText: string) => {
            btn.classList.add('tapped');
            if (!faText) return;
            loopSet((x: LoopPassageState) => {
              x.taps = x.taps || {};
              x.taps[key] = (x.taps[key] ?? 0) + 1;
            });
            bankAdd(key, faText, s.id);
          },
        });
        card.dataset.word = key;
      }));
      const spk = h('button', {type: 'button', class: 'stspk',
        title: 'Hear this sentence — شنیدن جمله',
        'aria-label': 'Hear this sentence: ' + sentence}, '▶');
      spk.addEventListener('click', () => { cancelSpeech(ports); ports.speak(sentence); });
      line.append(' ', spk);
      para.append(line, ' ');
    });
    box.append(para);
  });
  return box;
}

function phaseBar(s: Strategy, _r: Passage, _entry: LoopEntry | null, phase: number) {
  const tapped = Object.keys((loopState().taps) || {}).length;
  const bar = h('div', {class: 'rdphase'});
  const step = (n: number, title: string, stepBody: string, action: HTMLElement | null) => h('div', {class: 'rdphasestep'},
    h('span', {class: 'rdstepn', 'aria-hidden': 'true'}, String(n)),
    h('div', {class: 'rdsteptx'}, h('b', {}, title), h('span', {}, stepBody)),
    action || null);
  const go = (n: number) => () => {
    loopSet((x: LoopPassageState) => { x.phase = n; if (n >= 3) { x.done = x.done || {}; x.done.read2 = true; } });
    renderStrategy(s.id);
  };
  if (phase === 0) {
    bar.append(step(1, 'Listen first',
      'Hear the passage sentence by sentence. Follow the script, then read it with help.',
      h('button', {type: 'button', class: 'rdgo small', onclick: go(1)},
        'I listened — read with help ›')));
  } else if (phase === 1) {
    bar.append(step(2, 'Read with help',
      tapped + ' word' + (tapped === 1 ? '' : 's') + ' opened so far. ' +
      'When the passage makes sense, stop tapping.',
      h('button', {type: 'button', class: 'rdgo small', onclick: go(2)},
        'Second read, no help ›')));
  } else if (phase === 2) {
    bar.append(step(3, 'Read it again without help',
      'Same words, no Persian. Rebuild the meaning from memory - this is the ' +
      'read that sticks. The questions unlock when you finish.',
      h('button', {type: 'button', class: 'rdgo small', onclick: go(3)},
        'I read it again ✓')));
  } else {
    bar.append(step(4, 'Questions unlocked',
      'Answer from what you understood, then read the explanation under any ' +
      'wrong answer before you move on.',
      h('button', {type: 'button', class: 'rdsmall', onclick: go(1)},
        'Read once more with help')));
  }
  return bar;
}

/* --- stage 2: before the text ------------------------------------------ */
function preCard(_s: Strategy, _r: Passage, entry: LoopEntry | null) {
  if (!entry) return null;
  const state = loopState();
  const card = h('div', {class: 'rdpre'},
    h('div', {class: 'rdlabel'}, 'Before you read', fa('پیش از خواندن')),
    h('p', {class: 'rdp'}, entry.purpose.en),
    faP(entry.purpose.fa, 'rdp'),
    h('p', {class: 'rdp rdprebg'}, entry.background.en),
    faP(entry.background.fa, 'rdp'));

  /* the answer to the background question is the schema the text hangs on,
     so it is kept, not graded */
  const line = h('textarea', {class: 'rdbankline', rows: '2',
    'aria-label': 'What you already know',
    placeholder: 'One line, in either language…'});
  (line as HTMLTextAreaElement).value = (state.before || '');
  line.addEventListener('input', () => loopSet((x: LoopPassageState) => { x.before = (line as HTMLTextAreaElement).value; }));
  card.append(line);

  if (entry.key && entry.key.length) {
    const words = h('div', {class: 'rdkeys'});
    entry.key.forEach((w: string) => {
      const faText = (entry.gloss || {})[w] || '';
      const row = h('div', {class: 'rdkeyrow'});
      row.append(h('button', {
        type: 'button', class: 'rdkey',
        'aria-label': w + ' - ' + (faText || 'no meaning recorded'),
        onclick: (ev: MouseEvent) => {
          const shown = (ev.currentTarget as HTMLElement).classList.toggle('on');
          (ev.currentTarget as HTMLElement).setAttribute('aria-expanded', shown ? 'true' : 'false');
        },
      }, h('b', {}, w),
        faText && h('span', {class: 'rdkeyfa'}, faText)));
      const sayWord = h('button', {type: 'button', class: 'stspk',
        title: 'Hear this word — شنیدن واژه', 'aria-label': 'Hear ' + w}, '▶');
      sayWord.addEventListener('click', () => {
        cancelSpeech(ports);
        ports.speak(String(w));
      });
      row.append(sayWord);
      const mark = ports.bookmark?.({en: String(w), fa: faText, level: ''});
      if (mark) { mark.classList.add('rv-inline'); row.append(mark); }
      words.append(row);
    });
    card.append(h('div', {class: 'rdlabel', style: 'margin:9px 0 4px'},
      'Three words worth knowing', fa('سه واژهٔ کلیدی')), words);
  }

  /* The people, places and organisations in the text, listed before it.
     Knowing which names are new is the schema check: a reader who has
     never heard of the place spends the first paragraph lost in it. */
  const names = (entry.entities || []).slice(0, 6);
  if (names.length) {
    const chips = h('div', {class: 'rdents'});
    names.forEach((name: string) => {
      const off = (state.unknown || []).indexOf(name) >= 0;
      const chip = h('button', {
        type: 'button', class: 'rdent' + (off ? ' new' : ''),
        'aria-pressed': off ? 'true' : 'false',
        title: 'Tap if this name is new to you',
      }, name);
      chip.addEventListener('click', () => {
        loopSet((x) => {
          const set = (x.unknown || []);
          const at = set.indexOf(name);
          if (at < 0) set.push(name); else set.splice(at, 1);
          x.unknown = set;
        });
        const now = chip.classList.toggle('new');
        chip.setAttribute('aria-pressed', now ? 'true' : 'false');
      });
      chips.append(chip);
    });
    card.append(h('div', {class: 'rdlabel', style: 'margin:9px 0 4px'},
      'Names in this text', fa('نام‌های این متن')), chips,
      h('p', {class: 'rdhints'},
        'Tap the ones that are new. They are not vocabulary - a name needs '
        + 'no meaning, only a place in the story.'),
      fa('روی آن‌هایی که تازه‌اند بزن. این‌ها واژه نیستند؛ فقط باید بدانی '
         + 'کجای متن‌اند.'));
  }
  return card;
}

/* --- stage 5: write something back ------------------------------------- */
function outputCard(_s: Strategy, _r: Passage, entry: LoopEntry | null) {
  if (!entry || !entry.output || !entry.output.en) return null;
  const saved = (loopState().write || {});
  const area = h('textarea', {class: 'rdarea', rows: '3', spellcheck: 'true',
    'aria-label': 'Your summary of the passage',
    placeholder: 'One or two sentences…'});
  (area as HTMLTextAreaElement).value = (saved as {text?: string}).text || '';
  const count = h('span', {class: 'rdcount'});
  const aim = entry.output.min_words || 20;
  const tick = () => {
    const n = ((area as HTMLTextAreaElement).value.trim().match(/\S+/g) || []).length;
    count.textContent = n + ' words' + (n >= aim ? ' ✓ saved' : ' · aim for ' + aim + '+');
    count.classList.toggle('ok', n >= aim);
  };
  area.addEventListener('input', () => {
    loopSet((x: LoopPassageState) => { x.write = {text: (area as HTMLTextAreaElement).value}; x.done = x.done || {}; x.done.write = false; });
    tick();
  });
  area.addEventListener('change', () => {
    loopSet((x: LoopPassageState) => { x.done = x.done || {}; x.done.write = true; });
  });
  tick();
  const tapped = Object.keys((loopState().taps) || {});
  const proved = tapped.slice(0, 8);
  const card = h('div', {class: 'rdsec rdout'},
    h('div', {class: 'rdlabel'}, 'Say it back', fa('بازگو')),
    h('p', {class: 'rdp'}, entry.output.en),
    faP(entry.output.fa, 'rdp'),
    area,
    h('div', {class: 'rdessaybar'}, count),
    tapped.length
      ? h('p', {class: 'rdhints'}, 'Kept for your next text: ' + proved.join(', ') +
          (tapped.length > proved.length ? ' and ' + (tapped.length - proved.length) + ' more' : ''))
      : h('p', {class: 'rdhints'}, 'No words tapped in this passage - that is fine if it was easy.'));
  return card;
}

/* -------------------------------------------------------------- checking - */
let _current = '';

function check(group: 'blanks' | 'mcq' | 'truefalse') {
  const s = docOr().strategies.find((x: Strategy) => x.id === _current);
  if (!s) return;
  type BagQ = { answer: number | boolean | string; why: {en: string; fa: string}; hint: {en: string; fa: string}; para?: number };
  const q = ((s.readings[0] as Passage) as Passage).questions[group] as unknown as BagQ[];
  const st = stateCur();
  let right = 0;

  const items = [...body().querySelectorAll('[data-group="' + group + '"] .rditem')];
  items.forEach((card: Element, i: number) => {
    const item = q[i] as BagQ;
    card.classList.remove('right', 'wrong');
    card.querySelectorAll('.right, .wrong').forEach((x) => x.classList.remove('right', 'wrong'));
    const old = card.querySelector('.rdfb');
    if (old) old.remove();

    let ok = false;
    let fb;
    if (group === 'blanks') {
      const input = card.querySelector('.rdblank') as HTMLInputElement | null;
      const given = String(st.picks['b' + i] || '').trim();
      ok = accepts(item as unknown as BlankQ, given);
      input?.classList.add(ok ? 'right' : 'wrong');
      if (!ok && input) input.value = given;   // keep what they wrote; the answer is below
      fb = h('div', {class: 'rdfb'},
        h('span', {class: ok ? 'ok' : 'no'},
          ok ? '✓ Correct' : '✗ The word in the passage is "' +
                             String(item.answer) + '"'),
        ok ? null : h('p', {}, (item as BagQ).hint.en), ok ? null : fa((item as BagQ).hint.fa));
      const ev = evidence((item as BagQ).para);
      if (ev) fb.append(ev);
    } else if (group === 'mcq') {
      const given = st.picks['m' + i];
      ok = given === item.answer;
      card.querySelectorAll('.rdopt').forEach((b, k) => {
        if (k === item.answer) b.classList.add('right');
        else if (k === given) b.classList.add('wrong');
      });
      fb = h('div', {class: 'rdfb'},
        h('span', {class: ok ? 'ok' : 'no'},
          ok ? '✓ Correct' : '✗ The answer is ' + 'ABCD'[item.answer as number] +
                             (given === undefined ? '' : ' — you chose ' +
                              'ABCD'[given as number])),
        h('p', {}, (item as BagQ).why.en), faP((item as BagQ).why.fa));
      const ev = evidence((item as BagQ).para);
      if (ev) fb.append(ev);
    } else {
      const given = st.picks['t' + i];
      ok = given === item.answer;
      card.querySelectorAll('.rdtf button').forEach((b, k) => {
        const val = k === 0;
        if (val === item.answer) b.classList.add('right');
        else if (val === given) b.classList.add('wrong');
      });
      fb = h('div', {class: 'rdfb'},
        h('span', {class: ok ? 'ok' : 'no'},
          ok ? '✓ Correct' : '✗ ' + (item.answer ? 'True' : 'False')),
        h('p', {}, (item as BagQ).why.en), faP((item as BagQ).why.fa));
      const ev = evidence((item as BagQ).para);
      if (ev) fb.append(ev);
    }
    card.classList.add(ok ? 'right' : 'wrong');
    card.append(fb);
    if (ok) right++;
  });

  patchCur((x: PassageState) => { x.checked = x.checked || {}; x.checked[group] = true; x.score = x.score || {}; x.score[group] = right; });

  const btn = body().querySelector('[data-check="' + group + '"]');
  if (btn) {
    btn.textContent = right + ' of ' + q.length + ' correct';
    btn.classList.remove('ghost');
  }
  refreshScore();
}

function refreshScore() {
  const badge = body().querySelector('.rdscore');
  const s = docOr().strategies.find((x: Strategy) => x.id === _current);
  if (!badge || !s) return;
  const st: PassageState = (read()[_current] || {}) as PassageState;
  const sc = st.score || {};
  const done = Object.keys(sc).length;
  const right = Object.values(sc).reduce((a: number, b: number) => a + b, 0);
  const r = (s.readings[0] as Passage);
  const all = opening(r as Passage);
  badge.textContent = done
    ? right + ' of ' + all + ' right · ' + done + ' of 3 checked'
    : all + ' answerable questions';

  /* Once all three groups have been marked there is a result to show, and
     a next step. Until then the box stays away rather than showing zeros. */
  const box = body().querySelector('.rdresult');
  if (!box) return;
  if (done < GROUPS.length) { (box as HTMLElement).hidden = true; return; }
  const pct = Math.round(right * 100 / all);
  (box as HTMLElement).hidden = false;
  const head = pct >= 80
    ? ['Strong reading. ' + right + ' of ' + all + ' right (' + pct + '%)',
       'خواندن قوی. ' + right + ' از ' + all + ' درست (' + pct + '٪)',
       'Look at the two or three you missed, then move on to the next '
         + 'passage - this one is doing its job.',
       'به دو یا سه موردی که اشتباه شد نگاه کن و بعد سراغ متن بعدی '
         + 'برو؛ این یکی کارش را کرده.']
    : pct >= 50
    ? ['Getting there. ' + right + ' of ' + all + ' right (' + pct + '%)',
       'نزدیک شدی. ' + right + ' از ' + all + ' درست (' + pct + '٪)',
       'Re-read the paragraphs behind the questions you missed - they are '
         + 'named under each answer - then check those two groups again.',
       'پاراگراف‌های پشت سؤال‌های اشتباه را دوباره بخوان - زیر هر جواب '
         + 'نامشان آمده - بعد آن دو بخش را دوباره بررسی کن.']
    : ['Worth a second pass. ' + right + ' of ' + all + ' right (' +
       pct + '%)',
       'یک دور دیگر لازم است. ' + right + ' از ' + all + ' درست (' +
       pct + '٪)',
       'The passage is short: read it once with the strategy in mind, then '
         + 'answer again. Every wrong answer here points at a paragraph you '
         + 'can reread in thirty seconds.',
       'متن کوتاه است: یک بار با راهبرد در ذهن بخوانش و بعد دوباره جواب '
         + 'بده. هر جواب غلط به پاراگرافی اشاره می‌کند که در سی ثانیه '
         + 'می‌توانی دوباره بخوانی.'];
  /* Stage 6 arrives with the mark, not before it: the next text is chosen
     from the words this reading actually cost the learner. */
  const here = body();
  if (pct >= 80 && here && !here.querySelector('.rdrec')) {
    const rec = recCard(_current, 'Stage 6 · the text to read next');
    const foot = here.querySelector('.rdfoot');
    if (rec) foot ? foot.before(rec) : here.append(rec);
  }

  box.replaceChildren(
    h('b', {}, head[0] as string),
    h('div', {class: 'rdrows'},
      h('span', {}, 'Fill in the blanks ' + (sc.blanks ?? 0) + '/' +
        r.counts.blanks),
      h('span', {}, 'Multiple choice ' + (sc.mcq ?? 0) + '/' +
        r.counts.mcq),
      h('span', {}, 'True or false ' + (sc.truefalse ?? 0) + '/' +
        r.counts.truefalse)),
    h('p', {class: 'rdp'}, head[2] as string),
    faP(head[3] as string, 'rdp'));
}

/* ------------------------------------------------------------- detail -- */
function renderStrategy(id: string) {
  const s = docOr().strategies.find((x: Strategy) => x.id === id);
  stopListening();
  const wrap = body();
  wrap.replaceChildren();
  if (!s) { renderList(); return; }
  _current = id;
  const r = (s.readings[0] as Passage);
  const st = stateCur();
  const n = docOr().strategies.indexOf(s);

  wrap.append(h('div', {class: 'rdbar'},
    h('button', {type: 'button', class: 'rdback', onclick: () => { view = 'list'; renderList(); }},
      '\u2039 All strategies'),
    h('span', {class: 'rdscore'})));

  wrap.append(h('div', {class: 'rdhero'},
    h('h4', {}, h('span', {'aria-hidden': 'true'}, s.icon), s.title.en,
      h('span', {class: 'lvl'}, s.level)),
    faP(s.title.fa, 'rdhero-fa')));

  /* One short explanation instead of four separate blocks. */
  const secLesson = h('div', {class: 'rdsec rdlesson'},
    h('div', {class: 'rdlabel'}, 'The lesson', fa('درس این راهبرد')),
    h('p', {class: 'rdp'}, s.explain.en),
    faP(s.explain.fa, 'rdp'));

  /* worked example: the text, then the same text read by someone who
     knows the strategy - the second half is what teaches. */
  const analysis = h('ol', {class: 'rdsteps'});
  s.example.steps.forEach((line, i) => {
    analysis.append(h('li', {},
      h('span', {class: 'sn', 'aria-hidden': 'true'}, String(i + 1)),
      h('span', {class: 'stx'},
        h('span', {class: 'sen'}, line.en),
        h('span', {class: 'sfa fa', dir: 'rtl', lang: 'fa'}, line.fa))));
  });
  const secEx = h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, 'Worked example', fa('نمونهٔ حل‌شده')),
    h('div', {class: 'rdexample'}, h('p', {}, s.example.text)),
    h('div', {class: 'rdlabel', style: 'margin:9px 0 5px'},
      'Step-by-step analysis', fa('تحلیل گام‌به‌گام')), analysis);

  /* one builder for the three short lists, so their bilingual rhythm is
     identical: English line, Persian line under it, never side by side. */
  const rows = (field: 'mistakes' | 'tips' | 'checklist', cls: string) => {
    const ul = h('ul', {class: 'rdlist2 ' + cls});
    s[field].forEach((row: {en: string; fa: string}) => {
      ul.append(h('li', {}, h('div', {},
        h('span', {}, row.en), fa(row.fa))));
    });
    return ul;
  };
  const secMis = h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, 'Common mistakes', fa('اشتباه‌های رایج')),
    rows('mistakes', 'mistakes'));
  const secTips = h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, 'Practical tips', fa('نکته‌های عملی')),
    rows('tips', 'tips'));
  const secCheck = h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, 'Checklist', fa('چک‌لیست')),
    rows('checklist', 'checklist'));

  /* The lesson is reference, the passage is the reading: the practice block
     goes straight under the hero and the explanation follows it, so nobody
     has to scroll a lesson they already know to reach the text. */
  const lesson = [secLesson, secEx, secMis, secTips, secCheck];

  const entry = loopEntry(id);
  const phase = (loopState().phase || 0);
  const psg = h('div', {class: 'rdpassage'},
    h('div', {class: 'rdph'},
      h('b', {}, r.title.en),
      fa(r.title.fa, 'rdph-fa'),
      h('span', {class: 'pill'}, r.level + ' \u00b7 ' + r.words +
        ' words \u00b7 ' + r.minutes + ' min read')));
  if (r.note && r.note.en) {
    psg.append(h('p', {class: 'rdnote'}, r.note.en, ' ', fa(r.note.fa)));
  }
  /* Listening comes first: the passage is read aloud sentence by sentence and
     the script follows the voice. Tapping any word shows its meaning, hears
     the sentence and saves the word to Review. Later phases keep the player
     and fold the script away so the reading is not shown twice. */
  const sentences = r.paragraphs.flatMap((p: string) => splitSentences(p));
  const listen = createListen({
    chapters: [{lines: sentences.map((en: string) => ({en}))}],
    ports, level: r.level, persian: false,
    playLabel: 'Listen to the passage',
    known: (_word: string, key: string) => (entry && entry.gloss && entry.gloss[key])
      ? {fa: entry.gloss[key] as string} : undefined,
    onTap: (_word: string, key: string, faText: string) => {
      loopSet((x: LoopPassageState) => {
        x.taps = x.taps || {};
        x.taps[key] = (x.taps[key] ?? 0) + 1;
      });
      bankAdd(key, faText, s.id);
    },
  });
  activeListen = listen;
  const listenSec = h('div', {class: 'rdlisten rdlistenfirst'},
    h('div', {class: 'rdlabel'},
      phase === 0 ? 'Listen first' : 'Listen again',
      fa(phase === 0 ? 'اول گوش کن' : 'دوباره گوش کن')),
    listen.player);
  if (phase === 0) listenSec.append(listen.script);
  else {
    listenSec.append(h('details', {class: 'rdscriptwrap'},
      h('summary', {}, 'Show the script · نمایش متن'), listen.script));
  }
  psg.append(listenSec, phaseBar(s, r, entry, phase));
  if (phase === 0) {
    psg.append(h('p', {class: 'rdhints'},
      'Hear the passage first. Follow the script, then open the reading with help.'));
  } else {
    psg.append(readBody(s, r, entry, phase === 1 ? 1 : 2));
    if (phase === 2) {
      psg.append(h('p', {class: 'rdhints'}, 'No Persian in this read. If a ' +
        'word is lost, keep going - one unclear word is not a broken text.'));
    }
  }
  const sumBtn = h('button', {type: 'button', class: 'rdsumbtn'}, 'Show the Persian summary');
  const sumBox = h('div', {class: 'rdsum', hidden: true},
    h('div', {class: 'rdlabel'}, 'In short', fa('خلاصهٔ فارسی')),
    h('p', {class: 'rdp'}, r.summary.en),
    faP(r.summary.fa, 'rdp'));
  sumBtn.addEventListener('click', () => {
    sumBox.hidden = !sumBox.hidden;
    sumBtn.textContent = sumBox.hidden ? 'Show the Persian summary' : 'Hide the summary';
  });
  psg.append(sumBtn, sumBox);
  const pre = preCard(s, r, entry);
  if (pre) wrap.append(pre);
  wrap.append(h('div', {class: 'rdsec'},
    h('div', {class: 'rdlabel'}, 'Practice reading', fa('متن تمرین')),
    psg));
  wrap.append(...lesson);

  /* questions: blank, choice, true/false, writing */
  const order = [
    ['blanks', 'Fill in the blank', 'جای خالی', 'a word or phrase from the text'],
    ['mcq', 'Multiple choice', 'چندگزینه‌ای', 'one right answer each'],
    ['truefalse', 'True or false', 'درست یا غلط', 'say if it follows from the text'],
    ['essay', 'Write about it', 'نوشتن', 'checked by you, against a model'],
  ];
  /* The quiz opens after the second read, not before it. That delay is the
     point of the loop: answering questions about a text read once, with the
     passage still on screen, tests scrolling, not reading. */
  const questions = phase < 3
    ? h('div', {class: 'rdgate'},
        h('div', {class: 'rdlabel'}, 'Stage 4 \u00b7 comprehension',
          fa('مرحلهٔ ۴ · درک مطلب')),
        h('p', {class: 'rdp'}, 'The questions unlock after the second read. ' +
          'Read once with help, once without, then answer from what you ' +
          'understood.'),
        faP('سؤال‌ها بعد از خواندن دوم باز می‌شوند. یک بار با کمک، یک بار ' +
            'بدون کمک بخوان، بعد از فهمیده‌هایت جواب بده.'),
        h('button', {type: 'button', class: 'rdgo', onclick: () => {
          const bar = body().querySelector('.rdphase');
          if (bar) bar.scrollIntoView({block: 'center', behavior: 'smooth'});
        }}, 'Go to the reading ›'))
    : h('div', {class: 'rdqs'});

  if (phase >= 3) (order as [string, string, string, string][]).forEach(([group, title, titleFa, sub]: [string, string, string, string]) => {
    const sec = h('div', {class: 'rdsec', 'data-group': group});
    const head = h('div', {class: 'rdqhead'},
      h('b', {}, title), fa(titleFa),
      h('span', {class: 'n'}, r.questions[group as 'blanks' | 'mcq' | 'truefalse' | 'essay'].length + ' \u00b7 ' + sub));
    sec.append(head);
    const list = h('div', {class: 'rdq'});
    (r.questions[group as 'blanks' | 'mcq' | 'truefalse' | 'essay'] as unknown[]).forEach((item: unknown, i: number) => {
      let card;
      if (group === 'blanks') card = blankItem(s, item as unknown as BlankQ, i, st);
      else if (group === 'mcq') card = mcqItem(item as unknown as McqQ, i, st);
      else if (group === 'truefalse') card = tfItem(item as unknown as TfQ, i, st);
      else card = essayItem(s, item as unknown as EssayQ, i, st);
      list.append(card);
    });
    sec.append(list);

    if (group !== 'essay') {
      const btn = h('button', {
        type: 'button', class: 'rdgo ghost', 'data-check': group,
        onclick: () => check(group as 'blanks' | 'mcq' | 'truefalse'),
      }, 'Check these answers');
      sec.append(h('div', {style: 'margin-top:9px'}, btn));
      if (st.checked && st.checked[group]) {
        /* repaint in the checked state without re-running the marking twice */
        setTimeout(() => check(group as 'blanks' | 'mcq' | 'truefalse'), 0);
      }
    }
    questions.append(sec);
  });
  wrap.append(questions);

  /* Stage 5: something said back, and the words that were tapped saved for
     the next text. It opens with the questions, not with the mark: writing
     is the consolidation, the score is only a signpost. */
  if (phase >= 3) {
    const out = outputCard(s, r, entry);
    if (out) wrap.append(out);
  }

  const stNow = stateCur();
  const scNow = stNow.score || {};
  const doneGroups = GROUPS.filter((g) => stNow.checked && stNow.checked[g]).length;
  const rightNow = Object.values(scNow).reduce((a, b) => a + b, 0);
  const pctNow = doneGroups === GROUPS.length
    ? Math.round(rightNow * 100 / opening(r)) : null;
  wrap.append(h('div', {class: 'rdresult', hidden: true}));
  if (pctNow !== null && pctNow >= 80) {
    const rec = recCard(id, 'Stage 6 \u00b7 the text to read next');
    if (rec) wrap.append(rec);
  }
  wrap.append(h('div', {class: 'rdfoot'},
    h('button', {type: 'button', class: 'rdgo ghost', onclick: () => {
      patch(id, (x) => { x.picks = {}; x.checked = {}; x.essays = {}; x.models = {}; x.score = {}; });
      renderStrategy(id);
    }}, 'Reset this passage'),
    n < docOr().strategies.length - 1
      ? h('button', {type: 'button', class: 'rdgo', onclick: () => open((docOr().strategies[n + 1] as Strategy).id)},
          'Next strategy: ' + (docOr().strategies[n + 1] as Strategy).title.en + ' \u203a')
      : h('button', {type: 'button', class: 'rdgo', onclick: () => { view = 'list'; renderList(); }},
          'Back to the list')));

  refreshScore();
}

function open(id: string) {
  view = id;
  renderStrategy(id);
  const panel = document.getElementById('rdpanel');
  if (panel) panel.scrollTop = 0;
}

/* --------------------------------------------------------------- public -- */
async function load() {
  if (doc) return doc;
  if (!pending) {
    pending = ports.json<ReadingDoc>('reading').then((d) => {
      doc = d;
      return d;
    });
  }
  return pending;
}

/* reading_loop.json: the support around each passage. A panel that has the
   passages but not this file still works - the loop is skipped and the old
   section is exactly what it was - so a failed fetch is a quiet null. */
async function loadLoop() {
  if (loopDoc) return loopDoc;
  if (!loopPending) {
    loopPending = ports.json<LoopDoc>('reading_loop')
      .then((d) => { loopDoc = d; return d; })
      .catch(() => null);
  }
  return loopPending;
}

/* The first open draws the wait: a book whose page turns in three
   dimensions, a spinner and four shimmering slabs, the same language the
   stories shelf uses. */

let mounting: Promise<void> | null = null;
function mount(): Promise<void> {
  /* One paint per open: a second call while the first read is still in
     flight joins that read instead of replacing the panel again. */
  if (mounting) return mounting;
  const run = (async () => {
    const wrap = body();
    if (!wrap || wrap.dataset.ready) { if (doc) view === 'list' ? renderList() : renderStrategy(view); return; }
    /* Only draw the wait when the read is slow: a cached local read finishes
       before this timer, so the list appears without a skeleton flash. */
    const timer = setTimeout(() => {
      wrap.replaceChildren(skeleton('Opening the strategies', 'راهبردها باز می‌شوند…'));
    }, 120);
    try {
      await load();
      await loadLoop();
      clearTimeout(timer);
      wrap.dataset.ready = '1';
      view === 'list' ? renderList() : renderStrategy(view);
    } catch (e) {
      clearTimeout(timer);
      console.error('reading:', e);
      wrap.replaceChildren(h('div', {class: 'rderr'},
        'The reading strategies could not be read. ',
        fa('راهبردهای خواندن خوانده نشد.')));
    }
  })();
  mounting = run;
  run.finally(() => { if (mounting === run) mounting = null; });
  return run;
}

  return { mount, load, open, renderList };
}
