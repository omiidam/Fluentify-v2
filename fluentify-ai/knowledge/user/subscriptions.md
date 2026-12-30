# Subscriptions and Premium

```json
{
  "feature_id": "subscriptions",
  "name": "Subscriptions and Premium",
  "category": "user",
  "description": "Free and Premium plans with lesson access policy, chat daily allowance (5 free/25 Premium), entitlement API, upgrade request, and a store view; online payment is not configured.",
  "target_users": ["adults"],
  "implementation_status": "PARTIALLY_IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Account", "Store"],
  "capabilities": ["Show free/Premium entitlement and locks", "Free vs Premium lesson limits", "Chat daily allowance 5 vs 25", "Upgrade request queue", "Store view shows subscription/tokens blocks", "Admin can change subscription"],
  "user_inputs": ["Open store", "Request upgrade", "View locks/allowance"],
  "outputs": ["Entitlement JSON", "Locked/unlocked panels", "Chat allowance meter", "Upgrade request record"],
  "related_features": ["account", "feature-availability", "access-control", "ai-assistant", "books", "vocabulary", "grammar", "listening", "reading"],
  "limitations": ["Online payments/checkout are not configured", "Market plans/packs arrays are empty", "Tokens purchase is shown as a store block but no token payment backend exists"],
  "source_files": ["server/api.js", "server/lessons.js", "server/content.js", "web/premium.js", "web/app/main-core.js", "web/app/src/account/Auth.ts", "server/db.js", "README.md"]
}
```

## 1. Overview

Subscriptions are represented by the `subscriptions` table (`user_id`, `plan`, `status`, `current_period_end`) and the client `Premium` module. Plans are `free` and `premium` (any plan other than `free` with status `active` or `trialing` is treated as Premium). The Account `بازارچه` (Store) shows subscription and token blocks.

## 2. Purpose

It controls paid access to lessons and the higher chat allowance, and shows learners what is locked and how to request an upgrade.

## 3. Target Users

Adults. The server marks the `subscriptions` feature flag as adult-only; kids bypass adult lesson locks and have no paid kids plan.

## 4. Navigation

`Header` → `Account` → `بازارچه` (Store) with two blocks: buy subscription and buy tokens. The Premium module also opens a store/lock prompt (`Premium.open`) when a locked item or chat limit is reached. Subscription plan type is shown in the account panel.

## 5. How It Works

**Server entitlement:** `entitlementFor(user, req)` returns `plan`, `tier`, `premium`, `audience`, `sections` (from `lessonAccess()`), `free_open_per_group` (default 2, range 0–50), `chat` from `server/chat-quota.js`, and `listening: {premium: premium || sections.listening === 'open'}`. `chat` has `allowance` (25 for Premium, 5 for free), `daily_allowance`, `used`, `left`, `remaining`, `daily_remaining`, `bought: 0`, `exhausted`, `reset_at`, and `day`. Endpoints: `GET /api/v1/me/subscription`, `/me/entitlement`, `/me/access-policy`, `/chat/quota`; bootstrap also includes subscription/entitlement.

**Lesson policy:** defaults: vocabulary `limited`, grammar `limited`, listening `limited` (Travel topic only), BBC `premium`, reading `limited` (first strategy only), books `limited` (first lesson of each book). Free count default 2 applies to vocabulary (first N domains overall), grammar (first N lessons of each level), and BBC (first N episodes); reading and books always use 1; listening limited opens Travel only. Premium/open modes see all; `premium` mode locks all for free. The server gates `/api/vocabulary*`, `/api/grammar`, `/api/listening`, `/api/bbc`, `/api/read_map`-family, `/api/daily`, `/api/reading`, `/api/reading_loop`, `/api/books` and the client repeats the gate.

**Chat allowance:** 5 messages/day free, 25/day Premium; shown in the header seed meter and Home/UI. The server counts each non-empty `/api/chat` message (typed or voice) in the `chat_usage` table for the current Tehran day (00:00 GMT+3:30 reset). Signed-in learners are counted by user id across devices; guests are counted by `X-Fluentify-Device`, with IP as a fallback. When `used` reaches `allowance`, `/api/chat` returns HTTP 429 with `error.code = 'chat_quota_exhausted'`. Local commands that do not call `/api/chat` do not use the allowance. Offline replies are counted only by the client `Seed` meter.

**Store/payment:** `GET /api/v1/me/market` returns `{plans: [], packs: []}`. `POST /me/market/order` returns `400 not_configured` ("Payments are not configured in the Node migration"); order status returns 404. `POST /api/v1/me/upgrade-request` requires a signed-in user, writes an audit event `upgrade.requested`, and returns `{request:{queued:true}, subscription: plan}` with 201; it does not change the plan. An administrator can change a user's subscription via `PATCH /api/v1/admin/users/:id/subscription`. New registrations get `free`/`active`.

**Premium module:** paints lock icons/notes, reads entitlement (`fluentify.entitlement.v1`), renders the market/store sheet, and calls `/me/entitlement`; it never unlocks by itself. In offline/APK mode an offline Premium flag may open panels for testing; kids mode bypasses lesson gates.

## 6. Available Capabilities

- Free/Premium entitlement and plan display.
- Section access modes and per-section locks; locked items show metadata only.
- Chat daily allowance display with server counting and enforcement online (5 vs 25), and local `Seed` counting offline.
- Upgrade request queue (`upgrade.requested` audit) and admin plan status change.
- Store view and Premium prompts; no working checkout.

## 7. User Inputs

- View locks/store; submit an upgrade request.
- Use the app to reach gate points; admin sets subscription.

## 8. Outputs

- Entitlement JSON and lock UI.
- Locked/unlocked content based on policy.
- Chat allowance meter; queued upgrade request.
- Plan/status in account.

## 9. Access Requirements

Free account by default. Premium requires plan `premium` (or any non-free plan) with status `active` or `trialing`; admins can set plans. Payment is not available in-app; upgrade requests are queued for manual handling. Kids mode does not use paid lesson gates.

## 10. Related Features

Account, Feature Availability, Access Control, AI Assistant (chat allowance), Vocabulary, Grammar, Listening, Reading, Books.

## 11. Limitations

- **Working:** entitlement, lesson locking, chat allowance display and server counting/enforcement online (local counting offline), upgrade request, admin subscription change, lock UI.
- **Missing / not configured:** online checkout/payment, market plans/packs, order handling, purchase of tokens, real subscription billing/renewal; `GET /me/market` returns empty arrays and order creation returns `not_configured`.
- Bought tokens are always 0 because token purchase is not implemented; the chat counter covers the daily allowance only.
- Free lesson counts are admin-configurable and may change; do not promise exact free lesson counts beyond the current setting.
- No refunds/cancellation flow in the learner app.

## 12. Implementation Status

`PARTIALLY_IMPLEMENTED`

## 13. Source References

- `server/api.js` (`entitlementFor`, `/me/subscription`, `/me/entitlement`, `/chat/quota`, `/me/market*`, `/me/upgrade-request`, admin subscription update)
- `server/lessons.js` (`DEFAULTS`, `SECTIONS`, `MODES`, `freeOpenPerGroup`)
- `server/content.js` (`premiumFor`, `openPlan`, `GATED`, `/api/chat`)
- `server/chat-quota.js` (`quotaFor`, `consume`, daily Tehran day and reset)
- `web/premium.js`, `web/app/main-core.js` (`lessonPlan`, `Seed`), `web/app/src/account/Auth.ts` (store/upgrade)
- `server/db.js` (`subscriptions`, `DEFAULT_FLAGS`)
- `README.md` (payment/email notes)
