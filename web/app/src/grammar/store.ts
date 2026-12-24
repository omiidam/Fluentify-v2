/* ---- the grammar panel's store ------------------------------------------
 * The lessons, the saved record, and every rule that decides what a lesson
 * shows and when it comes back: which exam is unlocked, the drill built from
 * a lesson's own material, the 1/3/7/21-day recall schedule, the weekly
 * miss tags, and the dashboard's four numbers.
 *
 * This used to be the `Grammar` object inside webapp.py's page string, which
 * built its own DOM on every change. The rules and the stored record are
 * unchanged; the DOM is React's now (GrammarPanel.tsx), so the shelf, the
 * lesson and the drill cannot disagree about what is saved.
 */
import type {
  DrillItem,
  GrammarPorts,
  GrammarStorage,
  GrammarStoreShape,
  GrammarTopic,
  SrsRecord,
  Stage,
} from './types';

export const DAY = 864e5;
export const STEPS = [1, 3, 7, 21]; // days between reviews after a clean check

export const LEVEL_NAMES: Record<string, [string, string]> = {
  PRE: ['Pre-A1', 'مبتدی مطلق'],
  A1: ['Beginner', 'مبانی'],
  A2: ['Elementary', 'پایه'],
  B1: ['Intermediate', 'متوسط'],
  B2: ['Upper-Int.', 'پیشرفته'],
  C1: ['Advanced', 'پیشرفته'],
  C2: ['Proficiency', 'تسلط'],
};

/* The analyser's phrase is one of grammar.json's own keywords, so it names a
   lesson by itself. These are the claims whose lesson is called something
   else, because the tagger's word for the claim is not the lesson's name. */
export const ALIAS: Record<string, string> = {
  'present continuous': 'present_progressive',
  'past continuous': 'past_progressive',
  'perfect continuous': 'present_perfect_continuous',
  'future perfect progressive': 'future_perfect_continuous',
  'must have': 'modals_past',
  'be verb past participle': 'passive_voice',
  conjunctions: 'linking_words',
  'how to ask a question': 'wh_questions',
  'question words': 'wh_questions',
  'to be': 'to_be',
};

/* An example as a sentence: the emphasis markers out, the bracketed aside
   out. The aside is a note about the grammar, and this block comes before
   the rule on purpose. */
export const plain = (t: string | undefined | null): string =>
  String(t || '')
    .replace(/\*\*/g, '').replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ').trim();

/* Emphasis markers are markup, not words; a bracketed aside is part of the
   sentence. The reference keeps the asides - "(for he, she, it)" is the one
   thing a learner needs beside the -s rule - so it strips only the asterisks. */
export const noMark = (t: string | undefined | null): string =>
  String(t || '')
    .replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

export const norm = (text: string | undefined | null): string =>
  String(text || '').toLowerCase()
    .replace(/[\u2019\u2018]/g, "'")
    .replace(/['`]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function answerMatches(guess: string, expected: string[]): boolean {
  if (expected.includes(guess)) return true;
  const got = new Set(guess.split(' ').filter(Boolean));
  return expected.some((want) => {
    const parts = want.split(' ').filter(Boolean);
    return parts.length > 1 && parts.length === got.size &&
      parts.every((p) => got.has(p));
  });
}

export function weekStart(d: number): number {
  const w = new Date(d);
  w.setHours(0, 0, 0, 0);
  w.setDate(w.getDate() - ((w.getDay() + 6) % 7));
  return w.getTime();
}

export function duration(ms: number): string {
  const m = Math.round(ms / 60000);
  return m < 1 ? 'under a minute' : m + (m === 1 ? ' minute' : ' minutes');
}

/** A structure row: "Affirmative: Subject + V1 (add -s / -es)". */
export function splitForm(r: { en?: string; fa?: string }): {
  label: string; body: string; faLabel: string; faBody: string;
} {
  const en = plain(r.en || '');
  const faText = noMark(r.fa || '');
  const at = en.indexOf(':');
  const fat = faText.indexOf(':');
  return {
    label: at > 0 ? en.slice(0, at).trim() : '',
    body: at > 0 ? en.slice(at + 1).trim() : en,
    faLabel: fat > 0 ? faText.slice(0, fat).trim() : '',
    faBody: fat > 0 ? faText.slice(fat + 1).trim() : faText,
  };
}

export interface DashboardData {
  due: { id: string; topic: GrammarTopic }[];
  dueTotal: number;
  tags: { tag: string; n: number }[];
  pctFirst: number | null;
  seen7: number; held7: number;
  seen21: number; held21: number;
  perLesson: string | null;
  hasAnything: boolean;
}

export class GrammarBook {
  private topics = new Map<string, GrammarTopic>();
  private saved: GrammarStoreShape = { done: {}, srs: {}, stats: {}, tags: {} };
  private readonly listeners = new Set<() => void>();
  /** Bumped on every mutation; a React root compares it through the version. */
  version = 0;

  constructor(
    private readonly storage: GrammarStorage,
    private readonly ports: GrammarPorts,
  ) {
    this.reload();
  }

  /* ---- the shelf search -----------------------------------------------
     One string, owned by the store: the field is the page's static markup
     (#gsearch), the store keeps its value across a route change, and the
     shelf filters on it. PanelSearch used to hide rows in place; filtering
     the list in the view reads the same and leaves nothing hidden to undo. */
  private searchText = '';

  search(): string {
    return this.searchText;
  }

  setSearch(value: string): void {
    if (this.searchText === value) return;
    this.searchText = value;
    this.changed();
  }

  /** Every word of the fold has to be there, in any order: "travel airport"
     finds "Travel & Airport", whose words are not adjacent. */
  matches(topic: GrammarTopic, needle: string): boolean {
    const fold = this.ports.fold;
    const words = fold(needle).split(' ').filter(Boolean);
    if (!words.length) return true;
    const hay = fold([
      topic.title_en, topic.title_fa, topic.id, topic.gid, topic.level,
    ].filter(Boolean).join(' '));
    return words.every((w) => hay.includes(w));
  }

  shown(topic: GrammarTopic): boolean {
    return this.matches(topic, this.searchText);
  }

  /* ---- reading ------------------------------------------------------ */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  reload(): void {
    let s: GrammarStoreShape | null = null;
    try {
      const raw = this.storage.read();
      s = raw ? (JSON.parse(raw) as GrammarStoreShape) : null;
    } catch { s = null; }
    const base: GrammarStoreShape = s && typeof s === 'object'
      ? s : { done: {}, srs: {}, stats: {}, tags: {} };
    base.done = base.done || {};
    base.srs = base.srs || {};
    base.stats = base.stats || {};
    base.tags = base.tags || {};
    this.saved = base;
  }

  snapshotVersion = (): number => this.version;

  topicList(): GrammarTopic[] {
    const seen = new Set<GrammarTopic>();
    const out: GrammarTopic[] = [];
    for (const t of this.topics.values()) {
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
    return out;
  }

  /** The shelf, grouped by level in order, as Home reads it. */
  shelfRows(): { id: string; gid: string; level: string; title_en: string; title_fa: string; minutes: number }[] {
    return this.topicList().map((t) => ({
      id: t.id, gid: t.gid || t.id, level: t.level || '',
      title_en: t.title_en || '', title_fa: t.title_fa || '',
      minutes: t.minutes || 0,
    }));
  }

  done(id: string): boolean {
    return !!this.saved.done[id];
  }

  markDone(id: string): void {
    this.saved.done[id] = 1;
    this.keep();
    this.changed();
  }

  /** Online the server reports the unlock state; offline (APK) the flag lives
   *  on the local bot engine, so ask whichever one knows. */
  examUnlocked(t: GrammarTopic): boolean {
    if (this.done(t.id)) return true;
    if (t.id && this.ports.botPracticeDone?.(t.id)) return true;
    return !!t.unlocked;
  }

  unlocked(topic: GrammarTopic | null | undefined): boolean {
    return !!(topic && (topic.unlocked || this.done(topic.id)));
  }

  isKids(): boolean {
    return this.ports.isKids();
  }

  remember(topic: GrammarTopic): GrammarTopic {
    if (topic?.id) this.topics.set(String(topic.id), topic);
    if (topic?.gid) this.topics.set(String(topic.gid), topic);
    return topic;
  }

  loadTopics(topics: GrammarTopic[]): void {
    for (const t of topics) this.remember(t);
    this.changed();
  }

  /* The lesson that teaches a structure the analyser found: by id first,
     then by the phrase the analyser already uses for it. */
  forStructure(id: string | null | undefined, phrase: string | null | undefined): GrammarTopic | null {
    let hit = this.topics.get(String(id == null ? '' : id)) || null;
    const word = String(phrase == null ? '' : phrase).trim().toLowerCase();
    if (!hit && word) {
      hit = this.topics.get(ALIAS[word] || '') || null;
      if (!hit) {
        for (const t of this.topics.values()) {
          if (String(t.title_en || '').toLowerCase() === word ||
              String(t.query_en || '').toLowerCase() === word) { hit = t; break; }
        }
      }
    }
    return hit;
  }

  find(id: string): GrammarTopic | null {
    return this.topics.get(String(id ?? '')) || null;
  }

  has(id: string): boolean {
    return this.topics.has(String(id ?? ''));
  }

  /* ---- the drill's items ----------------------------------------------
     A lesson's practice is built from three sources it already has: its own
     fill-in items, the mistakes written for it, and its examples. That gives
     the five shapes - complete the gap, choose between two forms, correct
     the sentence, translate from Persian, put the words back in order -
     without a second bank of questions to keep in step. */

  items(topic: GrammarTopic, stage: 'practice' | 'quick'): DrillItem[] {
    const ms = (topic.mistakes || []).filter((m) => m && m.wrong && m.right);
    const ex = (topic.examples || []).map((e) => ({ en: plain(e.en), fa: plain(e.fa) }))
      .filter((e) => e.en && e.fa && /[A-Za-z]/.test(e.en));
    const pr = (topic.practice || []).filter((q) => q && q.q);
    const choose = (m: NonNullable<GrammarTopic['mistakes']>[number]): DrillItem => ({
      kind: 'choose', tag: m.tag, options: [m.wrong, m.right], a: [m.right], why: m.why,
    });
    const fix = (m: NonNullable<GrammarTopic['mistakes']>[number]): DrillItem => ({
      kind: 'fix', tag: m.tag, show: m.wrong, a: [m.right], why: m.why,
    });
    const translate = (e: { en: string; fa: string }): DrillItem => ({
      kind: 'translate', q: { en: e.en, fa: e.fa }, a: [e.en],
    });
    const order = (e: { en: string; fa: string }): DrillItem => ({
      kind: 'order',
      chips: e.en.replace(/[.?!]$/, '').split(/\s+/).sort(() => Math.random() - 0.5),
      a: [e.en.replace(/[.?!]$/, '')],
    });
    if (stage === 'quick') {
      const out: DrillItem[] = [];
      if (ms[0]) out.push(choose(ms[0]));
      if (ex[1]) out.push(translate(ex[1]));
      else if (ex[0]) out.push(translate(ex[0]));
      return out.slice(0, 2);
    }
    const pool: DrillItem[] = [];
    const add = (item: DrillItem | undefined) => {
      if (item && pool.length < 8 && item.kind) pool.push(item);
    };
    if (pr[0]) add({ kind: 'gap', q: pr[0].q, a: pr[0].a });
    if (ms[0]) add(choose(ms[0]));
    if (ex[0]) add(translate(ex[0]));
    if (pr[1]) add({ kind: 'gap', q: pr[1].q, a: pr[1].a });
    if (ms[1]) add(fix(ms[1]));
    if (ex[1]) add(order(ex[1]));
    if (ms[2]) add(choose(ms[2]));
    if (ex[2]) add(translate(ex[2]));
    if (pr[2]) add({ kind: 'gap', q: pr[2].q, a: pr[2].a });
    if (ms[3]) add(fix(ms[3]));
    if (ex[3]) add(order(ex[3]));
    if (pr[3]) add({ kind: 'gap', q: pr[3].q, a: pr[3].a });
    if (ex[4]) add(translate(ex[4]));
    return this.shuffleShapes(pool);
  }

  /* A random order that never puts the same shape twice in a row. */
  shuffleShapes(pool: DrillItem[]): DrillItem[] {
    const deck: DrillItem[] = [];
    const left = pool.slice();
    while (left.length) {
      const last = deck.length ? deck[deck.length - 1]!.kind : '';
      const legal: number[] = [];
      left.forEach((item, at) => { if (item.kind !== last) legal.push(at); });
      const pick = legal.length
        ? legal[Math.floor(Math.random() * legal.length)]!
        : Math.floor(Math.random() * left.length);
      deck.push(left.splice(pick, 1)[0]!);
    }
    return deck;
  }

  stageList(topic: GrammarTopic, stage: Stage): DrillItem[] {
    if (stage === 'exam') {
      return (topic.exam || []).map((q) => ({ kind: 'gap' as const, q: q.q, a: q.a }));
    }
    return this.items(topic, stage);
  }

  /** The drill's own length, so the shelf and the lesson's button agree. */
  count(topic: GrammarTopic): number {
    return this.items(topic, 'practice').length;
  }

  /* ---- the recall schedule -------------------------------------------- */

  dueIds(): string[] {
    const now = Date.now();
    return Object.keys(this.saved.srs)
      .filter((id) => this.saved.srs[id]?.due && this.saved.srs[id]!.due <= now)
      .sort((a, b) => this.saved.srs[a]!.due - this.saved.srs[b]!.due);
  }

  isDue(topic: GrammarTopic): boolean {
    const rec = this.saved.srs[topic.gid || topic.id];
    return !!(rec && rec.due && rec.due <= Date.now());
  }

  /* A review is booked on the lesson, not on the item: 1, 3, 7 and 21 days,
     and a wrong answer sends it back to the start rather than forward. */
  schedule(id: string, clean: boolean): { rec: SrsRecord; horizon: number; wasDue: boolean } {
    const s = this.saved;
    let rec = s.srs[id];
    if (!rec) {
      rec = s.srs[id] = { step: 0, due: 0, lapses: 0, seen: {}, held: {} };
    }
    rec.seen = rec.seen || {};
    rec.held = rec.held || {};
    const wasDue = rec.due && rec.due <= Date.now();
    const horizon = STEPS[Math.min(rec.step || 0, STEPS.length - 1)]!;
    if (wasDue) {
      const k = String(horizon);
      rec.seen[k] = (rec.seen[k] || 0) + 1;
      if (clean) rec.held[k] = (rec.held[k] || 0) + 1;
    }
    if (clean) rec.step = Math.min(STEPS.length, (rec.step || 0) + 1);
    else { rec.step = 0; rec.lapses = (rec.lapses || 0) + 1; }
    rec.due = Date.now() + STEPS[Math.min(rec.step || 0, STEPS.length - 1)]! * DAY;
    this.keep();
    this.changed();
    return { rec, horizon, wasDue: !!wasDue };
  }

  /* One miss, one tag, counted in its week. */
  noteMiss(tag: string | undefined): void {
    if (!tag) return;
    const s = this.saved;
    const w = weekStart(Date.now());
    if (s.week !== w) { s.week = w; s.tags = {}; }
    const t = s.tags[tag] = s.tags[tag] || { n: 0 };
    t.n += 1;
    this.keep();
  }

  finishRun(topic: GrammarTopic, stage: Stage, score: number, total: number, first: number, started: number): { rec: SrsRecord; horizon: number; wasDue: boolean } | null {
    const id = topic.gid || topic.id;
    const s = this.saved;
    const st = s.stats[id] = s.stats[id] || { runs: 0, items: 0, first: 0, ms: 0 };
    st.runs += 1;
    st.items += total;
    st.first += first || 0;
    st.ms += Math.max(0, Date.now() - (started || Date.now()));
    this.keep();
    const perfect = score === total && total > 0;
    if (stage === 'practice' && perfect) this.markDone(topic.id);
    let booked: ReturnType<GrammarBook['schedule']> | null = null;
    if (stage === 'quick') booked = this.schedule(id, perfect);
    this.changed();
    return booked;
  }

  /* ---- the dashboard ----------------------------------------------------
     Four numbers and the two lists that make them actionable: what is due
     today, and what keeps going wrong. Nothing invented - every line is read
     off what the learner actually answered. */
  dashboard(): DashboardData {
    const s = this.saved;
    const runs = Object.keys(s.stats).map((k) => s.stats[k]!);
    const items = runs.reduce((n, x) => n + (x.items || 0), 0);
    const first = runs.reduce((n, x) => n + (x.first || 0), 0);
    const ms = runs.reduce((n, x) => n + (x.ms || 0), 0);
    let seen7 = 0, held7 = 0, seen21 = 0, held21 = 0;
    for (const id of Object.keys(s.srs)) {
      const r = s.srs[id] || ({} as SrsRecord);
      seen7 += (r.seen || {})['7'] || 0;
      held7 += (r.held || {})['7'] || 0;
      seen21 += (r.seen || {})['21'] || 0;
      held21 += (r.held || {})['21'] || 0;
    }
    const dueIds = this.dueIds();
    const due: DashboardData['due'] = [];
    for (const id of dueIds.slice(0, 4)) {
      const t = this.topics.get(id) || this.topics.get(String(s.srs[id]?.topic || ''));
      if (t) due.push({ id, topic: t });
    }
    const tags = Object.keys(s.tags)
      .filter((t) => (s.tags[t]?.n || 0) > 0)
      .sort((a, b) => (s.tags[b]?.n || 0) - (s.tags[a]?.n || 0))
      .slice(0, 3)
      .map((tag) => ({ tag, n: s.tags[tag]!.n }));
    return {
      due,
      dueTotal: dueIds.length,
      tags,
      pctFirst: items ? Math.round((first / items) * 100) : null,
      seen7, held7, seen21, held21,
      perLesson: ms && runs.length ? duration(ms / Math.max(1, runs.length)) : null,
      hasAnything: !!(items || dueIds.length || tags.length),
    };
  }

  /* ---- internals -------------------------------------------------------- */

  private keep(): void {
    try { this.storage.write(JSON.stringify(this.saved)); }
    catch { /* private mode */ }
  }

  private changed(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
}
