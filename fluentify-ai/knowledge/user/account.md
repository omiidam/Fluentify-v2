# Account and Authentication

```json
{
  "feature_id": "account",
  "name": "Account and Authentication",
  "category": "user",
  "description": "Local or server-backed learner account with registration, sign-in, session, profile, password, age/band, account settings, subscription/store, and sign-out.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Account"],
  "capabilities": ["Create account with name, username, email, age, password", "Sign in locally or with server account", "Change profile name/age", "Change password", "Switch Kids/Adults band", "View subscription/store", "Sign out", "Remember local session", "View active devices via API"],
  "user_inputs": ["Registration/sign-in credentials", "Profile edits", "Password change", "Settings choices"],
  "outputs": ["Signed-in local account/session", "Profile and band", "Server session tokens/cookies", "Account panel"],
  "related_features": ["user-profile", "subscriptions", "kids-mode", "adults-mode", "progress-tracking"],
  "limitations": ["Email verification and email-based password reset are not configured in the Node server", "Local-only accounts have no server recovery beyond device username/email verification", "Payments are not configured", "Deleting an account is not implemented in the learner UI"],
  "source_files": ["web/app/src/account/Auth.ts", "web/app/kids-account.js", "server/api.js", "server/auth.js", "server/config.js", "web/cloud/cloud.js", "server/views/page.html"]
}
```

## 1. Overview

Account covers the sign-in/registration card, local credential, optional server session, and the account panel (`acpanel`, "حساب من / Account") opened by the header Account tile. Kids get a kid-specific account view through `kids-account.js`.

## 2. Purpose

It identifies the learner, stores profile and preferences, controls the Kids/Adults room, and connects local progress to the online server when available.

## 3. Target Users

Both Adults and Kids. Adults and kids share the same account record; the band selects the experience.

## 4. Navigation

Header tile `Account` (`#actoggle`) opens `#acpanel`. When no valid session exists, the sign-in/registration overlay appears. Signed-out or expired sessions require sign-in again. The panel is a settings destination list, not a single long profile.

## 5. How It Works

**Local account:** name, username, email, age, password hash (PBKDF2-SHA-256, 150,000 iterations, random salt) stored in localStorage. Sessions use a 7-day sliding window; `isOpen` also checks the server-auth offline grace boundary (default 14 days after last server confirmation). When a server is available, sign-in/registration uses the server first (`/api/v1/auth/login`, `/auth/register`) and stores the session as server-authenticated. Older local accounts can migrate on server login/registration.

**Server account:** `POST /auth/login` accepts username/email (or username `keyuser` with the configured sign-in key) and password; `POST /auth/register` creates username/email/name/age/password with `age < 15` → `kids`; `POST /auth/refresh` rotates refresh tokens; `POST /auth/logout` revokes the current refresh token; `POST /auth/logout-all` revokes all sessions; `PATCH /me` edits name and age and recalculates audience; `POST /me/password` changes password with the current password. Access tokens last 1 hour; refresh sessions last 30 days. Login and registration are rate-limited in 15-minute windows (login 10 attempts, register 20).

**Account panel destinations** (`AcDest`): `برنامه من` (goal/plan/progress with daily/weekly/progress tabs), `بازارچه` (market/store for subscription/tokens), `تنظیمات پایه` (general: profile/band/password/sign-out and learner memory editing), `ظاهر` (appearance/theme; dark only allowed for adults), `پیام‌ها و یادآوری‌ها` (notifications: enabled toggle, quiet hours, max per week, cooldown, and IANA timezone saved via `/api/v1/notification-preferences`), `دعوت` (invite/share), `پشتیبانی` (support), `درباره` (about). Profile edits call the server `PATCH /me` when available and keep the local record otherwise. Proactive delivery is in-app/API only; push and email providers are not configured.

## 6. Available Capabilities

- Registration and sign-in; local account when offline.
- Local session with sliding 7-day expiry; server access/refresh sessions with rotation.
- Profile editing and age/band selection.
- Kids/Adults band switch with page reload/paint.
- Password change; password recovery on device-local account; server forgot/reset endpoints return not-configured for email delivery.
- Account panel tabs: daily plan, weekly plan, progress, market, general (with learner memory), appearance, notifications (in-app preferences and timezone), invite, support, about.
- Learner memory list, edit, add, and delete via `GET/PUT/DELETE /api/v1/learner-memory`.
- Sign out (local and cloud logout); server API also supports device list/revoke and logout-all.
- Seeded default learner/admin accounts are created by the server on first start (credentials are not included in this Knowledge Base).

## 7. User Inputs

- Sign-up: name, username, email, age, password (and confirm).
- Sign-in: username/email and password, or configured key flow.
- Account edits: name, age, band switch, password, daily goal, theme, sign out.
- Recovery: username/email (local) or server reset request.

## 8. Outputs

- Account/session state in localStorage and/or server tokens/cookies.
- Account panel content and confirmation/error messages in English and Persian.
- Server profile, subscription, entitlement, and device data through API.

## 9. Access Requirements

The learner app requires an account (local or server) to open the full experience. Account creation is free. No Premium requirement for account settings. Online server features (sync, cloud sign-in, AI gateway, profile on server) need network access; local features work offline. Forgot/reset/verify-email endpoints are explicitly `not_configured` in this edition.

## 10. Related Features

User Profile, Subscriptions, Kids Mode, Adults Mode, Progress Tracking, Sync, AI Assistant (uses signed-in context where available).

## 11. Limitations

- Email delivery (verification, forgot/reset email) is not configured; `/auth/password/forgot` returns `sent: false`, `/auth/password/reset` and `/auth/verify-email` throw `not_configured`.
- Payments and market plans/packs are not configured.
- Account deletion is not implemented in the learner UI.
- Server profile `PATCH /me` changes name/age/audience; a local band switch does not call the server's audience update until/unless profile edits occur, so local band and server audience can differ.
- Default seeded credentials are server config; they are not part of the AI knowledge documents.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/account/Auth.ts`, `types.ts`, `mount.ts`
- `web/app/kids-account.js`
- `server/api.js` (`/auth/*`, `/me`, `/me/password`, `/me/devices`)
- `server/auth.js`, `server/config.js`, `server/db.js`
- `web/cloud/cloud.js`
- `server/views/page.html` (auth card)
