#!/usr/bin/env node
'use strict';

/* Build the Next.js static landing site into website/out. The Express server
   serves that folder from the same process and port as the API, the web app
   and the admin panel. Run with: npm run site:build */

const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const website = path.join(root, 'website');

let nextBin;
try {
  nextBin = require.resolve('next/dist/bin/next', { paths: [root] });
} catch (err) {
  console.error('Next.js is not installed. Run npm install first.');
  process.exit(1);
}

const result = spawnSync(process.execPath, [nextBin, 'build'], {
  cwd: website,
  stdio: 'inherit',
  env: { ...process.env, FLUENTIFY_ROOT: root, NODE_ENV: 'production' },
});

if (result.error) {
  console.error('site build failed:', result.error.message);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
