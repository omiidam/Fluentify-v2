/* What the vocabulary panel asks the rest of the page for.
 *
 * The data files, the dictionary, the progress ledger and the voice are the
 * page's own modules, and none of them is presentation: they are shared with
 * the chat, the level check and the rest of the page. They are reached through
 * this one typed door so the panel compiles and tests without the page. The
 * mastery ledger is the TypeScript app's own (review/mastery.ts); main.tsx
 * hands the panel that same object here, so Vocab and Review grade into one
 * schedule.
 */
import type {
  CollocationDoc,
  ExamplesDoc,
  LedgerItem,
  MasteryStats,
  Retention,
  SensesRecord,
  UseDoc,
} from './types';

export interface MasteryPort {
  keyOf(date: Date): string;
  itemKey(kind: string, id: string): string;
  read(): unknown;
  write(state: unknown): void;
  seed(state: unknown, seeds: unknown[], today: string): unknown;
  grade(state: unknown, key: string, verdict: number, today: string): unknown;
  due(state: unknown, today: string): LedgerItem[];
  stats(state: unknown, today: string): MasteryStats;
  retention(state: unknown): Retention;
}

export interface VocabPorts {
  /** The page's cached JSON reader: cloud copy, bundled copy, then /api/<name>. */
  json<T>(name: string): Promise<T>;
  /** The dictionary record for one word, or null when it is not listed. */
  senses(word: string): Promise<SensesRecord | null>;
  /** One word record from a detail file (vocab_examples, vocab_use, ...). */
  detail?(name: string, word: string): Promise<Record<string, unknown> | null>;
  mastery?: MasteryPort;
  speak?(text: string): void;
  /** Case- and diacritic-folding search, the one the shelf always used. */
  fold(text: string): string;
  /** Today's day key, from the page's one calendar. */
  dayKey?(): string;
  /** True while a child is signed in: the adult panel is not theirs. */
  kids?(): boolean;
  /** A bookmark for one word card, built by the review deck. */
  bookmark?(entry: { en: string; fa: string; level: string }): HTMLElement | null;
}

let current: VocabPorts | null = null;

export function setVocabPorts(next: VocabPorts): void {
  current = next;
}

export function ports(): VocabPorts {
  if (!current) {
    throw new Error('vocab: the page ports were not handed over before mounting');
  }
  return current;
}

export function hasPorts(): boolean {
  return current !== null;
}

/* The progress ledger is the panel's own (progress.ts); the page no
   longer hands it over, and the day key arrives through dayKey below.
   The reads the panel does, each with one in-flight promise: the knowledge
   file is 1 MB and two cards opened quickly must not start two downloads. */

let useRead: Promise<UseDoc> | null = null;
let examplesRead: Promise<ExamplesDoc> | null = null;
let collocationsRead: Promise<CollocationDoc> | null = null;

/* The reads are per-tier: a guest's word book is a locked subset and a
   premium reader's is the whole file. On sign-in or sign-out the panel
   drops these and reads again, so a tier can never be served the other
   tier's copy. The page's own JSON cache is cleared beside them. */
let useOnceGen = 0;
let examplesOnceGen = 0;
let collocationsOnceGen = 0;

export function resetReads(): void {
  useRead = null;
  examplesRead = null;
  collocationsRead = null;
  useOnceGen++;
  examplesOnceGen++;
  collocationsOnceGen++;
  try {
    const w = globalThis as unknown as { FluentifyPorts?: { clearJsonCache?(names: string[]): void } };
    w.FluentifyPorts?.clearJsonCache?.(['vocabulary', 'vocabulary_index', 'vocabulary_theme', 'vocabulary_search', 'vocab_use', 'vocab_examples', 'senses', 'collocations']);
  } catch {
    /* the page cache is still behind the next read on the server side */
  }
}

function once<T>(name: string, gen: () => number): () => Promise<T> {
  let pending: Promise<T> | null = null;
  let pendingGen = -1;
  return () => {
    const now = gen();
    if (!pending || pendingGen !== now) {
      pendingGen = now;
      pending = ports().json<T>(name).catch((error: unknown) => {
        if (pendingGen === now) pending = null;
        throw error;
      });
    }
    return pending;
  };
}

const useOnce = once<UseDoc>('vocab_use', () => useOnceGen);
const examplesOnce = once<ExamplesDoc>('vocab_examples', () => examplesOnceGen);
const collocationsOnce = once<CollocationDoc>('collocations', () => collocationsOnceGen);

export function readUse(): Promise<UseDoc> {
  useRead = useRead ?? useOnce();
  return useRead;
}

export function readExamples(): Promise<ExamplesDoc> {
  examplesRead = examplesRead ?? examplesOnce();
  return examplesRead;
}

/** Only one word's examples: the 1.2 MB file is not read on a section open. */
export function readExamplesFor(word: string): Promise<ExamplesDoc> {
  const key = String(word ?? '').trim().toLowerCase();
  if (!key || !ports().detail) return readExamples();
  return ports().detail?.('vocab_examples', key).then((record) => ({
    words: record ? { [key]: record } : {},
  } as unknown as ExamplesDoc)).catch(() => ({ words: {} } as unknown as ExamplesDoc)) ?? Promise.resolve({ words: {} } as unknown as ExamplesDoc);
}

export function readCollocations(): Promise<CollocationDoc> {
  collocationsRead = collocationsRead ?? collocationsOnce();
  return collocationsRead;
}

export function speak(text: string): void {
  try {
    ports().speak?.(text);
  } catch {
    /* no voice on this device: the word is still readable */
  }
}

export function fold(text: string): string {
  try {
    return ports().fold(text);
  } catch {
    return String(text || '').toLowerCase();
  }
}

export function todayKey(date = new Date()): string {
  const day = ports().dayKey?.();
  if (day) return day;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isKids(): boolean {
  try {
    return ports().kids?.() ?? false;
  } catch {
    return false;
  }
}
