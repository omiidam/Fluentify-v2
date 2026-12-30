# Frequently Asked Questions

Answers are limited to functionality verified in the current repository. Unresolved items are marked as unresolved.

## Application Navigation

**Where can I find Vocabulary?**
Open the `Vocab` tile in the header (`#vtoggle`). Adults get the adult vocabulary catalog; kids get kid word themes. See `core/navigation.md` and `features/vocabulary.md`.

**How do I open Grammar, Listening, Reading, Stories, Books, or Sentences?**
Use the header tiles `Grammar`, `Listen`, `Reading`, `Stories`, `Books`, and `Say` respectively. Books and Level check are for adults. See `core/navigation.md`.

**How do I analyze a sentence?**
Open the header tile `Analyze` (`#ntoggle`), type one English sentence, and press `Analyze`. You can also ask in chat. See `features/sentence-analyzer.md`.

**Where can I find the AI assistant?**
The chat is the `Fluenty` tile (`#chattoggle`); it is the base screen. Switch between `نوشتن` (write) and `شنیدن` (listen) in the chat header. See `features/ai-assistant.md`.

**Where is Practice?**
On the adult chat screen, tap the floating Practice button (`#prfab`). It lists Word partners, Register, Dictation, Say it, and What slips. Kids do not have this drawer. See `features/exercises.md`.

## Learning Features

**Is there a standalone Writing panel?**
No. Writing practice exists inside the Level check, Weekly quiz paragraph, Grammar/Books exercises, chat, and the kids sentence builder. The feature is `PARTIALLY_IMPLEMENTED`. See `features/writing.md`.

**Is there a standalone Speaking course?**
No. Speaking is practiced in chat listen mode, Practice Say it/Dictation, the Level check speaking tasks (not scored), and kids Say the word. The feature is `PARTIALLY_IMPLEMENTED`. See `features/speaking.md`.

**How do I review saved words?**
Adults open `Review` from the header or the Home due-review card. Kids get the daily five-word review from their home/tools. See `features/review.md`.

**What is the weekly quiz?**
An adult quiz built from items learned during the week plus a short paragraph. It opens from the Home weekly card when enough items exist and its window is open; it has no header tile. See `features/weekly-quiz.md`.

**How do The Books work?**
The adult `Books` panel has three books: *504 Absolutely Essential Words*, *1100 Words You Need to Know*, and *Understanding and Using English Grammar*. Each lesson has words, examples, exercises, and an exam. Free adults see only the first lesson of each book in limited mode. See `features/books.md`.

## CEFR and Level Assessment

**Which CEFR levels does Fluentify use?**
Pre-A1, A1, A2, B1, B2, C1, C2 are defined in the app. The level check tests A1–C1; C2 is not tested. See `learning/cefr-levels.md`.

**How do I start the Level check?**
Adults open the header tile `Level` (`#lvltoggle`). It is a one-time adaptive placement check. Kids do not have it. See `learning/level-assessment.md`.

**What does the Level check measure?**
Grammar, vocabulary, reading, listening, interaction, mediation, and writing (assessed); speaking is practiced but unscored. Question types include MCQ, cloze, ordering, error correction, transformation, short writing, and speaking. See `learning/level-assessment.md`.

**What score do I need for each level?**
The cutoffs are 0.16, 0.34, 0.52, 0.70, and 0.88; for a 65-question paper they correspond to 11=A1, 23=A2, 34=B1, 46=B2, 58=C1. The paper is adaptive; strong A1/A2/B1 evidence opens B2, and strong B2 opens C1. See `learning/level-assessment.md`.

**How long does the AI review take?**
The server allows up to 10 minutes for the AI evaluation and stores the sitting while pending. If the gateway fails, the local result and deterministic plan still stay valid, and an admin can retry. See `learning/level-assessment.md`.

**What is the Learning Path?**
An adult course with seven levels from Pre-A1 to C2, units, lessons, exercises, and a final exam per level. The `Path` tile appears after a level placement. See `learning/learning-path.md`.

## Study Plan and Goals

**Where is my study plan?**
On the adult `Home` dashboard in the study plan card. Plan rows open their sections. See `learning/study-plan.md`.

**Can I change the order of my study plan?**
Yes. The plan supports reordering and restoring the evidence order. The set of sections cannot be manually added/removed. See `learning/study-plan.md`.

**What daily goals can I choose?**
Adults choose 5, 10, 15, 30, or 60 minutes per day (default 10) on Home or in Account. Kids use daily stars instead. The goal is a target, not a time-lock. See `learning/learning-goals.md`.

## Accounts, Kids/Adults, Subscriptions

**Do I need an account?**
The app uses a local account on the device when offline and can use a server account when online. Sign-in, sync, and AI chat need the server; many learning features work offline. See `user/account.md`.

**I forgot my password. Can I reset it by email?**
Email delivery is not configured in this Node.js edition. The server forgot endpoint returns `sent:false`; reset/verify endpoints return `not_configured`. Device-local accounts have a local recovery path based on the stored account's username and email. See `policies/known-limitations.md`.

**How are Kids and Adults chosen?**
Age under 15 is Kids; 15 and older is Adults. The account panel also has a Kids/Adults switch. See `core/user-categories.md`.

**What can kids access?**
Kid home, kid versions of vocabulary/grammar/listening/reading/stories/sentences, analysis, daily review, sentence builder, say-the-word, story maker, parent report, and three games (Hero Quest, Word Quest, Crossword). Kids do not get Level check, Learning Path, Books, Practice drawer, Weekly quiz, or adult Review deck. Kids bypass adult lesson locks. See `user/kids-mode.md`.

**What is included for free, and what needs Premium?**
Free: Home, chat (displayed 5 messages/day), Today, Review, stories, sentences, analyzer, practice, weekly quiz, level check, study plan, reading first strategy, first 2 vocabulary domains, first 2 grammar lessons per level, Travel listening, first lesson of each book. Premium: full lesson access and 25 chat messages/day displayed (BBC is premium by default). Free counts can be changed by an admin. See `policies/feature-availability.md`.

**How do I buy Premium?**
There is no working checkout in this edition. Payments are not configured; the Store has empty plans/packs and orders return `not_configured`. You can submit an upgrade request from the Account store, which queues an audit event for admin follow-up. An administrator can change a subscription plan. See `user/subscriptions.md`.

**Is there an official price for Premium?**
Unresolved. No price data is stored in the repository; market plans/packs are empty. Ask an administrator.

## AI Assistant

**What can Fluenty do?**
Answer English questions, correct mistakes gently, explain vocabulary and grammar, run role-plays, analyze sentences, save words to review, open panels by name, accept voice input, play replies, and fall back to a local tutor. See `knowledge/ai/ai-capabilities.md`.

**Does Fluenty remember my previous chats?**
Chat context is held locally on the device; the server does not store the conversation transcript. It stores chat feedback rows. Clearing local data or using another device can lose chat history. See `knowledge/ai/ai-limitations.md`.

**Which AI model/provider does Fluentify use?**
Server-side IranRouter primary gateway with the DeepSeek model (default `deepseek/deepseek-v4.1-flash-1214`), ArvanCloud fallback, and local tutor fallback. Keys stay on the server. See `knowledge/ai/deepseek-integration.md`.

**Does Fluentify use RAG or tool calling?**
Fluentify uses both. Phase 2 RAG retrieves verified Knowledge Base chunks with multilingual embeddings and keyword search for application questions and grounds DeepSeek answers in that context. Phase 3 Agent tool calling handles supported user-data requests (profile, level, progress, study plan, tasks, subscription, available features), gated content search/get, approved panel navigation, and confirmed daily-goal updates for the signed-in user. General and knowledge questions stay on the RAG/tutor path without unnecessary tool calls. See `knowledge/ai/ai-assistant.md` and `knowledge/policies/unsupported-functionality.md`.
