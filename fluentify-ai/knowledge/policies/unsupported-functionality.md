# Unsupported and Not-Implemented Functionality

The assistant must not claim any item here is available. If the code has a limited placeholder, the status is stated.

## Verified Not Implemented / Not Configured

- **Payments and checkout:** `POST /api/v1/me/market/order` returns `400 not_configured`; `GET /me/market` returns `{plans: [], packs: []}`; order status returns 404; token purchases have no backend. Upgrade requests only queue an audit event.
- **Email delivery:** `/auth/password/forgot` returns `sent:false` with a note that email delivery is not configured; `/auth/password/reset` and `/auth/verify-email` throw `not_configured`.
- **Account deletion:** no learner UI/API for deleting the account.
- **Push and email notifications:** only in-app/API proactive delivery is implemented; push and email providers are not configured. In-app preferences, quiet hours, and timezone are editable in the Account panel.
- **Dedicated adult Writing course/panel:** no standalone Writing panel; writing exists inside Level check, Weekly quiz, exercises, chat, and kids tools.
- **Dedicated adult Speaking course:** no standalone Speaking panel/course; speaking exists via chat listen mode, Practice Say it/Dictation, level-check unscored practice, and kids say-the-word. Speaking is not scored.
- **C2 assessment:** the level check tests A1–C1 only, even though the path defines C2 and AI level guidance includes C2.
- **Kids access to adult sections:** no Level check, Learning path, Books, Practice drawer, Weekly quiz, or adult Review deck for kids. Kids content is a smaller separate set.
- **Teacher/parent web dashboard:** no online teacher panel or separate parent account; only the local parent report and admin panel exist.
- **Social/community features:** no friends, chat between users, forums, leaderboards, or public profiles.
- **Uploads:** no user file, image, or audio upload; speech recognition is input only and recordings are not stored by the app.
- **Custom content creation:** no user-created courses, stories, or vocabulary lists; content is static shipped JSON.
- **Payments/free-trial billing:** subscription statuses include `trialing` in the schema, but no trial/billing flow exists in the app.
- **Unsupported Agent operations:** the Phase 3 Agent has read tools for the authenticated user's profile, level, progress, today tasks, weekly progress, study plan, subscription, available features, and gated learning content, plus approved panel navigation and confirmed daily-goal updates. Subscription changes, password/account changes, payments, account deletion, arbitrary SQL/code execution, arbitrary URLs, writing/speaking/exercise standalone content search, adaptive/predictive personalization, and autonomous background agents are not supported; Phase 4 backend adds weakness detection, recommendations, study-plan optimization, learner memory, and proactive events, delivered in-app/API only (push and email providers are not configured; frontend integration partial).
- **Model fine-tuning:** not present and out of scope.
- **Streaming chat:** not implemented; responses are non-streaming.
- **Email/SMS/push announcements:** announcements are in-app only.

## Present but Limited (do not overstate)

- **Daily chat limit:** 5 free / 25 Premium per Tehran day. Online, `/api/chat` counts and enforces each message and returns HTTP 429 `chat_quota_exhausted`; offline, the client `Seed` meter counts locally.
- **AI study plan:** can refine/reorder only the fixed section registry; server validates AI output and falls back deterministically; may be pending or unavailable offline.
- **AI level evaluation:** asynchronous up to 10 minutes; requires the server gateway; local result/deterministic plan remain if AI fails; admin retry exists.
- **Speech recognition:** the Fluenty section uses the bundled tinyasr English model on the device (no browser or vendor speech service). It needs WebAssembly, a Web Worker, Web Audio, microphone permission, and `DecompressionStream`; where those are missing the mic explains the problem and typing still works.
- **Sync:** record batch sync with cursor, not real-time; local-first; 14-day offline grace for server-auth sessions.
- **Books/lessons audio/speaking:** some exercises are skipped when the device has no speech recognizer.

## Out-of-Scope for This Phase

- Proactive push and email delivery, and autonomous background agents. Phase 4 backend intelligence (weakness detection, recommendations, study-plan optimization, learner memory, and in-app/API proactive events) is implemented with partial frontend integration.
- Replacing IranRouter or ArvanCloud, bypassing the existing AI gateway chain, or adding Python/FastAPI/PostgreSQL.
- Any change to unrelated functionality or existing chat behavior.

## Source References

- `server/api.js`, `server/content.js`, `server/assessment.js`, `server/db.js`
- `web/app/src/account/Auth.ts`, `web/app/main-mid.js`, `web/app/main-core.js`, `web/app/src/level/Level.ts`
- `web/app/kids-tools.js`, `README.md`, `Readme.txt`
