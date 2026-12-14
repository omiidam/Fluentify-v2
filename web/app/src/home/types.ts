/* ---- what the Home dashboard reads, as the page writes it ----------------
 * Home owns no record of its own except the goal, so everything it paints
 * arrives through these doors: the path summary, the
 * grammar shelf, the stories, the weekly review and
 * the panel switcher. Every door is a lazy wrapper in webapp.py, resolved at
 * call time, because the modules behind them mount in the same bundle.
 */
import type { StoryCatalogRow } from '../reading/types';

export interface GrammarRow {
  id: string;
  level: string;
  title_en: string;
  minutes: number;
}

/** Home counts the course's passing dates and how many lessons it has; the
 *  rest of a lesson row belongs to the path panel. */
export interface PathLesson {
  at: number;
}

export interface PathResume {
  levelLabel: string;
  title: string;
  unit: string;
  done: number;
  total: number;
}

export interface PathSummary {
  lessons: PathLesson[];
  bySkill: Record<string, number>;
  resume: PathResume | null;
}

export interface WeeklySummary {
  items: number;
  minimum: number;
  enough: boolean;
  open: boolean;
  status: string;
  result: { right: number; total: number } | null;
}

export interface HomePorts {
  /** True while a child is signed in: Home is not theirs. */
  isKids(): boolean;
  /** The study record: the badges on Home count from the same numbers. */
  study(): {stats(): {total: number; today: number; streak: number}};
  /** Open a panel by id, running its on-open hook first when one is given. */
  openPanel(id: string, hook?: (() => void) | null): void;
  /** The panel that is open, or null when Chat itself is showing. */
  panelsOpen(): string | null;
  /** A panel's on-open hook (PANEL_ON_OPEN), or null. */
  panelHook(id: string): (() => void) | null;
  /** Run this once when a panel closes. */
  onPanelClose(id: string, fn: () => void): void;
  /** Close whatever section is covering the transcript. */
  closeAllPanels(): void;
  /** The learning path's home summary, or null when there is no path. */
  pathSummary(): Promise<PathSummary | null>;
  /** Continue the course where the learner left it, or open the path panel. */
  pathResume(): void;
  /** The grammar shelf rows. */
  grammarList(): GrammarRow[];
  /** Whether a grammar topic is already completed. */
  grammarDone(id: string): boolean;
  /** Open one grammar lesson by topic id. */
  grammarOpen(id: string): void;
  /** Read the grammar shelf if it has not been read. */
  loadGrammar(): Promise<void>;
  /** Read the stories catalog if it has not been read. */
  storiesLoad(): Promise<void>;
  storiesCatalog(): StoryCatalogRow[];
  /** Open one story; false when the stories module is absent. */
  storiesOpen(id: string): boolean;
  /** The weekly review's state, or null. */
  weeklySummary(): WeeklySummary | null;
  weeklyOpen(view: string): void;
  /** The repeated-mistake sheet: what keeps slipping, and the drill for it. */
  slip(): {html(): string};
  /** Resume (never restart) the level check. */
  startCheck(): void;
}
