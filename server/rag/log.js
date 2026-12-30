'use strict';

/* Structured logs for RAG retrieval and ingestion. Never log secrets, full
   prompts, or private conversation content. */

const crypto = require('crypto');

function newRequestId(prefix = 'rag') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function queryHash(text) {
  return crypto.createHash('sha256').update(String(text || '')).digest('hex').slice(0, 16);
}

function logEvent(event, fields = {}) {
  const row = Object.assign({
    ts: new Date().toISOString(),
    component: 'rag',
    event,
  }, fields);
  try {
    console.error('[rag] ' + JSON.stringify(row));
  } catch (e) {
    console.error('[rag] ' + event);
  }
}

module.exports = { newRequestId, queryHash, logEvent };
