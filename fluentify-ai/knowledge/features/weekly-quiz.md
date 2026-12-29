# Weekly Quiz

```json
{
  "feature_id": "weekly-quiz",
  "name": "Weekly Quiz",
  "category": "learning",
  "description": "A weekly review quiz built from items learned during the week, with multiple questions and a short paragraph task, opened from a Home card.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Home", "Weekly quiz card"],
  "capabilities": ["Unlock when enough items were learned in the week", "Answer quiz questions", "Write a short paragraph", "See graded results, skip the week, and record completion", "Feed misses into error log/review"],
  "user_inputs": ["Open quiz", "Answer questions", "Write paragraph", "Submit or skip"],
  "outputs": ["Quiz questions/results", "Paragraph feedback/grading", "Completion state and review/error records"],
  "related_features": ["review", "writing", "home-dashboard", "exercises", "progress-tracking"],
  "limitations": ["Not always available: requires a minimum number of eligible items learned this week and the weekly window", "Opened from Home card only; no header tile", "Adult feature"],
  "source_files": ["web/app/main-mid.js", "web/app/src/home/Home.ts", "web/app/src/home/types.ts", "server/views/page.html"]
}
```

## 1. Overview

Weekly Quiz is the `wqpanel` section ("Weekly quiz — آزمون هفتگی"). It is reached from a card on the adult Home dashboard; it has no header tile.

## 2. Purpose

It consolidates the week's vocabulary and mistakes in a short review quiz and a paragraph task.

## 3. Target Users

Adults. It is part of the adult Home dashboard and weekly plan flow; kids do not have it.

## 4. Navigation

Adult Home dashboard → weekly quiz card (`Weekly.card()`) → `wqpanel`. The panel is painted by `Weekly.open()`; quiz state is stored in `WeeklyQuiz` state.

## 5. How It Works

`WeeklyQuiz` computes the current week's period, collects eligible learned items/misses from the local learning ledger, and only offers the quiz when at least `MIN_ITEMS` items exist and the time window allows it. It builds questions/options and a paragraph prompt, grades multiple questions, records draft/completion/skip, and uses the paragraph text in the result. The Home card shows availability, counts, and open/skip controls. The panel content and controls are built in `main-mid.js`.

## 6. Available Capabilities

- Weekly card on Home showing eligibility/progress and opening the quiz.
- Mixed quiz questions from items learned during the week plus a short paragraph.
- Grading/results display and saved completion record.
- Skip-for-this-week option.
- Missed items flow into the error log/What slips where applicable.

## 7. User Inputs

- Open the Home weekly card.
- Answer questions and write the paragraph.
- Submit; optionally skip the week.

## 8. Outputs

- Weekly quiz result/score and paragraph feedback.
- Saved weekly state/completion record.
- Error-log entries and progress updates.

## 9. Access Requirements

Available to adult free and Premium accounts; no Premium gate. Local-first; uses bundled/local data. No header route.

## 10. Related Features

Review, Writing, Home Dashboard, Practice/What slips, Progress Tracking, Study Plan.

## 11. Limitations

- Requires enough learned items this week (`MIN_ITEMS`); otherwise the Home card explains the count and does not open a full quiz.
- It has no header tile and no separate URL.
- It is not available in the kids experience.
- Paragraph scoring is not a full essay grader.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/main-mid.js` (`WeeklyQuiz`, `Weekly`, `#wqpanel` wiring)
- `web/app/src/home/Home.ts` (weekly summary/card)
- `web/app/src/home/types.ts` (`WeeklySummary`)
- `server/views/page.html` (`#wqpanel`)
