# Application Architecture

## Summary

Fluentify is a Node.js/Express application that serves its frontend, API, admin panel, and marketing site from one process. Storage is SQLite through `better-sqlite3`. The frontend is mostly plain JavaScript bundled by `scripts/build-www.js` into `www/` for the web server and the Android WebView.

## Backend

- **Entry point:** `server/app.js` starts Express, serves static assets and the learner page, mounts `/api/v1`, and passes `/api/<name>` content requests to `server/content.js`.
- **Process supervisor:** `server/index.js` restarts the app cleanly after a Git pull or release change.
- **Configuration:** `server/config.js` loads `.env` and sets port, host, DB path, app version, cookie names, token lifetimes, and seeded account data. Secrets are read from environment variables and are never placed in the browser.
- **API router:** `server/api.js` contains auth, learner account, bootstrap, content manifest, sync, assessment sitting, study plan, market/upgrade request, and admin endpoints under `/api/v1`.
- **Content routes:** `server/content.js` serves `/api/*` JSON content such as `/api/vocabulary`, `/api/grammar`, `/api/listening`, `/api/bbc`, `/api/reading`, `/api/books`, `/api/stories`, `/api/daily`, `/api/kids`, `/api/level_test`, `/api/path`, and `/api/chat`. It also applies free/premium content gating.
- **AI gateway:** `server/ai.js` wraps an OpenAI-compatible chat-completions client around the IranRouter primary gateway and ArvanCloud fallback, and appends learner context to the system prompt.
- **RAG:** `server/rag.js` and `server/rag/` ingest the Fluentify Knowledge Base into SQLite (`knowledge_documents`, `knowledge_chunks`, `knowledge_collections`, `knowledge_fts`), embed chunks with multilingual `baai/bge-m3`, run hybrid vector + FTS5 retrieval, filter results, and build bounded context for application questions. `scripts/rag-ingest.js` and `scripts/eval-rag.js` provide ingestion and evaluation; admin routes manage ingestion/search/status.
- **AI Agent:** `server/agent/` orchestrates Phase 3 intents, sends tool definitions/results through the existing `server/ai.js` gateway chain, executes validated/authorized tools (`server/agent/tools/`), stores pending confirmations and structured tool logs in SQLite (`agent_confirmations`, `agent_tool_logs`), and returns frontend `actions` handled by `web/app/main-core.js`. `POST /api/v1/agent/confirm` approves or cancels one exact pending write.
- **Local tutor:** `server/tutor.js` answers vocabulary, grammar, phrase, listening, and correction questions from repository JSON files and `lexicon/` when the gateway is unavailable.
- **Assessment:** `server/assessment.js` stores level-check sittings, builds the evaluation prompt, parses the AI JSON, builds a study plan, and supports admin retry.
- **Auth:** `server/auth.js` hashes passwords with scrypt, issues hashed access and refresh sessions, rotates refresh tokens, lists devices, and revokes sessions.
- **Content policy:** `server/lessons.js` stores the lesson access policy: sections `vocabulary`, `grammar`, `listening`, `bbc`, `reading`, `books`; modes `open`, `limited`, `premium`; and the free count.
- **Dictionary:** `server/dictionary.js` reads vocabulary and dictionary shards for chat word queries.
- **Webhooks/releases:** `server/webhooks.js` publishes audit events when Svix is configured; `server/release.js` reads `release.json` and publishes Android/web releases.

## Frontend

- **Shell:** `server/page.js` renders `server/views/page.html` and injects configuration, CSS, minified JS, and the adult or kids account bundle depending on the computed band (`window.__FF_BAND`).
- **Core script:** `web/app/main-core.js` contains content caching, premium gating helpers, local tutor, scroll memory, chat message rendering, speech synthesis, spell checking, daily message seed/quota display, and helper dialogs.
- **Main script:** `web/app/main-mid.js` is the large application layer: panel shell, STT/tinyasr integration, player, vocabulary/grammar/reading/listening UI bridges, panel hooks, kids layer, practice drills, weekly quiz, path, today's English, conversations, account wiring, and experience bridges.
- **Late script:** `web/app/main-late.js` adds review interactions, panel search, keyboard handling, clear chat, and panel-name navigation.
- **TypeScript modules:** `web/app/src/` holds the typed modules for account/auth (`account/`), grammar (`grammar/`), home and study plan (`home/`), level check (`level/`), reading/books/stories (`reading/`), review (`review/`), today's English (`today/`), and vocabulary (`vocab/`). They are built into `web/app/adults.js` and served/inlined.
- **Kids tools:** `web/app/kids-tools.js` implements daily review, sentence builder, say-the-word, story maker, and parent report.
- **Kids account:** `web/app/kids-account.js` provides the kids account behavior.
- **Cloud and premium:** `web/cloud/cloud.js` handles sign-in, bootstrap, sync, and cloud calls; `web/premium.js` paints locks, entitlement, token display, and the market sheet.
- **Build:** `scripts/build-www.js` builds `www/`; `scripts/minify.js` builds `web/min/`; Capacitor packages `www/` into the Android app.

## Authentication and Authorization

- Learner endpoints use Bearer access tokens (1-hour lifetime) and refresh tokens/cookies (30-day lifetime). Refresh tokens rotate. Login is rate-limited by identifier/IP. Passwords require at least 8 characters with upper and lower case, a digit, and one of `@#$%!`; usernames are 3–32 characters; age is 0–120.
- `requireUser` protects personal endpoints; content premium status is determined from the Bearer token or `x-fluentify-access` header and the `subscriptions` table.
- Admin routes use a separate admin session and admin table; they are not part of the learner UI.
- The frontend also supports a device-local account (PBKDF2 password hash, 7-day sliding session) and an optional server account; the server is authoritative when online.

## Database Schema (SQLite)

Tables: `schema_migrations`, `users`, `admins`, `sessions`, `subscriptions`, `settings`, `config_versions`, `feature_flags`, `announcements`, `releases`, `content_packages`, `sync_records`, `assessment_sittings`, `ai_settings`, `chat_usage`, `chat_feedback`, `auth_attempts`, `audit_logs`, `knowledge_collections`, `knowledge_documents`, `knowledge_chunks`, `knowledge_fts` (FTS5).

Important stored learner records: user account and audience; subscription plan/status; sync records for device progress; assessment sitting with result, answers, writing, evaluation, and study plan JSON; AI gateway settings (server-side only); chat feedback rows.

## Navigation Architecture

The learner page has one chat transcript at its base. The header `nav.tools` opens full-column section panels (`.panel.open`) while hiding the transcript and composer. Panels are a single open-at-a-time shell. Navigation labels differ for Kids and Adults; see `navigation.md`.

## Environment and Configuration

`.env` (git-ignored) and environment variables configure the server port/host, database path, sign-in key, AI base URL/model/key, ArvanCloud fallback, AI model/timeout, embedding provider (`EMBEDDING_*`, default `baai/bge-m3`), RAG retrieval limits, Agent limits/confirmation expiry (`AGENT_*`), audit retention, and Svix webhook key. The admin panel controls saved AI settings, feature flags, lesson access policy, announcements, releases, content packages, admins, and audit logs.

## Existing Documentation

`README.md` and `Readme.txt` describe running the server, accounts, layout, website, Android builds, updates, assets, AI gateway, chat dictionary, server discovery, data, and Svix webhooks. The AI gateway description reflects the provider chain. This Knowledge Base supersedes them only for AI grounding; they remain operational docs.

## Source References

- `server/app.js`, `server/index.js`, `server/config.js`, `server/api.js`, `server/content.js`, `server/auth.js`, `server/lessons.js`, `server/page.js`, `server/ai.js`, `server/assessment.js`, `server/tutor.js`, `server/db.js`
- `scripts/build-www.js`, `scripts/minify.js`, `web/app/`, `web/cloud/`, `web/premium.js`, `android/`
