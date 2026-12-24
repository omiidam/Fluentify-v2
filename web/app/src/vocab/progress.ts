/* The vocabulary progress ledger: one record per word, the state derived
 * from the evidence, never stored.
 *
 * This is the page's old `VocabProgress` object, ported verbatim. The
 * storage key, the field names and the ladder rules are unchanged, so a
 * record written by the old page reads back here exactly. The store reaches
 * it directly now (it is this module's own ledger); the panel's port no
 * longer carries it.
 */
import type { MistakeRow, ProgressState, ProgressSummary } from './types';

export interface ProgressRecord {
  w: string;
  seen: number;
  recog: number;
  recall: number;
  pract: number;
  prod: number;
  rev: number;
  first: string;
  last: string;
  days: Record<string, number>;
  prodDays: Record<string, number>;
  revDays: Record<string, number>;
  miss: Record<string, number>;
}

export interface ProgressBook {
  items: Record<string, ProgressRecord>;
}

export type ProgressField = 'seen' | 'recog' | 'recall' | 'pract' | 'prod' | 'rev';

export interface VocabProgressApi {
  readonly KEY: string;
  readonly KEEP: number;
  readonly STATES: ProgressState[];
  readonly PROVES: Record<string, ProgressState>;
  keyOf(date?: Date): string;
  read(): ProgressBook;
  write(state: ProgressBook): ProgressBook;
  key(word: string): string;
  blank(word: string): ProgressRecord;
  get(state: ProgressBook | null | undefined, word: string): ProgressRecord | null;
  bump(state: ProgressBook, word: string, field: ProgressField, day?: string): ProgressBook;
  seen(state: ProgressBook, word: string, day?: string): ProgressBook;
  hit(state: ProgressBook, word: string, kind: string, day?: string): ProgressBook;
  miss(state: ProgressBook, word: string, kind: string, day?: string): ProgressBook;
  daysOf(rec: ProgressRecord | null | undefined): number;
  stateOf(rec: ProgressRecord | null | undefined): ProgressState;
  summary(state: ProgressBook, words?: (string | { w?: string } | [string, string?])[]): ProgressSummary;
  mistakes(state: ProgressBook, least?: number): MistakeRow[];
}

function dayMap(value: unknown): Record<string, number> {
  return value && typeof value === 'object' ? (value as Record<string, number>) : {};
}

export const VocabProgress: VocabProgressApi = {
  KEY: 'fluentify.vocab.progress.v1',
  KEEP: 1200,
  STATES: ['new', 'encountered', 'recognized', 'recalled', 'practiced',
           'productive', 'retained', 'mastered'],
  /* the state each kind of answer can prove, in the order they are earned */
  PROVES: { recognize: 'recognized', recall: 'recalled', practice: 'practiced' },

  keyOf(date?: Date): string {
    const d = date ?? new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  },

  read(): ProgressBook {
    try {
      const raw = localStorage.getItem(this.KEY);
      const state = (raw ? JSON.parse(raw) : null) as { items?: Record<string, unknown> } | null;
      const src: Record<string, unknown> = state && state.items && typeof state.items === 'object'
        ? state.items : {};
      const items: Record<string, ProgressRecord> = {};
      for (const k of Object.keys(src)) {
        const it = src[k] as ProgressRecord | undefined;
        if (!it || typeof it !== 'object') continue;
        items[k] = {
          w: k,
          seen: Number(it.seen) || 0,
          recog: Number(it.recog) || 0,
          recall: Number(it.recall) || 0,
          pract: Number(it.pract) || 0,
          prod: Number(it.prod) || 0,
          rev: Number(it.rev) || 0,
          first: typeof it.first === 'string' ? it.first : '',
          last: typeof it.last === 'string' ? it.last : '',
          days: dayMap(it.days),
          prodDays: dayMap(it.prodDays),
          revDays: dayMap(it.revDays),
          miss: dayMap(it.miss),
        };
      }
      return { items };
    } catch {
      return { items: {} };   // a corrupt record reads as empty, never as an error
    }
  },

  write(state: ProgressBook): ProgressBook {
    const items = (state && state.items) || {};
    /* Bounded, newest first: a ledger that cannot be written is a ledger that
       silently stops recording. */
    const keys = Object.keys(items).sort((a, b) => {
      const x = items[a]?.last || items[a]?.first || '';
      const y = items[b]?.last || items[b]?.first || '';
      return x < y ? 1 : x > y ? -1 : (a < b ? -1 : 1);
    }).slice(0, this.KEEP);
    const kept: Record<string, ProgressRecord> = {};
    for (const k of keys) {
      const rec = items[k];
      if (rec) kept[k] = rec;
    }
    try {
      localStorage.setItem(this.KEY, JSON.stringify({ items: kept }));
    } catch { /* private mode: the panel still works, nothing is kept */ }
    return { items: kept };
  },

  /* One record per headword, lowercased: \"Confident\" and \"confident\" are the
     same word and must not split a learner's history in two. */
  key(word: string): string {
    return String(word || '').trim().toLowerCase();
  },

  blank(word: string): ProgressRecord {
    return { w: this.key(word), seen: 0, recog: 0, recall: 0, pract: 0,
             prod: 0, rev: 0, first: '', last: '', days: {}, prodDays: {},
             revDays: {}, miss: {} };
  },

  get(state: ProgressBook | null | undefined, word: string): ProgressRecord | null {
    const k = this.key(word);
    return ((state && state.items) || {})[k] ?? null;
  },

  /* Mutate-and-return, so the caller can write() once per answer. */
  bump(state: ProgressBook, word: string, field: ProgressField, day?: string): ProgressBook {
    const k = this.key(word);
    if (!k) return state;
    const items = state.items || (state.items = {});
    const it = items[k] || (items[k] = this.blank(k));
    const d = day || this.keyOf();
    it[field] = (Number(it[field]) || 0) + 1;
    it.first = it.first || d;
    it.last = d;
    it.days[d] = (Number(it.days[d]) || 0) + 1;
    return state;
  },

  seen(state: ProgressBook, word: string, day?: string): ProgressBook {
    return this.bump(state, word, 'seen', day);
  },

  hit(state: ProgressBook, word: string, kind: string, day?: string): ProgressBook {
    if (kind === 'produce') {
      const k = this.key(word);
      const d = day || this.keyOf();
      const items = state.items || (state.items = {});
      const it = items[k] || (items[k] = this.blank(k));
      it.prodDays[d] = 1;
      this.bump(state, word, 'prod', d);
      return state;
    }
    if (kind === 'review') {
      const k = this.key(word);
      const d = day || this.keyOf();
      const items = state.items || (state.items = {});
      const it = items[k] || (items[k] = this.blank(k));
      it.revDays[d] = 1;
      this.bump(state, word, 'rev', d);
      return state;
    }
    const field = ({ recognize: 'recog', recall: 'recall', practice: 'pract' } as Record<string, ProgressField>)[kind];
    if (!field) return state;
    this.bump(state, word, field, day);
    return state;
  },

  miss(state: ProgressBook, word: string, kind: string, day?: string): ProgressBook {
    const k = this.key(word);
    if (!k) return state;
    const items = state.items || (state.items = {});
    const it = items[k] || (items[k] = this.blank(k));
    const kindKey = kind || 'recall';
    it.miss[kindKey] = (Number(it.miss[kindKey]) || 0) + 1;
    it.last = day || this.keyOf();
    it.first = it.first || it.last;
    return state;
  },

  daysOf(rec: ProgressRecord | null | undefined): number {
    return rec ? Object.keys(rec.days || {}).length : 0;
  },

  /* The state is derived, never stored: a stored state can only drift from
     the evidence that is supposed to produce it. */
  stateOf(rec: ProgressRecord | null | undefined): ProgressState {
    if (!rec) return 'new';
    const productive = (rec.prod || 0) >= 1;
    const productiveDays = Object.keys(rec.prodDays || {}).length;
    const reviewDays = Object.keys(rec.revDays || {}).length;
    const retained = productive && (rec.rev || 0) >= 2 && reviewDays >= 2;
    if (retained && productiveDays >= 2 && this.daysOf(rec) >= 3) return 'mastered';
    if (retained) return 'retained';
    if (productive) return 'productive';
    if ((rec.pract || 0) >= 1) return 'practiced';
    if ((rec.recall || 0) >= 1) return 'recalled';
    if ((rec.recog || 0) >= 1) return 'recognized';
    if ((rec.seen || 0) >= 1) return 'encountered';
    return 'new';
  },

  /* The dashboard's numbers. `words` is the list the panel is working with
     (the whole base, or a collection): a state count over words the learner
     never had a chance to meet is a number about the file, not about them. */
  summary(state: ProgressBook, words?: (string | { w?: string } | [string, string?])[]): ProgressSummary {
    const list: (string | { w?: string } | [string, string?])[] = Array.isArray(words)
      ? words : Object.keys((state && state.items) || {});
    const byState = {} as Record<ProgressState, number>;
    for (const s of this.STATES) byState[s] = 0;
    for (const w of list) {
      const name = typeof w === 'string' ? w : (Array.isArray(w) ? (w as [string, string?])[0] : (w as { w?: string }).w);
      byState[this.stateOf(this.get(state, name ?? ''))] += 1;
    }
    const active = byState.productive + byState.retained + byState.mastered;
    const met = list.length - byState.new;
    return {
      total: list.length,
      met,
      byState,
      active,
      /* the share of the words it has met that it can actually use - the one
         ratio the brief asks for by name */
      activeOfMet: met ? Math.round(active * 100 / met) : 0,
    };
  },

  /* Recurring mistakes only: one wrong answer is a bad day, two is a pattern.
     The mistake bank exists to say \"this keeps happening\", so a single miss
     never enters it. */
  mistakes(state: ProgressBook, least?: number): MistakeRow[] {
    const floor = Math.max(2, Number(least) || 2);
    const out: MistakeRow[] = [];
    const items = (state && state.items) || {};
    for (const k of Object.keys(items)) {
      const it = items[k];
      if (!it || !it.miss) continue;
      for (const kind of Object.keys(it.miss)) {
        const n = Number(it.miss[kind]) || 0;
        if (n >= floor) out.push({ word: it.w || k, kind, n });
      }
    }
    out.sort((a, b) => b.n - a.n || (a.word < b.word ? -1 : 1));
    return out;
  },
};
