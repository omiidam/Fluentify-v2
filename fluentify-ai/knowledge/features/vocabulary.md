# Vocabulary

```json
{
  "feature_id": "vocabulary",
  "name": "Vocabulary",
  "category": "learning",
  "description": "Adult vocabulary catalog with grouped domains, level tags, word search, word cards, meanings, examples, audio, and saving to review.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Vocab"],
  "capabilities": ["Browse vocabulary groups and domains", "Search domains", "Open a domain word list", "View word meaning, pronunciation, Persian translation and examples", "Play word audio", "Save words to review"],
  "user_inputs": ["Open Vocab", "Search or choose a domain", "Tap a word", "Use play/save controls"],
  "outputs": ["Domain index", "Word cards", "Pronunciation/audio", "Saved review entries"],
  "related_features": ["review", "today", "study-plan", "sentence-analyzer", "ai-assistant"],
  "limitations": ["Free accounts see only the admin-configured free number of domains in limited mode", "Kids use a separate themed kid vocabulary view", "The lexicon dictionary lookups are separate from the vocabulary catalog"],
  "source_files": ["server/content.js", "server/lessons.js", "glossary.json", "lexicon/", "web/app/src/vocab/", "web/app/main-core.js", "web/app/main-mid.js", "web/app/main-late.js"]
}
```

## 1. Overview

Vocabulary is the `vpanel` section ("Vocabulary A1 → C2 — واژگان"). Adults use the TypeScript vocabulary reader/discover UI mounted in `#vapp` and `#domains`; kids receive themed word groups through the kids layer.

## 2. Purpose

It builds everyday and graded vocabulary in Persian–English, with meanings, examples, audio, and a route to review saved words.

## 3. Target Users

Both Adults and Kids. The adult view uses the 70-domain glossary catalog; the kids view uses the kid word bank from `kids.json`.

## 4. Navigation

Header tile `Vocab` (`#vtoggle`) opens `#vpanel`. Search is available in the panel header (`#vsearch`). `PANEL_ON_OPEN.vpanel` mounts the adult vocabulary module or calls `Kids.vocab()`.

## 5. How It Works

The server `/api/vocabulary` (and the chunked routes `/api/vocabulary_index`, `/api/vocabulary_theme`, `/api/vocabulary_search`) builds grouped domains from `glossary.json`. In limited mode the first N domains in the whole catalog are open (default 2); locked domains return metadata only. The adult module handles discovery, search, domain reading, word detail, examples, and audio. Word cards can add entries to the review list. The client applies the same gate locally as a second line of defense. Kids get kid word themes from `kids.json`.

## 6. Available Capabilities

- Browse 70 domains in 10 groups (adult catalog; counts come from `glossary.json`).
- Search domain titles and open a domain.
- Word meaning, Persian translation, part/domain context, examples, pronunciation/audio.
- Look up additional meanings/detail where available.
- Save words to the review list and inspect related usage/examples.
- Kids: themed picture word list with audio and progress.

## 7. User Inputs

- Search query, domain selection, word taps.
- Play audio; mark/save words; navigate back.

## 8. Outputs

- Filtered domain index and locked state.
- Word list/cards with Persian meanings and examples.
- Review list updates and local progress.

## 9. Access Requirements

Free and Premium (adult): `vocabulary` uses the shared lesson access policy. Default mode is `limited`, with the first `free_open_per_group` domains (default 2) free; Premium and `open` mode see all; `premium` mode locks all for free. Kids bypass the adult lesson gate.

## 10. Related Features

Review, Today's English, Study Plan, Sentence Analyzer, AI tutor dictionary, Level Assessment (vocabulary skill).

## 11. Limitations

- Only the free allowance of domains is available to free adults in limited mode.
- The adult vocabulary content is separate from `lexicon/` chat dictionary shards; the chat can answer dictionary questions that are not vocabulary-domain entries.
- No server-side user-generated vocabulary lists; saved words live in device/local mastery and sync records.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `server/content.js` (`vocabulary`, `vocabularyIndex`, `vocabularyTheme`, `vocabularySearch`)
- `server/lessons.js`
- `glossary.json`, `lexicon/`
- `web/app/src/vocab/` (`Discover.tsx`, `Reader.tsx`, `store.ts`, `progress.ts`, `mount.tsx`)
- `web/app/main-core.js` (`applyVocabGate`)
- `web/app/main-mid.js` (`PANEL_ON_OPEN.vpanel`, `vtoggle`, Kids layer)
- `server/views/page.html` (`#vpanel`)
