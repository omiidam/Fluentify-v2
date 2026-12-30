# Fluentify (Node.js)

A Node.js-only build of Fluentify: Express for the server, SQLite3
(`better-sqlite3`) for the database, the unchanged frontend, and a Capacitor
Android app built by GitHub Actions.

## Run

```bash
npm install
npm run site:build   # writes the Next.js landing site to website/out
npm run dev
```

- Website (Persian landing page): http://localhost:8765
- Web app: http://localhost:8765/app
- Admin: http://localhost:8765/admin
- Sign in: http://localhost:8765/login

`npm run dev`, `npm start` and `npm run serve` all start the same server:
the website, the web app, the admin panel and the API in one process on one
port. The website is already built in `website/out`, so `npm run dev` works
after a clone; run `npm run site:build` after changing files in `website/`.

## Accounts

The default learner, the default admin and the hardcoded sign-in key are in
[Readme.txt](Readme.txt).

## Layout

| Path | What it is |
| --- | --- |
| `server/index.js` | Express supervisor and single-server entry |
| `server/app.js` | Express app: website, web app at `/app`, assets, `/api/*`, `/api/v1`, `/admin` |
| `server/site-data.js` | Live content stats and demo data for the website |
| `website/` | Next.js + TypeScript + Tailwind landing site (static export) |
| `scripts/build-site.js` | Builds the website into `website/out` |
| `server/db.js` | SQLite3 schema, migrations and seed |
| `server/api.js` | Accounts, sessions, bootstrap, sync, admin API |
| `server/content.js` | The content routes the page reads (`/api/vocabulary` and the rest) |
| `server/tutor.js` | The chat panel's small JavaScript tutor |
| `server/dictionary.js` | The chat's full local dictionary from `lexicon/` |
| `server/ai.js` | The one AI gateway: URL, model, key and fallback |
| `server/views/page.html` | The learner page template (same design and markup) |
| `server/views/admin.html` | The admin control panel |
| `web/`, `brand/`, `fonts/`, `kids/`, `nlp/`, `spell/`, `*.json` | Frontend and content, unchanged |
| `android/` | Capacitor Android project |
| `www/` | Capacitor web assets |
| `.github/workflows/android-release.yml` | Release APK build |

## Website

The Persian landing page lives in `website/` and uses Next.js (App Router),
TypeScript, Tailwind CSS, `framer-motion`, `lucide-react`, `next-themes`,
`sonner`, `react-countup`, `tailwindcss-animate`, `class-variance-authority`,
`clsx` and `tailwind-merge`.

```bash
npm run site:build
npm run dev
```

The Express server serves the exported site from `website/out` at `/`. The old
web learner app moved to `/app`; its assets stay on the same routes
(`/app/main-core.js` etc.), the APK keeps loading its own local `www/` copy,
and `/admin` is unchanged.

- **Live data:** the site fetches `GET /api/v1/site`, which reads the same
  SQLite release, announcement, maintenance and feature rows as the APK
  bootstrap call and the same content files as the app panels. Admin changes
  and new `release.json` values appear without a separate upload.
- **Open app / download:** on Android the button tries
  `fluentify://open` (registered in `AndroidManifest.xml`) with a release
  download fallback. If the APK is not installed, the browser downloads the
  latest APK link from the release row. On other systems it goes straight to
  the APK download.
- **Release workflow:** `.github/workflows/android-release.yml` runs
  `npm run site:build` after writing the new `release.json`, then commits both
  `release.json` and `website/out`, so a new APK and the updated website arrive
  in the same pull and the supervisor restarts the single server.

## Android

The APK carries the page, the CSS, the fonts and the pictures, so it opens with
no network. Only `/api/` calls go to the server. If the server is off, the page
still opens and a red bar says there is no connection.

`scripts/build-www.js` renders the page into `www/` and copies `fonts/`,
`brand/`, `kids/`, `lexicon/`, `nlp/` and `spell/`. There is no CDN: fonts are
local files, and the webapp serves the same files at `/fonts/`.

```bash
npm run dev                 # keep this running
npm run android:server      # API at http://10.0.2.2:8765 (emulator)
npm run android:sync
npm run android:open
```

For a phone on the same Wi-Fi:

```bash
npm run android:server -- http://192.168.1.20:8765
```

For your domain later:

```bash
npm run android:server -- https://your-domain.example
npm run android:sync
```

`android-server.txt` holds the API address for the APK. The GitHub workflow
builds the release APK on every push to `main`. Set the repository variable
`ANDROID_SERVER_URL` to your domain so the APK points at the right server.

## Updates after `git pull`

`server/index.js` is a small supervisor. It runs `server/app.js` and watches
Git `HEAD` and `release.json`. After you run `git pull origin main` on the
server, it restarts the app process cleanly within a few seconds. Restart
the server one time after the first pull with this supervisor. Later pulls
restart it by themselves.

On every push to `main`, the GitHub workflow:

1. builds a signed release APK with one permanent key stored in
   `android/keystore/upload-keystore.jks`; no GitHub secrets are needed
2. sets a `versionCode` from the current time, so every new APK is higher
   than the last one and installs over the old app
3. creates a GitHub Release with the APK link
4. commits `release.json` with the version and APK link

When the server pulls `release.json`, the server publishes that release in
its database. The in-app update banner then shows the new version and links
to the APK.

All builds use the same key in the repository. If your phone has an APK signed
with a different old key, uninstall that old APK one time, then install the
new one. Later updates install over it.

Google Play Protect can still warn about any app installed from a browser
instead of Google Play. A stable key and a release build reduce the warning,
but only Google Play distribution removes it for all users.

## Assets

Everything the page shows comes from this server or from the APK:

- fonts: `fonts/inter-latin.woff2`, `fonts/vazirmatn.woff2` (served at `/fonts/`)
- pictures: `brand/`, `kids/` (served at `/brand/`, `/kids/`)
- spell data: `nlp/`, `spell/` (served at `/nlp/`, `/spell/`)

The page has no external stylesheet or font link.

## AI gateway

The chatbot uses **IranRouter** (`https://iranrouter.com/v1`, model
`deepseek/deepseek-v4.1-flash-1214`) as its main gateway. If IranRouter is not
reachable or fails, the server tries **ArvanCloud** (`ARVAN_AI_*`) next. If
both fail, the local tutor answers. One gateway chain serves every learner.

`.env` keys:

- `AI_BASE_URL`: override the main IranRouter URL
- `AI_MODEL`: override the main model
- `AI_API_KEY`: override the main key (stays on the server)
- `AI_TIMEOUT_MS`: optional timeout, default 45000 ms
- `ARVAN_AI_ENDPOINT`, `ARVAN_AI_MODEL`, `ARVAN_AI_API_KEY`: fallback gateway

When the environment holds all three `AI_*` values, they override the main
gateway. A saved ArvanCloud URL in `/admin` → **AI** is used only as the
fallback and cannot replace IranRouter.

Admin panel settings:

Set:

- enable or disable the gateway
- the API URL: `https://api.openai.com/v1`, or any OpenAI-compatible
  `…/chat/completions` URL
- the model name, for example `gpt-4o-mini`
- the API key. It stays on the server; the browser and the APK never get it.
- temperature, max tokens, timeout, the system prompt and extra headers (JSON)

**Save gateway** stores it in SQLite. **Send test request** calls it once and
shows the answer and the time. If the gateway is off, slow or failing, the chat
falls back to the local tutor, so learners never see an error.

## Retrieval-augmented generation (RAG)

The Fluenty section grounds application questions in the Fluentify Knowledge
Base (`fluentify-ai/knowledge/manifest.json`). The RAG pipeline lives in
`server/rag/` and uses the existing SQLite database: `baai/bge-m3` embeddings
(1024-dimensional, multilingual) plus FTS5 keyword search combined with
Reciprocal Rank Fusion. The embedding provider is configured with
`EMBEDDING_*` environment variables (or falls back to `AI_BASE_URL` /
`AI_API_KEY`), independently from the DeepSeek chat model.

When an application question has verified context, the server adds a bounded
`FLUENTIFY KNOWLEDGE CONTEXT` block to the existing system prompt and sends it
through the existing DeepSeek gateway chain. When context is missing or
insufficient, the server returns an explicit fallback instead of inventing an
answer. General English questions keep the normal tutor path. See
`.env.example` for tuning variables.

Run ingestion manually or manage the index from the admin API:

- `npm run rag:ingest` — incremental ingest (skips unchanged documents)
- `npm run rag:reindex` — full rebuild
- `npm run rag:eval` — Persian/English retrieval evaluation
- Admin endpoints (admin session required): `POST /api/v1/admin/knowledge/ingest`,
  `POST /api/v1/admin/knowledge/reindex`, `GET /api/v1/admin/knowledge/search`,
  `GET /api/v1/admin/knowledge/status`.

The server also starts a background incremental ingest after it begins
listening (`RAG_AUTO_INGEST=0` turns this off).

## AI Agent and tool calling (Phase 3)

The Fluenty chat is also an Agent for supported user-specific requests. The
Agent lives in `server/agent/` and uses the same gateway chain in `server/ai.js`
(IranRouter primary, ArvanCloud fallback). It does not select providers itself.
Both configured providers support native OpenAI-style tool calls; the existing
`complete` router sends tool definitions and normalized tool results, and the
provider capability registry skips a provider only when it reports unsupported
tools.

- **Read tools:** `get_user_profile`, `get_user_level`, `get_learning_progress`,
  `get_today_tasks`, `get_weekly_progress`, `get_study_plan`,
  `get_subscription_status`, `get_available_features`, `search_learning_content`,
  `get_learning_content`, and `navigate_to_page` (returns an approved frontend
  action; never an external URL).
- **Write tool:** `update_study_goal` changes the adult daily goal (5, 10, 15, 30,
  or 60 minutes). It creates a pending confirmation in SQLite; nothing changes
  until the user confirms by chat (`yes` / `بله`) or the confirmation card. The
  approval writes through `sync_records`, verifies the value, returns `apply_goal`
  for the device key, and cannot run twice.
- **Security:** tool identity comes only from the authenticated session; model
  arguments cannot supply a user id. Unknown tools, invalid arguments,
  unauthorized calls, unknown routes, and Kids/Adult mismatches are rejected.
  Confirmation rows are user- and argument-bound and expire after 10 minutes by
  default. `POST /api/v1/agent/confirm` is the explicit approval endpoint.
- **Data limits:** user data comes from server SQLite and synced records only;
  unsynced device-only progress is reported as unavailable, not invented.
  Writing, speaking, and exercises have no standalone searchable content library.
- **Logging:** structured `[agent]` logs and `agent_tool_logs` store request id,
  provider/fallback, tool, status, duration, and argument hash, never keys,
  tokens, raw arguments, or full conversations.

Environment overrides: `AGENT_ENABLED=1`, `AGENT_MAX_TOOL_ROUNDS=4` (max 8),
`AGENT_TOOL_TIMEOUT_MS=5000`, `AGENT_CONFIRM_TTL_MS=600000`.

Run the Agent tests with a temporary database and local mock provider:

```
npm run test:agent
```

## Chat dictionary

Open the Chat section. The local tutor reads `lexicon/` (739 shards, 70,392
headwords, 111,588 senses), so it works with the AI gateway off and in the
offline Android app. It answers:

- `define apple` or `what does serendipity mean` — pronunciation, word class,
  senses, Persian meaning and examples
- `synonyms for happy` and `opposite of hot`
- `past tense of go`, `plural of child` and `forms of go`
- `examples with achieve`
- `all the meanings of book`
- `what does bank mean in river bank` — picks the sense for that sentence
- `how do I say سفر` and `معنی apple`
- a misspelled word gives a close headword suggestion (`serendpity` →
  `serendipity`)

The server reads shards from disk. The page fetches only the shards a message
needs from `/lexicon/`, so the 18 MB dictionary is never loaded at once. The
same files are packed into the APK for the offline chat.

## The app cannot find the server

The app opens without a server. Sign-in, sync and chat need one.

1. Start it on the phone: `npm start`. It listens on `0.0.0.0:8765`.
2. Check `http://localhost:8765/app` in the phone browser (the public site is at `http://localhost:8765`).
3. Open the app. When the server is not found, a red bar shows the address
   it tried. Tap **Server** and type the right one:
   - `http://localhost:8765` for the server on the same phone (Termux)
   - `http://<phone-ip>:8765` for another device on the same Wi-Fi
   The app saves the address and reloads.

On Android the app tries, in order: the saved address, the address built into
the APK, `http://localhost:8765`, `http://127.0.0.1:8765`. The first one that
answers `/health/live` is used. `npm run android:server -- <url>`
only sets the address built into the APK (default `http://localhost:8765`).
The Server button needs a current APK.

## Data

SQLite3 file: `data/fluentify.db`. Delete it to reseed the accounts and the
first configuration.

## Outbound webhooks (Svix)

Key events from the audit trail are sent to [Svix](https://docs.svix.com) as
messages through the Svix SDK. Svix signs each request to customer endpoints
with the Standard Webhooks headers, retries failed deliveries and keeps the
delivery logs. Set `SVIX_API_KEY` to your Svix API key. Leave it empty to turn
webhooks off.

`server/webhooks.js` creates one Svix client and uses the `fluentify` Svix
application by default (set `SVIX_APP_ID` to use another stable UID). Add your
customer endpoints to that application in the Svix dashboard, or generate an
App Portal link for them there. Each audit action is the `eventType`, for
example `auth.register`, `auth.login`, `upgrade.requested` and
`user.status`. The payload holds the actor, target and event details.
