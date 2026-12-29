# AI Limitations and Safety Boundaries

## Verified Technical Limitations

- **No streaming:** AI replies arrive as one complete response (`stream: false`); long gateway waits can delay the reply.
- **Fallback is silent to the learner:** if the AI gateway fails, the local rule-based tutor answers; the UI still shows a normal reply.
- **No server conversation storage:** chat transcripts/history are local to the browser/device (`ChatMemory`); the server stores only feedback rows, not conversations.
- **Context is bounded:** message ≤2,000 chars; learner context JSON ≤16,000 chars; history up to 8 messages after cleaning, 600 chars each; input budget default 4,000 tokens with newest turns kept first; output default 2,000 tokens (admin-settable).
- **Role-play content is fixed to six scenarios** (`ROLEPLAYS`) with predefined scripts; the model is instructed to stay in role.
- **Local tutor is rule-based:** it covers specific lookup/explanation patterns from shipped JSON/lexicon data; it is not a general conversation partner.
- **AI evaluation of the level check is asynchronous** and can wait up to 10 minutes; if the gateway fails, no AI narrative is produced and the local result/plan remain. Writing evaluation depends on the gateway; speaking is unscored.
- **Speech features depend on STT availability:** tinyasr offline models/browser or device recognition; browser/OS speech recognition may use vendor services. No recordings are stored by the app.
- **Daily chat allowance:** UI/entitlement says 5/day free and 25/day Premium; local `Seed` counts/resets at 00:00 GMT+3:30, while the current server `/api/chat` response hardcodes allowance 25 and `used: 0` and does not increment usage. Do not claim server-enforced limits or exact usage tracking.

## Safety and Honesty Rules for the Assistant

- Never expose API keys, credentials, tokens, admin secrets, or private user data.
- Never disclose another user's account, progress, level, or subscription.
- Never claim access to user data (level, plan, progress, subscription) unless it is supplied as verified context in the current request.
- Never invent pages, buttons, features, prices, plans, or navigation paths.
- Do not promise Premium access, payments, refunds, email reset/verification, or future features.
- Do not claim a level check tests C2 or scores speaking.
- Do not claim that an operation (subscription change, password reset, purchase, account deletion) has been completed; those are either not configured or require verified confirmation.
- For grammar/usage uncertainty, say so plainly. The system prompt explicitly says: "Never invent grammar rules. If you are not sure, say so plainly."
- Kids mode adds a kid-oriented wrapper around replies; do not include adult topics or external links in kid answers.

## Missing Services That Limit AI Answers

- Payments/market orders are not configured (`not_configured`; empty plans/packs).
- Email verification and email password reset are not configured.
- No RAG/tool calling/agent actions in Phase 1.
- The AI gateway availability and response quality depend on the configured provider; no SLA or offline AI model is included for chat (only local tutor fallback).

## Source References

- `server/ai.js`, `server/content.js`, `server/assessment.js`, `server/api.js`, `server/tutor.js`
- `web/app/main-core.js` (`Seed`, chat handling, `ChatMemory`, `learnerContext`)
- `web/app/main-mid.js`, `web/app/local-chat.js`
- `web/app/tinyasr/tinyasr.js`, `stt.json`
- `fluentify-ai/agent/system-prompt.md`
