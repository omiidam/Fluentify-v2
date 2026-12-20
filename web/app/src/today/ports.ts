/* ---- what Today's English asks the rest of the page for ----------------
 * The catalog, the calendar arithmetic and the completion record are the
 * page's own modules and are shared with the chat, the week's review and the
 * Home dashboard; none of them is presentation. They are reached through this
 * one typed door, so the panel draws a day without owning a second copy of
 * the rules that decide which day it is. The mastery ledger is the TypeScript
 * app's own (web/app/src/review/mastery.ts); its seed door is below.
 */
import type { Catalog, Store } from './types';

export interface TodayPorts {
  /** One-tap save to the review line (window.Review.button). */
  bookmark?(entry: { en: string; fa?: string; level?: string }): HTMLElement | null;
  /** daily.json: one word, one expression, one conversation per day. */
  catalog(): Promise<Catalog>;
  /** The device's local date as YYYY-MM-DD. */
  dayKey(date: Date): string;
  /** "Tuesday, October 28, 2026", written out so bidi cannot reorder it. */
  dayLabel(key: string): string;
  /** Whole days since the catalog's epoch. */
  dayNumber(key: string): number;
  /** The item for that day, by a step that walks the whole list. */
  dayIndex(day: number, size: number, salt: number): number;
  /** One salt per list, so the three do not move together. */
  salts: Record<'words' | 'expressions' | 'conversations', number>;
  /** Milliseconds to the next local midnight, so the panel can re-arm. */
  untilLocalMidnight(now: Date): number;
  /** The completion record and the day's own preferences. */
  store: Store;
  /** The loading page a child sees is a child's: the daily set is not theirs. */
  kids(): boolean;
  seedMastery(catalog: Catalog, days: Record<string, string[]>): void;
}

let handed: TodayPorts | null = null;

export function setTodayPorts(ports: TodayPorts): void {
  handed = ports;
}

export function hasTodayPorts(): boolean {
  return handed !== null;
}

export function ports(): TodayPorts {
  if (!handed) throw new Error('Today: the page has not handed its ports over');
  return handed;
}
