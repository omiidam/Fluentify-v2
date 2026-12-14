#!/usr/bin/env node
'use strict';

/* Point the packaged Android app at a server.
   Server on the same phone (Termux): npm run android:server
   Emulator:        npm run android:server -- http://10.0.2.2:8765
   Phone on your Wi-Fi: npm run android:server -- http://192.168.1.20:8765
   Your domain:     npm run android:server -- https://fluentify.example.com

   The app can also change this address itself: tap Server in the red bar
   that shows when the server is not found. */

   The app itself is packaged in the APK, so this only changes where the
   /api/* calls go. The page still opens when that server is off. */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const configFile = path.join(root, 'capacitor.config.json');
const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));

let target = process.argv[2] || 'http://localhost:8765';
if (!/^https?:\/\//.test(target)) {
  console.error('Give a full URL, for example http://192.168.1.20:8765');
  process.exit(1);
}
target = target.replace(/\/+$/, '');

fs.writeFileSync(path.join(root, 'android-server.txt'), `${target}\n`);

/* No server.url: Capacitor loads the packaged www/ page. androidScheme stays
   "http" so the page may call a plain HTTP server on the local network. */
config.server = config.server || {};
delete config.server.url;
config.server.cleartext = target.startsWith('http://');
config.server.androidScheme = target.startsWith('http://') ? 'http' : 'https';
fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);

execFileSync(process.execPath, [path.join(__dirname, 'build-www.js')], { stdio: 'inherit' });
console.log(`Android app API server: ${target}`);
console.log('Now run: npm run android:sync');
