# Everyday Sentences (Say)

```json
{
  "feature_id": "everyday-sentences",
  "name": "Everyday Sentences",
  "category": "learning",
  "description": "A phrase bank of everyday sentence topics with Persian translations, audio playback, phrase practice, and saving to review.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Say"],
  "capabilities": ["Browse 69 phrase topics", "Search/filter phrases", "Hear phrases with audio", "Show Persian translation", "Complete phrase practice/journeys", "Save phrases/words to review"],
  "user_inputs": ["Choose a topic", "Search phrases", "Play audio", "Answer/practice items", "Save to review"],
  "outputs": ["Topic/phrase list", "Audio and translations", "Practice feedback", "Review entries"],
  "related_features": ["vocabulary", "grammar", "review", "study-plan", "level-assessment", "today"],
  "limitations": ["Kids get a five-journey kid phrase set", "The panel is not gated by the premium lesson policy", "Content is static shipped JSON"],
  "source_files": ["phrases.json", "journeys.json", "server/content.js", "web/app/main-mid.js", "web/app/main-late.js", "server/views/page.html"]
}
```

## 1. Overview

Everyday Sentences is the `fpanel` section. The header label is `Say`, and the panel heading is "Everyday sentences — جملات روزمره". Kids see a simpler kid version.

## 2. Purpose

It gives learners practical everyday sentences they can hear, repeat, and practice in themed topics.

## 3. Target Users

Both Adults and Kids. Adults use 69 phrase topics from `phrases.json` plus journey/practice content; kids use `Kids.phrases()` with five journeys from `kids.json`.

## 4. Navigation

Header tile `Say` (`#ftoggle`) opens `#fpanel` with `#wdetail` and `#ftopics`. `PANEL_ON_OPEN.fpanel` calls `Kids.phrases()` for kids or `loadPhrases()` for adults. Phrases can also be opened by chat-name navigation (`SECTIONS.sentences`).

## 5. How It Works

`/api/phrases` returns topic metadata from `phrases.json` (key, keywords, level, phrase count, title). The panel lists topics and opens detail views with phrases in English and Persian. Phrases have audio playback, translation, practice interactions, and save-to-review where available. Journey views use `journeys.json` for structured phrase practice. The adult and kid versions share the panel shell.

## 6. Available Capabilities

- Browse/search phrase topics and open topic details.
- Play each phrase with the shared player/speech engine.
- Read Persian translations and English phrase lines.
- Practice journeys and save useful items to the review list.
- Kids: five short journeys with simple sentences and pictures.

## 7. User Inputs

- Choose a topic or journey; search phrases.
- Play audio; repeat/practice; save items.

## 8. Outputs

- Phrase lists with translations and audio.
- Practice feedback and progress.
- Review list entries.

## 9. Access Requirements

Available to free and Premium adult accounts and to kids. `phrases` is not in the gated content set (`GATED`), so there is no free/premium section lock on the phrase bank. Kids version is part of the kids experience.

## 10. Related Features

Vocabulary, Grammar, Review, Study Plan, Level Assessment, Today's English, AI tutor phrase answers.

## 11. Limitations

- Static catalog; no user-created phrase collections.
- Not all phrase/audio features are identical across adult and kid journeys.
- The panel itself is not a premium gate, but linked features (Practice/Weekly quiz) may have their own rules.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `phrases.json`, `journeys.json`
- `server/content.js` (`phrases`, `/api/phrases`, `/api/journeys`)
- `web/app/main-mid.js` (phrases/journeys panel UI, `PANEL_ON_OPEN.fpanel`, `ftoggle`)
- `web/app/main-late.js` (`SECTIONS.sentences`)
- `server/views/page.html` (`#fpanel`)
