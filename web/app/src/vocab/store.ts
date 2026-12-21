/* The vocabulary panel's one store.
 *
 * The page used to keep this in two modules (Vocab for the shelf reader,
 * VocabLearn for the four tabs) with a shared `current`. There is one book
 * here: one route, one search term, one review run, and every screen is a
 * function of that state. Nothing is rendered by the page any more, and no
 * second copy of the domains is fetched.
 */
import { useSyncExternalStore } from 'react';
import { fold, isKids, ports, readUse, resetReads, speak, todayKey } from './ports';
import { VocabProgress } from './progress';
import type {
  Collection,
  Dialogue,
  Domain,
  MasteryStats,
  MistakeRow,
  Pair,
  Passage,
  Proof,
  Retention,
  UseDoc,
  UseEntry,
} from './types';

export type From =
  | { kind: 'home' }
  | { kind: 'all' }
  | { kind: 'collection'; id: string };

export type Route =
  | { kind: 'home' }
  | { kind: 'all' }
  | { kind: 'collection'; id: string }
  | { kind: 'words'; dom: Domain; from: From }
  | { kind: 'word'; dom: Domain; pair: Pair; from: From }
  | { kind: 'examples'; dom: Domain; pair: Pair; from: From };

export type View = 'discover' | 'review' | 'practice' | 'progress';
export type ReviewStep = 'recognize' | 'recall' | 'produce';

export interface ReviewRun {
  word: string;
  step: ReviewStep;
}

/** One search hit: a word and the domain it lives in. */
export interface WordHit {
  dom: Domain;
  pair: Pair;
}

export interface Snap {
  version: number;
  view: View;
  route: Route;
  search: string;
  domains: Domain[];
  domainsReady: boolean;
  wordsLoading: string;
  searchHits: WordHit[];
  searchTotal: number;
  searching: boolean;
  use: UseDoc | null;
  useError: boolean;
  review: ReviewRun | null;
  band: string;
}

const VIEWS: View[] = ['discover', 'progress'];
const VIEW_KEY = 'fluentify.vocab.view';
const BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function readView(): View {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    return VIEWS.find((view) => view === raw) ?? 'discover';
  } catch {
    return 'discover';
  }
}

function levelBand(): string {
  try {
    const raw = localStorage.getItem('fluentify.level.v2.result');
    const result = raw ? (JSON.parse(raw) as { overall?: unknown }) : null;
    return typeof result?.overall === 'string' ? result.overall : 'A1';
  } catch {
    return 'A1';
  }
}

export class VocabBook {
  private snap: Snap = {
    version: 0,
    view: readView(),
    route: { kind: 'home' },
    search: '',
    domains: [],
    domainsReady: false,
    wordsLoading: '',
    searchHits: [],
    searchTotal: 0,
    searching: false,
    use: null,
    useError: false,
    review: null,
    band: levelBand(),
  };

  private listeners = new Set<() => void>();
  private loading: Promise<void> | null = null;
  private wordPromises = new Map<string, Promise<Domain>>();
  private searchToken = 0;

  /* ---- subscribing -------------------------------------------------- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = (): Snap => this.snap;

  private set(patch: Partial<Snap>): void {
    this.snap = { ...this.snap, ...patch, version: this.snap.version + 1 };
    for (const listener of this.listeners) listener();
  }

  /* ---- the knowledge behind the panel --------------------------------- */

  private ensureUse(): void {
    if (this.snap.use || this.snap.useError) return;
    readUse()
      .then((doc) => this.set({ use: doc }))
      .catch(() => this.set({ useError: true }));
  }

  /** The shelf index: one row per domain, no word list. The words of one
   *  theme are read only when that theme opens. */
  mount(): void {
    this.ensureUse();
    if (this.snap.domainsReady || this.loading) return;
    this.loading = ports()
      .json<{ fa?: string; items?: Domain[] }[]>('vocabulary_index')
      .then((groups) => {
        const every: Domain[] = [];
        for (const group of groups ?? []) {
          for (const domain of group.items ?? []) {
            if (domain.id) {
              const copy: Domain = { ...domain, group_fa: group.fa };
              delete copy.words;
              every.push(copy);
            }
          }
        }
        this.set({ domains: every, domainsReady: true, band: levelBand() });
      })
      .catch(() => this.set({ domainsReady: true }))
      .finally(() => {
        this.loading = null;
      });
  }

  /** Read the words of one theme once and remember them for this run. */
  private ensureWords(dom: Domain): Promise<Domain> {
    if (!dom || dom.locked) return Promise.resolve(dom);
    if (dom.words) return Promise.resolve(dom);
    const alive = this.wordPromises.get(dom.id);
    if (alive) return alive;
    this.set({ wordsLoading: dom.id });
    const request = ports()
      .json<{ id: string; locked?: boolean; words?: Pair[] }>(
        `vocabulary_theme?id=${encodeURIComponent(dom.id)}`,
      )
      .then((res) => {
        const words = res?.locked ? [] : (res?.words ?? []);
        const next: Domain = { ...dom, words };
        const domains = this.snap.domains.map((d) => (d.id === dom.id ? next : d));
        this.set({ domains, wordsLoading: '' });
        return next;
      })
      .catch(() => {
        this.set({ wordsLoading: '' });
        return dom;
      })
      .finally(() => {
        this.wordPromises.delete(dom.id);
      });
    this.wordPromises.set(dom.id, request);
    return request;
  }

  /** A repaint the page asks for: the day may have changed, the band too. */
  refresh(): void {
    this.set({ band: levelBand() });
    this.ensureUse();
  }

  /** The tier changed (sign-in or sign-out): forget the shelf and the word
   *  book, and read them again under the new entitlement. Without this a
   *  shelf read as a guest would keep its locks (or its words) after the
   *  account changed. Route home so no stale domain object is on screen. */
  reload(): void {
    resetReads();
    this.wordPromises.clear();
    this.searchToken++;
    this.set({
      domains: [],
      domainsReady: false,
      wordsLoading: '',
      searchHits: [],
      searchTotal: 0,
      searching: false,
      use: null,
      useError: false,
      route: { kind: 'home' },
      search: '',
      review: null,
      band: levelBand(),
    });
    this.loading = null;
    this.mount();
  }

  entry(word: string): UseEntry | null {
    const key = String(word ?? '').trim().toLowerCase();
    return this.snap.use?.words[key] ?? null;
  }

  passage(id: string): Passage | null {
    return (this.snap.use?.wild ?? []).find((p) => p.id === id) ?? null;
  }

  dialogueFor(id: string): Dialogue | null {
    return this.snap.use?.dialogues?.[id] ?? null;
  }

  collection(id: string): Collection | null {
    return (this.snap.use?.collections ?? []).find((c) => c.id === id) ?? null;
  }

  /** The due words from the one ledger, in the panel's own shape. */
  dueWords(limit = 40): { word: string; en: string; fa: string }[] {
    const mastery = ports().mastery;
    if (!mastery) return [];
    const rows = mastery.due(mastery.read(), todayKey());
    const out: { word: string; en: string; fa: string }[] = [];
    for (const item of rows) {
      if (item.kind !== 'word') continue;
      const entry = this.entry(item.en || item.k);
      if (!entry) continue;
      out.push({ word: entry.w, en: entry.w, fa: entry.fa ?? item.fa ?? '' });
      if (out.length >= limit) break;
    }
    return out;
  }

  /** A word is met when its page opens: it enters the line and the ladder. */
  meet(word: string): void {
    const progress = VocabProgress;
    const master = ports().mastery;
    const entry = this.entry(word);
    const today = todayKey();
    progress.write(progress.seen(progress.read(), word, today));
    if (master && entry) {
      master.write(master.seed(master.read(), [{
        key: master.itemKey('word', word.toLowerCase()),
        kind: 'word',
        en: word,
        fa: entry.fa ?? '',
        level: entry.level ?? '',
      }], today));
    }
  }

  /** The review's verdict, in both ledgers. */
  gradeReview(word: string, ok: boolean): void {
    const master = ports().mastery;
    const today = todayKey();
    if (master) {
      const key = master.itemKey('word', word.toLowerCase());
      master.write(master.grade(master.read(), key, ok ? 2 : 0, today));
    }
    this.proof(word, 'review', ok);
  }

  proof(word: string, kind: Proof, ok: boolean): void {
    const progress = VocabProgress;
    const today = todayKey();
    const state = ok
      ? progress.hit(progress.read(), word, kind, today)
      : progress.miss(progress.read(), word, kind, today);
    progress.write(state);
    this.set({});
  }

  stateOfWord(word: string): string {
    return VocabProgress.stateOf(VocabProgress.get(VocabProgress.read(), word));
  }

  masteryStats(): MasteryStats {
    const master = ports().mastery;
    if (!master) return { total: 0, due: 0, learning: 0, mature: 0 };
    return master.stats(master.read(), todayKey());
  }

  retention(): Retention | null {
    const master = ports().mastery;
    return master ? master.retention(master.read()) : null;
  }

  mistakes(): MistakeRow[] {
    return VocabProgress.mistakes(VocabProgress.read(), 2);
  }

  /* ---- the review run ------------------------------------------------- */

  startReview(word: string | null): void {
    this.set({ review: word ? { word, step: 'recognize' } : null });
  }

  stepReview(step: ReviewStep): void {
    const review = this.snap.review;
    if (!review) return;
    this.set({ review: { word: review.word, step } });
  }

  finishReview(): void {
    this.set({ review: null });
  }

  /* ---- moving around ------------------------------------------------- */

  setRoute(route: Route, view: View = 'discover'): void {
    this.set({ view, route, search: '' });
  }

  openCollection(id: string): void {
    this.set({
      view: 'discover',
      route: this.collection(id) ? { kind: 'collection', id } : { kind: 'home' },
      search: '',
    });
  }

  /** One way back: the page a route came from, never a minute copy of it. */
  from(route: Route): From {
    if (route.kind === 'collection') return { kind: 'collection', id: route.id };
    if (route.kind === 'all') return { kind: 'all' };
    if (route.kind === 'words'
      || route.kind === 'word' || route.kind === 'examples') return route.from;
    return { kind: 'home' };
  }

  openAll(): void {
    this.set({ view: 'discover', route: { kind: 'all' }, search: '' });
  }

  /** A domain card opens its words. Its theme chunk is read on demand; the
   *  page opens at once and shows a short note until the words arrive. A
   *  locked domain never opens: the card is a door with a lock. */
  openDomain(dom: Domain, from: From): void {
    if (dom.locked) { premium.ask('vocabulary'); return; }
    this.set({ view: 'discover', route: { kind: 'words', dom, from }, search: '' });
    if (!dom.words) void this.ensureWords(dom);
  }

  openWords(dom: Domain, from: From): void {
    this.openDomain(dom, from);
  }

  openWord(dom: Domain, pair: Pair, from: From): void {
    if (dom.locked) { premium.ask('vocabulary'); return; }
    this.meet(pair[0]);
    this.set({ view: 'discover', route: { kind: 'word', dom, pair, from }, search: '' });
    if (!dom.words) void this.ensureWords(dom);
  }

  /** A word by name, from the home page, the review or the mistake bank.
   *  Loaded themes answer at once; the rest are checked as their chunks
   *  arrive, so the word still opens without reading every theme up front. */
  openNamed(word: string): boolean {
    const key = String(word ?? '').trim().toLowerCase();
    if (!key) return false;
    const findIn = (dom: Domain): boolean => {
      const pair = (dom.words ?? []).find(
        (candidate) => String(candidate[0]).toLowerCase() === key,
      );
      if (!pair) return false;
      this.openWord(dom, pair, { kind: 'home' });
      return true;
    };
    for (const dom of this.snap.domains) {
      if (!dom.locked && dom.words && findIn(dom)) return true;
    }
    void (async () => {
      for (const dom of this.snap.domains) {
        if (dom.locked || dom.words) continue;
        const loaded = await this.ensureWords(dom);
        if (findIn(loaded)) return;
      }
    })();
    return true;
  }

  openExamples(dom: Domain, pair: Pair, from: From): void {
    if (dom.locked) { premium.ask('vocabulary'); return; }
    this.set({ view: 'discover', route: { kind: 'examples', dom, pair, from }, search: '' });
  }

  openTab(view: View): void {
    this.choose(view);
  }

  /** The four shortcuts always land on their own first page. */
  choose(view: View): void {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* a preference, not a fact: the tab still changes for this session */
    }
    this.searchToken++;
    this.set({ view, route: { kind: 'home' }, search: '',
      searchHits: [], searchTotal: 0, searching: false, review: null });
  }

  /* ---- filtering ----------------------------------------------------- */

  /** The search box looks through every word in the book, not only the page
   *  in front of the learner: a hit opens its word in its own domain. */
  onSearch(value: string): boolean {
    const route = this.snap.route;
    if (route.kind === 'word' || route.kind === 'examples') return false;
    if (this.snap.view !== 'discover') return false;
    const token = ++this.searchToken;
    const q = String(value ?? '').trim();
    this.set({ search: value, searching: !!q, searchHits: [], searchTotal: 0 });
    if (!q) return true;
    /* The search runs on the server over every theme, so no word list has to
       be loaded only to look for a match. */
    ports().json<{
      hits?: { dom: string; pair: Pair }[]; total?: number;
    }>(`vocabulary_search?q=${encodeURIComponent(q)}`).then((res) => {
      if (token !== this.searchToken) return;
      const byId = new Map(this.snap.domains.map((dom) => [dom.id, dom]));
      const hits: WordHit[] = [];
      for (const row of res?.hits ?? []) {
        const dom = byId.get(row.dom);
        if (dom) hits.push({ dom, pair: row.pair });
      }
      this.set({ searching: false, searchHits: hits, searchTotal: res?.total ?? hits.length });
    }).catch(() => {
      if (token === this.searchToken) this.set({ searching: false, searchHits: [], searchTotal: 0 });
    });
    return true;
  }

  /** Every word in every domain that matches the search, best hits first:
   *  an English word that starts with the term, then one that contains it,
   *  then a Persian match, then a domain-title match. `total` counts all
   *  hits; `hits` is capped so a one-letter search stays readable. */
  searchResults(limit = 120): { hits: WordHit[]; total: number } {
    const terms = fold(this.snap.search).split(' ').filter(Boolean);
    if (!terms.length) return { hits: [], total: 0 };
    const ranked: { hit: WordHit; rank: number }[] = [];
    for (const dom of this.snap.domains) {
      if (dom.locked) continue;
      const domHay = fold(`${dom.title_en} ${dom.title_fa ?? ''}`);
      for (const pair of dom.words ?? []) {
        const en = fold(String(pair[0] ?? ''));
        const fa = fold(String(pair[1] ?? ''));
        const hay = `${en} ${fa} ${domHay}`;
        if (!terms.every((term) => hay.includes(term))) continue;
        const first = terms[0] ?? '';
        const rank = en.startsWith(first) ? 0
          : en.includes(first) ? 1
            : fa.includes(first) ? 2 : 3;
        ranked.push({ hit: { dom, pair }, rank });
      }
    }
    ranked.sort((a, b) => a.rank - b.rank);
    return { hits: ranked.slice(0, limit).map((r) => r.hit), total: ranked.length };
  }

  /** The domains by band, in the order the directory paints them. */
  bands(domains: Domain[] = this.snap.domains): { level: string; items: Domain[] }[] {
    const out: { level: string; items: Domain[] }[] = [];
    for (const level of BANDS) {
      const items = domains.filter((dom) => (dom.level ?? 'A1') === level);
      if (items.length) out.push({ level, items });
    }
    return out;
  }

  speak = speak;
}

/** The page Premium sheet, reached without a second copy of the entitlement:
 *  the server's answer is already on the page, and this only opens its door. */
const premium = {
  ask(reason: string): void {
    try { window.Premium?.open(reason); } catch { /* the card stays shut either way */ }
  },
};

export const book = new VocabBook();

export function useVocab(): Snap {
  return useSyncExternalStore(book.subscribe, book.snapshot, book.snapshot);
}

export function adultsHere(): boolean {
  return !isKids();
}
