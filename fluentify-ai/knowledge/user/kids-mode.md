# Kids Mode

```json
{
  "feature_id": "kids-mode",
  "name": "Kids Mode",
  "category": "user",
  "description": "Child experience for learners under 15 with kid home, kid content, games, tools, stars, and a parent report; adult lesson locks are bypassed.",
  "target_users": ["kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Home"],
  "capabilities": ["Kid home with stars and continue card", "Kid vocabulary, grammar, reading, stories, listening, sentences", "Hero Quest, Word Quest, Crossword", "Daily review, sentence builder, say the word, story maker, parent report", "Age tiers young/mid/older"],
  "user_inputs": ["Age under 15 or band switch", "Tap kid activities/games"],
  "outputs": ["Kid-themed home and panels", "Stars/badges/words progress", "Parent report"],
  "related_features": ["kids-tools", "kids-games", "user-categories", "adults-mode", "account"],
  "limitations": ["No level check, learning path, books, practice drills, or adult review deck", "Separate small kid content set", "No separate parent login; parent report is on-device", "Free/Premium lesson locks bypassed; no paid kids plan"],
  "source_files": ["web/app/src/account/Experience.ts", "web/app/main-mid.js", "web/app/kids-tools.js", "web/app/kids-account.js", "kids.json", "server/views/page.html"]
}
```

## 1. Overview

Kids Mode is the child-facing experience (`body.kids`) selected when the learner account band is `kids` (age under 15). The header changes to the kid layout, `Home` opens My home (`kpanel`), and kid versions of panels use `kids.json`.

## 2. Purpose

It provides age-appropriate English practice and games in a simple, colorful experience with progress stars and a parent report.

## 3. Target Users

Kids under 15. Presentation tiers: `young` (<8), `mid` (8–11), `older` (12–14).

## 4. Navigation

- Header `Home` (`#hometoggle`, kid branch) → My home (`kpanel`).
- Kid tools open from the kid home and the kids account area: Daily review, Sentence builder, Say the word, Story maker, Parent report.
- Header tiles: `Home`, `Fluenty`, `Review`, `Today`, `Vocab`, `Grammar`, `Listen`, `Say`, `Reading`, `Stories`, `Analyze`, `Account`, `Quest`, `Letters`, `Puzzle`.
- Hidden/absent for kids: `Books`, `Level`, `Path`, `More` is hidden by default.

## 5. How It Works

`Experience.current()` derives `kids` from the local account band or age. `Experience.paint()` toggles the `body.kids` class and one of `kids-young`, `kids-mid`, `kids-older`; in kids mode the theme is forced to light. The page bundle loads `kids-account.js` instead of `adults.js` when `window.__FF_BAND === 'kids'`. Panel hooks branch on `Experience.kids()`: vocabulary uses kid themes, grammar uses kid mini lessons, listening/reading/stories use kid sets, sentences uses kid phrases, analyzer uses kid rendering, home uses `Kids.home()`. The kid home paints greeting, stars (out of 5), word of the day, continue card, tools and games from `kids.json` and `KidsProgress`. The kids layer also wraps chat replies for kid presentation/safety text (`kids.json.chat` welcome/praise/safety/starters).

Lesson access: `lessonPlan()` returns all open when `body.classList.contains('kids')`, so adult free-premium lesson locks do not restrict kids. Premium overlays are disabled in kids mode (`FluentifyOfflinePremium || body.kids` checks). The kid account screen is rendered by `kids-account.js`/shared account components.

## 6. Available Capabilities

- Kid home: stars, greeting, word of the day, continue card, tools/games.
- Kid vocabulary, mini grammar, short reading, stories, listening clips, phrases, sentence analysis.
- Daily five-word review, sentence builder, say-the-word, story maker, parent report.
- Hero Quest (18 missions), Word Quest (118 words), Crossword (7 puzzles).
- Kid progress: words, days, time, stories, review history, badges; parent progress report.
- Age-based presentation tiers.

## 7. User Inputs

- Use kid activities/games; speak/arrange/select answers.
- Parent opens the parent report and may print/certificate.

## 8. Outputs

- Kid panel content, audio, feedback.
- Stars, badges, collected words, story/review counts.
- Parent report in Persian.

## 9. Access Requirements

For learners under 15 (or accounts switched to the `kids` band). No Premium gate; all kid features are open. No server account is strictly required for local use, but a server account is used when online/registered. Speech activities need microphone/recognizer support.

## 10. Related Features

Kids Games, Kids Tools, User Categories, Adults Mode, Account, Review, Vocabulary, Speaking.

## 11. Limitations

- No level check, learning path, books library, weekly quiz, adult practice drawer, or adult review deck.
- Content sets are small (`kids.json`: 15 words, 8 mini grammar lessons, 4 stories, 4 reading, 5 listening, 5 phrase journeys; games from separate files).
- No paid kids subscription tier; lesson locks are bypassed.
- No separate parent login/account; parent report is local and printable only.
- Kids' progress is stored locally and only synced if included in cloud sync; no teacher/parent web dashboard.
- Speech/story tools depend on available device recognition and bundled speech assets.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/account/Experience.ts`
- `web/app/main-mid.js` (kids layer, `PANEL_ON_OPEN` kid branches, `PANEL_ON_OPEN.kpanel`, kid tool hooks, `LessonPlan` kid bypass)
- `web/app/main-core.js` (`lessonPlan` kids branch)
- `web/app/kids-tools.js`, `web/app/kids-account.js`
- `web/app/kids.css`, `kids.json`
- `server/views/page.html`, `server/page.js`, `server/api.js` (registration audience)
