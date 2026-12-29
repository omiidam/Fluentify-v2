# Progress Tracking

```json
{
  "feature_id": "progress-tracking",
  "name": "Progress Tracking",
  "category": "learning",
  "description": "Local mastery and activity tracking, Home dashboard statistics, Account weekly report/progress chart, kids parent report, and optional server sync.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Home", "Progress cards", "Header", "Account", "My progress"],
  "capabilities": ["Track words/mistakes mastery and streaks", "Show weekly activity and summary", "Show level/skill results", "Account progress chart and weekly report", "Kids report and stars", "Cloud sync of records"],
  "user_inputs": ["Use learning features", "Open Home/Account progress views", "Sign in to sync"],
  "outputs": ["Streaks, active days, lessons, due count", "Mastery counts", "Progress chart and weekly report", "Parent report and synced records"],
  "related_features": ["home-dashboard", "review", "learning-goals", "study-plan", "account", "weekly-quiz"],
  "limitations": ["Most tracking is local/device-first; cross-device consistency depends on sync and sign-in", "No teacher dashboard for learners", "Activity history can be incomplete if local data is cleared", "Sync is record-based, not real-time collaborative"],
  "source_files": ["web/app/main-core.js", "web/app/src/home/Home.ts", "web/app/src/account/progressChart.ts", "web/app/src/account/Auth.ts", "web/app/src/review/mastery.ts", "web/app/kids-tools.js", "server/api.js", "server/db.js"]
}
```

## 1. Overview

Progress Tracking spans local mastery/activity records, the adult Home dashboard, the Account progress views, kids progress/parent report, and server sync.

## 2. Purpose

It shows learners (and parents for kids) what they have done, what is due, and where they are improving or struggling.

## 3. Target Users

Both. Adults see Home/Account reports and charts; kids see stars/badges and the Persian parent report.

## 4. Navigation

- Adults: `Home` dashboard cards and `Account` → daily plan tabs `برنامه روزانه` / `برنامه هفتگی` / `پیشرفت من` (daily / weekly / progress), with weekly report, roadmap, and progress chart.
- Kids: kid home stars, progress/badges, parent report (`kppanel`).

## 5. How It Works

Local storage and runtime state hold path progress (`fluentify.path...`), level result, study plan, goal, mastery/review ledger, error log, and kids progress. Home computes activity dates, streak/current/best, week stats, lessons count, due review count, mastery summary, and skill rows. `Mastery` tracks words/mistakes with mastery/streak status. The Account progress chart (`progressChart.ts`) and weekly report (`weeklyPlan.ts`) render activity. When signed in online, `web/cloud/cloud.js` uses `/api/v1/sync`, `/sync/push`, `/sync/pull`, and `/sync/status`; the server stores per-user `sync_records` with revisions and supports deleted flags. `PATCH /api/v1/me` stores profile/audience; sessions/devices are managed separately.

## 6. Available Capabilities

- Streaks (current/best), active days, week activity, lessons completed.
- Mastery counts for words and repeated mistakes; due review count.
- Level/skill bands and study plan state.
- Weekly report, weekly plan, and progress chart in Account.
- Error log / "What slips" recall list.
- Kids stars, badges, total play seconds, words, stories, and parent report.
- Optional cloud sync of progress records for signed-in users; offline grace period of 14 days on server-auth bootstrap.

## 7. User Inputs

- Complete lessons/reviews/assessments/quizzes.
- Open Home or Account progress sections.
- Sign in to sync; switch monthly/weekly views where controls exist.

## 8. Outputs

- Numeric/streak/weekly/mastery summaries and charts.
- Skill and level state.
- Synced record cursor/status.
- Parent report/printable certificate.

## 9. Access Requirements

Free and Premium (no progress-tracking premium lock); kids included. Cloud sync needs a signed-in server account; local tracking works offline. Server sync endpoints require Bearer authentication.

## 10. Related Features

Home Dashboard, Review, Learning Goals, Study Plan, Account, Weekly Quiz, Level Assessment, Kids Tools.

## 11. Limitations

- Data is device-first; server sync is batch record sync (up to 500 records per request; cursor-based polling), not live telemetry.
- Clearing browser/app data removes local progress unless synced.
- No learner-facing teacher dashboard or formal certificate authority (certificates are local sheets/print views).
- Activity time is inferred from local records and can differ from wall-clock study time.
- Some progress values (level result, plan, goal, kids progress) depend on localStorage keys and may not all be part of the same sync collection set.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/main-core.js` (ChatMemory, mastery, Seed, local state)
- `web/app/src/home/Home.ts` (activity, streak, weekStats, skills, due, study stats)
- `web/app/src/account/Auth.ts`, `progressChart.ts`, `weeklyPlan.ts`
- `web/app/src/review/mastery.ts`
- `web/app/kids-tools.js` (`KidsProgress`, badges, parent report)
- `web/cloud/cloud.js`
- `server/api.js` (`/sync`, `/sync/push`, `/sync/pull`, `/sync/status`, `/me`, `/me/devices`)
- `server/db.js` (`sync_records`)
