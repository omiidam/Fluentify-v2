# Learning Goals

```json
{
  "feature_id": "learning-goals",
  "name": "Daily Learning Goals",
  "category": "learning",
  "description": "Daily study-time goal (5, 10, 15, 30, or 60 minutes) on Home and Account, plus kid daily stars/achievement goals.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Home", "Daily goal options", "Header", "Account", "Daily plan"],
  "capabilities": ["Choose daily minute target", "Show target on Home and Account", "Weekly plan derived from goal", "Kid daily stars and achievement badges"],
  "user_inputs": ["Select a minute option", "Complete activities to fill the day's progress/stars"],
  "outputs": ["Saved daily target", "Goal title/labels", "Progress readouts", "Weekly plan time split"],
  "related_features": ["home-dashboard", "progress-tracking", "study-plan", "weekly-quiz", "kids-tools"],
  "limitations": ["Goal is a target, not a time-lock; the app does not block use after the goal", "Tracking comes from local activity records; time may not equal exact study duration", "Kids use star goals, not minute goals"],
  "source_files": ["web/app/src/home/Home.ts", "web/app/src/account/Auth.ts", "web/app/src/account/weeklyPlan.ts", "web/app/main-core.js", "web/app/kids-tools.js"]
}
```

## 1. Overview

Daily Learning Goals are the adult daily minute target shown on Home and Account, and the kid star/achievement goals in the kids layer.

## 2. Purpose

They help learners set a realistic daily commitment and connect it to a weekly plan and visible progress.

## 3. Target Users

Both, with different models. Adults choose minutes; kids earn daily stars and achievement badges.

## 4. Navigation

- Adults: Home dashboard goal options, or Header `Account` → daily plan section goal options. Both write the same storage key.
- Kids: kid home shows stars (out of 5) and word of the day; achievements/badges are in kids progress/home.

## 5. How It Works

Adults choose from `GOAL_MINUTES = [5, 10, 15, 30, 60]`, stored in localStorage key `fluentify.home.goal.v1`; default is 10 minutes. Home displays the goal, goal title, and progress toward it. The Account daily sidebar shows goal titles and labels and the weekly plan derives session minutes from the goal via `sessionMinutes` (warm-up, main, review split). Account's weekly plan/report also uses the goal. Kids progress computes star count from daily activity (words/review/story/time) and unlocks 8 achievement badges (first word, 10/25/50 words, first story, 5 stories, 10 minutes play, 3-day streak). Kid home shows `got of 5 stars` and a greeting based on age tier.

## 6. Available Capabilities

- Adult goal selector on Home and Account with five minute options.
- Daily target display and weekly plan time allocation.
- Progress/streak/active-day stats on Home.
- Kid daily 5-star progress and achievement badges.

## 7. User Inputs

- Choose a minute option (adult).
- Complete learning activities/reviews/stories/time (kids and adults).

## 8. Outputs

- Saved goal minutes, labels, and progress display.
- Weekly plan cards with time per warm/main/review.
- Kid stars/badges and parent report progress.

## 9. Access Requirements

Available to free and Premium accounts and kids; no Premium gate. Stored locally (and synced where cloud sync includes it).

## 10. Related Features

Home Dashboard, Progress Tracking, Study Plan, Weekly Quiz, Kids Tools, Account.

## 11. Limitations

- The goal does not enforce or lock the learner; it is a target and display.
- Adult minute goal and kid star goals are separate systems.
- Activity time is computed from local logs/records, not a server-side stopwatch.
- Goal data is device-local unless synced; clearing browser data resets it.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/home/Home.ts` (`GOAL_KEY`, `GOAL_MINUTES`, `goal`, `goalForm`, goal handling)
- `web/app/src/account/Auth.ts` (goal sidebar/options, weekly plan/report)
- `web/app/src/account/weeklyPlan.ts` (`sessionMinutes`, `buildWeeklyPlan`)
- `web/app/kids-tools.js` (stars, badges, daily activity)
- `web/app/main-core.js` (goal context in learner context)
