# CEFR Levels in Fluentify

Fluentify uses seven CEFR-aligned bands. The identifiers come from `level_test.json`, `path.json`, `studyPlan.ts`, and `server/ai.js`.

| Band ID | Display name (English) | Persian name | Level check | Learning path |
|---|---|---|---|---|
| `PRE` | Pre-A1 / Absolute beginner | مبتدی مطلق | Not tested directly; assigned when the result falls below A1 (`Pre-A1`) | Yes |
| `A1` | Beginner | مبتدی | Tested (core band) | Yes |
| `A2` | Elementary | پایه | Tested (core band) | Yes |
| `B1` | Intermediate | میانی | Tested (core band) | Yes |
| `B2` | Upper intermediate | میانی بالا | Tested if core evidence opens it | Yes |
| `C1` | Advanced | پیشرفته | Tested if B2 evidence opens it | Yes |
| `C2` | Proficient | تسلط | Not tested by the level check; defined in bands, path, and tutor level guidance | Yes |

## Level Check vs Path

- The level check tests **A1, A2, B1, B2, C1**. Its AI output shape allows `Pre-A1` through `C1`. A score below the A1 cutoff is reported as Pre-A1.
- The learning path contains courses for **PRE, A1, A2, B1, B2, C1, C2** (`path.json`).
- The AI tutor has level guidance for `PRE`, `A1`, `A2`, `B1`, `B2`, `C1`, `C2`; `PRE` and `A1` use the beginner guide, B1/B2 intermediate, C1/C2 advanced. Learners without a check get the default simple-English guide.

## Assessment Definitions

Each tested band has can-do descriptors in `level_test.json` for eight skills: grammar, vocabulary, reading, listening, interaction, mediation, writing (assessed), and speaking (practice, not scored). Bronze/silver/gold wording is not part of the level system; do not invent extra bands.

## Study Plan and CEFR

The study plan uses the overall band to set plan length and allowed section tiers:

- Pre-A1/A1: 3 sections, only tier 0 sections.
- A2: 4 sections, tiers 0–1.
- B1/B2: 5 sections, tiers 0–1.
- C1/C2: 6 sections, tiers 0–2.

## Accuracy Notes

- Do not tell a user that the level check measures C2; it measures A1–C1.
- The level check includes speaking practice, but speaking is not scored.
- A result's overall band is derived from the share of the whole administered paper, not from a single skill.

## Source References

- `level_test.json` (`bands`, `testedBands`, `skills`, `method`, `blueprint`)
- `path.json` (`levels`, `courses`)
- `web/app/src/home/studyPlan.ts`
- `server/ai.js` (`LEVELS`, `levelGuide`)
- `server/assessment.js` (`BANDS`, `normalizeBand`, `buildSystemPrompt`)
