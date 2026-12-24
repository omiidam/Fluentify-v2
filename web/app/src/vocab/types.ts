/* The shapes the vocabulary panel reads.
 *
 * Every one is a record the page already ships as JSON: the domain list from
 * /api/vocabulary, the word knowledge in vocab_use.json, the examples in
 * vocab_examples.json, the dictionary senses in senses.json. They are declared
 * here rather than inferred, so a field the panel reads but the file no longer
 * carries is a compile error instead of a blank line.
 */

/** A word as a domain lists it: English, then its Persian. */
export type Pair = [string, string] | [string];

export interface Domain {
  id: string;
  title_en: string;
  title_fa?: string;
  level?: string;
  count?: number;
  /** Present once the shelf has read them; a collection page may name a
   *  domain before that, so it is optional here. */
  words?: Pair[];
  /** The server withholds this domain's words for a free account. The card
   *  stays in the list and carries a lock; it never opens. */
  locked?: boolean;
  group_fa?: string;
}

export interface Collection {
  id: string;
  en: string;
  fa: string;
  domains: string[];
  levels: string[];
}

export interface DialogueLine {
  who: string;
  en: string;
}

export interface DialogueQuestion {
  prompt: string;
  options: string[];
  answer: number;
  why?: string;
}

export interface Dialogue {
  level: string;
  roles: string[];
  scenario: { en: string; fa: string };
  lines: DialogueLine[];
  question: DialogueQuestion;
  /** The words this dialogue teaches; its question marks them recognized. */
  targets: string[];
}

export interface Passage {
  id: string;
  kind: string;
  title: { en: string; fa?: string };
  text: string;
  question: string;
  options: string[];
  answer: number;
  why?: string;
  words: string[];
}

export interface Form {
  f: string;
}

export interface FamilyWord {
  w: string;
  pos: string;
  fa?: string;
}

export interface Gloss {
  domain: string;
  fa: string;
}

export interface Collocation {
  en: string;
  fa?: string;
}

export interface Pattern {
  p: string;
  ex: string;
  fa?: string;
}

export interface Mistake {
  bad: string;
  good: string;
  why: string;
}

export interface UseTask {
  task: string;
  frame: string;
  example: string;
}

/** One word in vocab_use.json: how it is built, what it means, how it is used. */
export interface UseEntry {
  w: string;
  fa?: string;
  level?: string;
  pos?: string;
  ipa?: string;
  syl?: number;
  stress?: number;
  infl?: Form[];
  fam?: FamilyWord[];
  glosses?: Gloss[];
  reg?: string;
  reg_note?: string;
  colls?: Collocation[];
  pats?: Pattern[];
  bad?: Mistake[];
  bridge?: Mistake;
  use?: UseTask[];
  wild?: string[];
}

export interface UseDoc {
  words: Record<string, UseEntry>;
  collections?: Collection[];
  dialogues?: Record<string, Dialogue>;
  wild?: Passage[];
  bridge?: Mistake[];
}

export interface Example {
  en: string;
  fa?: string;
  level: string;
}

export interface ExampleRecord {
  ipa?: string;
  fa?: string;
  level?: string;
  marks?: string[];
  examples?: Example[];
}

export interface ExamplesDoc {
  words: Record<string, ExampleRecord>;
}

/** One sense of a word, as senses.json files them. */
export type Sense = [string, string, string?];

export interface SensesRecord {
  ipa?: string;
  senses?: Sense[];
}

/* ---- the page's own modules, reached through ports.ts ------------------ */

export type ProgressState =
  | 'new' | 'encountered' | 'recognized' | 'recalled'
  | 'practiced' | 'productive' | 'retained' | 'mastered';

export type Proof = 'recognize' | 'recall' | 'practice' | 'produce' | 'review';

export interface ProgressSummary {
  met: number;
  total: number;
  active: number;
  activeOfMet: number;
  byState: Record<ProgressState, number>;
}

export interface MistakeRow {
  word: string;
  kind: string;
  n: number;
}

/* The progress ledger is the panel's own now (vocab/progress.ts). The port
   still declares the shape for the one caller that needs the day key, and
   the store uses the real typed ledger directly. */
export type { VocabProgressApi as ProgressApi } from './progress';

export interface Retention {
  pct7: number | null;
  pct30: number | null;
  at7: { n: number; good: number };
  at30: { n: number; good: number };
}

export interface MasteryStats {
  total: number;
  due: number;
  next?: string;
  learning: number;
  mature: number;
}

export interface LedgerItem {
  k: string;
  en: string;
  fa?: string;
  kind?: string;
}
