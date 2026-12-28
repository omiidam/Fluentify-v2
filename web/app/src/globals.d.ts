/* ---- the Adults page's globals, as the TypeScript app sees them --------
 * This app owns the Review panel and mastery ledger, Today's English, and
 * the Grammar panel with its lessons. The chat and the speech engine are
 * still the page's own modules; they are reached through these declarations
 * and nothing else, so the day each one moves they become imports and the
 * compiler says what changed. The page's remaining modules reach the ledger
 * as window.Mastery, installed by review/mount.tsx, and Grammar as
 * window.Grammar, installed by grammar/mount.tsx.
 */
import type { VocabPorts } from './vocab/ports';
import type { TodayPorts } from './today/ports';
import type { GrammarPorts } from './grammar/types';
import type { ReadingPorts } from './reading/types';
import type { HomePorts } from './home/types';
import type { LevelPorts } from './level/types';

export interface SpeechApi {
  speak(text: string, onEnd?: (err?: unknown) => void, opts?: {
    rate?: number; kind?: string; title?: string; [key: string]: unknown;
  }): unknown;
  stop(): void;
}

export type MasteryApi = import('./review/mastery').MasteryApi;

declare global {
  interface Window {
    Speech?: SpeechApi;
    /** The page Premium sheet (web/premium.js): opens the upgrade window. */
    Premium?: { open(reason: string): void; openMarket(reason?: string, view?: string): void; paintStore(root: HTMLElement, view: string): void; isPremium(): boolean; tier(): string; entitlement(): unknown };
    Mastery?: MasteryApi;
    /** Handed over by the page just before the bundle runs. */
    FluentifyPorts?: {
      speech?: SpeechApi;
      vocab?: VocabPorts;
      today?: TodayPorts;
      grammar?: GrammarPorts;
      reading?: ReadingPorts;
      home?: HomePorts;
      level?: LevelPorts;
      account?: import('./account/mount').AccountPorts;
    };

    /** The grammar bridge: the chat chip, stories and Home call these; every
     *  one lands on the one TypeScript store (grammar/mount.tsx). */
    Grammar?: import('./grammar/mount').GrammarApi;
    /** The shelf search's field and count host, handed over by the page just
     *  before the bundle runs (the static #gsearch in #gpanel). */
    FluentifyGrammarSearch?: import('./grammar/types').GrammarSearchPort;
    /** The reading bridges: the panel hooks, Home and the level check call
     *  these (reading/mount.ts). Reading/Stories are factories' public
     *  shapes; Books is the shelf class instance (Books.load). */
    /** The Home bridges: the panel hooks, the toggles and the auth gate call
     *  these (home/mount.ts). Home lands the adults page; StudyPlan is the
     *  engine whose deviceKey the level-check submit still calls. */
    /** The level-check bridge: Home's start check, the badge paint and
     *  the tile hook call these (level/mount.ts). */
    Level?: import('./level/Level').LevelApi;
    /** The account bridges: the gate, the panel, the band switch and the
     *  certificate sheet (account/mount.ts). The page's own modules call
     *  Auth.signedIn / paintAccount / touch and Cert.open. */
    Auth?: import('./account/types').AuthApi;
    Experience?: import('./account/types').ExperienceApi;
    Cert?: import('./account/types').CertApi;
    Home?: import('./home/Home').HomeApi;
    StudyPlan?: import('./home/studyPlan').StudyPlanApi;
    Reading?: import('./reading/Reading').ReadingApi;
    Stories?: import('./reading/Stories').StoriesApi;
    Books?: import('./reading/Books').BooksApi;
    loadGrammar?: () => Promise<void>;
    AdultsUI?: {
      review: {
        open(): void;
        refresh(): void;
        button(entry: import('./review/types').WordEntry): HTMLButtonElement;
      };
      vocab?: {
        mount(): void;
        refresh(): void;
        onSearch(value: string): boolean;
        openNamed(word: string): boolean;
        shelfPlaceholder(text: string): void;
      };
      today?: {
        open(): void;
        refresh(force?: boolean): void;
        toggleDone(id: string): boolean;
        snapshot(): Promise<import('./today/store').TodayDay | null>;
      };
      grammar?: import('./grammar/mount').GrammarApi;
      reading?: import('./reading/mount').ReadingSectionApi;
      home?: import('./home/mount').HomeSectionApi;
      level?: import('./level/mount').LevelSectionApi;
      account?: import('./account/mount').AccountSectionApi;
      version: string;
    };
    /** The page's bridge to the review deck, kept for the word cards and the
     *  chat that still call it. Everything here reaches the one deck. */
    Review?: {
      readonly items: readonly import('./review/types').ReviewItem[];
      has(word: string | import('./review/types').WordEntry): boolean;
      add(entry: import('./review/types').WordEntry): boolean;
      remove(word: string | import('./review/types').WordEntry): void;
      toggle(entry: import('./review/types').WordEntry): boolean;
      grade(entry: string | import('./review/types').WordEntry,
            verdict: import('./review/types').Verdict): void;
      button(entry: import('./review/types').WordEntry): HTMLButtonElement;
      reset(): void;
      clear(): void;
      refresh(): void;
      load(): void;
    };
  }
}

export {};
