# Terminology

This glossary uses the names found in the code and the learner UI.

- **Fluentify** — the application and brand.
- **Fluenty** — the AI chat assistant inside Fluentify; also the chat header name (`Fluenty`).
- **Kids / Adults** — the two audience bands. Age under 15 is `kids`; 15+ is `adults` (server stores `adult`/`kids`).
- **Band** — a CEFR level identifier. Internal bands are `PRE` (Pre-A1), `A1`, `A2`, `B1`, `B2`, `C1`, `C2`.
- **Placement / Level check** — the one-time adaptive assessment (`lvlpanel`, `Level` module). It produces an overall band and skill bands.
- **Sitting** — a saved level-assessment record in `assessment_sittings` with result, answers, writing, evaluation, and study plan.
- **CEFR** — Common European Framework of Reference for Languages. Fluentify implements Pre-A1 through C2 in its definitions and path, and tests A1–C1 in the level check.
- **Study plan** — the personalized sequence of sections shown on the adult Home dashboard, built from the level result or a fallback state, and optionally refined by the server AI planner.
- **Learning path** — the seven-level course (`path.json`, `pathpanel`) with units, lessons, exercises, and exams.
- **Panel** — a full-column section opened from the header or by name (for example `Vocabulary` is `vpanel`).
- **Home** — the adult landing dashboard (`hpanel`, `Home` module). Kids have **My home** (`kpanel`).
- **Today's English** — the day's word, expression, and conversation (`dpanel`), selected deterministically from the local date.
- **Review** — the saved-word/repeated-mistake review list and mastery ledger (`rpanel`, adult `Review`; kids have daily five-word review).
- **Weekly quiz** — a weekly review quiz built from items learned that week (`wqpanel`, `Weekly`/`WeeklyQuiz`).
- **Practice** — the adult drill drawer (`#prdrawer`): Word partners, Register, Dictation, Say it, What slips.
- **Seed / chat allowance** — the daily chat message quota: 5 per day for free, 25 per day for Premium, reset at 00:00 GMT+3:30. Online, `/api/chat` counts and enforces it per signed-in user or guest device; offline, the header seed meter (`Seed`) counts locally.
- **Entitlement** — the learner's plan and access rights returned by `/api/v1/me/entitlement`: plan, premium flag, audience, section access modes, free count, chat allowance, listening flag.
- **Lesson access policy** — server setting for six sections (`vocabulary`, `grammar`, `listening`, `bbc`, `reading`, `books`) with modes `open`, `limited`, or `premium`, plus `free_open_per_group` (default 2).
- **Free / Premium** — subscription plan values. Any non-`free` plan with status `active` or `trialing` is treated as Premium.
- **Feature flag** — server-side toggle (`feature_flags` table) filtered by platform and audience; bootstrap returns the effective map.
- **Tinyasr** — the offline speech-to-text engine bundled in the app, with one English model. It handles dictation and listening input in the Fluenty section for the web app and both adult and kids bands.
- **Lexicon** — the local dictionary shards under `lexicon/` used by the chat dictionary and word lookup (about 70k headwords in the shipped shards).
- **Glossary / vocabulary domains** — the adult vocabulary catalog (`glossary.json` domains) organized into groups.
- **Mastery** — the local ledger of known words, mistakes, review items, streaks, and mastered counts.
- **Sync records** — per-user progress records stored in `sync_records` and exchanged through `/api/v1/sync`.
- **Role-play** — a guided chat scenario (job interview, restaurant, hotel check-in, shop, workplace meeting, making a friend) that changes the AI tutor's role.
- **AI gateway** — the server-side OpenAI-compatible provider chain: IranRouter primary (DeepSeek model), ArvanCloud fallback, then the local tutor.

## Source References

- `server/config.js`, `server/db.js`, `server/api.js`, `server/lessons.js`, `server/ai.js`, `server/assessment.js`
- `web/app/src/account/Experience.ts`, `web/app/src/home/studyPlan.ts`, `web/app/src/level/Level.ts`
- `web/app/main-core.js`, `web/app/main-mid.js`, `web/app/main-late.js`, `web/premium.js`
