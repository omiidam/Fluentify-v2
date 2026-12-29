# Home Dashboard

```json
{
  "feature_id": "home-dashboard",
  "name": "Home Dashboard",
  "category": "learning",
  "description": "The adult landing dashboard with study plan, daily goal, measured skills, weekly activity, streak, due review, and announcements.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Home"],
  "capabilities": ["Show personalized study plan", "Set daily minute goal", "Show level and skill bands", "Show week activity, streaks, due review and weekly summary", "Open sections from plan rows", "Reorder and restore plan sections"],
  "user_inputs": ["Choose a daily minute goal", "Reorder or pick plan sections", "Open a plan row"],
  "outputs": ["Dashboard cards", "Study plan list", "Goal controls", "Progress and achievement summaries", "Announcement banner"],
  "related_features": ["study-plan", "learning-goals", "progress-tracking", "review", "level-assessment", "learning-path"],
  "limitations": ["Adults only; kids use My home", "Plan is local-first; AI refinement is best-effort and requires the server", "No drag-and-drop guarantee on every device; reorder uses pick/place controls"],
  "source_files": ["web/app/src/home/Home.ts", "web/app/src/home/studyPlan.ts", "web/app/src/home/mount.ts", "web/app/main-mid.js", "server/views/page.html"]
}
```

## 1. Overview

Home is the adult landing dashboard inside the `hpanel` section. It is implemented by `Home.ts`, which paints into `#hbody`.

## 2. Purpose

It gives one place to see the learner's level, plan, goal, weekly activity, due review, measured weak skills, achievements, and next step.

## 3. Target Users

Adults only. Kids use My home (`kpanel`) instead.

## 4. Navigation

Header tile `Home` (`#hometoggle`) opens the adult Home dashboard. Clicking Home always opens it even when another section is open. The Home panel is also returned to when a section closes.

## 5. How It Works

`Home.open()` renders dashboard sections into `#hbody`. It reads the stored level result, study plan, daily goal, path progress, mastery ledger, and weekly summary. It builds the study-plan card from `StudyPlan.ensure(...)`, asks the server planner with `StudyPlan.refine(...)` once per assessment, and applies manual ordering. Goal buttons write the local goal key and update the display. Announcements are shown on Home only.

## 6. Available Capabilities

- Personalized plan card with section rows, reasons/order, reorder controls, and restore-to-evidence-order.
- Daily goal selector with 5, 10, 15, 30, and 60 minute options.
- Level card, skill rows with measured bands, and recommended practice.
- Week activity, streaks, lessons count, due review count, weekly summary card, achievements, and progress chart entry.
- Links/open actions into plan panels and path lessons.

## 7. User Inputs

- Tap goal options.
- Pick and place plan rows (or use the accessible order controls).
- Tap a plan row, skill row, review button, or progress card.

## 8. Outputs

- Dashboard sections and text in Persian-first UI with English labels/data.
- Current level/band, goal, plan, and progress summaries.
- Plan rows open the matching section panel.

## 9. Access Requirements

Available to adult free and Premium accounts. No Premium gate on the dashboard itself. Lesson locks still apply inside the sections opened from it. It works offline from local storage; server-backed refinement needs a live API.

## 10. Related Features

Study Plan, Learning Goals, Progress Tracking, Review, Level Assessment, Learning Path, Weekly Quiz, Kids home (separate experience).

## 11. Limitations

- No adult-specific Home URL route; it is a panel.
- The dashboard is not shown to kids.
- Server plan refinement is optional; if offline or the sitting is pending, the local plan remains.
- The plan only uses the fixed registry of existing panels; it cannot invent new activities.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/home/Home.ts`
- `web/app/src/home/studyPlan.ts`
- `web/app/src/home/mount.ts`
- `web/app/src/home/badges.ts`, `web/app/src/home/terms.ts`
- `web/app/main-mid.js` (`PANEL_ON_OPEN`, `hometoggle`)
- `server/views/page.html` (`#hpanel`)
