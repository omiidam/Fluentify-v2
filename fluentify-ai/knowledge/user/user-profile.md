# User Profile

```json
{
  "feature_id": "user-profile",
  "name": "User Profile",
  "category": "user",
  "description": "Learner profile with name, username, email, age, band, goal, level, and progress facts, editable from the account panel.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Account", "General settings"],
  "capabilities": ["View profile identity", "Edit display name", "View/edit age and band", "View current level and language", "View subscription facts", "Change password"],
  "user_inputs": ["Name", "Age", "Band selection", "Password fields"],
  "outputs": ["Updated profile", "Updated audience/band", "Profile card and account facts"],
  "related_features": ["account", "kids-mode", "adults-mode", "subscriptions", "progress-tracking"],
  "limitations": ["Username and email are not editable in the learner account panel", "Server audience is derived from age on /me PATCH", "Email verification not configured"],
  "source_files": ["web/app/src/account/Auth.ts", "web/app/src/account/Experience.ts", "server/api.js", "server/auth.js"]
}
```

## 1. Overview

The user profile is the learner identity shown and edited in the Account panel. It includes name, username, email, age, band, level, goal, and subscription facts.

## 2. Purpose

It personalizes the app (name, audience/band, level-aware guides) and gives the learner a place to review account facts and security.

## 3. Target Users

Both Adults and Kids.

## 4. Navigation

`Header` → `Account` → `تنظیمات پایه` (General settings) profile area, and the account summary/plan sections. The auth card also asks for name, username, email, age, and password at sign-up.

## 5. How It Works

The local account record (`fluentify.auth.account`) stores `name`, `user`, `email`, `age`, `band`, and (for local-only accounts) salt/hash/iterations. On sign-in with a server account, the server `publicUser` fields are copied into the local record. Editing the name calls the cloud profile endpoint and updates local state; age edits recalculate the band on the client (`age < 15` → kids). Server `PATCH /api/v1/me` accepts name and age, validates name length ≥ 2 and age 0–120, sets `audience` from age, and returns the updated user. Profile facts in Account show level band, language, and subscription state; password changes require the current password and the password policy (or a local hash update).

## 6. Available Capabilities

- View name, username, email, age, band, level, and account facts.
- Edit display name.
- Enter age (if missing) or change band via the Kids/Adults switch.
- Change password (current + new + confirm) with strength rules.
- View subscription state (plan/status) from the server when available.
- Kid and adult profile views share the account record.

## 7. User Inputs

- Display name; age; band switch; password fields.
- Sign-up identity details (name, username, email, age).

## 8. Outputs

- Updated local/server profile.
- Recalculated band/audience and repainted experience.
- Password change confirmation/errors.

## 9. Access Requirements

Available to all signed-in learners; no Premium gate. Local edits work offline; server edits need connectivity. Profile data is private to the signed-in account; do not expose it to other users.

## 10. Related Features

Account, Subscriptions, Kids Mode, Adults Mode, Level Assessment (level fact), Home/Progress.

## 11. Limitations

- Username and email are not editable in the learner panel after registration (server supports login by either).
- Changing band locally is a local account field; server audience changes when age is saved through the profile API, so the two can diverge if only the local switch is used.
- Avatar/fox images are decorative or local UI; there is no uploaded profile photo feature.
- No public profile or social features; no profile sharing beyond invite/share tools.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/account/Auth.ts` (profile read/edit, account facts, password)
- `web/app/src/account/Experience.ts` (age/band/tier)
- `server/api.js` (`/me`, `/me/password`)
- `server/auth.js` (`publicUser`)
- `server/views/page.html` (auth card)
