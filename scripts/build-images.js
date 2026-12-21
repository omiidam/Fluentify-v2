#!/usr/bin/env node
'use strict';

/* Shrink the pictures the page actually shows.
   The hero and talk pictures are 1392x752 and 1024x1024, but a phone draws
   them in a card a few hundred pixels wide. The mascot is 400x400 and shows
   at 26px. This script resizes each file to the size it is drawn at and
   recompresses it in the same format, so no reference in the page changes.
   Run through: npm run images */

const fs = require('fs');
const path = require('path');

let sharp;
try {
  sharp = require('sharp');
} catch (e) {
  console.error('sharp is not installed. Run: npm install');
  process.exit(1);
}

const root = path.join(__dirname, '..');

const JOBS = [
  {dir: 'brand/hero', match: /\.jpg$/i, width: 800, height: 432, quality: 78},
  {dir: 'brand/listen', match: /^talk-.*\.jpg$/i, width: 512, height: 512, quality: 78},
  {dir: 'brand/listen', match: /^topic-.*\.jpg$/i, width: 512, height: 512, quality: 78},
  {dir: 'brand/listen', match: /^hero\.jpg$/i, width: 800, height: 450, quality: 78},
  {dir: 'brand', match: /^journey-.*\.jpg$/i, width: 512, height: 512, quality: 78},
  {dir: 'brand', match: /^fox-mark\.png$/i, width: 96, height: 96},
  {dir: 'brand', match: /^fox-face\.png$/i, width: 64, height: 64},
  {dir: 'brand', match: /^kids-fox\.png$/i, width: 264, height: 264},
  {dir: 'brand', match: /^kids-fox-bg\.png$/i, width: 360, height: 394},
  {dir: 'brand', match: /^kids-fox-face\.png$/i, width: 128, height: 128},
  {dir: 'brand', match: /^signature\.png$/i, width: 240, height: null},
];

const kb = (bytes) => (bytes / 1024).toFixed(0) + ' KB';

async function run() {
  let before = 0;
  let after = 0;
  let count = 0;
  for (const job of JOBS) {
    const dir = path.join(root, job.dir);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!job.match.test(name)) continue;
      if (name === 'fox-source.png') continue;
      const file = path.join(dir, name);
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      const original = stat.size;
      let image = sharp(file).rotate();
      image = image.resize({
        width: job.width,
        height: job.height || undefined,
        fit: 'inside',
        withoutEnlargement: true,
      });
      const buffer = job.quality
        ? await image.jpeg({quality: job.quality, mozjpeg: true, chromaSubsampling: '4:2:0'}).toBuffer()
        : await image.png({compressionLevel: 9}).toBuffer();
      if (buffer.length >= original) {
        console.log(`skip ${path.relative(root, file)} (${kb(original)} already small)`);
        continue;
      }
      fs.writeFileSync(file, buffer);
      before += original;
      after += buffer.length;
      count += 1;
      console.log(`${path.relative(root, file)}: ${kb(original)} -> ${kb(buffer.length)}`);
    }
  }
  /* Responsive hero sizes: the page asks for a 480w copy on a phone and the
     original 800w copy on a larger screen through srcset. */
  let made = 0;
  for (const dirRel of ['brand/hero', 'brand/listen']) {
    const dir = path.join(root, dirRel);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!/\.webp$/i.test(name) || /-(320|480)\.webp$/i.test(name)) continue;
      if (dirRel === 'brand/listen' && name !== 'hero.webp') continue;
      const file = path.join(dir, name);
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      const base = name.replace(/\.webp$/i, '');
      for (const width of [480]) {
        const out = path.join(dir, base + '-' + width + '.webp');
        const buf = await sharp(file)
          .resize({width, withoutEnlargement: true})
          .webp({quality: 70})
          .toBuffer();
        if (buf.length >= stat.size) {
          fs.copyFileSync(file, out);
        } else {
          fs.writeFileSync(out, buf);
        }
        made += 1;
      }
    }
  }
  console.log(`${made} responsive hero variant(s) written`);

  /* Small copies of every kid word picture for a phone card (200px wide).
     The HTML uses srcset so a wide screen still gets the 480px copy. */
  const wordsDir = path.join(root, 'kids', 'words');
  let kidSmall = 0;
  if (fs.existsSync(wordsDir)) {
    for (const name of fs.readdirSync(wordsDir)) {
      if (!/\.webp$/i.test(name) || /-sm\.webp$/i.test(name)) continue;
      const file = path.join(wordsDir, name);
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      const out = path.join(wordsDir, name.replace(/\.webp$/i, '-sm.webp'));
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= stat.mtimeMs) continue;
      const buf = await sharp(file)
        .resize({ width: 200, withoutEnlargement: true })
        .webp({ quality: 68 })
        .toBuffer();
      if (buf.length >= stat.size) {
        fs.copyFileSync(file, out);
      } else {
        fs.writeFileSync(out, buf);
      }
      kidSmall += 1;
    }
  }
  console.log(`${kidSmall} small kid word picture(s) written`);
  console.log(`\n${count} picture(s) shrunk: ${kb(before)} -> ${kb(after)} (saved ${kb(before - after)})`);
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
