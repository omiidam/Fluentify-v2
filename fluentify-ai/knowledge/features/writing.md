# Writing

```json
{
  "feature_id": "writing",
  "name": "Writing",
  "category": "learning",
  "description": "Writing practice exists inside the level check (short writing tasks), weekly quiz paragraph, grammar/book exercises, and kids sentence builder; there is no standalone adult Writing panel.",
  "target_users": ["adults", "kids"],
  "implementation_status": "PARTIALLY_IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Level", "Writing section", "Header", "Grammar / Books lesson exercises"],
  "capabilities": ["Level-check short writing tasks with rubric", "Weekly quiz paragraph writing", "Kids sentence builder", "Grammar/Books typed exercises", "Chat corrections in writing mode"],
  "user_inputs": ["Type writing responses", "Submit level-check writing/quiz paragraph"],
  "outputs": ["Rubric-based writing marks in level check", "AI/summary feedback", "Sentence-builder feedback"],
  "related_features": ["level-assessment", "weekly-quiz", "exercises", "ai-assistant", "review"],
  "limitations": ["No dedicated adult Writing panel or course", "Not all exercises are free-form writing; many are controlled answers", "Writing evaluation depends on the AI gateway; local marking is rubric-based"],
  "source_files": ["level_test.json", "web/app/src/level/Level.ts", "server/assessment.js", "web/app/main-mid.js", "web/app/kids-tools.js", "web/app/src/grammar/", "books.json"]
}
```

## 1. Overview

Writing is not a separate top-level panel in Fluentify. Verified writing practice appears in several places: level-check writing tasks, the weekly quiz paragraph, typed Grammar/Books exercises, chat writing mode, and the kids' sentence builder.

## 2. Purpose

It develops written accuracy and production through guided tasks and typed answers integrated into assessment and practice.

## 3. Target Users

Both Adults and Kids, through different routes. Adults have level-check writing, weekly paragraph, grammar/book exercises and chat; kids have the sentence builder and typed kid exercises.

## 4. Navigation

Writing tasks open from their host feature:

- `Level` panel → adaptively administered test includes a writing section (`writing` view), with one task per tested band A1–C1.
- `Grammar` panel and `Books` panel → lesson practice/exercises.
- Practical writing mode in `Fluenty` chat (the `نوشتن` mode).
- Weekly quiz panel (`wqpanel`) → paragraph task.
- Kids tools → `Sentence builder` (`sbpanel`).

## 5. How It Works

The level check uses a fixed writing rubric: five tasks, one per tested band A1–C1; each task is marked out of 4 points for enough words, enough sentences, required linking, and a spot check. Writing scale by band requires 20 words/3 sentences at A1 up to 90 words/6 sentences at C1. The completed sitting sends writing text to the server; the AI evaluator produces skill feedback and the study plan. The weekly quiz includes a short paragraph. Grammar practice items are typically typed fill-in/transform answers; Books lessons have typed exercises. Kids' sentence builder arranges words into a sentence with a Persian hint.

## 6. Available Capabilities

- Level-check writing tasks with deterministic rubric points and AI narrative feedback.
- Weekly quiz paragraph practice.
- Typed grammar/lesson exercises and chat correction.
- Kids sentence builder with drag/tap ordering and hints.

## 7. User Inputs

- Type short writing answers/texts.
- Complete sentence-builder ordering.
- Submit to evaluation or quiz.

## 8. Outputs

- Local rubric marks and word/sentence counts for level writing.
- AI evaluation/feedback when the gateway is available (local result remains if not).
- Sentence-builder correctness and progress.

## 9. Access Requirements

All writing surfaces are reachable on free and Premium accounts; level check and weekly quiz have no Premium lock. Level check is adults-only; kids use their tools. AI evaluation requires the server gateway; local rubric results work without it.

## 10. Related Features

Level Assessment, Weekly Quiz, Practice Exercises, AI Assistant, Review, Sentence Analyzer.

## 11. Limitations

- **Working:** level-check writing rubric and AI feedback, sentence-builder, typed exercises, chat correction.
- **Missing:** no standalone adult Writing panel, no essay editor, no writing course library, no independent teacher grading.
- Writing evaluation quality depends on the AI gateway; without it, only the deterministic local result/plan remains.
- The weekly quiz is only available when enough weekly items exist and its time window is open.

## 12. Implementation Status

`PARTIALLY_IMPLEMENTED`

## 13. Source References

- `level_test.json` (`rubric`, `writingScale`, writing items)
- `server/assessment.js` (`collectPayload`, `buildSystemPrompt`, `buildEvaluation`, `buildStudyPlan`)
- `web/app/src/level/Level.ts` (`writingIds`, `writingResult`)
- `web/app/main-mid.js` (Weekly quiz, lesson exercises)
- `web/app/kids-tools.js` (sentence builder)
- `server/views/page.html`, `grammar.json`, `books.json`
