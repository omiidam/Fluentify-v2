# Level Assessment (Level Check)

```json
{
  "feature_id": "level-assessment",
  "name": "Level Assessment",
  "category": "learning",
  "description": "A one-time adaptive English placement check covering grammar, vocabulary, reading, listening, interaction, mediation, and writing (speaking practiced but unscored), with local scoring, AI evaluation, and a study plan.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Level"],
  "capabilities": ["Adaptive A1 to C1 paper", "Objective question types: MCQ, cloze, ordering, error correction, transformation", "Short writing tasks marked by rubric", "Speaking practice unscored", "Local score and banding", "AI evaluation with strengths, weaknesses, advice and evidence", "Personalized study plan and certificate/path sync"],
  "user_inputs": ["Answer objective questions", "Write short writing tasks", "Optional speaking practice", "Submit/continue"],
  "outputs": ["Overall CEFR band and skill bands", "Confidence/completion/time", "AI evaluation and evidence", "Study plan", "Path placement and badge/certificate"],
  "related_features": ["cefr-levels", "study-plan", "learning-path", "writing", "speaking", "home-dashboard"],
  "limitations": ["Adults only; kids have no level check", "C2 is not tested; speaking is unscored", "AI evaluation can take up to 10 minutes and requires the server gateway; local result remains valid if it fails", "Intended as a one-time placement, not a repeatable exam"],
  "source_files": ["level_test.json", "server/assessment.js", "server/api.js", "web/app/src/level/Level.ts", "web/app/src/level/mount.ts", "web/app/src/level/types.ts", "web/app/main-mid.js", "server/views/page.html"]
}
```

## 1. Overview

Level Assessment is the adult `lvlpanel` section ("Level check — سنجش سطح"), opened by the header `Level` tile (`#lvltoggle`). It is implemented by `web/app/src/level/Level.ts` and the server `server/assessment.js`.

## 2. Purpose

It places an adult learner at a CEFR level and gives a personalized study plan based on measured strengths and weaknesses.

## 3. Target Users

Adults only. The panel hook mounts only when `!Experience.kids()`; kids have no level check.

## 4. Navigation

Adult header tile `Level` (`#lvltoggle`) opens `#lvlpanel`; `PANEL_ON_OPEN.lvlpanel` calls `window.Level.mount()`. The panel runs intro → test → writing → practice → result views. It can also be opened by chat-name navigation (`SECTIONS.level`).

## 5. How It Works

The bank (`level_test.json`) has 67 items: 65 administered across A1–C1 (13 per band: grammar 3, vocabulary 3, reading 2, listening 2, interaction 1, mediation 1, writing 1) plus 2 speaking practice items. Question types are `mcq`, `cloze`, `order`, `error`, `transform`, `shortwriting`, and `speaking`.

The paper is adaptive: everyone answers the three core bands A1, A2, B1; strong core evidence opens B2; strong B2 opens C1. Results are read from the share of correct answers across the administered paper, with cutoffs 0.16, 0.34, 0.52, 0.70, 0.88 (for 65 questions: 11=A1, 23=A2, 34=B1, 46=B2, 58=C1). Each skill uses the same fractions of its own total with a standard-error margin. Writing has one task per band; each is marked on 4 points (enough words, enough sentences, required linking, spot check) and is worth up to one question. Speaking is not scored. The bank says 45 minutes with an expected 25–45 minute range.

The completed sitting posts result, answers, and writing to `/api/v1/intelligence/assessment/sitting`; the server stores it, returns a pending sitting, and evaluates asynchronously with the AI gateway. The page polls `GET /api/v1/intelligence/assessment/sitting/:id`. The evaluator uses the questions/answers/answer key to return JSON with overall, summary, per-skill strengths/weaknesses/advice, evidence tasks/limits/note, and a study plan. If the gateway fails, the sitting is marked failed and the local result/deterministic plan remain usable; an admin can retry.

## 6. Available Capabilities

- Adaptive banded route with A1–C1 tested.
- Multiple objective question types and typed writing answers.
- Local immediate scoring/banding and skill breakdown.
- AI evaluation with evidence and advice, asynchronous polling, up to 10-minute wait.
- Personalized study plan saved with the sitting and linked to Home.
- Local storage of the result (`fluentify.level.v2.result`), path sync, badge, and certificate sheet.
- Result display includes stage/route, completion, confidence, minutes, skill bands, strengths/weaknesses/advice.

## 7. User Inputs

- Start the check (intro) and answer questions; continue through the test.
- Type writing responses.
- Optional speaking practice.
- Submit; wait for AI evaluation; review results/plan.

## 8. Outputs

- Overall band from Pre-A1 to C1 and skill bands.
- Evaluation summary, strengths, weaknesses, advice, evidence, limits, note.
- Study plan with selected sections and reasons.
- Local result record, path placement, certificate/badge, account/profile skill display.

## 9. Access Requirements

Available to adult free and Premium accounts; no Premium lock. Kids cannot use it. The sitting endpoint accepts anonymous/device-key callers as well as signed-in users; the AI evaluation requires server gateway connectivity. It is marked `oneTime: true` (placement paper), though the local flow supports saved attempts.

## 10. Related Features

CEFR Levels, Study Plan, Learning Path, Home Dashboard, Writing, Speaking, Account/Certificate, AI evaluation.

## 11. Limitations

- Tests A1–C1 only; C2 is not tested. Speaking is unscored and has 2 practice items only.
- One-time placement design; not intended for repeated daily testing.
- AI feedback is asynchronous and can take up to 10 minutes; if the AI gateway fails there is no AI narrative, but the local result/plan remain.
- Writing is rubric-marked, not human-graded.
- Kids have no level check.
- `overall` output in the AI JSON schema allows Pre-A1 through C1; the model prompt says evaluations use only the supplied evidence.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `level_test.json` (`items`, `blueprint`, `bands`, `skills`, `method`, `rubric`, `writingScale`)
- `server/assessment.js` (`createSitting`, `startEvaluation`, `buildSystemPrompt`, `evaluateSitting`, `buildEvaluation`, `buildStudyPlan`)
- `server/api.js` (`/intelligence/assessment/sitting`, `/study-plan`)
- `web/app/src/level/Level.ts`, `mount.ts`, `types.ts`
- `web/app/main-mid.js` (`PANEL_ON_OPEN.lvlpanel`, `lvltoggle`, level ports)
- `server/views/page.html` (`#lvlpanel`)
