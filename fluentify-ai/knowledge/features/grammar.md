# Grammar

```json
{
  "feature_id": "grammar",
  "name": "Grammar",
  "category": "learning",
  "description": "Grammar shelf with topics, explanations, structures, examples, mistakes, practice questions, and a topic exam.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Grammar"],
  "capabilities": ["Search grammar lessons", "Read grammar explanations and examples", "Practice fill-in questions", "Pass practice to unlock the exam", "Take a topic exam"],
  "user_inputs": ["Search or select a topic", "Read lesson", "Answer practice and exam questions"],
  "outputs": ["Lesson content", "Practice feedback", "Exam result", "Unlocked exam state"],
  "related_features": ["study-plan", "sentence-analyzer", "exercises", "level-assessment"],
  "limitations": ["Free adults see the first N lessons per level in limited mode", "Kids get mini grammar lessons from kids.json instead of the full adult shelf", "Exams unlock after practice for the topic"],
  "source_files": ["grammar.json", "server/content.js", "web/app/src/grammar/", "web/app/main-core.js", "web/app/main-mid.js", "web/app/kids-tools.js", "server/views/page.html"]
}
```

## 1. Overview

Grammar is the `gpanel` section ("Grammar — دستور زبان"). Adult content is rendered by the TypeScript grammar module into `#gbody`; kids use `Kids.grammar()`.

## 2. Purpose

It teaches English grammar in Persian–English with explanations, examples, common mistakes, controlled practice, and a topic exam.

## 3. Target Users

Both Adults and Kids. Adult shelf: 75 grammar topics in `grammar.json` (8 Pre-A1, 8 A1, 9 A2, and 50 additional topics at higher/other identifiers). Kids: 8 mini lessons in `kids.json`.

## 4. Navigation

Header tile `Grammar` (`#gtoggle`) opens `#gpanel`. The search field is `#gsearch`; the panel note says "Search 48 lessons…". `PANEL_ON_OPEN.gpanel` loads the adult shelf or calls `Kids.grammar()`.

## 5. How It Works

`/api/grammar` returns topics from `grammar.json` with metadata and gating. Each topic can include title, level, structure, explanation, function, examples, tip, contrast, mistakes, pattern, practice list, and exam list. Practice items are short answer questions (for the sample A1 topic, fill-in verb forms with accepted answers); the client accepts normalized answers. A topic exam uses the same style, and passing practice unlocks that topic's exam. Kids receive short mini lessons and exercises.

## 6. Available Capabilities

- Browse and search topics by title/keywords.
- Open a lesson with explanation, structure, examples, function, patterns, tips, contrasts, and common mistakes.
- Practice drills with accepted answer variants and feedback.
- Topic exam after practice; results update local progress.
- Kids: short illustrated grammar lessons with simple exercises.

## 7. User Inputs

- Search/select a lesson; read sections.
- Type or choose answers for practice and exam questions.
- Repeat practice to improve or unlock exam.

## 8. Outputs

- Grammar lesson cards.
- Practice correctness feedback and completed/score state.
- Exam result and topic completion in path/progress where linked.
- Wrong/weak items can feed the error log/slip drills.

## 9. Access Requirements

Adult free and Premium; section `grammar` default `limited`: first `free_open_per_group` lessons of each level (default 2 free per level) in limited mode; premium/open see all. Kids bypass the adult gate.

## 10. Related Features

Study Plan, Sentence Analyzer, Practice/What slips, Level Assessment (grammar), Books (Azar grammar book), Weekly quiz.

## 11. Limitations

- Free adults cannot open locked lessons; they see title/metadata shells.
- The number of free lessons per level is controlled by the shared `free_open_per_group` setting (0–50).
- No dedicated adult writing or speaking tutor inside Grammar beyond answers/exercises.
- Kids' grammar is a separate small set, not the full shelf.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `grammar.json`
- `server/content.js` (`grammar`, `GATED`)
- `server/lessons.js`
- `web/app/src/grammar/GrammarPanel.tsx`, `store.ts`, `mount.tsx`, `search.tsx`
- `web/app/main-core.js` (`applyGrammarGate`, practice/exam unlock refresh)
- `web/app/main-mid.js` (`PANEL_ON_OPEN.gpanel`, `gtoggle`, Kids layer)
- `web/app/kids-tools.js`
- `server/views/page.html` (`#gpanel`)
