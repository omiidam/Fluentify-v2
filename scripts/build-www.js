#!/usr/bin/env node
'use strict';

/* Build the local copy of the app for the APK.
   The page, its CSS, its fonts, its pictures and the spell files go into www/,
   so the app opens with no network. Only /api/* calls leave the device, and
   they go to the server written in android-server.txt.

   Run through: npm run android:sync */

const fs = require('fs');
const path = require('path');
const { renderPage } = require('../server/page');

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
   the APK instead of over the network. lexicon/ and the JSON content are read
   by the server only, so they stay out of the package. */
const LOCAL_DIRS = ['fonts', 'brand', 'kids', 'nlp', 'spell'];

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });

const html = renderPage('android', server);
fs.writeFileSync(path.join(www, 'index.html'), html);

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
  copy(source, path.join(www, dir));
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
