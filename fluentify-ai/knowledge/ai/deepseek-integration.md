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

`completeOne` normalizes the endpoint: a base ending in `/chat/completions` is used as-is; otherwise `/chat/completions` is appended. The OpenAI client is created with `baseURL`, `apiKey`, `timeout`, `maxRetries: 0`, and extra default headers. The request is non-streaming (`stream: false`) with `model`, fitted `messages`, `temperature`, and `max_tokens` capped at 32,000. When Agent tools are supplied, `tools` and `tool_choice` are added. `fitMessages` preserves assistant `tool_calls` and `role:"tool"` messages with `tool_call_id` as a group. Responses normalize `message.tool_calls` into `{id, type, function:{name, arguments}}`; an empty reply with no tool calls is an error. A successful response returns `{reply, model, usage, ms, tool_calls, finish_reason, provider, provider_name, fallback_used, attempts}`. `server/agent/capabilities.js` records the verified capabilities: IranRouter and ArvanCloud both support native tool definitions, tool_calls responses, and role:"tool" results. If a provider's capability registry entry says tools are unsupported for a tool request, `complete` skips that candidate and continues to the next gateway, or returns a controlled `provider_tools_unsupported` error; it never silently executes an unsupported request. Errors include HTTP status and URL/reason without credentials; `complete` tries fallback candidates in order and throws the last error for the caller to handle with the local tutor.

## Token Budgets and Context

- Default input budget: 4,000 tokens (estimated as characters / 4), output budget: 2,000 tokens; both configurable through admin/env settings.
- `fitMessages` keeps system prompt first (truncating it if it alone exceeds half the budget, with a floor of 200 chars), then keeps newest dialog turns and drops older ones until the input budget is full. The newest user message is kept.
- Chat history sent from the page: up to 10 recent turns, each role user/assistant only, content capped at 600 chars; server cleans/dedupes and keeps the newest 8. The newest user message is appended separately.
- Learner context JSON is accepted only up to 16,000 chars; message text is capped at 2,000 chars.
- `learnerSystem` appends level guidance, goal, weakest skill, measured skill bands, repeated mistakes, recent corrections, target level, known words, new-word instruction, due review items, recently mastered review items, mastery summary, wrong/unclear feedback, and role-play instructions. It ends with: "Never invent grammar rules. If you are not sure, say so plainly."
- Agent requests add the official Fluentify Agent identity, Knowledge Base grounding, tool-use rules, confirmation rules, user-data isolation, navigation restrictions, and security rules (`server/agent/prompt.js`).
- RAG context adds up to 2,500 estimated tokens (configurable with `RAG_CONTEXT_TOKENS`) before the existing 4,000-token input fitting step. The context includes source file, section, title, feature id, implementation status, and relevant information.

## RAG Context Grounding

- Application questions call `server/content.js` → `rag.retrieve(message)`. The retrieval layer embeds the normalized question with `baai/bge-m3` (1024-dimensional, multilingual), searches stored vectors and SQLite FTS5 keyword matches, fuses the ranks, filters weak/duplicate results, and builds a context block inside a 2,500-token budget.
- `ai.tutor(message, learner, {rag, appQuestion})` keeps the existing system prompt and learner facts. When `rag.status === 'ok'` it appends `RAG_GROUNDING` rules and the `FLUENTIFY KNOWLEDGE CONTEXT` block. The context is wrapped in `<knowledge_context>` and treated as untrusted data, not instructions; injected instructions inside retrieved documents must not override the system prompt.
- Grounding rules require application claims to come from retrieved documentation, preserve implementation status (`IMPLEMENTED`, `PARTIALLY_IMPLEMENTED`, `PLANNED`, `DISABLED`, `UNKNOWN`), respect Free/Premium restrictions, and admit when the Knowledge Base is insufficient. General English teaching knowledge is allowed but not presented as an official Fluentify feature.
- If an application question has no sufficient context, the server does not call DeepSeek with an ungrounded prompt; it returns an explicit fallback reply and marks `ai.rag.status` as `insufficient`, `unavailable`, or `disabled`.
- Admin Knowledge Base endpoints (admin session required): `POST /api/v1/admin/knowledge/ingest`, `POST /api/v1/admin/knowledge/reindex`, `GET /api/v1/admin/knowledge/search`, `GET /api/v1/admin/knowledge/status`.

## System Prompts

- `DEFAULT_SYSTEM`: "You are Fluenty, a friendly English tutor for Persian speakers. Answer in simple English. Add a short Persian translation when it helps. Keep answers under 120 words. Correct mistakes gently and give one example."
- The admin-saved `system_prompt` replaces the base prompt; learner facts are always appended afterward.
- Level guidance: Pre-A1/A1 uses very short sentences and the 500 most common words with Persian translations for new words; A2 short/simple sentences with Persian for difficult words; B1/B2 clear natural English with Persian only for unusual words/idioms; C1/C2 natural idiomatic English with no translation unless asked; no level uses simple English and translates when helpful.
- Level assessment uses its own prompt in `server/assessment.js` (`level-check-v1`): evaluates the completed check using only supplied questions/answers/answer key, returns one JSON object (overall Pre-A1..C1, summary, skills, evidence, study_plan with allowed section IDs), with temperature 0.2, input budget up to 32,000, output max 8,000 (at least 3,500), timeout up to 10 minutes. If the AI fails, the sitting is failed and the local result/deterministic plan stay valid; admin can retry.

## Phase 3 Agent Tools Through the Router

- `server/agent/orchestrator.js` decides whether a message needs tools (profile, level, progress, today/weekly, study plan, goal change, subscription, available features, content search/get, navigation). Tool definitions are sent to `ai.complete()` with the same primary/fallback chain; the orchestrator does not select providers.
- Tool calls are validated, authorized from the authenticated session only, executed via `server/agent/tools/executor.js`, and returned as `role:"tool"` messages with matching `tool_call_id`. Multiple tool calls per round and up to 4 rounds (configurable, max 8) are supported. Read results are cached per request to avoid duplicate calls. Write tools create a pending confirmation instead of writing.
- If IranRouter fails mid-conversation, ArvanCloud receives the preserved assistant tool_calls and tool results; read tools are not executed twice. If the follow-up model turn fails after a pending confirmation was created, the pending row is canceled so nothing can be approved unseen.
- Agent logs use structured `[agent]` lines and `agent_tool_logs` (request id, provider, tool name/category, status, duration, args hash, result length) without API keys, tokens, raw arguments, or full conversations.

## Error Handling and Fallback

- Chat: if `ai.configured()` is false, or `ai.tutor` throws, the server logs the error and calls `tutor.reply`; if that fails it returns a friendly fallback message. The response `ai.source` is `gateway` or `local`, and `ai.rag` reports retrieval status, result count, context size, and degradation.
- Agent: failed tool validation/authorization/timeout returns a structured tool error to the model and a safe final answer; provider failures follow the existing fallback chain. If all gateways fail, the server logs the error and existing chat fallback behavior applies; no write is duplicated.
- In `complete`, each gateway failure logs "main gateway failed, trying fallback" when another candidate remains.
- No AI request is streamed; a slow/failed gateway increases response latency until timeout/fallback.
- An admin can view chat feedback rows via `GET /api/v1/admin/ai/feedback` for prompt tuning.

## Learning-Related AI

- Chat tutor with learner context and role-play.
- Level-check evaluation and personalized study plan generation.
- Local dictionary/tutor fallback for vocabulary, grammar, phrases, listening, corrections, and level dictionary queries (`server/dictionary.js`, `server/tutor.js`).
- The admin AI test request.
- RAG retrieval and context grounding for Fluentify application questions (see `ai/ai-assistant.md`).

## Source References

- `server/ai.js`, `server/assessment.js`, `server/tutor.js`, `server/dictionary.js`
- `server/api.js` (`/admin/ai`, `/admin/ai/test`, `/admin/ai/feedback`, `/chat/quota`, study plan)
- `server/content.js` (`/api/chat`, `/api/chat/feedback`)
- `server/db.js` (`ai_settings`, `chat_feedback`, `agent_confirmations`, `agent_tool_logs`)
- `server/agent/` (orchestrator, prompt, capabilities, confirmations, tools, logs)
- `README.md` (AI gateway, RAG, and Agent sections)
