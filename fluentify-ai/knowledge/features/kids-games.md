# Kids Games (Hero Quest, Word Quest, Crossword)

```json
{
  "feature_id": "kids-games",
  "name": "Kids Games",
  "category": "learning",
  "description": "Three kids-only learning games: Hero Quest adventure missions, Word Quest letter puzzle, and Crossword picture puzzles.",
  "target_users": ["kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Quest / Letters / Puzzle"],
  "capabilities": ["Play Hero Quest missions", "Solve Word Quest letter puzzles", "Solve seven crossword puzzles", "Earn badges/ranks and local progress", "Collect words"],
  "user_inputs": ["Tap/choose game answers", "Complete missions/puzzles"],
  "outputs": ["Mission/puzzle progress", "Badges/ranks/stars", "Collected words and play time"],
  "related_features": ["kids-mode", "kids-tools", "vocabulary"],
  "limitations": ["Kids only; adults cannot open these panels", "Games are static bundled content with local progress", "Not multiplayer and no server leaderboard"],
  "source_files": ["heroquest.json", "wordquest.json", "web/app/heroquest.js", "web/app/wordquest.js", "web/app/crossword.js", "web/app/main-mid.js", "server/views/page.html"]
}
```

## 1. Overview

Kids Games are three separate kid-only panels: Hero Quest (`hqpanel`, "Hero Quest — سفر قهرمان"), Word Quest (`wrqpanel`, "Word Quest — جست‌وجوی واژه"), and Crossword (`cwpanel`, "Crossword — جدول کلمات"). The header labels are `Quest`, `Letters`, and `Puzzle`.

## 2. Purpose

They turn vocabulary and spelling practice into short games for children, with badges, stars, and missions.

## 3. Target Users

Kids only. Every panel hook starts with `if (Experience.kids())`; the panel names state that adults never reach them.

## 4. Navigation

- Kids header: `Quest` (`#hqtoggle`) → `#hqpanel`; `Letters` (`#wrqtoggle`) → `#wrqpanel`; `Puzzle` (`#cwtoggle`) → `#cwpanel`.
- Games can also be linked from the kids home/continue area where present.
- Hero Quest data: `heroquest.json` (18 missions, 6 badges, 6 ranks); Word Quest: `wordquest.json` (7 levels, 8 worlds, 118 words, 12 badges); Crossword is hardcoded with seven puzzles in `web/app/crossword.js`.

## 5. How It Works

`PANEL_ON_OPEN` loads the game JSON with `loadGame(...)` and opens the game module: `Quest.open()` (Hero Quest), `WordQuest.open()`, or `Crossword.open()`. Each game keeps its own local progress and records play in the kids progress store (`KidsProgress`) for stars, badges, words collected, and time. Games are available offline from bundled data.

## 6. Available Capabilities

- Hero Quest: mission map, ranks, badges, interactive mission questions.
- Word Quest: letter/word puzzle across 7 levels and 8 worlds with 118 words.
- Crossword: seven picture-word puzzles with grid input.
- Progress/stars/badges saved locally; Word Quest can show collected word cards.

## 7. User Inputs

- Select missions/levels/puzzles.
- Type/select letters and answers.
- Collect rewards/continue.

## 8. Outputs

- Game state, hints, correctness feedback.
- Stars, badges, ranks, words learned, and play time in kids progress.
- Parent report data includes activity and words.

## 9. Access Requirements

Kids mode only; free/Premium distinction does not gate these games. Adults never see the tiles; hooks return early for adults. No network needed.

## 10. Related Features

Kids Mode, Kids Tools (daily review, parent report), Vocabulary, Kids progress.

## 11. Limitations

- Kids only; adult accounts cannot access.
- Single-player local games; no server leaderboard, chat, or purchases.
- Games do not teach new grammar beyond their bundled word/mission content.
- Progress is stored on the device and synced only as part of app progress records where cloud sync supports it.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `heroquest.json`, `wordquest.json`, `web/app/crossword.js`
- `web/app/heroquest.js`, `web/app/wordquest.js`
- `web/app/main-mid.js` (`PANEL_ON_OPEN.hqpanel`, `wrqpanel`, `cwpanel`; `hqtoggle`, `wrqtoggle`, `cwtoggle`)
- `server/views/page.html` (`#hqpanel`, `#wrqpanel`, `#cwpanel`)
