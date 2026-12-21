#!/usr/bin/env node
'use strict';

/* Bundle the TypeScript app into classic scripts:
   - web/app/adults.js: the adult interface (web/app/src/main.tsx)
   - web/app/kids-account.js: only the account section for the kids band
   Bun does the bundling and minification, so the build stays Node/TypeScript
   only and does not need Python. Run through: cd web/app && npm run build */

const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const appDir = path.join(root, 'web', 'app');

const targets = [
  { entry: 'src/main.tsx', out: path.join(appDir, 'adults.js'), name: 'adults' },
  { entry: 'src/kids-account.ts', out: path.join(appDir, 'kids-account.js'), name: 'kids account' },
];

for (const target of targets) {
  const result = spawnSync('bun', [
    'build', target.entry,
    '--outfile=' + target.out,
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
  console.log('Built ' + path.relative(root, target.out) + ' (' + target.name + ')');
}
