# Speaking

```json
{
  "feature_id": "speaking",
  "name": "Speaking Practice",
  "category": "learning",
  "description": "Speaking practice through chat listen mode, Practice Say it and Dictation drills, level-check speaking practice tasks (unscored), and kids Say the word.",
  "target_users": ["adults", "kids"],
  "implementation_status": "PARTIALLY_IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Fluenty", "Listen mode", "Chat screen", "Practice", "Say it"],
  "capabilities": ["Speak to Fluenty in listen mode using speech-to-text", "Say it drill compares spoken words", "Dictation drill", "Level-check speaking tasks are practice and unscored", "Kids say-the-word activity", "Audio playback/pronunciation modeling"],
  "user_inputs": ["Microphone speech or typing", "Repeat sentences aloud", "Use play controls"],
  "outputs": ["Recognized text/submission", "Word feedback on spoken attempts", "Pronunciation/audio model", "No level score for speaking"],
  "related_features": ["ai-assistant", "exercises", "level-assessment", "listening", "kids-tools"],
  "limitations": ["No dedicated full speaking course or human tutor", "Speaking is not scored in the level check", "Speech recognition needs microphone permission and supported browser/device", "Accuracy depends on tinyasr models and device support"],
  "source_files": ["web/app/main-core.js", "web/app/main-mid.js", "web/tinyasr/tinyasr.js", "stt.json", "web/app/kids-tools.js", "level_test.json", "server/views/page.html"]
}
```

## 1. Overview

Speaking is available through several integrated tools rather than a separate Speaking panel. The main routes are chat listen mode, adult Practice drills, level-check practice tasks, and kids say-the-word.

## 2. Purpose

It gives learners low-pressure speaking and pronunciation practice with speech recognition and audio modeling.

## 3. Target Users

Both Adults and Kids. Kids have the dedicated "Say the word" tool; adults have chat listen mode, Say it/Dictation, and level-check speaking practice.

## 4. Navigation

- **Chat:** `Fluenty` panel → header mode button `شنیدن` (Listen) switches the composer to speech input; `نوشتن` returns to writing. Tap the mic to start/stop.
- **Practice:** floating Practice button → `Say it` (`say`) or `Dictation` (`dict`).
- **Level:** `Level` panel includes speaking practice items (not scored).
- **Kids:** kid home/tools → `Say the word` (`ksaypanel`).

## 5. How It Works

The app uses browser/Android speech recognition with the bundled tinyasr offline engine (English and Persian models) where supported; `stt.json` holds STT configuration. Chat captures recognized text and sends it as a learner message. Practice Say it reads a sentence and compares recognized words against the target; Dictation plays a line and checks typed words. Level-check speaking items are marked as practice and excluded from the scored band; the result notes speaking is unscored. Kids `Say the word` shows a word, plays audio, and checks the child's spoken word.

## 6. Available Capabilities

- Voice input in chat (listen mode).
- Audio playback and pronunciation modeling via the speech/player engine.
- Say it word-match feedback; Dictation.
- Unscored speaking tasks in the level check.
- Kids say-the-word with progress.

## 7. User Inputs

- Allow microphone permission; speak or stop.
- Choose a drill/sentence; retry; listen to model audio.

## 8. Outputs

- Recognized text sent to chat or drill.
- Word-match feedback/missed-word display.
- Playback of model pronunciation.
- Kids progress/stars.

## 9. Access Requirements

Available to adult free/Premium accounts and kids; no Premium lock. Microphone access requires device/browser permission. Speech recognition may be unavailable on some browsers/devices; the UI explains the fallback to typing.

## 10. Related Features

AI Assistant (chat), Practice Exercises, Level Assessment, Listening, Kids Tools, Sentence Analyzer/Player.

## 11. Limitations

- **Working:** speech input, pronunciation playback, word-match drills, kids say-the-word.
- **Missing:** no standalone adult speaking course, no scored speaking assessment, no human feedback.
- Speaking is explicitly unscored in the level check.
- Speech recognition may use browser/OS services; the app itself stores no recordings.
- Recognition quality varies by accent, microphone, and language model.

## 12. Implementation Status

`PARTIALLY_IMPLEMENTED`

## 13. Source References

- `web/app/main-core.js` (`Speech`, chat listen mode, STT UI)
- `web/app/main-mid.js` (STT/tinyasr, Say it/Dictation drills, chat mode)
- `web/tinyasr/tinyasr.js`, `stt.json`
- `web/app/kids-tools.js` (`say`)
- `level_test.json` (`speaking` items, `assessed: false`), `web/app/src/level/Level.ts`
- `server/views/page.html` (chat mode buttons, `#ksaypanel`)
