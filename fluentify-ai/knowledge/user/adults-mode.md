# Adults Mode

```json
{
  "feature_id": "adults-mode",
  "name": "Adults Mode",
  "category": "user",
  "description": "Full learner experience for ages 15 and over: Home dashboard, study plan, level check, learning path, books, practice, review, weekly quiz, and all learning panels.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Home"],
  "capabilities": ["Adult Home dashboard", "Level check and study plan", "Learning path and books", "All learning panels", "Practice drawer and weekly quiz", "Review deck and progress views", "Dark theme"],
  "user_inputs": ["Use adult sections and goals", "Take level check; follow study plan"],
  "outputs": ["Adult dashboard and panels", "Level/plan/progress", "Free/Premium gated lesson content"],
  "related_features": ["home-dashboard", "level-assessment", "study-plan", "learning-path", "books", "exercise-practice", "subscriptions", "kids-mode"],
  "limitations": ["Lesson content has free/premium limits", "Email/payment services are not configured", "Adults cannot access kid games/tools; kids cannot access adult-only sections"],
  "source_files": ["web/app/src/account/Experience.ts", "web/app/adults.js", "web/app/src/", "web/app/main-mid.js", "web/app/main-late.js", "server/views/page.html"]
}
```

## 1. Overview

Adults Mode is the full Fluentify experience (`body` without `kids`, band `adults`) for learners aged 15 and older. It includes the adult dashboard, study plan, level check, learning path, books, practice, weekly quiz, review deck, and all learning panels.

## 2. Purpose

It provides a complete guided English course and assessment experience for adult and teen learners.

## 3. Target Users

Adults aged 15 and over (`age >= 15`). Presentation is adult; dark theme is allowed only in this mode.

## 4. Navigation

Header: `Home`, `Fluenty`, `Today`, `Vocab`, `Grammar`, `Listen`, `Say`, `Reading`, `Stories`, `Books`, `Analyze`, `Level`, `Path` (after placement), `Account`. Chat screen has floating Practice button. Weekly quiz opens from Home card. Home dashboard is the adult landing panel.

## 5. How It Works

When the balance is `adults`, `Experience.paint()` removes `kids` and sets `data-experience="adults"`; the page loads `adults.js`, which mounts the TypeScript modules for Home, grammar, vocab, reading, review, today, level, and account. Panel hooks load adult content: adult Home, vocabulary reader, grammar shelf, listening catalog/BBC, phrase topics/journeys, Reading strategies, Mini stories Library, Books, Level check, Learning path, adult review deck, Practice drills, Weekly quiz. The adult experience applies the server lesson access policy and Premium locks. Chat has full learner context and role-plays.

## 6. Available Capabilities

- Adult Home with study plan, goals, skills, due review, streak, achievements, weekly cards.
- Adaptive level check (A1–C1) with AI evaluation and study plan.
- Learning path (Pre-A1–C2) with lessons, exercises, exams.
- Vocabulary (70 domains in groups), grammar (75 topics), listening (conversation catalog + BBC), reading (10 strategies), 25 mini stories, 3 books, 69 phrase topics, sentence analyzer.
- Adult review deck and mastery ledger, Practice drawer (5 drills), weekly quiz.
- Account, subscription/store, progress chart, weekly report, and settings (including dark theme).
- Kids/Adults band switch in Account.

## 7. User Inputs

- Choose goals, plan rows, lessons, topics, books, stories, listening items, drills, and review cards.
- Take the level check and answer questions/writing/speaking practice.
- Use chat (write/listen), save words, give feedback.

## 8. Outputs

- Adult dashboard and all learning panels.
- Level bands, study plan, path progress, mastery/review, quiz results, weekly/progress reports.
- Gated/locked indicators and Premium store prompts where applicable.

## 9. Access Requirements

Free and Premium accounts. Free accounts are subject to the lesson access policy and chat daily limit (5 messages/day); Premium gets full lesson access and 25 chat messages/day. Some surfaces are available to both without section gates (phrases, stories, review, practice, weekly quiz, home). Adult-only sections are not available in kids mode.

## 10. Related Features

Home Dashboard, Level Assessment, Study Plan, Learning Path, all learning panels, Practice Exercises, Weekly Quiz, Review, Subscriptions, Kids Mode, Account.

## 11. Limitations

- Free adult accounts see limited lesson access in default limited mode (details in `access-control.md`).
- Books is adult-only; kid accounts cannot use adult sections.
- No human teacher, live class, or social/community features.
- Payments and email reset/verification are not configured.
- Some functions depend on server connectivity (AI chat/evaluation, sign-in, sync, premium entitlement refresh); offline fallbacks apply.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/account/Experience.ts`
- `web/app/src/` modules (home, grammar, vocab, reading, review, today, level, account)
- `web/app/adults.js`, `web/app/main-mid.js`, `web/app/main-late.js`
- `server/views/page.html`, `server/page.js`, `server/api.js`, `server/lessons.js`
- `web/premium.js`, `web/cloud/cloud.js`
