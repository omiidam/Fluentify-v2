# Fluentify (Node.js)

A Node.js-only build of Fluentify: Express for the server, SQLite3
(`better-sqlite3`) for the database, the unchanged frontend, and a Capacitor
Android app built by GitHub Actions.

## Run

```bash
npm install
npm run dev
```

- App: http://localhost:8765
- Admin: http://localhost:8765/admin
- Sign in: http://localhost:8765/login

`npm run dev`, `npm start` and `npm run serve` all start the same server:
frontend and backend in one process.

## Accounts

The default learner, the default admin and the hardcoded sign-in key are in
[Readme.txt](Readme.txt).

## Layout

| Path | What it is |
| --- | --- |
| `server/index.js` | Express app: page, assets, `/api/*`, `/api/v1`, `/admin` |
| `server/db.js` | SQLite3 schema, migrations and seed |
| `server/api.js` | Accounts, sessions, bootstrap, sync, admin API |
| `server/content.js` | The content routes the page reads (`/api/vocabulary` and the rest) |
| `server/tutor.js` | The chat panel's small JavaScript tutor |
| `server/views/page.html` | The learner page template (same design and markup) |
| `server/views/admin.html` | The admin control panel |
| `web/`, `brand/`, `fonts/`, `kids/`, `nlp/`, `spell/`, `*.json` | Frontend and content, unchanged |
| `android/` | Capacitor Android project |
| `www/` | Capacitor web assets |
| `.github/workflows/android-release.yml` | Release APK build |

## Android

The Android app is a Capacitor shell that loads the app page from your server,
so the web and Android builds are the same page.

```bash
npm run dev                 # keep this running
npm run android:server      # http://10.0.2.2:8765 (emulator)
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

The GitHub workflow builds the release APK on every push to `main`. Set the
repository variable `ANDROID_SERVER_URL` to your domain so the APK points at
the right server.

## Data

SQLite3 file: `data/fluentify.db`. Delete it to reseed the accounts and the
first configuration.
