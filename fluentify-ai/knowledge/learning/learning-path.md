# Learning Path

```json
{
  "feature_id": "learning-path",
  "name": "Learning Path",
  "category": "learning",
  "description": "A seven-level course from Pre-A1 to C2 with units, short lessons across skills, exercises, and a final exam per level.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Path"],
  "capabilities": ["Browse seven CEFR levels", "Open units and lessons", "Study explanation and examples", "Do guided exercises and check answers", "Pass exercises to unlock the level exam", "Track completed lessons and exam results"],
  "user_inputs": ["Open level/unit/lesson", "Read/study", "Answer exercises/exam", "Navigate lessons"],
  "outputs": ["Course/lesson content", "Exercise feedback and scores", "Exam results", "Path progress and completion"],
  "related_features": ["cefr-levels", "level-assessment", "study-plan", "grammar", "vocabulary", "reading", "listening", "writing", "speaking"],
  "limitations": ["Adults only; requires a level placement before its tile appears", "The level check tests A1-C1, while the path defines up to C2", "Path content is static bundled JSON; no live human teaching"],
  "source_files": ["path.json", "server/content.js", "web/app/main-mid.js", "web/app/src/home/studyPlan.ts", "server/views/page.html"]
}
```

## 1. Overview

The Learning Path is the `pathpanel` section ("Learning path — مسیر یادگیری"), opened by the header `Path` tile (`#pathtoggle`). Its model and UI live in `web/app/main-mid.js` (`PathModel`, `Path`), with data from `path.json`.

## 2. Purpose

It is the structured course spine of the app: learners move level by level, complete lessons and exercises across skills, and pass a final level exam.

## 3. Target Users

Adults only. `PANEL_ON_OPEN.pathpanel` runs only when `!Experience.kids()`. The `Path` tile is hidden until a level check has produced a placement.

## 4. Navigation

Header tile `Path` (`#pathtoggle`) opens `#pathpanel` with `#pathbody`. The tile is `hidden` initially and shown with the placement level after the level check; the badge displays the level. Lessons/exams open inside the path panel; Home study-plan rows can link into path sections. Chat-name navigation also includes the path panel where mapped.

## 5. How It Works

`path.json` defines seven levels (`PRE`, `A1`, `A2`, `B1`, `B2`, `C1`, `C2`) and `courses` with units and lessons. Each course has title/blurb, units, lessons with goals/subskills, exercises, and an exam; the example PRE course has 6 units, 24 short lessons across six skills, and a 33-mark final exam built from the same simple items in a different order. `Path.open()` reads `path.json` on first open and renders the level list based on placement. Opening a level shows units/lessons and progress; opening a lesson shows explanation, examples, guided practice/exercises; exercises must be checked/passed to unlock the level exam; the exam shows questions and final result. Progress and exam results are stored locally and synced through path sync where available. `PathModel.grade` grades the exam; lesson exercises can produce per-item feedback and scores. Wrong items are recorded in the error log where applicable.

## 6. Available Capabilities

- Seven CEFR courses with units and short lessons.
- Lesson content with goals, explanations, examples, and practice.
- Exercises with checking and completion; exercises gate the exam.
- Final level exam with marks/questions and results.
- Lesson completion, unit progress, overall path progress, and placement badge.
- Integration with Home study plan and level result.

## 7. User Inputs

- Start/open a level; open units/lessons.
- Read examples; answer exercises/exam; check/submit.
- Move to next/previous lesson.

## 8. Outputs

- Level/unit/lesson navigation and content.
- Exercise/exam correctness, scores, pass state.
- Completion progress, error-log entries, exam result.
- Visible `Path` tile/badge after placement.

## 9. Access Requirements

Adult free and Premium; no Premium lock on the path panel. Requires a level-check placement for the tile to appear. Kids do not have the learning path.

## 10. Related Features

CEFR Levels, Level Assessment, Study Plan, Home Dashboard, Grammar, Vocabulary, Reading, Listening, Writing, Speaking, Review.

## 11. Limitations

- Adult-only and gated behind placement.
- `C2` exists in the path but the level assessment tests only through C1; placement into path uses the level result and Synced placement logic.
- Course content is finite shipped JSON; no live classes or teacher grading.
- Writing/speaking exercises within the path depend on available exercise data and device speech support; not every lesson includes every skill.
- The path may use a different lesson/exercise schema than Grammar/Books; exercise support is data-driven.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `path.json` (`levels`, `courses`)
- `server/content.js` (`/api/path`, `pathIndex`, `pathLevel`)
- `web/app/main-mid.js` (`PathModel`, `Path`, `PANEL_ON_OPEN.pathpanel`, `pathtoggle`, lesson/exercise/exam handlers)
- `web/app/src/home/studyPlan.ts` (`PATH_ID`, tier rules)
- `server/views/page.html` (`#pathtoggle`, `#pathpanel`, `#pathbadge`)
