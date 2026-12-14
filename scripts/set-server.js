#!/usr/bin/env node
'use strict';

/* Point the Android app at a server.
   Local emulator:  npm run android:server
   A phone on the LAN: npm run android:server -- http://192.168.1.20:8765
   Your domain:     npm run android:server -- https://fluentify.example.com
   Then run: npm run android:sync */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const file = path.join(root, 'capacitor.config.json');
const config = JSON.parse(fs.readFileSync(file, 'utf8'));

let target = process.argv[2] || 'http://10.0.2.2:8765';
if (!/^https?:\/\//.test(target)) {
  console.error('Give a full URL, for example http://192.168.1.20:8765');
  process.exit(1);
}
target = target.replace(/\/+$/, '');

config.server = config.server || {};
config.server.url = target;
config.server.cleartext = target.startsWith('http://');
config.server.androidScheme = config.server.cleartext ? 'http' : 'https';

fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
console.log(`Android app will load: ${target}`);
console.log('Now run: npm run android:sync');
