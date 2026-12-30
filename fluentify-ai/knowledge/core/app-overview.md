# Application Overview

## What Fluentify Is

Fluentify is a bilingual English-learning application for Persian speakers. It combines graded learning content, a one-time adaptive English level check, a personalized study plan, daily practice, review tools, games for children, and an AI tutor named **Fluenty**. The interface uses English and Persian labels together.

The learner app is served at `/app`. A public marketing site is served at `/`, and an administration panel at `/admin`. The same application files are packaged into an offline-capable Android app with Capacitor.

## Main User Experiences

- **Adults (15 years and older):** the full study app with a home dashboard, chat, level check, study plan, learning path, vocabulary, grammar, listening, reading, stories, books, sentences, sentence analyzer, review, practice drills, weekly quiz, account, and progress tools.
- **Kids (under 15):** a child-oriented version of the same application with a kid home, themed words, mini grammar, short reading and listening, stories, games, a five-word daily review, sentence builder, speaking practice, story maker, and a parent progress report. Kids bypass the adult lesson locks.
- **Children have three presentation tiers:** under 8 (`young`), 8–11 (`mid`), and 12–14 (`older`). The tier changes presentation only, not the learner's level.

## Core Learning Systems

- **CEFR and level system:** Pre-A1, A1, A2, B1, B2, C1, C2 are defined. The level check tests A1–C1 adaptively across grammar, vocabulary, reading, listening, interaction, mediation, and writing. Speaking is practiced but not scored.
- **Study plan:** the adult Home dashboard shows a personalized plan built from the level result and the app's fixed section list. It can be refined by the AI, reordered by the learner, and restored to evidence order.
- **Learning path:** a seven-level course from Pre-A1 to C2 with units, lessons, exercises, and a final exam for each level. It is available to adults after placement.
- **Daily goal:** 5, 10, 15, 30, or 60 minutes per day, stored locally and shown on Home and in Account.
- **Review:** saved words and repeated mistakes are tracked in a local mastery ledger and shown as due items; a weekly quiz uses items learned in the week.

## AI Tutor

The chat panel is **Fluenty**. It sends requests to the server, which tries the configured AI gateway chain: IranRouter (primary, DeepSeek model) then ArvanCloud (fallback). If both fail or are unavailable, the local rule-based tutor answers. Chat feedback can be marked wrong or unclear. The browser keeps conversation history locally; the server does not store chat conversations.

## Content and Data

Content is shipped as JSON files in the repository (vocabulary glossary and lexicon dictionary shards, grammar topics, listening catalog and BBC catalog, reading strategies, stories, books, phrases, daily English, path courses, kids content, games, and level test). Learner progress is stored mainly in the browser/device (`localStorage`) and can be synchronized to the server's SQLite database after sign-in. The database also stores accounts, sessions, subscriptions, assessment sittings, feature flags, announcements, releases, content packages, audit logs, chat feedback, and daily chat usage.

## Platforms and Access

- **Web app:** `/app`, works with a server for sign-in, sync, AI chat, and some content routes.
- **Android app:** built from the same `www/` files with Capacitor. It opens offline with bundled content and the English speech model. It needs the server for sign-in, sync, and AI gateway chat. Speech recognition uses tinyasr with one English model (`en-ru-uk.tzf.gz`) in the web app and both adult and kids Android bands.
- **Admin panel:** `/admin`, administrator-only; not part of the learner knowledge scope except where admin settings change learner behavior.

## Implementation Status

The core application is implemented. Features with gaps are marked `PARTIALLY_IMPLEMENTED` in their own documents. Payments and email delivery are not configured in this Node.js edition.

## Sources

- `server/app.js`, `server/page.js`, `server/content.js`, `server/api.js`
- `server/views/page.html`, `web/app/main-core.js`, `web/app/main-mid.js`, `web/app/main-late.js`
- `web/app/src/`, `README.md`, `Readme.txt`
