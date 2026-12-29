# Review and Mastery

```json
{
  "feature_id": "review",
  "name": "Review and Mastery",
  "category": "learning",
  "description": "Saved-word and repeated-mistake review with due items, streaks, mastery counts, and a kids five-word daily review.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Review"],
  "capabilities": ["See due review items", "Practice saved words and mistakes", "Track mastery, streaks, and review history", "Kids daily five-word review with pictures and audio"],
  "user_inputs": ["Open Review", "Answer/flashcard review items", "Save/remove words from other panels"],
  "outputs": ["Due queue", "Review feedback/mastery updates", "Progress counts", "Saved list and wrong/unclear feedback loop"],
  "related_features": ["vocabulary", "sentences", "weekly-quiz", "progress-tracking", "study-plan", "exercises"],
  "limitations": ["Adult review list and kids daily review are separate implementations", "Review is stored locally/device-synced, not a server-spaced-repetition scheduler", "Due items depend on saved words/mistakes, so a new learner may have none"],
  "source_files": ["web/app/src/review/", "web/app/main-core.js", "web/app/main-late.js", "web/app/main-mid.js", "web/app/kids-tools.js", "server/views/page.html"]
}
```

## 1. Overview

Review is the learner's spaced review system for saved words and repeated mistakes. Adults see the `rpanel` section ("Your review list — فهرست مرور") from the `Review` header tile; kids get a daily five-word review tool ("Daily review — مرور ۵ واژه") plus kid review access from the home/tools.

## 2. Purpose

It helps learners revisit exactly the words and mistakes they need to practice, instead of only seeing new content.

## 3. Target Users

Both, with separate experiences. Adults use the review deck (`web/app/src/review/`, mounted by `adults.js`). Kids use `KidsTools.review` with pictures and recorded audio.

## 4. Navigation

- Adults: header `Review` (`#rtoggle`) opens `#rpanel`; `PANEL_ON_OPEN.rpanel` calls `AdultsUI.review.open()`. Home also shows a due-review card.
- Kids: the kid home/account tools open the daily review panel (`krpanel`, `KidsTools.review.open()`); the header `Review` tile is also present in the kids layout.

## 5. How It Works

`ChatMemory`/`Mastery` in `main-core.js` records words, corrections, repeated mistakes, review outcomes, streaks, and mastery counts in localStorage. It builds due review items and feeds them to the chat prompt when relevant. The adult Review deck shows due items and lets learners answer/review; mastery updates after correct use and reports `mastered/total` for words and mistakes. Kids' daily review selects five words for the day, shows a picture and audio, and records mastery in `KidsProgress`. The weekly quiz also uses learned items from the week.

## 6. Available Capabilities

- Due review queue from saved words and repeated mistakes.
- Adult review deck with review answers, mastery/streak tracking, and "what slips" error-log integration.
- Save words/phrases to review from vocabulary, stories, reading, sentences, chat, and word cards.
- Mark chat answers as wrong/unclear; feedback is reused to change explanations and kept on the server for tuning.
- Kids daily review of five words with picture/audio and local progress.

## 7. User Inputs

- Open the review list; answer/rate items.
- Save or remove words from content panels/chat.
- For kids, use the daily review controls.

## 8. Outputs

- Due count and review cards.
- Mastery/streak/progress updates.
- Review context passed to the AI tutor (due items, mastered items, weaknesses).
- Kids stars/progress updates and parent report data.

## 9. Access Requirements

Available to adult free and Premium accounts and to kids; no Premium gate on review. Uses local storage; account sync can copy records when signed in online. Review list capacity/due rules are local and small (prompt uses up to a few items).

## 10. Related Features

Vocabulary, Sentences, Weekly Quiz, Progress Tracking, Study Plan, Exercises (What slips), Kids Mode, AI Assistant.

## 11. Limitations

- No server-side spaced-repetition algorithm or cross-device scheduling guarantee; sync is record-based.
- Kids and adults have separate review surfaces and storage paths.
- It only reviews items the learner has saved or missed; it does not generate arbitrary review content.
- Chat tokens and review items use local device data unless synced; clearing browser data loses local progress.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/src/review/deck.ts`, `ReviewPanel.tsx`, `ReviewButton.ts`, `mastery.ts`, `mount.tsx`, `types.ts`
- `web/app/main-core.js` (`ChatMemory`, `learnerContext`, mastery helpers)
- `web/app/main-late.js` (review panel toggles/actions)
- `web/app/main-mid.js` (`PANEL_ON_OPEN.rpanel`, `PANEL_ON_OPEN.krpanel`, `rtoggle`)
- `web/app/kids-tools.js` (`KidsProgress`, `KidsTools.review`)
- `server/views/page.html` (`#rpanel`, `#krpanel`)
