# AI Assistant (Fluenty)

```json
{
  "feature_id": "ai-assistant",
  "name": "Fluenty AI Assistant",
  "category": "ai",
  "description": "The in-app chat tutor Fluenty with writing and voice input, local conversation history, learner-context system prompt, role-plays, feedback, and AI-gateway-plus-local-tutor fallback.",
  "target_users": ["adults", "kids"],
  "implementation_status": "IMPLEMENTED",
  "availability": {"free": true, "premium": true},
  "navigation_path": ["Header", "Fluenty"],
  "capabilities": ["Chat in writing or listen/voice mode", "Answer English learning and vocabulary/grammar questions", "Use learner context (level, goal, words, mistakes, review, feedback)", "Role-play real-life scenarios", "Open app panels by name", "Save words and analyze sentences", "Mark replies wrong/unclear", "Fall back to a local tutor when AI gateway fails"],
  "user_inputs": ["Text message or speech", "Role-play choice/starters", "Word save/sentence analyze commands", "Reply feedback (wrong/unclear)", "Clear chat"],
  "outputs": ["Tutor reply in chat", "Corrections/new word in bold", "Role-play dialogue", "Sentence analysis", "Feedback/panel actions"],
  "related_features": ["deepseek-integration", "ai-capabilities", "ai-limitations", "account", "speaking", "review", "sentence-analyzer"],
  "limitations": ["No server-side conversation storage; history is per-device/in-memory", "Response is not streamed", "AI quality depends on configured gateway; local tutor is rule-based and limited", "Daily chat allowance per account shown as 5 free/25 Premium", "Not a certified examiner or human teacher"],
  "source_files": ["web/app/main-core.js", "server/content.js", "server/ai.js", "server/tutor.js", "server/dictionary.js", "server/views/page.html", "web/app/src/account/types.ts"]
}
```

## 1. Overview

Fluenty is the chat panel at the base of the app, named in the header as **Fluenty** ("AI English tutor · مربی هوشمند"). It is the visible face of the AI assistant and is shared by the adult and kids shells (kids replies get a kid layer wrapper).

## 2. Purpose

It helps learners ask English questions, practice conversation and role-plays, understand vocabulary/grammar, and receive level-aware answers while staying inside the app.

## 3. Target Users

Both Adults and Kids. Adults use the full chat with role-plays, review context, and grammar tools; kids use the same shell with kid presentation/wrapper text from `kids.json.chat`.

## 4. Navigation

Header tile `Fluenty` (`#chattoggle`) shows the chat transcript and closes any open section. In the chat composer: mode buttons `نوشتن` (write) and `شنیدن` (listen), text input `#input`, send button `#sendbtn`, sticker button `#stickerbtn`, and clear conversation button `#chatclear`. Starter chips and role-play bar appear in the transcript/UI.

## 5. How It Works

The page sends `GET /api/chat?message=...&ctx=...` (message truncated to 2,000 chars; `ctx` JSON up to 16,000 chars). `server/content.js` checks whether `ai.configured()`; if so it calls `ai.tutor(message, learner)`, which builds a system prompt from the admin/default prompt plus learner facts and sends the message with recent history to the AI gateway chain. If the gateway fails or is unconfigured, `server/tutor.js` answers from local lesson data and the dictionary. The response JSON is `{reply, chat:{allowance, daily_allowance, used, left, remaining, daily_remaining, bought, exhausted, reset_at, day}, ai:{source: 'gateway'|'local'}}`. Every non-empty chat message (typed or voice) counts once before the reply is generated; when the daily allowance is spent, the server returns HTTP 429 with `error.code = 'chat_quota_exhausted'` and the current counter. The counter is stored per Tehran day in `chat_usage`: signed-in users by user id across devices, guests by `X-Fluentify-Device`, with IP as a fallback. The browser renders markdown-like bold/code/links with direction handling, supports speech playback, and handles commands such as saving a word, opening a panel by name, or analyzing a sentence. Conversation turns are held in browser memory/local storage (`ChatMemory`) for context and chat display; the server does not store the conversation transcript.

**Learner context** (`learnerContext` in `main-core.js`) can include: level/band and weak skills from the level result, daily goal minutes, target level, repeated mistakes, recent turns (up to 10 sent; server keeps up to 8 after slicing/cleaning), known words (up to 16), corrections, due/done review items, mastery counts, feedback (wrong/unclear, last 3), role-play id/current line, and other learning facts.

**Role-plays** (`ROLEPLAYS` in `server/ai.js`): `interview` (Job interview), `restaurant` (At a restaurant), `travel` (Hotel check-in), `shopping` (In a shop), `meeting` (Workplace meeting), `friends` (Making a new friend). Each has role text, opener, and a five-line script; the system prompt tells the model to stay in role, write one or two short sentences, correct gently with a "Correction:" line, and step out of role for help/Persian.

**Feedback:** reply controls can mark an answer `wrong` or `unclear`; `POST /api/chat/feedback` stores `device_id`, `roleplay`, `question`, `reply`, and `label` in `chat_feedback`, and the page keeps recent feedback for the next prompt.

## 6. Available Capabilities

- Writing and voice (listen) chat modes.
- Level- and goal-aware answers; gentle corrections; one new word introduced in **bold** with Persian meaning.
- Role-play scenarios with scripted openers.
- Local dictionary/lexicon answers even when the gateway is off (definitions, synonyms/opposites, word forms, examples, meanings in context, Persian-to-English lookups, spelling suggestions).
- Sentence analysis bubbles, save-word-to-review commands, panel-name navigation ("open grammar", "بخش واژگان").
- Reply feedback (wrong/unclear), clear chat, message history recall with ↑/↓, text-to-speech playback.
- Daily chat allowance meter (5 free / 25 Premium) and lock prompt; kids reply wrapper.
- Graceful fallback to the local tutor with no error shown to the learner.

## 7. User Inputs

- Type an English/Persian question or sentence, or speak in listen mode.
- Tap starter chips/role-play options.
- Give feedback, save a word, or ask to analyze/open a section.

## 8. Outputs

- Tutor reply text, corrections, examples, translations.
- Role-play dialogue and feedback acknowledgements.
- Action results (saved word, panel opened, sentence analysis).
- Source indicator internally (`ai.source`); no secret/provider key is exposed.

## 9. Access Requirements

Available to free and Premium accounts and kids; no Premium lock on the chat panel itself. Chat allowance is 5 messages/day for free, 25/day for Premium and resets at midnight (00:00 GMT+3:30). Online, the server counts and enforces every message through `server/chat-quota.js`, and `/api/v1/chat/quota` plus entitlements return the same counter. The client `Seed` meter mirrors the server count; offline it counts locally. Sending messages needs the server for AI gateway/local tutor; the separate offline `local-chat.js` script (bundled for APK offline) allows local chat replies when the server is unreachable. Server chat feedback requires the server.

## 10. Related Features

DeepSeek Integration, AI Capabilities, AI Limitations, Speaking (listen mode), Review (save words/due items), Sentence Analyzer, Role-play, Account, Kids Mode.

## 11. Limitations

- Conversation history is not persisted on the server; clearing browser/app data or changing device loses it (synced records may carry some state, but chat transcript is local).
- No streaming responses; one complete reply per request.
- Daily allowance counts messages sent through `/api/chat`; local commands handled before the request (open a panel, clear chat, analyze a sentence, review commands) do not use the allowance. Offline replies are counted only by the local `Seed` meter.
- Local tutor (`server/tutor.js`) is rule-based and covers vocabulary, phrases, grammar, listening, corrections and dictionary lookups; it is not a general-purpose tutor.
- AI gateway errors are hidden behind fallback; learners may not know the answer came from the local tutor.
- No image, file upload, or audio response feature; speech input depends on STT availability.
- Role-play and learner context are capped/truncated; not a formal exam or certified teacher.

## 12. Implementation Status

`IMPLEMENTED`

## 13. Source References

- `web/app/main-core.js` (`ChatMemory`, `learnerContext`, `send`, `LocalTutor`, starters, role-play UI, `Seed`)
- `server/content.js` (`/api/chat`, `/api/chat/feedback`)
- `server/ai.js` (`DEFAULT_SYSTEM`, `ROLEPLAYS`, `learnerSystem`, `historyMessages`, `tutor`, `fitMessages`)
- `server/tutor.js`, `server/dictionary.js`, `lexicon/`
- `server/api.js` (`/chat/quota`, `/admin/ai*`)
- `web/app/src/account/types.ts`, `server/views/page.html` (chat markup)
