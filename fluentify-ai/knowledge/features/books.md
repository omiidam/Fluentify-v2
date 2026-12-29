# Books

```json
{
  "feature_id": "books",
  "name": "Books",
  "category": "learning",
  "description": "A library of three course books with lessons containing words, examples, exercises, and exams.",
  "target_users": ["adults"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Books"],
  "capabilities": ["Browse three book catalogs", "Read lesson words and examples", "Play audio", "Do lesson exercises", "Take the lesson exam", "First lesson of each book free in limited mode"],
  "user_inputs": ["Choose a book/lesson", "Study words and examples", "Answer exercises/exam", "Navigate lessons"],
  "outputs": ["Lesson content", "Exercise feedback", "Exam results", "Progress"],
  "related_features": ["vocabulary", "grammar", "reading", "review", "study-plan", "level-assessment"],
  "limitations": ["Adult-only panel in practice", "Limited mode opens only the first lesson of each book for free accounts", "Book content is static JSON"],
  "source_files": ["books.json", "server/content.js", "web/app/main-core.js", "web/app/main-mid.js", "web/app/src/reading/Books.ts", "server/views/page.html"]
}
```

## 1. Overview

Books is the `bpanel` section ("Books — کتاب‌ها"). It shows the course-book library with lesson readers.

## 2. Purpose

It provides structured book-based vocabulary, grammar and exercise practice in addition to the graded app content.

## 3. Target Users

Adults only. The panel hook loads Books only when `!Experience.kids()`. The library contains three books: *504 Absolutely Essential Words* (42 lessons), *1100 Words You Need to Know* (46 lessons), and *Understanding and Using English Grammar* (175 lessons).

## 4. Navigation

Header tile `Books` (`#btoggle`) opens `#bpanel` with `#bbooks`. `PANEL_ON_OPEN.bpanel` calls `Books.load()`. Lessons open inside the panel; the shared reader UI handles the lesson view.

## 5. How It Works

`/api/books` returns the book catalog with gating. Each book has lessons with title, section/chapter, words, examples, exercises, and exam. In limited mode the first lesson of each book is open (`BOOKS_FREE_LESSONS = 1`), independent of the shared N; other lessons return metadata/counts only. Locked lesson content is not sent. The Books module renders the shelf, lesson navigation, word lists, examples/audio, exercises, and exam. Exercise handling includes attempt/score and completion; wrong items can feed the error/slip log.

## 6. Available Capabilities

- Browse three books with lesson lists and metadata/counts.
- Open a lesson and study words, definitions, examples, audio.
- Complete lesson exercises and a lesson exam; view results/completion.
- Navigate previous/next lessons and return to the book shelf.
- Kids do not see Books.

## 7. User Inputs

- Select book/lesson; navigate lessons.
- Study/play words and examples; answer exercises/exam items.

## 8. Outputs

- Book shelf and lesson content.
- Exercise/exam feedback and score.
- Lesson completion/progress and review opportunities.

## 9. Access Requirements

Adult free and Premium. Section `books` default `limited`: first lesson of each book is free for free accounts; Premium/open gets all; `premium` mode locks all for free. Kids have no Books panel.

## 10. Related Features

Vocabulary, Grammar, Reading, Review, Study Plan, Level Assessment, Practice/error log.

## 11. Limitations

- Free adults only get one lesson per book in limited mode.
- Books are adult-only; there is no kids book library.
- Content is read-only shipped JSON; no annotations or highlights beyond review/save.
- The lesson reader's speaking exercises are skipped/count as not available when the device has no speech recognizer (with a visible note).

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `books.json`
- `server/content.js` (`books`)
- `server/lessons.js`
- `web/app/src/reading/Books.ts`
- `web/app/main-core.js` (`applyBooksGate`)
- `web/app/main-mid.js` (`PANEL_ON_OPEN.bpanel`, `btoggle`, lesson/exercise UI)
- `server/views/page.html` (`#bpanel`)
