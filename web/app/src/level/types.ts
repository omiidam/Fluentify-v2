/* ---- the level check's data and doors ------------------------------------
 * The one-time assessment (#lvlpanel / #lvlbody). The bank is level_test.json,
 * read through the page's one cached JSON door; the record it writes
 * (fluentify.level.v2.result, .history, .attempt and fluentify.level.items)
 * is the page's own shape, kept word for word so a stored result still loads.
 *
 * Everything the panel reaches outside itself arrives through LevelPorts:
 * the JSON door, the speech engine, the story shelf filter, the mastery day
 * key, the device key for the sitting submit, the path sync, and the error
 * log the misses are written into. All of them are lazy wrappers in
 * webapp.py, resolved at call time, because the modules behind them mount
 * around the same bundle.
 */

export interface Pair {
  en: string;
  fa: string;
}

/* ---- doors into the page ------------------------------------------------- */

export interface LevelPorts {
  /** The page's one cached JSON door: loadJSON('level_test'). */
  loadBank(): Promise<LevelBank>;
  /** Say a listening prompt aloud (the page's Speech.speak). */
  speak(text: string, done?: () => void): void;
  /** Filter the mini-story shelf to a band ('VE'..'VH', or 'all'). */
  storiesOpenLevel(level: string): void;
  /** Today's mastery day key (window.Mastery.keyOf), '' when there is none. */
  dayKey(): string;
  /** The quest device key the sitting submit sends (StudyPlan.deviceKey). */
  deviceKey(): string;
  /** Re-read the placement into the learning path (Path.sync). */
  pathSync(): void;
  /** Switch a panel by its id (the page's togglePanel). */
  togglePanel(panelId: string, btnId: string): void;
  /** Draw the certificate sheet (the page's Cert.open). */
  certificate(data: CertificateData): void;
  /** The learner's display name off the account profile, '' when there is none. */
  profileName(): string;
  /** The learner's error log: read, note one miss, write back, refresh. */
  errorLog: {
    read(): unknown;
    note(log: unknown, cls: Pair & {key: string}, card: unknown, today: string): unknown;
    write(log: unknown): void;
    refresh(): void;
  };
}

export interface CertificateData {
  name: string;
  band: string;
  label: string;
  labelFa: string;
  can: string;
  at: string;
  questions: number;
  answered: number;
  minutes: number;
  completion: string;
}

/* ---- the bank (level_test.json) ------------------------------------------ */

export type LevelItemKind =
  | 'mcq' | 'cloze' | 'error' | 'transform' | 'order' | 'shortwriting' | 'speaking';

export interface LevelItem {
  id: string;
  skill: string;
  band: string;
  subskill: Pair;
  kind: LevelItemKind | string;
  ability?: Pair;
  prompt: Pair;
  why: Pair;
  weight?: number;
  source?: string;
  review?: string;
  domain?: string;
  taskType?: string;
  descriptor?: Pair;
  accessibility?: Pair;
  rights?: string;
  itemVersion?: number;
  status?: string;
  reviewedOn?: string;
  nextReview?: string;
  options?: string[];
  answer?: number;
  accept?: string[];
  tokens?: string[];
  passage?: string;
  say?: string;
  scenario?: Pair;
  stimulus?: LevelStimulus;
  needs?: string[];
}

export interface LevelStimulus {
  kind: string;
  title?: Pair;
  text?: string;
  head?: (Pair | string)[];
  rows?: (string | number)[][];
  lines?: {who: string; text: string}[];
}

export interface LevelPassage {
  id: string;
  band: string;
  title: Pair;
  text: Pair;
}

export interface LevelSkill {
  id: string;
  assessed: boolean;
  title: Pair;
  blurb: Pair;
  canDo: Record<string, Pair>;
}

export interface LevelBand {
  id: string;
  label?: string;
  name: Pair;
  can: Pair;
}

export interface LevelBlueprint {
  bands: string[];
  perBand: Record<string, number>;
  perBandTotal: number;
  questions: number;
  core: string[];
  upper: string[];
  objective: string[];
  assessed: string[];
  practice: string[];
  writingPoints: number;
  cutoffs: number[];
}

export interface LevelBank {
  version: number;
  title?: Pair;
  blurb: Pair;
  minutes?: number;
  minutesRange?: number[];
  oneTime: boolean;
  skills: LevelSkill[];
  bands: LevelBand[];
  testedBands: string[];
  blueprint: LevelBlueprint;
  content?: {version?: string; [key: string]: unknown};
  passages: LevelPassage[];
  items: LevelItem[];
  rubric: {points: number; text: Pair}[];
  writingScale: Record<string, {words: number; sentences: number}>;
  method: Pair;
  caveat: Pair;
}

/* ---- a sitting ------------------------------------------------------------ */

export type LevelAnswer = string | number | string[];

export interface AttemptPractice {
  writing: Record<string, {text?: string; rating?: string; [key: string]: unknown}>;
  speaking: Record<string, {text?: string; rating?: string; [key: string]: unknown}>;
  [key: string]: Record<string, {text?: string; rating?: string; [key: string]: unknown}>;
}

export interface LevelAttempt {
  startedAt: number;
  seenAt: number;
  spentMs: number;
  part: number;
  answers: Record<string, LevelAnswer>;
  practice: AttemptPractice;
  bands: string[];
  finishedAt: number;
}

export interface BandRow {
  band: string;
  total: number;
  right: number;
}

export interface SkillResult {
  band: string | null;
  bands: BandRow[];
  right: number;
  total: number;
  asked: number;
  share: number;
  scored?: string;
  marks?: WritingRow[];
  se: number;
  confidence: string;
  margin: number;
}

export interface WritingPart {
  id: string;
  ok: boolean;
  note: string;
}

export interface WritingMark {
  points: number;
  total: number;
  parts: WritingPart[];
  words: number;
  sentences: number;
  slips: string[];
}

export interface WritingRow {
  id: string;
  band: string;
  text: string;
  mark: WritingMark;
}

export interface WritingResult extends SkillResult {
  scored: string;
  marks: WritingRow[];
}

export interface Confidence {
  se: number;
  confidence: string;
  margin: number;
}

export interface AiRecord {
  at?: string;
  overall?: string;
  summary?: string;
  source?: string;
  model?: string;
  skills?: Record<string, {weaknesses?: string[]; [key: string]: unknown} | undefined>;
  evidence?: {
    tasks?: {skill?: string; band?: string; task?: string; mark?: string; detail?: string; answer?: string}[];
    limits?: string[];
    note?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface LevelResult {
  at: string;
  overall: string;
  right: number;
  total: number;
  earned: number;
  outOf: number;
  share: number;
  skills: Record<string, SkillResult>;
  practice: Record<string, {rated: number; total: number; picks: unknown}>;
  questions: number;
  asked: number;
  paper: number;
  bands: string[];
  route: string;
  stoppedEarly: boolean;
  minutes: number;
  completion: string;
  se: number;
  confidence: string;
  margin: number;
  /* Set in memory when an older fixed-paper result is read back. */
  legacy?: boolean;
}
