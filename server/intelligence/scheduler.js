'use strict';

const { db } = require('../db');
const engine = require('./engine');
const proactive = require('./proactive');

let timer = null;
let running = false;

function allUsers() {
  try { return db.prepare("SELECT id FROM users WHERE status = 'active'").all().map((r) => r.id); }
  catch (e) { return []; }
}

async function runOnce() {
  if (running) return;
  running = true;
  try {
    for (const userId of allUsers()) {
      try {
        const summary = engine.runAnalysis(userId);
        proactive.generateEvents(userId, summary);
        proactive.deliverPending(userId, new Date());
      } catch (e) {
        console.error('[phase4 scheduler]', userId, e && e.message);
      }
    }
  } finally {
    running = false;
  }
}

function start(intervalMs) {
  if (timer) return timer;
  const ms = Number(intervalMs) || Number(process.env.PHASE4_SCHEDULER_INTERVAL_MS) || 24 * 60 * 60 * 1000;
  // initial delay to avoid startup load
  const initial = setTimeout(() => { runOnce().catch(() => {}); }, 10000);
  if (initial.unref) initial.unref();
  timer = setInterval(() => { runOnce().catch(() => {}); }, ms);
  if (timer.unref) timer.unref();
  return timer;
}

function stop() {
  if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { start, stop, runOnce };