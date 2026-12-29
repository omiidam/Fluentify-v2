# Listening

```json
{
  "feature_id": "listening",
  "name": "Listening",
  "category": "learning",
  "description": "Graded listening conversations plus the BBC Learning English catalog, with audio playback, transcripts/translations, and comprehension questions where available.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Listen"],
  "capabilities": ["Browse listening conversations by level", "Play audio with transcript and translation toggle", "Browse and search BBC episodes", "Locked-topic/premium indicators", "Kids short clips with questions"],
  "user_inputs": ["Choose a level/topic/episode", "Play/pause/seek audio", "Toggle transcript/translation", "Answer questions where provided"],
  "outputs": ["Playable conversations/episodes", "Line-by-line transcript", "Persian translation", "Progress/completion and comprehension feedback"],
  "related_features": ["study-plan", "vocabulary", "reading", "level-assessment", "exercises", "today"],
  "limitations": ["Default limited policy opens only the Travel topic for listening conversations; BBC is Premium by default", "Kids use a small short-clip set", "Audio depends on bundled/remote media availability for each item"],
  "source_files": ["listening.json", "listen_map.json", "bbc_6min.json", "server/content.js", "web/app/main-mid.js", "web/app/main-core.js", "server/views/page.html"]
}
```

## 1. Overview

Listening is the `lpanel` section ("Listening — شنیدن"). It presents the graded conversation catalog and the BBC Learning English catalog within one panel.

## 2. Purpose

It trains real-life listening through graded conversations and authentic BBC episodes, with text support and comprehension practice.

## 3. Target Users

Both Adults and Kids. Adults use the conversation catalog and BBC catalog; kids get short clips with questions through `Kids.listening()`.

## 4. Navigation

Header tile `Listen` (`#ltoggle`) opens `#lpanel` with `#llevels`. `PANEL_ON_OPEN.lpanel` builds kid clips or loads the adult catalog if empty.

## 5. How It Works

`/api/listening` reads `listening.json` levels and applies the listening access policy (default `limited`: Travel topic only; other topics metadata-only). `/api/bbc` reads the BBC catalog (`bbc_6min.json`/related data) with the `bbc` policy (default `premium`). The panel renders level cards/topics; selecting a conversation opens a player with play/pause/seek, transcript lines, translation toggle, rate control, and player queue previous/next. BBC lists episodes with premium locks, search/filter by level, pagination ("Show more"), and play controls.

## 6. Available Capabilities

- Six CEFR levels A1–C2 in the listening catalog.
- Conversation player with transcript, Persian translation toggle, speed control, stop, previous/next line.
- Travel topic free in limited mode; other topics locked for free accounts.
- BBC catalog with level filtering/search, episode list pagination, audio playback, and premium lock display.
- Kids: four/five short clips with questions from `kids.json`.
- Listening items are used by Practice drills (Dictation/Say it source lines).

## 7. User Inputs

- Choose level, topic, conversation, or BBC episode.
- Play/pause/seek, change speed, toggle translation, move between lines.
- Answer comprehension questions where present.

## 8. Outputs

- Audio playback and transcript.
- Persian translation.
- Progress/completed state and comprehension feedback where questions exist.
- Premium/limitation messages for locked items.

## 9. Access Requirements

Adult free and Premium. `listening` default `limited` (Travel only; controlled by lesson access). `bbc` default `premium` (all locked for free; open for Premium). Listening entitlement also exposes `listening.premium` as `premium || sections.listening === 'open'`. Kids bypass the adult gate.

## 10. Related Features

Study Plan, Vocabulary, Reading, Level Assessment (listening), Practice Dictation/Say it, Today's English, Weekly quiz.

## 11. Limitations

- Free adults in default limited mode cannot open non-Travel conversations; BBC is premium by default.
- Transcript/translation support and question sets vary by item; not every episode has all features.
- No recording of learner speech is stored; speech recognition is for practice input only.
- Kids' clips are a separate small set, not the full adult/BBC catalogs.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `listening.json`, `listen_map.json`, `bbc_6min.json`
- `server/content.js` (`listening`, `bbc`, `listenMap`, `FREE_LISTEN_TOPICS`, `GATED`)
- `server/lessons.js`
- `web/app/main-mid.js` (player, listening panel, BBC UI, `PANEL_ON_OPEN.lpanel`, `ltoggle`)
- `web/app/main-core.js` (listening gate helpers where present)
- `web/app/kids-tools.js`
- `server/views/page.html` (`#lpanel`)
