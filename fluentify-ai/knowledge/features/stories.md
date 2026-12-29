# Mini Stories

```json
{
  "feature_id": "mini-stories",
  "name": "Mini Stories",
  "category": "learning",
  "description": "A graded library of short English stories with Persian support, vocabulary, expressions, and audio.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Stories"],
  "capabilities": ["Browse stories by level", "Read story with line audio", "Show Persian translation and target vocabulary/expressions", "Save words to review", "Open stories from the Home/plan links"],
  "user_inputs": ["Choose a story by level", "Play audio", "Tap words/lines", "Save words"],
  "outputs": ["Story text with Persian support", "Audio playback", "Vocabulary/expression list", "Progress"],
  "related_features": ["reading", "vocabulary", "review", "study-plan", "level-assessment"],
  "limitations": ["Adults have 25 stories across five levels; kids have 4 separate stories", "The story library is static shipped content", "No AI-generated stories in the adult mini stories panel"],
  "source_files": ["stories.json", "server/content.js", "web/app/src/reading/Stories.ts", "web/app/main-mid.js", "web/app/kids-tools.js", "server/views/page.html"]
}
```

## 1. Overview

Mini Stories is the `stpanel` section ("Mini stories — داستان‌های کوتاه"). Adult stories are rendered by `Stories.ts`; kids use `Kids.stories()`.

## 2. Purpose

It builds reading and listening fluency with short, level-graded stories and vocabulary in context.

## 3. Target Users

Both. The adult `stories.json` has 25 stories across five word-length levels (Very easy 150–400 words, Easy 400–700, Medium 700–1200, Harder 1200+, Very hard 2000+; totals 5,750 words and 485 sentences). Kids have 4 simple stories.

## 4. Navigation

Header tile `Stories` (`#stoggle`) opens `#stpanel` with `#stbody`. `PANEL_ON_OPEN.stpanel` mounts adult stories or calls `Kids.stories()`. Stories can also be opened from Home plan rows/level links (`Stories.openStory`, `Stories.openLevel`).

## 5. How It Works

`/api/stories` serves `stories.json` (public static content, not in the gated route set). The adult module builds a level-filtered story shelf, opens a story reader with sentence/line audio, Persian translation, key words and expressions, and save-to-review controls. Kid stories use the kids layer with simpler content.

## 6. Available Capabilities

- Browse five story levels and open a story.
- Read bilingual story text with audio playback/follow.
- Target vocabulary and expressions in context; save words to review.
- Progress/completion tracking.
- Kids: four short stories with kid-friendly presentation.

## 7. User Inputs

- Pick a level and story.
- Play/pause audio; tap words/save; navigate between stories.

## 8. Outputs

- Story reader with text, translation support, audio and word data.
- Review list entries and progress.

## 9. Access Requirements

Free and Premium adult accounts; no section gate on `/api/stories` (not in `GATED`). Kids content accessible in kids mode. The panel is available to both experiences where the header tile is present.

## 10. Related Features

Reading strategies, Books, Vocabulary, Review, Study Plan, Level Assessment, Kids mode.

## 11. Limitations

- Static library; no story-writing or AI story generation in the adult panel.
- Kids' stories differ from the adult story library.
- Audio depends on the story/browser speech assets.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `stories.json`
- `server/content.js` (`/api/stories`)
- `web/app/src/reading/Stories.ts`
- `web/app/main-mid.js` (`PANEL_ON_OPEN.stpanel`, `stoggle`, story hooks)
- `web/app/kids-tools.js`
- `server/views/page.html` (`#stpanel`)
