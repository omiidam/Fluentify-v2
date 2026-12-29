# Today's English

```json
{
  "feature_id": "todays-english",
  "name": "Today's English",
  "category": "learning",
  "description": "A daily word, expression, and conversation selected deterministically from the local calendar date.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Today"],
  "capabilities": ["Show the day's word, expression and conversation", "Change with local date", "Play audio and review related items"],
  "user_inputs": ["Open the Today panel", "Use audio/review controls"],
  "outputs": ["Three daily cards", "Date line", "Progress bar/counts"],
  "related_features": ["vocabulary", "sentences", "review"],
  "limitations": ["Adult Home/today UI; kids' home uses its own word of the day", "Selection is local-date based, not personalized to level"],
  "source_files": ["web/app/src/today/Today.tsx", "web/app/src/today/store.ts", "daily.json", "web/app/main-mid.js", "server/views/page.html"]
}
```

## 1. Overview

Today's English is the `dpanel` section opened by the header `Today` tile (`#dtoggle`). Its root is `#dapp`, drawn by the TypeScript Today module.

## 2. Purpose

It gives the learner a small daily English habit: one word, one expression, and one conversation that change at local midnight.

## 3. Target Users

Adults. The daily rotation is available from the adult header and dashboard; kids use the kid home word and tools.

## 4. Navigation

Header tile `Today` (`#dtoggle`) opens `#dpanel` ("Today's English — انگلیسی امروز"). The panel repaints on every open through `AdultsUI.today.open()`.

## 5. How It Works

The day's items are chosen by a pure rotation from `daily.json` using the local calendar date (`dayKey`) with separate salts for words, expressions, and conversations. The rotation uses the same deterministic scheme documented for the page, the CLI, and the offline APK. The panel shows three numbers, the date, a bar, three cards, a footnote, and a switch. Opening the panel asks the Today module to repaint because the date may have changed since last view.

## 6. Available Capabilities

- Word of the day with Persian meaning and playback/save interactions where available.
- Expression of the day.
- Conversation of the day with listening/speaking support.
- Local-date rollover; no server request is required for selection.

## 7. User Inputs

- Open `Today`.
- Interact with the word/expression/conversation cards (play audio, save/review where controls exist).

## 8. Outputs

- Daily three-item card set with English/Persian text and audio where available.
- Consistent content across devices for the same local date.

## 9. Access Requirements

Available to free and Premium adult accounts; no premium gate. It can work offline because `daily.json` is bundled, though `/api/daily` is a gated content route for online sync.

## 10. Related Features

Vocabulary, Sentences, Review, Listening, Home.

## 11. Limitations

- The daily choice is date-based; it does not adapt to CEFR level or interests.
- The rotation is not a separate server-side recommendation engine.
- Kids do not use this adult Today module; their home supplies kid-facing daily content.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/today/Today.tsx`, `web/app/src/today/store.ts`, `web/app/src/today/ports.ts`, `web/app/src/today/mount.tsx`
- `daily.json`
- `server/content.js` (`daily`, `/api/daily`)
- `web/app/main-mid.js` (`PANEL_ON_OPEN.dpanel`, `dtoggle`, daily rotation)
- `server/views/page.html` (`#dpanel`)
