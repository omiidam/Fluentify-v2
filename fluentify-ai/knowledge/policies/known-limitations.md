# Known Limitations

These limitations are verified in the current repository. Do not present them as working features.

## Accounts and Services

- Email verification, forgot-password email delivery, and reset via email are not configured in the Node server (`not_configured` / `sent:false`).
- Online payments, checkout, market plans/packs, order handling, token purchases, billing renewal, refunds, and cancellation are not configured. `GET /me/market` returns empty plans/packs; `POST /me/market/order` returns `not_configured`. Upgrade requests are queued as an audit event only.
- Account deletion is not implemented in the learner UI/API.
- Notifications/reminders are in-app/API only. Push and email providers are not configured. The Account notifications page edits in-app preferences and IANA timezone; the Account general page can inspect, correct, add, and delete learner memory records.
- Admin MFA enrolment endpoint exists, but full learner MFA is not part of the learner app.

## Access and Quotas

- Adult free lesson access is limited by the server policy (defaults: first 2 vocabulary domains, first 2 grammar lessons per level, Travel listening topic, first reading strategy, first book lesson; BBC all locked for free). Counts can be changed by an admin; locked content intentionally returns only metadata.
- Chat daily allowance (5 free/25 Premium, reset 00:00 GMT+3:30) is counted and enforced by the server per signed-in user or guest device for messages sent through `/api/chat`. The client `Seed` meter mirrors the server count online and counts locally only when offline. Local chat commands that never reach `/api/chat` do not use the allowance.
- Local band switch in the account panel writes the local account record; server audience is derived from age on `/me` update, so local band and server audience can differ if only the local switch is used.
- The Kids experience bypasses adult lesson locks; there is no paid kids plan or kid subscription.
- Feature flags are enforced mainly at bootstrap/UI surfaces; content routes enforce subscription lesson policy, not every feature flag per request.

## Learning and Content

- The level check tests A1–C1 only (C2 is defined but not tested); speaking is unscored practice with 2 items; writing has 5 tasks with 4-point rubric each.
- The level check is designed as one-time placement (`oneTime: true`), not a repeatable exam.
- Study plan uses only the fixed registry of existing panels; it cannot add custom activities and cannot be manually added/removed, only reordered. AI refinement is best-effort and may remain pending/fail with local fallback.
- Writing has no standalone adult panel or course; writing is practiced inside Level check, weekly quiz, Grammar/Book exercises, chat, and kids sentence builder (`PARTIALLY_IMPLEMENTED`).
- Speaking has no standalone adult course; practice is via chat listen mode, Practice Say it/Dictation, level-check unscored tasks, and kids say-the-word (`PARTIALLY_IMPLEMENTED`).
- Books, Level check, Learning path, Practice drawer, and Weekly quiz are not available in Kids mode.
- Weekly quiz requires enough learned items this week (`MIN_ITEMS`) and its time window; it is opened only from Home and has no header tile.
- Mini stories, phrases, vocabulary, grammar, books, reading, listening, path, and kids content are static shipped JSON; there is no user upload, AI story generation in the adult panel, or custom curriculum builder.
- Some listening/reading/story items may not have audio/translation/questions for every line; availability varies by data.
- Speaking exercises in Books/lessons are skipped/not counted on devices with no speech recognizer, with a visible note.

## Progress, Sync and Data

- Most progress and preferences are stored in localStorage/IndexedDB on the device; clearing browser/app data loses local-only progress unless synced.
- Cloud sync is record-based via `/api/v1/sync` (up to 500 records per request; cursor-based polling), not live real-time sync; offline grace for server-authenticated sessions is 14 days.
- Mastery/review is local, not a server-side spaced-repetition scheduler; cross-device scheduling consistency depends on sync records.
- Parent report is a local, printable on-device report; there is no separate parent login or parent web dashboard.
- Admin audit logs are retained by default 365 days (`AUDIT_RETENTION_DAYS`, 0=keep forever); auth attempts 30 days.

## AI

- No streaming; non-streaming completion only. Response may use local rule-based fallback when gateways fail or are unconfigured.
- Chat history is not persisted server-side; it lives per device/browser.
- Default input budget 4,000 tokens, output 2,000 tokens (admin-configurable, output cap 32,000); history up to 8 turns after cleaning; message 2,000 chars; context 16,000 chars.
- Local tutor is rule-based and limited to shipped vocabulary/lexicon/phrase/grammar/listening/correction lookups.
- Level-check AI evaluation is asynchronous (up to 10 minutes) and depends on the gateway; if it fails, only local result/deterministic plan remain.
- Phase 2 RAG retrieves Knowledge Base documents for application questions. Phase 3 Agent tools read authenticated server-side/synced user data, search gated content, request approved navigation, and update the daily learning goal after explicit confirmation. Unsynced local progress, per-task tracking, subscription/password actions, web browsing, file/image input, and frontend integration for Phase 4 adaptive personalization are partially implemented.
- Agent tool requests use the existing gateway chain with a minimum 8,000-token input budget and at most 4 tool rounds by default (max 8); tool results are capped at 6,000 characters per message. Confirmations expire after 10 minutes by default and are single-use.
- AI keys stay server-side; default provider/fallback behavior depends on server env/admin configuration.

## Platform and Packaging

- Android is a Capacitor WebView; it needs the server for sign-in, sync, and AI chat. Speech recognition uses the bundled tinyasr English model on the device; it needs WebAssembly, Web Audio, microphone permission, and a WebView with `DecompressionStream`.
- The APK includes one English speech model (`en-ru-uk.tzf.gz`, about 32 MB gzip) plus bundled content, so app size stays large.
- The public root site, learner app `/app`, admin `/admin`, and API share one Express process/database.
- Dark theme is restricted to adults.

## Source References

- `server/api.js`, `server/content.js`, `server/lessons.js`, `server/ai.js`, `server/assessment.js`, `server/db.js`, `server/tutor.js`, `README.md`, `Readme.txt`
- `web/app/main-core.js`, `web/app/main-mid.js`, `web/app/main-late.js`
- `web/app/src/account/Auth.ts`, `web/app/src/level/Level.ts`, `web/app/src/home/studyPlan.ts`
- `web/app/kids-tools.js`, `web/app/kids-account.js`, `web/tinyasr/tinyasr.js`, `stt.json`, `server/chat-quota.js`
