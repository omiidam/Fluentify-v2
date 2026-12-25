/* ---- the grammar panel's data -----------------------------------------
 * One lesson as /api/grammar serves it, and the one saved record the panel
 * has always kept under fluentify.grammar.v1. The shapes are the stored
 * shapes: a record written by the old Python-owned page has to keep loading,
 * so nothing here is renamed.
 */

export interface Pair {
  en: string;
  fa: string;
}

/** One explanation card: the Persian explanation and its example sentence. */
export interface ExplainCard {
  fa: string;
  example?: Pair;
}

/** The lesson's main pattern: English formula, Persian line, and one example. */
export interface PatternInfo {
  en: string;
  fa: string;
  example?: Pair;
}

export interface Mistake {
  wrong: string;
  right: string;
  why?: Pair;
  tag?: string;
}

export interface PracticeItem {
  q: Pair;
  a: string[];
}

export interface ContrastPair {
  fa: string;
  en: string;
  literal?: string;
  why?: Pair;
}

export interface GrammarTopic {
  id: string;
  gid?: string;
  title_en: string;
  title_fa: string;
  query_en?: string;
  query_fa?: string;
  practice_en?: string;
  practice_fa?: string;
  exam_en?: string;
  exam_fa?: string;
  practice_n?: number;
  exam_n?: number;
  unlocked?: boolean;
  /** Server lock: first-two rule. Locked lessons arrive as title shells. */
  locked?: boolean;
  level?: string;
  structure?: Pair[];
  explain?: ExplainCard[];
  pattern?: PatternInfo;
  function?: Pair[];
  examples?: Pair[];
  tip?: Pair;
  practice?: PracticeItem[];
  exam?: PracticeItem[];
  context?: Pair[];
  contrast?: Partial<Pair> & { pairs?: ContrastPair[] };
  mistakes?: Mistake[];
  minutes?: number;
  scene?: Pair | null;
}

export type Stage = 'practice' | 'quick' | 'exam';

export type DrillKind = 'gap' | 'choose' | 'fix' | 'translate' | 'order';

export interface DrillItem {
  kind: DrillKind;
  tag?: string;
  q?: Pair;
  show?: string;
  options?: string[];
  chips?: string[];
  a: string[];
  why?: Pair;
}

/* ---- the saved record -------------------------------------------------- */

export interface SrsRecord {
  step: number;
  due: number;
  lapses: number;
  seen: Record<string, number>;
  held: Record<string, number>;
  topic?: string;
}

export interface RunStats {
  runs: number;
  items: number;
  first: number;
  ms: number;
}

export interface GrammarStoreShape {
  done: Record<string, number>;
  srs: Record<string, SrsRecord>;
  stats: Record<string, RunStats>;
  tags: Record<string, { n: number }>;
  week?: number;
}

/* ---- ports ---------------------------------------------------------------
 * The store is pure apart from these: where it persists, how the exam lock
 * is read off the offline bot, and the page's own doors (open the panel,
 * send a chat line for a child). Both panels and tests inject them.
 */
export interface GrammarStorage {
  read(): string | null;
  write(value: string): void;
}

/* ---- the shelf search -----------------------------------------------------
 * Grammar's search was PanelSearch's before Grammar moved, and its form is
 * not optional content: the page's header row hides itself when it finds no
 * .psearch in the panel, so a shelf with no search box loses the magnifier
 * row as well as the filter. The field therefore lives in static page
 * markup, outside the React root - exactly where Vocabulary's #vsearch lives,
 * and for the same reason: Panels.ensureShell moves it into the header row,
 * and the text it holds has to survive a route change no route owns.
 *
 * search.tsx renders the count and the empty line inside the root; what
 * stays outside is only the field and its behaviour.
 */
export interface GrammarSearchPort {
  /** Adopt the page's own field (id=search) into the panel's header row. */
  ensure(): HTMLInputElement | null;
  /** The element the field's count line is inserted after. */
  countHost(): HTMLElement | null;
}

export interface GrammarPorts {
  /** Offline (APK): the bot engine knows which practices are finished. */
  botPracticeDone?(id: string): boolean;
  /** Open the panel from outside the shelf (a structure chip, Home, a story). */
  openPanel(): void;
  /** A child taps a lesson: it goes to the chat, as it always has. */
  sendToChat(text: string): void;
  /** The shelf's lessons, through the page's one cached JSON door. */
  topics(): Promise<GrammarTopic[]>;
  /** Case- and diacritic-folding search, the one PanelSearch always used. */
  fold(text: string): string;
  isKids(): boolean;
}
