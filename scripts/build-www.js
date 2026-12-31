#!/usr/bin/env node
'use strict';

/* Build the local copy of the app for the APK.
   The page, its CSS, its fonts, its pictures and the spell files go into www/,
   so the app opens with no network. Only /api/* calls leave the device, and
   they go to the server written in android-server.txt.

   Run through: npm run android:sync */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/* Build the minified copies first, so page.js inlines the compact shell. */
try {
  execFileSync(process.execPath, [path.join(__dirname, 'minify.js')], { stdio: 'inherit' });
} catch (e) {
  console.warn('minify skipped: ' + (e && e.message ? e.message : e));
}

const page = require('../server/page');
const { renderPage } = page;

const root = path.join(__dirname, '..');
const www = path.join(root, 'www');
const targetFile = path.join(root, 'android-server.txt');

const readTarget = () => {
  if (process.env.FLUENTIFY_SERVER_URL) return process.env.FLUENTIFY_SERVER_URL.trim();
  try {
    return fs.readFileSync(targetFile, 'utf8').trim();
  } catch (e) {
    return 'http://localhost:8765';
  }
};

const server = readTarget().replace(/\/+$/, '');
if (!/^https?:\/\//.test(server)) {
  console.error(`android-server.txt must hold a full URL, not "${server}"`);
  process.exit(1);
}

/* Every folder the page opens with a relative path, so it can be read from
   the APK instead of over the network. lexicon/ is included so the offline
   chat keeps its full dictionary. The other JSON content is read by the
   server only, so it stays out of the package.

   Copy rules are per-folder runtime files only. Development/source files
   (nlp/src, build scripts, lockfiles, license/readme texts that the page
   never requests) stay out of the APK; brand/fox-source.png is the design
   source the other fox pictures were cut from and is never requested at
   runtime (page.html mentions it only in a comment). */
const LOCAL_DIRS = ['fonts', 'brand', 'kids', 'lexicon'];
const SPELL_FILES = ['nspell.js', 'en_US.aff', 'en_US.dic', 'COPYING-en_US'];
const NLP_FILES = ['fluentify-nlp.js', 'THIRD-PARTY-NOTICES.md'];

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });

const html = renderPage('android', server);
fs.writeFileSync(path.join(www, 'index.html'), html);

/* The split shell files stay external in the APK too, in the same app/
   folder the page asks for. The service worker and offline chat dictionary
   are written from the same source the server uses. */
const APP_FILES = {
  'page-head.css': 'web/app/page-head.css',
  'page-body.css': 'web/app/page-body.css',
  'main-core.js': 'web/app/main-core.js',
  'howler.min.js': 'web/app/howler.min.js',
  'main-mid.js': 'web/app/main-mid.js',
  'main-late.js': 'web/app/main-late.js',
  'crossword.js': 'web/app/crossword.js',
  'wordquest.js': 'web/app/wordquest.js',
  'heroquest.js': 'web/app/heroquest.js',
  'kids.css': 'web/app/kids.css',
  'kids-tools.js': 'web/app/kids-tools.js',
  'adults.js': 'web/app/adults.js',
  'kids-account.js': 'web/app/kids-account.js',
  'home.css': 'web/home.css',
  'boot.css': 'web/boot/boot.css',
  'boot.js': 'web/boot/boot.js',
  'cloud.js': 'web/cloud/cloud.js',
  'premium.css': 'web/premium.css',
  'premium.js': 'web/premium.js',
};
const appDir = path.join(www, 'app');
fs.mkdirSync(appDir, { recursive: true });
for (const [name, rel] of Object.entries(APP_FILES)) {
  const min = path.join(root, 'web', 'min', rel.replace(/^web\//, ''));
  const source = fs.existsSync(min) ? min : path.join(root, rel);
  if (!fs.existsSync(source)) {
    console.error(`Missing app asset: ${rel}`);
    process.exit(1);
  }
  fs.copyFileSync(source, path.join(appDir, name));
}
fs.writeFileSync(path.join(appDir, 'local-chat.js'), page.localChatScript());
fs.writeFileSync(path.join(www, 'sw.js'), page.swScript);

/* Offline voice engine for the APK. The script sits beside the other app
   files; the engine, VAD and model sit in tinyasr/ so the page finds them at
   the same relative path it uses on the web. */
const tinyDir = path.join(root, 'web', 'tinyasr');
const tinyScript = path.join(tinyDir, 'tinyasr.js');
if (fs.existsSync(tinyScript)) fs.copyFileSync(tinyScript, path.join(appDir, 'tinyasr.js'));
if (fs.existsSync(tinyDir)) {
  const dst = path.join(www, 'tinyasr');
  fs.mkdirSync(dst, { recursive: true });
  for (const name of ['tinyasr-relaxed.wasm', 'tinyasr.wasm', 'silero_vad.onnx.gz',
    'tinyasr-dsp.js', 'en-ru-uk.tzf.gz', 'LICENSE']) {
    const file = path.join(tinyDir, name);
    if (fs.existsSync(file)) fs.copyFileSync(file, path.join(dst, name));
  }
}

const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, dereference: true });
};

let copied = 0;
for (const dir of LOCAL_DIRS) {
  const source = path.join(root, dir);
  if (!fs.existsSync(source)) {
    console.error(`Missing asset folder: ${dir}`);
    process.exit(1);
  }
  const dest = path.join(www, dir);
  if (dir === 'brand') {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
      if (entry.name === 'fox-source.png') continue;
      copy(path.join(source, entry.name), path.join(dest, entry.name));
    }
  } else {
    copy(source, dest);
  }
  copied += 1;
}
for (const [dir, files] of [['spell', SPELL_FILES], ['nlp', NLP_FILES]]) {
  const dest = path.join(www, dir);
  fs.mkdirSync(dest, { recursive: true });
  for (const file of files) {
    const source = path.join(root, dir, file);
    if (!fs.existsSync(source)) {
      console.error(`Missing runtime file: ${dir}/${file}`);
      process.exit(1);
    }
    copy(source, path.join(dest, file));
  }
  copied += 1;
}
/* The icon Capacitor and the splash screen read. */
for (const icon of ['fox-face.png', 'fox-mark.png']) {
  const source = path.join(root, 'brand', icon);
  if (fs.existsSync(source)) copy(source, path.join(www, icon));
}

const size = (dir) => {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? size(full) : fs.statSync(full).size;
  }
  return total;
};

console.log(`Local app built in www/ (${(size(www) / 1048576).toFixed(1)} MB, ${copied} asset folders)`);
console.log(`API server for the APK: ${server}`);
