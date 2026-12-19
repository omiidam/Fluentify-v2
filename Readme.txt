Fluentify - Node.js edition
===========================

This project uses Node.js only. The database is SQLite3 (better-sqlite3).
The frontend design and files are the same as the original project.
The Android app is built with Capacitor and GitHub Actions.

Run it
------
1. npm install
2. npm run dev        (or: npm start, npm run serve)

Web app:    http://localhost:8765
Admin:      http://localhost:8765/admin
Sign in:    http://localhost:8765/login

The page also opens the sign-in card itself. When the server is online, the
app signs in to the server, so progress syncs.

Default user (learner)
----------------------
Username: learner
Email:    learner@fluentify.app
Password: Goldfinch@4821
Plan:     premium (all panels open for testing)

Default admin
-------------
Email:    admin@fluentify.app
Password: Control@4821
Role:     owner
URL:      http://localhost:8765/admin

Hardcoded sign-in key
---------------------
Key: Sunrise@4821

Use it two ways:
- On the sign-in card: username "keyuser", password "Sunrise@4821".
- On http://localhost:8765/login: put the key in the key box.

The key opens the default learner account. Change it with the
FLUENTIFY_SIGNIN_KEY environment variable, or in server/config.js.

Android app (Capacitor)
-----------------------
The app is packaged inside the APK: the page, the CSS, the fonts and the
pictures. It opens with no network. Only the /api/ calls go to your server.
When the server is off, the first page still opens and a red bar says
"No connection to the server".

No CDN is used. There is no Tailwind, no Google Fonts and no other remote
stylesheet. The fonts are fonts/inter-latin.woff2 and fonts/vazirmatn.woff2,
and the webapp also serves them at /fonts/ so the web page never leaves your
server for a file.

Local test with the Android emulator:
1. npm run dev                      (keep the server running)
2. npm run android:server           (API at http://10.0.2.2:8765, the
                                     emulator's address for your computer)
3. npm run android:sync
4. npm run android:open             (build and run in Android Studio)

Local test with a real phone on the same Wi-Fi:
1. npm run dev
2. Find your computer's IP address, for example 192.168.1.20.
3. npm run android:server -- http://192.168.1.20:8765
4. npm run android:sync
5. Build and install the app. The phone must reach that IP and port.

Later, with your own domain:
1. npm run android:server -- https://your-domain.example
2. npm run android:sync
3. Build a new release APK.

The app files are built by scripts/build-www.js into www/. The same files are
served by the webapp, so the web and the APK show one design and one content.

Android release build
---------------------
GitHub Actions does it: .github/workflows/android-release.yml
- Run on every push to main, or start it by hand (workflow_dispatch).
- It builds the release APK and uploads it as an artifact named
  fluentify-release-apk.
- Set the repository variable ANDROID_SERVER_URL to your domain, so the APK
  points at the right server. Without it the APK uses http://10.0.2.2:8765.
- The workflow signs every APK with one permanent key from GitHub secrets:
  ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD,
  ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD. If any secret is missing, the
  workflow fails and does not build an unsigned APK. The keystore and its
  password are not stored in Git.
- Every build sets a new, higher versionCode. Updates install over the old app.
- After the build, the workflow creates a GitHub Release with the APK link
  and commits release.json. When you run git pull origin main on your
  server, the server restarts and publishes the new version link.
- The server entry point server/index.js watches Git HEAD and release.json
  and restarts the app process cleanly after a pull.

Build the release APK locally:
  cd android && ./gradlew assembleRelease
  APK: android/app/build/outputs/apk/release/app-release.apk

AI gateway (admin)
------------------
Open http://localhost:8765/admin and click AI.

You set one gateway for every learner:
- Gateway: Enabled or Disabled
- API URL: https://api.openai.com/v1, or any full .../chat/completions URL
- Model name: for example gpt-4o-mini
- API key: it stays on the server. The browser and the APK never get it.
- Temperature, max tokens, timeout
- System prompt and extra headers (JSON, for gateways that need api-key or
  other headers)

Click "Save gateway", then "Send test request" to try it.

If the gateway is disabled, slow or failing, the chat uses the local tutor.
Learners still get an answer and never see an error.

Chat dictionary (local, no gateway needed)
------------------------------------------
The Chat section reads lexicon/ directly, both on the server and in the
offline app. Ask:
- define apple          (pronunciation, meanings, Persian, example)
- what does book mean
- synonyms for happy / opposite of hot
- past tense of go / plural of child / forms of go
- examples with achieve / all the meanings of book
- what does bank mean in river bank
- how do I say سفر / معنی apple
It also suggests a close word when the spelling is wrong.


The app cannot find the server
------------------------------
The app does not need the server to open. It needs it for sign-in, sync and
chat.

1. Start the server on the phone:
     cd Fluentify-v2
     npm start
   It listens on port 8765 for the whole phone.

2. Test it in the phone browser: http://localhost:8765
   If this works, the server is fine.

3. Open the app. A red bar shows when the server is not found.
   Tap Server in the bar and type the address:
     http://localhost:8765      the server on this same phone
     http://<phone-ip>:8765     another phone or a computer on your Wi-Fi
   Then the app loads the page again.

The app tries each address by itself: the saved one, the one built into the
APK, then http://localhost:8765 and http://127.0.0.1:8765 on Android.

An old APK has only the built address. Install the newest APK from the
Actions tab first: the Server button is new.

To find the phone address, run this in Termux:
     ip addr show wlan0 | grep 'inet '

Data
----
The database file is data/fluentify.db. Delete it to start again; the server
makes the schema and the seed accounts on the next start.

Notes
-----
- The frontend is unchanged: web/, brand/, fonts/, kids/, nlp/, spell/ and the
  JSON content files are the same files the original project served.
- The chat panel uses a small JavaScript tutor (server/tutor.js). It reads the
  same glossary, phrases and grammar files. It is not the original Python
  chatbot engine.
- Some original backend extras (payments, email reset) are not
  part of this migration. The admin panel shows the parts that are.
