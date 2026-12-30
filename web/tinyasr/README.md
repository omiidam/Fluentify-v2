# tinyasr voice engine

Offline speech-to-text for the Fluenty chat, listening loop and dictation, in
the web app and the Android app.

- `tinyasr.js` — a small page wrapper around the tinyasr WebAssembly engine
  (https://github.com/dkaraush/tinyasr, Apache-2.0). It runs recognition in a
  Web Worker and streams 16 kHz microphone audio to it.
- `tinyasr-relaxed.wasm` / `tinyasr.wasm` — the single-thread WebAssembly build
  of tinyasr (relaxed SIMD when the browser supports it, plain SIMD otherwise).
- `silero_vad.onnx.gz` — Silero VAD model (MIT), used by tinyasr for speech
  detection and end-of-turn.
- `en-ru-uk.tzf.gz` — the model from the tinyasr models folder (Apache-2.0).
  Fluentify uses its English (`en`) language and ships no other model.
- `LICENSE` — Apache License 2.0 from tinyasr.

The page loads `app/tinyasr.js` and the assets in `tinyasr/` when the mic is
used. The English model downloads once (about 32 MB gzip) and is then cached by
the browser. If the engine or model cannot load, the mic shows an error and
typing still works.

In dictation, a phrase ends by itself after `tinyasr.auto_stop_ms` of silence.
Listening mode keeps the microphone open until a phrase is sent. The transcript
gets light cleanup: sentence capitals, the pronoun "I", and common course names
such as Fluenty and English.
