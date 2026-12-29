# Reading

```json
{
  "feature_id": "reading",
  "name": "Reading Strategies",
  "category": "learning",
  "description": "Reading strategies with passages, line-by-line audio, vocabulary support, and comprehension questions.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Reading"],
  "capabilities": ["Read strategy lessons", "Follow passage with audio", "Inspect vocabulary and save words", "Answer comprehension questions", "Free first strategy only in limited mode"],
  "user_inputs": ["Choose a strategy", "Play audio", "Read passage", "Tap words", "Answer questions"],
  "outputs": ["Strategy lesson", "Passage with audio/translation support", "Question feedback", "Progress and review entries"],
  "related_features": ["stories", "books", "vocabulary", "study-plan", "level-assessment", "review"],
  "limitations": ["Default limited mode opens only the first strategy for free adults", "Kids have their own short reading set", "First strategy is fixed for limited mode (not controlled by the shared N)"],
  "source_files": ["reading.json", "reading_loop.json", "server/content.js", "web/app/src/reading/Reading.ts", "web/app/src/reading/listen.ts", "web/app/main-core.js", "web/app/main-mid.js", "server/views/page.html"]
}
```

## 1. Overview

Reading is the `rdpanel` section ("Reading strategies — راهبردهای خواندن"). The adult Reading module renders strategies and passages; kids use `Kids.reading()`.

## 2. Purpose

It teaches reading strategies and gives graded passages with audio, vocabulary help, and comprehension questions.

## 3. Target Users

Both. Adults have 10 strategies, 10 practices, 1 reading per strategy, 1,975 words, and 140 questions in `reading.json`; kids have a shorter reading set in `kids.json`.

## 4. Navigation

Header tile `Reading` (`#rdtoggle`) opens `#rdpanel` with `#rdbody`. `PANEL_ON_OPEN.rdpanel` mounts the adult Reading module or calls `Kids.reading()`.

## 5. How It Works

`/api/reading` returns the strategy catalog with gating. Each strategy has metadata (icon, level, title, blurb, minutes, counts), lesson content, and passage/questions in the reading data/loop (`reading_loop.json`). Limited mode opens the first strategy only for free adults; locked items send metadata shells without passages/questions. The Reading UI supports reading, line audio via the shared player/listen module, translation/word taps, saving words, and answering questions. The client applies the same gate before rendering and filters `reading_loop` passages to open strategies.

## 6. Available Capabilities

- Browse strategy cards with level, duration, word/question counts.
- Strategy lesson and passage reading.
- Sentence/line audio playback with follow-along transcript.
- Word meaning lookup and save to review where available.
- Comprehension questions with feedback and completion tracking.
- Kids: short reading activities with simple questions.

## 7. User Inputs

- Pick a strategy; read and listen.
- Tap words and use audio/translation controls.
- Select question answers; mark words/save to review.

## 8. Outputs

- Learning text and audio.
- Answer feedback/scores where questions exist.
- Progress record and review entries.

## 9. Access Requirements

Free and Premium. Adult `reading` policy defaults to `limited`; limited mode always opens the first strategy only (`READING_FREE_STRATEGIES = 1`), independent of the shared free count. Premium/open sees all. Kids bypass the adult gate.

## 10. Related Features

Mini Stories, Books, Vocabulary, Review, Study Plan, Level Assessment (reading), Today's English.

## 11. Limitations

- Free adults see only one strategy in limited mode.
- The available number of strategies/passages is fixed by the shipped JSON; no user upload or arbitrary reading text.
- Audio playback availability follows the shipped audio data/browser voice.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `reading.json`, `reading_loop.json`
- `server/content.js` (`reading`, `readingLoop`, gating)
- `server/lessons.js`
- `web/app/src/reading/Reading.ts`, `listen.ts`, `mount.ts`, `dom.ts`, `types.ts`
- `web/app/main-core.js` (`applyReadingGate`, `applyReadingLoopGate`)
- `web/app/main-mid.js` (`PANEL_ON_OPEN.rdpanel`, `rdtoggle`)
- `web/app/kids-tools.js`
- `server/views/page.html` (`#rdpanel`)
