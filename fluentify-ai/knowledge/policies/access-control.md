# Access Control Reference

## Learner Authentication

- **Local account:** stored in localStorage (`fluentify.auth.account`), password hash PBKDF2-SHA-256 (150,000 iterations, random salt), session key `fluentify.auth.session` with a 7-day sliding window. `Experience.current()` returns empty band after sign-out.
- **Server account:** `POST /api/v1/auth/register` (username 3–32 `[a-zA-Z0-9._-]`, valid email, name ≥2 chars, age 0–120, password ≥8 chars with upper/lower case, digit, one of `@#$%!`), `POST /auth/login` (username/email or username `keyuser` with the configured sign-in key), `POST /auth/refresh` (rotates refresh tokens), `POST /auth/logout`, `POST /auth/logout-all` (requires Bearer), `PATCH /me` (requires Bearer; updates name/age/audience), `POST /me/password` (requires current password), `GET /me/devices`, `DELETE /me/devices/:id`.
- **Session lifetimes:** access token 1 hour; refresh token 30 days; refresh cookies are httpOnly, sameSite lax, secure in production. Login rate limit 10 attempts / 15 minutes per identifier/IP; registration 20. Suspended/disabled/deleted users are refused at login or refresh.
- **Offline:** the page shell and bundled content open without the server. Sign-in, sync, and AI chat need the server; a server-authenticated session has an offline grace of 14 days (`graceDays`, bootstrap `offline_grace_days: 14`). When the server is missing, a red bar lets the user set the server address (APK).
- **Not configured:** `/auth/password/forgot` returns `{sent:false}`; `/auth/password/reset` and `/auth/verify-email` throw `not_configured` (400).

## Subscription and Entitlement Logic

`entitlementFor(user, req)`:
- `plan = subscription.plan || 'free'`.
- `premium = subscription exists && plan !== 'free' && status is 'active' or 'trialing'`.
- `sections = lessons.lessonAccess()` (current server policy).
- `free_open_per_group = lessons.freeOpenPerGroup()` (default 2, clamped 0–50).
- `chat = {allowance, daily_allowance, used, left, remaining, daily_remaining, bought, exhausted, reset_at, day}` from `server/chat-quota.js`; allowance is 25 for Premium and 5 for free, `bought` is always 0, and `used` is the current Tehran-day count for the signed-in user or for the guest's `X-Fluentify-Device` (IP fallback).
- `listening = {premium: premium || sections.listening === 'open'}`.
- `audience = user?.audience || 'adult'`.

New registrations receive subscription `free` / `active`. Admins can update a user's subscription via `/api/v1/admin/users/:id/subscription`. `POST /me/upgrade-request` queues an audit log `upgrade.requested`; it does not change the plan. `GET /me/market` returns empty plans/packs; `POST /me/market/order` returns `not_configured`.

## Lesson Access Rules

From `server/lessons.js` and client `lessonPlan(section)`:

- Sections and default modes: `vocabulary: limited`, `grammar: limited`, `listening: limited`, `bbc: premium`, `reading: limited`, `books: limited`.
- Mode `open`: all lessons free.
- Mode `premium`: all locked for free accounts; Premium sees all.
- Mode `limited`: the section's free set is open:
  - Vocabulary: first N domains in the whole catalog (not per group).
  - Grammar: first N lessons of each level (not across all levels).
  - Listening: only the Travel topic (`FREE_LISTEN_TOPICS = {'travel'}`).
  - BBC: first N episodes.
  - Reading: only the first strategy (`READING_FREE_STRATEGIES = 1`, fixed).
  - Books: only the first lesson of each book (`BOOKS_FREE_LESSONS = 1`, fixed).
- `N = free_open_per_group` (admin setting 0–50, default 2). Premium or `open` sees all.
- **Kids bypass:** `lessonPlan()` checks `body.classList.contains('kids')` first and returns all open; kid UI also disables Premium overlays. Children are not subject to adult lesson locks.
- Locked items return metadata shells (title, counts, locked flag) without content; the server decides and the client applies the same gate to cached data.
- Gated routes (`GATED` in `server/content.js`): `/api/vocabulary`, `/api/grammar`, `/api/bbc`, `/api/listen_map`, `/api/daily`, `/api/reading`, `/api/reading_loop`, `/api/books`; prefix gating also covers `/api/vocabulary_index`, `/api/vocabulary_theme`, `/api/vocabulary_search`. The client also gates `/api/listening` topics. `/api/vocabulary*` responses are `private, no-store` with `Vary: Authorization`; gated responses are cached per tier/policy key server-side.

## Feature Flags and Audience

- Server `feature_flags` table rows: `chatbot`, `vocabulary`, `listening`, `reading`, `assessments`, `kids_games`, `sync`, `subscriptions` (paid = 1, audience `adult` only). Each flag has enabled, platforms (`["web","android"]`), audiences (`["adult","kids"]` or `["kids"]`), optional min version, rollout percent, and subscription_required.
- Bootstrap returns effective flags for the request platform and audience (account's audience, default `adult`). Unknown/unauthenticated requests use `adult`.
- Announcements are filtered by audience (`all`, `adult`, `kids`), active state, start/end time, and include a link optionally.
- Audience is derived from age at registration/profile update (`age < 15` → `kids`, otherwise `adult`); the frontend local band can be switched via Account and stored locally. Server page rendering uses `__FF_BAND` and loads `adults.js` or `kids-account.js`.

## Admin

- `/admin` is a separate panel with admin login/session, role/permissions, MFA enrolment endpoint, dashboard, user management, subscription editing, session revocation, app config/rollback, feature flags, announcements, releases, content packages, audit logs, admins, lessons access policy, AI settings/test/feedback. Admin content is not exposed to learners. Admin auth is required for all `/api/v1/admin/*` routes.

## Source References

- `server/auth.js`, `server/api.js`, `server/lessons.js`, `server/content.js`, `server/db.js`
- `web/app/src/account/Auth.ts`, `Experience.ts`
- `web/app/main-core.js` (`lessonPlan`), `web/premium.js`, `web/cloud/cloud.js`
- `server/views/page.html`, `server/page.js`, `server/config.js`
