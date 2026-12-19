/* ---- mounting the grammar panel into the page --------------------------
 * One root, one owner. React is handed the whole panel inside #gbody: the
 * shelf, the lesson, the drill and the dashboard are one tree over one store,
 * so a repaint can never leave them describing different lessons.
 *
 * The header search is the one control that is not React's. #gsearch is
 * static page markup inside #gpanel, and Panels.ensureShell moves it into the
 * header row - the same arrangement as Vocabulary's #vsearch. It cannot be
 * drawn by the root, because the shell only moves a .psearch that is a direct
 * child of the panel (one drawn inside #gbody would never be found), and the
 * header row hides itself when there is none. So the field stays outside the
 * root, typed into the store below; the count and the empty line are
 * search.tsx's, inside.
 *
 * Panels.ensureShell still owns the <h3>, exactly as it does for Review and
 * Today. The old Python shelf hid this field while a lesson was open
 * (hideShelf) and showed it again on the shelf; the sync below does the
 * same, driven by the route, so the magnifier never sits over a drill.
 *
 * The rest of the page still reaches Grammar through the bridge below
 * (window.Grammar / window.loadGrammar): the chat chip, a story's grammar
 * note, Home, and the boot's section list. Every one of them lands on the
 * same store. The offline bot's practice flag is read live, so an exam the
 * bot unlocked opens here too.
 */
import { createRoot, type Root } from 'react-dom/client';
import type { GrammarSearchPort } from './types';
import { GrammarPanel, type GrammarRoute } from './GrammarPanel';
import { GrammarBook } from './store';
import type { GrammarPorts, GrammarStorage, GrammarTopic } from './types';

function browserStorage(): GrammarStorage {
  return {
    read: () => {
      try { return window.localStorage.getItem('fluentify.grammar.v1'); }
      catch { return null; }
    },
    write: (value) => {
      try { window.localStorage.setItem('fluentify.grammar.v1', value); }
      catch { /* private mode: the panel still works for this session */ }
    },
  };
}

export interface GrammarApi {
  open(topic: GrammarTopic): boolean;
  openFor(id: string | null | undefined, phrase: string | null | undefined): boolean;
  openById(id: string): boolean;
  reference(id: string): Promise<boolean>;
  refresh(): void;
  load(): Promise<void>;
  list(): ReturnType<GrammarBook['shelfRows']>;
  done(id: string): boolean;
  count(topic: GrammarTopic): number;
  forStructure(id: string | null | undefined, phrase: string | null | undefined): GrammarTopic | null;
  remember(topic: GrammarTopic): GrammarTopic;
  start(topic: GrammarTopic, stage: 'practice' | 'quick' | 'exam'): void;
  goShelf(): void;
  dashboard(): void;
}

export function mountGrammar(
  doc: Document,
  win: Window,
  ports: GrammarPorts,
  searchPort: GrammarSearchPort,
): GrammarApi {
  const host = doc.getElementById('gbody');
  if (!host) throw new Error('AdultsUI: #gbody is missing from the page');

  const book = new GrammarBook(browserStorage(), ports);

  let route: GrammarRoute = { kind: 'shelf' };
  let root: Root | null = null;

  /* The field's visibility follows the route, as hideShelf() and goShelf()
     drove it when the shelf was the page's: shown on the shelf, hidden over a
     lesson, a drill and a result - the magnifier must not sit over a
     question. A child never sees it either (body.kids .psearch is display:
     none in the stylesheet), and isKids() here agrees.
     The field is the page's own DOM, so React cannot be counting on it:
     moving it between the panel and the header row (ensureShell) re-parents
     it under the root while the app sits over it, and every render after
     that fails to remove its own count and throws - which is why the count
     is drawn only on the shelf, where the route that hides it never needs
     it unmounted in a hurry, and why the field's own open state is pushed
     onto the .psearch box rather than the input, which the shell moves. */
  const searchField = searchPort.ensure();
  /* The .psearch box, not the input inside it: ensureShell moves the box
     into the header row (and it is what the .ptools CSS sizes), so the box
     is the node whose hiding hides the magnifier; hiding only the input
     would leave the circle standing over a lesson. Output boxes must not be
     attached here: searchField IS the page's input, and ensureShell adopts
     .psearch by moving the whole box, so hiding the input (which it carries
     with it) is the only way the whole pill goes. */
  const searchBox = searchField?.parentElement ?? null;
  const syncSearch = () => {
    if (!searchField || !searchBox) return;
    const show = route.kind === 'shelf' && !book.isKids();
    searchBox.hidden = !show;
    searchField.hidden = !show;
    const hostEl = searchPort.countHost();
    if (hostEl) hostEl.hidden = !show;
  };

  const paint = () => {
    if (!root) {
      host.replaceChildren();
      root = createRoot(host);
    }
    root.render(
      <GrammarPanel
        book={book}
        route={route}
        setRoute={(r) => { route = r; syncSearch(); paint(); }}
      />,
    );
    syncSearch();
  };

  const loadTopics = async (): Promise<GrammarTopic[]> => {
    const topics = await ports.topics();
    book.loadTopics(topics);
    return topics;
  };

  let loadPromise: Promise<GrammarTopic[]> | null = null;
  const ensureLoaded = async (): Promise<GrammarTopic[]> => {
    if (book.topicList().length) return book.topicList();
    loadPromise ??= loadTopics().catch((e) => { loadPromise = null; throw e; });
    return loadPromise;
  };

  const api: GrammarApi = {
    open(topic) {
      if (!topic) return false;
      if (topic.locked && !book.isKids()) { try { window.Premium?.open('grammar'); } catch { /* stays shut */ } return false; }
      if (book.isKids()) {
        ports.sendToChat(topic.query_en || topic.title_en);
        return true;
      }
      route = { kind: 'lesson', topic };
      ports.openPanel();
      paint();
      return true;
    },
    openFor(id, phrase) {
      if (book.isKids()) return false;
      const topic = book.forStructure(id, phrase);
      if (!topic) return false;
      if (topic.locked) { try { window.Premium?.open('grammar'); } catch { /* stays shut */ } return false; }
      route = { kind: 'lesson', topic };
      ports.openPanel();
      paint();
      return true;
    },
    openById(id) {
      const topic = book.find(id);
      if (!topic) return false;
      if (topic.locked && !book.isKids()) { try { window.Premium?.open('grammar'); } catch { /* stays shut */ } return false; }
      route = { kind: 'lesson', topic };
      ports.openPanel();
      paint();
      return true;
    },
    async reference(id) {
      const key = String(id ?? '');
      if (!key) return false;
      if (!book.has(key)) {
        try { await ensureLoaded(); } catch { return false; }
      }
      const topic = book.find(key);
      if (!topic) return false;
      if (topic.locked && !book.isKids()) { try { window.Premium?.open('grammar'); } catch { /* stays shut */ } return false; }
      route = { kind: 'lesson', topic };
      ports.openPanel();
      paint();
      return true;
    },
    refresh() { paint(); },
    async load() {
      /* The shelf is read once per session: later opens repaint, no refetch. */
      try { await ensureLoaded(); } catch { /* panel stays empty offline */ }
      paint();
    },
    list() { return book.shelfRows(); },
    done(id) { return book.done(id); },
    count(topic) { return book.count(topic); },
    forStructure(id, phrase) { return book.forStructure(id, phrase); },
    remember(topic) { return book.remember(topic); },
    start(topic, stage) {
      if (book.isKids()) {
        ports.sendToChat(
          stage === 'exam'
            ? topic.exam_en || topic.title_en + ' exam'
            : topic.practice_en || topic.title_en + ' exercises',
        );
        return;
      }
      const list = book.stageList(topic, stage);
      if (!list.length) return;
      route = { kind: 'drill', topic, stage, list, run: Date.now() };
      ports.openPanel();
      paint();
    },
    goShelf() {
      route = { kind: 'shelf' };
      paint();
    },
    dashboard() { paint(); },
  };

  (win as unknown as { Grammar: GrammarApi }).Grammar = api;
  (win as unknown as { loadGrammar: () => Promise<void> }).loadGrammar = api.load;

  /* A child tap inside the drill buttons arrives as this event; the page's
     kids layer answers it through its chat door, as it always has. */
  doc.addEventListener('fluentify:grammar-kids', ((ev: Event) => {
    const detail = (ev as CustomEvent<string>).detail;
    if (typeof detail === 'string' && detail) ports.sendToChat(detail);
  }) as EventListener);

  /* The field writes into the store; the shelf repaints off it, and the
     typed text is the store's, so leaving for a lesson and coming back keeps
     the words (hideShelf hid the box, it never cleared it). Adopted once,
     here, but ensure() is safe to call again: Panels.addSearch adopts any
     .psearch it finds into the header row and wires the magnifier once. */
  if (searchField) {
    searchField.value = book.search();
    searchField.addEventListener('input', () => book.setSearch(searchField.value));
  }

  paint();
  return api;
}
