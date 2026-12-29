# User Categories

## Verified Categories

Fluentify has two learner audiences:

1. **Kids** — age under 15.
2. **Adults** — age 15 and older.

The boundary is implemented in several places:

- On server registration (`POST /api/v1/auth/register`), `age < 15` sets `users.audience = 'kids'`, otherwise `'adult'`.
- On profile update (`PATCH /api/v1/me`), `age < 15` recalculates `audience` the same way.
- On the frontend (`web/app/src/account/Experience.ts`), `KIDS_UNDER = 15`; account age cleanly parsed as a whole number 0–120 maps to band `kids` when `age < 15`, otherwise `adults`.
- The frontend account record uses band `'kids'` or `'adults'`; older accounts without an age receive a one-time age gate that asks for age and stores the band.

## Age Tiers Inside Kids Mode

Kids have one presentation tier derived from the account age:

- `young`: age under 8.
- `mid`: age 8–11 (and default when age is missing).
- `older`: age 12–14.

The tier changes the kid greeting/presentation style only. It does not change the learner's English level, path, or progress.

## How the Experience Is Selected

- The server page renderer sets `window.__FF_BAND` from the request/account context. When it is `kids`, the page loads `kids-account.js`; otherwise it loads `adults.js`.
- On boot, `Experience.paint()` toggles the `kids` class on `body`, sets `data-experience` to `kids`, `adults`, or `none`, and dispatches a `fluentify:experience` event.
- Kids mode calls the kids layer enable/repaint functions; leaving kids mode calls its off function.
- Switching band writes the band field on the local account record, then repaints or reloads. Kids and Adults share the same underlying account, words, level, and progress; nothing is copied or reset.
- The frontend can switch the band from the account panel. The localStorage account band is local, while the server stores `audience` from age; when signing in online, the account record from the server includes `audience` and age.

## UI and Navigation Differences

- **Header labels:** adults see `Home` (adult dashboard), `Fluenty`, `Today`, `Vocab`, `Grammar`, `Listen`, `Say`, `Reading`, `Stories`, `Books`, `Analyze`, `Level`, `Path` (after placement), `Account`. Kids see `Home` (kid home), `Review`, `Today`, `Vocab`, `Grammar`, `Listen`, `Say`, `Reading`, `Stories`, `Analyze`, `Account`, plus `Quest`, `Letters`, and `Puzzle` game tiles. Shared panels still use the same labels where present (e.g. `Vocab`, `Grammar`).
- **Home:** adults get the dashboard (`hpanel`/Home module) with plan, progress, goals, due review, and weekly cards. Kids get `kpanel` ("My home") with stars, word of the day, continue card, tools, and games.
- **Kids tools:** kids reach daily review, sentence builder, say-the-word, story maker, and parent report from the kid home and the kids account area; adults do not have these panels.
- **Adult-only sections:** `Level` (level check), `Path` (learning path), `Books`, and the adult `Review` deck and `Practice` drills are not available to kids. `lvlpanel` mounts only when `!Experience.kids()`; `pathpanel` opens only for non-kids; `pathtoggle` is hidden until a level placement exists. Practice refuses to open and returns early when `body.classList.contains('kids')`.
- **Kids-only sections:** Hero Quest, Word Quest, Crossword, and the kids tools are guarded by `Experience.kids()` / `adults never reach this panel`.
- **Account:** both have an account panel; kids account UI is provided by `kids-account.js` and the shared account components, and the kids/adults band switch is available from the account area.

## Feature and Access Differences

- **Lesson locks:** `lessonPlan(section)` in `main-core.js` returns all lessons open when `document.body.classList.contains('kids')`, before checking Premium or policy. Therefore the adult free/premium lesson gates for vocabulary, grammar, listening, BBC, reading, and books do not restrict kids.
- **Chat and core panels:** both experiences use the same chat/panel shell and content files; kids content comes from `kids.json` for kid home, words, grammar, stories, reading, listening, phrases, and chat wrapper text.
- **Theme:** dark theme is restricted to adults; in kids mode the theme selection stays light (`kidsOnly()` prevents dark).
- **Age-based restrictions:** no other age-specific restrictions are implemented beyond the band, tier, section visibility, and lesson-policy bypass described above.

## Source References

- `server/api.js` (`/auth/register`, `/me`)
- `server/views/page.html` (script bundle selection)
- `web/app/src/account/Experience.ts`
- `web/app/main-core.js` (`lessonPlan`)
- `web/app/main-mid.js` (`PANEL_ON_OPEN`, panel wiring, kids layer, Practice)
- `web/app/main-late.js` (`SECTIONS`)
- `web/app/kids-tools.js`, `web/app/kids-account.js`
