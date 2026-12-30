# Exercises and Practice

```json
{
  "feature_id": "practice-exercises",
  "name": "Practice Exercises",
  "category": "learning",
  "description": "Adult practice drawer with five activities (Word partners, Register, Dictation, Say it, What slips), plus lesson exercises and drills in Grammar and Books.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Chat screen", "Practice button", "Activity"],
  "capabilities": ["Practice word partners/collocations", "Practice formal/informal register", "Dictation with word-by-word marking", "Say it aloud with speech recognition feedback", "Re-ask missed questions via What slips", "Grammar and book lesson exercises/exams"],
  "user_inputs": ["Open Practice", "Choose an activity", "Type or speak answers", "Submit/check"],
  "outputs": ["Instant checking/feedback", "Missed items added to error log", "Drill completion and Home/review links"],
  "related_features": ["grammar", "books", "speaking", "writing", "review", "weekly-quiz", "progress-tracking"],
  "limitations": ["Practice drawer is adult-only; kids have their own tools", "Dictation/Say it need audio/speech support; without a recognizer Say it is limited", "Drills have no scored grade; they record misses and completion", "Questions come from shipped JSON and daily seeds"],
  "source_files": ["collocations.json", "register.json", "corrections.json", "web/app/main-mid.js", "web/app/main-core.js", "web/app/main-late.js", "server/views/page.html"]
}
```

## 1. Overview

Practice is the adult exercise system. The main entry is the floating Practice button (`#prfab`) on the chat screen, which opens a drawer (`#prdrawer`) listing five activities; each opens as a full panel page. Grammar and Books also include lesson exercises and exams.

## 2. Purpose

It gives short, repeatable practice over shipped content and the learner's own mistakes, with immediate feedback and a record of what slips.

## 3. Target Users

Adults. Practice is explicitly blocked for kids (`Practice.setOpen` returns when `body` has class `kids`; the control is hidden). Kids have separate tools (daily review, sentence builder, say the word, story maker). Grammar and Books exercises follow their own audience rules.

## 4. Navigation

- Chat screen: tap the floating Practice button (`#prfab`) → drawer `#prdrawer` with `#prdnav`.
- Choose an activity: Word partners (`coll`), Register (`reg`), Dictation (`dict`), Say it (`say`), What slips (`slip`).
- Each activity opens the `prpanel` page; Back returns to the activity list.
- Grammar lessons have practice/exam controls inside `gpanel`; Books lessons have exercises/exam inside `bpanel`.

## 5. How It Works

`Practice.load()` reads `collocations.json`, `register.json`, and `listening.json`; questions are seeded by the local date so the same day asks the same items. Word partners asks collocations ("heavy rain", not "strong rain"). Register asks formality level. Dictation plays a listening line and marks typed words. Say it has the learner read a sentence aloud and compares recognized words using STT. What slips draws missed questions from the error log. Misses are sent to the error log and appear in What slips/account progress. Grammar practice unlocks exams; Books exercises match lesson word/sentence content.

## 6. Available Capabilities

- Five adult drills with immediate answer feedback.
- Speech input via the bundled tinyasr English recognizer for dictation/say-it where supported.
- Error-log capture of missed items and recall questions.
- Grammar lesson practice and exam; Books lesson exercises and exam.
- Daily/repeatable seeds with no network requirement when content is bundled.

## 7. User Inputs

- Open Practice and select an activity.
- Type answers, choose options, play audio, or speak.
- Submit/check; move next or finish.

## 8. Outputs

- Correct/incorrect feedback and marked words/answers.
- Error log entries, completion state, and progress/history.
- Links to "What slips" and Home/account error reporting.

## 9. Access Requirements

Adult free and Premium; no Premium gate on the Practice drawer was found. Grammar/Books lesson content inside follows their own free/premium gates. Kids cannot open Practice.

## 10. Related Features

Grammar, Books, Speaking, Writing, Review, Weekly Quiz, Progress Tracking, Account error log.

## 11. Limitations

- No overall score/grade for drills; they report completion and misses.
- Say it depends on speech recognition; without a recognizer the exercise cannot verify speech.
- Practice is adult-only; no such five-drill drawer for kids.
- Exercise availability inside Grammar/Books depends on the lesson containing practice/exam data.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `collocations.json`, `register.json`, `corrections.json`, `listening.json`
- `web/app/main-mid.js` (`Drills`, `Practice`, `TABS`, `#prdrawer` wiring)
- `web/app/main-core.js` (error log/mastery helpers)
- `web/app/main-late.js` (practice/error-log bridges)
- `server/views/page.html` (`#prpanel`, `#prdrawer`)
