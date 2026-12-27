#!/usr/bin/env node
'use strict';

/* Minify the app shell files served by the server and packed into the APK.
   Every classic script is minified with top-level names kept, because the
   page loads main-core, main-mid, adults and main-late as separate scripts and
   they share globals by name. CSS is compacted without touching strings or
   calc() operators. The server and build-www prefer web/min/ when it exists. */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

const JS_FILES = [
  'web/app/main-core.js',
  'web/app/howler.min.js',
  'web/app/main-mid.js',
  'web/app/main-late.js',
  'web/app/crossword.js',
  'web/app/wordquest.js',
  'web/app/heroquest.js',
  'web/app/kids-tools.js',
  'web/app/adults.js',
  'web/app/kids-account.js',
  'web/cloud/cloud.js',
  'web/boot/boot.js',
  'web/premium.js',
];
const CSS_FILES = [
  'web/app/page-head.css',
  'web/app/page-body.css',
  'web/app/kids.css',
  'web/home.css',
  'web/boot/boot.css',
  'web/premium.css',
];

function outPath(rel) {
  return path.join(root, 'web', 'min', rel.replace(/^web\//, ''));
}

/* Comments removed, whitespace collapsed outside strings, and spacing around
   structural punctuation trimmed. Strings (including url() data URIs) are
   copied unchanged. Spaces around calc() minus/plus signs are kept. */
function minifyCss(css) {
  let out = '';
  let i = 0;
  const n = css.length;
  while (i < n) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (css[j] === '\\') { j += 2; continue; }
        if (css[j] === quote) { j += 1; break; }
        j += 1;
      }
      out += css.slice(i, j);
      i = j;
      continue;
    }
    if (/\s/.test(ch)) {
      while (i < n && /\s/.test(css[i])) i += 1;
      out += ' ';
      continue;
    }
    out += ch;
    i += 1;
  }
  /* Keep the space before a pseudo-class colon: in "body:not(.kids) :is(...)"
     it is the descendant combinator. Only trim space after a colon that
     follows a property name. */
  return out
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/([a-zA-Z-]):\s+/g, '$1:')
    .replace(/;}/g, '}')
    .trim() + '\n';
}

async function minifyJs(code, name) {
  const { minify } = require('terser');
  const result = await minify(code, {
    compress: { passes: 2, dead_code: true, drop_debugger: true },
    mangle: { toplevel: false },
    format: { comments: false, ascii_only: false },
  });
  if (!result || typeof result.code !== 'string') {
    throw new Error('terser produced no output for ' + name);
  }
  /* A literal </script> in a string would close an inline script block in the
     page that inlines adults.js or boot.js. */
  return result.code.replace(/<\/(script)/gi, '<\\/$1') + '\n';
}

async function run() {
  let before = 0;
  let after = 0;
  for (const rel of JS_FILES) {
    const src = path.join(root, rel);
    if (!fs.existsSync(src)) continue;
    const code = fs.readFileSync(src, 'utf8');
    const min = await minifyJs(code, rel);
    const dest = outPath(rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, min);
    before += Buffer.byteLength(code);
    after += Buffer.byteLength(min);
    console.log(rel.replace(/^web\//, '') + ': ' + (code.length / 1024).toFixed(0) +
      ' KB -> ' + (min.length / 1024).toFixed(0) + ' KB');
  }
  for (const rel of CSS_FILES) {
    const src = path.join(root, rel);
    if (!fs.existsSync(src)) continue;
    const code = fs.readFileSync(src, 'utf8');
    const min = minifyCss(code);
    const dest = outPath(rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, min);
    before += Buffer.byteLength(code);
    after += Buffer.byteLength(min);
    console.log(rel.replace(/^web\//, '') + ': ' + (code.length / 1024).toFixed(0) +
      ' KB -> ' + (min.length / 1024).toFixed(0) + ' KB');
  }
  console.log('minified total: ' + (before / 1024).toFixed(0) + ' KB -> ' +
    (after / 1024).toFixed(0) + ' KB');
}

if (require.main === module) {
  run().catch((err) => {
    console.error('minify: ' + (err && err.message ? err.message : err));
    process.exit(1);
  });
}

module.exports = { run, minifyCss, minifyJs };
