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
