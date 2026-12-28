/* ---- mounting the review panel into the page --------------------------
 * One root, one owner. React is handed the panel as a single tree inside
 * #rbody, so a render can never leave the toolbar and the deck describing
 * different words. #rtop is emptied here: its markup is built by React now,
 * and the stylesheet's #rpanel rules match both placements.
 *
 * The rest of the page still calls Review.add / has / toggle from the
 * bookmark on a word card, and reads Review.items. Those stay as a small
 * bridge to the same store, and the bookmark itself is built here - one
 * control for every card in the vocabulary section, drawn from the deck's
 * state rather than from a copy of it.
 */
import { createRoot, type Root } from 'react-dom/client';
import { ReviewDeck } from './deck';
import { createReviewButton, REVIEW_CHANGED, type ReviewButton } from './ReviewButton';
import { ReviewPanel } from './ReviewPanel';
import { createMastery } from './mastery';
import type {
  DeckStorage,
  MasteryPort,
  MasterySeed,
  Verdict,
  WordEntry,
} from './types';

function browserStorage(): DeckStorage {
  return {
    read: () => {
      try {
        return window.localStorage.getItem('fluentify.review');
      } catch {
        return null;
      }
    },
    write: (value) => {
      try {
        window.localStorage.setItem('fluentify.review', value);
      } catch {
        /* Blocked storage: the deck still works for this session. */
      }
    },
  };
}

/** The one ledger, owned by this app now. The page's remaining modules reach
 *  it as window.Mastery, which main.tsx installs from this same object, so
 *  there is still exactly one schedule. */
function masteryPort(mastery: ReturnType<typeof createMastery>): MasteryPort {
  return {
    keyOf: (date) => mastery.keyOf(date),
    itemKey: (kind, id) => mastery.itemKey(kind, id),
    read: () => mastery.read(),
    write: (state) => { mastery.write(state); },
    seed: (state, seeds: MasterySeed[], today) => mastery.seed(state, seeds, today),
    grade: (state, key, verdict, today) => mastery.grade(state, key, verdict, today),
    due: (state, today) => mastery.due(state, today),
  };
}

export function browserMasteryStorage(): { read(): string | null; write(v: string): void } {
  return {
    read: () => {
      try { return window.localStorage.getItem('fluentify.mastery.v1'); }
      catch { return null; }
    },
    write: (value) => {
      try { window.localStorage.setItem('fluentify.mastery.v1', value); }
      catch { /* full or blocked storage: the line still plays */ }
    },
  };
}

export interface ReviewApi {
  open(): void;
  refresh(): void;
  /** A bookmark for one word card, wired to the deck that owns it. */
  button(entry: WordEntry): ReviewButton;
}

export function mountReview(doc: Document, win: Window): ReviewApi {
  const top = doc.getElementById('rtop');
  const body = doc.getElementById('rbody');
  if (!body) throw new Error('AdultsUI: #rbody is missing from the page');
  if (top) top.replaceChildren();

  const mastery = createMastery(browserMasteryStorage());
  (win as unknown as { Mastery: ReturnType<typeof createMastery> }).Mastery = mastery;
  const deck = new ReviewDeck(browserStorage(), masteryPort(mastery));
  deck.load();

  let root: Root | null = null;
  const paint = () => {
    if (!root) root = createRoot(body);
    const speech = win.FluentifyPorts?.speech ?? win.Speech;
    root.render(
      <ReviewPanel deck={deck} speak={(text) => speech?.speak(text, undefined, {kind: 'Review', title: text})} />,
    );
  };
  paint();

  /* The deck is the only place "saved" lives, so every surface that shows it
     is told when it changes: the panel through its own subscription, and the
     bookmarks on the word cards through this event. */
  deck.subscribe(() => {
    win.dispatchEvent(new CustomEvent(REVIEW_CHANGED));
  });

  const requestRepaint = () =>
    win.dispatchEvent(new CustomEvent('fluentify:review-refresh'));

  /* The page's old Review object, as a bridge. `items` is a getter: reading it
     must see the deck as it is now, not what it was when the page booted. */
  const compat = {
    get items() {
      return deck.snapshot();
    },
    load: () => deck.load(),
    paint,
    refresh: () => {
      paint();
      requestRepaint();
    },
    has: (word: string | WordEntry) => deck.has(word),
    add: (entry: WordEntry) => deck.add(entry),
    remove: (word: string | WordEntry) => deck.remove(word),
    toggle: (entry: WordEntry) => deck.toggle(entry),
    grade: (entry: string | WordEntry, verdict: Verdict) => deck.gradeWord(entry, verdict),
    button: (entry: WordEntry) => createReviewButton(deck, entry),
    reset: () => deck.restart(),
    clear: () => deck.clear(),
  };
  (win as unknown as { Review: typeof compat }).Review = compat;

  return {
    open: requestRepaint,
    refresh: requestRepaint,
    button: (entry: WordEntry) => createReviewButton(deck, entry),
  };
}
