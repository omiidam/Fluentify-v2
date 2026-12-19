'use strict';

/* Server supervisor.
   Runs server/app.js as a child process and restarts it cleanly when a pull
   changes the Git commit or release.json. The process manager, systemd or
   Termux only has to keep this file running. */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');

function gitDir() {
  const dot = path.join(ROOT, '.git');
  try {
    const stat = fs.statSync(dot);
    if (stat.isDirectory()) return dot;
    const text = fs.readFileSync(dot, 'utf8');
    const match = /^gitdir:\s*(.+)$/m.exec(text);
    if (match) return path.resolve(ROOT, match[1].trim());
  } catch (e) { /* not a git checkout */ }
  return '';
}

function gitSignature() {
  const dir = gitDir();
  if (!dir) return '';
  try {
    const head = fs.readFileSync(path.join(dir, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return head;
    const ref = head.slice(4).trim();
    const refFile = path.join(dir, ref);
    if (fs.existsSync(refFile)) return fs.readFileSync(refFile, 'utf8').trim();
    const packed = path.join(dir, 'packed-refs');
    if (fs.existsSync(packed)) {
      const line = fs.readFileSync(packed, 'utf8').split('\n')
        .find((row) => row.endsWith(' ' + ref));
      if (line) return line.split(' ')[0];
    }
    return head;
  } catch (e) { return ''; }
}

function releaseSignature() {
  try {
    const stat = fs.statSync(path.join(ROOT, 'release.json'));
    return stat.mtimeMs + ':' + stat.size;
  } catch (e) { return ''; }
}

const signature = () => gitSignature() + '|' + releaseSignature();

let child = null;
let stopping = false;
let restarting = false;
let lastSignature = signature();

function start() {
  child = spawn(process.execPath, [path.join(__dirname, 'app.js')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  child.on('exit', (code, signal) => {
    child = null;
    if (stopping) {
      process.exit(0);
      return;
    }
    if (restarting) {
      restarting = false;
      start();
      return;
    }
    console.error(`[supervisor] server exited (${code === null ? signal : code}); restarting`);
    setTimeout(start, 2000);
  });
}

function restart(reason) {
  if (stopping) return;
  if (!child) { start(); return; }
  console.log(`[supervisor] ${reason}; restarting server`);
  restarting = true;
  child.kill('SIGTERM');
  const timer = setTimeout(() => {
    if (child) child.kill('SIGKILL');
  }, 9000);
  if (timer.unref) timer.unref();
}

function stop() {
  if (stopping) return;
  stopping = true;
  if (child) child.kill('SIGTERM');
  else process.exit(0);
  const timer = setTimeout(() => process.exit(0), 10000);
  if (timer.unref) timer.unref();
}

process.on('SIGTERM', stop);
process.on('SIGINT', stop);

start();
setInterval(() => {
  const next = signature();
  if (next === lastSignature) return;
  lastSignature = next;
  restart('new code or release metadata found');
}, 3000);
