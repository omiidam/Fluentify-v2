# DeepSeek and AI Gateway Integration

## Provider Chain

The server `server/ai.js` sends requests through an OpenAI-compatible Chat Completions client (`openai` npm SDK). The chain is:

1. **Primary: IranRouter** — default base URL `https://iranrouter.com/v1`, default DeepSeek model `deepseek/deepseek-v4.1-flash-1214` (a built-in API key exists in source; it is intentionally not reproduced here).
2. **Fallback: ArvanCloud** — configured only through environment variables (`ARVAN_AI_ENDPOINT`, `ARVAN_AI_API_KEY`, `ARVAN_AI_MODEL`); it is tried only if the primary fails, is slow, or is not configured.
3. **Local tutor** — `server/tutor.js` answers from local JSON/lexicon data if all gateways fail, with no error shown to the learner.

## Configuration and Overrides

- The main gateway can be overridden by environment variables `AI_BASE_URL` (or `OPENAI_BASE_URL`), `AI_API_KEY` (or `OPENAI_API_KEY`), `AI_MODEL` (or `OPENAI_MODEL`), and `AI_TIMEOUT_MS` (1–120 s; default 12 s). Environment values win over the database row.
- The admin panel `/admin` → **AI** stores `ai_settings`: enabled, base URL, model, API key, temperature (default 0.7), input tokens (default 4000), max tokens (default 2000), timeout (default 12000 ms), system prompt, extra headers JSON. **Save gateway** saves; **Send test request** calls `POST /api/v1/admin/ai/test`.
- A saved database row is used only when enabled, has base URL/model/key, and its URL points to IranRouter (`isPrimaryUrl`). A saved ArvanCloud URL is treated as a fallback, not the main gateway.
- API keys stay on the server; they are never sent to the browser or APK. The admin UI masks/keeps the key server-side. Do not include keys in prompts, logs, or documentation.
- Extra headers are parsed from `ai_settings.extra_headers` JSON and passed as default headers; invalid JSON becomes `{}`.

## Request Shape

`completeOne` normalizes the endpoint: a base ending in `/chat/completions` is used as-is; otherwise `/chat/completions` is appended. The OpenAI client is created with `baseURL`, `apiKey`, `timeout`, `maxRetries: 0`, and extra default headers. The request is non-streaming (`stream: false`) with `model`, fitted `messages`, `temperature`, and `max_tokens` capped at 32,000. A non-string/empty reply is an error. A successful response returns `{reply, model, usage, ms}`. Errors include HTTP status and URL/reason; `complete` tries fallback candidates in order and throws the last error for the caller to handle with the local tutor.

## Token Budgets and Context

- Default input budget: 4,000 tokens (estimated as characters / 4), output budget: 2,000 tokens; both configurable through admin/env settings.
- `fitMessages` keeps system prompt first (truncating it if it alone exceeds half the budget, with a floor of 200 chars), then keeps newest dialog turns and drops older ones until the input budget is full. The newest user message is kept.
- Chat history sent from the page: up to 10 recent turns, each role user/assistant only, content capped at 600 chars; server cleans/dedupes and keeps the newest 8. The newest user message is appended separately.
- Learner context JSON is accepted only up to 16,000 chars; message text is capped at 2,000 chars.
- `learnerSystem` appends level guidance, goal, weakest skill, measured skill bands, repeated mistakes, recent corrections, target level, known words, new-word instruction, due review items, recently mastered review items, mastery summary, wrong/unclear feedback, and role-play instructions. It ends with: "Never invent grammar rules. If you are not sure, say so plainly."

## System Prompts

- `DEFAULT_SYSTEM`: "You are Fluenty, a friendly English tutor for Persian speakers. Answer in simple English. Add a short Persian translation when it helps. Keep answers under 120 words. Correct mistakes gently and give one example."
- The admin-saved `system_prompt` replaces the base prompt; learner facts are always appended afterward.
- Level guidance: Pre-A1/A1 uses very short sentences and the 500 most common words with Persian translations for new words; A2 short/simple sentences with Persian for difficult words; B1/B2 clear natural English with Persian only for unusual words/idioms; C1/C2 natural idiomatic English with no translation unless asked; no level uses simple English and translates when helpful.
- Level assessment uses its own prompt in `server/assessment.js` (`level-check-v1`): evaluates the completed check using only supplied questions/answers/answer key, returns one JSON object (overall Pre-A1..C1, summary, skills, evidence, study_plan with allowed section IDs), with temperature 0.2, input budget up to 32,000, output max 8,000 (at least 3,500), timeout up to 10 minutes. If the AI fails, the sitting is failed and the local result/deterministic plan stay valid; admin can retry.

## Error Handling and Fallback

- Chat: if `ai.configured()` is false, or `ai.tutor` throws, the server logs the error and calls `tutor.reply`; if that fails it returns a friendly fallback message. The response `ai.source` is `gateway` or `local`.
- In `complete`, each gateway failure logs "main gateway failed, trying fallback" when another candidate remains.
- No AI request is streamed; a slow/failed gateway increases response latency until timeout/fallback.
- An admin can view chat feedback rows via `GET /api/v1/admin/ai/feedback` for prompt tuning.

## Learning-Related AI

- Chat tutor with learner context and role-play.
- Level-check evaluation and personalized study plan generation.
- Local dictionary/tutor fallback for vocabulary, grammar, phrases, listening, corrections, and level dictionary queries (`server/dictionary.js`, `server/tutor.js`).
- The admin AI test request.

## Source References

- `server/ai.js`, `server/assessment.js`, `server/tutor.js`, `server/dictionary.js`
- `server/api.js` (`/admin/ai`, `/admin/ai/test`, `/admin/ai/feedback`, `/chat/quota`, study plan)
- `server/content.js` (`/api/chat`, `/api/chat/feedback`)
- `server/db.js` (`ai_settings`, `chat_feedback`)
- `README.md` (AI gateway section, ArvanCloud fallback note)
