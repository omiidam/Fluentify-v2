/* ---- the day the panel draws ------------------------------------------
 * One module owns which three items today holds, which of them are ticked and
 * how the run of days stands. The panel subscribes to it; nothing else writes
 * the record except through it, so the strip, the bar and the cards cannot
 * describe different days.
 *
 * The three items are chosen from the date, not stored: the same day gives
 * the same three on every device that has the catalog, which is why the card
 * in the conversation and this panel never disagree.
 */
import { ports } from './ports';
import type { Catalog, DayState, Entry, Kind } from './types';

export const ORDER: readonly Kind[] = ['words', 'expressions', 'conversations'];
export const TOTAL = ORDER.length;

export interface Row {
  kind: Kind;
  entry: Entry | null;
  done: boolean;
}

export interface Snapshot {
  /** The catalog is in and the cards can be drawn. */
  ready: boolean;
  /** The catalog could not be read. */
  failed: boolean;
  key: string;
  label: string;
  rows: Row[];
  done: number;
  streak: number;
  left: number;
}

const EMPTY = (): Snapshot => ({
  ready: false,
  failed: false,
  key: '',
  label: '',
  rows: ORDER.map((kind) => ({ kind, entry: null, done: false })),
  done: 0,
  streak: 0,
  left: TOTAL,
});

let snap: Snapshot = EMPTY();
let catalog: Catalog | null = null;
let failed = false;
let picked: Partial<Record<Kind, Entry | null>> = {};
let shownKey = '';
let stamped = '';
let timer = 0;
let watching = false;

const listeners = new Set<() => void>();

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function snapshot(): Snapshot {
  return snap;
}

function emit(): void {
  snap = { ...snap, rows: snap.rows.slice() };
  listeners.forEach((listener) => listener());
}

/** The three items for a date. */
function pick(key: string): Partial<Record<Kind, Entry | null>> {
  const aside = ports();
  const pickedToday: Partial<Record<Kind, Entry | null>> = {};
  const day = aside.dayNumber(key);
  ORDER.forEach((kind) => {
    const rows = (catalog && catalog[kind]) || [];
    pickedToday[kind] = rows.length
      ? rows[aside.dayIndex(day, rows.length, aside.salts[kind])] ?? null
      : null;
  });
  picked = pickedToday;
  return picked;
}

function idsOf(): string[] {
  return ORDER.map((kind) => picked[kind]?.id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
}

function progress(key: string): number {
  return ports().store.count(ports().store.read(), key, idsOf());
}

function isDone(state: DayState, key: string, entry: Entry | null): boolean {
  return !!entry?.id && ports().store.isDone(state, key, entry.id);
}

/* Days in a row with at least one item met. Today joins the run as soon as
   something is ticked; before that the line runs back from yesterday, so
   opening the panel in the morning does not report the run as broken. */
function streakOf(state: DayState): number {
  const aside = ports();
  const at = new Date();
  if (!(state.days[aside.dayKey(at)] || []).length) at.setDate(at.getDate() - 1);
  let run = 0;
  while ((state.days[aside.dayKey(at)] || []).length) {
    run += 1;
    if (run >= 1000) break; // a corrupt record must not spin here
    at.setDate(at.getDate() - 1);
  }
  return run;
}

/* The badge counts what is met today, and it is the one piece of this panel
   that lives outside it - the toolbar tile is the page's own. */
function paintBadge(done: number): void {
  const badge = document.getElementById('dbadge');
  if (!badge) return;
  badge.textContent = String(done);
  badge.hidden = done === 0;
}

function build(): void {
  const aside = ports();
  const key = aside.dayKey(new Date());
  shownKey = key;
  if (!catalog) {
    snap = { ...EMPTY(), failed, key, label: aside.dayLabel(key), ready: false };
    paintBadge(0);
    emit();
    return;
  }
  pick(key);
  const state = aside.store.read();
  const done = progress(key);
  const rows = ORDER.map((kind) => ({
    kind,
    entry: picked[kind] ?? null,
    done: isDone(state, key, picked[kind] ?? null),
  }));
  snap = {
    ready: true,
    failed: false,
    key,
    label: aside.dayLabel(key),
    rows,
    done,
    streak: streakOf(state),
    left: Math.max(0, TOTAL - done),
  };
  paintBadge(done);
  emit();
}

/** Read the catalog; one file, once, behind the loading page. */
export async function load(): Promise<Catalog | null> {
  const aside = ports();
  if (aside.kids()) return null;
  if (catalog || failed) return catalog;
  try {
    catalog = await aside.catalog();
  } catch {
    failed = true;
    catalog = null;
  }
  return catalog;
}

/* What the panel last drew. Opening a section is not a reason to rebuild
   three cards; the date, the three items and which of them are ticked are
   everything that can move while the app is idle. */
export async function refresh(force = false): Promise<void> {
  const aside = ports();
  if (aside.kids()) return;
  await load();
  const key = aside.dayKey(new Date());
  if (!force && key === shownKey && snap.ready) {
    /* the record can still have changed in another tab */
    const state = aside.store.read();
    const mask = ORDER.map((kind) => (isDone(state, key, picked[kind] ?? null) ? '1' : '0')).join('');
    const at = key + '|' + mask + '|' + streakOf(state);
    if (at === stamped) return;
  }
  stamped = '';
  build();
  const state = aside.store.read();
  stamped = key + '|' + ORDER.map((kind) => (isDone(state, key, picked[kind] ?? null) ? '1' : '0')).join('') +
    '|' + streakOf(state);
}

/** One place that marks an item met, for every tick on this panel. */
export function toggleDone(id: string | undefined): boolean {
  if (!id) return false;
  const aside = ports();
  const key = aside.dayKey(new Date());
  const state = aside.store.read();
  const next = !aside.store.isDone(state, key, id);
  const list = (state.days[key] = state.days[key] || []);
  const at = list.indexOf(id);
  if (next && at === -1) list.push(id);
  if (!next && at !== -1) list.splice(at, 1);
  if (!list.length) delete state.days[key];
  aside.store.write(state);
  try {
    aside.seedMastery(catalog || {}, aside.store.read().days);
  } catch {
    /* the tick is worth more than the schedule */
  }
  build();
  return next;
}

/** A read-only view of today for the Home dashboard: the same three items and
    the same ticks, never a second calculation. */
export interface TodayDay {
  date: string;
  label: string;
  items: { id: string; kind: Kind; title: string; fa: string; level: string; done: boolean }[];
  done: number;
  total: number;
  streak: number;
}

export async function snapshotOf(): Promise<TodayDay | null> {
  await load();
  if (!catalog) return null;
  const aside = ports();
  const key = aside.dayKey(new Date());
  pick(key);
  const state = aside.store.read();
  const items = ORDER.map((kind) => {
    const entry = picked[kind];
    if (!entry || !entry.id) return null;
    return {
      id: entry.id,
      kind,
      title: kind === 'conversations' ? ((entry.topic || {}).en || '') : (entry.en || ''),
      fa: kind === 'conversations' ? ((entry.topic || {}).fa || '') : (entry.fa || ''),
      level: entry.level || '',
      done: aside.store.isDone(state, key, entry.id),
    };
  }).filter((row): row is NonNullable<typeof row> => row !== null);
  return {
    date: key,
    label: aside.dayLabel(key),
    items,
    done: progress(key),
    total: items.length,
    streak: streakOf(state),
  };
}

/** Repaint at the next local midnight with the app left open - one timer,
    re-armed after it fires, never a poll. */
export function schedule(): void {
  const aside = ports();
  clearTimeout(timer);
  if (aside.kids()) return;
  timer = setTimeout(() => {
    void refresh(true);
    schedule();
  }, aside.untilLocalMidnight(new Date()));
}

/** Boot: one subscription to the page's clock, and the first paint. */
export function mount(): void {
  if (watching) return;
  watching = true;
  if (ports().kids()) return;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    void refresh(false); // resumed: only repaints if the date moved
    schedule(); // timers do not run while backgrounded
  });
  window.addEventListener('focus', () => {
    void refresh(false);
  });
  void refresh(true);
  schedule();
}

/** First open loads the catalog and starts the panel; later opens repaint. */
export async function openPanel(force = true): Promise<void> {
  if (!watching) {
    mount();
    return;
  }
  await refresh(force);
}
