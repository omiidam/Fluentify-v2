/* ---- the reading section's data ----------------------------------------
 * The three panels of the adults page that live under one heading: the
 * reading strategies (#rdpanel), the mini stories (#stpanel) and the book
 * shelf (#bpanel). All three are plain scroll panels that share one shelf
 * card and one loading skeleton.
 *
 * Every shape below is the saved or served shape the Python-owned page used:
 * reading.json, reading_loop.json, stories.json and books.json on disk, and
 * the localStorage records (fluentify.reading.v1, fluentify.readloop.v1).
 * The old fluentify.stories.v1 record (question answers) is no longer read
 * or written; it is simply left in place and ignored.
 */

export interface Pair {
  en: string;
  fa: string;
}

/* ---- ports ---------------------------------------------------------------
 * The panels are pure apart from these doors into the page: the one cached
 * JSON reader, the speech engine, the panel switcher, the kids flag and the
 */

export interface BookmarkEntry {
  en: string;
  fa?: string;
  level?: string;
}

export interface WordLookupSense {
  pos?: string;
  en?: string;
  fa?: string;
}

/** One word's dictionary entry, for the tap-a-word card in a story. */
export interface SpeakBoundary {
  charIndex: number;
  charLength?: number;
  name?: string;
}

export interface WordLookup {
  head: string;
  ipa?: string;
  pos?: string[];
  senses?: WordLookupSense[];
}

export interface PlayLine {
  text: string;
  title?: string;
  kind?: string;
  boundary?: boolean;
  onStart?: () => void;
  onBoundary?: (e: SpeakBoundary) => void;
}

export interface PlayListOptions {
  start?: number;
  rate?: number;
  title?: string;
  kind?: string;
  onLine?: (index: number, item: PlayLine) => void;
  onEnd?: () => void;
}

export interface ReadingPorts {
  /** One-tap save to the review line (window.Review.button). */
  bookmark?(entry: BookmarkEntry): HTMLElement | null;
  /** Remember the last opened lesson for the Home continue card. */
  remember?(panel: string, en: string, fa: string): void;
  /** The page's one cached JSON door (cloud copy, bundled copy, then /api). */
  json<T>(name: string): Promise<T>;
  /** Drop the page's cached reading copies before a tier reload. */
  clearCache?(names: string[]): void;
  /** Open the Premium market for a locked card. */
  askPremium?(section: string): void;
  /** Open a panel by id (the page's Panels.set). */
  openPanel(id: string): void;
  /** True while a child is signed in: the adult panels are not theirs. */
  isKids(): boolean;
  /** Say a word or a sentence aloud (the page's Speech.speak). */
  speak(text: string, onEnd?: (err?: unknown) => void, opts?: {
    rate?: number;
    boundary?: boolean;
    onStart?: () => void;
    onBoundary?: (e: SpeakBoundary) => void;
    kind?: string;
    title?: string;
  }): unknown;
  /** Read a list of lines through the shared voice bar (with prev/next). */
  playList?(items: PlayLine[], opts?: PlayListOptions): boolean;
  /** Stop any speech in progress (the page's shared player). */
  stopSpeech?(): void;
  /** The dictionary entry for one English word, or null when unknown. */
  define?(word: string): Promise<WordLookup | null>;
  /** Wire a search row built by the stories shelf (Panels.wireSearch). */
  wireSearch?(row: HTMLElement): void;
}

/* ---- reading strategies (reading.json + reading_loop.json) -------------- */

export type BlankQ = { sentence: string; answer: string; also?: string[]; hint: Pair; para?: number };
export type McqQ = { q: string; options: string[]; answer: number; why: Pair; para?: number };
export type TfQ = { statement: string; answer: boolean; why: Pair; para?: number };
export type EssayQ = { prompt: Pair; tips: Pair[]; model: Pair; min_words?: number };

export interface ReadingQuestions {
  blanks: BlankQ[];
  mcq: McqQ[];
  truefalse: TfQ[];
  essay: EssayQ[];
}

export interface Counts {
  blanks: number;
  mcq: number;
  truefalse: number;
  essay: number;
}

export interface Passage {
  index?: number;
  title: Pair;
  level: string;
  genre?: Pair;
  words: number;
  minutes: number;
  paragraphs: string[];
  summary: Pair;
  note?: Pair;
  questions: ReadingQuestions;
  counts: Counts;
}

export interface Strategy {
  id: string;
  icon: string;
  level: string;
  title: Pair;
  blurb: Pair;
  /* One short, flowing explanation for learners: what it is, why it works,
     when to use it and how to do it in a single bilingual text. */
  explain: Pair;
  example: { text: string; steps: Pair[] };
  mistakes: Pair[];
  tips: Pair[];
  checklist: Pair[];
  minutes: number;
  readings?: Passage[];
  counts: Counts;
  /** True when the server holds this strategy for Premium accounts. */
  locked?: boolean;
}

export interface ReadingDoc {
  version?: number;
  totals: { strategies: number; practices: number; readings_per_strategy?: number; words: number; questions: number };
  strategies: Strategy[];
}

export interface LoopEntry {
  purpose: Pair;
  background: Pair;
  entities: string[];
  gloss: Record<string, string>;
  key: string[];
  output: Pair & { min_words?: number };
}

export interface CalibrationQ {
  level: string;
  title?: string;
  q: string;
  options: string[];
  answer: number;
  why?: Pair;
}

export interface LoopDoc {
  version?: number;
  calibration: CalibrationQ[];
  passages: Record<string, LoopEntry>;
}

/* the saved answers of one passage, under fluentify.reading.v1 */
export interface PassageState {
  picks: Record<string, number | string | boolean>;
  checked: Record<string, boolean>;
  essays: Record<string, string>;
  models: Record<string, boolean>;
  score?: Record<string, number>;
}

export type ReadingStore = Record<string, PassageState>;

/* the loop's saved record, under fluentify.readloop.v1 */
export interface LoopProfile {
  goal?: string;
  pressure?: string;
  level?: string;
  at?: number;
}

export interface LoopPassageState {
  phase?: number;
  taps?: Record<string, number>;
  done?: { read2?: boolean; quiz?: boolean; write?: boolean };
  before?: string;
  unknown?: string[];
  write?: { text: string };
}

export interface BankRow {
  fa: string;
  n: number;
  from: string[];
}

export interface LoopStore {
  profile?: LoopProfile;
  passages?: Record<string, LoopPassageState>;
  bank?: Record<string, BankRow>;
}

/* ---- mini stories (stories.json) ---------------------------------------- */

export interface StoryPair { en: string; fa: string }

export interface StoryVocab {
  word?: string;
  phrase?: string;
  pos?: string;
  /* Persian only: the English definition was removed with the questions. */
  meaning: { fa: string };
  example: string;
  exampleFa: string;
}

export interface Story {
  id: string;
  title: Pair;
  level: string;
  blurb: Pair;
  words: number;
  minutes: number;
  sentences: number;
  chapters: { title: Pair; pairs: StoryPair[] }[];
  vocab: StoryVocab[];
  expressions: StoryVocab[];
}

export interface StoryLevel { id: string; name: Pair; words?: string }

export interface StoriesDoc {
  version?: number;
  credit: Pair & { url: string };
  levels: StoryLevel[];
  stories: Story[];
}

export interface StoryCatalogRow {
  id: string;
  level: string;
  minutes: number;
  title_en: string;
  title_fa: string;
  blurb_en: string;
}

/* ---- the book shelf (books.json) ---------------------------------------- */

export interface BookWord {
  word: string;
  ipa?: string;
  pos?: string;
  day?: number;
  fa?: string;
  def_en?: string;
  examples?: string[];
}

export interface BookExample { en: string; fa?: string }
export interface BookExercise { prompt: string; answer: string; why_en?: string; why_fa?: string }
export interface BookExam { q: string; options?: string[]; answer: string; why_en?: string; why_fa?: string }

export interface BookLesson {
  n: number;
  title?: string;
  title_fa?: string;
  section?: string;
  chapter?: string;
  words?: BookWord[];
  use_en?: string;
  use_fa?: string;
  form_en?: string;
  examples?: BookExample[];
  exercises?: BookExercise[];
  exam?: BookExam[];
  locked?: boolean;
  counts?: { words: number; examples: number; exercises: number; exam: number };
}

export interface BookChapter { n: number; title?: string; title_fa?: string }

export interface BookItem {
  id: string;
  kind?: string;
  title: string;
  title_fa?: string;
  author?: string;
  edition?: string;
  image?: string;
  image_alt?: string;
  chapters?: BookChapter[];
  lessons: BookLesson[];
}

export interface BooksDoc {
  books: BookItem[];
}
