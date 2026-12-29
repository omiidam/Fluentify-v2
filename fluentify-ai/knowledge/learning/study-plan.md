# Study Plan

```json
{
  "feature_id": "study-plan",
  "name": "Study Plan",
  "category": "learning",
  "description": "Personalized plan of app sections shown on the adult Home dashboard, built from the level result or fallback state, optionally refined by the AI planner, and reorderable by the learner.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Home", "Study plan card"],
  "capabilities": ["Build plan from level check", "Choose 3-6 existing sections by weakness", "AI refine plan once per assessment", "Reorder sections and restore evidence order", "Provisional fallback plans when no complete result exists", "Open plan rows directly"],
  "user_inputs": ["Take level check", "Reorder/pick plan rows", "Open a plan section"],
  "outputs": ["Ordered plan with section titles and reasons", "Fallback/provisional plan", "Saved local plan record and fingerprint"],
  "related_features": ["level-assessment", "home-dashboard", "learning-goals", "progress-tracking", "learning-path", "ai-assistant"],
  "limitations": ["Adults only", "Only uses the fixed section registry; cannot add new activities", "AI refinement requires server and a completed sitting; falls back to local plan", "One plan per assessment evaluation"],
  "source_files": ["web/app/src/home/studyPlan.ts", "web/app/src/home/Home.ts", "server/assessment.js", "web/app/main-mid.js"]
}
```

## 1. Overview

The Study Plan is the plan card on the adult Home dashboard. Its engine is `web/app/src/home/studyPlan.ts`; the server builds/stores a plan with level sittings in `server/assessment.js`.

## 2. Purpose

It turns level-check evidence into a short order of app sections the learner should use, with weak skills first and the learning path included.

## 3. Target Users

Adults only. Kids have no study plan or level check.

## 4. Navigation

Header `Home` → study plan card inside `#hpanel`. Plan rows open their section panel. The plan is not a separate route.

## 5. How It Works

The fixed section registry includes `gpanel` (grammar), `vpanel` (vocabulary), `rdpanel` (reading strategies), `lpanel` (listening), `dpanel` (today), `stpanel` (stories), `fpanel` (sentences), `bpanel` (books), `pathpanel` (learning path), plus `lvlpanel` (assessment continuation) and `rpanel` (review, fallback only). Each has skill tags and tier (0–2).

For a completed assessment, the local engine scores deficits from the measured skill bands/shares, chooses a plan size based on band (Pre-A1/A1=3, A2=4, B1/B2=5, C1/C2=6), and enforces a tier ceiling (Pre-A1/A1=0, A2/B1/B2=1, C1/C2=2). It always ends with `pathpanel`. The saved plan has `type: 'assessment'`, level, date, sections, fingerprint, order/base, assessment id, and evaluation version. When no assessment is available, fallback kinds apply: `incomplete` (continue level check), `beginner` (vocab, grammar, sentences), `declared` (sections for declared level + path), `returning`/`unavailable` (path if previously started, weakest section, review).

After an assessment, Home calls `StudyPlan.refine` → `POST /api/v1/study-plan` with device key and result timestamp. The server returns the stored AI plan if done; while pending it returns pending and the local plan stays. The AI prompt allows 3–6 section IDs ending with `pathpanel`; the server validates IDs, deduplicates, enforces tier ceiling, and falls back to deterministic sections if the AI list is invalid. Plan data is stored in `localStorage` under `fluentify.studyplan.v1`.

The learner can reorder sections with the plan's pick/place or order controls (`setOrder`) and restore the evidence order (`clearOrder`).

## 6. Available Capabilities

- Personalized plan card with section rows, reasons/order, reorder and restore.
- AI-refined plan order/reasons from the server once per evaluation.
- Fallback/provisional plan for beginners, returning learners, incomplete checks, or no result.
- Fingerprinting so new levels/evaluations replace old plans; reordering does not overwrite the learner's order.
- Direct row links to open sections.

## 7. User Inputs

- Complete the level check and wait for its evaluation.
- Reorder rows or restore evidence order.
- Tap a plan row.

## 8. Outputs

- Ordered plan sections with Persian titles (from the registry), plus fallback title/state.
- Server-provided section reasons when available.
- Local plan record and synced device key.

## 9. Access Requirements

Adult free and Premium accounts; no Premium lock. Works offline from the local engine; server refinement needs the API. Requires the adult Home dashboard.

## 10. Related Features

Level Assessment, Home Dashboard, Learning Goals, Progress Tracking, Learning Path, AI Assistant.

## 11. Limitations

- Only the fixed registry of existing panels; no custom tasks or arbitrary topics.
- AI plan is optional/best-effort; while pending or offline the local plan is used.
- The AI cannot invent section IDs; invalid plans fall back to deterministic sections.
- No manual add/remove of sections, only reorder and restore (the fixed algorithm owns the set).
- Kids do not have this plan.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/home/studyPlan.ts` (`SECTIONS`, `assemble`, `fallback`, `ensure`, `setOrder`, `clearOrder`, `refine`, `adopt`)
- `web/app/src/home/Home.ts` (plan card/render/reorder/refine call)
- `server/assessment.js` (`SECTIONS`, `deterministicSections`, `buildStudyPlan`, `studyPlanFor`)
- `server/api.js` (`POST /study-plan`, assessment sitting routes)
- `web/app/main-mid.js` (Home bridges)
