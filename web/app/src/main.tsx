/* ---- the Adults interface, in TypeScript ------------------------------
 * Entry point of web/app, bundled by tools/build_app.py into web/app/adults.js
 * and inlined by the page at the /*__ADULTS_UI__*\/ marker. It runs after the
 * body and after the page's own modules, which is why the bridge to the
 * ledger, the dictionary and the speech engine can be resolved at mount time.
 *
 * Sections move here one at a time, each owning its panel outright. Review
 * (deck, panel and the mastery ledger every section shares), Vocabulary,
 * Today and Grammar have moved; the rest are still the page's until they
 * move, and no route is drawn by both.
 */
import { mountReview } from './review/mount';
import { mountVocab } from './vocab/mount';
import { setVocabPorts } from './vocab/ports';
import { mountToday } from './today/mount';
import { setTodayPorts } from './today/ports';
import { mountGrammar } from './grammar/mount';
import { mountReading } from './reading/mount';
import { mountHome } from './home/mount';
import { mountLevel } from './level/mount';
import { mountAccount } from './account/mount';

export const VERSION = '1.1.0';

const review = mountReview(document, window);

/* The ledger is this app's now (review/mount.tsx installs it as
   window.Mastery). Hand the same object to Vocab, whose port used to carry
   the page's copy, so there is still exactly one schedule. */
const masteryApi = window.Mastery;
if (masteryApi && window.FluentifyPorts?.vocab) {
  window.FluentifyPorts.vocab.mastery = masteryApi;
}

/* The panel is the page's until its port is handed over. Without it the
   bundle still runs the review deck, and the vocabulary tile opens the panel
   the old code left behind (nothing) rather than a page with no data. */
const handed = window.FluentifyPorts?.vocab;
if (handed) setVocabPorts(handed);
const vocab = handed ? mountVocab(document, window) : null;

/* Today's English owns its panel outright: the catalog, the record and the
   calendar are the page's, and they arrive through one typed port. */
const todayPorts = window.FluentifyPorts?.today;
if (todayPorts) setTodayPorts(todayPorts);
const today = todayPorts ? mountToday(document, window) : null;

/* Grammar owns its panel and its lesson record outright. The page's doors -
   opening the panel, the chat line a child sends, the offline bot's flag -
   arrive through its ports; window.Grammar / window.loadGrammar are the
   bridge the chat chip, stories and Home already call. */
const grammarPorts = window.FluentifyPorts?.grammar;
const grammarSearch = (window as unknown as {
  FluentifyGrammarSearch?: import('./grammar/types').GrammarSearchPort;
}).FluentifyGrammarSearch;
const grammar = grammarPorts && grammarSearch
  ? mountGrammar(document, window, grammarPorts, grammarSearch)
  : null;

/* Reading owns its three panels outright: the strategies shelf, the mini
   stories and the book shelf share one shelf card and are the page's
   markup, and the JSON door, panel switcher, search wiring, speech and
   kids flag arrive through one typed port. window.Reading / Stories /
   Books are the bridges the panel hooks, Home and the level check
   already call. */
const readingPorts = window.FluentifyPorts?.reading;
const reading = readingPorts ? mountReading(window, readingPorts) : null;

/* The level check owns its panel outright: the one-time placement paper,
   its adaptive route and its report are the page's markup, and the bank
   reader, speech, shelf, ledger, device key, path sync, panel switcher,
   certificate sheet, account name and error log arrive through one typed
   port. window.Level is the bridge Home's start check, the badge paint and
   the tile hook already call. Mounted before Home, which reads it. */
const levelPorts = window.FluentifyPorts?.level;
const level = levelPorts ? mountLevel(window, levelPorts) : null;

/* Home owns the adults landing panel and the study-plan card outright: the
   dashboard, its goal, its plan overlay and the plan engine are the page's
   markup, and every record it reads arrives through one typed port.
   window.Home / window.StudyPlan are the bridges the toggles, the panel
   close fallback and the auth gate already call. Mounted last, because Home
   reads Grammar, Stories and Today at paint time. */
/* The account section owns the gate, the account panel, the band switch and
   the certificate sheet outright: every record, the session clock and the
   password rules are the page's own, and the page's other modules arrive
   through one typed port. window.Auth / window.Experience / window.Cert are
   the bridges the page's own modules already call. Mounted before Home,
   which steps behind the gate and reads the band. */
const accountPorts = window.FluentifyPorts?.account;
const account = accountPorts ? mountAccount(window, accountPorts) : null;

const homePorts = window.FluentifyPorts?.home;
const home = homePorts
  ? mountHome(window, homePorts, () => window.Mastery)
  : null;

window.AdultsUI = { review, vocab: vocab ?? undefined, today: today ?? undefined, grammar: grammar ?? undefined, reading: reading ?? undefined, home: home ?? undefined, level: level ?? undefined, account: account ?? undefined, version: VERSION };
