# Vosk voice engine

Offline speech-to-text for the Fluenty chat and dictation.

- `vosk.js` — `vosk-browser` 0.0.8 from
  https://github.com/ccoreilly/vosk-browser (Apache-2.0). A WebAssembly
  build of Vosk (https://github.com/alphacep/vosk-api) that runs in a Web
  Worker. It embeds the worker and the WASM binary in one script.
- `vosk-model-small-en-us-0.15.tar.gz` — English (US) small model from
  https://alphacephei.com/vosk/models (Apache-2.0). The archive is the
  exact file the vosk-browser demo serves.

The page loads `app/vosk.js` and the model only when Vosk is used. The
model downloads once (about 41 MB) and is then cached by the browser. If
the engine or model cannot load, the app uses the browser or Android
speech engine instead.

To tune the engine for a drill or a role-play, add the expected phrases to
`vosk.grammar` in `stt.json`. Vosk then limits recognition to those phrases
(plus unknown speech), which sharpens accuracy when the words are known.
Leave the list empty for free conversation. A dictation ends by itself after
`vosk.auto_stop_ms` of silence; listening mode stays open until a phrase is
sent. The transcript is cleaned up lightly: sentence capitals, the pronoun
"I", and common course names such as Fluenty and English.
