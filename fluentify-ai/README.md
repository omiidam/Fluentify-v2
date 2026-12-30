# Fluentify AI Knowledge Base

This folder is the authoritative, implementation-based knowledge source about the Fluentify learner application. It is written for developers, the RAG retrieval pipeline, and the Fluentify AI assistant.

Phase 1 created the documentation and validator. Phase 2 adds retrieval-augmented generation (RAG) ingestion and hybrid retrieval in `server/rag/`; see `eval/rag-eval.json` for the Persian/English evaluation dataset. Tool calling, agent orchestration, and model fine-tuning are not part of Phase 2.

## Structure

- `knowledge/core/` — application overview, architecture, user categories, navigation, and terminology.
- `knowledge/features/` — one document per implemented or partially implemented learner feature, with a fixed 13-section format and one machine-readable metadata block.
- `knowledge/learning/` — CEFR levels, level assessment, study plan, goals, progress, and the learning path.
- `knowledge/user/` — account, profile, kids mode, adults mode, and subscriptions.
- `knowledge/ai/` — the Fluenty chat assistant, provider chain, capabilities, and limitations.
- `knowledge/policies/` — feature availability, access control, known limitations, and unsupported functionality.
- `knowledge/faq/` — verified frequently asked questions.
- `knowledge/manifest.json` — document index for discovery.
- `agent/system-prompt.md` — modular system prompt for Fluentify's AI assistant.
- `validate.js` — dependency-free validation script.

## Status values

- `IMPLEMENTED` — available and working in the current code.
- `PARTIALLY_IMPLEMENTED` — some verified functionality exists; gaps are listed in the document.
- `PLANNED` — intended but not implemented (none verified in this repository).
- `DISABLED` — code or UI exists but is not available (none verified as fully disabled; unconfigured services are documented as limitations).
- `UNKNOWN` — evidence is insufficient (none used for features; open questions are listed in the report and policies).

## Ground rules

- Every statement is based on files in this repository.
- Source code is the authority when UI text, old documents, or comments disagree.
- Secrets, API keys, passwords, and private user data are intentionally excluded.
- Feature IDs are stable and lower-case with hyphens.
- When a feature differs for Kids and Adults, the difference is stated explicitly.

## Validation

Run from the repository root:

```bash
node fluentify-ai/validate.js
```

The script checks manifest JSON and paths, feature metadata schema, duplicate feature IDs, required sections, internal document links, required core documents, the system prompt, and that feature documents are not empty placeholders.
