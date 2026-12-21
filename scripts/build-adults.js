#!/usr/bin/env node
'use strict';

/* Bundle the TypeScript adults app (web/app/src/main.tsx) into
   web/app/adults.js. Bun does the bundling and minification, so the build
   stays Node/TypeScript only and does not need Python. Run through:
   cd web/app && npm run build */

const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const appDir = path.join(root, 'web', 'app');
const out = path.join(appDir, 'adults.js');

const result = spawnSync('bun', [
  'build', 'src/main.tsx',
  '--outfile=' + out,
  '--minify',
  '--format=iife',
  '--target=browser',
  '--define', 'process.env.NODE_ENV="production"',
], { cwd: appDir, stdio: 'inherit' });

if (result.error) {
  console.error('build-adults: bun is required to bundle the TypeScript app: ' + result.error.message);
  process.exit(1);
}
if (result.status !== 0) process.exit(result.status || 1);
console.log('Built web/app/adults.js from web/app/src/main.tsx');
