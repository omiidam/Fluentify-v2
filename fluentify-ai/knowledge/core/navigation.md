# Navigation Reference

This reference uses the real header buttons, panel IDs, and UI hooks in `server/views/page.html` and the frontend scripts. In the app, opening a section replaces the chat transcript column with that section; `Esc` or the panel close button closes it. There is no multi-level page router; navigation is between the chat screen, the header section panels, and the Home dashboard.

## Entry Points

- **Learner web app:** `/app` (server-rendered shell).
- **Android app:** loads the bundled `index.html` from the same `www/` build.
- **Sign-in / account card:** appears as an overlay when no valid session exists; the `Fluenty` chat transcript is the default base screen.
- **Public website:** `/` (marketing site, not the learner app). **Admin:** `/admin` (separate, administrator-only).

## Adult Header Tiles (left to right in the header markup)

| Label | Button ID | Opens | Notes |
|---|---|---|---|
| `Home` | `hometoggle` | Adult Home dashboard (`hpanel` via `Home.open()`) | Always opens Home; shows study plan, goal, skills, progress, due review, weekly cards. |
| `Fluenty` | `chattoggle` | Chat transcript / closes open section | Base chat screen. |
| `Today` | `dtoggle` | Today's English (`dpanel`) | Word, expression, conversation of the day. |
| `Vocab` | `vtoggle` | Vocabulary (`vpanel`) | Adult vocabulary reader/discover UI. |
| `Grammar` | `gtoggle` | Grammar (`gpanel`) | Grammar shelf, lessons, practice, exam. |
| `Listen` | `ltoggle` | Listening (`lpanel`) | Conversation catalog and BBC Learning English. |
| `Say` | `ftoggle` | Everyday sentences (`fpanel`) | Phrase topics and phrase practice/playback. |
| `Reading` | `rdtoggle` | Reading strategies (`rdpanel`) | Reading lessons, passages, questions. |
| `Stories` | `stoggle` | Mini stories (`stpanel`) | Story library by level. |
| `Books` | `btoggle` | Books (`bpanel`) | Three course books with lessons. |
| `Analyze` | `ntoggle` | Sentence analyzer (`npanel`) | Grammar/sentence analysis. |
| `Level` | `lvltoggle` | Level check (`lvlpanel`) | One-time adaptive assessment; hidden/restricted for kids. |
| `Path` | `pathtoggle` | Learning path (`pathpanel`) | Hidden (`hidden`) until a level placement exists; not for kids. |
| `Account` | `actoggle` | Account (`acpanel`) | Profile, settings, daily goal, plan, progress, band switch. |

Additional adult destinations without a header tile:

- **Practice** — opened by the floating Practice button (`#prfab`) on the chat screen; unfolds a drawer of drills (`#prdrawer`). Full pages for Word partners, Register, Dictation, Say it, What slips.
- **Weekly quiz** — opened from a Home dashboard card (`wqpanel`), not from a header tile.
- **Chat actions** — in the chat header: mode switch `نوشتن` (write) / `شنیدن` (listen), clear conversation (`#chatclear`), sticker button in composer, message input, send button.

## Kids Header Tiles

Kids get the same shell with these differences:

| Label | Button ID | Opens | Notes |
|---|---|---|---|
| `Home` | `hometoggle` (kid branch) | My home (`kpanel`) | Kid home with stars, word of the day, continue card, tools. |
| `Fluenty` | `chattoggle` | Chat transcript | Shared chat shell. |
| `Review` | `rtoggle` | Kids review section (`rpanel` branch) | Five-word daily review is also a kid tool (`krpanel`). |
| `Today` | `dtoggle` | Today's English (`dpanel`) | Present in header markup. |
| `Vocab` | `vtoggle` | Vocabulary (`vpanel`) | Kid word themes (`Kids.vocab()`). |
| `Grammar` | `gtoggle` | Grammar (`gpanel`) | Kid mini grammar lessons (`Kids.grammar()`). |
| `Listen` | `ltoggle` | Listening (`lpanel`) | Kid short clips (`Kids.listening()`). |
| `Say` | `ftoggle` | Sentences (`fpanel`) | Kid phrases (`Kids.phrases()`). |
| `Reading` | `rdtoggle` | Reading (`rdpanel`) | Kid reading (`Kids.reading()`). |
| `Stories` | `stoggle` | Mini stories (`stpanel`) | Kid stories (`Kids.stories()`). |
| `Analyze` | `ntoggle` | Sentence analyzer (`npanel`) | Kid analysis view (`Kids.analyze()`). |
| `Account` | `actoggle` | Kids account (`acpanel`) | Kids account/profile. |
| `Quest` | `hqtoggle` | Hero Quest (`hqpanel`) | Kids-only game; guarded by `Experience.kids()`. |
| `Letters` | `wrqtoggle` | Word Quest (`wrqpanel`) | Kids-only game; guarded by `Experience.kids()`. |
| `Puzzle` | `cwtoggle` | Crossword (`cwpanel`) | Kids-only game; guarded by `Experience.kids()`. |
| `More` | `kidsmore` | Kids tools menu | Hidden by default; kids tools open from home/account. |

Not shown to kids: `Books`, `Level`, `Path`, and adult `Review`/Practice behavior. Kids reach daily review, sentence builder, say-the-word, story maker, and parent report from the kid home (`kpanel`) and the kids account area, not from header tiles.

## Common Navigation Behavior

- `Panels.set(panelId, true, hook)` is the single visibility controller for all section panels. Opening one closes any other open panel; closing returns to the chat or the adult Home dashboard.
- Header tiles carry `aria-expanded`; opening a panel sets the tile `.on` and marks the application shell with `.section`. Home sets `.home` for announcements.
- The open panel and its scroll positions are remembered in session/device memory. `PANEL_ON_OPEN` runs the panel loader when opened (`Level.mount`, `Path.open`, `Practice.open`, `Kids.home`, etc.).
- Escape closes the open panel; if no panel is open, it stops speech playback. In Android, back closes a panel before exiting.
- Typing navigation phrases in chat (for example "open grammar", "بخش شنیدن را باز کن") opens the matching panel through the `SECTIONS` keyword map without consuming a chat token. The map includes Vocabulary, Grammar, Sentence analyzer, Sentences, Listening, Books, Reading, Mini stories, Review, Level check, and Account.
- `Course`-related panels are accessed from Home, the Path lesson pages, or the panel buttons; there are no separate URL routes for individual panels.

## Access and Category Restrictions

- Adult header tiles marked `data-cloud-feature` are gated by feature flags/cloud entitlement in the adult UI; lesson contents also have free/premium gates (`feature-availability.md`, `access-control.md`).
- `Path` tile is hidden until a level result exists.
- Kids-only game panels refuse to open for adults through their hooks (`if (Experience.kids())`), and Practice refuses to open for kids.
- `Level` mounts only for adults; kids do not have a level check.
- `Books` panel content is adult only in practice (`if (!Experience.kids()) Books.load()`).
- Admin navigation is separate at `/admin` and is not available inside the learner shell.

## Source References

- `server/views/page.html` (header `nav.tools`, panel markup, chat controls, practice drawer)
- `web/app/main-mid.js` (panel wiring, `PANEL_ON_OPEN`, `Panels`, `togglePanel`, home/chat click handlers)
- `web/app/main-late.js` (`SECTIONS` chat-name navigation, escape/back)
- `web/app/main-core.js` (panel helpers, chat controls)
- `web/app/src/account/Experience.ts` (Kids/Adults branches)
