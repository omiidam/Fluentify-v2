# AI Capabilities

These are verified capabilities in the current code. The assistant should use them and not claim others.

## Chat and Tutoring

- Answer learner messages through the configured AI gateway with level-aware guidance.
- Correct mistakes gently, give an example, and introduce a useful new word in **bold** with a short Persian meaning.
- Use learner context when supplied: level band, goal minutes, weak skill, skill bands, target level, repeated mistakes, corrections, known words, due/done review items, mastery counts, wrong/unclear feedback, role-play state.
- Keep answers short by default (under 120 words per default prompt) and respond in simple English with Persian help when useful.
- Use recent conversation history (up to 8 messages after cleaning) within the input token budget.
- Role-play six scenarios: job interview, restaurant, hotel check-in, shop, workplace meeting, making a new friend.

## Commands and Actions

- Open panels by name in chat (e.g. "open grammar", "بخش واژگان را باز کن") without using the chat course allowance.
- Analyze a sentence in chat with the local NLP engine and show structure chips linking to Grammar.
- Save a word/phrase to the review list from chat.
- Mark a tutor reply as wrong or unclear; feedback is stored and reused in the next prompt.
- Clear the conversation.
- Start chat listening/voice input with the bundled tinyasr English recognizer.
- Play tutor replies with text-to-speech.

## Local Tutor (offline/fallback)

- Dictionary lookups using `lexicon/` shards (about 70k headwords and 111k senses per README): define a word, meanings, pronunciation, Persian meaning, examples, all meanings, meaning in context, synonyms/opposites, word forms, past tense/plural, examples with a word, Persian-to-English ("how do I say ..."), misspelling suggestions.
- Vocabulary/glossary meaning by English or Persian word.
- Grammar topic explanations and example sentences from `grammar.json`.
- Phrase/itinerary answers from `phrases.json`.
- Listening line answers from `listening.json`.
- Basic correction/slip explanation from `corrections.json` and grammar/practice data.
- Help navigating to the relevant panel.

## Assessment AI

- Level check evaluation with per-skill strengths, weaknesses, advice, evidence, summary, and overall band.
- Personalized study plan selection from the app's allowed section registry (3–6 sections, path last), with validation and deterministic fallback.

## Other AI-Related Features

- Admin AI gateway settings and test request; chat feedback list for prompt tuning.
- Offline local chat support (`web/app/local-chat.js`) in the packaged app when the server is unreachable.
- Study-plan refinement endpoint (`POST /api/v1/study-plan`) returning the stored AI plan for the assessment.

## Agent Tool Capabilities (Phase 3)

- Read the signed-in user's own profile, English level and assessment result, learning progress, today tasks from the saved study plan, weekly tracked study time, study plan, subscription status, and available features (feature flags, audience mode, implementation status, Premium requirements).
- Search existing learning content and get an item by id for vocabulary, grammar, reading, listening, stories, books, phrases, and BBC episodes. Free/Premium gating is applied; locked items return metadata only. Writing, speaking, and exercises are not standalone searchable content libraries.
- Request navigation to approved Fluentify panels (for example hpanel, dpanel, vpanel, gpanel, fpanel, lpanel, rdpanel, stpanel, bpanel, npanel, lvlpanel, pathpanel, acpanel, rpanel, prpanel, wqpanel, and the Kids panels). External URLs and unknown routes are rejected. Navigation is a structured frontend action, not a claim that the page is already open.
- Change the adult daily learning goal to 5, 10, 15, 30, or 60 minutes. This is the only write tool. It requires explicit confirmation (typed yes/confirm or the confirmation card), is user- and argument-bound, single-use, and verified after saving to the sync record.
- User identity always comes from the authenticated session; tool arguments never accept a user id. User data is isolated by user.
- All Agent model requests go through the existing gateway chain (IranRouter primary, ArvanCloud fallback). Both configured providers support native tool calling; fallback preserves conversation and tool results without duplicating tool execution.

## Not Supported (do not promise)

- Application knowledge questions use the Phase 2 RAG pipeline (multilingual embeddings, SQLite FTS5 keyword search, hybrid ranking, relevance filtering, grounded context for DeepSeek). General chat and knowledge questions without tool intent stay on that path; Agent tools are used only for user-data/action requests.
- Agent data is limited to server-side SQLite and synced app records. Local-only progress, per-task completion/durations, predictive analytics, adaptive personalization, and autonomous background agents are not integrated. Phase 4 proactive delivery exists on the server, but it is in-app/API only; push and email providers are not configured.
- No subscription changes, password changes, payments, account deletion, or other account write actions by chat.
- No image/audio uploads, file reading, web browsing, code execution, or external app control.
- No server-stored conversation history or cross-device chat transcript.
- No medical, legal, or financial advice; no certified exam results; no human teacher.
- No claim of C2 level result from the level check; speaking is unscored.

## Source References

- `server/ai.js`, `server/tutor.js`, `server/dictionary.js`, `server/assessment.js`, `server/content.js`, `server/agent/`, `server/agent/tools/`
- `web/app/main-core.js`, `web/app/main-late.js`, `web/app/main-mid.js`
- `lexicon/`, `glossary.json`, `grammar.json`, `phrases.json`, `listening.json`, `corrections.json`
- `README.md`
